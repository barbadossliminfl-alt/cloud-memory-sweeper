/** Fixed-size GCM records: each upload record is a OneDrive 320 KiB multiple. */
export const VAULT_RECORD = 10 * 320 * 1024;
export const VAULT_PLAIN_RECORD = VAULT_RECORD - 16;
/** Decrypted per-file details kept inside the encrypted folder manifest. */
export interface VaultEntry { itemId: string; name: string; size: number; nonce: string; kind: "image" | "video" | "audio"; modified: number; capturedAt?: number; createdAt?: number }
/** Stored in .cb-vault.json; the manifest itself is AES-GCM ciphertext, so file names stay hidden. */
export interface VaultEncHeader { v: 1; salt: string; manifest: string; iv: string }
export const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
export const fromBase64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export function encryptedSize(size: number): number {
  if (!Number.isSafeInteger(size) || size < 0) throw new Error("Invalid file size.");
  return size + Math.max(1, Math.ceil(size / VAULT_PLAIN_RECORD)) * 16;
}
export function recordIv(nonce: string, index: number): Uint8Array<ArrayBuffer> {
  const prefix = fromBase64(nonce);
  if (prefix.length !== 8 || !Number.isInteger(index) || index < 0 || index > 0xffffffff) throw new Error("Invalid encryption record.");
  const iv = new Uint8Array(12);
  iv.set(prefix);
  new DataView(iv.buffer).setUint32(8, index);
  return iv;
}
export async function vaultKey(raw: string): Promise<CryptoKey> {
  const bytes = fromBase64(raw);
  if (bytes.length !== 32) throw new Error("Invalid AES-256 key.");
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}
function parameters(file: { id: string; size: number; nonce: string }, index: number) {
  return { name: "AES-GCM", iv: recordIv(file.nonce, index), additionalData: new TextEncoder().encode(`CloudBreeze:1:${file.id}:${file.size}:${index}`), tagLength: 128 };
}
export async function encryptRecord(key: CryptoKey, file: { id: string; size: number; nonce: string }, index: number, plain: ArrayBuffer) {
  return crypto.subtle.encrypt(parameters(file, index), key, plain);
}
export async function decryptRecord(key: CryptoKey, file: { id: string; size: number; nonce: string }, index: number, encrypted: ArrayBuffer) {
  return crypto.subtle.decrypt(parameters(file, index), key, encrypted);
}
/** The AES key is derived from the PIN in the browser and never stored, so a forgotten PIN cannot be recovered. */
export async function deriveVaultKey(pin: string, salt: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: fromBase64(salt), iterations: 310000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
const MANIFEST_AAD = new TextEncoder().encode("CloudBreeze:manifest:1");
export async function sealManifest(key: CryptoKey, salt: string, entries: Record<string, VaultEntry>): Promise<VaultEncHeader> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: MANIFEST_AAD }, key, new TextEncoder().encode(JSON.stringify(entries)));
  return { v: 1, salt, iv: toBase64(iv), manifest: toBase64(new Uint8Array(ct)) };
}
/** Throws on a wrong PIN (GCM authentication fails). */
export async function openManifest(key: CryptoKey, h: VaultEncHeader): Promise<Record<string, VaultEntry>> {
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(h.iv), additionalData: MANIFEST_AAD }, key, fromBase64(h.manifest));
  return JSON.parse(new TextDecoder().decode(pt)) as Record<string, VaultEntry>;
}
/** Encrypts a whole file as fixed-size authenticated records. */
export async function encryptFile(key: CryptoKey, file: { id: string; size: number; nonce: string }, plain: Uint8Array): Promise<Uint8Array> {
  const out = new Uint8Array(encryptedSize(plain.length));
  const n = Math.max(1, Math.ceil(plain.length / VAULT_PLAIN_RECORD));
  for (let i = 0; i < n; i++) {
    const part = plain.slice(i * VAULT_PLAIN_RECORD, (i + 1) * VAULT_PLAIN_RECORD);
    out.set(new Uint8Array(await encryptRecord(key, file, i, part.buffer)), i * VAULT_RECORD);
  }
  return out;
}
export async function decryptFile(key: CryptoKey, file: { id: string; size: number; nonce: string }, data: Uint8Array): Promise<Uint8Array> {
  if (data.length !== encryptedSize(file.size)) throw new Error("Encrypted file is damaged.");
  const out = new Uint8Array(file.size);
  for (let i = 0, o = 0; o < file.size || i === 0; i++) {
    const rec = data.slice(i * VAULT_RECORD, (i + 1) * VAULT_RECORD);
    const pt = new Uint8Array(await decryptRecord(key, file, i, rec.buffer));
    out.set(pt, o); o += pt.length;
    if (!pt.length) break;
  }
  return out;
}
