export type LibraryKind = "image" | "video" | "audio";
export interface DatedMedia { id: string; kind: LibraryKind; modified?: number; capturedAt?: number }

export function mediaDate(item: DatedMedia) {
  const value = item.capturedAt ?? item.modified;
  return value !== undefined && Number.isFinite(value) ? value : 0;
}

export function filterLibrary<T extends DatedMedia>(items: T[], kind: LibraryKind | "all") {
  return items.filter((item) => kind === "all" || item.kind === kind)
    .sort((a, b) => mediaDate(b) - mediaDate(a) || a.id.localeCompare(b.id));
}

export function monthSections<T extends DatedMedia>(items: T[]) {
  const sections: { key: string; year: string; month: string; items: T[] }[] = [];
  for (const item of items) {
    const date = new Date(mediaDate(item));
    const year = mediaDate(item) ? String(date.getUTCFullYear()) : "Undated";
    const month = mediaDate(item) ? date.toLocaleString("en", { month: "long", timeZone: "UTC" }) : "";
    const key = `${year}-${month}`;
    let section = sections.at(-1);
    if (section?.key !== key) { section = { key, year, month, items: [] }; sections.push(section); }
    section.items.push(item);
  }
  return sections;
}

export const AUDIO_EXTENSION = /\.(mp3|m4a|aac|wav|flac|ogg|oga|opus|wma|aiff?|alac)$/i;