import { describe, expect, it } from "vitest";
import { assessLocationResult, locationCheckInput } from "./location-check";
const result = { verdict: "likely_mismatch", confidence: "high", summary: "Visible public landmark conflicts with recorded coordinates.", landmarks: ["Distinctive public landmark"], suggestedPlace: "Miami, Florida, United States", limitations: "Not GPS verification." };
describe("photo GPS assessment rules", () => {
  it("requires permission before sending a photo for AI analysis", () => {
    expect(locationCheckInput.safeParse({ image: "data:image/jpeg;base64,YWJj", latitude: 25.77, longitude: 80.13, consent: false }).success).toBe(false);
    expect(locationCheckInput.safeParse({ image: "data:image/jpeg;base64,YWJj", latitude: 25.77, longitude: 80.13, consent: true }).success).toBe(true);
  });
  it("preserves signed recorded coordinates rather than automatically repairing them", () => {
    expect(locationCheckInput.parse({ image: "data:image/jpeg;base64,YWJj", latitude: 25.77, longitude: -80.13, consent: true }).longitude).toBe(-80.13);
  });
  it("rejects out-of-range GPS and external image URLs", () => {
    expect(locationCheckInput.safeParse({ image: "https://example.com/photo.jpg", latitude: 91, longitude: 181, consent: true }).success).toBe(false);
  });
  it("does not flag a mismatch without visible landmark evidence", () => {
    expect(assessLocationResult({ ...result, landmarks: [] }).verdict).toBe("inconclusive");
  });
  it("does not flag low-confidence guesses", () => {
    expect(assessLocationResult({ ...result, confidence: "low" })).toMatchObject({ verdict: "inconclusive", suggestedPlace: null });
  });
  it("retains an evidence-backed likely mismatch for user review", () => {
    expect(assessLocationResult(result)).toMatchObject({ verdict: "likely_mismatch", suggestedPlace: "Miami, Florida, United States" });
  });
});