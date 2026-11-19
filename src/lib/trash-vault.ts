/** Files Cloud Breeze sent to the OneDrive Recycle Bin, kept on this PC so they can be restored. */
export interface VaultEntry { id: string; name: string; size: number; deletedAt: number }
const KEY = "cb-trash-vault";

export function readVault(): VaultEntry[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]") as VaultEntry[]; return Array.isArray(v) ? v.filter((e) => Date.now() - e.deletedAt < 30 * 86_400_000) : []; }
  catch { return []; }
}
export function recordTrashed(entries: Omit<VaultEntry, "deletedAt">[]) {
  if (!entries.length || typeof localStorage === "undefined") return;
  const now = Date.now();
  const ids = new Set(entries.map((e) => e.id));
  const next = [...entries.map((e) => ({ ...e, deletedAt: now })), ...readVault().filter((e) => !ids.has(e.id))].slice(0, 5000);
  localStorage.setItem(KEY, JSON.stringify(next));
}
export function forgetTrashed(ids: string[]) {
  const s = new Set(ids);
  localStorage.setItem(KEY, JSON.stringify(readVault().filter((e) => !s.has(e.id))));
}
export function clearVault() { localStorage.removeItem(KEY); }
