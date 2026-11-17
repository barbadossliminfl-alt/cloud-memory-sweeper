import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { authorizeAppUserOAuth, exchangeAppUserOAuthCode, disconnectAppUser } from "@/integrations/lovable/appUserConnector";
import { saveConnectionKeyForUser, getConnectionKeyForUser, deleteConnectionForUser } from "@/lib/appUserConnections.server";
import { GATEWAY_BASE_URL, ONEDRIVE, ONEDRIVE_SCOPES, graph } from "@/lib/onedrive.server";

export const oneDriveStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const key = await getConnectionKeyForUser(context.userId, ONEDRIVE);
    if (!key) return { connected: false };
    try {
      const res = await graph(context.userId, "/me?$select=displayName,userPrincipalName,mail");
      if (!res.ok) return { connected: false };
      const me = (await res.json()) as { displayName?: string; mail?: string; userPrincipalName?: string };
      return { connected: true, name: me.displayName ?? "", email: me.mail ?? me.userPrincipalName ?? "" };
    } catch { return { connected: false }; }
  });

export const startOneDriveConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const clientKey = process.env['MICROSOFT_ONEDRIVE_APP_USER_CONNECTOR_CLIENT_API_KEY'];
    if (!clientKey) throw new Error("MICROSOFT_ONEDRIVE_APP_USER_CONNECTOR_CLIENT_API_KEY is not set");
    const request = getRequest();
    if (!request) throw new Error("OAuth must start from an app request.");
    const url = new URL(request.url);
    const sandboxHost = url.hostname === "localhost" ? request.headers.get("x-forwarded-host") : null;
    const returnUrl = new URL("/api/oauth/onedrive/return", sandboxHost ? `https://${sandboxHost}` : url.origin).toString();
    const { authorizationUrl } = await authorizeAppUserOAuth({
      gatewayBaseUrl: GATEWAY_BASE_URL, connectorId: ONEDRIVE, appUserId: context.userId, clientAPIKey: clientKey, returnUrl,
      credentialsConfiguration: { scopes: ONEDRIVE_SCOPES, prompt: "select_account", domain_hint: "none" },
    });
    return { authorizationUrl };
  });

export const completeOneDriveConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { code: string }) => {
    if (typeof d?.code !== "string" || d.code.length > 2000) throw new Error("Invalid code");
    return d;
  })
  .handler(async ({ data, context }) => {
    const { connectionAPIKey, connectorId } = await exchangeAppUserOAuthCode(GATEWAY_BASE_URL, data.code);
    if (connectorId !== ONEDRIVE) throw new Error("OAuth completion returned the wrong connector");
    await saveConnectionKeyForUser(context.userId, connectorId, connectionAPIKey);
    return { ok: true };
  });

export const disconnectOneDrive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const key = await getConnectionKeyForUser(context.userId, ONEDRIVE);
    if (key) {
      try { await disconnectAppUser({ gatewayBaseUrl: GATEWAY_BASE_URL, connectionAPIKey: key, connectorId: ONEDRIVE }); }
      catch (e) { console.error(e); }
      await deleteConnectionForUser(context.userId, ONEDRIVE);
    }
    return { ok: true };
  });
