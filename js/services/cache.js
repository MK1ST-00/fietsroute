// Kleine IndexedDB-wrapper voor opgehaalde tegels.
const DB = 'fietsroute';
const STORE = 'tiles';
const MAX_AGE_MS = 30 * 24 * 3600 * 1000; // 30 dagen

let dbPromise = null;
function open() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export async function get(key) {
  try {
    const db = await open();
    const v = await new Promise((resolve, reject) => {
      const r = db.transaction(STORE).objectStore(STORE).get(key);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    if (!v || Date.now() - v.t > MAX_AGE_MS) return null;
    return v.value;
  } catch {
    return null;
  }
}

export async function put(key, value) {
  try {
    const db = await open();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ t: Date.now(), value }, key);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch { /* cache is een bonus */ }
}
