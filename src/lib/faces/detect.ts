import type { Face } from "./match";

// Browser-only: the face engine (TensorFlow.js) is imported lazily so it never enters SSR.
type FaceApi = typeof import("@vladmandic/face-api");
let api: Promise<FaceApi> | null = null;
function engine(): Promise<FaceApi> {
  return api ??= (async () => {
    const faceapi = await import("@vladmandic/face-api");
    await (faceapi.tf as unknown as { ready: () => Promise<void> }).ready();
    const url = "/models/faces";
    await Promise.all([
      faceapi.nets.ssdMobilenetv1.loadFromUri(url),
      faceapi.nets.tinyFaceDetector.loadFromUri(url),
      faceapi.nets.faceLandmark68Net.loadFromUri(url),
      faceapi.nets.faceRecognitionNet.loadFromUri(url),
    ]);
    return faceapi;
  })().catch((e) => { api = null; throw e; });
}

export const warmFaceEngine = () => engine().then(() => undefined);

export async function loadImage(url: string, signal?: AbortSignal): Promise<HTMLImageElement> {
  const res = await fetch(url, signal ? { signal } : {});
  if (!res.ok) throw new Error(`image ${res.status}`);
  const blobUrl = URL.createObjectURL(await res.blob());
  try {
    const img = new Image();
    img.src = blobUrl;
    await img.decode();
    return img;
  } finally { setTimeout(() => URL.revokeObjectURL(blobUrl), 0); }
}

/** "fast" (TinyFaceDetector) is for background indexing; "accurate" (SSD MobileNet) for the photo the user opens. */
export type DetectMode = "fast" | "accurate";

export async function detectInImage(img: HTMLImageElement, mode: DetectMode = "accurate"): Promise<Face[]> {
  const faceapi = await engine();
  const W = img.naturalWidth || 1, H = img.naturalHeight || 1;
  const opts = mode === "fast"
    ? new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.5 })
    : new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 });
  const found = await faceapi.detectAllFaces(img, opts).withFaceLandmarks().withFaceDescriptors();
  return found.map((f) => {
    const b = f.detection.box;
    return { box: { x: b.x / W, y: b.y / H, w: b.width / W, h: b.height / H }, d: Array.from(f.descriptor, (v) => Math.round(v * 1e4) / 1e4) };
  });
}

/** Detect every face in a photo; boxes are fractions of the image size. */
export async function detectFaces(url: string, signal?: AbortSignal, mode: DetectMode = "accurate"): Promise<Face[]> {
  const [, img] = await Promise.all([engine(), loadImage(url, signal)]);
  return detectInImage(img, mode);
}
