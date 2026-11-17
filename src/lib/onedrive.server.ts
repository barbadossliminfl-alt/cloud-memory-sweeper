import { callAsAppUser, appUserReconnectRequired } from "@/integrations/lovable/appUserConnector";
import { getConnectionKeyForUser } from "@/lib/appUserConnections.server";

export const GATEWAY_BASE_URL = "https://connector-gateway.lovable.dev";
export const ONEDRIVE = "microsoft_onedrive";
export const ONEDRIVE_SCOPES = ["openid", "profile", "email", "offline_access", "User.Read", "Files.ReadWrite"];

export class OneDriveNotConnected extends Error { constructor() { super("ONEDRIVE_NOT_CONNECTED"); } }

/** Calls Microsoft Graph as the signed-in app user. */
export async function graph(userId: string, path: string, init?: RequestInit): Promise<Response> {
  const key = await getConnectionKeyForUser(userId, ONEDRIVE);
  if (!key) throw new OneDriveNotConnected();
  const res = await callAsAppUser({ gatewayBaseUrl: GATEWAY_BASE_URL, connectionAPIKey: key, connectorId: ONEDRIVE, path, ...(init ? { init } : {}), requiredScopes: ONEDRIVE_SCOPES });
  if (await appUserReconnectRequired(res)) throw new OneDriveNotConnected();
  return res;
}

export async function graphJson<T>(userId: string, path: string): Promise<T> {
  const res = await graph(userId, path);
  if (!res.ok) {
    const body = await res.text();
    console.error(`OneDrive request failed [${res.status}]: ${body}`);
    throw new Error(`OneDrive request failed [${res.status}]`);
  }
  return res.json() as Promise<T>;
}
