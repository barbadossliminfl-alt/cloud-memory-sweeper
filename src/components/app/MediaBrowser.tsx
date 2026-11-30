import { freshUrl } from "@/lib/fresh-token";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, ArrowLeft, Play, Pause, Square, Volume2, VolumeX, Maximize, X, Loader2, Folder, Music, Image, Film } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FileToolbar, type FolderFileActions } from "./FileActions";
import { Check } from "lucide-react";
import { filterLibrary, monthSections, sortLibrary, type LibraryKind, type SortKey } from "@/lib/media-library";
import { MediaThumbnail } from "./MediaThumbnail";
import { SearchBar, useSearchQuery } from "./SearchBar";
import { searchMedia } from "@/lib/media-search";
import { lookupPlaces } from "@/lib/place-lookup";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";
import { ScanFace, Scissors, Copy, ClipboardPaste, Trash2, Info } from "lucide-react";
import { ConfirmTrash } from "./FileActions";
import { MediaDetails } from "./MediaDetails";
import { FaceIndexBar, FaceMatchDialog } from "./FaceMatch";
import { RenameMediaDialog } from "./RenameMediaDialog";

export interface BrowseItem { id: string; name: string; kind: LibraryKind; thumb: string; full: string; modified?: number; capturedAt?: number; createdAt?: number; folderPath?: string; camera?: string; lat?: number; lon?: number; size?: number; width?: number; height?: number; duration?: number }
export interface Subfolder { key: string; name: string; count: number }

export function MediaBrowser({ title, load, onBack, subfolders, onOpenSubfolder, library = false, actions }: { actions?: FolderFileActions | undefined; title: string; load: () => Promise<BrowseItem[]>; onBack: () => void; subfolders?: Subfolder[]; onOpenSubfolder?: (key: string) => void; library?: boolean }) {
  const [items, setItems] = useState<BrowseItem[] | null>(null);
  const [open, setOpen] = useState<BrowseItem | null>(null);
  const [kind, setKind] = useState<LibraryKind | "all">("all");
  const [sort, setSort] = useState<SortKey>("auto");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(120);
  const [failed, setFailed] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [faceOf, setFaceOf] = useState<BrowseItem | null>(null);
  const [details, setDetails] = useState<BrowseItem | null>(null);
  const [trashIds, setTrashIds] = useState<string[] | null>(null);
  const [renaming, setRenaming] = useState<BrowseItem | null>(null);
  // Right-click acts on the whole selection when the clicked file is part of it.
  const targets = (it: BrowseItem) => picked.has(it.id) && picked.size > 1 ? [...picked] : [it.id];
  const done = () => { setPicked(new Set()); setSelecting(false); };
  useEffect(() => { let live = true; setItems(null); setFailed(false); load().then((r) => live && setItems(r)).catch(() => { if (live) { setItems([]); setFailed(true); } }); return () => { live = false; }; }, [load]);
  // Sort once per library/filter/sort change; searching only filters the already-sorted list.
  const sorted = useMemo(() => filterLibrary(items ?? [], kind, sort), [items, kind, sort]);
  const deferredQuery = useSearchQuery(query);
  // Place names resolve in the background so city/country searches work without opening Locations.
  const [placesFound, setPlacesFound] = useState(0);
  useEffect(() => {
    if (!items?.length) return;
    const ac = new AbortController();
    void lookupPlaces(items, () => setPlacesFound((n) => n + 1), ac.signal);
    return () => ac.abort();
  }, [items]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const filtered = useMemo(() => searchMedia(sorted, deferredQuery), [sorted, deferredQuery, deferredQuery.trim() ? placesFound : 0]);
  // Library mode: each month is its own page, chosen with year/month dropdowns.
  // Months always run newest to oldest; the chosen sort orders the files inside each month.
  const months = useMemo(() => {
    if (!library) return [];
    const sections = monthSections(sortLibrary(filtered, "date-desc"));
    if (sort === "auto" || sort === "date-desc") return sections;
    return sections.map((section) => ({ ...section, items: sortLibrary(section.items, sort) }));
  }, [filtered, library, sort]);
  const [pageKey, setPageKey] = useState<string | null>(null);
  const pageIndex = Math.max(0, months.findIndex((m) => m.key === pageKey));
  const page = months[pageIndex];
  const years = useMemo(() => [...new Set(months.map((m) => m.year))], [months]);
  const goTo = (key: string) => { setPageKey(key); setLimit(120); window.scrollTo({ top: 0 }); };
  const pageItems = library ? page?.items ?? [] : filtered;
  const sections = library ? (page ? [{ ...page, items: page.items.slice(0, limit) }] : []) : [{ key: "folder", year: "", month: "", items: filtered.slice(0, limit) }];
  const photos = useMemo(() => filtered.filter((it) => it.kind === "image"), [filtered]);
  const active = open ? items?.find((it) => it.id === open.id) ?? open : null;
  const photoIndex = active ? photos.findIndex((it) => it.id === active.id) : -1;
  const previous = photoIndex > 0 ? photos[photoIndex - 1] : undefined;
  const next = photoIndex >= 0 ? photos[photoIndex + 1] : undefined;
  const navigate = (it: BrowseItem | undefined) => {
    if (!it || renaming) return;
    setOpen(it);
    if (library) {
      const month = months.find((m) => m.items.some((p) => p.id === it.id));
      if (month) setPageKey(month.key);
    }
  };

  return (
    <div className="mx-auto max-w-6xl animate-rise px-6 py-10">
      <Button variant="ghost" onClick={onBack} className="mb-6 gap-1.5 text-muted-foreground"><ArrowLeft className="size-4" />Back to folders</Button>
      {library && <div className="mb-6 grid grid-cols-3 gap-2" aria-label="Media filters">
        {([{ kind: "image", label: "Images", icon: Image }, { kind: "video", label: "Videos", icon: Film }, { kind: "audio", label: "Music", icon: Music }] as const).map((filter) => (
          <Button key={filter.kind} variant={kind === filter.kind ? "default" : "outline"} aria-pressed={kind === filter.kind} onClick={() => { setKind((previous) => previous === filter.kind ? "all" : filter.kind); setLimit(120); }}>
            <filter.icon className="size-4" />{filter.label}
          </Button>
        ))}
      </div>}
      <h2 className="text-3xl font-bold">{title}</h2>
      {library && page && (
        <div className="mt-4 flex flex-wrap items-center gap-2" aria-label="Choose month">
          <Select value={page.year} onValueChange={(y) => { const first = months.find((m) => m.year === y); if (first) goTo(first.key); }}>
            <SelectTrigger className="w-32" aria-label="Year"><SelectValue /></SelectTrigger>
            <SelectContent>{years.map((y) => <SelectItem key={y} value={y}>{y}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={page.key} onValueChange={goTo}>
            <SelectTrigger className="w-40" aria-label="Month"><SelectValue /></SelectTrigger>
            <SelectContent>{months.filter((m) => m.year === page.year).map((m) => <SelectItem key={m.key} value={m.key}>{m.month || "Undated"}</SelectItem>)}</SelectContent>
          </Select>
          <div className="ml-auto flex gap-2">
            <Button variant="outline" size="sm" disabled={pageIndex === 0} onClick={() => { const month = months[pageIndex - 1]; if (month) goTo(month.key); }}><ChevronLeft className="size-4" />Newer</Button>
            <Button variant="outline" size="sm" disabled={pageIndex >= months.length - 1} onClick={() => { const month = months[pageIndex + 1]; if (month) goTo(month.key); }}>Older<ChevronRight className="size-4" /></Button>
          </div>
        </div>
      )}
      {library && items && items.some((i) => i.kind === "image") && <FaceIndexBar items={items} />}
      <SearchBar value={query} onChange={(v) => { setQuery(v); setLimit(120); setPageKey(null); }} className="mt-4" />
      <p className="mt-1 text-muted-foreground">{items ? `${filtered.length.toLocaleString()} ${kind === "image" ? "images" : kind === "video" ? "videos" : kind === "audio" ? "music files" : "media files"}` : "Loading…"}</p>
      {actions && <FileToolbar actions={actions} selecting={selecting} setSelecting={setSelecting} selected={[...picked]} clearSelection={() => setPicked(new Set())} selectAll={() => setPicked(new Set(filtered.map((i) => i.id)))} sort={{ value: sort, onChange: setSort }} />}
      {!!subfolders?.length && (
        <div className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
          {subfolders.map((f) => (
            <Button variant="ghost" key={f.key} onClick={() => onOpenSubfolder?.(f.key)} title={`Open ${f.name}`}
              className="glass h-auto justify-start gap-3 whitespace-normal rounded-xl p-3 text-left transition hover:border-primary">
              <Folder className="size-5 shrink-0 text-primary" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{f.name}</span>
                <span className="block text-xs text-muted-foreground">{f.count.toLocaleString()} photos & videos</span>
              </span>
            </Button>
          ))}
        </div>
      )}
      {failed && <p role="alert" className="mt-6 text-destructive">Couldn't open these files. Return to folders and try again.</p>}
      {items && !filtered.length && !failed && <p className="mt-12 text-center text-muted-foreground">No {kind === "all" ? "media" : kind === "audio" ? "music" : kind === "video" ? "video" : "image"} files found.</p>}
      {!items ? <Loader2 className="mx-auto mt-16 size-8 animate-spin text-primary" /> : sections.map((section) => (
        <section key={section.key} className="glass mt-6 rounded-xl p-4 sm:p-5">
        {library && <h3 className="mb-3 flex items-baseline gap-3"><span className="text-xl font-semibold">{section.year}</span><span className="text-sm text-muted-foreground">{section.month}</span></h3>}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3">
          {section.items.map((it) => (
            <div key={it.id} className="min-w-0"><ContextMenu><ContextMenuTrigger asChild>
            <Button variant="ghost" onClick={() => { if (!selecting) { setOpen(it); return; } setPicked((p) => { const n = new Set(p); if (n.has(it.id)) n.delete(it.id); else n.add(it.id); return n; }); }} title={it.name} aria-label={selecting ? `Select ${it.name}` : `Open ${it.name}`} aria-pressed={selecting ? picked.has(it.id) : undefined} className={`${selecting && picked.has(it.id) ? "ring-2 " : ""}group relative aspect-square h-auto w-full overflow-hidden rounded-xl bg-muted p-0 ring-primary transition hover:ring-2`}>
              {it.kind === "audio" ? <Music className="size-10 text-primary" /> : <MediaThumbnail src={it.thumb} name={it.name} video={it.kind === "video"} className="size-full object-cover transition group-hover:scale-105" />}
              {actions && <span role="checkbox" aria-checked={picked.has(it.id)} aria-label={`Select ${it.name}`} onClick={(e) => { e.stopPropagation(); setSelecting(true); setPicked((p) => { const n = new Set(p); if (n.has(it.id)) n.delete(it.id); else n.add(it.id); return n; }); }} className={`absolute left-2 top-2 z-10 grid size-6 cursor-pointer place-items-center rounded-md border-2 border-primary ${picked.has(it.id) ? "bg-primary text-primary-foreground" : "bg-background/70"}`}>{picked.has(it.id) && <Check className="size-4" />}</span>}
              {it.kind !== "image" && !selecting && (
                <span className="absolute inset-0 grid place-items-center">
                  <span className="grid size-11 place-items-center rounded-full bg-background/70 backdrop-blur"><Play className="ml-0.5 size-5 fill-foreground" /></span>
                </span>
              )}
            </Button>
            </ContextMenuTrigger>
            <ContextMenuContent className="w-52">
              {it.kind === "image" && <ContextMenuItem onSelect={() => setFaceOf(it)}><ScanFace className="mr-2 size-4" />Find this person</ContextMenuItem>}
              {actions && <>
                {it.kind === "image" && <ContextMenuSeparator />}
                <ContextMenuItem onSelect={() => { actions.onCut(targets(it)); done(); }}><Scissors className="mr-2 size-4" />Cut{targets(it).length > 1 ? ` ${targets(it).length} files` : ""}</ContextMenuItem>
                <ContextMenuItem onSelect={() => { actions.onCopy(targets(it)); done(); }}><Copy className="mr-2 size-4" />Copy{targets(it).length > 1 ? ` ${targets(it).length} files` : ""}</ContextMenuItem>
                <ContextMenuItem disabled={!actions.clipboard} onSelect={() => void actions.onPaste()}><ClipboardPaste className="mr-2 size-4" />{actions.clipboard ? `Paste ${actions.clipboard.count} here` : "Paste"}</ContextMenuItem>
                <ContextMenuItem className="text-destructive focus:text-destructive" onSelect={() => setTrashIds(targets(it))}><Trash2 className="mr-2 size-4" />Delete{targets(it).length > 1 ? ` ${targets(it).length} files` : ""}</ContextMenuItem>
              </>}
              <ContextMenuSeparator />
              <ContextMenuItem onSelect={() => setDetails(it)}><Info className="mr-2 size-4" />Details</ContextMenuItem>
            </ContextMenuContent>
            </ContextMenu>
            {actions?.onRename
              ? <Button variant="ghost" title={`Rename ${it.name}`} aria-label={`Rename ${it.name}`} className="mt-1 h-9 w-full min-w-0 justify-start px-1 text-xs font-normal" onClick={() => setRenaming(it)}><span className="truncate">{it.name}</span></Button>
              : <p className="mt-1 truncate px-1 py-2 text-xs" title={it.name}>{it.name}</p>}
            </div>
          ))}
        </div></section>
      ))}
      {pageItems.length > limit && <Button variant="outline" className="mt-6 w-full" onClick={() => setLimit((n) => n + 120)}>Show more · {Math.min(limit, pageItems.length).toLocaleString()} of {pageItems.length.toLocaleString()}</Button>}
      {faceOf && items && <FaceMatchDialog item={faceOf} items={items} onOpen={setOpen} onClose={() => setFaceOf(null)} />}
      {details && <MediaDetails item={details} onClose={() => setDetails(null)} />}
      {actions && <ConfirmTrash open={!!trashIds} onOpenChange={(o) => { if (!o) setTrashIds(null); }} what={trashIds?.length === 1 ? (items?.find((i) => i.id === trashIds[0])?.name ?? "this file") : `${trashIds?.length ?? 0} files`} trashName={actions.trashName} onConfirm={() => { const ids = trashIds ?? []; setTrashIds(null); done(); void actions.onDelete(ids); }} />}
      {active && <Viewer item={active} onClose={() => { if (!renaming) setOpen(null); }} onPrevious={previous ? () => navigate(previous) : undefined} onNext={next ? () => navigate(next) : undefined} onRename={actions?.onRename ? () => setRenaming(active) : undefined} />}
      {renaming && actions?.onRename && <RenameMediaDialog key={renaming.id} name={renaming.name} onClose={() => setRenaming(null)} onRename={async (name) => {
        await actions.onRename?.(renaming.id, name);
        setItems((current) => current?.map((it) => it.id === renaming.id ? { ...it, name } : it) ?? null);
        setOpen((current) => current?.id === renaming.id ? { ...current, name } : current);
      }} />}
    </div>
  );
}

export function Viewer({ item, onClose, onPrevious, onNext, onRename }: { item: BrowseItem; onClose: () => void; onPrevious?: (() => void) | undefined; onNext?: (() => void) | undefined; onRename?: (() => void) | undefined }) {
  const [pos, setPos] = useState(() => ({ x: Math.max(16, (window.innerWidth - Math.min(760, window.innerWidth - 32)) / 2), y: Math.max(16, (window.innerHeight - Math.min(560, window.innerHeight - 32)) / 2) }));
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || (e.target instanceof HTMLElement && e.target.closest("input, textarea, [contenteditable=true]"))) return;
      if (e.key === "Escape") onClose();
      if (item.kind === "image" && e.key === "ArrowLeft" && onPrevious) { e.preventDefault(); onPrevious(); }
      if (item.kind === "image" && e.key === "ArrowRight" && onNext) { e.preventDefault(); onNext(); }
    };
    const move = (e: PointerEvent) => drag.current && setPos({ x: e.clientX - drag.current.dx, y: Math.max(0, e.clientY - drag.current.dy) });
    const up = () => (drag.current = null);
    addEventListener("keydown", key); addEventListener("pointermove", move); addEventListener("pointerup", up);
    return () => { removeEventListener("keydown", key); removeEventListener("pointermove", move); removeEventListener("pointerup", up); };
  }, [onClose, onPrevious, onNext, item.kind]);

  // Animated gallery ancestors establish a containing block for fixed elements.
  // Mount at document level so the player always opens in the visible viewport.
  return createPortal(
    <div className="fixed inset-0 z-50 bg-background/70 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog" aria-modal="true" aria-label={item.name}
        onClick={(e) => e.stopPropagation()}
        style={{ left: pos.x, top: pos.y, resize: "both", width: Math.min(760, innerWidth - 32), height: Math.min(560, innerHeight - 32) }}
        className="absolute flex min-h-[220px] min-w-[280px] max-w-[calc(100vw-32px)] max-h-[calc(100vh-32px)] flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl"
      >
        <div
          className="flex cursor-move select-none items-center gap-2 border-b px-4 py-2"
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest("button")) return;
            drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
          }}
        >
          {onRename ? <Button variant="ghost" title={`Rename ${item.name}`} aria-label={`Rename ${item.name}`} onClick={onRename} className="h-9 min-w-0 flex-1 justify-start px-0 text-sm"><span className="truncate">{item.name}</span></Button> : <span className="flex-1 truncate text-sm font-medium">{item.name}</span>}
          <Button variant="ghost" size="icon" className="size-8" onClick={onClose} aria-label="Close"><X className="size-4" /></Button>
        </div>
        <div className="relative min-h-0 flex-1 bg-background">
          {item.kind === "image"
            ? <img src={freshUrl(item.full)} alt={item.name} className="size-full object-contain" />
            : <VideoPlayer src={freshUrl(item.full) ?? ""} poster={freshUrl(item.thumb) ?? ""} audio={item.kind === "audio"} />}
          {item.kind === "image" && <>
            <Button variant="outline" size="icon" title="Previous photo" aria-label="Previous photo" disabled={!onPrevious} onClick={onPrevious} className="absolute left-2 top-1/2 size-11 -translate-y-1/2 bg-card/90 shadow-md"><ChevronLeft className="size-6" /></Button>
            <Button variant="outline" size="icon" title="Next photo" aria-label="Next photo" disabled={!onNext} onClick={onNext} className="absolute right-2 top-1/2 size-11 -translate-y-1/2 bg-card/90 shadow-md"><ChevronRight className="size-6" /></Button>
          </>}
        </div>
        <span className="pointer-events-none absolute bottom-1 right-1 text-[10px] text-muted-foreground">⇲</span>
      </div>
    </div>, document.body,
  );
}

const fmt = (s: number) => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00");

function VideoPlayer({ src, poster, audio = false }: { src: string; poster: string; audio?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const v = useRef<HTMLMediaElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [vol, setVol] = useState(1);
  const [muted, setMuted] = useState(false);
  const [err, setErr] = useState(false);
  // Chrome/Edge can play the sound of iPhone HEVC .MOV files but not the picture; fall back to OneDrive's own player.
  const [fallback, setFallback] = useState(false);
  const preview = !audio && src.includes("/api/onedrive/content/") ? src.replace("/api/onedrive/content/", "/api/onedrive/preview/") : null;
  const checkPicture = (el: HTMLVideoElement) => { if (preview && el.videoWidth === 0) { el.pause(); setFallback(true); } };
  if (fallback && preview) return <iframe title="Video" src={preview} allow="autoplay; fullscreen" allowFullScreen className="size-full border-0 bg-background" />;
  const toggle = () => {
    const el = v.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => setErr(true)); else el.pause();
  };
  const stop = () => {
    const el = v.current;
    if (!el) return;
    el.pause(); el.currentTime = 0; setT(0); setPlaying(false);
  };

  return (
    <div ref={box} className="flex size-full flex-col bg-background">
      {audio ? <div className="flex min-h-0 flex-1 items-center justify-center"><Music className="size-24 text-primary" /><audio ref={(el) => { v.current = el; }} src={src} preload="metadata" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} onLoadedMetadata={(e) => setDur(e.currentTarget.duration)} onError={() => setErr(true)} /></div> : <video
        ref={(el) => { v.current = el; }} src={src} poster={poster} playsInline preload="metadata" onClick={toggle}
        className="min-h-0 flex-1 object-contain"
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} onLoadedMetadata={(e) => setDur(e.currentTarget.duration)}
        onLoadedData={(e) => checkPicture(e.currentTarget)}
        onError={() => (preview ? setFallback(true) : setErr(true))}
      />}
      {err && <p className="px-4 py-1 text-center text-xs text-destructive">This {audio ? "audio file" : "video"} couldn't be played in the browser.</p>}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t bg-card px-3 py-2">
        <Button variant="ghost" size="icon" className="size-8" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>{playing ? <Pause className="size-4" /> : <Play className="size-4" />}</Button>
        <Button variant="ghost" size="icon" className="size-8" onClick={stop} aria-label="Stop"><Square className="size-4" /></Button>
        <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">{fmt(t)}</span>
        <Slider aria-label="Progress" className="min-w-16 flex-1" min={0} max={dur || 1} step={0.1} value={[t]} disabled={!dur} onValueChange={([x]) => {
          const el = v.current;
          if (!el || x === undefined) return;
          el.currentTime = x; setT(x);
        }} />
        <span className="w-10 text-xs tabular-nums text-muted-foreground">{fmt(dur)}</span>
        <Button variant="ghost" size="icon" className="size-8" aria-label={muted ? "Unmute" : "Mute"} onClick={() => {
          const el = v.current;
          if (!el) return;
          el.muted = !muted; setMuted(!muted);
        }}>
          {muted || vol === 0 ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
        </Button>
        <Slider aria-label="Volume" className="w-20" min={0} max={1} step={0.05} value={[muted ? 0 : vol]} onValueChange={([x]) => {
          const el = v.current;
          if (!el || x === undefined) return;
          el.volume = x; el.muted = false; setMuted(false); setVol(x);
        }} />
        {!audio && <Button variant="ghost" size="icon" className="size-8" aria-label="Full screen" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen())}><Maximize className="size-4" /></Button>}
      </div>
    </div>
  );
}
