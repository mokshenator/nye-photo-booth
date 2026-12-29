// Cuts the people out of a photo, on the phone. Work happens in a background worker with
// a time limit. It tries the GPU first, then the CPU. Old Safari versions without graphics
// support in workers do the same work on the page instead.
const SIDE = 1024; // working size of the mask; the photo itself keeps full resolution
const LOAD_LIMIT = () => (navigator.serviceWorker?.controller ? 30_000 : 180_000); // the first visit downloads 30 MB
const RUN_LIMIT = 15_000;

let kind = new URLSearchParams(location.search).get('delegate') === 'cpu' ? 'CPU' : 'GPU';
let worker = null, page = null, useWorker = null, queue = Promise.resolve();
export let status = 'Not loaded yet'; // shown on the host screen

// Sends one message and waits for the answer. Time with the page hidden does not count.
function ask(w, message, limit) {
  return new Promise((ok, no) => {
    let left = limit, last = Date.now();
    const timer = setInterval(() => { const now = Date.now(); if (!document.hidden) left -= Math.min(now - last, 1000); last = now; if (left <= 0) end(no, new Error('took too long')); }, 250);
    const end = (fn, v) => { clearInterval(timer); w.onmessage = w.onerror = null; fn(v); };
    w.onmessage = ({ data }) => (data.type === 'failed' ? end(no, new Error(data.message)) : end(ok, data));
    w.onerror = (e) => { e.preventDefault?.(); end(no, new Error(e.message || 'worker failed')); };
    w.postMessage(message);
  });
}
const newWorker = () => new Worker(new URL('./segment-worker.js', import.meta.url)); // a classic worker, which the library needs

async function workerWorks() {
  if (useWorker !== null) return useWorker;
  let w; try { w = newWorker(); useWorker = (await ask(w, { type: 'check' }, 10_000)).gl === true; } catch { useWorker = false; }
  w?.terminate(); return useWorker;
}
async function runInWorker(px) {
  if (!worker) { const w = newWorker(); worker = w; status = 'Loading'; await ask(w, { type: 'load', kind }, LOAD_LIMIT()); }
  return (await ask(worker, { type: 'run', px }, RUN_LIMIT)).out;
}
async function runOnPage(px) {
  if (!page) { const { loadEngine } = await import('./engine.js'); page = await loadEngine(kind, document.createElement('canvas')); }
  return page.run(px);
}
function reset() { worker?.terminate(); worker = null; try { page?.close(); } catch { /* already gone */ } page = null; }

async function run(px) {
  const inWorker = await workerWorks(), go = () => (inWorker ? runInWorker(px) : runOnPage(px));
  // On the page there is no way to stop a stuck GPU run (seen in tests, about 1 load in 50 with a
  // finger on the screen), so that path always uses the slower, steady CPU.
  if (!inWorker) kind = 'CPU';
  let out;
  try { out = await go(); if (!out.found && kind === 'GPU') throw new Error('GPU found nobody'); }
  catch (e) {
    reset();
    if (kind === 'CPU') { status = `Not working: ${e.message}`; throw e; }
    console.info(`Backgrounds: ${e.message}. Trying the CPU.`);
    kind = 'CPU';
    try { out = await go(); } catch (e2) { reset(); status = `Not working: ${e2.message}`; throw e2; }
    if (!out.found) kind = 'GPU'; // both agree that nobody is there, so the GPU was fine
    if (kind === 'GPU') reset();
  }
  status = `Ready (${kind}${inWorker ? '' : ', on page'})`;
  return out;
}
const enqueue = (px) => (queue = queue.catch(() => {}).then(() => run(px)));

function pixels(photo) {
  const k = Math.min(1, SIDE / Math.max(photo.width, photo.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(photo.width * k)); c.height = Math.max(1, Math.round(photo.height * k));
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(photo, 0, 0, c.width, c.height);
  const px = g.getImageData(0, 0, c.width, c.height); c.width = c.height = 0; return px;
}
// Returns { alpha: canvas or null, found }. Throws only if both GPU and CPU fail.
export async function cutOut(photo) {
  const out = await enqueue(pixels(photo));
  if (!out.found) return { alpha: null, found: false };
  const c = document.createElement('canvas'); c.width = out.width; c.height = out.height;
  c.getContext('2d').putImageData(new ImageData(out.alpha, out.width, out.height), 0, 0);
  return { alpha: c, found: true };
}
// The first use is slow, so do it before a guest is waiting. A plain drawing of a person is enough,
// and a square one needs a single pass.
export async function warmUp() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#cfd8dc'; g.fillRect(0, 0, 256, 256); g.translate(-32, 0); g.fillStyle = '#28436b'; g.beginPath(); g.ellipse(160, 256, 90, 120, 0, 0, 7); g.fill();
  g.fillStyle = '#d9a07a'; g.fillRect(143, 110, 34, 40); g.beginPath(); g.ellipse(160, 85, 34, 44, 0, 0, 7); g.fill(); g.fillStyle = '#3a2418'; g.beginPath(); g.ellipse(160, 56, 38, 26, 0, 0, 7); g.fill();
  await enqueue(c.getContext('2d').getImageData(0, 0, 256, 256));
}
