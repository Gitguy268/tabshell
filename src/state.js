// The classic VM's saved state, one IndexedDB entry, and the setting both engines share.
export const DEFAULT_RELAY = "wisps://wisp.mercurywork.shop/v86/";
const DB = "tabshell";
const KEY = "vm-state";

const idb = (mode, fn) => new Promise((resolve, reject) => {
  const open = indexedDB.open(DB, 1);
  open.onupgradeneeded = () => open.result.createObjectStore("state");
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const tx = open.result.transaction("state", mode);
    const req = fn(tx.objectStore("state"));
    tx.oncomplete = () => { open.result.close(); resolve(req.result); };
    tx.onerror = tx.onabort = () => { open.result.close(); reject(tx.error); };
  };
});
// A state from an older image would point at files that no longer exist, so it's only used on the same image.
export const loadState = () => idb("readonly", s => s.get(KEY)).catch(() => undefined);
export const hasState = () => idb("readonly", s => s.getKey(KEY)).then(k => k !== undefined, () => false);
export const storeState = buf => idb("readwrite", s => s.put({ image: __IMAGE_ID__, buf }, KEY));
export const clearState = () => idb("readwrite", s => s.delete(KEY));
