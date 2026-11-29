import { describe, expect, it } from "vitest";
import { assertPinResetAllowed, isValidPrivatePin } from "./private-vault";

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
