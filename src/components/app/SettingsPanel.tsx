import { useState } from "react";
import { Check, ExternalLink, KeyRound, LogOut, MessageSquareText, Moon, Palette, ShieldCheck, Smartphone, Sun, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AuthenticatorSetup } from "./TwoFactor";
import { useTheme } from "./ThemeToggle";
import { cn } from "@/lib/utils";

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  oneDriveSignedIn: boolean;
  onLogoutOneDrive: () => void;
};

function Section({ icon: Icon, title, desc, children }: { icon: typeof ShieldCheck; title: string; desc: string; children: React.ReactNode }) {
  return (
    <section className="glass space-y-3 rounded-xl p-4">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary"><Icon className="size-5" /></span>
        <div className="min-w-0">
          <h3 className="font-semibold">{title}</h3>
          <p className="text-sm text-muted-foreground">{desc}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

/** Full Settings window: Security (2FA), Appearance and Account. */
export function SettingsPanel({ open, onOpenChange, oneDriveSignedIn, onLogoutOneDrive }: Props) {
  const [tab, setTab] = useState("security");
  const [appOn, setAppOn] = useState<boolean | null>(null);
  const [phone, setPhone] = useState("");
  const { dark, choose } = useTheme();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl">Settings</DialogTitle>
          <DialogDescription>Security, appearance and your connected accounts.</DialogDescription>
        </DialogHeader>
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="security"><ShieldCheck className="size-4" /> Security</TabsTrigger>
            <TabsTrigger value="appearance"><Palette className="size-4" /> Appearance</TabsTrigger>
            <TabsTrigger value="account"><UserRound className="size-4" /> Account</TabsTrigger>
          </TabsList>

          <TabsContent value="security" className="mt-4 space-y-4">
            <div className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-sm", appOn ? "border-keep/40 bg-keep/10" : "border-border bg-muted/40")}>
              <ShieldCheck className={cn("size-4", appOn ? "text-keep" : "text-muted-foreground")} />
              {appOn === null ? "Checking two-step sign-in…" : appOn ? "Two-step sign-in is on. Your account is protected." : "Two-step sign-in is off. Turn on a method below for extra protection."}
            </div>

            <Section icon={Smartphone} title="Authenticator app" desc="Scan a QR code with Microsoft or Google Authenticator, then enter the 6-digit code.">
              <AuthenticatorSetup active={open} onStatus={setAppOn} />
            </Section>

            <Section icon={MessageSquareText} title="Text message (SMS)" desc="Get a 6-digit code by text message when you sign in.">
              <div className="space-y-2">
                <Label htmlFor="sms-phone">Mobile phone number</Label>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                  <Input id="sms-phone" type="tel" inputMode="tel" placeholder="+1 555 123 4567" value={phone} onChange={(e) => setPhone(e.target.value)} disabled />
                  <Button disabled>Send code</Button>
                </div>
                <p className="text-xs text-muted-foreground">Text-message codes are coming soon.</p>
              </div>
            </Section>

            <Section icon={KeyRound} title="Private folder PIN" desc="Forgot a private folder PIN? Open the locked folder and choose “Forgot PIN? Reset it” — you'll confirm with two-step sign-in, then set a new PIN." >
              <></>
            </Section>
          </TabsContent>

          <TabsContent value="appearance" className="mt-4">
            <Section icon={Palette} title="Theme" desc="Choose how Cloud Breeze looks on this PC.">
              <div className="grid grid-cols-2 gap-3">
                {[{ v: true, label: "Dark", Icon: Moon }, { v: false, label: "Light", Icon: Sun }].map(({ v, label, Icon }) => (
                  <button key={label} type="button" onClick={() => choose(v)} aria-pressed={dark === v}
                    className={cn("flex items-center gap-2 rounded-lg border p-3 text-left transition-colors", dark === v ? "border-primary bg-primary/10" : "border-border hover:bg-muted/50")}>
                    <Icon className="size-4" /> {label} mode
                    {dark === v && <Check className="ml-auto size-4 text-primary" />}
                  </button>
                ))}
              </div>
            </Section>
          </TabsContent>

          <TabsContent value="account" className="mt-4 space-y-4">
            <Section icon={UserRound} title="Microsoft account" desc="Manage your Microsoft profile, password and security info.">
              <Button variant="outline" onClick={() => window.open("https://account.microsoft.com", "_blank", "noopener,noreferrer")}>
                <ExternalLink className="size-4" /> View your Microsoft account
              </Button>
            </Section>
            {oneDriveSignedIn && (
              <Section icon={LogOut} title="OneDrive" desc="Signing out clears your saved library from this PC.">
                <Button variant="destructive" onClick={() => { onOpenChange(false); onLogoutOneDrive(); }}>
                  <LogOut className="size-4" /> Log out of OneDrive
                </Button>
              </Section>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
