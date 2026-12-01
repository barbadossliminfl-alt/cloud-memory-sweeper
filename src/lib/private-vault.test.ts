import { describe, expect, it } from "vitest";
import { assertResettable, assertPinResetAllowed, formatRecoveryKey, isValidPrivatePin, normalizeRecoveryKey } from "./private-vault";

describe("private-folder PIN reset", () => {
  it("allows a reset only after two-step verification reaches AAL2", () => {
    expect(() => assertPinResetAllowed({ aal: "aal2" })).not.toThrow();
    expect(() => assertPinResetAllowed({ aal: "aal1" })).toThrow("Verify with two-step sign-in");
    expect(() => assertPinResetAllowed(null)).toThrow("Verify with two-step sign-in");
  });

  it("requires the replacement PIN to be exactly six digits", () => {
    expect(isValidPrivatePin("123456")).toBe(true);
    expect(isValidPrivatePin("12345")).toBe(false);
    expect(isValidPrivatePin("1234567")).toBe(false);
    expect(isValidPrivatePin("12a456")).toBe(false);
  });
});

describe("private-folder recovery key", () => {
  it("formats 10 bytes as CB- plus four groups of four characters", () => {
    const key = formatRecoveryKey(new Uint8Array(10).fill(255));
    expect(key).toBe("CB-ZZZZ-ZZZZ-ZZZZ-ZZZZ");
    expect(formatRecoveryKey(new Uint8Array(10))).toBe("CB-0000-0000-0000-0000");
  });

  it("accepts the key typed loosely: lowercase, no dashes, without CB, O for 0", () => {
    const key = formatRecoveryKey(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]));
    const canonical = normalizeRecoveryKey(key);
    expect(canonical).toHaveLength(16);
    expect(normalizeRecoveryKey(key.toLowerCase().replace(/-/g, ""))).toBe(canonical);
    expect(normalizeRecoveryKey(key.slice(3))).toBe(canonical);
    expect(normalizeRecoveryKey("CB-OOOO-0000-0000-0000")).toBe("0000000000000000");
  });

  it("rejects text that can't be a recovery key", () => {
    expect(normalizeRecoveryKey("123456")).toBeNull();
    expect(normalizeRecoveryKey("CB-0000-0000-0000-000U")).toBeNull();
    expect(normalizeRecoveryKey(null)).toBeNull();
  });
});

describe("encrypted folder PIN recovery", () => {
  it("refuses PIN reset for encrypted folders", () => {
    expect(() => assertResettable({ enc: { v: 1 } })).toThrow(/can't be reset/);
  });
  it("allows PIN reset for unencrypted folders", () => {
    expect(() => assertResettable({})).not.toThrow();
  });
});
