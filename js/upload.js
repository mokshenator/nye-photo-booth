// Sends waiting photos to the host's Apps Script and removes them only when it confirms.
import * as store from './store.js';
import * as settings from './settings.js';

const listeners = new Set();
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = (e) => listeners.forEach((fn) => fn(e));

let running = null, again = false, waitUntil = 0;
export let lastProblem = '';

const toBase64 = (buffer) => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1));
  r.onerror = () => no(r.error);
  r.readAsDataURL(new Blob([buffer], { type: 'image/jpeg' }));
});

// text/plain keeps this a "simple" request, which Apps Script needs (no preflight).
export async function call(body, { url, passcode } = settings.load(), timeout = 90000) {
  if (!url || !passcode) return { ok: false, error: 'not_set_up' };
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), timeout);
  try {
    const res = await fetch(url, {
      method: 'POST', redirect: 'follow', signal: stop.signal, cache: 'no-store',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...body, passcode }),
    });
    const text = await res.text();
    try { const out = JSON.parse(text); return out && typeof out === 'object' ? out : { ok: false, error: 'bad_reply' }; }
    catch { return { ok: false, error: 'bad_reply' }; }
  } catch { return { ok: false, error: 'offline' }; }
  finally { clearTimeout(timer); }
}

export const problemText = (error) => ({
  not_set_up: 'Add the script URL and passcode first.',
  offline: 'No connection to the script. Photos stay on this phone and will be sent later.',
  bad_reply: 'The script gave an unexpected answer. Check that it is deployed with access set to “Anyone”, and that the URL ends in /exec.',
  wrong_passcode: 'The script says the passcode is wrong. Uploads are paused until you fix it.',
  locked: 'Too many wrong passcodes. The script is locked for a few minutes, then uploads continue.',
  not_configured: 'The script is missing FOLDER_ID or PASSCODE in Script Properties.',
  folder_missing: 'The script cannot open the folder. Check FOLDER_ID in Script Properties.',
  busy: 'The script is busy. It will be tried again.',
  too_large: 'A photo was over 10 MB, so the script refused it. Export it instead.',
  not_jpeg: 'The script refused a photo because it was not a valid JPEG. Export it instead.',
}[error] || 'The script could not save the photo. It will be tried again.');

async function pass() {
  const cfg = settings.load();
  if (!cfg.url || !cfg.passcode) { lastProblem = 'not_set_up'; return; }
  if (cfg.paused) { lastProblem = 'wrong_passcode'; return; } // never hammer the script with a bad passcode
  if (Date.now() < waitUntil) return;
  for (const id of await store.pendingIds()) {
    for (const kind of ['finished', 'original']) {
      const rec = await store.get(id);
      if (!rec || rec.uploaded[kind]) continue;
      const reply = await call({ action: 'upload', id, kind, data: await toBase64(rec[kind]) }, cfg);
      if (reply.ok === true && reply.id === id && reply.kind === kind) {
        await store.markUploaded(id, kind);
        lastProblem = '';
        continue;
      }
      lastProblem = reply.error || 'unknown';
      if (lastProblem === 'wrong_passcode') {
        const now = settings.load(); // the host may have typed a new one meanwhile
        if (now.passcode === cfg.passcode && now.url === cfg.url) settings.save({ paused: true });
        return;
      }
      if (lastProblem === 'locked') { waitUntil = Date.now() + Math.min(Number(reply.retryAfter) || 300, 3600) * 1000; return; }
      if (lastProblem === 'too_large' || lastProblem === 'not_jpeg') { await store.noteError(id, lastProblem); break; }
      return; // offline, busy or a script problem: the next try comes within 30 seconds
    }
    const rec = await store.get(id);
    if (rec?.uploaded.finished && rec.uploaded.original) {
      await store.remove(id);
      emit({ type: 'uploaded', id });
    }
  }
}

export function run() {
  if (running) { again = true; return running; }
  const work = async () => {
    do { again = false; try { await pass(); } catch (e) { lastProblem = 'storage'; console.warn('upload pass failed', e); } } while (again);
  };
  // One tab at a time, where the browser supports it. The script also ignores repeats.
  running = (navigator.locks ? navigator.locks.request('nye-upload', work) : work())
    .finally(() => { running = null; emit({ type: 'idle' }); });
  return running;
}
export function retryNow() { waitUntil = 0; settings.save({ paused: false }); return run(); }

export function begin() {
  run();
  addEventListener('online', run);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
  setInterval(run, 30000);
}
