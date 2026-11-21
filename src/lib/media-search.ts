import { placeLookupKey } from "./place-names";

export interface SearchableMedia {
  name: string;
  kind?: string | undefined;
  path?: string | undefined;
  folderPath?: string | undefined;
  camera?: string | undefined;
  lat?: number | undefined;
  lon?: number | undefined;
  capturedAt?: number | undefined;
  createdAt?: number | undefined;
  modified?: number | undefined;
}

const KIND_WORDS: Record<string, string> = {
  image: "image photo picture pic",
  video: "video movie clip",
  audio: "audio music song track",
};

let placeCache: Record<string, string> | null = null;
let placeCacheAt = 0;
/** Place names already looked up in the Locations tab (saved on this PC). */
function placeNames(): Record<string, string> {
  if (typeof localStorage === "undefined") return {};
  if (placeCache && Date.now() - placeCacheAt < 5000) return placeCache;
  try { placeCache = JSON.parse(localStorage.getItem("cb-place-names-v3") ?? "{}") as Record<string, string>; }
  catch { placeCache = {}; }
  placeCacheAt = Date.now();
  return placeCache;
}

/** Place name for a GPS point using the same ~25 km grid cells as the Locations tab. */
export function placeFor(lat?: number, lon?: number, names = placeNames(), cellDeg = 0.25): string {
  if (lat === undefined || lon === undefined || !Number.isFinite(lat) || !Number.isFinite(lon)) return "";
  const p = { lat: (Math.floor(lat / cellDeg) + 0.5) * cellDeg, lon: (Math.floor(lon / cellDeg) + 0.5) * cellDeg };
  return names[placeLookupKey(p)] ?? "";
}

export function searchText(m: SearchableMedia, names?: Record<string, string>): string {
  const ext = m.name.includes(".") ? m.name.split(".").pop() ?? "" : "";
  const t = m.capturedAt ?? m.createdAt ?? m.modified;
  const d = t ? new Date(t) : null;
  const date = d ? `${d.getFullYear()} ${d.toLocaleString("en", { month: "long" })}` : "";
  return [m.name, ext, KIND_WORDS[m.kind ?? ""] ?? "", m.path, m.folderPath, m.camera, placeFor(m.lat, m.lon, names), date]
    .filter(Boolean).join(" ").toLowerCase();
}

/** Every word in the query must appear somewhere: name, type, extension, folder, camera, place or year/month. */
export function matchesSearch(m: SearchableMedia, query: string, names?: Record<string, string>): boolean {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = searchText(m, names);
  return words.every((w) => hay.includes(w.replace(/^\./, "")));
}

export function searchMedia<T extends SearchableMedia>(items: T[], query: string): T[] {
  if (!query.trim()) return items;
  const names = placeNames();
  return items.filter((i) => matchesSearch(i, query, names));
}
