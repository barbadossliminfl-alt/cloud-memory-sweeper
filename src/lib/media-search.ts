import { placeLookupKey, validLocation } from "./place-names";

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
export function placeNames(): Record<string, string> {
  if (typeof localStorage === "undefined") return {};
  if (placeCache && Date.now() - placeCacheAt < 5000) return placeCache;
  try { placeCache = JSON.parse(localStorage.getItem("cb-place-names-v3") ?? "{}") as Record<string, string>; }
  catch { placeCache = {}; }
  placeCacheAt = Date.now();
  return placeCache;
}

/** Saves a looked-up place name on this PC so every search sees it straight away. */
export function rememberPlaceName(key: string, name: string) {
  const next = { ...placeNames(), [key]: name };
  placeCache = next;
  placeCacheAt = Date.now();
  try { localStorage.setItem("cb-place-names-v3", JSON.stringify(next)); } catch { /* names still work this session */ }
}

/** Centre of the ~25 km grid cell a GPS point falls in (shared with the Locations tab). */
export function cellCentre(lat: number, lon: number, cellDeg = 0.25) {
  return { lat: (Math.floor(lat / cellDeg) + 0.5) * cellDeg, lon: (Math.floor(lon / cellDeg) + 0.5) * cellDeg };
}

/** Place name for a GPS point using the same ~25 km grid cells as the Locations tab. */
export function placeFor(lat?: number, lon?: number, names = placeNames(), cellDeg = 0.25): string {
  if (lat === undefined || lon === undefined || !Number.isFinite(lat) || !Number.isFinite(lon)) return "";
  return names[placeLookupKey(cellCentre(lat, lon, cellDeg))] ?? "";
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
// Per-item text is built once and reused across keystrokes; the place name is appended separately because it can change.
const baseCache = new WeakMap<object, string>();
function baseText(m: SearchableMedia): string {
  let hit = baseCache.get(m);
  if (hit !== undefined) return hit;
  const ext = m.name.includes(".") ? m.name.split(".").pop() ?? "" : "";
  const t = m.capturedAt ?? m.createdAt ?? m.modified;
  const d = t ? new Date(t) : null;
  const date = d ? `${d.getFullYear()} ${MONTHS[d.getMonth()]}` : "";
  // Geotagged files answer to "location", "place", "gps" and their coordinates (e.g. 25.80 -80.13, 25.80n 80.13w).
  const geo = validLocation(m.lat, m.lon)
    ? `location place gps geotag geotagged ${m.lat!.toFixed(2)} ${m.lon!.toFixed(2)} ${Math.abs(m.lat!).toFixed(2)}${m.lat! >= 0 ? "n" : "s"} ${Math.abs(m.lon!).toFixed(2)}${m.lon! >= 0 ? "e" : "w"}`
    : "";
  hit = [m.name, ext, KIND_WORDS[m.kind ?? ""] ?? "", m.path, m.folderPath, m.camera, date, geo].filter(Boolean).join(" ").toLowerCase();
  baseCache.set(m, hit);
  return hit;
}

export function searchText(m: SearchableMedia, names?: Record<string, string>): string {
  const place = placeFor(m.lat, m.lon, names);
  return place ? `${baseText(m)} ${place.toLowerCase()}` : baseText(m);
}

/** Every word in the query must appear somewhere: name, type, extension, folder, camera, place or year/month. */
function queryWords(query: string) { return query.toLowerCase().trim().split(/\s+/).filter(Boolean).map((w) => w.replace(/^\./, "")); }
function matchWords(m: SearchableMedia, words: string[], names?: Record<string, string>): boolean {
  if (!words.length) return true;
  const hay = searchText(m, names);
  return words.every((w) => hay.includes(w));
}
export function matchesSearch(m: SearchableMedia, query: string, names?: Record<string, string>): boolean {
  return matchWords(m, queryWords(query), names);
}

export function searchMedia<T extends SearchableMedia>(items: T[], query: string): T[] {
  if (!query.trim()) return items;
  const names = placeNames();
  const words = queryWords(query);
  return items.filter((i) => matchWords(i, words, names));
}
