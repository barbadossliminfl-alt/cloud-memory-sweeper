import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Copy, Settings, ExternalLink, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ConnectScreen, type SourceId } from "@/components/app/ConnectScreen";
import { FolderPicker } from "@/components/app/FolderPicker";
import { ScanScreen } from "@/components/app/ScanScreen";
import { ReviewScreen } from "@/components/app/ReviewScreen";
import { fmtBytes } from "@/components/app/format";
import { groupDuplicates } from "@/lib/dedupe/engine";
import { buildDemoLibrary, pickFolder, scanFolders, supportsFolderAccess, type FolderNode } from "@/lib/dedupe/sources";
import type { DuplicateGroup, MediaItem } from "@/lib/dedupe/types";
import type { TreeNode } from "@/lib/dedupe/sources";
import { crawlOneDrive, type OdFolder } from "@/lib/onedrive.functions";
import { scanOneDrive } from "@/lib/dedupe/onedrive-source";
import demo1 from "@/assets/demo-1.jpg";
import demo2 from "@/assets/demo-2.jpg";
import demo3 from "@/assets/demo-3.jpg";
import demo4 from "@/assets/demo-4.jpg";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Twinly — Find & remove duplicate photos and videos" },
      { name: "description", content: "Scan your cloud photo library, group duplicate and look-alike photos and videos, keep the best and clean up safely." },
      { property: "og:title", content: "Twinly — Duplicate photo & video cleaner" },
      { property: "og:description", content: "Find duplicates, keep the best shot, and free up cloud storage in minutes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

type Step = "connect" | "folders" | "scanning" | "review" | "done";

function Index() {
  const [step, setStep] = useState<Step>("connect");
  const [connected, setConnected] = useState<SourceId[]>([]);
  const [root, setRoot] = useState<TreeNode | null>(null);
  const [source, setSource] = useState<SourceId>("icloud");
  const [progress, setProgress] = useState({ done: 0, total: 0, current: "" });
  const [groups, setGroups] = useState<DuplicateGroup[]>([]);
  const [trashName, setTrashName] = useState("the Recycle Bin");
  const [result, setResult] = useState({ count: 0, bytes: 0, failed: 0 });

  const onProgress = (done: number, total: number, current: string) =>
    setProgress((p) => ({ done, total, current: current || p.current }));

  const finish = (items: MediaItem[]) => {
    setGroups(groupDuplicates(items));
    setStep("review");
  };

  const pick = async (id: SourceId) => {
    if (id === "onedrive") {
      setStep("scanning");
      setProgress({ done: 0, total: 0, current: "Opening your OneDrive…" });
      try {
        const r = await crawlOneDrive();
        setRoot(r);
        setSource("onedrive");
        setConnected((c) => [...new Set([...c, id])]);
        setTrashName("the OneDrive Recycle Bin");
        setStep("folders");
      } catch {
        toast.error("Couldn't open OneDrive. Please try again.");
        setStep("connect");
      }
      return;
    }
    if (id === "google") { toast("Google Photos is limited", { description: "Google doesn't let apps scan a whole library or delete photos." }); return; }
    if (!supportsFolderAccess()) { toast.error("Please open Twinly in Microsoft Edge or Chrome on Windows."); return; }
    try {
      toast("Choose your iCloud Photos folder", { description: "Usually Pictures › iCloud Photos › Photos." });
      const r = await pickFolder();
      setRoot(r);
      setSource("icloud");
      setConnected((c) => [...new Set([...c, id])]);
      setTrashName("iCloud's Recently Deleted");
      setStep("folders");
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast.error("Couldn't open that folder. Open the app in its own window and try again.");
    }
  };

  const runScan = async (folders: TreeNode[]) => {
    setStep("scanning");
    setProgress({ done: 0, total: 0, current: "" });
    finish(source === "onedrive"
      ? await scanOneDrive(folders as OdFolder[], onProgress)
      : await scanFolders(folders as FolderNode[], onProgress));
  };

  const runDemo = async () => {
    setStep("scanning");
    setTrashName("the Recycle Bin");
    setProgress({ done: 0, total: 0, current: "Preparing sample photos" });
    finish(await buildDemoLibrary([demo1, demo2, demo3, demo4], onProgress));
  };

  const doDelete = async (items: MediaItem[]) => {
    let failed = 0;
    await Promise.all(items.map((i) => i.remove?.().catch(() => failed++)));
    setResult({ count: items.length - failed, bytes: items.reduce((s, i) => s + i.size, 0), failed });
    setStep("done");
  };

  const restart = () => { setGroups([]); setRoot(null); setStep("connect"); };

  const logoutOneDrive = () => {
    setConnected((c) => c.filter((s) => s !== "onedrive"));
    if (source === "onedrive") {
      setGroups([]);
      setRoot(null);
      setStep("connect");
    }
    toast.success("Logged out of OneDrive.");
  };

  return (
    <main className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <button onClick={restart} className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-lg bg-gradient-primary text-primary-foreground"><Copy className="size-4" /></span>
          <span className="font-display text-lg font-semibold">Cloud Breeze</span>
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Settings" className="rounded-full">
              <Settings className="size-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuItem onClick={() => window.open("https://account.microsoft.com", "_blank", "noopener,noreferrer")}>
              <ExternalLink className="size-4" /> View your Microsoft account
            </DropdownMenuItem>
            {connected.includes("onedrive") && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={logoutOneDrive}>
                  <LogOut className="size-4" /> Log out of OneDrive
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      {step === "connect" && <ConnectScreen onPick={pick} onDemo={runDemo} connected={connected} />}
      {step === "folders" && root && <FolderPicker root={root} sourceName={source === "onedrive" ? "OneDrive" : "iCloud Photos"} onScan={runScan} onBack={() => setStep("connect")} />}
      {step === "scanning" && <ScanScreen {...progress} />}
      {step === "review" && <ReviewScreen groups={groups} trashName={trashName} onConfirm={doDelete} onRestart={restart} />}
      {step === "done" && (
        <div className="grid min-h-[75vh] animate-rise place-items-center px-6 text-center">
          <div>
            <CheckCircle2 className="mx-auto size-20 text-keep" />
            <h2 className="mt-6 text-4xl font-bold">All cleaned up</h2>
            <p className="mt-3 text-lg text-muted-foreground">
              {result.count} files moved to {trashName} · {fmtBytes(result.bytes)} freed
            </p>
            {result.failed > 0 && <p className="mt-2 text-sm text-destructive">{result.failed} files couldn't be removed.</p>}
            <Button variant="hero" size="xl" className="mt-8" onClick={restart}>Scan again</Button>
          </div>
        </div>
      )}
    </main>
  );
}
