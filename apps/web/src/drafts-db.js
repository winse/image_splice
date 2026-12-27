const DB_NAME = "ImageSpliceWorkbenchDB";
const DB_VERSION = 1;
const STORE_NAME = "projects";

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
      req.onsuccess = () => {
        req.result.onversionchange = () => req.result.close();
        resolve(req.result);
      };
      req.onerror = () => reject(req.error);
    } catch (err) {
      reject(err);
    }
  });
}

// A successful request can still be rolled back. Never report success until
// the transaction itself completes. Keep the v2 store and read legacy records.
async function withDraftStore(mode, execute) {
  const db = await openDraftsDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode);
      let result;
      let failure;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure || tx.error || new Error("Draft transaction aborted"));
      tx.onerror = (event) => { failure ||= event.target.error; };
      const stop = (error) => {
        failure = error;
        try { tx.abort(); } catch { reject(error); }
      };
      try {
        execute(tx.objectStore(STORE_NAME), (value) => { result = value; }, stop);
      } catch (error) {
        stop(error);
      }
    });
  } finally {
    db.close();
  }
}

async function listDrafts() {
  const items = await withDraftStore("readonly", (store, done) => {
    const request = store.getAll();
    request.onsuccess = () => done(request.result);
  });
  return items.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

function draftRevision(record) {
  return record ? (record.revision ?? record.updatedAt ?? 0) : null;
}

function draftConflict() {
  return Object.assign(new Error("Draft changed in another window"), { name: "DraftConflict" });
}

// Read, compare and write inside a single transaction across all windows.
// The revision is a fresh token, even for two edits in the same millisecond.
function changeDraft(id, transform, isCurrent = () => true) {
  return withDraftStore("readwrite", (store, done, stop) => {
    const read = store.get(id);
    read.onsuccess = () => {
      try {
        if (!isCurrent()) throw new DOMException("Document closed", "AbortError");
        const oldRecord = read.result;
        const next = transform(oldRecord);
        if (!next) {
          store.delete(id);
          done(null);
          return;
        }
        const record = {
          ...next,
          updatedAt: Math.max(Date.now(), (oldRecord?.updatedAt || 0) + 1),
          revision: newDraftId()
        };
        store.put(record);
        done(record);
      } catch (error) {
        stop(error);
      }
    };
  });
}

function newDraftId() {
  return "draft_" + (globalThis.crypto?.randomUUID?.() || Date.now() + "_" + Math.random().toString(36).slice(2));
}

function saveDraftRecord(record, expectedRevision = null, isCurrent) {
  return changeDraft(record.id, (current) => {
    if (draftRevision(current) !== expectedRevision) throw draftConflict();
    return record;
  }, isCurrent);
}

async function renameDraftRecord(id, title) {
  let previousRevision;
  const record = await changeDraft(id, (current) => {
    if (!current) throw draftConflict();
    previousRevision = draftRevision(current);
    return { ...current, title, payload: { ...current.payload, title } };
  });
  return { record, previousRevision };
}

function deleteDraftRecord(id, expectedRevision) {
  return changeDraft(id, (current) => {
    if (!current || draftRevision(current) !== expectedRevision) throw draftConflict();
    return null;
  });
}
