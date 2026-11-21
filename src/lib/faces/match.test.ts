import { describe, expect, it } from "vitest";
import { findMatches, faceDistance, sameFolderIds } from "./match";

const box = { x: 0, y: 0, w: 0.1, h: 0.1 };
describe("face matching", () => {
  it("treats descriptors closer than 0.5 as the same person and drops farther ones", () => {
    const q = [0, 0, 0];
    const res = findMatches(q, [["near", [{ box, d: [0.3, 0, 0] }]], ["far", [{ box, d: [0.6, 0, 0] }]]]);
    expect(res.map((r) => r.id)).toEqual(["near"]);
  });
  it("uses the closest face in a group photo, sorts closest first, and skips the source photo", () => {
    const q = [0, 0];
    const res = findMatches(q, [["src", [{ box, d: [0, 0] }]], ["a", [{ box, d: [0.4, 0] }]], ["b", [{ box, d: [0.9, 0] }, { box, d: [0.1, 0] }]]], 0.5, "src");
    expect(res.map((r) => r.id)).toEqual(["b", "a"]);
    expect(res[0]!.distance).toBeCloseTo(0.1);
  });
  it("computes Euclidean distance", () => { expect(faceDistance([3, 0], [0, 4])).toBe(5); });
  it("keeps only items from the source photo's folder, treating a missing path as the root", () => {
    const items = [
      { id: "src", folderPath: "/Pictures/2024" },
      { id: "same", folderPath: "/Pictures/2024" },
      { id: "other", folderPath: "/Pictures/2023" },
      { id: "root" },
      { id: "root2" },
    ];
    expect([...sameFolderIds(items, items[0]!)]).toEqual(["src", "same"]);
    expect([...sameFolderIds(items, items[3]!)]).toEqual(["root", "root2"]);
  });
});
