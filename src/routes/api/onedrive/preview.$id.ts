import { createFileRoute } from "@tanstack/react-router";
import { graph } from "@/lib/onedrive.server";
import { userIdFromToken } from "@/lib/appUserConnections.server";

// Redirects to OneDrive's own embedded player, which converts formats the browser can't decode (e.g. iPhone HEVC .MOV).
export const Route = createFileRoute("/api/onedrive/preview/$id")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        if (!/^[\w!.-]+$/.test(params.id)) return new Response("Bad id", { status: 400 });
        const userId = await userIdFromToken(new URL(request.url).searchParams.get("t"));
        if (!userId) return new Response("Unauthorized", { status: 401 });
        try {
          const res = await graph(userId, `/me/drive/items/${encodeURIComponent(params.id)}/preview`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
          if (!res.ok) { console.error(`OneDrive preview failed [${res.status}]: ${await res.text()}`); return new Response("Preview unavailable", { status: 502 }); }
          const { getUrl } = (await res.json()) as { getUrl?: string };
          if (!getUrl || !getUrl.startsWith("https://")) return new Response("Preview unavailable", { status: 404 });
          return new Response(null, { status: 302, headers: { Location: getUrl, "Cache-Control": "no-store" } });
        } catch { return new Response("Not connected", { status: 401 }); }
      },
    },
  },
});
