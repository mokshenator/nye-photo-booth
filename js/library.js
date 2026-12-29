// Backgrounds the host has added. They stay on this phone, in their own database, apart from the photos.
import { openMedia } from './media.js';
import { canvas, cover, free, toJpeg } from './render.js';

export const LIMIT = 40;
let dbp;
function open() {
  return dbp ??= new Promise((ok, no) => {
    const r = indexedDB.open('nye-booth-backgrounds', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('tiles', { keyPath: 'id' }); r.result.createObjectStore('files', { keyPath: 'id' }); };
    r.onsuccess = () => { r.result.onclose = r.result.onversionchange = () => { try { r.result.close(); } catch {} dbp = null; }; ok(r.result); };
    r.onerror = () => { dbp = null; no(r.error); };
  });
}
async function tx(mode, fn) { // Safari can drop the connection in the background, so retry once
  for (let attempt = 0; ; attempt++) {
    try {
      const db = await open();
      return await new Promise((ok, no) => { const t = db.transaction(['tiles', 'files'], mode); let r; t.oncomplete = () => ok(r?.result); t.onabort = t.onerror = () => no(t.error || new Error('storage failed')); r = fn(t.objectStore('tiles'), t.objectStore('files')); });
    } catch (e) { if (attempt || e?.name === 'QuotaExceededError') throw e; dbp = null; }
  }
}

export const list = () => tx('readonly', (tiles) => tiles.getAll()); // oldest first; { id, moving, thumb }
export const remove = (id) => tx('readwrite', (tiles, files) => { tiles.delete(id); files.delete(id); });
export async function load(id) { const f = await tx('readonly', (_, files) => files.get(id)); if (!f) throw new Error('background is gone'); return openMedia(f.bytes); }

export async function add(file) {
  if ((await list()).length >= LIMIT) throw Object.assign(new Error('full'), { full: true });
  let bytes = await file.arrayBuffer(); const m = await openMedia(bytes);
  try {
    const small = canvas(256, 172); cover(small.getContext('2d'), m.image, 256, 172); const thumb = await toJpeg(small); free(small);
    if (!m.moving) { const flat = canvas(m.width, m.height); cover(flat.getContext('2d'), m.image, m.width, m.height); bytes = await toJpeg(flat); free(flat); } // also shrinks huge pictures
    const id = `lib-${String(Date.now()).padStart(14, '0')}-${crypto.randomUUID().slice(0, 8)}`;
    await tx('readwrite', (tiles, files) => { tiles.put({ id, moving: m.moving, thumb }); files.put({ id, bytes }); });
    return { id, moving: m.moving };
  } finally { m.close(); }
}
