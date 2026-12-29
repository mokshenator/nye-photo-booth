// Host screen: press and hold the 2027 badge, then type the passcode.
import * as settings from './settings.js';
import * as store from './store.js';
import * as uploads from './upload.js';
import { zip } from './zip.js';
import * as segment from './segment.js';
import * as library from './library.js';
import qrcode from '../vendor/qrcode-generator-2.0.4/qrcode.mjs';

const $ = (id) => document.getElementById(id);
let folder = '', wrong = 0, blockedUntil = 0, exportUrls = [];

async function testPhoto() {
  const c = document.createElement('canvas'); c.width = 320; c.height = 200; const g = c.getContext('2d');
  g.fillStyle = '#11122b'; g.fillRect(0, 0, 320, 200); g.fillStyle = '#f5d58f'; g.font = '700 26px sans-serif'; g.fillText('Photo booth test', 50, 108);
  return c.toDataURL('image/jpeg', 0.8).split(',')[1];
}

export function setupHost({ camera, badge, onOpen, onClose, onBackgrounds }) {
  let timer = 0;
  const release = () => { clearTimeout(timer); badge.classList.remove('held'); };
  badge.addEventListener('pointerdown', () => { badge.classList.add('held'); timer = setTimeout(() => { release(); open(); }, 1600); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((e) => badge.addEventListener(e, release));

  function open() {
    onOpen(); $('host').hidden = false; $('host').scrollTop = 0; $('gateNote').textContent = ''; $('gatePass').value = '';
    const first = !settings.load().passcode; // nothing to protect until a passcode is set
    $('gate').hidden = first; $('panel').hidden = !first;
    if (first) { fill(); $('configNote').textContent = 'Paste your script URL and passcode, then tap Save settings.'; } else $('gatePass').focus();
  }
  function close() {
    $('host').hidden = true; $('panel').hidden = true; $('gatePass').value = $('pass').value = $('url').value = '';
    folder = ''; $('qr').replaceChildren(); $('qrBox').hidden = true; $('folderNote').textContent = ''; clearExport(); onClose();
  }
  document.querySelectorAll('[data-close]').forEach((b) => { b.onclick = close; });

  $('gate').onsubmit = (e) => {
    e.preventDefault();
    const left = Math.ceil((blockedUntil - Date.now()) / 1000);
    if (left > 0) { $('gateNote').textContent = `Too many tries. Wait ${left} seconds.`; return; }
    if ($('gatePass').value !== settings.load().passcode) {
      $('gatePass').value = ''; if (++wrong >= 5) { blockedUntil = Date.now() + 60_000; wrong = 0; $('gateNote').textContent = 'Too many tries. Wait 60 seconds.'; } else $('gateNote').textContent = 'Wrong passcode';
      return;
    }
    wrong = 0; $('gatePass').value = ''; $('gatePass').blur(); $('gate').hidden = true; $('panel').hidden = false; fill();
    if (settings.configured()) getFolder(true);
  };

  async function fill() {
    const s = settings.load(); $('url').value = s.url || ''; $('pass').value = s.passcode || ''; $('configNote').textContent = '';
    refresh(); showBackgrounds();
  }
  async function refresh() {
    try { $('pending').textContent = (await store.pendingIds()).length; } catch { $('pending').textContent = 'Unknown'; }
    const v = camera.video; $('camInfo').textContent = camera.live ? `${v.videoWidth} × ${v.videoHeight}` : 'Off'; $('engine').textContent = segment.status;
    try { const reg = await navigator.serviceWorker?.getRegistration(); $('offline').textContent = reg?.active ? 'Ready' : reg ? 'Still downloading' : 'Not available'; } catch { $('offline').textContent = 'Not available'; }
    try { const e = await navigator.storage.estimate(); $('space').textContent = `${((e.quota - e.usage) / 1e9).toFixed(1)} GB`; } catch { /* leave as unknown */ }
    $('hostNote').textContent = uploads.lastProblem && $('pending').textContent !== '0' ? uploads.problemText(uploads.lastProblem) : '';
  }
  uploads.onChange(() => { if (!$('panel').hidden) refresh(); });
  setInterval(() => { if (!$('host').hidden && !$('panel').hidden) refresh(); }, 3000);

  function saveConfig() {
    const url = $('url').value.trim(), passcode = $('pass').value;
    if (!settings.validUrl(url)) { $('configNote').textContent = 'That is not a script URL. It starts with https://script.google.com/macros/ and ends in /exec.'; return false; }
    if (passcode.length < 8) { $('configNote').textContent = 'Use a passcode of at least 8 characters, the same one as in Script Properties.'; return false; }
    settings.save({ url, passcode, paused: false }); folder = ''; return true;
  }
  $('config').onsubmit = (e) => { e.preventDefault(); if (saveConfig()) { $('configNote').textContent = 'Settings saved on this phone.'; uploads.retryNow(); getFolder(true); } };
  $('test').onclick = async () => {
    if (!saveConfig()) return;
    $('test').disabled = true; $('configNote').textContent = 'Testing…';
    const r = await uploads.call({ action: 'test', data: await testPhoto() });
    $('configNote').textContent = r.ok ? 'Test upload worked. The test picture was saved to your folder and moved to the trash.' : uploads.problemText(r.error);
    $('test').disabled = false; if (r.ok) uploads.retryNow();
  };
  $('retry').onclick = async () => {
    $('retry').disabled = true; $('hostNote').textContent = 'Uploading…'; await uploads.retryNow(); await refresh(); $('retry').disabled = false;
    if ($('pending').textContent === '0') $('hostNote').textContent = 'Everything is saved to Drive.';
  };

  // ---------- folder ----------
  async function getFolder(quiet) {
    if (folder) return folder;
    if (!quiet) $('folderNote').textContent = 'Asking the script…';
    const r = await uploads.call({ action: 'folder' }, undefined, 30000);
    if (r.ok && /^https:\/\/drive\.google\.com\//.test(r.url)) { folder = r.url; $('folderNote').textContent = ''; return folder; }
    if (!quiet) $('folderNote').textContent = uploads.problemText(r.error);
    return '';
  }
  $('openFolder').onclick = async () => {
    const ready = folder; const u = ready || await getFolder(false);
    if (u && !window.open(u, '_blank', 'noopener') && !ready) $('folderNote').textContent = 'The folder is ready. Tap Open folder again.';
  };
  $('showQr').onclick = async () => {
    const u = await getFolder(false); if (!u) return;
    const q = qrcode(0, 'M'); q.addData(u); q.make();
    const n = q.getModuleCount(); let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
    $('qr').innerHTML = `<svg viewBox="0 0 ${n + 8} ${n + 8}" role="img" aria-label="QR code for the photo folder" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 8}v${n + 8}H0z"/><path d="${d}"/></svg>`;
    $('qrBox').hidden = false; $('folderNote').textContent = 'Guests can open it only if you have shared the folder in Drive.';
  };
  $('print').onclick = () => window.print();

  // ---------- backgrounds ----------
  let urls = [];
  async function showBackgrounds() {
    let mine = []; try { mine = await library.list(); } catch { $('bgNote').textContent = 'Added backgrounds can’t be read right now.'; }
    urls.forEach((u) => URL.revokeObjectURL(u)); urls = [];
    $('bgList').replaceChildren(...mine.map((m, i) => {
      const d = document.createElement('div'), img = new Image(), b = Object.assign(document.createElement('button'), { type: 'button', className: 'quiet', textContent: 'Remove' });
      const u = URL.createObjectURL(new Blob([m.thumb], { type: 'image/jpeg' })); urls.push(u); img.src = u; img.alt = `Party ${i + 1}${m.moving ? ', moving' : ''}`; if (m.moving) d.className = 'moving';
      b.setAttribute('aria-label', `Remove Party ${i + 1}`); b.onclick = async () => { b.disabled = true; try { await library.remove(m.id); $('bgNote').textContent = ''; } catch { $('bgNote').textContent = 'That one could not be removed. Try again.'; } await showBackgrounds(); onBackgrounds(); };
      d.append(img, b); return d;
    }));
  }
  $('bgAdd').onclick = () => { $('bgFiles').value = ''; $('bgFiles').click(); };
  $('bgFiles').onchange = async () => {
    const files = [...$('bgFiles').files]; if (!files.length) return;
    $('bgAdd').disabled = true; let added = 0, moving = 0, bad = 0, stop = '';
    for (const f of files) {
      $('bgNote').textContent = `Adding ${added + bad + 1} of ${files.length}…`;
      try { const r = await library.add(f); added++; if (r.moving) moving++; }
      catch (e) { if (e.full) { stop = ` You can keep up to ${library.LIMIT}. Remove some to add more.`; break; } if (e?.name === 'QuotaExceededError') { stop = ' This phone is out of space.'; break; } bad++; }
    }
    $('bgNote').textContent = `Added ${added}${moving ? `, ${moving} moving` : ''}.${bad ? ` ${bad} couldn’t be opened.` : ''}${stop}`;
    $('bgAdd').disabled = false; await showBackgrounds(); onBackgrounds();
  };

  // ---------- export ----------
  function clearExport() { exportUrls.forEach((u) => URL.revokeObjectURL(u)); exportUrls = []; $('exportBox').replaceChildren(); $('exportBox').hidden = true; }
  $('export').onclick = async () => {
    clearExport(); const ids = await store.pendingIds(), box = $('exportBox'), size = 8; box.hidden = false;
    const say = (t) => box.append(Object.assign(document.createElement('p'), { textContent: t }));
    if (!ids.length) return say('No photos are waiting on this phone. The rest are in Drive.');
    say('Small groups keep the phone from running out of memory. Exporting does not remove anything.');
    for (let i = 0; i < ids.length; i += size) {
      const group = ids.slice(i, i + size), b = Object.assign(document.createElement('button'), { type: 'button', className: 'quiet', textContent: `Prepare photos ${i + 1} to ${i + group.length} of ${ids.length}` });
      b.onclick = async () => {
        b.disabled = true; b.textContent = 'Preparing…'; const files = [];
        for (const id of group) { const r = await store.get(id); if (r) for (const kind of ['finished', 'original']) files.push(new File([r[kind]], `${id}-${kind}.jpg`, { type: 'image/jpeg' })); }
        b.disabled = false;
        if (!files.length) { b.textContent = 'Already in Drive'; b.disabled = true; return; }
        if (navigator.canShare?.({ files })) {
          b.textContent = `Share ${files.length} pictures`; b.className = 'go';
          b.onclick = () => navigator.share({ files }).then(() => { b.textContent = 'Shared. Tap to share again'; }).catch(() => {});
        } else {
          const list = []; for (const f of files) list.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
          const u = URL.createObjectURL(zip(list)); exportUrls.push(u);
          b.textContent = `Download ${files.length} pictures (ZIP)`; b.className = 'go';
          b.onclick = () => { const a = document.createElement('a'); a.href = u; a.download = `photo-booth-${i / size + 1}.zip`; a.click(); };
        }
      };
      box.append(b);
    }
  };
}
