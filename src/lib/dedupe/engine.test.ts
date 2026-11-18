import { describe, it, expect } from "vitest";
import { groupDuplicates, hamming, pickBest } from "./engine";
import type { MediaItem } from "./types";

const item = (o: Partial<MediaItem>): MediaItem => ({
  id: Math.random().toString(), name: "a.jpg", path: "a.jpg", kind: "image", size: 100, modified: 0,
  width: 100, height: 100, phash: ["0000000000000000"], digest: Math.random().toString(), previewUrl: "", ...o,
});

describe("dedupe engine", () => {
  it("does not treat metadata alone as duplicate evidence", () => {
    expect(groupDuplicates([
      item({ name: "IMG_1234.jpg", capturedAt: 100, camera: "Camera", phash: [] }),
      item({ name: "IMG_1234_edited.jpg", capturedAt: 100, camera: "Camera", phash: [] }),
    ])).toHaveLength(0);
  });
  it("uses metadata to support moderately altered visual matches", () => {
    const a = item({ name: "IMG_1234.jpg", phash: ["aaaaaaaaaaaaaaaa"] });
    const b = item({ name: "IMG_1234_edited.jpg", phash: ["aaaaaaaaaaaa9555"] });
    expect(hamming(a.phash[0] ?? "", b.phash[0] ?? "")).toBe(14);
    expect(groupDuplicates([a, b])).toHaveLength(1);
    expect(groupDuplicates([a, { ...b, name: "different.jpg" }])).toHaveLength(0);
  });
  it("groups a crop with its original using crop hashes plus metadata", () => {
    const a = item({ name: "IMG_1234.jpg", phash: ["aaaaaaaaaaaaaaaa"], cropHashes: ["5555555555555555"] });
    const b = item({ name: "IMG_1234_cropped.jpg", phash: ["5555555555555555"] });
    expect(groupDuplicates([a, b])).toHaveLength(1);
    expect(groupDuplicates([b, a])).toHaveLength(1);
    expect(groupDuplicates([a, { ...b, name: "unrelated.jpg" }])).toHaveLength(0);
  });
  it("separates images from videos even when fingerprints match", () => {
    expect(groupDuplicates([item({ digest: "same" }), item({ digest: "same", kind: "video" })])).toHaveLength(0);
  });
  it("does not group videos solely because a single poster looks alike", () => {
    expect(groupDuplicates([item({ kind: "video", name: "first.mp4", duration: 60 }), item({ kind: "video", name: "second.mp4", duration: 60 })])).toHaveLength(0);
  });
  it("counts differing bits", () => expect(hamming("000000000000000f", "0000000000000000")).toBe(4));

  it("groups exact copies even without a visual hash", () => {
    const g = groupDuplicates([item({ digest: "x", phash: [] }), item({ digest: "x", phash: [] }), item({ phash: ["ffffffffffffffff"] })]);
    expect(g).toHaveLength(1);
    expect(g[0]?.exact).toBe(true);
  });

  it("groups visually similar photos within 10 bits and separates different ones", () => {
    const g = groupDuplicates([
      item({ phash: ["0000000000000000"] }),
      item({ phash: ["00000000000003ff"] }), // 10 bits
      item({ phash: ["ffffffffffff0000"] }),
    ]);
    expect(g).toHaveLength(1);
    expect(g[0]?.items).toHaveLength(2);
  });

  it("keeps the highest resolution file, then the larger file", () => {
    expect(pickBest([item({ id: "s", width: 800 }), item({ id: "b", width: 4000 })]).id).toBe("b");
    expect(pickBest([item({ id: "s", size: 10 }), item({ id: "b", size: 99 })]).id).toBe("b");
  });

  it("prefers the original over a '(1)' copy when otherwise equal", () => {
    expect(pickBest([item({ id: "c", name: "IMG_copy.jpg", modified: 0 }), item({ id: "o", name: "IMG.jpg", modified: 9 })]).id).toBe("o");
    expect(pickBest([item({ id: "c", name: "IMG (1).jpg" }), item({ id: "o", name: "IMG.jpg" })]).id).toBe("o");
  });
});

import { visualCandidates as vc } from "./engine";
describe("visualCandidates", () => {
  it("selects edited copies and same-minute shots but skips unrelated and byte-identical files", () => {
    const items = [
      { name: "IMG_1234.jpg", kind: "image" as const, digest: "a" },
      { name: "IMG_1234 (1).jpg", kind: "image" as const, digest: "b" },
      { name: "beach.jpg", kind: "image" as const, digest: "c", capturedAt: 1_000_000 },
      { name: "other.jpg", kind: "image" as const, digest: "d", capturedAt: 1_030_000 },
      { name: "lonely.jpg", kind: "image" as const, digest: "e", capturedAt: 9_000_000 },
      { name: "SAME_0001.jpg", kind: "image" as const, digest: "z" },
      { name: "SAME_0001 copy.jpg", kind: "image" as const, digest: "z" },
    ];
    expect([...vc(items)].sort()).toEqual([0, 1, 2, 3]);
  });
});
