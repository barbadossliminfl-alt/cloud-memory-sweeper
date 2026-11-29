/** Security rules shared by the private-folder PIN reset endpoint and its tests. */
export function assertPinResetAllowed(claims: { aal?: unknown } | null | undefined): void {
  if (claims?.aal !== "aal2") {
    throw new Error("Verify with two-step sign-in before resetting your PIN.");
  }
}

export function isValidPrivatePin(value: unknown): value is string {
  return typeof value === "string" && /^\d{6}$/.test(value);
}
