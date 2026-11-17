import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { graph, graphJson } from "./onedrive.server";

export interface OdItem {
  id: string;
  name: string;
  size: number;
  modified: number;
  kind: "image" | "video";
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
  count: number;
  total: number;
}

const IMG = /\.(jpe?g|png|gif|webp|bmp|heic|heif|avif|tiff?)$/i;
const VID = /\.(mp4|mov|m4v|avi|mkv|webm|wmv|3gp)$/i;
const SELECT = "id,name,size,lastModifiedDateTime,folder,file,image,photo,video,@microsoft.graph.downloadUrl";

interface GraphItem {
  id: string; name: string; size: number; lastModifiedDateTime: string;
  folder?: unknown;
  file?: { mimeType?: string; hashes?: { sha1Hash?: string; quickXorHash?: string; sha256Hash?: string } };
  image?: { width?: number; height?: number };
  video?: { width?: number; height?: number; duration?: number };
  "@microsoft.graph.downloadUrl"?: string;
}

async function listChildren(userId: string, id: string): Promise<GraphItem[]> {
  const out: GraphItem[] = [];
  let next: string | null = `/me/drive/items/${encodeURIComponent(id)}/children?$top=999&$select=${SELECT}`;
  while (next) {
    const page: { value: GraphItem[]; "@odata.nextLink"?: string } = await graphJson(userId, next);
    out.push(...page.value);
    const link = page["@odata.nextLink"];
    next = link ? link.replace(/^https:\/\/graph\.microsoft\.com\/v1\.0/, "") : null;
  }
  return out;
}

function toItem(g: GraphItem): OdItem | null {
  if (!g.file) return null;
  const mime = g.file.mimeType ?? "";
  const isVid = mime.startsWith("video/") || VID.test(g.name);
  const isImg = mime.startsWith("image/") || IMG.test(g.name);
  if (!isVid && !isImg) return null;
  const h = g.file.hashes;
  return {
    id: g.id, name: g.name, size: g.size, modified: Date.parse(g.lastModifiedDateTime),
    kind: isVid ? "video" : "image",
    width: (isVid ? g.video?.width : g.image?.width) ?? 0,
    height: (isVid ? g.video?.height : g.image?.height) ?? 0,
    ...(isVid && g.video?.duration ? { duration: g.video.duration / 1000 } : {}),
    hash: `${g.size}:${h?.sha256Hash ?? h?.sha1Hash ?? h?.quickXorHash ?? g.id}`,
    downloadUrl: g["@microsoft.graph.downloadUrl"] ?? "",
  };
}

/** Crawls the whole OneDrive once: folder tree plus the photos/videos in each folder. */
export const crawlOneDrive = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const root: OdFolder = { id: "root", path: "OneDrive", name: "OneDrive", children: [], items: [], count: 0, total: 0 };
  let queue = [root];
  while (queue.length) {
    const nextQueue: OdFolder[] = [];
    for (let i = 0; i < queue.length; i += 8) {
      await Promise.all(queue.slice(i, i + 8).map(async (f) => {
        for (const g of await listChildren(context.userId, f.id)) {
          if (g.folder) {
            const c: OdFolder = { id: g.id, path: `${f.path}/${g.name}`, name: g.name, children: [], items: [], count: 0, total: 0 };
            f.children.push(c); nextQueue.push(c);
          } else {
            const it = toItem(g);
            if (it) f.items.push(it);
          }
        }
        f.count = f.items.length;
        f.children.sort((a, b) => a.name.localeCompare(b.name));
      }));
    }
    queue = nextQueue;
  }
  const sum = (f: OdFolder): number => (f.total = f.count + f.children.reduce((s, c) => s + sum(c), 0));
  sum(root);
  const prune = (f: OdFolder) => { f.children = f.children.filter((c) => c.total > 0); f.children.forEach(prune); };
  prune(root);
  return root;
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
