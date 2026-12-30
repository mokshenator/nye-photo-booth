import './no-metrics.js';
import { Camera } from './camera.js';
import * as sound from './sound.js';
import * as store from './store.js';
import * as uploads from './upload.js';
import * as settings from './settings.js';
import { BACKGROUNDS } from './backgrounds.js';
import { compose, mover, moves, toJpeg, free } from './render.js';
import { openMedia } from './media.js';
import * as library from './library.js';
import { cutOut, warmUp } from './segment.js';
import { setupHost } from './host.js';

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const painted = () => new Promise((ok) => { const t = setTimeout(ok, 120); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); ok(); })); });
const IDLE = 60_000, LOCAL = 'Saved on this phone, will upload', DRIVE = 'Saved to Drive';

let screen = 'start', shot = null, countdownRun = 0, lastTouch = Date.now(), pickingFile = false;
const show = (name) => { screen = document.body.dataset.screen = name; };

// ---------- camera ----------
const camera = new Camera($('video'));
const PROBLEMS = {
  blocked: ['The camera is blocked', 'Tap the page menu in Safari’s address bar, open Website Settings and set Camera to Allow. Then tap Restart camera.'],
  missing: ['No camera found', 'This phone did not offer a camera. Close other apps that use it, then tap Restart camera.'],
  busy: ['The camera is busy', 'Another app may be using it. Close that app, then tap Restart camera.'],
  unsupported: ['The camera can’t open here', 'Open this page in Safari, using its https link, then tap Restart camera.'],
  stopped: ['The camera stopped', 'Tap Restart camera to carry on. Saved photos are safe.'],
};
camera.onproblem = (kind) => {
  if (screen === 'count') { countdownRun++; show('start'); }
  [$('problemTitle').textContent, $('problemText').textContent] = PROBLEMS[kind];
  $('problem').hidden = !(screen === 'start');
  camera.problem = kind;
};
camera.onready = () => {
  camera.problem = null; $('problem').hidden = true;
  $('switch').textContent = camera.facing === 'user' ? 'Use back camera' : 'Use front camera';
};
$('restart').onclick = async () => { $('restart').disabled = true; await camera.start(); $('restart').disabled = false; };
$('switch').onclick = () => camera.start(camera.facing === 'user' ? 'environment' : 'user');

// ---------- keep the screen on ----------
let lock = null;
async function stayAwake() {
  if (document.hidden || !navigator.wakeLock || (lock && !lock.released)) return;
  try { lock = await navigator.wakeLock.request('screen'); } catch { lock = null; }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { stayAwake(); if (screen !== 'saved') camera.resume(); } });
document.addEventListener('pointerdown', stayAwake);

// ---------- start and countdown ----------
function goToStart() {
  dropShot(); show('start');
  if (camera.problem) camera.onproblem(camera.problem);
  else if (!camera.stream) camera.start();
}
// Which edge of the screen the front camera is on. iPhones report 90 when turned so that the top of the phone is on the left.
function aim() {
  const turn = window.orientation ?? 0;
  document.body.dataset.lens = camera.facing !== 'user' ? 'none' : turn === 90 ? 'left' : turn === -90 || turn === 270 ? 'right' : turn === 180 ? 'none' : 'top';
}
addEventListener('orientationchange', aim); addEventListener('resize', aim);
async function countdown() {
  sound.unlock(); stayAwake();
  if (!camera.live) { if (!(await camera.start())) return; await wait(300); }
  const run = ++countdownRun;
  aim(); show('count');
  const t0 = performance.now();
  for (let n = 5; n >= 1; n--) {
    $('number').replaceChildren(Object.assign(document.createElement('b'), { textContent: n }));
    sound.beep(n);
    await wait(Math.max(0, t0 + (6 - n) * 1000 - performance.now()));
    if (run !== countdownRun) return;
  }
  if (!camera.live) return camera.onproblem('stopped');
  $('flash').classList.remove('on'); void $('flash').offsetWidth; $('flash').classList.add('on');
  sound.shutter();
  beginEdit(camera.grab());
}
$('startBtn').onclick = countdown;

// ---------- edit ----------
const touched = () => { lastTouch = Date.now(); $('note').dataset.idle && setNote(''); };
['pointerdown', 'pointermove', 'touchmove', 'keydown', 'wheel'].forEach((e) => addEventListener(e, touched, { passive: true, capture: true }));
function setNote(text, idle = false) { $('note').textContent = text; if (idle) $('note').dataset.idle = 1; else delete $('note').dataset.idle; }

function dropShot() {
  if (!shot) return;
  shot.gone = true; stopMotion(); free(shot.photo); if (shot.alpha) free(shot.alpha); shot.look.source?.close();
  shot = null; $('preview').width = 0;
}
function beginEdit(photo) {
  const s = shot = { id: store.newId(), photo, alpha: null, gone: false, saving: false, look: { background: 'none', source: null, time: 3, filter: 'none', frame: false } };
  lastTouch = Date.now(); setNote(''); marks(); $('save').disabled = $('retake').disabled = false; $('save').textContent = 'Save'; $('busy').hidden = true;
  $('backgrounds').scrollLeft = $('filters').scrollLeft = 0;
  show('edit'); draw();
  // Keep a safety copy straight away, so closing the page cannot lose the photo.
  s.original = toJpeg(photo).then(async (bytes) => { try { if (!s.gone) await store.putDraft(s.id, bytes); } catch (e) { console.warn('draft not stored', e); } return bytes; });
  s.original.catch(() => {});
  s.cut = (async () => {
    await s.original.catch(() => {}); await painted();
    if (s.gone) return;
    const r = await cutOut(photo);
    if (s.gone) return;
    s.alpha = r.alpha; s.found = r.found;
  })().catch((e) => { console.warn('background removal failed', e); s.cutFailed = true; });
}
function draw() {
  stopMotion();
  const s = shot, c = compose(s.photo, s.alpha, s.look, 1280), p = $('preview');
  p.width = c.width; p.height = c.height; p.getContext('2d').drawImage(c, 0, 0); free(c);
  if (s.alpha && moves(s.look) && !matchMedia('(prefers-reduced-motion: reduce)').matches) startMotion(s);
}
// Moving backgrounds play while guests choose. Saving keeps the moment that is on the screen.
let motion = null;
function stopMotion() { if (motion) { clearTimeout(motion.timer); motion.m.close(); motion = null; } }
function startMotion(s) {
  const me = motion = { m: mover(s.photo, s.alpha, s.look, 900), timer: 0 }, from = performance.now() - s.look.time * 1000;
  const tick = () => {
    const t = performance.now();
    if (!document.hidden) { s.look.time = (t - from) / 1000; s.look.source?.step(t); me.m.paint($('preview')); }
    const cost = performance.now() - t; me.timer = setTimeout(tick, Math.max(12, 60 - cost, cost * 0.6)); // always leaves time for touches
  };
  me.timer = setTimeout(tick, 60);
}
let drawing = 0;
async function update() {
  const s = shot, turn = ++drawing;
  marks(); setNote('');
  if (s.look.background !== 'none') {
    if (s.found === undefined && !s.cutFailed) { $('busy').textContent = 'Cutting everyone out…'; $('busy').hidden = false; await s.cut; }
    if (s.gone || turn !== drawing) return;
    $('busy').hidden = true;
    if (s.cutFailed) { s.look.background = 'none'; marks(); setNote('Backgrounds aren’t working right now. Filters and Save still are.'); }
    else if (!s.found) { s.look.background = 'none'; marks(); setNote('Nobody was found in this photo, so the background stays.'); }
  } else $('busy').hidden = true;
  await painted();
  if (!s.gone && turn === drawing && !s.saving) draw();
}
function marks() {
  const l = shot.look;
  document.querySelectorAll('[data-bg]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.bg === l.background));
  document.querySelectorAll('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.filter === l.filter));
  $('frameBtn').setAttribute('aria-pressed', l.frame);
}
// The host's own backgrounds come first, then the moving ones, then the still ones.
let tileUrls = [];
async function buildBackgrounds() {
  let mine = []; try { mine = await library.list(); } catch (e) { console.info('added backgrounds not available', e); }
  $('backgrounds').replaceChildren(); tileUrls.forEach((u) => URL.revokeObjectURL(u)); tileUrls = [];
  const add = (label, id, pic, moving) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.bg = id; if (moving) { b.className = 'moving'; b.setAttribute('aria-label', `${label}, moving`); } b.append(pic, label); $('backgrounds').append(b); return b; };
  const icon = (t) => Object.assign(document.createElement('i'), { textContent: t, ariaHidden: 'true' });
  const pick = (id) => { if (shot && !shot.saving) { picking++; shot.look.background = id; update(); } };
  add('None', 'none', icon('○')).onclick = () => pick('none');
  $('backgrounds').lastChild.setAttribute('aria-label', 'No background');
  add('Add my own', 'own', icon('+')).onclick = () => { if (shot && !shot.saving) { pickingFile = true; $('ownFile').value = ''; $('ownFile').click(); } };
  mine.forEach((m, i) => {
    const img = new Image(), u = URL.createObjectURL(new Blob([m.thumb], { type: 'image/jpeg' })); tileUrls.push(u); img.src = u; img.alt = '';
    add(`Party ${i + 1}`, m.id, img, m.moving).onclick = () => { if (shot && !shot.saving) useMedia(m.id, () => library.load(m.id)); };
  });
  for (const b of BACKGROUNDS) { const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 256; c.height = 172; b.draw(g, 256, 172); b.over?.(g, 256, 172, 3); add(b.name, b.id, c, !!b.over).onclick = () => pick(b.id); }
  if (shot) marks();
}
let picking = 0;
async function useMedia(id, opening) {
  const s = shot, turn = ++picking;
  try {
    const m = await opening();
    if (s.gone || s.saving || turn !== picking) return m.close();
    stopMotion(); s.look.source?.close(); s.look.source = m; s.look.background = id; update();
  } catch (e) { console.info('background not opened', e); if (!s.gone && turn === picking) setNote('That picture couldn’t be opened. Try another one.'); }
}
function buildFilters() {
  for (const [id, name] of [['none', 'No filter'], ['warm', 'Warm'], ['mono', 'Black & white'], ['glam', 'Glam']]) {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: name }); b.dataset.filter = id;
    b.onclick = () => { if (shot && !shot.saving) { shot.look.filter = id; update(); } }; $('filters').append(b);
  }
  const f = Object.assign(document.createElement('button'), { type: 'button', id: 'frameBtn', textContent: '2027 frame' });
  f.onclick = () => { if (shot && !shot.saving) { shot.look.frame = !shot.look.frame; update(); } }; $('filters').append(f);
}
$('ownFile').addEventListener('cancel', () => { pickingFile = false; touched(); });
$('ownFile').onchange = async () => {
  pickingFile = false; touched();
  const file = $('ownFile').files[0], s = shot; if (!file || !s || s.saving) return;
  useMedia('own', async () => openMedia(await file.arrayBuffer()));
};

$('retake').onclick = async () => {
  if (!shot || shot.saving) return;
  const { id, original } = shot; dropShot();
  original.catch(() => {}).then(() => store.remove(id)).catch(() => {});
  countdown();
};
$('save').onclick = () => save();

setInterval(() => { // 60 seconds without a touch
  if (screen !== 'edit' || !shot || shot.saving) return;
  const left = IDLE + (pickingFile ? 120_000 : 0) - (Date.now() - lastTouch);
  if (left <= 0) { pickingFile = false; save(); } else if (left <= 10_000) setNote(`Saving in ${Math.ceil(left / 1000)}. Touch the screen to keep editing.`, true);
}, 500);

// ---------- save ----------
async function save() {
  const s = shot; if (!s || s.saving) return;
  s.saving = true; stopMotion(); $('save').disabled = $('retake').disabled = true; $('save').textContent = 'Saving…'; setNote('');
  try {
    await painted();
    if (s.look.background !== 'none' && s.found === undefined && !s.cutFailed) await Promise.race([s.cut, wait(40_000)]);
    if (s.look.background !== 'none' && (!s.alpha || !s.found)) s.look.background = 'none';
    const done = compose(s.photo, s.alpha, s.look), finished = await toJpeg(done);
    await store.finish(s.id, await s.original, finished); // on the phone first, upload after
    const c = $('savedPhoto'), k = Math.min(1, 1000 / Math.max(done.width, done.height));
    c.width = done.width * k; c.height = done.height * k; c.getContext('2d').drawImage(done, 0, 0, c.width, c.height); free(done);
  } catch (e) {
    console.warn('save failed', e);
    s.saving = false; lastTouch = Date.now(); $('save').disabled = $('retake').disabled = false; $('save').textContent = 'Try again';
    setNote(e?.name === 'QuotaExceededError' ? 'This phone is out of space. Please tell the host.' : 'That didn’t save. Tap Try again, or tell the host.');
    if (s.alpha && moves(s.look)) draw();
    return;
  }
  lastSaved = s.id; saidState(LOCAL); show('saved'); dropShot();
  uploads.run();
  const mine = ++savedRun; await wait(5000); if (mine === savedRun && screen === 'saved') goToStart();
}
let lastSaved = null, savedRun = 0;
function saidState(text) { $('saveState').textContent = text; $('lastSave').textContent = `Last photo: ${text}`; $('lastSave').hidden = false; }
uploads.onChange((e) => { if (e.type === 'uploaded' && e.id === lastSaved) saidState(DRIVE); });
$('next').onclick = () => { savedRun++; goToStart(); };

// ---------- begin ----------
$('ticks').innerHTML = Array.from({ length: 12 }, (_, i) => `<line x1="100" y1="10" x2="100" y2="${i ? 19 : 26}" class="${i ? '' : 'twelve'}" transform="rotate(${i * 30} 100 100)"/>`).join('');
buildFilters(); buildBackgrounds();
document.addEventListener('contextmenu', (e) => { if (!e.target.closest('#host')) e.preventDefault(); });
setupHost({ camera, badge: $('badge'), onBackgrounds: buildBackgrounds, onOpen: () => { countdownRun++; show('start'); }, onClose: () => { if (!settings.configured()) hint(); goToStart(); } });
function hint() { if (!lastSaved) { $('lastSave').textContent = 'Host: hold the 2027 badge to set up Drive'; $('lastSave').hidden = settings.configured(); } }
hint(); stayAwake();
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((e) => console.info('offline mode unavailable', e));
store.recoverDrafts().catch(() => {}).finally(() => uploads.begin());
camera.start().then(() => wait(800)).then(async () => { while (screen !== 'start') await wait(1000); return warmUp(); }).catch((e) => console.info('backgrounds will load later', e));
