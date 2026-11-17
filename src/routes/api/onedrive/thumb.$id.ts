import { createFileRoute } from "@tanstack/react-router";
import { graph } from "@/lib/onedrive.server";
import { userIdFromToken } from "@/lib/appUserConnections.server";

// Streams a OneDrive thumbnail same-origin so the browser can analyse it. Requires the user's session token.
export const Route = createFileRoute("/api/onedrive/thumb/$id")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        if (!/^[\w!.-]+$/.test(params.id)) return new Response("Bad id", { status: 400 });
        const url = new URL(request.url);
        const token = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? url.searchParams.get("t");
        const userId = await userIdFromToken(token);
        if (!userId) return new Response("Unauthorized", { status: 401 });
        const size = url.searchParams.get("size") === "big" ? "c1600x1600" : "large";
        try {
          const res = await graph(userId, `/me/drive/items/${encodeURIComponent(params.id)}/thumbnails/0/${size}/content`);
          if (!res.ok) return new Response(`Thumbnail failed [${res.status}]`, { status: res.status });
          return new Response(res.body, {
            headers: { "Content-Type": res.headers.get("Content-Type") ?? "image/jpeg", "Cache-Control": "private, max-age=3600" },
          });
        } catch { return new Response("Not connected", { status: 401 }); }
      },
    },
  },
});
