import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ScanEye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LocationCheck } from "@/components/app/LocationCheck";

export const Route = createFileRoute("/location-check")({
  head: () => ({ meta: [
    { title: "Photo location check — Cloud Breeze" },
    { name: "description", content: "Compare visible photo landmarks with recorded GPS coordinates and review possible mismatches without changing your media." },
    { property: "og:title", content: "Photo location check — Cloud Breeze" },
    { property: "og:description", content: "Review AI-assisted GPS mismatch flags with visual evidence and uncertainty." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: PhotoLocationPage,
});
function PhotoLocationPage() {
  return <main className="mx-auto max-w-4xl px-6 py-8">
    <Button asChild variant="ghost" size="sm"><Link to="/"><ArrowLeft className="size-4" />Back to library</Link></Button>
    <h1 className="mt-6 flex items-center gap-3 text-3xl font-bold"><ScanEye className="size-7 text-primary" />Photo location check</h1>
    <p className="mb-6 mt-2 text-muted-foreground">Review questionable GPS with visible landmark evidence.</p>
    <LocationCheck />
  </main>;
}