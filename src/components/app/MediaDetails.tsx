import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MediaThumbnail } from "./MediaThumbnail";
import type { BrowseItem } from "./MediaBrowser";

const date = (t?: number) => t && t > 0 ? new Date(t).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : undefined;
const bytes = (n?: number) => n === undefined ? undefined : n < 1024 ** 2 ? `${(n / 1024).toFixed(0)} KB` : n < 1024 ** 3 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${(n / 1024 ** 3).toFixed(2)} GB`;
const dur = (ms?: number) => { if (!ms) return undefined; const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

export function MediaDetails({ item, onClose }: { item: BrowseItem; onClose: () => void }) {
  const ext = item.name.includes(".") ? item.name.split(".").pop()!.toUpperCase() : "";
  const rows: [string, string | undefined][] = [
    ["Name", item.name],
    ["Type", `${item.kind === "image" ? "Photo" : item.kind === "video" ? "Video" : "Music"}${ext ? ` · ${ext}` : ""}`],
    ["Folder", item.folderPath || undefined],
    ["Size", bytes(item.size)],
    ["Dimensions", item.width && item.height ? `${item.width} × ${item.height} px (${((item.width * item.height) / 1e6).toFixed(1)} MP)` : undefined],
    ["Length", dur(item.duration)],
    ["Date taken", date(item.capturedAt)],
    ["Created", date(item.createdAt)],
    ["Last modified", date(item.modified)],
    ["Camera", item.camera],
    ["Location", item.lat !== undefined && item.lon !== undefined ? `${Math.abs(item.lat).toFixed(5)}°${item.lat >= 0 ? "N" : "S"}, ${Math.abs(item.lon).toFixed(5)}°${item.lon >= 0 ? "E" : "W"}` : undefined],
  ];
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="glass max-w-lg">
        <DialogHeader><DialogTitle>Details</DialogTitle></DialogHeader>
        {item.kind !== "audio" && <MediaThumbnail src={item.thumb} name={item.name} video={item.kind === "video"} className="mx-auto max-h-48 rounded-lg object-contain" />}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd className="break-all">{v ?? "—"}</dd></div>)}
        </dl>
        {item.lat !== undefined && item.lon !== undefined && <a className="text-sm text-primary underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${item.lat}&mlon=${item.lon}#map=14/${item.lat}/${item.lon}`}>Open location on map</a>}
      </DialogContent>
    </Dialog>
  );
}
