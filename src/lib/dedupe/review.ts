import type { DuplicateGroup, MediaItem } from "./types";

export function mediaDate(item: MediaItem): number {
  return Number.isFinite(item.capturedAt) && (item.capturedAt ?? 0) > 0
    ? item.capturedAt ?? 0 : Number.isFinite(item.modified) && item.modified > 0 ? item.modified : 0;
}

export function groupDate(group: DuplicateGroup): number {
  const recommended = group.items.find((item) => item.id === group.bestId);
  return recommended ? mediaDate(recommended) : 0;
}

export function yearPages(groups: DuplicateGroup[]) {
  const sorted = [...groups].sort((a, b) => groupDate(b) - groupDate(a));
  const pages = new Map<string, DuplicateGroup[]>();
  for (const group of sorted) {
    const date = groupDate(group);
    const year = date ? String(new Date(date).getUTCFullYear()) : "Undated";
    pages.set(year, [...(pages.get(year) ?? []), group]);
  }
  return [...pages].map(([year, groups]) => ({ year, groups }));
}

export function initialMarked(groups: DuplicateGroup[]) {
  return new Set(groups.flatMap((group) => group.items.filter((item) => item.id !== group.bestId).map((item) => item.id)));
}

export function selectedForYear(groups: DuplicateGroup[], marked: Set<string>) {
  return groups.flatMap((group) => group.items).filter((item) => marked.has(item.id));
}