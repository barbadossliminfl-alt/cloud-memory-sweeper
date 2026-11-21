export interface LocationPoint { lat: number; lon: number }

export function validLocation(lat: unknown, lon: unknown): boolean {
  return typeof lat === "number" && typeof lon === "number" &&
    Number.isFinite(lat) && Number.isFinite(lon) &&
    Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);
}

/** Include signed coordinates so a saved label cannot migrate to another hemisphere. */
export const placeLookupKey = (p: LocationPoint) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;

/** Reject malformed or geographically unrelated reverse-lookup results rather than guessing. */
export function verifiedPlaceName(point: LocationPoint, result: unknown): string | null {
  if (!validLocation(point.lat, point.lon) || !result || typeof result !== "object") return null;
  const data = result as Record<string, unknown>;
  const lat = typeof data["lat"] === "string" && data["lat"].trim() ? Number(data["lat"]) : data["lat"];
  const lon = typeof data["lon"] === "string" && data["lon"].trim() ? Number(data["lon"]) : data["lon"];
  if (typeof lat !== "number" || typeof lon !== "number" || !validLocation(lat, lon)) return null;
  const rad = Math.PI / 180;
  const h = Math.sin((lat - point.lat) * rad / 2) ** 2 +
    Math.cos(point.lat * rad) * Math.cos(lat * rad) * Math.sin((lon - point.lon) * rad / 2) ** 2;
  const distanceKm = 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
  if (distanceKm > 50) return null;
  const address = data["address"];
  if (!address || typeof address !== "object") return null;
  const a = address as Record<string, unknown>;
  const value = (key: string) => typeof a[key] === "string" ? a[key].trim() : "";
  const city = value("city") || value("town") || value("village");
  return [...new Set([city, value("state"), value("country")].filter(Boolean))].join(", ") || null;
}