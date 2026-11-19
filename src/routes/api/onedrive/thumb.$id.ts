import { createFileRoute } from "@tanstack/react-router";
import { oneDriveThumbnail } from "@/lib/onedrive-thumbnail.server";
import { userIdFromToken } from "@/lib/appUserConnections.server";

// Streams a OneDrive thumbnail same-origin so the browser can analyse it. Requires the user's session token.
export const Route = createFileRoute("/api/onedrive/thumb/$id")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        if (!/^[\w!.-]+$/.test(params.id)) return new Response("Bad id", { status: 400 });
        const url = new URL(request.url);
        const token = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? url.searchParams.get("t");
        const size = url.searchParams.get("size") === "big" ? "c1600x1600" : "large";
        try {
          const userId = await userIdFromToken(token);
          if (!userId) return new Response("Unauthorized", { status: 401 });
          return await oneDriveThumbnail(userId, params.id, size);
        } catch {
          console.error(`OneDrive thumbnail ${params.id} authentication check unavailable`);
          return new Response("Thumbnail temporarily unavailable", { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "2" } });
        }
      },
    },
  },
});
