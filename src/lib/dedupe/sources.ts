import { digestFile, hashImage, hashVideo } from "./hash";
import type { MediaItem } from "./types";

const IMG = /\.(jpe?g|png|gif|webp|bmp|heic|heif|avif|tiff?)$/i;
const VID = /\.(mp4|mov|m4v|avi|mkv|webm|wmv|3gp)$/i;

export interface TreeNode {
  path: string;
  name: string;
  children: TreeNode[];
  count: number;
  total: number;
}

export function flattenTree<T extends TreeNode>(n: T): T[] {
  return [n, ...(n.children as T[]).flatMap((c) => flattenTree(c))];
}

export interface FolderNode extends TreeNode {
  handle: FileSystemDirectoryHandle;
  children: FolderNode[];
  files: { handle: FileSystemFileHandle; dir: FileSystemDirectoryHandle }[];
  count: number;
  total: number;
}

export const supportsFolderAccess = () =>
  typeof window !== "undefined" && "showDirectoryPicker" in window;

export async function pickFolder(): Promise<FolderNode> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const root: FileSystemDirectoryHandle = await (window as any).showDirectoryPicker({ mode: "readwrite" });
  return walk(root, root.name);
}

async function walk(dir: FileSystemDirectoryHandle, path: string): Promise<FolderNode> {
  const node: FolderNode = { path, name: dir.name, handle: dir, children: [], files: [], count: 0, total: 0 };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for await (const entry of (dir as any).values()) {
    if (entry.kind === "directory") {
      if (entry.name.startsWith(".")) continue;
      node.children.push(await walk(entry, `${path}/${entry.name}`));
    } else if (IMG.test(entry.name) || VID.test(entry.name)) {
      node.files.push({ handle: entry, dir });
    }
  }
  node.children.sort((a, b) => a.name.localeCompare(b.name));
  node.count = node.files.length;
  node.total = node.files.length + node.children.reduce((s, c) => s + c.total, 0);
  return node;
}

export function flatten(n: FolderNode): FolderNode[] {
  return [n, ...n.children.flatMap(flatten)];
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>, tick: () => void, signal?: AbortSignal) {
  const out: R[] = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length && !signal?.aborted) {
        const t = items[i++]!;
        out.push(await fn(t));
        tick();
      }
    }),
  );
  return out;
}

export async function analyzeFile(
  file: File,
  path: string,
  remove?: () => Promise<void>,
): Promise<MediaItem> {
  const isVideo = VID.test(file.name) || file.type.startsWith("video/");
  const url = URL.createObjectURL(file);
  const digest = await digestFile(file);
  const base = { id: crypto.randomUUID(), name: file.name, path, size: file.size, modified: file.lastModified, digest, file, remove };
  if (isVideo) {
    const v = await hashVideo(url);
    return { ...base, kind: "video", ...v, previewUrl: url, posterUrl: v.poster } as MediaItem;
  }
  const h = await hashImage(file);
  let capturedAt: number | undefined;
  let camera: string | undefined;
  try {
    const { default: exifr } = await import("exifr");
    const metadata = await exifr.parse(file, ["DateTimeOriginal", "CreateDate", "Make", "Model"]);
    const date = metadata?.DateTimeOriginal ?? metadata?.CreateDate;
    if (date instanceof Date && Number.isFinite(date.getTime())) capturedAt = date.getTime();
    if (metadata?.Model) camera = `${metadata.Make ?? ""} ${metadata.Model}`.trim();
  } catch { /* Metadata is optional; never infer duplicates from a missing date. */ }
  return { ...base, kind: "image", ...h, capturedAt, camera, previewUrl: url };
}

export async function scanFolders(
  folders: FolderNode[],
  onProgress: (done: number, total: number, name: string) => void,
  signal?: AbortSignal,
): Promise<MediaItem[]> {
  const jobs = folders.flatMap((f) => f.files.map((x) => ({ ...x, path: f.path })));
  let done = 0;
  return pool(
    jobs,
    6,
    async (j) => {
      const file = await j.handle.getFile();
      onProgress(done, jobs.length, file.name);
      return analyzeFile(file, `${j.path}/${file.name}`, () => j.dir.removeEntry(j.handle.name));
    },
    () => onProgress(++done, jobs.length, ""),
    signal,
  );
}

/** Demo library built from bundled photos with realistic duplicate variants. */
export async function buildDemoLibrary(srcs: string[], onProgress: (d: number, t: number, n: string) => void, signal?: AbortSignal) {
  const variants: { name: string; blob: Blob }[] = [];
  const names = ["Beach_sunset", "Puppy_leaves", "Mountain_lake", "Birthday_cake"];
  for (let i = 0; i < srcs.length; i++) {
    if (signal?.aborted) break;
    const original = await (await fetch(srcs[i]!)).blob();
    const bmp = await createImageBitmap(original);
    const make = async (scale: number, q: number, filter = "none") => {
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
      const ctx = c.getContext("2d")!;
      ctx.filter = filter;
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      return new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/jpeg", q));
    };
    const base = names[i] ?? `Photo_${i}`;
    variants.push({ name: `${base}.jpg`, blob: await make(1, 0.95) });
    variants.push({ name: `${base} (1).jpg`, blob: await make(0.5, 0.8) });
    if (i % 2 === 0) variants.push({ name: `${base}_edited.jpg`, blob: await make(0.75, 0.85, "brightness(1.08) saturate(1.1)") });
    if (i === 1) variants.push({ name: `${base}_copy.jpg`, blob: variants[variants.length - 2]!.blob });
  }
  let done = 0;
  const items: MediaItem[] = [];
  for (const v of variants) {
    if (signal?.aborted) break;
    onProgress(done, variants.length, v.name);
    const f = new File([v.blob], v.name, { type: "image/jpeg", lastModified: Date.now() - done * 86400000 });
    items.push(await analyzeFile(f, `Pictures/Camera Roll/${v.name}`, async () => {}));
    onProgress(++done, variants.length, v.name);
  }
  return items;
}
