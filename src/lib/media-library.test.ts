import { describe, expect, it } from "vitest";
import { AUDIO_EXTENSION, filterLibrary, monthSections } from "./media-library";

const items = [
  { id: "old", kind: "image" as const, modified: Date.parse("2024-12-02") },
  { id: "song", kind: "audio" as const, modified: Date.parse("2026-03-02") },
  { id: "clip", kind: "video" as const, modified: Date.parse("2026-11-02") },
  { id: "photo", kind: "image" as const, capturedAt: Date.parse("2025-06-02"), modified: Date.parse("2026-11-10") },
];
describe("Entire media library", () => {
  it("sorts by descending year then month using capture date before modification date", () => {
    expect(filterLibrary(items, "all").map((it) => it.id)).toEqual(["clip", "song", "photo", "old"]);
    expect(monthSections(filterLibrary(items, "all")).map((section) => [section.year, section.month])).toEqual([["2026", "November"], ["2026", "March"], ["2025", "June"], ["2024", "December"]]);
  });
  it.each([ ["image", ["photo", "old"]], ["video", ["clip"]], ["audio", ["song"]] ] as const)("shows only %s media", (kind, ids) => {
    expect(filterLibrary(items, kind).map((it) => it.id)).toEqual(ids);
  });
  it("recognizes music formats without accepting non-media files", () => {
    expect(["a.mp3", "a.FLAC", "a.m4a", "a.wav"].every((name) => AUDIO_EXTENSION.test(name))).toBe(true);
    expect(AUDIO_EXTENSION.test("notes.pdf")).toBe(false);
  });
});