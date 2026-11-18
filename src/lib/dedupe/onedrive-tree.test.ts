import { describe, expect, it } from "vitest";
import { buildOneDriveTree } from "./onedrive-tree";

const item = (id: string, parentId: string) => ({ id, parentId, name: `${id}.jpg`, size: 1, modified: 0, kind: "image" as const, width: 0, height: 0, hash: id, downloadUrl: "" });

describe("buildOneDriveTree", () => {
  it("keeps music separately without including it in photo/video duplicate counts", () => {
    const tree = buildOneDriveTree([{ id: "R", name: "root", parentId: null, root: true }], [item("photo", "R"), { ...item("song", "R"), name: "song.mp3", kind: "audio" }]);
    expect(tree.total).toBe(1);
    expect(tree.items.map((it) => it.id)).toEqual(["photo"]);
    expect(tree.music?.map((it) => it.id)).toEqual(["song"]);
  });
  it("nests folders by parent and drops folders without photos or videos", () => {
    const tree = buildOneDriveTree(
      [
        { id: "R", name: "root", parentId: null, root: true },
        { id: "P", name: "Pictures", parentId: "R", root: false },
        { id: "C", name: "Camera Roll", parentId: "P", root: false },
        { id: "D", name: "Documents", parentId: "R", root: false },
      ],
      [item("a", "C"), item("b", "C"), item("c", "R")],
    );
    expect(tree.total).toBe(3);
    expect(tree.count).toBe(1);
    expect(tree.children.map((c) => c.name)).toEqual(["Pictures"]);
    expect(tree.children[0]!.children[0]!.path).toBe("OneDrive/Pictures/Camera Roll");
    expect(tree.children[0]!.children[0]!.count).toBe(2);
  });
});

import { removeFromTree } from "./onedrive-tree";
describe("removeFromTree", () => {
  it("drops deleted files and recounts", () => {
    const tree = buildOneDriveTree(
      [{ id: "R", name: "root", parentId: null, root: true }, { id: "P", name: "Pics", parentId: "R", root: false }],
      [item("a", "P"), item("b", "R")],
    );
    const next = removeFromTree(tree, new Set(["a"]));
    expect(next.total).toBe(1);
    expect(next.children).toEqual([]);
  });
});
