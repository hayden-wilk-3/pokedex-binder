// Saves the binder in IndexedDB (room for photos), falling back to localStorage when
// IndexedDB is unavailable (some private-browsing modes).

const DB_NAME = "pokedex-binder";
const STORE = "kv";
const KEY = "binder";
const LS_KEY = "pokedex-binder:state";

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB failed to open"));
    req.onblocked = () => reject(new Error("IndexedDB blocked"));
  }).catch((e) => {
    dbPromise = null;
    throw e;
  });
  return dbPromise;
}

function tx(mode, fn) {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const store = t.objectStore(STORE);
        let result;
        const req = fn(store);
        if (req) req.onsuccess = () => (result = req.result);
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error || new Error("Transaction aborted"));
      })
  );
}

/** Returns the saved binder, or null when nothing has been saved on this device yet. */
export async function loadState() {
  try {
    const v = await tx("readonly", (s) => s.get(KEY));
    if (v) return v;
  } catch {
    /* fall through to localStorage */
  }
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function saveState(state) {
  try {
    await tx("readwrite", (s) => s.put(state, KEY));
    try {
      localStorage.removeItem(LS_KEY);
    } catch {
      /* ignore */
    }
    return "indexeddb";
  } catch {
    localStorage.setItem(LS_KEY, JSON.stringify(state));
    return "localstorage";
  }
}

/** Ask the browser not to evict the binder when the device runs low on space. */
export async function requestPersistence() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch {
    /* ignore */
  }
  return false;
}

export async function storageEstimate() {
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const { usage, quota } = await navigator.storage.estimate();
      return { usage: usage || 0, quota: quota || 0 };
    }
  } catch {
    /* ignore */
  }
  return null;
}
