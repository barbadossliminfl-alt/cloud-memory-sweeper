import { graph } from "./onedrive.server";
import { oneDriveRetrySeconds } from "./onedrive-retry";

const TRANSIENT = new Set([500, 502, 503, 504]);

/** Finish reading upstream bytes before responding, so a broken stream can be retried. */
export async function oneDriveThumbnail(userId: string, id: string, size: string): Promise<Response> {
  let rendition = size;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const upstream = await graph(userId, `/me/drive/items/${encodeURIComponent(id)}/thumbnails/0/${rendition}/content`, {
        signal: AbortSignal.timeout(12_000),
      });
      if (!upstream.ok) {
        const body = await upstream.text();
        console.error(`OneDrive thumbnail ${id} failed [${upstream.status}]: ${body}`);
        // Microsoft sometimes cannot generate a video rendition. Try its smaller
        // poster once; if unavailable, report a media failure, not an app crash.
        if (upstream.status === 500 && body.includes("VideoProcessing_")) {
          if (rendition !== "medium" && attempt < 2) { rendition = "medium"; continue; }
          return new Response(`Video preview unavailable [${upstream.status}]: ${body}`, {
            status: 422, headers: { "Cache-Control": "no-store" },
          });
        }
        // Do not retry a 35–60s provider cooldown after only two seconds.
        // Pass the actual hint to the browser, which pauses subsequent scan jobs.
        if (upstream.status === 429) return new Response(`Thumbnail failed [429]: ${body}`, {
          status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(oneDriveRetrySeconds(upstream.headers, body)) },
        });
        if (TRANSIENT.has(upstream.status) && attempt < 2) {
          if (upstream.headers.has("Retry-After")) return new Response(`Thumbnail failed [${upstream.status}]: ${body}`, {
            status: upstream.status, headers: { "Cache-Control": "no-store", "Retry-After": String(oneDriveRetrySeconds(upstream.headers, body)) },
          });
          const delay = 300 * (attempt + 1);
          await new Promise((resolve) => setTimeout(resolve, delay));
          continue;
        }
        return new Response(`Thumbnail failed [${upstream.status}]: ${body}`, {
          status: upstream.status, headers: { "Cache-Control": "no-store" },
        });
      }
      const bytes = await upstream.arrayBuffer();
      return new Response(bytes, {
        headers: {
          "Content-Type": upstream.headers.get("Content-Type") ?? "image/jpeg",
          "Cache-Control": "private, max-age=3600",
          "Vary": "Authorization",
        },
      });
    } catch (error) {
      if (error instanceof Error && error.message === "ONEDRIVE_NOT_CONNECTED") {
        return new Response("OneDrive not connected", { status: 401, headers: { "Cache-Control": "no-store" } });
      }
      // Retry network/time-out/read failures, not configuration or database errors.
      const retryable = error instanceof TypeError || (error instanceof Error && ["AbortError", "TimeoutError"].includes(error.name));
      console.error(`OneDrive thumbnail ${id} request failed (${error instanceof Error ? error.name : "unknown error"})`);
      if (!retryable || attempt === 2) {
        return new Response("OneDrive thumbnail temporarily unavailable", { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "2" } });
      }
      await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
    }
  }
  return new Response("OneDrive thumbnail temporarily unavailable", { status: 503 });
}