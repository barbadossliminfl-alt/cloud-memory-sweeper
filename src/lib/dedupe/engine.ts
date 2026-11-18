import type { DuplicateGroup, MediaItem } from "./types";
import { groupDate } from "./review";

/** Number of differing bits between two 64-bit hex hashes. */
export function hamming(a: string, b: string): number {
  let d = 0;
  for (let i = 0; i < a.length; i += 8) {
    let x = (parseInt(a.slice(i, i + 8), 16) ^ parseInt(b.slice(i, i + 8), 16)) >>> 0;
    while (x) { x &= x - 1; d++; }
  }
  return d;
}
export const SIMILAR_THRESHOLD = 10;
const COPY_RE = /((^|[\s_-])copy\b|\(\d+\)|[-_]\d+$|edited|cropped|altered|whatsapp|screenshot)/i;
function originalName(name: string) {
  return name.replace(/\.[^.]+$/, "").replace(/\s*\(\d+\)|[\s_-]*(copy|edited|cropped|altered)([\s_-]*\d+)?/gi, "").trim().toLowerCase();
}
function relatedMetadata(a: MediaItem, b: MediaItem) {
  const name = originalName(a.name);
  const sameName = name.length >= 4 && name === originalName(b.name);
  const sameCapture = (a.capturedAt ?? 0) > 0 && a.capturedAt === b.capturedAt && (!a.camera || !b.camera || a.camera === b.camera);
  return sameName || sameCapture;
}
/**
 * Picks items worth a visual check: same base name, or captured within a minute of each other.
 * Files whose only relatives are byte-identical copies are skipped (exact matching already groups them).
 */
export function visualCandidates<T extends Pick<MediaItem, "name" | "kind" | "capturedAt" | "digest">>(items: T[], windowMs = 60_000): Set<number> {
  const out = new Set<number>();
  const mark = (ids: number[]) => {
    if (ids.length < 2) return;
    const digests = new Set(ids.map((i) => items[i]?.digest));
    if (digests.size < 2) return;
    ids.forEach((i) => out.add(i));
  };
  const byName = new Map<string, number[]>();
  items.forEach((it, i) => {
    const n = originalName(it.name);
    if (n.length < 4) return;
    const key = `${it.kind}:${n}`;
    const list = byName.get(key) ?? [];
    list.push(i); byName.set(key, list);
  });
  byName.forEach(mark);
  for (const kind of ["image", "video"] as const) {
    const dated = items.map((it, i) => ({ t: it.capturedAt ?? 0, i, kind: it.kind })).filter((x) => x.t > 0 && x.kind === kind).sort((a, b) => a.t - b.t);
    let start = 0;
    for (let end = 1; end <= dated.length; end++) {
      const cur = dated[end], prev = dated[end - 1];
      if (!cur || !prev || cur.t - prev.t > windowMs) {
        mark(dated.slice(start, end).map((x) => x.i));
        start = end;
      }
    }
  }
  return out;
}
function validHash(hash: string) { return /^[a-f0-9]{16}$/i.test(hash); }
function informative(hash: string) { const bits = hamming(hash, "0000000000000000"); return bits >= 8 && bits <= 56; }
function similar(a: MediaItem, b: MediaItem): boolean {
  if (a.kind !== b.kind) return false;
  if (a.digest && a.digest === b.digest) return true;
  if (!a.phash.length || a.phash.length !== b.phash.length) return false;
  if (a.kind === "video") {
    // A single cloud poster cannot establish that two entire videos match.
    if (!a.duration || !b.duration || Math.min(a.duration, b.duration) / Math.max(a.duration, b.duration) < 0.9) return false;
    if (a.phash.length === 1 && (!relatedMetadata(a, b) || Math.abs(a.duration - b.duration) > 1)) return false;
  }
  const average = a.phash.reduce((sum, hash, i) => sum + hamming(hash, b.phash[i] ?? ""), 0) / a.phash.length;
  if (average <= SIMILAR_THRESHOLD) return true;
  if (!relatedMetadata(a, b)) return false;
  if (average <= 14) return true;
  if (a.kind !== "image") return false;
  return [[a, b], [b, a]].some(([original, crop]) => {
    if (!original || !crop) return false;
    const whole = crop.phash[0];
    return whole && informative(whole) && (original.cropHashes ?? []).some((hash) => informative(hash) && hamming(hash, whole) <= 6);
  });
}

/** Resolution, duration, size, original name and age determine the recommendation. */
export function pickBest(items: MediaItem[]): MediaItem {
  const sorted = [...items].sort((a, b) => {
    const px = b.width * b.height - a.width * a.height;
    if (px) return px;
    if (a.kind === "video" && (b.duration ?? 0) !== (a.duration ?? 0)) return (b.duration ?? 0) - (a.duration ?? 0);
    if (b.size !== a.size) return b.size - a.size;
    const ca = COPY_RE.test(a.name.replace(/\.[^.]+$/, "")) ? 1 : 0;
    const cb = COPY_RE.test(b.name.replace(/\.[^.]+$/, "")) ? 1 : 0;
    if (ca !== cb) return ca - cb;
    return a.modified - b.modified;
  });
  const best = sorted[0];
  if (!best) throw new Error("Cannot recommend a file from an empty group");
  return best;
}

/** BK-tree narrows visual candidates rather than comparing every library pair. */
class HashIndex {
  root?: { hash: string; ids: number[]; children: Map<number, NonNullable<HashIndex["root"]>> };
  add(hash: string, id: number) {
    if (!validHash(hash)) return;
    if (!this.root) { this.root = { hash, ids: [id], children: new Map() }; return; }
    let node = this.root;
    while (true) {
      const distance = hamming(hash, node.hash);
      if (!distance) { node.ids.push(id); return; }
      const child = node.children.get(distance);
      if (child) node = child;
      else { node.children.set(distance, { hash, ids: [id], children: new Map() }); return; }
    }
  }
  search(hash: string, radius: number): number[] {
    if (!this.root || !validHash(hash)) return [];
    const ids: number[] = [], stack = [this.root];
    while (stack.length) {
      const node = stack.pop();
      if (!node) continue;
      const distance = hamming(hash, node.hash);
      if (distance <= radius) ids.push(...node.ids);
      for (const [edge, child] of node.children) if (edge >= distance - radius && edge <= distance + radius) stack.push(child);
    }
    return ids;
  }
}

export function groupDuplicates(items: MediaItem[]): DuplicateGroup[] {
  const parent = items.map((_, i) => i);
  const find = (i: number): number => {
    const p = parent[i];
    if (p === undefined || p === i) return i;
    const root = find(p); parent[i] = root; return root;
  };
  const byDigest = new Map<string, number>();
  const indexes = { image: new HashIndex(), video: new HashIndex() };
  const cropIndex = new HashIndex();
  items.forEach((item, i) => {
    const key = `${item.kind}:${item.digest}`;
    const exact = item.digest ? byDigest.get(key) : undefined;
    if (exact !== undefined) parent[find(i)] = find(exact);
    if (item.digest) byDigest.set(key, i);
    const first = item.phash[0];
    if (!first) return;
    const index = indexes[item.kind];
    const candidates = new Set(index.search(first, 14));
    if (item.kind === "image") {
      cropIndex.search(first, 6).forEach((id) => candidates.add(id));
      for (const crop of item.cropHashes ?? []) index.search(crop, 6).forEach((id) => candidates.add(id));
    }
    for (const j of candidates) {
      const other = items[j];
      if (other && find(i) !== find(j) && similar(item, other)) parent[find(i)] = find(j);
    }
    index.add(first, i);
    if (item.kind === "image") for (const crop of item.cropHashes ?? []) cropIndex.add(crop, i);
  });
  const buckets = new Map<number, MediaItem[]>();
  items.forEach((item, i) => { const root = find(i); const bucket = buckets.get(root) ?? []; bucket.push(item); buckets.set(root, bucket); });
  return [...buckets.values()].filter((group) => group.length > 1).map((group, i) => ({
    id: `g${i}`, items: group, bestId: pickBest(group).id,
    exact: Boolean(group[0]?.digest) && group.every((item) => item.digest === group[0]?.digest),
  })).sort((a, b) => groupDate(b) - groupDate(a));
}
