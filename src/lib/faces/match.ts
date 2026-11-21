/** Pure face-matching helpers (no browser APIs) so they can be unit tested. */
export interface FaceBox { x: number; y: number; w: number; h: number } // 0..1 of image size
export interface Face { box: FaceBox; d: number[] }
export interface FaceMatch { id: string; distance: number; score: number; box: FaceBox }

/** face-api descriptors: Euclidean distance below ~0.5 is usually the same person. */
export const MATCH_DISTANCE = 0.5;

export function faceDistance(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) { const d = (a[i] ?? 0) - (b[i] ?? 0); s += d * d; }
  return Math.sqrt(s);
}

/** Similarity percentage shown to the user (100% = identical descriptor). */
export function matchScore(distance: number): number {
  return Math.max(0, Math.min(100, Math.round((1 - distance / 1.2) * 100)));
}

/** Ids of items that live in the same folder as `source`; a missing path counts as the root folder. */
export function sameFolderIds<T extends { id: string; folderPath?: string }>(items: Iterable<T>, source: T): Set<string> {
  const key = source.folderPath ?? "";
  return new Set([...items].filter((i) => (i.folderPath ?? "") === key).map((i) => i.id));
}

/** Best-matching face in each photo, closest first; photos with no face under the threshold are skipped. */
export function findMatches(query: ArrayLike<number>, index: Iterable<[string, Face[]]>, threshold = MATCH_DISTANCE, exclude?: string): FaceMatch[] {
  const out: FaceMatch[] = [];
  for (const [id, faces] of index) {
    if (id === exclude) continue;
    let best: FaceMatch | undefined;
    for (const f of faces) {
      const distance = faceDistance(query, f.d);
      if (distance < threshold && (!best || distance < best.distance)) best = { id, distance, score: matchScore(distance), box: f.box };
    }
    if (best) out.push(best);
  }
  return out.sort((a, b) => a.distance - b.distance);
}
