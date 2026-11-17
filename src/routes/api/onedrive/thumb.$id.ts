import { createFileRoute } from "@tanstack/react-router";
import { graph } from "@/lib/onedrive.server";

// Streams a OneDrive thumbnail same-origin so the browser can analyse it.
export const Route = createFileRoute("/api/onedrive/thumb/$id")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        if (!/^[\w!.-]+$/.test(params.id)) return new Response("Bad id", { status: 400 });
        const size = new URL(request.url).searchParams.get("size") === "big" ? "c1600x1600" : "large";
        const res = await graph(`/me/drive/items/${encodeURIComponent(params.id)}/thumbnails/0/${size}/content`);
        if (!res.ok) return new Response(`Thumbnail failed [${res.status}]`, { status: res.status });
        return new Response(res.body, {
          headers: { "Content-Type": res.headers.get("Content-Type") ?? "image/jpeg", "Cache-Control": "private, max-age=3600" },
        });
      },
    },
  },
});
