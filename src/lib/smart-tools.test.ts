import { describe, expect, it } from "vitest";
import { findBursts, clutterReason, spaceHogs, dateFromName, proposeName, renamePlan, cameraBreakdown, daysLeft, type PlacedItem } from "./smart-tools";

const it0 = (o: Partial<PlacedItem>): PlacedItem => ({ id: o.name ?? "x", name: "a.jpg", size: 1, modified: 0, kind: "image", width: 4000, height: 3000, hash: "", downloadUrl: "", folderId: "f", folderPath: "OneDrive", ...o });

describe("smart tools", () => {
  it("groups shots within 3 seconds into a burst and picks the sharpest", () => {
    const g = findBursts([it0({ name: "1", capturedAt: 0, width: 100, height: 100 }), it0({ name: "2", capturedAt: 2000 }), it0({ name: "3", capturedAt: 4500 }), it0({ name: "4", capturedAt: 60000 })]);
    expect(g).toHaveLength(1);
    expect(g[0]!.items.map((i) => i.name)).toEqual(["1", "2", "3"]);
    expect(g[0]!.bestId).toBe("2");
  });
  it("does not join shots from different cameras", () => {
    expect(findBursts([it0({ name: "1", capturedAt: 0, camera: "A" }), it0({ name: "2", capturedAt: 1000, camera: "B" })])).toHaveLength(0);
  });
  it("detects screenshots and messaging downloads", () => {
    expect(clutterReason(it0({ name: "Screenshot_2024.png" }))).toBe("Screenshot");
    expect(clutterReason(it0({ name: "IMG-20200101-WA0003.jpg" }))).toBe("Messaging / web download");
    expect(clutterReason(it0({ name: "pic.jpg", width: 300, height: 300 }))).toBe("Low resolution");
    expect(clutterReason(it0({ name: "IMG_1.jpg", camera: "Apple iPhone" }))).toBeNull();
  });
  it("lists largest files first", () => {
    expect(spaceHogs([it0({ name: "s", size: 1 }), it0({ name: "b", size: 9 })], 1).map((i) => i.name)).toEqual(["b"]);
  });
  it("reads dates from file names and builds clean names", () => {
    expect(new Date(dateFromName("IMG_20190814_123456.jpg")!).toISOString()).toBe("2019-08-14T12:34:56.000Z");
    expect(proposeName(it0({ name: "IMG_20190814_123456.JPG" }))?.name).toBe("2019-08-14_123456.jpg");
    expect(proposeName(it0({ name: "2019-08-14_123456.jpg" }))).toBeNull();
    expect(proposeName(it0({ name: "holiday.jpg" }))).toBeNull();
  });
  it("keeps renamed files unique within a folder", () => {
    const p = renamePlan([it0({ id: "a", name: "IMG_20190814_123456.jpg" }), it0({ id: "b", name: "VID_20190814_123456.jpg" })]);
    expect(p.map((x) => x.name)).toEqual(["2019-08-14_123456.jpg", "2019-08-14_123456_2.jpg"]);
  });
  it("groups by camera", () => {
    const b = cameraBreakdown([it0({ camera: "Canon" }), it0({ camera: "Canon" }), it0({ name: "Screenshot.png" })]);
    expect(b[0]).toMatchObject({ device: "Canon" });
    expect(b[1]!.device).toBe("Screenshots & recordings");
  });
  it("counts down OneDrive's 30-day recycle bin", () => {
    expect(daysLeft(0, 10 * 86_400_000)).toBe(20);
    expect(daysLeft(0, 40 * 86_400_000)).toBe(0);
  });
});

import { locationGroups } from "./smart-tools";
describe("locationGroups", () => {
  it("keeps Miami and India separate and excludes invalid coordinates", () => {
    const { places, noLocation } = locationGroups([
      it0({ id: "miami", lat: 25.7617, lon: -80.1918 }),
      it0({ id: "india", lat: 25.7617, lon: 80.1918 }),
      it0({ id: "bad", lat: NaN, lon: 80 }),
      it0({ id: "empty", lat: 0, lon: 0 }),
    ]);
    expect(places.map((p) => ({ ids: p.items.map((i) => i.id), lon: p.lon }))).toEqual([
      { ids: ["miami"], lon: -80.125 }, { ids: ["india"], lon: 80.125 },
    ]);
    expect(noLocation.map((i) => i.id)).toEqual(["bad", "empty"]);
  });
  it("puts nearby shots in one place and files without GPS aside", () => {
    const base = { size: 1, modified: 0, kind: "image" as const, width: 1, height: 1, hash: "", downloadUrl: "" };
    const { places, noLocation } = locationGroups([
      { ...base, id: "a", name: "a", lat: 48.85, lon: 2.35 },
      { ...base, id: "b", name: "b", lat: 48.86, lon: 2.34 },
      { ...base, id: "c", name: "c", lat: 35.68, lon: 139.69 },
      { ...base, id: "d", name: "d" },
    ]);
    expect(places.map((p) => p.items.map((i) => i.id))).toEqual([["a", "b"], ["c"]]);
    expect(noLocation.map((i) => i.id)).toEqual(["d"]);
  });
});
