import { createFileRoute } from "@tanstack/react-router";
import { graphJson } from "@/lib/onedrive.server";
import { userIdFromToken } from "@/lib/appUserConnections.server";

// Streams a file's bytes same-origin so the browser can encrypt or decrypt them locally. Requires the session token.
export const Route = createFileRoute("/api/onedrive/raw/$id")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        if (!/^[\w!.-]+$/.test(params.id)) return new Response("Bad id", { status: 400 });
        const userId = await userIdFromToken(request.headers.get("authorization")?.replace(/^Bearer /, "") ?? null);
        if (!userId) return new Response("Unauthorized", { status: 401 });
        try {
          const it = await graphJson<{ "@microsoft.graph.downloadUrl"?: string }>(userId, `/me/drive/items/${encodeURIComponent(params.id)}?select=id,@microsoft.graph.downloadUrl`);
          const url = it["@microsoft.graph.downloadUrl"];
          if (!url) return new Response("Not found", { status: 404 });
          const up = await fetch(url);
          if (!up.ok || !up.body) return new Response("Download failed", { status: 502 });
          return new Response(up.body, { headers: { "Content-Type": "application/octet-stream", "Cache-Control": "no-store" } });
        } catch { return new Response("Not connected", { status: 401 }); }
      },
    },
  },
});
