import { z } from "zod";

export const locationCheckInput = z.object({
  image: z.string().max(4_000_000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  consent: z.literal(true),
});

export const locationAssessment = z.object({
  verdict: z.enum(["likely_mismatch", "consistent", "inconclusive"]),
  confidence: z.enum(["low", "medium", "high"]),
  summary: z.string().max(1500),
  landmarks: z.array(z.string().max(300)).max(8),
  suggestedPlace: z.string().max(300).nullable(),
  limitations: z.string().max(1500),
});
export type LocationAssessment = z.infer<typeof locationAssessment>;

/** Weak or absent visual evidence must never produce a mismatch flag. */
export function assessLocationResult(value: unknown): LocationAssessment {
  const result = locationAssessment.parse(value);
  if (result.confidence === "low" || !result.landmarks.some((s) => s.trim())) {
    return { ...result, verdict: "inconclusive", suggestedPlace: null };
  }
  return result;
}