import { startOneDriveConnect, completeOneDriveConnect } from "@/lib/onedrive-auth.functions";

const CONNECTOR = "microsoft_onedrive";

function waitForCompletion(popup: Window) {
  return new Promise<string | null>((resolve, reject) => {
    let poll: number | undefined;
    const cleanup = () => { window.removeEventListener("message", onMessage); if (poll !== undefined) window.clearInterval(poll); };
    const onMessage = (e: MessageEvent) => {
      const type = e.data?.type;
      if (e.origin !== window.location.origin || e.source !== popup || e.data?.connectorId !== CONNECTOR ||
        (type !== "appUserConnectorOAuthComplete" && type !== "appUserConnectorOAuthFailed")) return;
      cleanup();
      if (type === "appUserConnectorOAuthComplete") { resolve(typeof e.data?.code === "string" ? e.data.code : null); return; }
      popup.close();
      reject(new Error(e.data?.error === "token_exchange_failed"
        ? "Microsoft sign-in returned, but OneDrive access couldn't be completed. The Microsoft connection setup needs to be checked."
        : "Microsoft didn't complete OneDrive permission. Try again and accept the requested access."));
    };
    window.addEventListener("message", onMessage);
    poll = window.setInterval(() => { if (!popup.closed) return; cleanup(); reject(new Error("closed")); }, 500);
  });
}

/** Opens Microsoft's sign-in page in a popup. Must be called directly from a click. */
export async function connectOneDriveWithPopup() {
  const w = 520, h = 680;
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
