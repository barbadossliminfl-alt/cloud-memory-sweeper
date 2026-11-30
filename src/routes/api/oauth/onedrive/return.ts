import { createFileRoute } from "@tanstack/react-router";

// Plain HTML landing page for the OneDrive sign-in popup; hands the one-time code to the opener.
export const Route = createFileRoute("/api/oauth/onedrive/return")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const connectorId = url.searchParams.get("connector_id") ?? "";
        const code = url.searchParams.get("code") ?? "";
        const success = url.searchParams.get("success") === "true";
        const offline = url.searchParams.get("offline_access_allowed");
        const error = url.searchParams.get("error");
        const result = success && offline === "false" ? { success: true, connectorId, code: null }
          : success && code ? { success: true, connectorId, code }
          : { success: false, connectorId, error: error ?? (success ? "Missing code" : "Sign-in failed") };
        const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
        const safeJson = JSON.stringify(result).replace(/<\//g, "<\\/");
        const html = `<!DOCTYPE html><html><head><title>Finishing sign-in…</title></head>
<body style="font-family:system-ui;background:#0b0f14;color:#e6edf3;display:grid;place-items:center;height:100vh">
<p>${result.success ? "Signed in — closing…" : "Failed: " + esc(("error" in result && result.error) || "Unknown error")}</p>
<script>
const r = ${safeJson};
const msg = { type: r.success ? "appUserConnectorOAuthComplete" : "appUserConnectorOAuthFailed", connectorId: r.connectorId, code: r.code ?? null, error: r.error === "Failed to exchange token" ? "token_exchange_failed" : "sign_in_failed" };
// Microsoft's pages can sever window.opener (common on phones), so also hand off via same-origin storage.
try { localStorage.setItem("cb-od-oauth", JSON.stringify({ ...msg, at: Date.now() })); } catch (e) {}
try { const bc = new BroadcastChannel("cb-od-oauth"); bc.postMessage(msg); bc.close(); } catch (e) {}
if (window.opener && window.opener !== window) { try { window.opener.postMessage(msg, window.location.origin); } catch (e) {} }
window.close();
// If this page is a full tab that cannot close itself, go back to the app, which finishes the handoff.
setTimeout(function () { location.replace("/"); }, 800);
</script></body></html>`;
        return new Response(html, { headers: { "Content-Type": "text/html" } });
      },
    },
  },
});
