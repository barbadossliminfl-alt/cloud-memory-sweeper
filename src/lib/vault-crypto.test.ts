import { describe, expect, it } from "vitest";
import { decryptFile, deriveVaultKey, encryptFile, openManifest, sealManifest, decryptRecord, encryptedSize, encryptRecord, recordIv, toBase64, vaultKey, VAULT_RECORD, VAULT_PLAIN_RECORD } from "./vault-crypto";

describe("private-folder AES-256-GCM", () => {
  const file = { id: "photo123", size: 4, nonce: toBase64(new Uint8Array(8)) };
  const key = () => vaultKey(toBase64(crypto.getRandomValues(new Uint8Array(32))));
  it("encrypts actual bytes and reads the identical file back", async () => {
    const k = await key();
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const ciphertext = await encryptRecord(k, file, 0, bytes.buffer);
    expect(new Uint8Array(ciphertext)).not.toEqual(bytes);
    expect(new Uint8Array(await decryptRecord(k, file, 0, ciphertext))).toEqual(bytes);
  });
  it("rejects changed ciphertext rather than returning corrupted media", async () => {
    const k = await key();
    const data = new Uint8Array(await encryptRecord(k, file, 0, new Uint8Array([1, 2, 3, 4]).buffer));
    data[0] = (data[0] ?? 0) ^ 1;
    await expect(decryptRecord(k, file, 0, data.buffer)).rejects.toThrow();
  });
  it("rejects a wrong key", async () => {
    const data = await encryptRecord(await key(), file, 0, new ArrayBuffer(4));
    await expect(decryptRecord(await key(), file, 0, data)).rejects.toThrow();
  });
  it("binds records to their file and position", async () => {
    const k = await key();
    const data = await encryptRecord(k, file, 0, new ArrayBuffer(4));
    await expect(decryptRecord(k, { ...file, id: "other" }, 0, data)).rejects.toThrow();
    await expect(decryptRecord(k, file, 1, data)).rejects.toThrow();
    expect(recordIv(file.nonce, 0)).not.toEqual(recordIv(file.nonce, 1));
  });
  it("uses 256-bit keys and 128-bit authentication tags, including empty files", async () => {
    await expect(vaultKey(toBase64(new Uint8Array(16)))).rejects.toThrow();
    expect(encryptedSize(0)).toBe(16);
    expect(encryptedSize(VAULT_PLAIN_RECORD)).toBe(VAULT_RECORD);
    expect(encryptedSize(VAULT_PLAIN_RECORD + 1)).toBe(VAULT_RECORD + 17);
  });
  it("round-trips a multi-record file and refuses the manifest with a wrong PIN", async () => {
    const salt = toBase64(crypto.getRandomValues(new Uint8Array(16)));
    const k = await deriveVaultKey("123456", salt);
    const big = crypto.getRandomValues(new Uint8Array(VAULT_PLAIN_RECORD + 1000).subarray(0, 65536));
    const plain = new Uint8Array(VAULT_PLAIN_RECORD + 1000); plain.set(big);
    const f = { id: "f1", size: plain.length, nonce: toBase64(crypto.getRandomValues(new Uint8Array(8))) };
    expect(await decryptFile(k, f, await encryptFile(k, f, plain))).toEqual(plain);
    const h = await sealManifest(k, salt, {});
    await expect(openManifest(await deriveVaultKey("654321", salt), h)).rejects.toThrow();
    expect(await openManifest(k, h)).toEqual({});
  }, 60000);
});
