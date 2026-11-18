import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { graph, graphJson } from "./onedrive.server";
import { AUDIO_EXTENSION } from "./media-library";

export interface OdItem {
  id: string;
  name: string;
  size: number;
  modified: number;
  capturedAt?: number;
  createdAt?: number;
  camera?: string;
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
  count: number;
  total: number;
}

const IMG = /\.(jpe?g|png|gif|webp|bmp|heic|heif|avif|tiff?|dng|raw|cr2|nef|arw)$/i;
const VID = /\.(mp4|mov|m4v|avi|mkv|webm|wmv|3gp)$/i;
const SELECT = "id,name,size,lastModifiedDateTime,fileSystemInfo,folder,file,image,photo,video,@microsoft.graph.downloadUrl";

interface GraphItem {
  id: string; name: string; size: number; lastModifiedDateTime: string;
  folder?: unknown;
  file?: { mimeType?: string; hashes?: { sha1Hash?: string; quickXorHash?: string; sha256Hash?: string } };
  image?: { width?: number; height?: number };
  photo?: { takenDateTime?: string; cameraMake?: string; cameraModel?: string };
  fileSystemInfo?: { createdDateTime?: string };
  video?: { width?: number; height?: number; duration?: number };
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
    width: (isVid ? g.video?.width : g.image?.width) ?? 0,
    height: (isVid ? g.video?.height : g.image?.height) ?? 0,
    ...(isVid && g.video?.duration ? { duration: g.video.duration / 1000 } : {}),
    hash: `${g.size}:${h?.sha256Hash ?? h?.sha1Hash ?? h?.quickXorHash ?? g.id}`,
    downloadUrl: g["@microsoft.graph.downloadUrl"] ?? "",
  };
}

export interface OdDeltaFolder { id: string; name: string; parentId: string | null; root: boolean }
export interface OdDeltaPage { folders: OdDeltaFolder[]; items: (OdItem & { parentId: string })[]; removed: string[]; next: string | null }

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
    for (const g of page.value) {
      if (g.deleted) { removed.push(g.id); continue; }
      const parentId = g.parentReference?.id ?? null;
      if (g.folder || g.root) folders.push({ id: g.id, name: g.name, parentId, root: !!g.root });
      else { const it = parentId ? toItem(g) : null; if (it && parentId) items.push({ ...it, parentId }); else removed.push(g.id); }
    }
    const link = page["@odata.nextLink"];
    return { folders, items, removed, next: link ? link.replace(/^https:\/\/graph\.microsoft\.com\/v1\.0/, "") : null };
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
