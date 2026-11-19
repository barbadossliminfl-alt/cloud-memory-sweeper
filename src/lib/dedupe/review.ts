import type { DuplicateGroup, MediaItem } from "./types";

export function mediaDate(item: MediaItem): number {
  return Number.isFinite(item.capturedAt) && (item.capturedAt ?? 0) > 0
    ? item.capturedAt ?? 0 : Number.isFinite(item.modified) && item.modified > 0 ? item.modified : 0;
}

export function groupDate(group: DuplicateGroup): number {
  const recommended = group.items.find((item) => item.id === group.bestId);
  return recommended ? mediaDate(recommended) : 0;
}

export const PAGE_SIZE = 40;

export function yearPages(groups: DuplicateGroup[]) {
  const sorted = [...groups].sort((a, b) => groupDate(b) - groupDate(a));
  const pages = new Map<string, DuplicateGroup[]>();
  for (const group of sorted) {
    const date = groupDate(group);
    const year = date ? String(new Date(date).getUTCFullYear()) : "Undated";
    const list = pages.get(year);
    if (list) list.push(group); else pages.set(year, [group]);
  }
  // Large years are split into pages of PAGE_SIZE sets so the review stays responsive.
  return [...pages].flatMap(([year, groups]) => {
    const count = Math.ceil(groups.length / PAGE_SIZE);
    return Array.from({ length: count }, (_, i) => ({ year, part: i + 1, parts: count, groups: groups.slice(i * PAGE_SIZE, (i + 1) * PAGE_SIZE) }));
  });
}

export function initialMarked(groups: DuplicateGroup[]) {
  return new Set(groups.flatMap((group) => group.items.filter((item) => item.id !== group.bestId).map((item) => item.id)));
}

export function selectedForYear(groups: DuplicateGroup[], marked: Set<string>) {
  return groups.flatMap((group) => group.items).filter((item) => marked.has(item.id));
}