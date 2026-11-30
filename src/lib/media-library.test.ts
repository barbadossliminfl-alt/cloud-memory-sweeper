import { describe, expect, it } from "vitest";
import { AUDIO_EXTENSION, filterLibrary, mediaDate, monthSections, sortLibrary } from "./media-library";

const items = [
  { id: "old", kind: "image" as const, createdAt: Date.parse("2024-12-02") },
  { id: "song", kind: "audio" as const, createdAt: Date.parse("2026-03-02") },
  { id: "clip", kind: "video" as const, createdAt: Date.parse("2026-11-02") },
  { id: "photo", kind: "image" as const, capturedAt: Date.parse("2025-06-02"), modified: Date.parse("2026-11-10") },
];
describe("Entire media library", () => {
  it("orders files on the same date by their exact timestamp, newest first", () => {
    const files = [
      { id: "morning", name: "1.jpg", kind: "image" as const, capturedAt: Date.parse("2026-11-30T08:00:00Z") },
      { id: "evening", name: "2.jpg", kind: "image" as const, capturedAt: Date.parse("2026-11-30T20:00:00Z") },
      { id: "noon", name: "3.jpg", kind: "image" as const, capturedAt: Date.parse("2026-11-30T12:00:00Z") },
    ];
    expect(filterLibrary(files, "all").map((file) => file.id)).toEqual(["evening", "noon", "morning"]);
  });
  it("automatically sorts number-only folder filenames numerically, ignoring extensions", () => {
    const files = ["10.jpg", "2.png", "001.jpg", "20.mp4"].map((name, i) => ({ id: name, name, kind: "image" as const, capturedAt: i + 1 }));
    expect(filterLibrary(files, "all", "auto").map((file) => file.name)).toEqual(["001.jpg", "2.png", "10.jpg", "20.mp4"]);
  });
  it("keeps mixed-name folders date-sorted and undated files last", () => {
    const files = [
      { id: "2", name: "2.jpg", kind: "image" as const, capturedAt: 20 },
      { id: "holiday", name: "Holiday.jpg", kind: "image" as const, capturedAt: 10 },
      { id: "1", name: "1.jpg", kind: "image" as const },
    ];
    expect(filterLibrary(files, "all", "auto").map((file) => file.id)).toEqual(["2", "holiday", "1"]);
  });
  it("uses numerical filename order for matching timestamps", () => {
    const files = ["10.jpg", "2.jpg", "1.jpg"].map((name) => ({ id: name, name, kind: "image" as const, capturedAt: 10 }));
    expect(filterLibrary(files, "all").map((file) => file.name)).toEqual(["1.jpg", "2.jpg", "10.jpg"]);
  });
  it("sorts by descending year then month using original capture or creation metadata", () => {
    expect(filterLibrary(items, "all").map((it) => it.id)).toEqual(["clip", "song", "photo", "old"]);
    expect(monthSections(filterLibrary(items, "all")).map((section) => [section.year, section.month])).toEqual([["2026", "November"], ["2026", "March"], ["2025", "June"], ["2024", "December"]]);
  });
  it.each([ ["image", ["photo", "old"]], ["video", ["clip"]], ["audio", ["song"]] ] as const)("shows only %s media", (kind, ids) => {
    expect(filterLibrary(items, kind).map((it) => it.id)).toEqual(ids);
  });
  it("sorts by file name or by date and time in either direction without changing the input list", () => {
    const files = [
      { id: "a", name: "apple.jpg", kind: "image" as const, createdAt: Date.UTC(2026, 0, 1) },
      { id: "z", name: "zebra.jpg", kind: "image" as const, createdAt: Date.UTC(2026, 0, 3) },
      { id: "m", name: "mango.jpg", kind: "image" as const, createdAt: Date.UTC(2026, 0, 2) },
    ];
    expect(sortLibrary(files, "name-asc").map((file) => file.name)).toEqual(["apple.jpg", "mango.jpg", "zebra.jpg"]);
    expect(sortLibrary(files, "name-desc").map((file) => file.name)).toEqual(["zebra.jpg", "mango.jpg", "apple.jpg"]);
    expect(sortLibrary(files, "date-asc").map((file) => file.name)).toEqual(["apple.jpg", "mango.jpg", "zebra.jpg"]);
    expect(sortLibrary(files, "date-desc").map((file) => file.name)).toEqual(["zebra.jpg", "mango.jpg", "apple.jpg"]);
    expect(files.map((file) => file.id)).toEqual(["a", "z", "m"]);
  });
  it("keeps number-only names numeric when sorting automatically", () => {
    const files = ["10.jpg", "2.jpg", "1.jpg"].map((name) => ({ id: name, name, kind: "image" as const, capturedAt: Math.random() }));
    expect(sortLibrary(files, "auto").map((file) => file.name)).toEqual(["1.jpg", "2.jpg", "10.jpg"]);
  });
  it("recognizes music formats without accepting non-media files", () => {
    expect(["a.mp3", "a.FLAC", "a.m4a", "a.wav"].every((name) => AUDIO_EXTENSION.test(name))).toBe(true);
    expect(AUDIO_EXTENSION.test("notes.pdf")).toBe(false);
  });
  it("formats month names once per month for a 40,000-file library", () => {
    const large = Array.from({ length: 40000 }, (_, i) => ({ id: String(i), kind: "image" as const, createdAt: Date.UTC(2026, i % 12, 1) }));
    const sorted = filterLibrary(large, "all");
    const sections = monthSections(sorted);
    expect(sections).toHaveLength(12);
    expect(sections[0]?.month).toBe("December");
    expect(sections[11]?.month).toBe("January");
    expect(sections.reduce((count, section) => count + section.items.length, 0)).toBe(40000);
  });
  it.each(["image", "video", "audio"] as const)("uses original metadata for %s instead of upload or edit dates", (kind) => {
    expect(mediaDate({ id: "capture", kind, capturedAt: Date.UTC(2020, 1, 2), createdAt: Date.UTC(2024, 1, 2), modified: Date.UTC(2026, 1, 2) })).toBe(Date.UTC(2020, 1, 2));
    expect(mediaDate({ id: "creation", kind, createdAt: Date.UTC(2021, 2, 3), modified: Date.UTC(2026, 1, 2) })).toBe(Date.UTC(2021, 2, 3));
    expect(mediaDate({ id: "unknown", kind, modified: Date.UTC(2026, 1, 2) })).toBe(0);
  });
});