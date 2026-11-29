import { useEffect, useState } from "react";
import { Copy, Download, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Shows a private folder's one-time recovery key; it can't be shown again once closed. */
export function RecoveryKeyDialog({ value, onDone }: { value: { folder: string; key: string } | null; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  useEffect(() => setSaved(false), [value?.key]);

  const copy = async () => {
    if (!value) return;
    try { await navigator.clipboard.writeText(value.key); toast.success("Recovery key copied"); }
    catch { toast.error("Couldn't copy. Write the key down instead."); }
  };
  const download = () => {
    if (!value) return;
    const text = `Cloud Breeze recovery key\nFolder: ${value.folder}\nKey: ${value.key}\n\nUse this key with "Forgot PIN? Reset it" if you lose the PIN and your authenticator app.\nEach key works once; a new one is made after every reset.\n`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url; a.download = `Cloud Breeze recovery key - ${value.folder}.txt`; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog open={!!value} onOpenChange={(o) => { if (!o && saved) onDone(); }}>
      <DialogContent className="bg-card max-w-md" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><KeyRound className="size-5 text-primary" /> Save your recovery key</DialogTitle>
          <DialogDescription>
            If you forget the PIN for “{value?.folder}” and lose your authenticator app, this key lets you set a new PIN. It's shown only now.
          </DialogDescription>
        </DialogHeader>
        <p className="select-all rounded-lg border border-border bg-muted/40 px-3 py-4 text-center font-mono text-lg font-semibold tracking-wider">{value?.key}</p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => void copy()}><Copy className="size-4" /> Copy</Button>
          <Button variant="outline" onClick={download}><Download className="size-4" /> Download</Button>
        </div>
        <label className="flex items-start gap-2 text-sm">
          <Checkbox checked={saved} onCheckedChange={(c) => setSaved(c === true)} className="mt-0.5" />
          I've saved this key somewhere safe, away from this PC.
        </label>
        <DialogFooter>
          <Button disabled={!saved} onClick={onDone}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
