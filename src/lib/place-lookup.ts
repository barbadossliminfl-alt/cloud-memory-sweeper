import { cellCentre, placeNames, rememberPlaceName } from "./media-search";
import { placeLookupKey, validLocation, verifiedPlaceName } from "./place-names";

/**
 * Looks up place names for the grid cells these files fall in, one request per second
 * (OpenStreetMap's limit), skipping cells already saved on this PC. Only cell centres leave the PC.
 */
export async function lookupPlaces(points: { lat?: number | undefined; lon?: number | undefined }[], onName: () => void, signal: AbortSignal) {
  const cells = new Map<string, { lat: number; lon: number }>();
  for (const p of points) {
    if (!validLocation(p.lat, p.lon)) continue;
    const c = cellCentre(p.lat!, p.lon!);
    cells.set(placeLookupKey(c), c);
  }
  for (const [key, c] of cells) {
    if (signal.aborted) return;
    if (placeNames()[key]) continue;
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=10&accept-language=en&lat=${c.lat}&lon=${c.lon}`, { signal });
      if (r.ok) {
        const name = verifiedPlaceName(c, await r.json());
        if (name && !signal.aborted) { rememberPlaceName(key, name); onName(); }
      }
    } catch { if (signal.aborted) return; /* offline: try again next time */ }
    await new Promise((res) => setTimeout(res, 1100));
  }
}
