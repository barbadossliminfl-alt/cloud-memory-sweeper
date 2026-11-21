import type { Face } from "./match";

// Per-PC face index: photo id -> detected faces (box + descriptor). Never leaves the browser.
const DB = "cb-face-index", STORE = "faces";
let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  return dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
const memory = new Map<string, Face[]>();
let loaded: Promise<Map<string, Face[]>> | null = null;

export function loadFaceIndex(): Promise<Map<string, Face[]>> {
  return loaded ??= db().then((d) => new Promise<Map<string, Face[]>>((res) => {
    const req = d.transaction(STORE).objectStore(STORE).openCursor();
    req.onsuccess = () => { const c = req.result; if (!c) return res(memory); memory.set(String(c.key), c.value as Face[]); c.continue(); };
    req.onerror = () => res(memory);
  })).catch(() => memory);
}

export async function saveFaces(id: string, faces: Face[]): Promise<void> {
  memory.set(id, faces);
  try { const d = await db(); d.transaction(STORE, "readwrite").objectStore(STORE).put(faces, id); } catch { /* memory copy still works */ }
}

/** Save many photos in one database transaction (much cheaper than one per photo). */
export async function saveFacesBatch(entries: [string, Face[]][]): Promise<void> {
  if (!entries.length) return;
  for (const [id, f] of entries) memory.set(id, f);
  try { const d = await db(); const st = d.transaction(STORE, "readwrite").objectStore(STORE); for (const [id, f] of entries) st.put(f, id); } catch { /* memory copy still works */ }
}

export async function clearFaceIndex(): Promise<void> {
  memory.clear();
  try { const d = await db(); d.transaction(STORE, "readwrite").objectStore(STORE).clear(); } catch { /* ignore */ }
}
