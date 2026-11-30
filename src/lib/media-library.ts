export type LibraryKind = "image" | "video" | "audio";
export interface DatedMedia { id: string; name?: string; kind: LibraryKind; modified?: number; capturedAt?: number; createdAt?: number }

/** How the file grid is ordered. "auto" keeps number-only folder names numeric and everything else newest-first. */
export type SortKey = "auto" | "date-desc" | "date-asc" | "name-asc" | "name-desc";

export const SORT_OPTIONS: { key: SortKey; label: string; hint: string }[] = [
  { key: "auto", label: "Automatic", hint: "Numbers in order, otherwise newest first" },
  { key: "date-desc", label: "Date & time", hint: "Newest first" },
  { key: "date-asc", label: "Date & time", hint: "Oldest first" },
  { key: "name-asc", label: "File name", hint: "A to Z" },
  { key: "name-desc", label: "File name", hint: "Z to A" },
];

export const SORT_LABELS: Record<SortKey, string> = {
  auto: "Automatic",
  "date-desc": "Newest first",
  "date-asc": "Oldest first",
  "name-asc": "Name A–Z",
  "name-desc": "Name Z–A",
};

export function mediaDate(item: DatedMedia) {
  // Original capture date wins; never substitute an upload/last-edit date.
  for (const value of [item.capturedAt, item.createdAt]) {
    if (value !== undefined && Number.isFinite(value) && value > 0) return value;
  }
  return 0;
}

const filenameOrder = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
const numericFilename = /^\d+(?:\.[^.]+)?$/;

const byName = (a: DatedMedia, b: DatedMedia) => filenameOrder.compare(a.name ?? a.id, b.name ?? b.id) || a.id.localeCompare(b.id);
const byNewest = (a: DatedMedia, b: DatedMedia) => mediaDate(b) - mediaDate(a) || byName(a, b);
const byOldest = (a: DatedMedia, b: DatedMedia) => mediaDate(a) - mediaDate(b) || byName(a, b);

/** Orders a copy of the list by the chosen key; the original array is never mutated. */
export function sortLibrary<T extends DatedMedia>(items: T[], sort: SortKey | "date" = "auto"): T[] {
  const list = [...items];
  if (sort === "name-asc") return list.sort(byName);
  if (sort === "name-desc") return list.sort((a, b) => -byName(a, b));
  if (sort === "date-asc") return list.sort(byOldest);
  if (sort === "date-desc" || sort === "date") return list.sort(byNewest);
  // Detect number-only names from the whole list so ordering stays stable.
  const numbered = list.length > 0 && list.every((item) => item.name !== undefined && numericFilename.test(item.name));
  return list.sort(numbered ? byName : byNewest);
}

export function filterLibrary<T extends DatedMedia>(items: T[], kind: LibraryKind | "all", order: SortKey | "date" = "date-desc") {
  return sortLibrary(items.filter((item) => kind === "all" || item.kind === kind), order);
}

export function monthSections<T extends DatedMedia>(items: T[]) {
  const sections: { key: string; year: string; month: string; items: T[] }[] = [];
  // Reuse one formatter and format only once per month, not once per file.
  const formatter = new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" });
  for (const item of items) {
    const timestamp = mediaDate(item);
    const date = new Date(timestamp);
    const year = timestamp ? String(date.getUTCFullYear()) : "Undated";
    const key = timestamp ? `${year}-${date.getUTCMonth()}` : "Undated";
    let section = sections.at(-1);
    if (section?.key !== key) { section = { key, year, month: timestamp ? formatter.format(date) : "", items: [] }; sections.push(section); }
    section.items.push(item);
  }
  return sections;
}

export const AUDIO_EXTENSION = /\.(mp3|m4a|aac|wav|flac|ogg|oga|opus|wma|aiff?|alac)$/i;
