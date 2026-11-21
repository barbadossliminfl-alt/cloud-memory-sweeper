import { freshUrl } from "@/lib/fresh-token";
import { useEffect, useMemo, useState } from "react";
import { Play, Maximize2, ArrowLeft, Camera, Check, FileClock, HardDrive, Images, RotateCcw, MapPin, Sparkles, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfirmTrash } from "./FileActions";
import { Viewer } from "./MediaBrowser";
import { MediaThumbnail } from "./MediaThumbnail";
import { createContext, useContext } from "react";
import { fmtBytes } from "./format";
import type { OdFolder } from "@/lib/onedrive.functions";
import { placedItems, findBursts, findClutter, spaceHogs, renamePlan, cameraBreakdown, daysLeft, locationGroups, type PlacedItem } from "@/lib/smart-tools";
import { readVault, forgetTrashed, type VaultEntry } from "@/lib/trash-vault";
import { cn } from "@/lib/utils";
import { SearchBar, useSearchQuery } from "./SearchBar";
import { searchMedia } from "@/lib/media-search";
import { placeLookupKey, verifiedPlaceName } from "@/lib/place-names";
import { Link } from "@tanstack/react-router";

export interface SmartToolActions {
  trashName: string;
  thumb: (id: string) => string;
  /** Full-size image or playable video URL. */
  full: (id: string, kind: "image" | "video" | "audio") => string;
  trash: (ids: string[]) => Promise<void>;
  rename: (items: { id: string; name: string }[]) => Promise<number>;
  restore: (ids: string[]) => Promise<string[]>;
}

const PAGE = 60;

const PreviewCtx = createContext<(item: PlacedItem) => void>(() => {});

function Tile({ item, keep, onToggle, label, thumb }: { item: PlacedItem; keep: boolean; onToggle?: (() => void) | undefined; label?: string | undefined; thumb: (id: string) => string }) {
  const preview = useContext(PreviewCtx);
  const video = item.kind === "video";
  return (
    <div className={cn("group relative overflow-hidden rounded-lg bg-muted ring-2 transition", keep ? "ring-keep" : "ring-destructive")}>
      <button type="button" onClick={onToggle} title={`${item.name}\n${item.folderPath}`} className="block w-full text-left">
        <MediaThumbnail src={thumb(item.id)} name={item.name} video={video} className="aspect-square w-full object-cover" />
        <div className="space-y-0.5 p-1.5 text-[11px]">
          <div className="truncate font-medium">{item.name}</div>
          <div className="flex justify-between text-muted-foreground"><span>{fmtBytes(item.size)}</span>{item.width > 0 && <span>{item.width}×{item.height}</span>}</div>
          <div className={cn("font-semibold", keep ? "text-keep" : "text-destructive")}>{label ?? (keep ? "Keep" : "Trash")}</div>
        </div>
      </button>
      {video
        ? <button type="button" onClick={() => preview(item)} aria-label={`Play ${item.name}`} className="absolute left-1/2 top-[calc(50%-1.75rem)] grid size-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-background/80 text-foreground shadow-lg transition hover:scale-110"><Play className="size-5 fill-current" /></button>
        : <button type="button" onClick={() => preview(item)} aria-label={`View ${item.name}`} className="absolute right-1 top-1 grid size-7 place-items-center rounded-md bg-background/80 text-foreground opacity-0 transition group-hover:opacity-100 focus:opacity-100"><Maximize2 className="size-3.5" /></button>}
    </div>
  );
}

/** Footer that confirms before moving red-marked files to the cloud trash. */
function TrashBar({ ids, items, actions, onDone }: { ids: string[]; items: PlacedItem[]; actions: SmartToolActions; onDone: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const bytes = items.filter((i) => ids.includes(i.id)).reduce((s, i) => s + i.size, 0);
  return (
    <div className="glass sticky bottom-4 mt-6 flex items-center justify-between gap-3 rounded-xl p-3">
      <span className="text-sm text-muted-foreground">{ids.length.toLocaleString()} marked · frees {fmtBytes(bytes)}</span>
      <Button variant="destructive" disabled={!ids.length || busy} onClick={() => setConfirm(true)}><Trash2 className="size-4" />Move {ids.length.toLocaleString()} to Trash</Button>
      <ConfirmTrash open={confirm} onOpenChange={setConfirm} what={`${ids.length} file${ids.length === 1 ? "" : "s"}`} trashName={actions.trashName}
        onConfirm={async () => {
          setBusy(true);
          const id = toast.loading("Moving to trash…");
          try { await actions.trash(ids); toast.success(`Moved ${ids.length} to ${actions.trashName}`, { id }); onDone(); }
          catch (e) { toast.error((e as Error).message, { id }); }
          finally { setBusy(false); }
        }} />
    </div>
  );
}

function useMarks(initial: () => string[]) {
  const [marked, setMarked] = useState<Set<string>>(() => new Set(initial()));
  const toggle = (id: string) => setMarked((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return { marked, setMarked, toggle };
}

function Bursts({ items, actions }: { items: PlacedItem[]; actions: SmartToolActions }) {
  const groups = useMemo(() => findBursts(items), [items]);
  const { marked, setMarked, toggle } = useMarks(() => groups.flatMap((g) => g.items.filter((i) => i.id !== g.bestId).map((i) => i.id)));
  const [limit, setLimit] = useState(20);
  if (!groups.length) return <Empty text="No burst shots found — no photos were taken within 3 seconds of each other." />;
  return <>
    <p className="text-sm text-muted-foreground">{groups.length.toLocaleString()} bursts found. The sharpest shot is kept in green; tap any photo to switch keep / trash.</p>
    <div className="mt-4 space-y-5">
      {groups.slice(0, limit).map((g) => (
        <div key={g.id} className="glass rounded-xl p-3">
          <div className="mb-2 text-xs text-muted-foreground">{new Date(g.items[0]!.capturedAt!).toLocaleString()} · {g.items.length} shots · {g.items[0]!.folderPath}</div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {g.items.map((i) => <Tile key={i.id} item={i} thumb={actions.thumb} keep={!marked.has(i.id)} onToggle={() => toggle(i.id)} label={i.id === g.bestId && !marked.has(i.id) ? "Recommended" : undefined} />)}
          </div>
        </div>
      ))}
    </div>
    {limit < groups.length && <Button variant="outline" className="mt-4 w-full" onClick={() => setLimit((l) => l + 20)}>Show more bursts</Button>}
    <TrashBar ids={[...marked]} items={items} actions={actions} onDone={() => setMarked(new Set())} />
  </>;
}

function Clutter({ items, actions }: { items: PlacedItem[]; actions: SmartToolActions }) {
  const found = useMemo(() => findClutter(items), [items]);
  const reasons = useMemo(() => [...new Set(found.map((f) => f.reason))], [found]);
  const [reason, setReason] = useState<string>("all");
  const shown = found.filter((f) => reason === "all" || f.reason === reason);
  const { marked, setMarked, toggle } = useMarks(() => []);
  const [limit, setLimit] = useState(PAGE);
  if (!found.length) return <Empty text="No screenshots, low-resolution images or messaging downloads found." />;
  return <>
    <div className="flex flex-wrap gap-2">
      {["all", ...reasons].map((r) => <Button key={r} size="sm" variant={reason === r ? "default" : "outline"} onClick={() => setReason(r)}>{r === "all" ? `All (${found.length})` : `${r} (${found.filter((f) => f.reason === r).length})`}</Button>)}
      <Button size="sm" variant="ghost" onClick={() => setMarked(new Set(shown.map((f) => f.item.id)))}>Mark all shown for trash</Button>
    </div>
    <p className="mt-3 text-sm text-muted-foreground">Tap a file to mark it red for the trash.</p>
    <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
      {shown.slice(0, limit).map(({ item, reason: r }) => <Tile key={item.id} item={item} thumb={actions.thumb} keep={!marked.has(item.id)} onToggle={() => toggle(item.id)} label={marked.has(item.id) ? "Trash" : r} />)}
    </div>
    {limit < shown.length && <Button variant="outline" className="mt-4 w-full" onClick={() => setLimit((l) => l + PAGE)}>Show more</Button>}
    <TrashBar ids={[...marked]} items={items} actions={actions} onDone={() => setMarked(new Set())} />
  </>;
}

function Hogs({ items, actions }: { items: PlacedItem[]; actions: SmartToolActions }) {
  const hogs = useMemo(() => spaceHogs(items, 100), [items]);
  const { marked, setMarked, toggle } = useMarks(() => []);
  const total = items.reduce((s, i) => s + i.size, 0);
  const top = hogs.reduce((s, i) => s + i.size, 0);
  return <>
    <div className="grid grid-cols-2 gap-3">
      <Stat label="Your photos & videos" value={fmtBytes(total)} />
      <Stat label="The 100 largest files" value={`${fmtBytes(top)} (${total ? Math.round((top / total) * 100) : 0}%)`} />
    </div>
    <p className="mt-3 text-sm text-muted-foreground">Largest files first. Tap a file to mark it red — the reclaimable total updates below.</p>
    <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
      {hogs.map((i) => <Tile key={i.id} item={i} thumb={actions.thumb} keep={!marked.has(i.id)} onToggle={() => toggle(i.id)} label={marked.has(i.id) ? "Trash" : i.kind === "video" ? "Video" : "Photo"} />)}
    </div>
    <TrashBar ids={[...marked]} items={items} actions={actions} onDone={() => setMarked(new Set())} />
  </>;
}

function Repair({ items, actions }: { items: PlacedItem[]; actions: SmartToolActions }) {
  const plan = useMemo(() => renamePlan(items), [items]);
  const [skip, setSkip] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(100);
  const chosen = plan.filter((p) => !skip.has(p.item.id));
  if (!plan.length) return <Empty text="Every file with a known date already has a clean date-based name." />;
  const run = async () => {
    setBusy(true);
    const id = toast.loading(`Renaming ${chosen.length} files…`);
    try { const n = await actions.rename(chosen.map((p) => ({ id: p.item.id, name: p.name }))); toast.success(`Renamed ${n} files in OneDrive`, { id }); setSkip(new Set()); }
    catch (e) { toast.error((e as Error).message, { id }); }
    finally { setBusy(false); }
  };
  return <>
    <p className="text-sm text-muted-foreground">Renames files to <b>YYYY-MM-DD_HHMMSS</b> using the date the photo was taken, or the date written in its name. Untick any you want to leave alone. Photos without a date stay as they are.</p>
    <div className="glass mt-3 divide-y divide-border rounded-xl">
      {plan.slice(0, limit).map((p) => (
        <label key={p.item.id} className="flex cursor-pointer items-center gap-3 p-2 text-sm">
          <input type="checkbox" className="size-4 accent-keep" checked={!skip.has(p.item.id)} onChange={() => setSkip((s) => { const n = new Set(s); if (n.has(p.item.id)) n.delete(p.item.id); else n.add(p.item.id); return n; })} />
          <span className="min-w-0 flex-1 truncate text-muted-foreground">{p.item.name}</span>
          <span className="text-muted-foreground">→</span>
          <span className="min-w-0 flex-1 truncate font-medium text-keep">{p.name}</span>
          <span className="hidden text-xs text-muted-foreground sm:inline">{p.source}</span>
        </label>
      ))}
    </div>
    {limit < plan.length && <Button variant="outline" className="mt-3 w-full" onClick={() => setLimit((l) => l + 100)}>Show more ({plan.length - limit} left)</Button>}
    <div className="glass sticky bottom-4 mt-6 flex items-center justify-between rounded-xl p-3">
      <span className="text-sm text-muted-foreground">{chosen.length.toLocaleString()} of {plan.length.toLocaleString()} selected</span>
      <Button disabled={!chosen.length || busy} onClick={() => void run()}><FileClock className="size-4" />Rename {chosen.length.toLocaleString()} files</Button>
    </div>
  </>;
}

function Devices({ items, actions }: { items: PlacedItem[]; actions: SmartToolActions }) {
  const groups = useMemo(() => cameraBreakdown(items), [items]);
  const [open, setOpen] = useState<string | null>(null);
  const max = groups[0]?.items.length ?? 1;
  const current = groups.find((g) => g.device === open);
  if (current) return <DeviceFiles group={current} items={items} actions={actions} onBack={() => setOpen(null)} />;
  return <div className="space-y-2">
    {groups.map((g) => (
      <button key={g.device} onClick={() => setOpen(g.device)} className="glass w-full rounded-xl p-3 text-left transition hover:ring-1 hover:ring-primary">
        <div className="flex items-center justify-between gap-2 text-sm"><span className="font-semibold">{g.device}</span><span className="text-muted-foreground">{g.items.length.toLocaleString()} files · {fmtBytes(g.bytes)}</span></div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${(g.items.length / max) * 100}%` }} /></div>
        <div className="mt-2 flex flex-wrap gap-1">{[...g.formats].slice(0, 8).map((f) => <span key={f} className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium">{f}</span>)}</div>
      </button>
    ))}
  </div>;
}

function DeviceFiles({ group, items, actions, onBack, backLabel = "All devices" }: { group: { device: string; items: PlacedItem[] }; items: PlacedItem[]; actions: SmartToolActions; onBack: () => void; backLabel?: string }) {
  const { marked, setMarked, toggle } = useMarks(() => []);
  const [limit, setLimit] = useState(PAGE);
  const sorted = useMemo(() => [...group.items].sort((a, b) => (b.capturedAt ?? b.modified) - (a.capturedAt ?? a.modified)), [group]);
  return <>
    <button onClick={onBack} className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{backLabel}</button>
    <h3 className="text-lg font-semibold">{group.device} <span className="text-sm font-normal text-muted-foreground">· {group.items.length.toLocaleString()} files</span></h3>
    <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
      {sorted.slice(0, limit).map((i) => <Tile key={i.id} item={i} thumb={actions.thumb} keep={!marked.has(i.id)} onToggle={() => toggle(i.id)} />)}
    </div>
    {limit < sorted.length && <Button variant="outline" className="mt-4 w-full" onClick={() => setLimit((l) => l + PAGE)}>Show more</Button>}
    <TrashBar ids={[...marked]} items={items} actions={actions} onDone={() => setMarked(new Set())} />
  </>;
}


const PLACE_KEY = "cb-place-names-v3";
const placeCache = (): Record<string, string> => {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(PLACE_KEY) ?? "{}");
    if (!data || typeof data !== "object" || Array.isArray(data)) return {};
    return Object.fromEntries(Object.entries(data).filter(([, value]) => typeof value === "string"));
  } catch { return {}; }
};
const coordLabel = (lat: number, lon: number) => `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? "N" : "S"}, ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? "E" : "W"}`;

/** Looks up place names one at a time (OpenStreetMap allows 1 per second) and remembers them on this PC. */
function usePlaceNames(points: { key: string; lat: number; lon: number }[]) {
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    setNames(placeCache());
    let stop = false;
    const controller = new AbortController();
    void (async () => {
      for (const p of points) {
        if (stop) return;
        const cacheKey = placeLookupKey(p);
        if (placeCache()[cacheKey]) continue;
        try {
          const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=10&accept-language=en&lat=${p.lat}&lon=${p.lon}`, { signal: controller.signal });
          if (r.ok) {
            const name = verifiedPlaceName(p, await r.json());
            if (name && !stop) {
              const c = { ...placeCache(), [cacheKey]: name };
              setNames(c);
              try { localStorage.setItem(PLACE_KEY, JSON.stringify(c)); } catch { /* Names still work when storage is unavailable. */ }
            }
          }
        } catch { /* offline: keep coordinates */ }
        await new Promise((res) => setTimeout(res, 1100));
      }
    })();
    return () => { stop = true; controller.abort(); };
  }, [points]);
  return names;
}

const fmtMonth = (t: number) => new Date(t).toLocaleDateString(undefined, { month: "short", year: "numeric" });

function Locations({ items, actions }: { items: PlacedItem[]; actions: SmartToolActions }) {
  const { places, noLocation } = useMemo(() => locationGroups(items), [items]);
  const [sort, setSort] = useState<"count" | "recent" | "name">("count");
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(40);
  const names = usePlaceNames(useMemo(() => places.slice(0, limit), [places, limit]));
  const label = (p: { key: string; lat: number; lon: number }) => names[placeLookupKey(p)] ?? coordLabel(p.lat, p.lon);
  const sorted = useMemo(() => [...places].sort((a, b) => sort === "recent" ? b.last - a.last : sort === "name" ? label(a).localeCompare(label(b)) : b.items.length - a.items.length), [places, sort, names]);
  if (open === "none") return <DeviceFiles group={{ device: "No location data", items: noLocation }} items={items} actions={actions} onBack={() => setOpen(null)} backLabel="All places" />;
  const current = places.find((p) => p.key === open);
  if (current) return <DeviceFiles group={{ device: label(current), items: current.items }} items={items} actions={actions} onBack={() => setOpen(null)} backLabel="All places" />;
  if (!places.length) return <Empty text="None of your photos or videos have location data yet. If you loaded OneDrive before this update, tap Sync in File Management to read locations." />;
  return <>
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-muted-foreground">{places.length.toLocaleString()} places · sort by</span>
      {([["count", "Most files"], ["recent", "Newest"], ["name", "A–Z"]] as const).map(([v, t]) => <Button key={v} size="sm" variant={sort === v ? "default" : "outline"} onClick={() => setSort(v)}>{t}</Button>)}
    </div>
    <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {sorted.slice(0, limit).map((p) => (
        <button key={p.key} onClick={() => setOpen(p.key)} className="glass overflow-hidden rounded-xl text-left transition hover:ring-1 hover:ring-primary">
          <MediaThumbnail src={actions.thumb(p.items[0]!.id)} name={p.items[0]!.name} video={p.items[0]!.kind === "video"} className="aspect-video w-full object-cover" />
          <div className="p-3">
            <div className="flex items-center gap-1.5 font-semibold"><MapPin className="size-4 shrink-0 text-primary" /><span className="truncate">{label(p)}</span></div>
            <div className="mt-1 text-xs text-muted-foreground">{p.items.length.toLocaleString()} files · {fmtBytes(p.bytes)} · {fmtMonth(p.first) === fmtMonth(p.last) ? fmtMonth(p.first) : `${fmtMonth(p.first)} – ${fmtMonth(p.last)}`}</div>
          </div>
        </button>
      ))}
    </div>
    {limit < sorted.length && <Button variant="outline" className="mt-4 w-full" onClick={() => setLimit((l) => l + 40)}>Show more places</Button>}
    {noLocation.length > 0 && <button onClick={() => setOpen("none")} className="glass mt-4 w-full rounded-xl p-3 text-left text-sm transition hover:ring-1 hover:ring-primary"><span className="font-semibold">No location data</span> <span className="text-muted-foreground">· {noLocation.length.toLocaleString()} files</span></button>}
  </>;
}

function Vault({ actions }: { actions: SmartToolActions }) {
  const [entries, setEntries] = useState<VaultEntry[]>(() => readVault());
  const [busy, setBusy] = useState(false);
  const restore = async (ids: string[]) => {
    setBusy(true);
    const id = toast.loading("Restoring from the OneDrive Recycle Bin…");
    try {
      const done = await actions.restore(ids);
      forgetTrashed(done); setEntries(readVault());
      if (done.length < ids.length) toast.error(`Restored ${done.length}; ${ids.length - done.length} couldn't be restored (they may already be gone).`, { id });
      else toast.success(`Restored ${done.length} file${done.length === 1 ? "" : "s"} — tap Sync to see them in your folders.`, { id });
    } catch (e) { toast.error((e as Error).message, { id }); }
    finally { setBusy(false); }
  };
  if (!entries.length) return <Empty text="Nothing here yet. Files you move to the trash from Cloud Breeze appear here for 30 days so you can restore them." />;
  return <>
    <div className="flex items-center justify-between gap-2">
      <p className="text-sm text-muted-foreground">Files Cloud Breeze moved to {actions.trashName}. OneDrive empties them after 30 days.</p>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void restore(entries.map((e) => e.id))}><RotateCcw className="size-4" />Restore all</Button>
    </div>
    <div className="glass mt-3 divide-y divide-border rounded-xl">
      {entries.slice(0, 300).map((e) => {
        const d = daysLeft(e.deletedAt);
        return (
          <div key={e.id} className="flex items-center gap-3 p-2 text-sm">
            <span className="min-w-0 flex-1 truncate">{e.name}</span>
            <span className="text-xs text-muted-foreground">{fmtBytes(e.size)}</span>
            <span className={cn("w-24 text-right text-xs", d <= 5 ? "text-destructive" : "text-muted-foreground")}>{d} day{d === 1 ? "" : "s"} left</span>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void restore([e.id])}><Undo2 className="size-4" />Restore</Button>
          </div>
        );
      })}
    </div>
  </>;
}

const Empty = ({ text }: { text: string }) => <div className="glass grid place-items-center rounded-xl p-10 text-center text-sm text-muted-foreground"><Check className="mb-2 size-6 text-keep" />{text}</div>;
const Stat = ({ label, value }: { label: string; value: string }) => <div className="glass rounded-xl p-3"><div className="text-xs text-muted-foreground">{label}</div><div className="text-lg font-semibold">{value}</div></div>;

export function SmartTools({ root, actions, onBack }: { root: OdFolder; actions: SmartToolActions; onBack: () => void }) {
  const all = useMemo(() => placedItems(root), [root]);
  const [query, setQuery] = useState("");
  const deferredQuery = useSearchQuery(query);
  const items = useMemo(() => searchMedia(all, deferredQuery), [all, deferredQuery]);
  // Only the open tab runs its analysis; hidden tabs stay unmounted.
  const [tab, setTab] = useState("bursts");
  const [viewing, setViewing] = useState<PlacedItem | null>(null);
  const tabs = [
    { v: "bursts", t: "Burst Cleaner", i: Images },
    { v: "clutter", t: "Clutter Sweeper", i: Sparkles },
    { v: "hogs", t: "Space Hogs", i: HardDrive },
    { v: "repair", t: "Name Repair", i: FileClock },
    { v: "devices", t: "Devices", i: Camera },
    { v: "locations", t: "Locations", i: MapPin },
    { v: "vault", t: "Trash Vault", i: RotateCcw },
  ];
  return (
    <PreviewCtx.Provider value={setViewing}>
    {viewing && <Viewer item={{ id: viewing.id, name: viewing.name, kind: viewing.kind, modified: viewing.modified, thumb: actions.thumb(viewing.id), full: actions.full(viewing.id, viewing.kind) }} onClose={() => setViewing(null)} />}
    <div className="mx-auto max-w-5xl animate-rise px-6 py-10">
      <button onClick={onBack} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Back</button>
      <h2 className="text-3xl font-bold">Smart Tools</h2>
      <p className="mt-1 text-muted-foreground">{query.trim() ? `${items.length.toLocaleString()} of ${all.length.toLocaleString()} photos & videos match` : `${all.length.toLocaleString()} photos & videos ready — no scanning needed.`}</p>
      <SearchBar value={query} onChange={setQuery} className="mt-4" />
      <Tabs value={tab} onValueChange={setTab} className="mt-6">
        <TabsList className="h-auto flex-wrap justify-start">
          {tabs.map(({ v, t, i: Icon }) => <TabsTrigger key={v} value={v} className="gap-1.5"><Icon className="size-4" />{t}</TabsTrigger>)}
        </TabsList>
        <TabsContent value="bursts" className="mt-4">{tab === "bursts" && <Bursts items={items} actions={actions} />}</TabsContent>
        <TabsContent value="clutter" className="mt-4">{tab === "clutter" && <Clutter items={items} actions={actions} />}</TabsContent>
        <TabsContent value="hogs" className="mt-4">{tab === "hogs" && <Hogs items={items} actions={actions} />}</TabsContent>
        <TabsContent value="repair" className="mt-4">{tab === "repair" && <Repair items={items} actions={actions} />}</TabsContent>
        <TabsContent value="devices" className="mt-4">{tab === "devices" && <Devices items={items} actions={actions} />}</TabsContent>
        <TabsContent value="locations" className="mt-4">
          <Button asChild variant="outline" className="mb-4"><Link to="/location-check"><MapPin className="size-4" />Check photo GPS with AI</Link></Button>
          {tab === "locations" && <Locations items={items} actions={actions} />}
        </TabsContent>
        <TabsContent value="vault" className="mt-4"><Vault actions={actions} /></TabsContent>
      </Tabs>
    </div>
    </PreviewCtx.Provider>
  );
}
