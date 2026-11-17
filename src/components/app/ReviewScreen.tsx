import { useMemo, useState } from "react";
import { Check, Trash2, Play, Maximize2, Crown, X, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { DuplicateGroup, MediaItem } from "@/lib/dedupe/types";
import { fmtBytes, fmtDur } from "./format";
import { cn } from "@/lib/utils";

export function ReviewScreen({ groups, trashName, onConfirm, onRestart }: {
  groups: DuplicateGroup[]; trashName: string;
  onConfirm: (items: MediaItem[]) => void; onRestart: () => void;
}) {
  // ids marked for deletion — default: everything except the best of each group
  const [marked, setMarked] = useState<Set<string>>(
    () => new Set(groups.flatMap((g) => g.items.filter((i) => i.id !== g.bestId).map((i) => i.id))),
  );
  const [view, setView] = useState<MediaItem | null>(null);
  const [confirm, setConfirm] = useState(false);

  const all = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const doomed = all.filter((i) => marked.has(i.id));
  const bytes = doomed.reduce((s, i) => s + i.size, 0);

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

  return (
    <div className="mx-auto max-w-6xl px-6 pb-40 pt-10">
      <div className="flex flex-wrap items-end justify-between gap-4 animate-rise">
        <div>
          <h2 className="text-4xl font-bold">{groups.length} duplicate {groups.length === 1 ? "set" : "sets"} found</h2>
          <p className="mt-2 text-muted-foreground">
            We picked the best file in each set (<span className="text-keep">green</span>). Files in <span className="text-destructive">red</span> will be removed. Tap any file to change it.
          </p>
        </div>
        <Button variant="ghost" onClick={onRestart}><RotateCcw />Start over</Button>
      </div>

      <div className="mt-8 space-y-5">
        {groups.map((g, gi) => {
          const allMarked = g.items.every((i) => marked.has(i.id));
          return (
            <section key={g.id} className="glass animate-rise rounded-2xl p-4 md:p-5" style={{ animationDelay: `${Math.min(gi, 8) * 50}ms` }}>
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
      <div className="fixed inset-x-0 bottom-0 z-30 p-4">
        <div className="glass mx-auto flex max-w-3xl items-center justify-between gap-4 rounded-2xl px-5 py-3">
          <div>
            <div className="font-semibold">{doomed.length} {doomed.length === 1 ? "file" : "files"} selected</div>
            <div className="text-xs text-muted-foreground">Frees {fmtBytes(bytes)} · goes to {trashName}</div>
          </div>
          <Button variant="destructive" size="lg" className="rounded-full" disabled={!doomed.length} onClick={() => setConfirm(true)}>
            <Trash2 />Delete {doomed.length}
          </Button>
        </div>
      </div>

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {doomed.length} {doomed.length === 1 ? "file" : "files"}?</AlertDialogTitle>
            <AlertDialogDescription>
              They'll be moved to {trashName}, freeing {fmtBytes(bytes)}. You can restore them from there for a limited time.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => onConfirm(doomed)}>
              Yes, delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={!!view} onOpenChange={(o) => !o && setView(null)}>
        <DialogContent className="max-w-5xl border-none bg-card p-2">
          <DialogTitle className="sr-only">{view?.name}</DialogTitle>
          {view?.kind === "video" ? (
            <video src={view.previewUrl} controls autoPlay className="max-h-[80vh] w-full rounded-lg bg-background" />
          ) : view ? (
            <img src={view.previewUrl} alt={view.name} className="max-h-[80vh] w-full rounded-lg object-contain" />
          ) : null}
          {view && <div className="px-2 pb-1 text-sm text-muted-foreground">{view.path} · {view.width}×{view.height} · {fmtBytes(view.size)}</div>}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Tile({ item, best, del, onToggle, onOpen }: { item: MediaItem; best: boolean; del: boolean; onToggle: () => void; onOpen: () => void }) {
  const thumb = item.kind === "video" ? item.posterUrl : item.previewUrl;
  return (
    <div
      onClick={onToggle}
      className={cn(
        "group relative cursor-pointer overflow-hidden rounded-xl ring-2 transition-all",
        del ? "ring-destructive" : "ring-keep shadow-[0_0_0_4px_color-mix(in_oklab,var(--keep)_20%,transparent)]",
      )}
    >
      <div className="relative aspect-[4/3] bg-secondary">
        {thumb ? (
          <img src={thumb} alt={item.name} loading="lazy" className={cn("size-full object-cover transition-all duration-300 group-hover:scale-105", del && "opacity-55 saturate-50")} />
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
        {best && <div className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-background/75 px-2 py-0.5 text-xs backdrop-blur"><Crown className="size-3 text-keep" />Best</div>}
        <button
          onClick={(e) => { e.stopPropagation(); onOpen(); }}
          className="absolute bottom-2 right-2 grid size-8 place-items-center rounded-full bg-background/75 opacity-0 backdrop-blur transition-opacity group-hover:opacity-100"
          aria-label={item.kind === "video" ? "Play video" : "View full size"}
        >
          {item.kind === "video" ? <Play className="size-4" /> : <Maximize2 className="size-4" />}
        </button>
      </div>
      <div className="bg-card px-3 py-2">
        <div className="truncate text-sm font-medium">{item.name}</div>
        <div className="text-xs text-muted-foreground tabular-nums">
          {item.width ? `${item.width}×${item.height} · ` : ""}{fmtBytes(item.size)}{item.duration ? ` · ${fmtDur(item.duration)}` : ""}
        </div>
      </div>
    </div>
  );
}
