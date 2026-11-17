import { createFileRoute } from "@tanstack/react-router";
import { graphJson } from "@/lib/onedrive.server";
import { userIdFromToken } from "@/lib/appUserConnections.server";

// Redirects to a fresh, short-lived OneDrive download link so videos can play. Requires the user's session token.
export const Route = createFileRoute("/api/onedrive/content/$id")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        if (!/^[\w!.-]+$/.test(params.id)) return new Response("Bad id", { status: 400 });
        const userId = await userIdFromToken(new URL(request.url).searchParams.get("t"));
        if (!userId) return new Response("Unauthorized", { status: 401 });
        try {
          const it = await graphJson<{ "@microsoft.graph.downloadUrl"?: string }>(userId, `/me/drive/items/${encodeURIComponent(params.id)}?select=id,@microsoft.graph.downloadUrl`);
          const url = it["@microsoft.graph.downloadUrl"];
          if (!url) return new Response("Not found", { status: 404 });
          return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store" } });
        } catch { return new Response("Not connected", { status: 401 }); }
      },
    },
  },
});
