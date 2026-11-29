import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { graph, graphJson } from "./onedrive.server";
import { AUDIO_EXTENSION } from "./media-library";
import { assertPinResetAllowed, isValidPrivatePin } from "./private-vault";

export interface OdItem {
  id: string;
  name: string;
  size: number;
  modified: number;
  capturedAt?: number;
  createdAt?: number;
  camera?: string;
  /** GPS position where the photo/video was taken. */
  lat?: number;
  lon?: number;
  kind: "image" | "video" | "audio";
  width: number;
  height: number;
  duration?: number;
  hash: string;
  downloadUrl: string;
}
export interface OdFolder {
  id: string;
  path: string;
  name: string;
  children: OdFolder[];
  items: OdItem[];
  music?: OdItem[];
  /** Holds a Cloud Breeze PIN file. */
  private?: boolean;
  count: number;
  total: number;
}

const IMG = /\.(jpe?g|png|gif|webp|bmp|heic|heif|avif|tiff?|dng|raw|cr2|nef|arw)$/i;
const VID = /\.(mp4|mov|m4v|avi|mkv|webm|wmv|3gp)$/i;
const SELECT = "id,name,size,lastModifiedDateTime,fileSystemInfo,folder,file,image,photo,video,location,@microsoft.graph.downloadUrl";

interface GraphItem {
  id: string; name: string; size: number; lastModifiedDateTime: string;
  folder?: unknown;
  file?: { mimeType?: string; hashes?: { sha1Hash?: string; quickXorHash?: string; sha256Hash?: string } };
  image?: { width?: number; height?: number };
  photo?: { takenDateTime?: string; cameraMake?: string; cameraModel?: string };
  fileSystemInfo?: { createdDateTime?: string };
  video?: { width?: number; height?: number; duration?: number };
  location?: { latitude?: number; longitude?: number };
  "@microsoft.graph.downloadUrl"?: string;
}

function toItem(g: GraphItem): OdItem | null {
  if (!g.file) return null;
  // Only real photo/video files by extension (mime types alone also match icons, SVGs, PSDs…).
  const isVid = VID.test(g.name);
  const isImg = !isVid && IMG.test(g.name);
  const isAudio = AUDIO_EXTENSION.test(g.name);
  if (!isVid && !isImg && !isAudio) return null;
  const h = g.file.hashes;
  return {
    id: g.id, name: g.name, size: g.size, modified: Date.parse(g.lastModifiedDateTime),
    kind: isVid ? "video" : isAudio ? "audio" : "image",
    ...(g.photo?.takenDateTime && Number.isFinite(Date.parse(g.photo.takenDateTime)) ? { capturedAt: Date.parse(g.photo.takenDateTime) } : {}),
    ...(g.fileSystemInfo?.createdDateTime && Number.isFinite(Date.parse(g.fileSystemInfo.createdDateTime)) ? { createdAt: Date.parse(g.fileSystemInfo.createdDateTime) } : {}),
    ...(g.photo?.cameraModel ? { camera: `${g.photo.cameraMake ?? ""} ${g.photo.cameraModel}`.trim() } : {}),
    ...(typeof g.location?.latitude === "number" && typeof g.location?.longitude === "number" && !(g.location.latitude === 0 && g.location.longitude === 0) ? { lat: g.location.latitude, lon: g.location.longitude } : {}),
    width: (isVid ? g.video?.width : g.image?.width) ?? 0,
    height: (isVid ? g.video?.height : g.image?.height) ?? 0,
    ...(isVid && g.video?.duration ? { duration: g.video.duration / 1000 } : {}),
    hash: `${g.size}:${h?.sha256Hash ?? h?.sha1Hash ?? h?.quickXorHash ?? g.id}`,
    downloadUrl: g["@microsoft.graph.downloadUrl"] ?? "",
  };
}

export interface OdDeltaFolder { id: string; name: string; parentId: string | null; root: boolean }
export interface OdDeltaPage { folders: OdDeltaFolder[]; items: (OdItem & { parentId: string })[]; removed: string[]; next: string | null; vaults?: string[] }

const FIRST_PAGE = `/me/drive/root/delta?$top=999&$select=${SELECT},parentReference,root,deleted`;
const CURSOR = /^\/(me\/drive|drives\/[\w!.-]+)\/(root|items\/[\w!.-]+)\/delta\?/;

/**
 * Reads one page of the whole drive (folders + files, flat). The browser loops
 * over pages so the UI can show progress and no single request runs too long.
 */
export const oneDriveDeltaPage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { cursor?: string | null }) => {
    const c = d?.cursor ?? null;
    if (c !== null && (typeof c !== "string" || c.length > 4000 || !CURSOR.test(c))) throw new Error("Invalid cursor");
    return { cursor: c };
  })
  .handler(async ({ data, context }): Promise<OdDeltaPage> => {
    type DeltaItem = GraphItem & { parentReference?: { id?: string }; root?: unknown; deleted?: unknown };
    const page: { value: DeltaItem[]; "@odata.nextLink"?: string } = await graphJson(context.userId, data.cursor ?? FIRST_PAGE);
    const folders: OdDeltaFolder[] = [];
    const items: (OdItem & { parentId: string })[] = [];
    const removed: string[] = [];
    const vaults: string[] = [];
    for (const g of page.value) {
      if (g.deleted) { removed.push(g.id); continue; }
      const parentId = g.parentReference?.id ?? null;
      if (g.folder || g.root) folders.push({ id: g.id, name: g.name, parentId, root: !!g.root });
      else if (g.name === ".cb-vault.json" && parentId) vaults.push(parentId);
      else { const it = parentId ? toItem(g) : null; if (it && parentId) items.push({ ...it, parentId }); else removed.push(g.id); }
    }
    const link = page["@odata.nextLink"];
    return { folders, items, removed, vaults, next: link ? link.replace(/^https:\/\/graph\.microsoft\.com\/v1\.0/, "") : null };
  });

/** Moves files to the OneDrive Recycle Bin (Graph DELETE is a soft delete). */
export const trashOneDriveItems = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { ids: string[] }) => {
    if (!Array.isArray(d?.ids) || d.ids.length > 500 || !d.ids.every((x) => typeof x === "string" && /^[\w!.-]+$/.test(x)))
      throw new Error("Invalid ids");
    return d;
  })
  .handler(async ({ data, context }) => {
    const failed: string[] = [];
    for (let i = 0; i < data.ids.length; i += 6) {
      await Promise.all(data.ids.slice(i, i + 6).map(async (id) => {
        const res = await graph(context.userId, `/me/drive/items/${encodeURIComponent(id)}`, { method: "DELETE" });
        if (!res.ok && res.status !== 404) { console.error(`Delete failed [${res.status}]: ${await res.text()}`); failed.push(id); }
      }));
    }
    return { failed };
  });

const ID = /^[\w!.-]+$/;
const ITEM_SELECT = `${SELECT},parentReference`;
const validIds = (ids: unknown) => Array.isArray(ids) && ids.length > 0 && ids.length <= 200 && ids.every((x) => typeof x === "string" && ID.test(x));

/** Creates a folder inside the given parent folder; a clashing name gets a number added. */
export const createOneDriveFolder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { parentId: string; name: string }) => {
    const name = typeof d?.name === "string" ? d.name.trim() : "";
    if (typeof d?.parentId !== "string" || !ID.test(d.parentId)) throw new Error("Invalid folder");
    if (!name || name.length > 200 || /["*:<>?/\\|]/.test(name) || /[. ]$/.test(name)) throw new Error("That folder name isn't allowed.");
    return { parentId: d.parentId, name };
  })
  .handler(async ({ data, context }) => {
    const res = await graph(context.userId, `/me/drive/items/${encodeURIComponent(data.parentId)}/children`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: data.name, folder: {}, "@microsoft.graph.conflictBehavior": "rename" }),
    });
    if (!res.ok) { const b = await res.text(); console.error(`Create folder failed [${res.status}]: ${b}`); throw new Error(`Couldn't create the folder [${res.status}]`); }
    const g = (await res.json()) as { id: string; name: string };
    return { id: g.id, name: g.name };
  });

/** Moves files into another folder. Returns moved files (names may change on clashes). */
export const moveOneDriveItems = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { ids: string[]; destId: string }) => {
    if (!validIds(d?.ids) || typeof d.destId !== "string" || !ID.test(d.destId)) throw new Error("Invalid move");
    return d;
  })
  .handler(async ({ data, context }) => {
    const moved: OdItem[] = []; const failed: string[] = [];
    for (let i = 0; i < data.ids.length; i += 6) {
      await Promise.all(data.ids.slice(i, i + 6).map(async (id) => {
        const res = await graph(context.userId, `/me/drive/items/${encodeURIComponent(id)}?@microsoft.graph.conflictBehavior=rename&$select=${ITEM_SELECT}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ parentReference: { id: data.destId } }),
        });
        if (!res.ok) { console.error(`Move failed [${res.status}]: ${await res.text()}`); failed.push(id); return; }
        const it = toItem((await res.json()) as GraphItem);
        if (it) moved.push(it);
      }));
    }
    return { moved, failed };
  });

/** Copies files into another folder, waiting briefly for OneDrive to finish each copy. */
export const copyOneDriveItems = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { ids: string[]; destId: string }) => {
    if (!validIds(d?.ids) || d.ids.length > 50 || typeof d.destId !== "string" || !ID.test(d.destId)) throw new Error("Invalid copy");
    return d;
  })
  .handler(async ({ data, context }) => {
    const copied: OdItem[] = []; const failed: string[] = []; let pending = 0;
    await Promise.all(data.ids.map(async (id) => {
      const res = await graph(context.userId, `/me/drive/items/${encodeURIComponent(id)}/copy?@microsoft.graph.conflictBehavior=rename`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parentReference: { id: data.destId } }),
      });
      if (res.status !== 202 && !res.ok) { console.error(`Copy failed [${res.status}]: ${await res.text()}`); failed.push(id); return; }
      const monitor = res.headers.get("location");
      if (!monitor || !/^https:\/\/[\w.-]+\.(microsoft|sharepoint|live|1drv)\.(com|net)\//.test(monitor)) { pending++; return; }
      for (let t = 0; t < 20; t++) {
        await new Promise((r) => setTimeout(r, 500));
        const m = await fetch(monitor).catch(() => null);
        if (!m) continue;
        const s = (await m.json().catch(() => ({}))) as { status?: string; resourceId?: string };
        if (s.status === "failed") { failed.push(id); return; }
        if (s.status === "completed" && s.resourceId && ID.test(s.resourceId)) {
          const g = await graph(context.userId, `/me/drive/items/${encodeURIComponent(s.resourceId)}?$select=${ITEM_SELECT}`);
          const it = g.ok ? toItem((await g.json()) as GraphItem) : null;
          if (it) copied.push(it); else pending++;
          return;
        }
      }
      pending++;
    }));
    return { copied, failed, pending };
  });

/** Renames files in place; a clashing name gets a number added by OneDrive. */
export const renameOneDriveItems = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { items: { id: string; name: string }[] }) => {
    if (!Array.isArray(d?.items) || !d.items.length || d.items.length > 100) throw new Error("Invalid rename");
    for (const it of d.items) {
      if (typeof it?.id !== "string" || !ID.test(it.id) || typeof it.name !== "string" || !it.name.trim() || it.name.length > 200 || /["*:<>?/\\|]/.test(it.name)) throw new Error("Invalid file name");
    }
    return d;
  })
  .handler(async ({ data, context }) => {
    const renamed: OdItem[] = []; const failed: string[] = [];
    for (let i = 0; i < data.items.length; i += 6) {
      await Promise.all(data.items.slice(i, i + 6).map(async ({ id, name }) => {
        const res = await graph(context.userId, `/me/drive/items/${encodeURIComponent(id)}?@microsoft.graph.conflictBehavior=rename&$select=${ITEM_SELECT}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }),
        });
        if (!res.ok) { console.error(`Rename failed [${res.status}]: ${await res.text()}`); failed.push(id); return; }
        const it = toItem((await res.json()) as GraphItem);
        if (it) renamed.push(it);
      }));
    }
    return { renamed, failed };
  });

/** Restores files from the OneDrive Recycle Bin to where they were. */
export const restoreOneDriveItems = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { ids: string[] }) => { if (!validIds(d?.ids)) throw new Error("Invalid ids"); return d; })
  .handler(async ({ data, context }) => {
    const restored: string[] = []; const failed: string[] = [];
    for (let i = 0; i < data.ids.length; i += 6) {
      await Promise.all(data.ids.slice(i, i + 6).map(async (id) => {
        const res = await graph(context.userId, `/me/drive/items/${encodeURIComponent(id)}/restore`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        if (!res.ok) { console.error(`Restore failed [${res.status}]: ${await res.text()}`); failed.push(id); return; }
        restored.push(id);
      }));
    }
    return { restored, failed };
  });

// ---------- PIN-protected private folders ----------
const VAULT_FILE = ".cb-vault.json";
const MAX_PIN_TRIES = 5;
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b)));
async function pinHash(pin: string, salt: Uint8Array<ArrayBuffer>) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, key, 256));
}

/** Creates a folder protected by a 6-digit PIN; only a salted hash of the PIN is stored in OneDrive. */
export const createPrivateFolder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { parentId: string; name: string; pin: string }) => {
    const name = typeof d?.name === "string" ? d.name.trim() : "";
    if (typeof d?.parentId !== "string" || !ID.test(d.parentId)) throw new Error("Invalid folder");
    if (!name || name.length > 200 || /["*:<>?/\\|]/.test(name) || /[. ]$/.test(name)) throw new Error("That folder name isn't allowed.");
    if (typeof d.pin !== "string" || !isValidPrivatePin(d.pin)) throw new Error("The PIN must be exactly 6 digits.");
    return { parentId: d.parentId, name, pin: d.pin };
  })
  .handler(async ({ data, context }) => {
    const res = await graph(context.userId, `/me/drive/items/${encodeURIComponent(data.parentId)}/children`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: data.name, folder: {}, "@microsoft.graph.conflictBehavior": "rename" }),
    });
    if (!res.ok) { const b = await res.text(); console.error(`Create private folder failed [${res.status}]: ${b}`); throw new Error(`Couldn't create the folder [${res.status}]`); }
    const g = (await res.json()) as { id: string; name: string };
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const body = JSON.stringify({ v: 1, salt: b64(salt), hash: await pinHash(data.pin, salt) });
    const put = await graph(context.userId, `/me/drive/items/${encodeURIComponent(g.id)}:/${VAULT_FILE}:/content`, { method: "PUT", headers: { "Content-Type": "application/json" }, body });
    if (!put.ok) {
      console.error(`Vault file failed [${put.status}]: ${await put.text()}`);
      await graph(context.userId, `/me/drive/items/${encodeURIComponent(g.id)}`, { method: "DELETE" });
      throw new Error(`Couldn't protect the folder [${put.status}]`);
    }
    return { id: g.id, name: g.name };
  });

/** Ids of folders that hold a Cloud Breeze PIN file. */
export const listPrivateFolders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const res = await graph(context.userId, `/me/drive/root/search(q='${VAULT_FILE}')?$select=name,parentReference&$top=200`);
    if (!res.ok) { console.error(`Private folder search failed [${res.status}]: ${await res.text()}`); return { ids: [] as string[] }; }
    const j = (await res.json()) as { value: { name: string; parentReference?: { id?: string } }[] };
    return { ids: j.value.filter((v) => v.name === VAULT_FILE && v.parentReference?.id).map((v) => v.parentReference!.id!) };
  });

/** Checks a PIN against the folder's stored hash. */
export const unlockPrivateFolder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { folderId: string; pin: string }) => {
    if (typeof d?.folderId !== "string" || !ID.test(d.folderId) || typeof d.pin !== "string" || !isValidPrivatePin(d.pin)) throw new Error("Enter your 6-digit PIN.");
    return d;
  })
  .handler(async ({ data, context }) => {
    const res = await graph(context.userId, `/me/drive/items/${encodeURIComponent(data.folderId)}:/${VAULT_FILE}:/content`);
    if (!res.ok) { console.error(`Vault read failed [${res.status}]: ${await res.text()}`); throw new Error(`Couldn't check the PIN [${res.status}]`); }
    const v = (await res.json()) as { v?: number; salt: string; hash: string; fails?: number; lockedUntil?: number };
    const now = Date.now();
    if (v.lockedUntil && v.lockedUntil > now) {
      const mins = Math.ceil((v.lockedUntil - now) / 60000);
      throw new Error(`Too many wrong PINs. Try again in ${mins} minute${mins === 1 ? "" : "s"}.`);
    }
    const salt = Uint8Array.from(atob(v.salt), (c) => c.charCodeAt(0));
    const h = await pinHash(data.pin, salt);
    let diff = h.length ^ v.hash.length;
    for (let i = 0; i < Math.min(h.length, v.hash.length); i++) diff |= h.charCodeAt(i) ^ v.hash.charCodeAt(i);
    const ok = diff === 0;
    // Lockout after repeated wrong PINs: 5 tries, then 1, 2, 4… minutes up to 1 hour. Stored with the PIN hash so it holds across devices.
    const fails = ok ? 0 : (v.fails ?? 0) + 1;
    if (ok ? (v.fails || v.lockedUntil) : true) {
      const lockedUntil = !ok && fails >= MAX_PIN_TRIES ? now + Math.min(60, 2 ** (fails - MAX_PIN_TRIES)) * 60000 : undefined;
      const body = JSON.stringify({ v: v.v ?? 1, salt: v.salt, hash: v.hash, ...(fails ? { fails } : {}), ...(lockedUntil ? { lockedUntil } : {}) });
      const put = await graph(context.userId, `/me/drive/items/${encodeURIComponent(data.folderId)}:/${VAULT_FILE}:/content`, { method: "PUT", headers: { "Content-Type": "application/json" }, body });
      if (!put.ok) { console.error(`Vault attempt update failed [${put.status}]`); if (!ok) throw new Error("Couldn't check the PIN. Try again."); }
    }
    return { ok, triesLeft: ok ? MAX_PIN_TRIES : Math.max(0, MAX_PIN_TRIES - fails) };
  });

/** Replaces a private-folder PIN only in an AAL2 session; no email or old-PIN recovery is involved. */
export const resetPrivateFolderPin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { folderId: string; pin: string }) => {
    if (typeof d?.folderId !== "string" || !ID.test(d.folderId)) throw new Error("Invalid folder");
    if (!isValidPrivatePin(d.pin)) throw new Error("The PIN must be exactly 6 digits.");
    return d;
  })
  .handler(async ({ data, context }) => {
    // The UI challenge is only a convenience: the signed session itself must carry AAL2.
    assertPinResetAllowed(context.claims);
    const path = `/me/drive/items/${encodeURIComponent(data.folderId)}:/${VAULT_FILE}:/content`;
    const res = await graph(context.userId, path);
    if (!res.ok) { console.error(`Vault read for PIN reset failed [${res.status}]`); throw new Error("This folder isn't PIN-protected."); }
    const current = (await res.json()) as { v?: number; salt?: string; hash?: string };
    if (!current.salt || !current.hash) throw new Error("This folder isn't PIN-protected.");

    const salt = crypto.getRandomValues(new Uint8Array(16));
    // A reset also clears wrong-PIN attempts and any active lockout.
    const body = JSON.stringify({ v: current.v ?? 1, salt: b64(salt), hash: await pinHash(data.pin, salt) });
    const put = await graph(context.userId, path, { method: "PUT", headers: { "Content-Type": "application/json" }, body });
    if (!put.ok) { console.error(`Vault PIN reset failed [${put.status}]`); throw new Error("Couldn't reset the PIN. Please try again."); }
    return { ok: true };
  });
