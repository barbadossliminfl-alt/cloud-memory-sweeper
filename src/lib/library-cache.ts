import type { OdFolder } from "@/lib/onedrive.functions";

/**
 * Tab-scoped cache so a page reload doesn't force a full OneDrive re-read.
 * Wiped on every fresh launch (new tab/app start) and on logout.
 */
const DB = "cloud-breeze-cache";
const STORE = "libraries";

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => { d.close(); resolve(req.result); };
    tx.onerror = () => { d.close(); reject(tx.error); };
  });
}

export async function saveOdTree(userId: string, tree: OdFolder) {
  try { await run("readwrite", (s) => s.put({ userId, tree }, "onedrive")); } catch { /* cache is optional */ }
}

export async function loadOdTree(userId: string): Promise<OdFolder | undefined> {
  try {
    const row = await run<{ userId: string; tree: OdFolder } | undefined>("readonly", (s) => s.get("onedrive"));
    return row?.userId === userId ? row.tree : undefined;
  } catch { return undefined; }
}

export async function clearLibraryCache() {
  try { await run("readwrite", (s) => s.clear()); } catch { /* ignore */ }
}
