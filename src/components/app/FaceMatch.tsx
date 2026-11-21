import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, Pause, Play, ScanFace, Square, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { freshUrl } from "@/lib/fresh-token";
import { findMatches, sameFolderIds, type Face, type FaceMatch } from "@/lib/faces/match";
import type { IndexState } from "@/lib/faces/indexer";
import { MediaThumbnail } from "./MediaThumbnail";
import type { BrowseItem } from "./MediaBrowser";

function useIndexer() {
  const [state, setState] = useState<IndexState | null>(null);
  const [mod, setMod] = useState<typeof import("@/lib/faces/indexer") | null>(null);
  useEffect(() => { let off = () => {}; void import("@/lib/faces/indexer").then((m) => { setMod(m); off = m.faceIndexer().subscribe(setState); }); return () => off(); }, []);
  return { state, indexer: mod?.faceIndexer() };
}

/** Background face-index status + controls. */
export function FaceIndexBar({ items }: { items: BrowseItem[] }) {
  const { state, indexer } = useIndexer();
  const photos = useMemo(() => items.filter((i) => i.kind === "image" && i.thumb).map((i) => ({ id: i.id, thumb: i.thumb })), [items]);
  if (!state || !indexer) return null;
  const pct = state.total ? Math.round((state.done / state.total) * 100) : 0;
  const active = state.running || state.paused;
  return (
    <div className="glass mt-4 flex flex-wrap items-center gap-3 rounded-xl p-3 text-sm">
      <ScanFace className="size-5 text-primary" />
      <span className="min-w-0 flex-1">
        {active ? <>Indexing faces on this PC · {state.done.toLocaleString()} of {state.total.toLocaleString()} photos · {state.faces.toLocaleString()} faces</>
          : state.done ? <>Face index: {state.done.toLocaleString()} photos, {state.faces.toLocaleString()} faces. Right-click a photo → Find this person.</>
          : <>This feature searches your whole library instantly. Runs locally on this PC, keeping your files private</>}
        {active && <Progress value={pct} className="mt-2 h-1.5" />}
        {state.error && <span role="alert" className="mt-1 block text-destructive">{state.error}</span>}
      </span>
      {!active && <Button size="sm" onClick={() => void indexer.start(photos)}><ScanFace className="size-4" />{state.done ? "Index new photos" : "Index faces"}</Button>}
      {state.running && !state.paused && <Button size="sm" variant="outline" onClick={() => indexer.pause()}><Pause className="size-4" />Pause</Button>}
      {state.paused && <Button size="sm" variant="outline" onClick={() => indexer.resume()}><Play className="size-4" />Resume</Button>}
      {active && <Button size="sm" variant="ghost" onClick={() => indexer.cancel()}><Square className="size-4" />Stop</Button>}
    </div>
  );
}

export function FaceMatchDialog({ item, items, onOpen, onClose }: { item: BrowseItem; items: BrowseItem[]; onOpen: (i: BrowseItem) => void; onClose: () => void }) {
  const [faces, setFaces] = useState<Face[] | null>(null);
  const [error, setError] = useState("");
  const [chosen, setChosen] = useState<number | null>(null);
  const [index, setIndex] = useState<Map<string, Face[]> | null>(null);
  const [folderOnly, setFolderOnly] = useState(false);
  const { state } = useIndexer();
  const src = freshUrl(item.full || item.thumb) ?? "";

  useEffect(() => {
    const ac = new AbortController();
    setFaces(null); setError(""); setChosen(null);
    void import("@/lib/faces/detect").then((m) => m.detectFaces(src, ac.signal)).then((f) => { if (!ac.signal.aborted) setFaces(f); })
      .catch(() => { if (!ac.signal.aborted) setError("Couldn't read this photo. Try again in a moment."); });
    return () => ac.abort();
  }, [item.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshTick = Math.floor((state?.done ?? 0) / 25);
  useEffect(() => { void import("@/lib/faces/store").then((m) => m.loadFaceIndex()).then((m) => setIndex(new Map(m))); }, [refreshTick, state?.running]);

  // "This folder only" narrows the search to photos that sit beside the queried photo.
  const multiFolder = useMemo(() => new Set(items.map((i) => i.folderPath ?? "")).size > 1, [items]);
  const scope = useMemo(() => (folderOnly && multiFolder ? sameFolderIds(items, item) : null), [folderOnly, multiFolder, items, item]);
  const scoped = useMemo(() => (scope ? items.filter((i) => scope.has(i.id)) : items), [items, scope]);
  const byId = useMemo(() => new Map(scoped.map((i) => [i.id, i])), [scoped]);
  const matches: FaceMatch[] = useMemo(() => {
    const q = chosen !== null ? faces?.[chosen] : undefined;
    if (!q || !index) return [];
    return findMatches(q.d, index, undefined, item.id).filter((m) => byId.has(m.id));
  }, [chosen, faces, index, item.id, byId]);
  const photoCount = useMemo(() => scoped.filter((i) => i.kind === "image").length, [scoped]);

  return createPortal(
    <div className="fixed inset-0 z-50 overflow-y-auto bg-background/80 backdrop-blur-sm" role="dialog" aria-label="Find this person">
      <div className="glass mx-auto my-6 max-w-5xl rounded-2xl p-5">
        <div className="mb-4 flex items-center gap-3">
          <ScanFace className="size-6 text-primary" />
          <h2 className="flex-1 text-xl font-semibold">Find this person</h2>
          {multiFolder && (
            <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
              <Checkbox id="face-folder-only" checked={folderOnly} onCheckedChange={(v) => setFolderOnly(v === true)} className="size-4" />
              This folder only
            </label>
          )}
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close"><X className="size-5" /></Button>
        </div>
        <div className="relative mx-auto w-fit max-w-full">
          <img src={src} alt={item.name} className="max-h-[60vh] max-w-full rounded-lg" />
          {faces?.map((f, i) => (
            <button key={i} type="button" onClick={() => setChosen(i)} aria-label={`Choose face ${i + 1}`} aria-pressed={chosen === i}
              style={{ left: `${f.box.x * 100}%`, top: `${f.box.y * 100}%`, width: `${f.box.w * 100}%`, height: `${f.box.h * 100}%` }}
              className={`absolute rounded-md border-2 transition ${chosen === i ? "border-primary bg-primary/30 shadow-lg ring-2 ring-primary" : "border-primary/60 hover:bg-primary/15"}`}>
              <span className="absolute -top-6 left-0 rounded bg-background/80 px-1.5 text-xs">{i + 1}</span>
            </button>
          ))}
          {!faces && !error && <div className="absolute inset-0 grid place-items-center bg-background/40"><span className="flex items-center gap-2 rounded-full bg-background/80 px-4 py-2 text-sm"><Loader2 className="size-4 animate-spin" />Finding faces… (first time loads the face engine)</span></div>}
        </div>
        <p className="mt-3 text-center text-sm text-muted-foreground">
          {error ? <span className="text-destructive">{error}</span> : !faces ? "" : !faces.length ? "No faces found in this photo." : chosen === null ? `Found ${faces.length} face${faces.length > 1 ? "s" : ""}. Click the person you want to find.` : `Searching for face ${chosen + 1}…`}
        </p>
        <FaceIndexBar items={items} />
        {chosen !== null && (
          <section className="mt-5">
            <h3 className="mb-1 font-semibold">{matches.length.toLocaleString()} matching photo{matches.length === 1 ? "" : "s"}{scope ? " in this folder" : ""}</h3>
            <p className="mb-3 text-xs text-muted-foreground">{scope
              ? `Search limited to this folder · ${photoCount.toLocaleString()} photo${photoCount === 1 ? "" : "s"} here.`
              : <>Searched {(index?.size ?? 0).toLocaleString()} of {photoCount.toLocaleString()} photos in the face index{(index?.size ?? 0) < photoCount ? " — index more photos to widen the search." : "."}</>}</p>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-3">
              {matches.map((m) => { const it = byId.get(m.id)!; return (
                <button key={m.id} type="button" onClick={() => onOpen(it)} title={it.name} className="group relative aspect-square overflow-hidden rounded-xl bg-muted ring-primary hover:ring-2">
                  <MediaThumbnail src={it.thumb} name={it.name} className="size-full object-cover" />
                  <span className="absolute bottom-1 right-1 rounded-full bg-background/80 px-2 text-xs font-medium">{m.score}%</span>
                </button>
              ); })}
            </div>
          </section>
        )}
      </div>
    </div>, document.body);
}
