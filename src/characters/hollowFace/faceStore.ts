/**
 * Where the player's face picture for the Hollow is kept: IndexedDB, in this browser, on this device. The game has no server and sends it nowhere.
 * (localStorage would hold it too, but only as text and in ~5 MiB shared with everything else: MDN, "Storage quotas and eviction criteria".)
 * One record; replaced when another picture is chosen, deleted by Remove. If the browser cannot store (private windows in some browsers), the picture
 * still shows for this visit and is simply gone next time.
 */
const DB = 'neverending-player-images', STORE = 'images', KEY = 'hollow-face';

export interface FaceRecord { v: 1; blob: Blob; /** linear luminance inside the oval (faceImage.faceLuminance) */ mean: number; w: number; h: number; at: number }

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    if (typeof indexedDB === 'undefined') { rej(new Error('no IndexedDB')); return; }
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error ?? new Error('IndexedDB open failed'));
  });
}
async function tx<T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((res, rej) => { const t = db.transaction(STORE, mode), q = act(t.objectStore(STORE)); t.oncomplete = () => res(q.result); t.onerror = () => rej(t.error ?? q.error); t.onabort = () => rej(t.error ?? new Error('aborted')); });
  } finally { db.close(); }
}

export async function loadFace(): Promise<FaceRecord | null> {
  try { const r = await tx<unknown>('readonly', (s) => s.get(KEY)) as FaceRecord | undefined; return r && r.v === 1 && r.blob instanceof Blob ? r : null; } catch { return null; }
}
/** false: it could not be kept (it still shows until the page is left) */
export async function saveFace(r: FaceRecord): Promise<boolean> { try { await tx('readwrite', (s) => s.put(r, KEY)); return true; } catch { return false; } }
export async function clearFace(): Promise<void> { try { await tx('readwrite', (s) => s.delete(KEY)); } catch { /* nothing kept: nothing to remove */ } }
