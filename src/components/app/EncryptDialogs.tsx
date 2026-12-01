import { useEffect, useState } from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function ForgottenPinWarning() {
  return (
    <div role="alert" className="flex gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
      <ShieldAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
      <p><strong>Warning:</strong> if you forget your PIN code, this folder and all the media inside it can never be accessed again. PIN recovery doesn't work for encrypted folders.</p>
    </div>
  );
}

/** Shown right after a private folder's PIN is created. */
export function EncryptPromptDialog({ folder, onYes, onLater }: { folder: string | null; onYes: () => void; onLater: () => void }) {
  return (
    <Dialog open={!!folder} onOpenChange={(o) => { if (!o) onLater(); }}>
      <DialogContent className="bg-card max-w-md" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><ShieldCheck className="size-5 text-keep" />Pin code created! Would you like to encrypt?</DialogTitle>
          <DialogDescription>Encryption scrambles the files in "{folder}" with AES-256 so they can only be opened in Cloud Breeze with your PIN. You can also do it later: right-click the folder and choose Encrypt Folder.</DialogDescription>
        </DialogHeader>
        <ForgottenPinWarning />
        <DialogFooter>
          <Button variant="ghost" onClick={onLater}>Not right now</Button>
          <Button onClick={onYes}>Yes</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Right-click "Encrypt Folder": asks for the PIN and confirms the warning. */
export function EncryptFolderDialog({ folder, initialPin, fileCount, onOpenChange, onEncrypt }: { folder: string | null; initialPin?: string | undefined; fileCount: number; onOpenChange: (o: boolean) => void; onEncrypt: (pin: string) => Promise<void> }) {
  const [pin, setPin] = useState("");
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { setPin(initialPin ?? ""); setOk(false); setError(""); }, [folder, initialPin]);
  return (
    <Dialog open={!!folder} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
      <DialogContent className="bg-card max-w-md">
        <DialogHeader>
          <DialogTitle>Encrypt "{folder}"</DialogTitle>
          <DialogDescription>{fileCount ? `${fileCount} file${fileCount === 1 ? "" : "s"} will be encrypted with AES-256 on this PC, and the readable originals moved to the OneDrive Recycle Bin.` : "New files you encrypt here will be scrambled with AES-256."}</DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (pin.length !== 6 || !ok) return; setBusy(true); setError(""); try { await onEncrypt(pin); onOpenChange(false); } catch (err) { setError((err as Error).message || "Couldn't encrypt the folder."); } finally { setBusy(false); } }}>
          <ForgottenPinWarning />
          <Input autoFocus aria-label="PIN" placeholder="Folder's 6-digit PIN" type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => { setError(""); setPin(e.target.value.replace(/\D/g, "").slice(0, 6)); }} />
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={ok} onChange={(e) => setOk(e.target.checked)} />I understand a forgotten PIN means this folder can never be opened.</label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={busy || pin.length !== 6 || !ok}>{busy ? "Encrypting…" : "Encrypt Folder"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
