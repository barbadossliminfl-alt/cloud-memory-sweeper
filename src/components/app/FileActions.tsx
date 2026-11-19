import { useState } from "react";
import { CheckSquare, ClipboardPaste, Copy, FolderPlus, Scissors, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** File-management callbacks a folder view can offer (OneDrive). */
export interface FolderFileActions {
  clipboard: { mode: "cut" | "copy"; count: number } | null;
  trashName: string;
  onCut: (ids: string[]) => void;
  onCopy: (ids: string[]) => void;
  onPaste: () => Promise<void>;
  onClearClipboard: () => void;
  onDelete: (ids: string[]) => Promise<void>;
  onNewFolder: (name: string) => Promise<void>;
}

export function NewFolderDialog({ open, onOpenChange, onCreate }: { open: boolean; onOpenChange: (o: boolean) => void; onCreate: (name: string) => Promise<void> }) {
  const [name, setName] = useState("New folder");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>New folder</DialogTitle></DialogHeader>
        <form onSubmit={async (e) => { e.preventDefault(); if (!name.trim()) return; setBusy(true); try { await onCreate(name.trim()); onOpenChange(false); setName("New folder"); } finally { setBusy(false); } }}>
          <Input autoFocus aria-label="Folder name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.currentTarget.select()} />
          <DialogFooter className="mt-4">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={busy || !name.trim()}>Create</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ConfirmTrash({ open, onOpenChange, what, trashName, onConfirm }: { open: boolean; onOpenChange: (o: boolean) => void; what: string; trashName: string; onConfirm: () => void }) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Move {what} to the trash?</AlertDialogTitle>
          <AlertDialogDescription>They'll go to {trashName}, where you can restore them if needed.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={onConfirm}>Move to trash</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function FileToolbar({ actions, selecting, setSelecting, selected, clearSelection, selectAll }: { actions: FolderFileActions; selecting: boolean; setSelecting: (s: boolean) => void; selected: string[]; clearSelection: () => void; selectAll: () => void }) {
  const [newOpen, setNewOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const n = selected.length;
  const run = async (f: () => Promise<void>) => { setBusy(true); try { await f(); } finally { setBusy(false); } };
  return (
    <div className="glass mt-4 flex flex-wrap items-center gap-2 rounded-xl p-2" aria-label="File actions">
      <Button size="sm" variant={selecting ? "default" : "outline"} aria-pressed={selecting} onClick={() => { if (selecting) clearSelection(); setSelecting(!selecting); }}>
        <CheckSquare className="size-4" />{selecting ? `${n} selected` : "Select"}
      </Button>
      {selecting && <Button size="sm" variant="ghost" onClick={selectAll}>Select all</Button>}
      <Button size="sm" variant="outline" disabled={!n || busy} onClick={() => { actions.onCut(selected); clearSelection(); setSelecting(false); }}><Scissors className="size-4" />Cut</Button>
      <Button size="sm" variant="outline" disabled={!n || busy} onClick={() => { actions.onCopy(selected); clearSelection(); setSelecting(false); }}><Copy className="size-4" />Copy</Button>
      <Button size="sm" variant="outline" disabled={!n || busy} className="text-destructive" onClick={() => setConfirm(true)}><Trash2 className="size-4" />Delete</Button>
      <span className="mx-1 h-6 w-px bg-border" />
      <Button size="sm" variant="outline" disabled={busy} onClick={() => setNewOpen(true)}><FolderPlus className="size-4" />New folder</Button>
      {actions.clipboard && <>
        <Button size="sm" disabled={busy} onClick={() => run(actions.onPaste)}><ClipboardPaste className="size-4" />Paste {actions.clipboard.count} here</Button>
        <Button size="icon" variant="ghost" className="size-8" aria-label="Clear clipboard" onClick={actions.onClearClipboard}><X className="size-4" /></Button>
      </>}
      <NewFolderDialog open={newOpen} onOpenChange={setNewOpen} onCreate={actions.onNewFolder} />
      <ConfirmTrash open={confirm} onOpenChange={setConfirm} what={`${n} file${n === 1 ? "" : "s"}`} trashName={actions.trashName}
        onConfirm={() => run(async () => { await actions.onDelete(selected); clearSelection(); setSelecting(false); })} />
    </div>
  );
}
