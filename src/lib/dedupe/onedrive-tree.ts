import type { OdDeltaFolder, OdDeltaPage, OdFolder } from "@/lib/onedrive.functions";

/** Builds the folder tree (only folders that contain photos/videos) from flat delta pages. */
export function buildOneDriveTree(folders: OdDeltaFolder[], items: OdDeltaPage["items"]): OdFolder {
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
      .filter((c) => c.total > 0)
      .sort((a, b) => a.name.localeCompare(b.name));
    const count = n.items.length;
    return { id: n.id, path, name: n.name, items: n.items, children, count, total: count + children.reduce((s, c) => s + c.total, 0) };
  };
  return strip(root, "OneDrive");
}
