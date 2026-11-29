import { useEffect, useState } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TwoFactorDialog } from "./TwoFactor";
import { isValidPrivatePin, normalizeRecoveryKey } from "@/lib/private-vault";

const digits = (value: string) => value.replace(/\D/g, "").slice(0, 6);
type Stage = "loading" | "verify" | "choose" | "setup" | "pin" | "key" | "error";

/** Requires authenticator-app verification immediately before choosing a replacement PIN. */
export function ResetPinDialog({
  folder,
  onOpenChange,
  onReset,
  onResetWithKey,
}: {
  folder: string | null;
  onOpenChange: (open: boolean) => void;
  onReset: (pin: string) => Promise<void>;
  /** Fallback when the authenticator app is lost: the folder's one-time recovery key. */
  onResetWithKey?: ((key: string, pin: string) => Promise<void>) | undefined;
}) {
  const [stage, setStage] = useState<Stage>("loading");
  const [factorId, setFactorId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [rkey, setRkey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!folder) return;
    let live = true;
    setStage("loading");
    setFactorId(null);
    setCode("");
    setPin("");
    setPin2("");
    setRkey("");
    setError("");
    void (async () => {
      // Resetting a PIN always asks for a fresh code, even when sign-in already reached AAL2.
      const { data: factors, error: factorError } = await supabase.auth.mfa.listFactors();
      if (!live) return;
      if (factorError) {
        setError("Couldn't check two-step sign-in. Please try again.");
        setStage("error");
        return;
      }
      const factor = factors?.totp?.[0];
      if (!factor) {
        setStage(onResetWithKey ? "choose" : "setup");
        return;
      }
      setFactorId(factor.id);
      setStage("verify");
    })();
    return () => {
      live = false;
    };
  }, [folder]);

  const close = (open: boolean) => {
    if (!open) {
      setStage("loading");
      setCode("");
      setPin("");
      setPin2("");
      setRkey("");
      setError("");
    }
    onOpenChange(open);
  };

  if (stage === "setup") {
    return (
      <TwoFactorDialog
        open={!!folder}
        onOpenChange={close}
        onVerified={() => {
          setError("");
          setStage("pin");
        }}
      />
    );
  }

  const verify = async () => {
    if (!factorId || code.length !== 6) return;
    setBusy(true);
    setError("");
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
    if (verifyError) {
      setBusy(false);
      setCode("");
      setError("That code didn't work. Check your authenticator app and try again.");
      return;
    }
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    setBusy(false);
    if (data?.currentLevel !== "aal2") {
      setError("Verification didn't finish. Please try again.");
      return;
    }
    setCode("");
    setStage("pin");
  };

  const submit = async () => {
    if (!isValidPrivatePin(pin) || pin !== pin2) return;
    if (stage === "key" && (!onResetWithKey || !normalizeRecoveryKey(rkey))) return;
    setBusy(true);
    setError("");
    try {
      if (stage === "key") await onResetWithKey!(rkey, pin);
      else await onReset(pin);
      close(false);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Couldn't reset the PIN. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!folder} onOpenChange={close}>
      <DialogContent className="glass max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {stage === "verify" && <ShieldCheck className="size-5 text-primary" />}
            {stage === "key" && <KeyRound className="size-5 text-primary" />}
            {stage === "pin" || stage === "key" ? `Reset PIN for "${folder ?? ""}"` : "Reset private-folder PIN"}
          </DialogTitle>
          <DialogDescription>
            {stage === "verify"
              ? "Enter the 6-digit code from your authenticator app before choosing a new PIN."
              : stage === "pin"
                ? "Two-step verification is complete. Choose a new 6-digit PIN."
                : stage === "key"
                  ? "Enter the recovery key you saved for this folder, then choose a new 6-digit PIN."
                  : stage === "choose"
                    ? "Two-step sign-in isn't set up. Set it up now, or use this folder's recovery key."
                    : "Confirm it's you before resetting this PIN."}
          </DialogDescription>
        </DialogHeader>

        {stage === "loading" && (
          <p className="py-3 text-sm text-muted-foreground">Checking two-step sign-in…</p>
        )}
        {stage === "verify" && (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void verify();
            }}
          >
            <Input
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              aria-label="Authenticator code"
              value={code}
              onChange={(event) => {
                setError("");
                setCode(digits(event.target.value));
              }}
            />
            {onResetWithKey && (
              <Button type="button" variant="link" className="h-auto px-0" onClick={() => { setError(""); setCode(""); setStage("key"); }}>
                Lost your authenticator? Use recovery key
              </Button>
            )}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => close(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy || code.length !== 6}>
                {busy ? "Checking…" : "Verify"}
              </Button>
            </DialogFooter>
          </form>
        )}
        {stage === "choose" && (
          <div className="grid gap-2">
            <Button onClick={() => setStage("setup")}><ShieldCheck className="size-4" /> Set up authenticator app</Button>
            <Button variant="outline" onClick={() => setStage("key")}><KeyRound className="size-4" /> Use recovery key</Button>
          </div>
        )}
        {(stage === "pin" || stage === "key") && (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            {stage === "key" && (
              <Input
                autoFocus
                autoComplete="off"
                spellCheck={false}
                placeholder="CB-XXXX-XXXX-XXXX-XXXX"
                aria-label="Recovery key"
                className="font-mono uppercase"
                value={rkey}
                onChange={(event) => {
                  setError("");
                  setRkey(event.target.value.slice(0, 40));
                }}
              />
            )}
            <Input
              autoFocus={stage === "pin"}
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              placeholder="New 6-digit PIN"
              aria-label="New 6-digit PIN"
              value={pin}
              onChange={(event) => {
                setError("");
                setPin(digits(event.target.value));
              }}
            />
            <Input
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              placeholder="Enter the new PIN again"
              aria-label="Confirm new PIN"
              value={pin2}
              onChange={(event) => {
                setError("");
                setPin2(digits(event.target.value));
              }}
            />
            {pin2.length === 6 && pin !== pin2 && (
              <p className="text-sm text-destructive">The PINs don't match.</p>
            )}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => close(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy || !isValidPrivatePin(pin) || pin !== pin2 || (stage === "key" && !normalizeRecoveryKey(rkey))}>
                {busy ? "Saving…" : "Reset PIN"}
              </Button>
            </DialogFooter>
          </form>
        )}
        {stage === "error" && (
          <Button variant="outline" className="w-full" onClick={() => close(false)}>
            Close
          </Button>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
