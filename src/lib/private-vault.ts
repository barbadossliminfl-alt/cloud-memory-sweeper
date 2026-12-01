/** Security rules shared by the private-folder PIN reset endpoint and its tests. */
export function assertPinResetAllowed(claims: { aal?: unknown } | null | undefined): void {
  if (claims?.aal !== "aal2") {
    throw new Error("Verify with two-step sign-in before resetting your PIN.");
  }
}

export function isValidPrivatePin(value: unknown): value is string {
  return typeof value === "string" && /^\d{6}$/.test(value);
}

// Recovery keys: 80 random bits shown once as CB-XXXX-XXXX-XXXX-XXXX (Crockford base32, no I/L/O/U).
const RK_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Formats 10 random bytes as a readable recovery key. */
export function formatRecoveryKey(bytes: Uint8Array): string {
  if (bytes.length !== 10) throw new Error("A recovery key needs 10 random bytes.");
  let bits = 0, value = 0, out = "";
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += RK_ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  return `CB-${out.match(/.{4}/g)!.join("-")}`;
}

/** Normalizes what a user typed or pasted; returns the 16 key characters, or null when it can't be a key. */
export function normalizeRecoveryKey(input: unknown): string | null {
  if (typeof input !== "string") return null;
  let s = input.toUpperCase().replace(/[\s-]/g, "");
  if (s.length === 18 && s.startsWith("CB")) s = s.slice(2);
  s = s.replace(/O/g, "0").replace(/[IL]/g, "1");
  return s.length === 16 && [...s].every((c) => RK_ALPHABET.includes(c)) ? s : null;
}

/** Encrypted folders have no PIN recovery: the PIN is the only way to derive their AES key. */
export function assertResettable(vault: { enc?: unknown } | null | undefined): void {
  if (vault?.enc) throw new Error("This folder is encrypted. Its PIN can't be reset — without the PIN the files can't be opened.");
}
