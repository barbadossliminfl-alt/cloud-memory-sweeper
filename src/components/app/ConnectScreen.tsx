import { Cloud, Apple, Images, Sparkles, ShieldCheck, Zap, Check } from "lucide-react";
import { Button } from "@/components/ui/button";

export type SourceId = "onedrive" | "icloud" | "google";

const SOURCES: { id: SourceId; name: string; icon: typeof Cloud; blurb: string; status: "ready" | "setup" | "limited" }[] = [
  { id: "icloud", name: "iCloud Photos", icon: Apple, blurb: "Scans your iCloud Photos folder from iCloud for Windows. Deleted files go to iCloud's Recently Deleted.", status: "ready" },
  { id: "onedrive", name: "OneDrive", icon: Cloud, blurb: "Scans your OneDrive photos and videos. Deleted files go to the OneDrive Recycle Bin.", status: "ready" },
  { id: "google", name: "Google Photos", icon: Images, blurb: "Google only lets apps see photos you pick by hand, and never lets them delete.", status: "limited" },
];

export function ConnectScreen({ onPick, onDemo, connected }: { onPick: (id: SourceId) => void; onDemo: () => void; connected: SourceId[] }) {
  return (
    <div className="mx-auto max-w-5xl px-6 pb-20 pt-16">
      <div className="animate-rise text-center">
        <div className="mx-auto mb-6 inline-flex items-center gap-2 rounded-full glass px-4 py-1.5 text-xs text-muted-foreground">
          <Sparkles className="size-3.5 text-primary" /> Finds exact copies and look-alikes
        </div>
        <h1 className="text-5xl font-bold md:text-6xl">
          Clear the clutter.<br /><span className="text-gradient">Keep the best shot.</span>
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-lg text-muted-foreground">
          Connect your photo library. Twinly finds duplicate photos and videos, picks the best one in each set and lets you clean up in one click.
        </p>
      </div>

      <div className="mt-12 grid gap-4 md:grid-cols-3">
        {SOURCES.map((s, i) => {
          const isOn = connected.includes(s.id);
          return (
            <button
              key={s.id}
              onClick={() => onPick(s.id)}
              style={{ animationDelay: `${120 + i * 80}ms` }}
              className="group animate-rise glass relative flex flex-col rounded-2xl p-6 text-left transition-all hover:-translate-y-1 hover:border-primary/40"
            >
              <div className="mb-5 flex items-center justify-between">
                <div className="grid size-12 place-items-center rounded-xl bg-secondary text-primary transition-colors group-hover:bg-gradient-primary group-hover:text-primary-foreground">
                  <s.icon className="size-6" />
                </div>
                {isOn ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-keep/15 px-2.5 py-1 text-xs font-medium text-keep"><Check className="size-3" />Connected</span>
                ) : s.status === "ready" ? (
                  <span className="rounded-full bg-primary/15 px-2.5 py-1 text-xs font-medium text-primary">Ready</span>
                ) : s.status === "setup" ? (
                  <span className="rounded-full bg-secondary px-2.5 py-1 text-xs text-muted-foreground">Coming next</span>
                ) : (
                  <span className="rounded-full bg-secondary px-2.5 py-1 text-xs text-muted-foreground">Limited by Google</span>
                )}
              </div>
              <h3 className="text-lg font-semibold">{s.name}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{s.blurb}</p>
            </button>
          );
        })}
      </div>

      <div className="mt-10 flex flex-col items-center gap-6">
        <Button variant="glass" size="lg" className="rounded-full" onClick={onDemo}>
          <Sparkles /> Try it with sample photos
        </Button>
        <div className="flex flex-wrap justify-center gap-6 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><Zap className="size-3.5 text-primary" />Scans on your PC, so it's fast</span>
          <span className="inline-flex items-center gap-1.5"><ShieldCheck className="size-3.5 text-keep" />Nothing is deleted without your OK</span>
        </div>
      </div>
    </div>
  );
}
