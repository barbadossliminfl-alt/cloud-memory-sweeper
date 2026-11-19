import { describe, expect, it } from "vitest";
import { oneDriveRetrySeconds } from "./onedrive-retry";

describe("OneDrive cooldown hints", () => {
  it("preserves long cooldowns rather than capping at two seconds", () => {
    expect(oneDriveRetrySeconds(new Headers({ "Retry-After": "59" }))).toBe(59);
  });
  it("reads the nested video service retry hint", () => {
    expect(oneDriveRetrySeconds(new Headers(), '{"detail":"{\\"retryAfterSeconds\\":35}"}')).toBe(35);
  });
  it("supports the HTTP date form", () => {
    expect(oneDriveRetrySeconds(new Headers({ "Retry-After": "Thu, 19 Nov 2026 23:01:00 GMT" }), "", Date.parse("2026-11-19T23:00:00Z"))).toBe(60);
  });
});