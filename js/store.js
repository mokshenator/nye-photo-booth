// Photos live in IndexedDB until the script confirms them. Bytes are stored as
// ArrayBuffers, which Safari handles more reliably than Blobs.
const DB = 'nye-booth', STORE = 'photos';
let dbp;

function open() {
  return dbp ??= new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' }).createIndex('status', 'status');
    r.onsuccess = () => { r.result.onclose = r.result.onversionchange = () => { try { r.result.close(); } catch {} dbp = null; }; ok(r.result); };
    r.onerror = () => { dbp = null; no(r.error); };
  });
}

// Safari can drop the database connection in the background, so retry once.
async function tx(mode, fn) {
  for (let attempt = 0; ; attempt++) {
    try {
      const db = await open();
      return await new Promise((ok, no) => {
        const t = db.transaction(STORE, mode);
        let out;
        t.oncomplete = () => ok(out);
        t.onabort = t.onerror = () => no(t.error || new Error('storage failed'));
        fn(t.objectStore(STORE), (v) => { out = v; });
      });
    } catch (e) {
      if (attempt || e?.name === 'QuotaExceededError') throw e;
      dbp = null;
    }
  }
}
const read = (fn) => tx('readonly', (s, done) => { const r = fn(s); r.onsuccess = () => done(r.result); });
const change = (id, fn) => tx('readwrite', (s, done) => {
  const r = s.get(id);
  r.onsuccess = () => { if (r.result) { const v = fn(r.result); s.put(v); done(v); } };
});

export const newId = (d = new Date()) => {
  const p = (n, l = 2) => String(n).padStart(l, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${crypto.randomUUID().replaceAll('-', '')}`;
};
export const putDraft = (id, original) => tx('readwrite', (s) => s.put({ id, status: 'draft', original, finished: null, uploaded: {} }));
export const finish = (id, original, finished) => tx('readwrite', (s) => s.put({ id, status: 'pending', original, finished, uploaded: {} }));
export const get = (id) => read((s) => s.get(id));
export const pendingIds = () => read((s) => s.index('status').getAllKeys('pending')).then((k) => k.sort());
export const markUploaded = (id, kind) => change(id, (r) => { r.uploaded[kind] = true; return r; });
export const noteError = (id, error) => change(id, (r) => { r.lastError = error; return r; });
export const remove = (id) => tx('readwrite', (s) => s.delete(id));

// A photo left on the edit screen when the page closed counts as "nobody touched it": keep it.
export async function recoverDrafts() {
  const ids = await read((s) => s.index('status').getAllKeys('draft'));
  for (const id of ids) await change(id, (r) => { r.finished ??= r.original.slice(0); r.status = 'pending'; return r; });
  return ids.length;
}
