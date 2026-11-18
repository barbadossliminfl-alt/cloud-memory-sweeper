/** Browser-only hashing helpers. */
const W = 9, H = 8;

function dhashFromSource(src: CanvasImageSource, crop?: { x: number; y: number; w: number; h: number }): string {
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Image analysis unavailable");
  if (crop) ctx.drawImage(src, crop.x, crop.y, crop.w, crop.h, 0, 0, W, H);
  else ctx.drawImage(src, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;
  const g = new Array(W * H);
  for (let i = 0; i < W * H; i++) g[i] = (d[i * 4] ?? 0) * 0.299 + (d[i * 4 + 1] ?? 0) * 0.587 + (d[i * 4 + 2] ?? 0) * 0.114;
  let hex = "";
  for (let y = 0; y < H; y++) {
    let byte = 0;
    for (let x = 0; x < 8; x++) byte = (byte << 1) | (g[y * W + x] < g[y * W + x + 1] ? 1 : 0);
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

/** Fast fingerprint: SHA-256 of size + first/last 256KB (exact-match detection). */
export async function digestFile(file: Blob): Promise<string> {
  const CH = 256 * 1024;
  const parts = file.size <= CH * 2 ? [file] : [file.slice(0, CH), file.slice(file.size - CH)];
  const buf = await new Blob([String(file.size), ...parts]).arrayBuffer();
  const h = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function hashImage(file: Blob) {
  try {
    const bmp = await createImageBitmap(file);
    const cropHashes: string[] = [];
    for (const scale of [0.8, 0.6]) {
      for (const x of [0, 0.5, 1]) for (const y of [0, 0.5, 1]) {
        cropHashes.push(dhashFromSource(bmp, { x: bmp.width * (1 - scale) * x, y: bmp.height * (1 - scale) * y, w: bmp.width * scale, h: bmp.height * scale }));
      }
    }
    const out = { phash: [dhashFromSource(bmp)], cropHashes, width: bmp.width, height: bmp.height };
    bmp.close();
    return out;
  } catch {
    return { phash: [] as string[], cropHashes: [] as string[], width: 0, height: 0 }; // e.g. HEIC: exact match only
  }
}

export function hashVideo(url: string): Promise<{ phash: string[]; width: number; height: number; duration: number; poster: string }> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.muted = true; v.preload = "auto"; v.src = url;
    const points = [0.2, 0.5, 0.8];
    const hashes: string[] = [];
    let poster = "";
    const fail = () => resolve({ phash: [], width: 0, height: 0, duration: 0, poster: "" });
    const t = setTimeout(fail, 15000);
    v.onerror = () => { clearTimeout(t); fail(); };
    v.onloadedmetadata = () => { v.currentTime = v.duration * points[0]!; };
    v.onseeked = () => {
      hashes.push(dhashFromSource(v));
      if (hashes.length === 2) {
        const c = document.createElement("canvas");
        const s = 480 / Math.max(v.videoWidth, 1);
        c.width = v.videoWidth * s; c.height = v.videoHeight * s;
        c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
        poster = c.toDataURL("image/jpeg", 0.8);
      }
      if (hashes.length < points.length) v.currentTime = v.duration * points[hashes.length]!;
      else {
        clearTimeout(t);
        resolve({ phash: hashes, width: v.videoWidth, height: v.videoHeight, duration: v.duration, poster });
      }
    };
  });
}
