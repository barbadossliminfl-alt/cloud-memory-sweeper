import { useMemo, useState } from "react";
import { Check, Trash2, Play, Maximize2, Crown, X, RotateCcw, ChevronLeft, ChevronRight, Loader2, Image, Film } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { DuplicateGroup, MediaItem } from "@/lib/dedupe/types";
import { fmtBytes, fmtDur } from "./format";
import { cn } from "@/lib/utils";
import { freshUrl } from "@/lib/fresh-token";
import { Viewer } from "./MediaBrowser";
import { MediaThumbnail } from "./MediaThumbnail";
import { SearchBar, useSearchQuery } from "./SearchBar";
import { searchMedia } from "@/lib/media-search";
import { groupDate, yearPages, initialMarked, selectedForYear, filterByKind, type ReviewKind } from "@/lib/dedupe/review";

export function ReviewScreen({ groups, trashName, onConfirm, onRestart }: {
  groups: DuplicateGroup[]; trashName: string;
  onConfirm: (items: MediaItem[]) => Promise<string[]>; onRestart: () => void;
}) {
  // ids marked for deletion — default: everything except the best of each group
  const [marked, setMarked] = useState<Set<string>>(
    () => initialMarked(groups),
  );
  const [view, setView] = useState<MediaItem | null>(null);
  const [confirm, setConfirm] = useState(false);

  const [kind, setKind] = useState<ReviewKind>("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [completed, setCompleted] = useState<Set<string>>(new Set());
  // A duplicate set stays visible when any of its files matches the search, so sets are never split.
  const deferredQuery = useSearchQuery(query);
  const shown = useMemo(() => filterByKind(groups, kind).filter((g) => !deferredQuery.trim() || searchMedia(g.items, deferredQuery).length > 0), [groups, kind, deferredQuery]);
  const pages = useMemo(() => yearPages(shown), [shown]);
  // Counts for the photo / video buttons, so the user can see what each one holds.
  const counts = useMemo(() => ({ image: filterByKind(groups, "image").length, video: filterByKind(groups, "video").length }), [groups]);
  // Switching filter can leave fewer pages than before, so never point past the end.
  const safePage = Math.min(page, Math.max(pages.length - 1, 0));
  const current = pages[safePage];
  const pageKey = current ? `${current.year}-${current.part}` : "";
  const label = current ? (current.parts > 1 ? `${current.year} · page ${current.part} of ${current.parts}` : current.year) : "";
  const visibleGroups = (current?.groups ?? []).map((group) => ({ ...group, items: group.items.filter((item) => !removed.has(item.id)) }));
  const doomed = selectedForYear(visibleGroups, marked);
  const moveToTrash = async () => {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const gone = await onConfirm(doomed);
      setRemoved((previous) => new Set([...previous, ...gone]));
      setMarked((previous) => new Set([...previous].filter((id) => !gone.includes(id))));
      if (gone.length === doomed.length && current && kind === "all") setCompleted((previous) => new Set([...previous, pageKey]));
      else setError(`${doomed.length - gone.length} files could not be moved. They remain selected for retry.`);
      setConfirm(false);
    } catch { setError("Files could not be moved. Please try again."); setConfirm(false); }
    finally { setBusy(false); }
  };
  const bytes = doomed.reduce((s, i) => s + i.size, 0);
  const kindWord = kind === "image" ? "photo" : kind === "video" ? "video" : "file";

  const toggle = (id: string) => setMarked((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const setGroup = (g: DuplicateGroup, mode: "all" | "none" | "auto") =>
    setMarked((m) => {
      const n = new Set(m);
      g.items.forEach((i) => {
        const del = mode === "all" || (mode === "auto" && i.id !== g.bestId);
        if (del) n.add(i.id); else n.delete(i.id);
      });
      return n;
    });

  if (!groups.length)
    return (
      <div className="grid min-h-[70vh] place-items-center text-center animate-rise">
        <div>
          <div className="mx-auto grid size-16 place-items-center rounded-full bg-keep/15 text-keep"><Check className="size-8" /></div>
          <h2 className="mt-6 text-3xl font-bold">No duplicates found</h2>
          <p className="mt-2 text-muted-foreground">Your library is already tidy.</p>
          <Button variant="hero" size="xl" className="mt-8" onClick={onRestart}>Scan something else</Button>
        </div>
      </div>
    );

  if (!shown.length && query.trim())
    return (
      <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
        <SearchBar value={query} onChange={(v) => { setQuery(v); setPage(0); }} />
        <p className="mt-12 text-center text-muted-foreground">No duplicate sets match “{query}”.</p>
      </div>
    );

  if (!shown.length)
    return (
      <div className="grid min-h-[70vh] place-items-center text-center animate-rise">
        <div>
          <div className="mx-auto grid size-16 place-items-center rounded-full bg-secondary text-muted-foreground">{kind === "video" ? <Film className="size-8" /> : <Image className="size-8" />}</div>
          <h2 className="mt-6 text-3xl font-bold">No {kind === "video" ? "videos" : "photos"} in these duplicates</h2>
          <p className="mt-2 text-muted-foreground">All {groups.length} duplicate sets are {kind === "video" ? "photos" : "videos"}.</p>
          <Button variant="hero" size="xl" className="mt-8" onClick={() => setKind("all")}>Show all files</Button>
        </div>
      </div>
    );

  return (
    <div className="mx-auto max-w-6xl px-4 pb-44 pt-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4 animate-rise">
        <div>
          <h2 className="text-3xl font-bold">Duplicate review · {label}</h2>
          <p className="mt-2 text-muted-foreground">
            {current?.groups.length} duplicate sets on this page · {shown.length} total
          </p>
        </div>
        <Button variant="ghost" onClick={onRestart}><RotateCcw />Start over</Button>
      </div>

      <SearchBar value={query} onChange={(v) => { setQuery(v); setPage(0); }} className="mt-6" />
      <div className="mt-3 flex flex-wrap gap-2" aria-label="File type filters">
        {([{ kind: "all", label: "All files", icon: null }, { kind: "image", label: "Photos", icon: Image }, { kind: "video", label: "Videos", icon: Film }] as const).map((filter) => (
          <Button key={filter.kind} size="sm" variant={kind === filter.kind ? "default" : "outline"} aria-pressed={kind === filter.kind}
            onClick={() => { setKind((previous) => previous === filter.kind ? "all" : filter.kind); setPage(0); window.scrollTo(0, 0); }}>
            {filter.icon && <filter.icon className="size-4" />}{filter.label}
            <span className="text-xs text-muted-foreground">{filter.kind === "all" ? groups.length : counts[filter.kind]}</span>
          </Button>
        ))}
      </div>

      <nav aria-label="Review years" className="glass mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl px-3 py-2">
        <Button variant="outline" disabled={safePage === 0 || busy} onClick={() => { setPage(safePage - 1); window.scrollTo(0, 0); }}><ChevronLeft />Newer</Button>
        <span className="text-sm tabular-nums">{label} · {safePage + 1} / {pages.length}</span>
        <Button variant="outline" disabled={safePage === pages.length - 1 || busy} onClick={() => { setPage(safePage + 1); window.scrollTo(0, 0); }}>Older<ChevronRight /></Button>
      </nav>
      {completed.has(pageKey) && <p role="status" className="mt-5 flex items-center gap-2 text-keep"><Check className="size-4" />{label} reviewed · selected files moved to {trashName}</p>}
      {error && <p role="alert" className="mt-4 text-destructive">{error}</p>}
      <div className="mt-6 space-y-6">
        {visibleGroups.map((g, gi) => {
          const allMarked = g.items.every((i) => marked.has(i.id));
          return (
            <section key={g.id} className="glass rounded-xl p-4 sm:p-5">
              {(gi === 0 || new Date(groupDate(g)).getUTCMonth() !== new Date(groupDate(visibleGroups[gi - 1] ?? g)).getUTCMonth()) && <h3 className="mb-4 text-xl font-semibold">{groupDate(g) ? new Date(groupDate(g)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }) : "Undated"}</h3>}
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm">
                  <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium">{g.exact ? "Exact copies" : "Look-alikes"}</span>
                  <span className="text-muted-foreground">{g.items.length} files · {g.items[0]?.kind === "video" ? "Videos" : "Photos"}</span>
                </div>
                <div className="flex gap-2">
                  {allMarked ? (
                    <Button size="sm" variant="secondary" onClick={() => setGroup(g, "auto")}>Undo</Button>
                  ) : (
                    <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setGroup(g, "all")}><Trash2 />Delete whole set</Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => setGroup(g, "none")}>Keep all</Button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {g.items.map((it) => (
                  <Tile key={it.id} item={it} best={it.id === g.bestId} del={marked.has(it.id)} onToggle={() => toggle(it.id)} onOpen={() => setView(it)} />
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {/* Sticky action bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 p-4 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-semibold">{label} · {doomed.length} {kindWord}{doomed.length === 1 ? "" : "s"} selected{kind !== "all" ? ` (${kind === "image" ? "photos" : "videos"} only)` : ""}</div>
            <div className="text-xs text-muted-foreground">Frees {fmtBytes(bytes)} · goes to {trashName}</div>
          </div>
          <Button variant="destructive" size="lg" disabled={!doomed.length || busy} onClick={() => setConfirm(true)}>
            <Trash2 />Trash {doomed.length} red {kindWord}{doomed.length === 1 ? "" : "s"} on this page
          </Button>
        </div>
      </div>

      <AlertDialog open={confirm} onOpenChange={(open) => { if (!busy) setConfirm(open); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Move {doomed.length} {kindWord}{doomed.length === 1 ? "" : "s"} on this page to Trash?</AlertDialogTitle>
            <AlertDialogDescription>
              Only red-bordered files on this page ({label}) will be moved to {trashName}, freeing {fmtBytes(bytes)}. Green-bordered files will stay in your library.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={busy} onClick={(event) => { event.preventDefault(); void moveToTrash(); }}>
              {busy ? <><Loader2 className="size-4 animate-spin" />Moving…</> : "Yes, move to Trash"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {view && <Viewer item={{ id: view.id, name: view.name, kind: view.kind, modified: view.modified, thumb: freshUrl(view.posterUrl ?? view.previewUrl) ?? "", full: freshUrl(view.previewUrl) ?? "" }} onClose={() => setView(null)} />}
    </div>
  );
}

function Tile({ item, best, del, onToggle, onOpen }: { item: MediaItem; best: boolean; del: boolean; onToggle: () => void; onOpen: () => void }) {
  const thumb = freshUrl(item.kind === "video" ? item.posterUrl : item.previewUrl);
  return (
    <div
      className={cn(
        "group relative overflow-hidden rounded-lg ring-2 transition-all",
        del ? "ring-destructive" : "ring-keep",
      )}
    >
      <Button variant="ghost" onClick={onToggle} aria-label={`${del ? "Keep" : "Mark for trash"} ${item.name}`} aria-pressed={!del} className="relative block aspect-[4/3] h-auto w-full overflow-hidden rounded-none bg-secondary p-0">
        {thumb ? (
          <MediaThumbnail src={thumb} name={item.name} video={item.kind === "video"} className={cn("size-full object-cover transition-all duration-300 group-hover:scale-105", del && "opacity-55 saturate-50")} />
        ) : (
          <div className="grid size-full place-items-center text-xs text-muted-foreground">No preview</div>
        )}
        {item.kind === "video" && (
          <div className="absolute inset-0 grid place-items-center">
            <div className="grid size-12 place-items-center rounded-full bg-background/70 backdrop-blur"><Play className="size-5 fill-current" /></div>
          </div>
        )}
        <div className={cn("absolute left-2 top-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold", del ? "bg-destructive text-destructive-foreground" : "bg-keep text-keep-foreground")}>
          {del ? <><X className="size-3" />Delete</> : <><Check className="size-3" />Keep</>}
        </div>
        {best && <div className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-background/75 px-2 py-0.5 text-xs backdrop-blur"><Crown className="size-3 text-keep" /></div>}
      </Button>
      <Button variant="ghost" size="icon" onClick={onOpen} title={item.kind === "video" ? "Play video" : "View full size"} className="absolute right-2 top-20 size-8 rounded-full bg-background/75 backdrop-blur" aria-label={item.kind === "video" ? `Play ${item.name}` : `View ${item.name}`}>
        {item.kind === "video" ? <Play className="size-4" /> : <Maximize2 className="size-4" />}
      </Button>
      <div className="bg-card px-3 py-2">
        <div className="truncate text-sm font-medium" title={item.name}>{item.name}</div>
        {best && <div className="mt-1 flex items-center gap-1 text-xs font-semibold text-keep"><Crown className="size-3" />Recommended</div>}
        <div className="text-xs text-muted-foreground tabular-nums">
          {item.width ? `${item.width}×${item.height} · ` : ""}{fmtBytes(item.size)}{item.duration ? ` · ${fmtDur(item.duration)}` : ""}
        </div>
      </div>
    </div>
  );
}
