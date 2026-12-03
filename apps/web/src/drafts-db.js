const DB_NAME = "ImageSpliceWorkbenchDB";
const DB_VERSION = 1;
const STORE_NAME = "projects";
const memoryFallbackStore = new Map();

function openDraftsDb() {
  return new Promise((resolve, reject) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
          store.createIndex("updatedAt", "updatedAt");
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    } catch (err) {
      reject(err);
    }
  });
}

export async function listDrafts() {
  try {
    const db = await openDraftsDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const items = (req.result || []).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch (_err) {
    return Array.from(memoryFallbackStore.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }
}

export async function saveDraftRecord(record) {
  try {
    const db = await openDraftsDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => reject(tx.error);
    });
  } catch (_err) {
    memoryFallbackStore.set(record.id, record);
    return record;
  }
}

export async function deleteDraftRecord(id) {
  try {
    const db = await openDraftsDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (_err) {
    memoryFallbackStore.delete(id);
  }
}
