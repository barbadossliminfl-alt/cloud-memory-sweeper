import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const clean = (v: string) => v.replace(/\D/g, "").slice(0, 6);

/** Settings dialog: add or remove an authenticator app. */
export function TwoFactorDialog({ open, onOpenChange, onVerified }: { open: boolean; onOpenChange: (o: boolean) => void; onVerified?: (() => void) | undefined }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><ShieldCheck className="size-5 text-primary" /> Two-step sign-in</DialogTitle>
          <DialogDescription>Use an authenticator app (Microsoft or Google Authenticator) for a 6-digit code at sign-in.</DialogDescription>
        </DialogHeader>
        <AuthenticatorSetup active={open} onVerified={onVerified} />
      </DialogContent>
    </Dialog>
  );
}

/** Authenticator-app setup body, shared by the dialog and the Settings panel. */
export function AuthenticatorSetup({ active: open, onVerified, onStatus }: { active: boolean; onVerified?: (() => void) | undefined; onStatus?: ((on: boolean) => void) | undefined }) {
  const [factorId, setFactorId] = useState<string | null>(null);
  const [active, setActive] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQr(null); setCode(""); setMsg("");
    supabase.auth.mfa.listFactors().then(({ data }) => {
      const f = data?.totp?.[0];
      setActive(!!f); setFactorId(f?.id ?? null); onStatus?.(!!f);
    });
  }, [open]);

  const start = async () => {
    setBusy(true); setMsg("");
    const { data: list } = await supabase.auth.mfa.listFactors();
    for (const f of list?.all ?? []) if (f.factor_type === "totp" && f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Authenticator app" });
    setBusy(false);
    if (error || !data) return setMsg("Couldn't start setup. Please try again.");
    setFactorId(data.id); setQr(data.totp.qr_code); setSecret(data.totp.secret);
  };

  const verify = async () => {
    if (!factorId) return;
    setBusy(true);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
    setBusy(false);
    if (error) return setMsg("That code didn't work. Check the app and try again.");
    setActive(true); setQr(null); setMsg("Two-step sign-in is on."); onStatus?.(true);
    onVerified?.();
  };

  const remove = async () => {
    if (!factorId) return;
    setBusy(true);
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    setBusy(false);
    if (error) return setMsg("To turn this off, sign in with your code first.");
    setActive(false); setFactorId(null); setMsg("Two-step sign-in is off."); onStatus?.(false);
  };

  return (
    <div className="space-y-3">
        {qr ? (
          <div className="space-y-3">
            <p className="text-sm">Scan this with your authenticator app, then type the code it shows.</p>
            <img src={qr} alt="Authenticator setup QR code" className="mx-auto size-44 rounded-lg bg-white p-2" />
            <p className="break-all text-center text-xs text-muted-foreground">Or enter key: {secret}</p>
            <Input inputMode="numeric" placeholder="123456" value={code} onChange={(e) => setCode(clean(e.target.value))} aria-label="Authenticator code" />
            <Button className="w-full" disabled={busy || code.length !== 6} onClick={verify}>Confirm</Button>
          </div>
        ) : active ? (
          <Button variant="outline" className="w-full" disabled={busy} onClick={remove}>Turn off authenticator app</Button>
        ) : (
          <Button className="w-full" disabled={busy} onClick={start}>Set up authenticator app</Button>
        )}
        {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
    </div>
  );
}

/** Blocks the app until a signed-in user with 2FA enters their code. */
export function TwoFactorGate() {
  const [need, setNeed] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const check = async () => {
      const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (data?.nextLevel === "aal2" && data.currentLevel === "aal1") {
        const { data: f } = await supabase.auth.mfa.listFactors();
        setNeed(f?.totp?.[0]?.id ?? null);
      } else setNeed(null);
    };
    check();
    const { data } = supabase.auth.onAuthStateChange(() => { setTimeout(check, 0); });
    return () => data.subscription.unsubscribe();
  }, []);

  if (!need) return null;
  const verify = async () => {
    setBusy(true);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: need, code });
    setBusy(false);
    if (error) setMsg("That code didn't work. Try again."); else setNeed(null);
  };
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-background/90 p-6 backdrop-blur-sm">
      <div className="glass w-full max-w-sm space-y-3 rounded-2xl p-6 text-center shadow-xl">
        <ShieldCheck className="mx-auto size-8 text-primary" />
        <h3 className="text-xl font-semibold">Enter your sign-in code</h3>
        <p className="text-sm text-muted-foreground">Open your authenticator app and type the 6-digit code for Cloud Breeze.</p>
        <Input inputMode="numeric" placeholder="123456" value={code} onChange={(e) => setCode(clean(e.target.value))} aria-label="Sign-in code" />
        <Button className="w-full" disabled={busy || code.length !== 6} onClick={verify}>Continue</Button>
        {msg && <p className="text-sm text-destructive">{msg}</p>}
      </div>
    </div>
  );
}
