const databaseName = 'EverForestEditor';
const storeName = 'documents';
let databasePromise;

function database() {
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: 'path' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('其他编辑器窗口正在占用草稿存储。'));
    });
  }
  return databasePromise;
}

async function transaction(mode, operation) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const request = operation(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error ?? new Error('草稿存储操作已取消。'));
    tx.onerror = () => reject(tx.error ?? request.error);
  });
}

export function readDrafts() {
  return transaction('readonly', (store) => store.getAll());
}

export function writeDraft(draft) {
  return transaction('readwrite', (store) => store.put(draft));
}

export function removeDraft(path) {
  return transaction('readwrite', (store) => store.delete(path));
}
