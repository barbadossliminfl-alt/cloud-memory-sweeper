import { freshUrl } from "@/lib/fresh-token";
import { detectFaces } from "./detect";
import { loadFaceIndex, saveFaces } from "./store";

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
    while (this.queue.length && !signal.aborted) {
      if (this.state.paused) { this.set({ running: false }); return; }
      const t = this.queue.shift()!;
      try {
        const faces = await detectFaces(freshUrl(t.thumb) ?? t.thumb, signal);
        await saveFaces(t.id, faces);
        failures = 0;
        this.set({ done: this.state.done + 1, faces: this.state.faces + faces.length });
      } catch (e) {
        if (signal.aborted) break;
        if (++failures >= 25) { this.set({ error: "Face indexing paused after repeated preview errors. Try again later." , paused: true, running: false }); this.queue.unshift(t); return; }
        this.set({ done: this.state.done + 1 });
        void e;
      }
      await new Promise((r) => setTimeout(r, 30)); // keep the screen responsive
    }
    this.set({ running: false });
  }
}

const KEY = Symbol.for("cloud-breeze.face-indexer");
export function faceIndexer(): FaceIndexer {
  const w = window as unknown as Record<symbol, FaceIndexer | undefined>;
  return w[KEY] ??= new FaceIndexer();
}
