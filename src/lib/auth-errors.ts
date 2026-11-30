/** True when a server call failed because the sign-in session is missing, expired or revoked. */
export function isAuthError(e: unknown): boolean {
  const text = e instanceof Error ? `${e.name} ${e.message}` : typeof e === "object" && e ? JSON.stringify(e) : String(e);
  return /unauthori[sz]ed|\b401\b|jwt expired|invalid jwt|auth session missing|refresh token|session (not found|expired)/i.test(text);
}
