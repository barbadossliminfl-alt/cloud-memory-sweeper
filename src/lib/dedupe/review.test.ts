import { describe, expect, it } from "vitest";
import { groupDate, initialMarked, selectedForYear, yearPages } from "./review";
import type { DuplicateGroup, MediaItem } from "./types";

const file = (id: string, date: string): MediaItem => ({ id, name: `${id}.jpg`, path: id, kind: "image", size: 100, modified: Date.parse(date), width: 100, height: 100, phash: [], digest: id, previewUrl: "" });
const group = (id: string, date: string): DuplicateGroup => ({ id, bestId: `${id}-best`, exact: true, items: [file(`${id}-best`, date), file(`${id}-copy`, date)] });

describe("Year review", () => {
  it("orders year pages and months newest to oldest", () => {
    const pages = yearPages([group("old", "2023-06-01"), group("jan", "2026-01-01"), group("nov", "2026-11-01")]);
    expect(pages.map((page) => page.year)).toEqual(["2026", "2023"]);
    expect(pages[0]?.groups.map((g) => g.id)).toEqual(["nov", "jan"]);
  });
  it("uses original capture metadata rather than edit date for the year", () => {
    const g = group("photo", "2026-11-01");
    const best = g.items[0];
    if (best) best.capturedAt = Date.parse("2020-02-01");
    expect(groupDate(g)).toBe(Date.parse("2020-02-01"));
    expect(yearPages([g])[0]?.year).toBe("2020");
  });
  it("keeps a cross-year duplicate grouping together on one page", () => {
    const g = group("photo", "2020-02-01");
    const copy = g.items[1];
    if (copy) copy.modified = Date.parse("2026-11-01");
    expect(yearPages([g])).toHaveLength(1);
    expect(yearPages([g])[0]?.groups[0]?.items).toHaveLength(2);
  });
  it("marks only non-recommended files and limits trash to the current year", () => {
    const newest = group("new", "2026-01-01"), older = group("old", "2023-01-01");
    const marked = initialMarked([newest, older]);
    expect([...marked]).toEqual(["new-copy", "old-copy"]);
    expect(selectedForYear([newest], marked).map((item) => item.id)).toEqual(["new-copy"]);
    marked.delete("new-copy");
    expect(selectedForYear([newest], marked)).toEqual([]);
    expect(selectedForYear([older], marked).map((item) => item.id)).toEqual(["old-copy"]);
  });
  it("splits a large year into pages of 40 sets", () => {
    const pages = yearPages(Array.from({ length: 85 }, (_, i) => group(`g${i}`, "2024-05-01")));
    expect(pages.map((p) => p.groups.length)).toEqual([40, 40, 5]);
    expect(pages.every((p) => p.year === "2024")).toBe(true);
  });
});