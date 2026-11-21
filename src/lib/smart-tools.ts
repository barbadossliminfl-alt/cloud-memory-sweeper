import type { OdFolder, OdItem } from "@/lib/onedrive.functions";
import { validLocation } from "./place-names";

/** A file plus the folder it lives in. */
export interface PlacedItem extends OdItem { folderId: string; folderPath: string }

export function placedItems(root: OdFolder): PlacedItem[] {
  const out: PlacedItem[] = [];
  const walk = (f: OdFolder) => {
    for (const it of f.items) out.push({ ...it, folderId: f.id, folderPath: f.path });
    f.children.forEach(walk);
  };
  walk(root);
  return out;
}

const pixels = (i: OdItem) => i.width * i.height;
/** Best shot in a burst: most pixels, then largest file (less compression), then earliest name. */
export function bestShot<T extends OdItem>(items: T[]): T {
  return [...items].sort((a, b) => pixels(b) - pixels(a) || b.size - a.size || a.name.localeCompare(b.name))[0]!;
}

/** Photos taken within `gapMs` of the previous shot (same camera when known) form a burst of 2+. */
export function findBursts<T extends OdItem>(items: T[], gapMs = 3000): { id: string; items: T[]; bestId: string }[] {
  const shots = items.filter((i) => i.kind === "image" && i.capturedAt !== undefined).sort((a, b) => a.capturedAt! - b.capturedAt!);
  const groups: T[][] = [];
  let cur: T[] = [];
  for (const s of shots) {
    const prev = cur.at(-1);
    const sameCam = !prev || !prev.camera || !s.camera || prev.camera === s.camera;
    if (prev && s.capturedAt! - prev.capturedAt! <= gapMs && sameCam) cur.push(s);
    else { if (cur.length > 1) groups.push(cur); cur = [s]; }
  }
  if (cur.length > 1) groups.push(cur);
  return groups.map((g) => ({ id: g[0]!.id, items: g, bestId: bestShot(g).id }));
}

export type ClutterReason = "Screenshot" | "Screen recording" | "Low resolution" | "Messaging / web download";
export function clutterReason(i: OdItem): ClutterReason | null {
  const n = i.name;
  if (/screen ?recording|screenrecord|rpreplay/i.test(n)) return "Screen recording";
  if (i.kind !== "image") return null;
  if (/screen ?shot|screenshot|scrnshot|snip|capture d.?[ée]cran/i.test(n)) return "Screenshot";
  if (!i.camera && /\.png$/i.test(n) && i.width && i.height && Math.max(i.width, i.height) / Math.min(i.width, i.height) >= 1.7) return "Screenshot";
  if (/-WA\d{4}|whatsapp|^received_|^download(\s*\(\d+\))?\.|^FB_IMG|^image\d*\./i.test(n)) return "Messaging / web download";
  if (i.width && i.height && pixels(i) < 400_000) return "Low resolution";
  return null;
}

export function findClutter<T extends OdItem>(items: T[]) {
  return items.flatMap((item) => { const reason = clutterReason(item); return reason ? [{ item, reason }] : []; });
}

export function spaceHogs<T extends OdItem>(items: T[], n = 100): T[] {
  return [...items].sort((a, b) => b.size - a.size).slice(0, n);
}

const pad = (v: number) => String(v).padStart(2, "0");
/** Reads a date from names like IMG_20190814_123456, VID-20200101-WA0003, 2021-05-06 10.11.12. */
export function dateFromName(name: string): number | null {
  const m = /(19\d{2}|20\d{2})[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])(?:[-_ T.]?([01]\d|2[0-3])[-_.]?([0-5]\d)[-_.]?([0-5]\d))?/.exec(name);
  if (!m) return null;
  const t = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  return Number.isFinite(t) ? t : null;
}

export const STANDARD_NAME = /^\d{4}-\d{2}-\d{2}_\d{6}(_\d+)?\.[\w]+$/;
/** Clean `YYYY-MM-DD_HHMMSS.ext` name from the capture date, else the date in the file name. */
export function proposeName(i: OdItem): { name: string; source: "Photo metadata" | "File name" } | null {
  if (STANDARD_NAME.test(i.name)) return null;
  const ext = /\.[\w]+$/.exec(i.name)?.[0]?.toLowerCase();
  if (!ext) return null;
  const fromMeta = i.capturedAt;
  const t = fromMeta ?? dateFromName(i.name);
  if (!t) return null;
  const d = new Date(t);
  const name = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}_${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}${ext}`;
  return { name, source: fromMeta ? "Photo metadata" : "File name" };
}

/** Rename plan with names made unique per folder (existing names count too). */
export function renamePlan(items: PlacedItem[]) {
  const taken = new Map<string, Set<string>>();
  for (const i of items) { const s = taken.get(i.folderId) ?? new Set(); s.add(i.name.toLowerCase()); taken.set(i.folderId, s); }
  const plan: { item: PlacedItem; name: string; source: string }[] = [];
  for (const item of items) {
    const p = proposeName(item);
    if (!p) continue;
    const used = taken.get(item.folderId)!;
    let name = p.name; let k = 2;
    const dot = name.lastIndexOf(".");
    while (used.has(name.toLowerCase())) name = `${p.name.slice(0, dot)}_${k++}${p.name.slice(dot)}`;
    used.add(name.toLowerCase());
    plan.push({ item, name, source: p.source });
  }
  return plan;
}

export function deviceOf(i: OdItem): string {
  if (i.camera) return i.camera;
  const r = clutterReason(i);
  if (r === "Screenshot" || r === "Screen recording") return "Screenshots & recordings";
  if (r === "Messaging / web download") return "Messaging & web";
  return "Unknown device";
}

export function cameraBreakdown<T extends OdItem>(items: T[]) {
  const map = new Map<string, { device: string; items: T[]; bytes: number; formats: Set<string> }>();
  for (const i of items) {
    const device = deviceOf(i);
    const g = map.get(device) ?? { device, items: [], bytes: 0, formats: new Set<string>() };
    g.items.push(i); g.bytes += i.size;
    g.formats.add((/\.([\w]+)$/.exec(i.name)?.[1] ?? "?").toUpperCase());
    map.set(device, g);
  }
  return [...map.values()].sort((a, b) => b.items.length - a.items.length);
}

/** Days left before OneDrive empties a recycled file (30-day policy). */
export function daysLeft(deletedAt: number, now = Date.now()) {
  return Math.max(0, 30 - Math.floor((now - deletedAt) / 86_400_000));
}

/** Groups media by place: GPS positions snapped to a ~25 km grid; files without GPS go to `noLocation`. */
export function locationGroups<T extends OdItem>(items: T[], cellDeg = 0.25) {
  if (!Number.isFinite(cellDeg) || cellDeg <= 0) throw new Error("Invalid location grid size");
  const map = new Map<string, { key: string; lat: number; lon: number; items: T[]; bytes: number; first: number; last: number }>();
  const noLocation: T[] = [];
  for (const i of items) {
    if (i.lat === undefined || i.lon === undefined || !validLocation(i.lat, i.lon)) { noLocation.push(i); continue; }
    const key = `${Math.floor(i.lat / cellDeg)}:${Math.floor(i.lon / cellDeg)}`;
    const t = i.capturedAt ?? i.createdAt ?? i.modified;
    const g = map.get(key) ?? { key, lat: (Math.floor(i.lat / cellDeg) + 0.5) * cellDeg, lon: (Math.floor(i.lon / cellDeg) + 0.5) * cellDeg, items: [], bytes: 0, first: t, last: t };
    g.items.push(i); g.bytes += i.size; g.first = Math.min(g.first, t); g.last = Math.max(g.last, t);
    map.set(key, g);
  }
  return { places: [...map.values()].sort((a, b) => b.items.length - a.items.length), noLocation };
}
