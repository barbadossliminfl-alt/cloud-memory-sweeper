import { describe, expect, it } from "vitest";
import { matchesSearch, placeFor } from "./media-search";

const names = { "25.87500,-80.12500": "Miami, Florida, United States" };
const photo = { name: "ThrowItUp.JPG", kind: "image", folderPath: "/Pictures/Beach", camera: "Apple iPhone 12", lat: 25.8, lon: -80.13, capturedAt: Date.UTC(2023, 6, 4, 12) };

describe("media search", () => {
  it("finds files by name, extension, type, folder, camera, place and year", () => {
    for (const q of ["throwitup", ".jpg", "photo", "beach", "iphone", "miami", "2023", "miami photo"]) expect(matchesSearch(photo, q, names)).toBe(true);
  });
  it("requires every word to match", () => {
    expect(matchesSearch(photo, "miami video", names)).toBe(false);
    expect(matchesSearch(photo, "paris", names)).toBe(false);
  });
  it("uses the same place grid as Locations and keeps east/west apart", () => {
    expect(placeFor(25.8, -80.13, names)).toBe("Miami, Florida, United States");
    expect(placeFor(25.8, 80.13, names)).toBe("");
  });
  it("finds geotagged files by location words and coordinates, not files without GPS", () => {
    for (const q of ["location", "place", "gps", "25.80", "-80.13", "80.13w"]) expect(matchesSearch(photo, q, {})).toBe(true);
    expect(matchesSearch({ name: "plain.jpg", kind: "image" }, "location", {})).toBe(false);
  });
});
