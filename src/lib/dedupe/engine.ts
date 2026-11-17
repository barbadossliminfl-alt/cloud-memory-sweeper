import type { DuplicateGroup, MediaItem } from "./types";

/** Number of differing bits between two 64-bit hex hashes. */
export function hamming(a: string, b: string): number {
  let d = 0;
  for (let i = 0; i < a.length; i += 8) {
    let x = (parseInt(a.slice(i, i + 8), 16) ^ parseInt(b.slice(i, i + 8), 16)) >>> 0;
    while (x) { x &= x - 1; d++; }
  }
  return d;
}

/** Bits (out of 64) allowed to differ for two items to count as visually similar. */
export const SIMILAR_THRESHOLD = 10;

function similar(a: MediaItem, b: MediaItem): boolean {
  if (a.kind !== b.kind) return false;
  if (a.digest === b.digest) return true;
  if (!a.phash.length || !b.phash.length || a.phash.length !== b.phash.length) return false;
  if (a.kind === "video" && a.duration && b.duration) {
    const r = Math.min(a.duration, b.duration) / Math.max(a.duration, b.duration);
    if (r < 0.9) return false;
  }
  const avg = a.phash.reduce((s, h, i) => s + hamming(h, b.phash[i]!), 0) / a.phash.length;
  return avg <= SIMILAR_THRESHOLD;
}

const COPY_RE = /((^|[\s_-])copy\b|\(\d+\)|[-_]\d+$|edited|whatsapp|screenshot)/i;

/** Score used to pick the file to keep: resolution first, then file size, then cleaner name, then oldest. */
export function pickBest(items: MediaItem[]): MediaItem {
  return [...items].sort((a, b) => {
    const px = b.width * b.height - a.width * a.height;
    if (px) return px;
    if (a.kind === "video" && (b.duration ?? 0) !== (a.duration ?? 0)) return (b.duration ?? 0) - (a.duration ?? 0);
    if (b.size !== a.size) return b.size - a.size;
    const ca = COPY_RE.test(a.name.replace(/\.[^.]+$/, "")) ? 1 : 0;
    const cb = COPY_RE.test(b.name.replace(/\.[^.]+$/, "")) ? 1 : 0;
    if (ca !== cb) return ca - cb;
    return a.modified - b.modified;
  })[0]!;
}

/** Groups items into duplicate sets (union-find). Singletons are dropped. */
export function groupDuplicates(items: MediaItem[]): DuplicateGroup[] {
  const parent = items.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  const byDigest = new Map<string, number>();
  items.forEach((it, i) => {
    const j = byDigest.get(it.digest);
    if (j !== undefined) parent[find(i)] = find(j);
    else byDigest.set(it.digest, i);
  });
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++)
      if (find(i) !== find(j) && similar(items[i]!, items[j]!)) parent[find(i)] = find(j);

  const buckets = new Map<number, MediaItem[]>();
  items.forEach((it, i) => {
    const r = find(i);
    if (!buckets.has(r)) buckets.set(r, []);
    buckets.get(r)!.push(it);
  });
  return [...buckets.values()]
    .filter((g) => g.length > 1)
    .map((g, n) => ({
      id: `g${n}`,
      items: g,
      bestId: pickBest(g).id,
      exact: g.every((x) => x.digest === g[0]!.digest),
    }))
    .sort((a, b) => b.items.length - a.items.length);
}
