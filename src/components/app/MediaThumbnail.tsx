import { useState } from "react";
import { Film, ImageOff } from "lucide-react";
import { freshUrl } from "@/lib/fresh-token";
import { cn } from "@/lib/utils";

/** Never substitute a generic poster for visual duplicate evidence. This is display-only. */
export function MediaThumbnail({ src, name, video = false, className }: {
  src?: string | undefined; name: string; video?: boolean; className?: string | undefined;
}) {
  const url = freshUrl(src);
  const [failedUrl, setFailedUrl] = useState<string>();
  if (!url || failedUrl === url) return (
    <span role="img" aria-label={`${name}: preview unavailable`} className={cn("flex flex-col items-center justify-center gap-2 bg-secondary text-muted-foreground", className)}>
      {video ? <Film className="size-8" /> : <ImageOff className="size-8" />}
      <span className="text-xs">Preview unavailable</span>
    </span>
  );
  return <img src={url} alt={name} loading="lazy" className={className} onError={() => setFailedUrl(url)} />;
}