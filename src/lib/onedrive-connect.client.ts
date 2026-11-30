import { startOneDriveConnect, completeOneDriveConnect } from "@/lib/onedrive-auth.functions";

const CONNECTOR = "microsoft_onedrive";

const STORE = "cb-od-oauth";
type Msg = { type?: string; connectorId?: string; code?: string | null; error?: string; at?: number };

/** Reads (and clears) a fresh sign-in result left by the return page when the popup lost its opener. */
export function takeStoredResult(maxAgeMs = 10 * 60_000): Msg | null {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return null;
    localStorage.removeItem(STORE);
    const m = JSON.parse(raw) as Msg;
    if (m.connectorId !== CONNECTOR || !m.at || Date.now() - m.at > maxAgeMs) return null;
    return m;
  } catch { return null; }
}

function errorFor(m: Msg) {
  return new Error(m.error === "token_exchange_failed"
    ? "Microsoft sign-in returned, but OneDrive access couldn't be completed. The Microsoft connection setup needs to be checked."
    : "Microsoft didn't complete OneDrive permission. Try again and accept the requested access.");
}

function waitForCompletion(popup: Window) {
  return new Promise<string | null>((resolve, reject) => {
    let poll: number | undefined, giveUp: number | undefined, settled = false;
    let bc: BroadcastChannel | null = null;
    const cleanup = () => {
      settled = true;
      window.removeEventListener("message", onMessage); window.removeEventListener("storage", onStorage);
      if (poll !== undefined) window.clearInterval(poll);
      if (giveUp !== undefined) window.clearTimeout(giveUp);
      bc?.close();
    };
    const handle = (m: Msg | null | undefined) => {
      if (settled || !m || m.connectorId !== CONNECTOR) return;
      if (m.type !== "appUserConnectorOAuthComplete" && m.type !== "appUserConnectorOAuthFailed") return;
      cleanup();
      try { localStorage.removeItem(STORE); } catch { /* ignore */ }
      try { popup.close(); } catch { /* ignore */ }
      if (m.type === "appUserConnectorOAuthComplete") resolve(typeof m.code === "string" ? m.code : null);
      else reject(errorFor(m));
    };
    const onMessage = (e: MessageEvent) => { if (e.origin === window.location.origin) handle(e.data as Msg); };
    const onStorage = (e: StorageEvent) => { if (e.key === STORE && e.newValue) handle(takeStoredResult()); };
    window.addEventListener("message", onMessage);
    window.addEventListener("storage", onStorage);
    try { bc = new BroadcastChannel(STORE); bc.onmessage = (e) => handle(e.data as Msg); } catch { /* unsupported */ }
    // Microsoft's pages can make popup.closed read true while sign-in is still going, so a "closed"
    // window is only treated as cancelled after a grace period with no result.
    poll = window.setInterval(() => {
      handle(takeStoredResult());
      if (settled || !popup.closed || giveUp !== undefined) return;
      giveUp = window.setTimeout(() => { handle(takeStoredResult()); if (!settled) { cleanup(); reject(new Error("closed")); } }, 120_000);
    }, 500);
  });
}

/** Opens Microsoft's sign-in page in a popup. Must be called directly from a click. */
export async function connectOneDriveWithPopup() {
  const w = 520, h = 680;
  try { localStorage.removeItem(STORE); } catch { /* ignore */ }
  const popup = window.open("", "onedrive-signin", `width=${w},height=${h},left=${(screen.width - w) / 2},top=${(screen.height - h) / 2}`);
  if (!popup) throw new Error("Popup blocked. Allow popups and try again.");
  let code: string | null;
  try {
    const { authorizationUrl } = await startOneDriveConnect();
    const done = waitForCompletion(popup);
    popup.location.href = authorizationUrl;
    code = await done;
  } catch (e) { popup.close(); throw e; }
  if (code) await completeOneDriveConnect({ data: { code } });
}

/** Finishes a OneDrive permission whose result arrived after the app lost track of the popup (e.g. reload). */
export async function finishPendingOneDriveConnect() {
  const m = takeStoredResult();
  if (!m) return false;
  if (m.type !== "appUserConnectorOAuthComplete") throw errorFor(m);
  if (m.code) await completeOneDriveConnect({ data: { code: m.code } });
  return true;
}
