import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function RenameMediaDialog({ name, onRename, onClose }: { name: string; onRename: (name: string) => Promise<void>; onClose: () => void }) {
  const [value, setValue] = useState(name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-w-[calc(100vw-32px)] bg-card sm:max-w-md" onEscapeKeyDown={(e) => e.stopPropagation()} onInteractOutside={(e) => { if (busy) e.preventDefault(); }}>
      <DialogHeader><DialogTitle>Rename file</DialogTitle><DialogDescription className="break-all">{name}</DialogDescription></DialogHeader>
      <form onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !value.trim() || value.trim() === name) return;
        setBusy(true); setError("");
        try { await onRename(value.trim()); onClose(); }
        catch (err) { setError(err instanceof Error ? err.message : "Couldn't rename this file. Try again."); }
        finally { setBusy(false); }
      }}>
        <Input autoFocus aria-label="File name" value={value} disabled={busy} maxLength={200} onChange={(e) => setValue(e.target.value)} onFocus={(e) => {
          const dot = name.lastIndexOf(".");
          e.currentTarget.setSelectionRange(0, dot > 0 ? dot : name.length);
        }} />
        {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
        <DialogFooter className="mt-4 gap-2">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy || !value.trim() || value.trim() === name}>{busy ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}