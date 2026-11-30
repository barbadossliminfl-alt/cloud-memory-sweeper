import { useState } from "react";
import { ArrowUpDown, CheckSquare, ClipboardPaste, Copy, FolderPlus, Scissors, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuShortcut, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SORT_LABELS, SORT_OPTIONS, type SortKey } from "@/lib/media-library";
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
  onRename?: ((id: string, name: string) => Promise<void>) | undefined;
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

export function FileToolbar({ actions, selecting, setSelecting, selected, clearSelection, selectAll, sort }: { actions: FolderFileActions; selecting: boolean; setSelecting: (s: boolean) => void; selected: string[]; clearSelection: () => void; selectAll: () => void; sort?: { value: SortKey; onChange: (v: SortKey) => void } | undefined }) {
  const [newOpen, setNewOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const n = selected.length;
  const run = async (f: () => Promise<void>) => { setBusy(true); try { await f(); } finally { setBusy(false); } };
  return (
    <div className="glass sticky top-2 z-30 mt-4 flex flex-wrap items-center gap-2 rounded-xl p-2" aria-label="File actions">
      <Button size="sm" variant={selecting ? "default" : "outline"} aria-pressed={selecting} onClick={() => { if (selecting) clearSelection(); setSelecting(!selecting); }}>
        <CheckSquare className="size-4" />{selecting ? `${n} selected` : "Select"}
      </Button>
      {selecting && <Button size="sm" variant="ghost" onClick={selectAll}>Select all</Button>}
      <Button size="sm" variant="outline" disabled={!n || busy} onClick={() => { actions.onCut(selected); clearSelection(); setSelecting(false); }}><Scissors className="size-4" />Cut</Button>
      <Button size="sm" variant="outline" disabled={!n || busy} onClick={() => { actions.onCopy(selected); clearSelection(); setSelecting(false); }}><Copy className="size-4" />Copy</Button>
      <Button size="sm" variant={actions.clipboard ? "default" : "outline"} disabled={busy || !actions.clipboard} title={actions.clipboard ? undefined : "Cut or copy files first"} onClick={() => run(actions.onPaste)}>
        <ClipboardPaste className="size-4" />{actions.clipboard ? `Paste ${actions.clipboard.count} here` : "Paste"}
      </Button>
      {actions.clipboard && <Button size="icon" variant="ghost" className="size-8" aria-label="Clear clipboard" onClick={actions.onClearClipboard}><X className="size-4" /></Button>}
      <Button size="sm" variant="outline" disabled={!n || busy} className="text-destructive" onClick={() => setConfirm(true)}><Trash2 className="size-4" />Delete</Button>
      <span className="mx-1 h-6 w-px shrink-0 bg-border" />
      <Button size="sm" variant="outline" disabled={busy} onClick={() => setNewOpen(true)}><FolderPlus className="size-4" />New folder</Button>
      {sort && <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="outline" aria-label={`Sort files, currently ${SORT_LABELS[sort.value]}`} title="Sort files by name or date">
            <ArrowUpDown className="size-4" />Sort: {SORT_LABELS[sort.value]}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuRadioGroup value={sort.value} onValueChange={(v) => sort.onChange(v as SortKey)}>
            {SORT_OPTIONS.map((option) => (
              <DropdownMenuRadioItem key={option.key} value={option.key}>
                {option.label}
                <DropdownMenuShortcut className="text-xs text-muted-foreground">{option.hint}</DropdownMenuShortcut>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>}
      <NewFolderDialog open={newOpen} onOpenChange={setNewOpen} onCreate={actions.onNewFolder} />
      <ConfirmTrash open={confirm} onOpenChange={setConfirm} what={`${n} file${n === 1 ? "" : "s"}`} trashName={actions.trashName}
        onConfirm={() => run(async () => { await actions.onDelete(selected); clearSelection(); setSelecting(false); })} />
    </div>
  );
}

/** Name + 6-digit PIN (entered twice) for a new private folder. */
export function NewPrivateFolderDialog({ open, onOpenChange, onCreate }: { open: boolean; onOpenChange: (o: boolean) => void; onCreate: (name: string, pin: string) => Promise<void> }) {
  const [name, setName] = useState("Private");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [busy, setBusy] = useState(false);
  const valid = !!name.trim() && /^\d{6}$/.test(pin) && pin === pin2;
  const digits = (s: string) => s.replace(/\D/g, "").slice(0, 6);
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { setPin(""); setPin2(""); } onOpenChange(o); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>New private folder</DialogTitle></DialogHeader>
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (!valid) return; setBusy(true); try { await onCreate(name.trim(), pin); onOpenChange(false); setName("Private"); setPin(""); setPin2(""); } catch { /* toast shown by caller */ } finally { setBusy(false); } }}>
          <Input autoFocus aria-label="Folder name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
          <Input aria-label="6-digit PIN" placeholder="Create a 6-digit PIN" type="password" inputMode="numeric" autoComplete="new-password" value={pin} onChange={(e) => setPin(digits(e.target.value))} />
          <Input aria-label="Confirm PIN" placeholder="Enter the PIN again" type="password" inputMode="numeric" autoComplete="new-password" value={pin2} onChange={(e) => setPin2(digits(e.target.value))} />
          {pin2.length === 6 && pin !== pin2 && <p className="text-sm text-destructive">The PINs don't match.</p>}
          <p className="text-xs text-muted-foreground">You'll need this PIN to open the folder in Cloud Breeze. If you forget it, you can reset it with two-step sign-in.</p>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={busy || !valid}>Create</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Asks for the 6-digit PIN of a private folder. */
export function UnlockDialog({ folder, onOpenChange, onUnlock, onResetPin }: { folder: string | null; onOpenChange: (o: boolean) => void; onUnlock: (pin: string) => Promise<boolean>; onResetPin?: (() => void) | undefined }) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState("");
  return (
    <Dialog open={!!folder} onOpenChange={(o) => { if (!o) { setPin(""); setWrong(""); } onOpenChange(o); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Unlock "{folder}"</DialogTitle></DialogHeader>
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (pin.length !== 6) return; setBusy(true); try { const ok = await onUnlock(pin); if (ok) { setPin(""); setWrong(""); onOpenChange(false); } else { setWrong("Wrong PIN. Try again."); setPin(""); } } catch (err) { setWrong(err instanceof Error ? err.message : "Couldn't check the PIN."); setPin(""); } finally { setBusy(false); } }}>
          <Input autoFocus aria-label="PIN" placeholder="6-digit PIN" type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => { setWrong(""); setPin(e.target.value.replace(/\D/g, "").slice(0, 6)); }} />
          {wrong && <p role="alert" className="text-sm text-destructive">{wrong}</p>}
          <DialogFooter>
            {onResetPin && <Button type="button" variant="link" className="mr-auto px-0" onClick={onResetPin}>Forgot PIN? Reset it</Button>}
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={busy || pin.length !== 6}>Unlock</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
