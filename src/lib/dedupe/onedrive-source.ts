import { hashImage } from "./hash";
import type { MediaItem } from "./types";
import { supabase } from "@/integrations/supabase/client";
import { trashOneDriveItems, oneDriveDeltaPage, type OdFolder, type OdDeltaFolder, type OdDeltaPage } from "@/lib/onedrive.functions";
import { buildOneDriveTree } from "./onedrive-tree";
import { visualCandidates } from "./engine";
import { oneDriveRetrySeconds } from "../onedrive-retry";
import { freshUrl } from "../fresh-token";

/** Analyse OneDrive photos/videos via their thumbnails (no full downloads → fast). */
export async function scanOneDrive(
  folders: OdFolder[],
  onProgress: (done: number, total: number, name: string) => void,
  signal?: AbortSignal,
): Promise<MediaItem[]> {
  const token = (await supabase.auth.getSession()).data.session?.access_token ?? "";
  const all = folders.flatMap((f) => f.items.filter((it) => it.kind !== "audio").map((it) => ({ it, path: `${f.path}/${it.name}` })));
  // Exact copies are grouped from OneDrive's own checksums; only likely edits/crops need a thumbnail.
  const wanted = visualCandidates(all.map(({ it }) => ({ name: it.name, kind: it.kind === "video" ? "video" as const : "image" as const, capturedAt: it.capturedAt, digest: it.hash })));
  const out: MediaItem[] = [];
  const toItem = (it: OdFolder["items"][number], path: string, phash: string[], cropHashes: string[], tw: number, th: number): MediaItem => {
    const thumb = `/api/onedrive/thumb/${encodeURIComponent(it.id)}?t=${encodeURIComponent(token)}`;
    return {
      id: it.id, name: it.name, path, kind: it.kind === "video" ? "video" : "image", size: it.size, modified: it.modified,
      width: it.width || tw, height: it.height || th, duration: it.duration,
      phash, cropHashes, digest: it.hash, capturedAt: it.capturedAt, camera: it.camera,
      previewUrl: it.kind === "video" ? `/api/onedrive/content/${encodeURIComponent(it.id)}?t=${encodeURIComponent(token)}` : `${thumb}&size=big`,
      posterUrl: it.kind === "video" ? thumb : undefined,
      remove: async () => {
        const r = await trashOneDriveItems({ data: { ids: [it.id] } });
        if (r.failed.length) throw new Error("Delete failed");
      },
    };
  };
  // Files that need no preview are added at once; only likely edits/crops go through the network queue.
  all.forEach(({ it, path }, idx) => { if (!wanted.has(idx)) out.push(toItem(it, path, [], [], 0, 0)); });
  const jobs = all.filter((_, idx) => wanted.has(idx)).map((job) => ({ ...job, visual: true }));
  let lastReport = 0;
  const report = (name: string, force = false) => {
    const now = Date.now();
    if (!force && now - lastReport < 100) return;
    lastReport = now;
    onProgress(done, jobs.length, name);
  };
  let i = 0, done = 0;
  let resumeAt = 0;
  const waitForOneDrive = async () => {
    while (resumeAt > Date.now()) {
      if (signal?.aborted) return;
      report("OneDrive is busy — waiting to retry previews…", true);
      await new Promise((resolve) => setTimeout(resolve, resumeAt - Date.now()));
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(3, jobs.length) }, async () => {
      while (i < jobs.length && !signal?.aborted) {
        const job = jobs[i++];
        if (!job) break;
        const { it, path, visual } = job;
        report(it.name);
        const thumb = `/api/onedrive/thumb/${encodeURIComponent(it.id)}?t=${encodeURIComponent(token)}`;
        let phash: string[] = [], tw = 0, th = 0;
        let cropHashes: string[] = [];
        if (visual) try {
          for (let attempt = 0; attempt < 3; attempt++) {
            await waitForOneDrive();
            const res = await fetch(freshUrl(thumb) ?? thumb, { signal: fetchSignal(signal, 20000) });
            if (res.status === 429) {
              resumeAt = Math.max(resumeAt, Date.now() + oneDriveRetrySeconds(res.headers) * 1000);
              continue;
            }
            if (res.ok) ({ phash, cropHashes, width: tw, height: th } = await withTimeout(res.blob().then(hashImage), 20000));
            break;
          }
        } catch { /* exact-match only */ }
        out.push(toItem(it, path, phash, cropHashes, tw, th));
        done++; report("");
      }
    }),
  );
  onProgress(done, jobs.length, "");
  return out;
}

/** Reads the whole drive page by page (a few large batches), reporting how many photos/videos were found. */
export async function loadOneDriveTree(onFound: (found: number) => void): Promise<OdFolder> {
  // Microsoft may list the same file more than once while paging; keep one entry per id (latest wins).
  const folders = new Map<string, OdDeltaFolder>();
  const items = new Map<string, OdDeltaPage["items"][number]>();
  const vaults = new Set<string>();
  let cursor: string | null = null;
  let found = 0;
  const countable = (it: OdDeltaPage["items"][number] | undefined) => (it && it.kind !== "audio" ? 1 : 0);
  do {
    const page: OdDeltaPage = await oneDriveDeltaPage({ data: { cursor } });
    for (const id of page.removed) { found -= countable(items.get(id)); items.delete(id); folders.delete(id); }
    for (const f of page.folders) { folders.set(f.id, f); found -= countable(items.get(f.id)); items.delete(f.id); }
    for (const it of page.items) { found += countable(it) - countable(items.get(it.id)); items.set(it.id, it); }
    for (const v of page.vaults ?? []) vaults.add(v);
    onFound(found);
    cursor = page.next;
  } while (cursor);
  return buildOneDriveTree([...folders.values()], [...items.values()], vaults);
}

/** Combines the user's cancel signal with a per-request timeout, so cancelling stops work at once. */
function fetchSignal(signal: AbortSignal | undefined, ms: number): AbortSignal {
  const timeout = AbortSignal.timeout(ms);
  if (!signal) return timeout;
  if (signal.aborted) return signal;
  const controller = new AbortController();
  const stop = () => controller.abort();
  timeout.addEventListener("abort", stop, { once: true });
  signal.addEventListener("abort", stop, { once: true });
  return controller.signal;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);
}
