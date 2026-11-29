import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CheckCircle2, LoaderCircle, MapPin, ScanEye, Upload, HelpCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { checkPhotoLocation } from "@/lib/location-check.functions";
import type { LocationAssessment } from "@/lib/location-check";

export function LocationCheck() {
  const check = useServerFn(checkPhotoLocation);
  const fileInput = useRef<HTMLInputElement>(null);
  const sequence = useRef(0);
  const [image, setImage] = useState("");
  const [filename, setFilename] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [metadataNote, setMetadataNote] = useState("");
  const [consent, setConsent] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<LocationAssessment | null>(null);

  async function choose(file: File | undefined) {
    if (!file) return;
    const id = ++sequence.current;
    setError(""); setResult(null); setConsent(false); setImage(""); setLatitude(""); setLongitude(""); setMetadataNote(""); setFilename(file.name);
    if (!/\.(jpe?g|png|webp)$/i.test(file.name) || file.size > 25_000_000) { setError("Choose a JPG, PNG or WebP photo under 25 MB."); return; }
    setPreparing(true);
    try {
      const exifr = await import("exifr");
      const gps = await exifr.gps(file).catch(() => undefined);
      const refs: unknown = await exifr.parse(file, { pick: ["GPSLatitudeRef", "GPSLongitudeRef"] }).catch(() => undefined);
      const directions = refs && typeof refs === "object" ? refs as Record<string, unknown> : {};
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) { bitmap.close(); throw new Error("Cannot prepare photo"); }
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
      const preview = canvas.toDataURL("image/jpeg", 0.85);
      if (preview.length > 4_000_000) throw new Error("Photo too large");
      if (id !== sequence.current) return;
      setImage(preview);
      if (gps && Number.isFinite(gps.latitude) && Number.isFinite(gps.longitude)) {
        setLatitude(String(gps.latitude)); setLongitude(String(gps.longitude));
        setMetadataNote(!directions["GPSLatitudeRef"] || !directions["GPSLongitudeRef"] ? "GPS direction tags are missing. East/West or North/South may be wrong; compare against the coordinates shown in your cloud library." : "GPS coordinates read from the photo.");
      } else setMetadataNote("No readable GPS found. Enter the questionable coordinates recorded in your cloud library.");
    } catch { if (id === sequence.current) setError("This photo could not be opened. Try exporting it as JPG or PNG."); }
    finally { if (id === sequence.current) setPreparing(false); }
  }
  const lat = Number(latitude), lon = Number(longitude);
  const valid = latitude.trim() !== "" && longitude.trim() !== "" && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  async function analyze() {
    if (!image || !valid || !consent || busy) return;
    setBusy(true); setError(""); setResult(null);
    try {
      const reply = await check({ data: { image, latitude: lat, longitude: lon, consent: true } });
      if (reply.error) setError(reply.error); else setResult(reply.result);
    } catch { setError("The check could not finish. Make sure you’re signed in. Your GPS data is unchanged."); }
    finally { setBusy(false); }
  }
  const verdict = result?.verdict;
  const Icon = verdict === "likely_mismatch" ? AlertTriangle : verdict === "consistent" ? CheckCircle2 : HelpCircle;
  return <div className="glass space-y-6 rounded-xl p-5 sm:p-6">
    <div className="grid gap-6 md:grid-cols-2">
      <div>
        <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label="Choose photo" disabled={busy || preparing} onChange={(e) => void choose(e.target.files?.[0])} />
        <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
          {image ? <img src={image} alt={filename} className="h-full w-full object-contain" /> : <Upload className="size-10 text-muted-foreground" />}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button variant="outline" disabled={busy || preparing} onClick={() => fileInput.current?.click()}>{preparing ? <LoaderCircle className="size-4 animate-spin" /> : <Upload className="size-4" />}Choose photo</Button>
          <span className="min-w-0 break-all text-sm text-muted-foreground">{filename || "JPG, PNG or WebP"}</span>
        </div>
      </div>
      <div className="space-y-4">
        <h3 className="flex items-center gap-2 text-lg font-semibold"><MapPin className="size-5 text-primary" />Recorded coordinates</h3>
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-2 text-sm">Latitude<Input aria-label="Latitude" type="number" step="any" min={-90} max={90} value={latitude} disabled={busy} onChange={(e) => { setLatitude(e.target.value); setResult(null); }} /></label>
          <label className="space-y-2 text-sm">Longitude<Input aria-label="Longitude" type="number" step="any" min={-180} max={180} value={longitude} disabled={busy} onChange={(e) => { setLongitude(e.target.value); setResult(null); }} /></label>
        </div>
        {metadataNote && <p className="text-sm text-muted-foreground">{metadataNote}</p>}
        <p className="text-sm text-muted-foreground">West and South coordinates are negative. AI findings are suggestions, not verified locations; GPS data will not be changed.</p>
        <label className="flex items-start gap-3 text-sm"><Checkbox checked={consent} disabled={busy} onCheckedChange={(v) => setConsent(v === true)} aria-label="Allow AI photo analysis" /><span>I agree to send this resized photo and these coordinates to AI Gateway for analysis. This uses AI credits.</span></label>
        <Button className="w-full" disabled={!image || !valid || !consent || busy || preparing} onClick={() => void analyze()}>{busy ? <LoaderCircle className="size-4 animate-spin" /> : <ScanEye className="size-4" />}{busy ? "Checking visible landmarks…" : "Check photo location"}</Button>
      </div>
    </div>
    {error && <div role="alert" className="rounded-lg border border-destructive p-4 text-sm text-destructive">{error}</div>}
    {result && <section aria-label="Location assessment" className="border-t border-border pt-5">
      <h3 className="flex items-center gap-2 text-xl font-semibold"><Icon className={verdict === "likely_mismatch" ? "size-5 text-destructive" : "size-5 text-primary"} />{verdict === "likely_mismatch" ? "Likely GPS mismatch" : verdict === "consistent" ? "No clear mismatch found" : "Not enough visual evidence"}</h3>
      <p className="mt-2 text-sm text-muted-foreground">AI confidence: {result.confidence} · GPS unchanged</p>
      <p className="mt-3">{result.summary}</p>
      {result.landmarks.length > 0 && <><h4 className="mt-4 font-semibold">Visible evidence</h4><ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{result.landmarks.map((landmark, i) => <li key={i}>{landmark}</li>)}</ul></>}
      {result.suggestedPlace && <p className="mt-4"><span className="font-semibold">Possible location: </span>{result.suggestedPlace}</p>}
      <p className="mt-4 text-sm text-muted-foreground">{result.limitations}</p>
    </section>}
  </div>;
}