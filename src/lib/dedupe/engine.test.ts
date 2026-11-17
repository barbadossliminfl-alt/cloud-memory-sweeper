import { describe, it, expect } from "vitest";
import { groupDuplicates, hamming, pickBest } from "./engine";
import type { MediaItem } from "./types";

const item = (o: Partial<MediaItem>): MediaItem => ({
  id: Math.random().toString(), name: "a.jpg", path: "a.jpg", kind: "image", size: 100, modified: 0,
  width: 100, height: 100, phash: ["0000000000000000"], digest: Math.random().toString(), previewUrl: "", ...o,
});

describe("dedupe engine", () => {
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
