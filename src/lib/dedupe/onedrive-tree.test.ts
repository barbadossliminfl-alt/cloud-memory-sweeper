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

import { addFolderToTree, removeFolderFromTree, placeItemsInTree } from "./onedrive-tree";
import type { OdFolder, OdItem } from "@/lib/onedrive.functions";
describe("file management tree updates", () => {
  const f = (id: string): OdItem => ({ id, name: `${id}.jpg`, size: 1, modified: 0, kind: "image", width: 1, height: 1, hash: id, downloadUrl: "" });
  const tree: OdFolder = { id: "r", path: "OneDrive", name: "OneDrive", items: [], count: 0, total: 2, children: [
    { id: "a", path: "OneDrive/A", name: "A", items: [f("1"), f("2")], children: [], count: 2, total: 2 } ] };
  it("moves a file into a new folder and recounts", () => {
    const withB = addFolderToTree(tree, "r", { id: "b", name: "B" });
    const moved = placeItemsInTree(withB, "b", [f("1")]);
    expect(moved.children.find((c) => c.id === "a")?.count).toBe(1);
    expect(moved.children.find((c) => c.id === "b")?.count).toBe(1);
    expect(moved.total).toBe(2);
  });
  it("deleting a folder removes its files from the total", () => {
    expect(removeFolderFromTree(tree, "a").total).toBe(0);
  });
});

describe("private folders", () => {
  it("keeps an empty PIN-protected folder in the tree and marks it private", async () => {
    const { buildOneDriveTree } = await import("./onedrive-tree");
    const t = buildOneDriveTree(
      [{ id: "r", name: "root", parentId: null, root: true }, { id: "p", name: "Secret", parentId: "r", root: false }, { id: "e", name: "Empty", parentId: "r", root: false }],
      [], new Set(["p"]),
    );
    expect(t.children.map((c) => [c.name, c.private])).toEqual([["Secret", true]]);
  });
});
