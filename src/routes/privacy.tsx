import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import logo from "@/assets/cloud-breeze-logo.png.asset.json";

export const Route = createFileRoute("/privacy")({
  head: () => ({ meta: [
    { title: "Privacy Policy — Cloud Breeze" },
    { name: "description", content: "How Cloud Breeze handles OneDrive access, local photo and face analysis, optional AI checks, and stored account data." },
    { property: "og:title", content: "Privacy Policy — Cloud Breeze" },
    { property: "og:description", content: "Privacy information for Cloud Breeze OneDrive media management." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return <main className="mx-auto max-w-3xl px-6 py-8 text-foreground">
    <Button asChild variant="ghost" size="sm"><Link to="/"><ArrowLeft className="size-4" />Back to Cloud Breeze</Link></Button>
    <div className="mt-8 flex items-center gap-4"><img src={logo.url} alt="Cloud Breeze logo" className="h-14 w-20 object-contain" /><span className="font-display text-2xl font-semibold">Cloud Breeze</span></div>
    <h1 className="mt-6 text-3xl font-semibold">Privacy policy</h1>
    <p className="mt-2 text-sm text-muted-foreground">Last updated: December 1, 2026</p>
    <div className="mt-8 space-y-8 text-sm leading-7">
      <section><h2 className="text-lg font-semibold">Your OneDrive and account</h2><p>Cloud Breeze helps you organize photos, videos, and music in your own OneDrive. Sign-in services process your account identity and session information. With your permission, Cloud Breeze accesses file names, folders, sizes, dates, available camera and GPS metadata, thumbnails, and media content through Microsoft Graph. Authorized requests pass through the app’s hosted services. Connection credentials are stored encrypted for your account so you can return without reconnecting each time.</p></section>
      <section><h2 className="text-lg font-semibold">Photo analysis and face matching</h2><p>Duplicate comparisons and face matching run in your browser on your device. Cloud Breeze does not send photos or face descriptors to a remote AI service for these features. The background face index stores numerical face descriptors locally on this device; these are sensitive biometric-derived data. Other people using the same browser profile may be able to access its local data.</p></section>
      <section><h2 className="text-lg font-semibold">Optional AI location checks</h2><p>Checking a photo’s GPS with AI is a separate, optional feature. Only after you consent, a resized copy of the photo and the coordinates you provide are sent through Lovable AI Gateway to an AI provider for analysis. That provider and the hosting service may process or retain requests under their own policies. Do not submit sensitive photos if you do not want this processing. Results are suggestions and do not change your files or their metadata.</p></section>
      <section><h2 className="text-lg font-semibold">Place names</h2><p>To show searchable place names, Cloud Breeze sends approximate location grid-cell centres to OpenStreetMap’s Nominatim service. It does not send photos for these lookups. Like other web services, the recipient may receive connection information such as your IP address. Place results are cached on your device.</p></section>
      <section><h2 className="text-lg font-semibold">What stays on your device</h2><p>Your browser stores library metadata, search and place caches, face descriptors, preferences, and a record of files you moved to trash. Cached libraries let you reopen without reading your entire drive again. Manual OneDrive logout clears the app’s library cache and trash tracker; it does not promise to erase every local store. To remove remaining local indexes and preferences, clear Cloud Breeze’s site data in your browser. Clearing site data also removes local recovery tracking.</p></section>
      <section><h2 className="text-lg font-semibold">File changes and security</h2><p>Rename, copy, move, and folder creation act on your OneDrive when you request them. Deletion requires a final confirmation and sends files to OneDrive’s Recycle Bin, subject to Microsoft’s retention rules. Private-folder PINs and recovery keys are stored as salted hashes in a folder configuration file on your OneDrive. Private folders are app-level access controls, not encryption of your files or a replacement for Microsoft’s Personal Vault. Authenticator-based two-step verification is available in Settings.</p></section>
      <section><h2 className="text-lg font-semibold">Hosting, retention, and your choices</h2><p>Lovable Cloud provides hosting and account services. Operational and security logs may include request details, account identifiers, and errors. Microsoft handles your OneDrive files and its own account records. Retention for these services follows their policies; this app does not set a universal deletion period for provider logs. You can stop using the app, log out, revoke its permission in your Microsoft account, and clear local site data. Revoking access does not delete your OneDrive files.</p></section>
      <section><h2 className="text-lg font-semibold">Privacy questions</h2><p>For privacy questions or requests, email <a href="mailto:CloudBreeze55578855@outlook.com" className="break-all text-primary underline underline-offset-4">CloudBreeze55578855@outlook.com</a>. This policy may be updated as the app changes; the date above identifies this version.</p></section>
    </div>
  </main>;
}