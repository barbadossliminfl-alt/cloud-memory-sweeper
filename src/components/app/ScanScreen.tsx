import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ScanScreen({ done, total, current, title, onCancel, cancelling }: {
  done: number; total: number; current: string; title?: string | undefined;
  onCancel?: (() => void) | undefined; cancelling?: boolean | undefined;
}) {
  const loading = !!title && !total;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const R = 92, C = 2 * Math.PI * R;
  return (
    <div className="grid min-h-[80vh] animate-rise place-items-center px-6">
      <div className="glass rounded-2xl px-10 py-10 text-center">
        <div className="relative mx-auto size-56">
          <div className="absolute inset-6 rounded-full bg-primary/20 animate-pulse-ring" />
          <svg viewBox="0 0 200 200" className={loading ? "relative size-56 animate-spin [animation-duration:1.6s]" : "relative size-56 -rotate-90"}>
            <circle cx="100" cy="100" r={R} className="fill-none stroke-secondary" strokeWidth="10" />
            <circle cx="100" cy="100" r={R} className="fill-none stroke-primary transition-all duration-300" strokeWidth="10" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={loading ? C * 0.75 : C * (1 - pct / 100)} />
          </svg>
          <div className="absolute inset-0 grid place-items-center">
            <div>
              <div className="font-display text-5xl font-bold tabular-nums">{loading ? done.toLocaleString() : `${pct}%`}</div>
              <div className="text-xs text-muted-foreground tabular-nums">{loading ? "found" : `${done.toLocaleString()} / ${total.toLocaleString()}`}</div>
            </div>
          </div>
        </div>
        <h2 className="mt-8 text-2xl font-semibold">{title ?? "Looking for duplicates…"}</h2>
        <p className="mt-2 h-5 max-w-sm truncate text-sm text-muted-foreground">{current || "Comparing photos and videos"}</p>
        {onCancel && (
          <Button variant="outline" size="lg" className="mt-8" disabled={cancelling} onClick={onCancel}>
            {cancelling ? <><Loader2 className="size-4 animate-spin" />Cancelling…</> : <><X className="size-4" />Cancel search</>}
          </Button>
        )}
      </div>
    </div>
  );
}
