import type { OdDeltaFolder, OdDeltaPage, OdFolder } from "@/lib/onedrive.functions";

/** Builds the folder tree (only folders that contain photos/videos) from flat delta pages. */
export function buildOneDriveTree(folders: OdDeltaFolder[], items: OdDeltaPage["items"], vaults: Set<string> = new Set()): OdFolder {
  const rootMeta = folders.find((f) => f.root);
  const nodes = new Map<string, OdFolder & { parentId: string | null }>();
  for (const f of folders) {
    nodes.set(f.id, { id: f.id, path: "", name: f.root ? "OneDrive" : f.name, children: [], items: [], count: 0, total: 0, parentId: f.root ? null : f.parentId });
  }
  const root = (rootMeta && nodes.get(rootMeta.id)) ?? { id: "root", path: "", name: "OneDrive", children: [], items: [], count: 0, total: 0, parentId: null };
  if (!rootMeta) nodes.set(root.id, root);

  for (const n of nodes.values()) {
    if (n === root) continue;
    const parent = (n.parentId && nodes.get(n.parentId)) || root;
    parent.children.push(n);
  }
  for (const { parentId, ...it } of items) ((nodes.get(parentId)) ?? root).items.push(it);

  const strip = (n: OdFolder & { parentId?: string | null }, path: string): OdFolder => {
    const children = n.children
      .map((c) => strip(c, `${path}/${c.name}`))
      .filter((c) => c.total > 0 || (c.music?.length ?? 0) > 0 || c.children.length > 0 || c.private)
      .sort((a, b) => a.name.localeCompare(b.name));
    const music = n.items.filter((it) => it.kind === "audio");
    const items = n.items.filter((it) => it.kind !== "audio");
    const count = items.length;
    return { id: n.id, path, name: n.name, items, music, children, ...(vaults.has(n.id) ? { private: true } : {}), count, total: count + children.reduce((s, c) => s + c.total, 0) };
  };
  return strip(root, "OneDrive");
}

/** Returns a copy of the tree without the given file ids, with counts recomputed and empty folders dropped. */
export function removeFromTree(root: OdFolder, ids: Set<string>): OdFolder {
  const walk = (n: OdFolder): OdFolder => {
    const items = n.items.filter((i) => !ids.has(i.id));
    const music = (n.music ?? []).filter((i) => !ids.has(i.id));
    const children = n.children.map(walk).filter((c) => c.total > 0 || (c.music?.length ?? 0) > 0 || c.children.length > 0 || c.private);
    return { ...n, items, music, children, count: items.length, total: items.length + children.reduce((s, c) => s + c.total, 0) };
  };
  return walk(root);
}

const recount = (n: OdFolder): OdFolder => {
  const children = n.children.map(recount);
  return { ...n, children, count: n.items.length, total: n.items.length + children.reduce((s, c) => s + c.total, 0) };
};

/** Adds an (empty) folder under the parent folder. */
export function addFolderToTree(root: OdFolder, parentId: string, folder: { id: string; name: string; private?: boolean }): OdFolder {
  const walk = (n: OdFolder): OdFolder => n.id === parentId
    ? { ...n, children: [...n.children, { id: folder.id, name: folder.name, ...(folder.private ? { private: true } : {}), path: `${n.path}/${folder.name}`, children: [], items: [], music: [], count: 0, total: 0 }].sort((a, b) => a.name.localeCompare(b.name)) }
    : { ...n, children: n.children.map(walk) };
  return recount(walk(root));
}

/** Removes a folder (and everything in it) from the tree. */
export function removeFolderFromTree(root: OdFolder, folderId: string): OdFolder {
  const walk = (n: OdFolder): OdFolder => ({ ...n, children: n.children.filter((c) => c.id !== folderId).map(walk) });
  return recount(walk(root));
}

/** Puts files into a folder, replacing any existing entries with the same id elsewhere. */
export function placeItemsInTree(root: OdFolder, destId: string, items: OdFolder["items"]): OdFolder {
  const ids = new Set(items.map((i) => i.id));
  const walk = (n: OdFolder): OdFolder => {
    let own = n.items.filter((i) => !ids.has(i.id));
    let music = (n.music ?? []).filter((i) => !ids.has(i.id));
    if (n.id === destId) { own = [...own, ...items.filter((i) => i.kind !== "audio")]; music = [...music, ...items.filter((i) => i.kind === "audio")]; }
    return { ...n, items: own, music, children: n.children.map(walk) };
  };
  return recount(walk(root));
}

/** Moves a folder (with everything in it) under another folder, fixing paths. Ignores moves into itself. */
export function moveFolderInTree(root: OdFolder, folderId: string, destId: string): OdFolder {
  let moving: OdFolder | undefined;
  const find = (n: OdFolder) => { for (const c of n.children) { if (c.id === folderId) moving = c; else find(c); } };
  find(root);
  if (!moving || folderId === destId) return root;
  const inside = (n: OdFolder): boolean => n.id === destId || n.children.some(inside);
  if (inside(moving)) return root;
  const repath = (n: OdFolder, path: string): OdFolder => ({ ...n, path, children: n.children.map((c) => repath(c, `${path}/${c.name}`)) });
  const m = moving;
  const walk = (n: OdFolder): OdFolder => {
    const children = n.children.filter((c) => c.id !== folderId).map(walk);
    if (n.id === destId) children.push(repath(m, `${n.path}/${m.name}`));
    return { ...n, children: children.sort((a, b) => a.name.localeCompare(b.name)) };
  };
  return recount(walk(root));
}

/** Replaces files (matched by id) with their updated versions, e.g. after a rename. */
export function updateItemsInTree(t: OdFolder, updated: import("@/lib/onedrive.functions").OdItem[]): OdFolder {
  if (!updated.length) return t;
  const byId = new Map(updated.map((i) => [i.id, i]));
  const walk = (f: OdFolder): OdFolder => ({ ...f, items: f.items.map((i) => byId.get(i.id) ?? i), children: f.children.map(walk) });
  return walk(t);
}
