import { useCallback, useMemo, useState } from "react";
import { Lock, LockOpen, MoreHorizontal, RefreshCw } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu";
import { NewFolderDialog, ConfirmTrash, NewPrivateFolderDialog, UnlockDialog } from "./FileActions";
import { ResetPinDialog } from "./ResetPinDialog";
import { RecoveryKeyDialog } from "./RecoveryKeyDialog";
import { EncryptFolderDialog, EncryptPromptDialog } from "./EncryptDialogs";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";

/** Cloud file operations the folder tree can perform; the owner updates the tree after each. */
export interface TreeFileOps<T> {
  trashName: string;
  /** Re-reads the cloud so changes made outside the app show up. */
  refresh?: () => Promise<void>;
  createFolder: (parent: T, name: string) => Promise<void>;
  deleteFolder: (folder: T) => Promise<void>;
  deleteFiles: (ids: string[]) => Promise<void>;
  renameFile?: (id: string, name: string) => Promise<void>;
  paste: (ids: string[], dest: T, mode: "cut" | "copy") => Promise<void>;
  pasteFolder?: (folder: T, dest: T, mode: "cut" | "copy") => Promise<void>;
  /** PIN-protected folders. */
  isPrivate?: (folder: T) => boolean;
  /** Create/reset resolve to the folder's new one-time recovery key. */
  createPrivateFolder?: (parent: T, name: string, pin: string) => Promise<{ recoveryKey: string; folder: T }>;
  /** AES-encrypted private folders (no PIN recovery). */
  isEncrypted?: (folder: T) => boolean;
  encryptFolder?: (folder: T, pin: string, onProgress: (done: number, total: number) => void) => Promise<void>;
  browseEncrypted?: (folder: T, pin: string) => Promise<BrowseItem[]>;
  unlock?: (folder: T, pin: string) => Promise<boolean>;
  resetPin?: (folder: T, pin: string) => Promise<string>;
  resetPinWithKey?: (folder: T, key: string, pin: string) => Promise<string>;
}
import { MediaBrowser, type BrowseItem } from "./MediaBrowser";
import { SmartTools, type SmartToolActions } from "./SmartTools";
import type { OdFolder } from "@/lib/onedrive.functions";
import { ChevronRight, Folder, FolderOpen, ScanSearch, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { flattenTree as flatten, type TreeNode } from "@/lib/dedupe/sources";
import { cn } from "@/lib/utils";
import { SearchBar } from "./SearchBar";

export function FolderPicker<T extends TreeNode>({ root, onScan, onBack, browse, browseLibrary, ops, smartTools }: { smartTools?: SmartToolActions | undefined; ops?: TreeFileOps<T> | undefined; root: T; onScan: (f: T[]) => void; onBack: () => void; sourceName: string; browse?: (n: T) => Promise<BrowseItem[]>; browseLibrary?: (root: T, folders: T[]) => Promise<BrowseItem[]> }) {
  const all = useMemo(() => flatten(root), [root]);
  const [sel, setSel] = useState<Set<string>>(() => new Set(all.map((n) => n.path)));
  const [open, setOpen] = useState<Set<string>>(() => new Set([root.path]));
  const [showTree, setShowTree] = useState(false);
  const [folderQuery, setFolderQuery] = useState("");
  const everything = sel.size === all.length;
  // Private folders stay locked (hidden from browsing, library, tools and scans) until their PIN is entered this session.
  const [unlocked, setUnlocked] = useState<Set<string>>(() => new Set());
  const [privateIn, setPrivateIn] = useState<T | null>(null);
  const [unlocking, setUnlocking] = useState<T | null>(null);
  const [resetting, setResetting] = useState<T | null>(null);
  const isPriv = (n: TreeNode) => !!ops?.isPrivate?.(n as T);
  const isEnc = (n: TreeNode) => !!ops?.isEncrypted?.(n as T);
  // PINs of unlocked encrypted folders stay in memory only, to derive their AES key while open.
  const [pins, setPins] = useState<Map<string, string>>(() => new Map());
  const [created, setCreated] = useState<{ folder: T; pin: string; key: string } | null>(null);
  const [encrypting, setEncrypting] = useState<T | null>(null);
  const runEncrypt = async (f: T, pin: string) => {
    if (!ops?.encryptFolder) return;
    const id = toast.loading(`Encrypting ${f.name}…`);
    try {
      await ops.encryptFolder(f, pin, (d, t) => toast.loading(`Encrypting ${f.name}… ${d} of ${t}`, { id }));
      setPins((m) => new Map(m).set(f.path, pin));
      toast.success(`${f.name} is encrypted`, { id });
    } catch (e) { toast.error((e as Error).message || "Couldn't encrypt the folder.", { id }); throw e; }
  };
  const locked = (n: TreeNode) => isPriv(n) && !unlocked.has(n.path);
  const lockedPaths = all.filter(locked).map((n) => n.path);
  const hidden = (n: TreeNode) => lockedPaths.some((p) => n.path === p || n.path.startsWith(p + "/"));
  const visibleAll = all.filter((n) => !hidden(n));
  const prune = (n: T): T => ({ ...n, children: n.children.filter((c) => !hidden(c)).map((c) => prune(c as T)) });
  const openFolder = (n: T) => { if (locked(n)) setUnlocking(n); else setStack([n]); };
  // Folders are remembered by path so the view survives tree updates after file operations.
  const [stackPaths, setStackPaths] = useState<string[]>([]);
  const byPath = useMemo(() => new Map(all.map((n) => [n.path, n as T])), [all]);
  const stack = stackPaths.map((p) => byPath.get(p)).filter((n): n is T => !!n);
  const setStack = (f: T[] | ((s: T[]) => T[])) => setStackPaths((typeof f === "function" ? f(stack) : f).map((n) => n.path));
  const [library, setLibrary] = useState(false);
  const [tools, setTools] = useState(false);
  const viewing = stack[stack.length - 1] ?? null;
  const [clip, setClip] = useState<{ mode: "cut" | "copy"; ids: string[] } | null>(null);
  const [newIn, setNewIn] = useState<T | null>(null);
  const [trashFolder, setTrashFolder] = useState<T | null>(null);
  const [recovery, setRecovery] = useState<{ folder: string; key: string } | null>(null);
  const [syncing, setSyncing] = useState(false);
  const sync = async () => {
    if (!ops?.refresh || syncing) return;
    setSyncing(true);
    const id = toast.loading("Checking OneDrive for updates…");
    try { await ops.refresh(); toast.success("Up to date with your cloud", { id }); }
    catch (e) { toast.error((e as Error).message || "Couldn't check for updates.", { id }); }
    finally { setSyncing(false); }
  };
  const attempt = async (f: () => Promise<void>, ok: string) => { try { await f(); toast.success(ok); } catch (e) { toast.error((e as Error).message || "That didn't work. Please try again."); throw e; } };
  const pasteInto = async (dest: T) => {
    if (!clip || !ops) return;
    await attempt(() => ops.paste(clip.ids, dest, clip.mode), `${clip.mode === "cut" ? "Moved" : "Copied"} ${clip.ids.length} file${clip.ids.length === 1 ? "" : "s"} to ${dest.name}`);
    if (clip.mode === "cut") setClip(null);
  };
  const [folderClip, setFolderClip] = useState<{ mode: "cut" | "copy"; folder: T } | null>(null);
  const pasteFolderInto = async (dest: T) => {
    if (!folderClip || !ops?.pasteFolder) return;
    const { mode, folder } = folderClip;
    if (dest.path === folder.path || dest.path.startsWith(folder.path + "/")) { toast.error("A folder can't go inside itself."); return; }
    await attempt(() => ops.pasteFolder!(folder, dest, mode), `${mode === "cut" ? "Moved" : "Copied"} ${folder.name} to ${dest.name}`);
    if (mode === "cut") setFolderClip(null);
  };
  // Same file actions everywhere: folder view pastes into that folder, Entire Library pastes into the drive root.
  const fileActions = (dest: T) => !ops ? undefined : {
    clipboard: clip && { mode: clip.mode, count: clip.ids.length },
    trashName: ops.trashName,
    onCut: (ids: string[]) => { setClip({ mode: "cut", ids }); toast(`${ids.length} cut — open a folder and paste`); },
    onCopy: (ids: string[]) => { setClip({ mode: "copy", ids }); toast(`${ids.length} copied — open a folder and paste`); },
    onPaste: () => pasteInto(dest).catch(() => {}),
    onClearClipboard: () => setClip(null),
    onDelete: (ids: string[]) => attempt(() => ops.deleteFiles(ids), `Moved ${ids.length} to ${ops.trashName}`).catch(() => {}),
    onNewFolder: (name: string) => attempt(() => ops.createFolder(dest, name), `Created ${name}`),
    onRename: ops.renameFile,
  };
  const viewingPin = viewing ? pins.get(viewing.path) : undefined;
  const viewingEnc = !!viewing && isEnc(viewing) && !!viewingPin && !!ops?.browseEncrypted;
  const loadViewing = useCallback(async () => {
    if (!viewing) return [];
    if (viewingEnc) { const plain = browse ? await browse(viewing) : []; return [...await ops!.browseEncrypted!(viewing, viewingPin!), ...plain]; }
    return browse ? browse(viewing) : [];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewing, browse, viewingEnc, viewingPin]);
  const libraryCache = useMemo(() => ({ pending: undefined as Promise<BrowseItem[]> | undefined }), [root, browse, browseLibrary]);
  const loadLibrary = useCallback(async () => {
    if (!browse) return [];
    libraryCache.pending ??= (async () => {
      if (browseLibrary) return browseLibrary(root, visibleAll);
      const result: BrowseItem[] = [];
      for (const folder of visibleAll) {
        for (const item of await browse(folder)) result.push(item);
      }
      return result;
    })().catch((error: unknown) => { libraryCache.pending = undefined; throw error; });
    return libraryCache.pending;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, browse, browseLibrary, root, libraryCache, lockedPaths.join("|")]);

  const toggle = (n: TreeNode, on: boolean) => {
    const next = new Set(sel);
    flatten(n).forEach((c) => (on ? next.add(c.path) : next.delete(c.path)));
    setSel(next);
  };
  const chosen = visibleAll.filter((n) => sel.has(n.path));
  const fileCount = chosen.reduce((s, n) => s + n.count, 0);

  const menuItems = (n: T, Item: typeof DropdownMenuItem) => !ops ? null : (<>
              <Item onSelect={() => setNewIn(n as T)}>New folder inside</Item>
              {ops.createPrivateFolder && !locked(n) && <Item onSelect={() => setPrivateIn(n as T)}>New private folder (PIN)</Item>}
              {isPriv(n) && (locked(n)
                ? <Item onSelect={() => setUnlocking(n as T)}>Unlock with PIN</Item>
                : <Item onSelect={() => { setUnlocked((u) => { const x = new Set(u); x.delete(n.path); return x; }); setPins((m) => { const x = new Map(m); x.delete(n.path); return x; }); }}>Lock folder</Item>)}
              {ops.encryptFolder && isPriv(n) && (!isEnc(n) || n.count > 0) && <Item onSelect={() => setEncrypting(n as T)}>Encrypt Folder</Item>}
              {clip && <Item onSelect={() => void pasteInto(n as T).catch(() => {})}>Paste {clip.ids.length} here</Item>}
              {ops.pasteFolder && n.path !== root.path && <Item onSelect={() => { setFolderClip({ mode: "cut", folder: n as T }); toast(`${n.name} cut — right-click a folder to paste`); }}>Cut folder</Item>}
              {ops.pasteFolder && n.path !== root.path && <Item onSelect={() => { setFolderClip({ mode: "copy", folder: n as T }); toast(`${n.name} copied — right-click a folder to paste`); }}>Copy folder</Item>}
              {folderClip && <Item onSelect={() => void pasteFolderInto(n as T).catch(() => {})}>Paste folder "{folderClip.folder.name}" here</Item>}
              {n.path !== root.path && <Item className="text-destructive" onSelect={() => setTrashFolder(n as T)}>Delete folder</Item>}
  </>);
  const Row = ({ n, depth }: { n: TreeNode; depth: number }) => {
    const isOpen = open.has(n.path);
    const sub = flatten(n);
    const state = sub.every((c) => sel.has(c.path)) ? true : sub.some((c) => sel.has(c.path)) ? "indeterminate" : false;
    return (
      <>
        <ContextMenu><ContextMenuTrigger asChild disabled={!ops}>
        <div className="flex items-center gap-2 rounded-lg px-2 py-2 hover:bg-accent/60" style={{ paddingLeft: 8 + depth * 22 }}>
          <button
            className={cn("grid size-5 place-items-center text-muted-foreground transition-transform", !n.children.length && "invisible", isOpen && "rotate-90")}
            onClick={() => { const o = new Set(open); if (isOpen) o.delete(n.path); else o.add(n.path); setOpen(o); }}
            aria-label="Expand folder"
          >
            <ChevronRight className="size-4" />
          </button>
          <Checkbox checked={state} onCheckedChange={(v) => toggle(n, v === true)} />
          {isPriv(n) ? (locked(n) ? <Lock className="size-4 text-primary" aria-label="Locked private folder" /> : <LockOpen className="size-4 text-primary" aria-label="Unlocked private folder" />) : null}{isEnc(n) && <ShieldCheck className="size-4 text-keep" aria-label="Encrypted folder" />}{isPriv(n) ? null : isOpen ? <FolderOpen className="size-4 text-primary" /> : <Folder className="size-4 text-primary" />}
          {browse && (n.count > 0 || n.children.length > 0 || isPriv(n))
            ? <button onClick={() => openFolder(n as T)} className="flex-1 truncate text-left text-sm hover:text-primary hover:underline" title="Open folder">{n.name}</button>
            : <span className="flex-1 truncate text-sm">{n.name}</span>}
          <span className="text-xs tabular-nums text-muted-foreground">{locked(n) ? "Locked" : n.total.toLocaleString()}</span>
          {ops && <DropdownMenu>
            <DropdownMenuTrigger asChild><button className="grid size-6 place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground" aria-label={`Actions for ${n.name}`}><MoreHorizontal className="size-4" /></button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {menuItems(n as T, DropdownMenuItem)}
            </DropdownMenuContent>
          </DropdownMenu>}
        </div>
        </ContextMenuTrigger>
        {ops && <ContextMenuContent>{menuItems(n as T, ContextMenuItem as unknown as typeof DropdownMenuItem)}</ContextMenuContent>}
        </ContextMenu>
        {isOpen && !locked(n) && n.children.map((c) => <Row key={c.path} n={c} depth={depth + 1} />)}
      </>
    );
  };

  if (tools && smartTools) return <SmartTools root={prune(root) as unknown as OdFolder} actions={smartTools} onBack={() => setTools(false)} />;
  if (library) return <MediaBrowser title="Entire library" library load={loadLibrary} onBack={() => setLibrary(false)} actions={fileActions(root)} />;
  if (viewing) return (
    <MediaBrowser
      title={viewing.name}
      load={loadViewing}
      onBack={() => setStack((s) => s.slice(0, -1))}
      subfolders={viewing.children.filter((c) => !locked(c)).map((c) => ({ key: c.path, name: c.name, count: c.total }))}
      actions={viewingEnc ? undefined : fileActions(viewing)}
      onOpenSubfolder={(key) => { const c = viewing.children.find((x) => x.path === key); if (c) setStack((s) => [...s, c as T]); }}
    />
  );

  return (
    <div className="mx-auto max-w-2xl animate-rise px-6 py-12">
      <div className="mb-6 flex items-center justify-between gap-3">
        <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Back</button>
        {ops?.refresh && <Button variant="outline" size="sm" onClick={() => void sync()} disabled={syncing}>
          <RefreshCw className={cn("size-4", syncing && "animate-spin")} />{syncing ? "Syncing…" : "Sync / Check for Cloud Updates"}
        </Button>}
      </div>
      <h2 className="text-3xl font-bold">Crowded in here! Let's make some room.</h2>
      <p className="mt-2 text-muted-foreground">Scan everything, or choose specific folders. Click a folder name to see what's inside. Right-click a folder (or tap ⋯) to cut, copy, paste, delete or add folders.</p>

      <div className={cn("mt-6 grid gap-3", smartTools ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-2")}>
        {[{ k: true, t: "Entire library", d: "Browse everything" }, { k: false, t: "File Management", d: "Organize your media " }].map((o) => (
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
        {smartTools && <Button variant="ghost" onClick={() => setTools(true)} className="glass h-auto flex-col items-start gap-1 whitespace-normal rounded-xl p-4 text-left transition-all">
          <div className="font-semibold">Smart Tools</div>
          <div className="text-xs text-muted-foreground">Bursts, clutter, space hogs, renames & trash vault</div>
        </Button>}
      </div>

      {showTree && <div id="cloud-folder-tree" className="glass mt-4 max-h-[46vh] overflow-y-auto rounded-2xl p-2">
        <SearchBar value={folderQuery} onChange={setFolderQuery} placeholder="Search folders by name…" className="mb-2" />
        {folderQuery.trim() ? (() => {
          const words = folderQuery.toLowerCase().trim().split(/\s+/);
          const hits: TreeNode[] = [];
          const walk = (n: TreeNode) => { if (n !== root && words.every((w) => n.path.toLowerCase().includes(w))) hits.push(n); if (!locked(n)) n.children.forEach(walk); };
          walk(root);
          return hits.length ? hits.slice(0, 200).map((n) => <Row key={n.path} n={n} depth={0} />) : <p className="p-4 text-center text-sm text-muted-foreground">No folders match “{folderQuery}”.</p>;
        })() : <Row n={root} depth={0} />}
      </div>}
      {ops && <>
        {ops.createPrivateFolder && <NewPrivateFolderDialog open={!!privateIn} onOpenChange={(o) => !o && setPrivateIn(null)} onCreate={async (name, pin) => { const p = privateIn; if (p) { await attempt(async () => { const r = await ops.createPrivateFolder!(p, name, pin); if (ops.encryptFolder) setCreated({ folder: r.folder, pin, key: r.recoveryKey }); else setRecovery({ folder: name, key: r.recoveryKey }); }, `Created private folder ${name}`); setOpen((o) => new Set([...o, p.path])); } }} />}
        {ops.unlock && <UnlockDialog folder={unlocking?.name ?? null} onOpenChange={(o) => !o && setUnlocking(null)} onResetPin={ops.resetPin && !(unlocking && isEnc(unlocking)) ? () => { const f = unlocking; setUnlocking(null); setResetting(f); } : undefined} onUnlock={async (pin) => {
          const f = unlocking; if (!f) return false;
          try { const ok = await ops.unlock!(f, pin); if (ok) { setUnlocked((u) => new Set([...u, f.path])); setPins((m) => new Map(m).set(f.path, pin)); toast.success(`${f.name} unlocked`); } return ok; }
          catch (e) { toast.error((e as Error).message || "Couldn't check the PIN."); return false; }
        }} />}
        {ops.resetPin && <ResetPinDialog folder={resetting?.name ?? null} onOpenChange={(o) => !o && setResetting(null)} onReset={async (pin) => {
          const f = resetting; if (!f) return;
          await attempt(async () => { setRecovery({ folder: f.name, key: await ops.resetPin!(f, pin) }); }, `PIN reset for ${f.name}`);
        }} onResetWithKey={ops.resetPinWithKey ? async (key, pin) => {
          const f = resetting; if (!f) return;
          await attempt(async () => { setRecovery({ folder: f.name, key: await ops.resetPinWithKey!(f, key, pin) }); }, `PIN reset for ${f.name}`);
        } : undefined} />}
        <RecoveryKeyDialog value={recovery} onDone={() => setRecovery(null)} />
        <EncryptPromptDialog folder={created?.folder.name ?? null}
          onYes={() => { const c = created; setCreated(null); if (c) { setUnlocked((u) => new Set([...u, c.folder.path])); void runEncrypt(c.folder, c.pin).catch(() => setRecovery({ folder: c.folder.name, key: c.key })); } }}
          onLater={() => { const c = created; setCreated(null); if (c) setRecovery({ folder: c.folder.name, key: c.key }); }} />
        <EncryptFolderDialog folder={encrypting?.name ?? null} initialPin={encrypting ? pins.get(encrypting.path) : undefined} fileCount={encrypting ? encrypting.count + ((encrypting as unknown as OdFolder).music?.length ?? 0) : 0}
          onOpenChange={(o) => !o && setEncrypting(null)}
          onEncrypt={async (pin) => { const f = encrypting; if (!f) return; await runEncrypt(f, pin); setUnlocked((u) => new Set([...u, f.path])); }} />
        <NewFolderDialog open={!!newIn} onOpenChange={(o) => !o && setNewIn(null)} onCreate={async (name) => { if (newIn) { await attempt(() => ops.createFolder(newIn, name), `Created ${name}`); setOpen((o) => new Set([...o, newIn.path])); } }} />
        <ConfirmTrash open={!!trashFolder} onOpenChange={(o) => !o && setTrashFolder(null)} what={`"${trashFolder?.name ?? ""}" and everything in it`} trashName={ops.trashName}
          onConfirm={() => { const f = trashFolder; if (f) void attempt(() => ops.deleteFolder(f), `Moved ${f.name} to ${ops.trashName}`).catch(() => {}); }} />
      </>}

      <Button variant="hero" size="xl" className="mt-6 w-full" disabled={!fileCount} onClick={() => onScan(chosen)}>
        <ScanSearch className="size-5" /> Find duplicates in {fileCount.toLocaleString()} files
      </Button>
    </div>
  );
}
