import { Cloud, Sparkles, ShieldCheck, Zap, Check } from "lucide-react";
import { Button } from "@/components/ui/button";

export type SourceId = "onedrive";

export function ConnectScreen({ onPick, onDemo, connected, accountEmail }: { onPick: (id: SourceId) => void; onDemo: () => void; connected: SourceId[]; onSignInLovable: () => void; accountEmail: string | null }) {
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
          Connect your OneDrive. Cloud Breeze finds duplicate photos and videos, picks the best one in each set, and lets you clean up in one click.
        </p>
      </div>

      <div className="mt-8 flex justify-center">
        <Button variant="default" size="default" onClick={() => onPick("onedrive")}>
          {connected.includes("onedrive") ? <Check /> : <Cloud />}
          Connect to Onedrive
        </Button>
      </div>

      <div className="mt-10 flex flex-col items-center gap-6">
        <Button variant="glass" size="lg" className="rounded-full" onClick={onDemo}>
          <Sparkles /> Try it with sample photos
        </Button>
        <div className="flex flex-wrap justify-center gap-6 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><Zap className="size-3.5 text-primary" />Scans on your PC, so it's fast</span>
          <span className="inline-flex items-center gap-1.5"><ShieldCheck className="size-3.5 text-keep" />Nothing is deleted without your OK</span>
        </div>

        {accountEmail && (
          <div className="flex w-full max-w-sm flex-col items-center gap-2 border-t border-border/60 pt-6">
            <p className="text-sm text-muted-foreground">
              Signed in as <span className="font-medium text-foreground">{accountEmail}</span>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
