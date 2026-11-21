import { freshUrl } from "@/lib/fresh-token";
import { detectInImage, loadImage } from "./detect";
import type { Face } from "./match";
import { loadFaceIndex, saveFacesBatch } from "./store";

const PREFETCH = 4, FLUSH_EVERY = 25;

export interface IndexTarget { id: string; thumb: string }
export interface IndexState { running: boolean; paused: boolean; done: number; total: number; faces: number; error?: string }

/** Window-owned background face indexer so it keeps going while the user moves between screens. */
class FaceIndexer {
  state: IndexState = { running: false, paused: false, done: 0, total: 0, faces: 0 };
  private queue: IndexTarget[] = [];
  private listeners = new Set<(s: IndexState) => void>();
  private abort: AbortController | null = null;
  subscribe(fn: (s: IndexState) => void) { this.listeners.add(fn); fn(this.state); return () => { this.listeners.delete(fn); }; }
  private set(p: Partial<IndexState>) { this.state = { ...this.state, ...p }; this.listeners.forEach((l) => l(this.state)); }

  async start(targets: IndexTarget[]) {
    const index = await loadFaceIndex();
    const known = new Set(this.queue.map((t) => t.id));
    const todo = targets.filter((t) => t.thumb && !index.has(t.id) && !known.has(t.id));
    this.queue.push(...todo);
    const faces = [...index.values()].reduce((n, f) => n + f.length, 0);
    this.set({ total: this.state.running ? this.state.total + todo.length : index.size + this.queue.length, done: this.state.running ? this.state.done : index.size, faces, paused: false });
    if (!this.state.running) void this.run();
  }
  pause() { this.set({ paused: true }); }
  resume() { if (this.state.paused) { this.set({ paused: false }); if (!this.state.running) void this.run(); } }
  cancel() { this.queue = []; this.abort?.abort(); this.set({ paused: false, running: false, total: this.state.done }); }

  private async run() {
    this.set({ running: true });
    this.abort = new AbortController();
    const signal = this.abort.signal;
    let failures = 0;
    let pending: [string, Face[]][] = [];
    const flush = async () => { const b = pending; pending = []; await saveFacesBatch(b); };
    // Download the next few previews while the current one is being analysed.
    const ahead: { t: IndexTarget; img: Promise<HTMLImageElement> }[] = [];
    const fill = () => {
      while (ahead.length < PREFETCH && this.queue.length) {
        const t = this.queue.shift()!;
        const img = loadImage(freshUrl(t.thumb) ?? t.thumb, signal);
        img.catch(() => undefined);
        ahead.push({ t, img });
      }
    };
    try {
      while ((ahead.length || this.queue.length) && !signal.aborted) {
        if (this.state.paused) { this.queue.unshift(...ahead.map((a) => a.t)); ahead.length = 0; this.set({ running: false }); return; }
        fill();
        const { t, img } = ahead.shift()!;
        try {
          const faces = await detectInImage(await img, "fast");
          pending.push([t.id, faces]);
          if (pending.length >= FLUSH_EVERY) await flush();
          failures = 0;
          this.set({ done: this.state.done + 1, faces: this.state.faces + faces.length });
        } catch {
          if (signal.aborted) break;
          if (++failures >= 25) { this.queue.unshift(t, ...ahead.map((a) => a.t)); ahead.length = 0; this.set({ error: "Face indexing paused after repeated preview errors. Try again later.", paused: true, running: false }); return; }
          this.set({ done: this.state.done + 1 });
        }
        await new Promise((r) => setTimeout(r, 0)); // yield so the screen stays responsive
      }
      this.set({ running: false });
    } finally { await flush(); }
  }
}

const KEY = Symbol.for("cloud-breeze.face-indexer");
export function faceIndexer(): FaceIndexer {
  const w = window as unknown as Record<symbol, FaceIndexer | undefined>;
  return w[KEY] ??= new FaceIndexer();
}
