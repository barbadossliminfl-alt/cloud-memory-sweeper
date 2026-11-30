export type LibraryKind = "image" | "video" | "audio";
export interface DatedMedia { id: string; name?: string; kind: LibraryKind; modified?: number; capturedAt?: number; createdAt?: number }

export function mediaDate(item: DatedMedia) {
  // Original capture date wins; never substitute an upload/last-edit date.
  for (const value of [item.capturedAt, item.createdAt]) {
    if (value !== undefined && Number.isFinite(value) && value > 0) return value;
  }
  return 0;
}

const filenameOrder = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
const numericFilename = /^\d+(?:\.[^.]+)?$/;

export function filterLibrary<T extends DatedMedia>(items: T[], kind: LibraryKind | "all", order: "date" | "auto" = "date") {
  // Detect from the whole folder, not a search/filter subset, so ordering stays stable.
  const numbered = order === "auto" && items.length > 0 && items.every((item) => item.name !== undefined && numericFilename.test(item.name));
  return items.filter((item) => kind === "all" || item.kind === kind)
    .sort((a, b) => {
      const dateOrder = numbered ? 0 : mediaDate(b) - mediaDate(a);
      if (dateOrder) return dateOrder;
      return filenameOrder.compare(a.name ?? a.id, b.name ?? b.id) || a.id.localeCompare(b.id);
    });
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