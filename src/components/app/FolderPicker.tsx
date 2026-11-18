import { useCallback, useMemo, useState } from "react";
import { MediaBrowser, type BrowseItem } from "./MediaBrowser";
import { ChevronRight, Folder, FolderOpen, ScanSearch, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { flattenTree as flatten, type TreeNode } from "@/lib/dedupe/sources";
import { cn } from "@/lib/utils";

export function FolderPicker<T extends TreeNode>({ root, onScan, onBack, browse, browseLibrary }: { root: T; onScan: (f: T[]) => void; onBack: () => void; sourceName: string; browse?: (n: T) => Promise<BrowseItem[]>; browseLibrary?: (root: T, folders: T[]) => Promise<BrowseItem[]> }) {
  const all = useMemo(() => flatten(root), [root]);
  const [sel, setSel] = useState<Set<string>>(() => new Set(all.map((n) => n.path)));
  const [open, setOpen] = useState<Set<string>>(() => new Set([root.path]));
  const [showTree, setShowTree] = useState(false);
  const everything = sel.size === all.length;
  const [stack, setStack] = useState<T[]>([]);
  const [library, setLibrary] = useState(false);
  const viewing = stack[stack.length - 1] ?? null;
  const loadViewing = useCallback(() => (viewing && browse ? browse(viewing) : Promise.resolve([])), [viewing, browse]);
  const libraryCache = useMemo(() => ({ pending: undefined as Promise<BrowseItem[]> | undefined }), [root, browse, browseLibrary]);
  const loadLibrary = useCallback(async () => {
    if (!browse) return [];
    libraryCache.pending ??= (async () => {
      if (browseLibrary) return browseLibrary(root, all);
      const result: BrowseItem[] = [];
      for (const folder of all) {
        for (const item of await browse(folder)) result.push(item);
      }
      return result;
    })().catch((error: unknown) => { libraryCache.pending = undefined; throw error; });
    return libraryCache.pending;
  }, [all, browse, browseLibrary, root, libraryCache]);

  const toggle = (n: TreeNode, on: boolean) => {
    const next = new Set(sel);
    flatten(n).forEach((c) => (on ? next.add(c.path) : next.delete(c.path)));
    setSel(next);
  };
  const chosen = all.filter((n) => sel.has(n.path));
  const fileCount = chosen.reduce((s, n) => s + n.count, 0);

  const Row = ({ n, depth }: { n: TreeNode; depth: number }) => {
    const isOpen = open.has(n.path);
    const sub = flatten(n);
    const state = sub.every((c) => sel.has(c.path)) ? true : sub.some((c) => sel.has(c.path)) ? "indeterminate" : false;
    return (
      <>
        <div className="flex items-center gap-2 rounded-lg px-2 py-2 hover:bg-accent/60" style={{ paddingLeft: 8 + depth * 22 }}>
          <button
            className={cn("grid size-5 place-items-center text-muted-foreground transition-transform", !n.children.length && "invisible", isOpen && "rotate-90")}
            onClick={() => { const o = new Set(open); if (isOpen) o.delete(n.path); else o.add(n.path); setOpen(o); }}
            aria-label="Expand folder"
          >
            <ChevronRight className="size-4" />
          </button>
          <Checkbox checked={state} onCheckedChange={(v) => toggle(n, v === true)} />
          {isOpen ? <FolderOpen className="size-4 text-primary" /> : <Folder className="size-4 text-primary" />}
          {browse && (n.count > 0 || n.children.length > 0)
            ? <button onClick={() => setStack([n as T])} className="flex-1 truncate text-left text-sm hover:text-primary hover:underline" title="Open folder">{n.name}</button>
            : <span className="flex-1 truncate text-sm">{n.name}</span>}
          <span className="text-xs tabular-nums text-muted-foreground">{n.total.toLocaleString()}</span>
        </div>
        {isOpen && n.children.map((c) => <Row key={c.path} n={c} depth={depth + 1} />)}
      </>
    );
  };

  if (library) return <MediaBrowser title="Entire library" library load={loadLibrary} onBack={() => setLibrary(false)} />;
  if (viewing) return (
    <MediaBrowser
      title={viewing.name}
      load={loadViewing}
      onBack={() => setStack((s) => s.slice(0, -1))}
      subfolders={viewing.children.map((c) => ({ key: c.path, name: c.name, count: c.total }))}
      onOpenSubfolder={(key) => { const c = viewing.children.find((x) => x.path === key); if (c) setStack((s) => [...s, c as T]); }}
    />
  );

  return (
    <div className="mx-auto max-w-2xl animate-rise px-6 py-12">
      <button onClick={onBack} className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Back</button>
      <h2 className="text-3xl font-bold">Crowded in here! Let's make some room.</h2>
      <p className="mt-2 text-muted-foreground">Scan everything, or choose specific folders. Click a folder name to see what's inside.</p>

      <div className="mt-6 grid grid-cols-2 gap-3">
        {[{ k: true, t: "Entire library", d: `${root.total.toLocaleString()} photos & videos` }, { k: false, t: "Choose folders", d: "Browse your media folders" }].map((o) => (
          <Button variant="ghost"
            key={o.t}
            onClick={() => {
              if (o.k) { setLibrary(true); }
              else { setShowTree(true); }
            }}
            aria-expanded={o.k ? undefined : showTree}
            aria-controls={o.k ? undefined : "cloud-folder-tree"}
            className={cn("glass h-auto flex-col items-start gap-1 whitespace-normal rounded-xl p-4 text-left transition-all", (o.k ? !showTree && everything : showTree) && "border-primary ring-1 ring-primary")}
          >
            <div className="font-semibold">{o.t}</div>
            <div className="text-xs text-muted-foreground">{o.d}</div>
          </Button>
        ))}
      </div>

      {showTree && <div id="cloud-folder-tree" className="glass mt-4 max-h-[46vh] overflow-y-auto rounded-2xl p-2">
        <Row n={root} depth={0} />
      </div>}

      <Button variant="hero" size="xl" className="mt-6 w-full" disabled={!fileCount} onClick={() => onScan(chosen)}>
        <ScanSearch className="size-5" /> Find duplicates in {fileCount.toLocaleString()} files
      </Button>
    </div>
  );
}
