/** Provider retry hints can be headers, JSON fields, or nested diagnostic text. */
export function oneDriveRetrySeconds(headers: Headers, body = "", now = Date.now()): number {
  const header = headers.get("Retry-After");
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds > 0) return Math.ceil(seconds);
    const date = Date.parse(header);
    if (Number.isFinite(date) && date > now) return Math.ceil((date - now) / 1000);
  }
  const match = body.replace(/\\"/g, '"').match(/(?:"retryAfterSeconds"\s*:\s*|Retry-After:\s*)(\d+)/i);
  return Math.max(1, Number(match?.[1] ?? 60));
}