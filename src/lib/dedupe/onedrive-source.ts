import { hashImage } from "./hash";
import type { MediaItem } from "./types";
import { supabase } from "@/integrations/supabase/client";
import { trashOneDriveItems, type OdFolder } from "@/lib/onedrive.functions";

/** Analyse OneDrive photos/videos via their thumbnails (no full downloads → fast). */
export async function scanOneDrive(
  folders: OdFolder[],
  onProgress: (done: number, total: number, name: string) => void,
): Promise<MediaItem[]> {
  const token = (await supabase.auth.getSession()).data.session?.access_token ?? "";
  const jobs = folders.flatMap((f) => f.items.map((it) => ({ it, path: `${f.path}/${it.name}` })));
  const out: MediaItem[] = [];
  let i = 0, done = 0;
  await Promise.all(
    Array.from({ length: Math.min(8, jobs.length) }, async () => {
      while (i < jobs.length) {
        const { it, path } = jobs[i++]!;
        onProgress(done, jobs.length, it.name);
        const thumb = `/api/onedrive/thumb/${encodeURIComponent(it.id)}?t=${encodeURIComponent(token)}`;
        let phash: string[] = [], tw = 0, th = 0;
        try {
          const res = await fetch(thumb);
          if (res.ok) ({ phash, width: tw, height: th } = await hashImage(await res.blob()));
        } catch { /* exact-match only */ }
        out.push({
          id: it.id, name: it.name, path, kind: it.kind, size: it.size, modified: it.modified,
          width: it.width || tw, height: it.height || th, duration: it.duration,
          phash, digest: it.hash,
          previewUrl: it.kind === "video" ? it.downloadUrl : `${thumb}&size=big`,
          posterUrl: it.kind === "video" ? thumb : undefined,
          remove: async () => {
            const r = await trashOneDriveItems({ data: { ids: [it.id] } });
            if (r.failed.length) throw new Error("Delete failed");
          },
        });
        onProgress(++done, jobs.length, "");
      }
    }),
  );
  return out;
}
