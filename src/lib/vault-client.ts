import { supabase } from "@/integrations/supabase/client";
import { createVaultUpload, getVaultEncryption, saveVaultEncryption, trashOneDriveItems, type OdItem } from "@/lib/onedrive.functions";
import { decryptFile, deriveVaultKey, encryptFile, openManifest, sealManifest, toBase64, VAULT_RECORD, type VaultEntry } from "@/lib/vault-crypto";

async function token() { return (await supabase.auth.getSession()).data.session?.access_token ?? ""; }
async function download(id: string): Promise<Uint8Array> {
  const res = await fetch(`/api/onedrive/raw/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${await token()}` } });
  if (!res.ok) throw new Error(`Couldn't download a file [${res.status}]`);
  return new Uint8Array(await res.arrayBuffer());
}
async function openVault(folderId: string, pin: string) {
  const { enc } = await getVaultEncryption({ data: { folderId } });
  const salt = enc?.salt ?? toBase64(crypto.getRandomValues(new Uint8Array(16)));
  const key = await deriveVaultKey(pin, salt);
  let entries: Record<string, VaultEntry> = {};
  if (enc) { try { entries = await openManifest(key, enc); } catch { throw new Error("Wrong PIN for this encrypted folder."); } }
  return { key, salt, entries, existed: !!enc };
}

/** Encrypts a folder's files in this browser (AES-256-GCM), uploads the ciphertext, then moves the originals to the Recycle Bin. */
export async function encryptFolderFiles(folderId: string, pin: string, files: OdItem[], onProgress: (done: number, total: number) => void) {
  const { key, salt, entries, existed } = await openVault(folderId, pin);
  const save = async () => saveVaultEncryption({ data: { folderId, enc: await sealManifest(key, salt, entries) } });
  if (!existed) await save();
  const trashed: string[] = []; let failed = 0;
  onProgress(0, files.length);
  for (const [i, f] of files.entries()) {
    try {
      const plain = await download(f.id);
      const id = crypto.randomUUID();
      const meta = { id, size: plain.length, nonce: toBase64(crypto.getRandomValues(new Uint8Array(8))) };
      const ct = await encryptFile(key, meta, plain);
      const { uploadUrl } = await createVaultUpload({ data: { folderId, name: `${id}.cbe` } });
      let itemId = "";
      for (let o = 0; o < ct.length; o += VAULT_RECORD) {
        const part = ct.slice(o, o + VAULT_RECORD);
        const r = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Range": `bytes ${o}-${o + part.length - 1}/${ct.length}` }, body: part });
        if (!r.ok) throw new Error(`Upload failed [${r.status}]`);
        if (o + part.length >= ct.length) itemId = ((await r.json()) as { id?: string }).id ?? "";
      }
      if (!itemId) throw new Error("Upload didn't finish");
      entries[id] = { itemId, name: f.name, size: plain.length, nonce: meta.nonce, kind: f.kind, modified: f.modified, ...(f.capturedAt !== undefined ? { capturedAt: f.capturedAt } : {}), ...(f.createdAt !== undefined ? { createdAt: f.createdAt } : {}) };
      await save();
      // Only remove the readable original after its encrypted copy is safely recorded.
      const t = await trashOneDriveItems({ data: { ids: [f.id] } });
      if (!t.failed.length) trashed.push(f.id);
    } catch (e) { console.error("Encrypt file failed", e); failed++; }
    onProgress(i + 1, files.length);
  }
  return { trashed, failed };
}

const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", avif: "image/avif", bmp: "image/bmp", heic: "image/heic", mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg", flac: "audio/flac", aac: "audio/aac" };

/** Decrypts an encrypted folder in memory; returned links exist only in this tab. */
export async function loadEncryptedFolder(folderId: string, pin: string) {
  const { key, entries } = await openVault(folderId, pin);
  const list = Object.entries(entries);
  const out: { id: string; entry: VaultEntry; url: string }[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, list.length) }, async () => {
    while (next < list.length) {
      const [id, entry] = list[next++]!;
      try {
        const plain = await decryptFile(key, { id, size: entry.size, nonce: entry.nonce }, await download(entry.itemId));
        const ext = entry.name.split(".").pop()?.toLowerCase() ?? "";
        out.push({ id, entry, url: URL.createObjectURL(new Blob([plain.buffer as ArrayBuffer], { type: MIME[ext] ?? "application/octet-stream" })) });
      } catch (e) { console.error("Decrypt failed", e); }
    }
  }));
  return { files: out, total: list.length };
}
