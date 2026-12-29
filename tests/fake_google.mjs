// Runs the real apps-script/Code.gs against a pretend Drive, behind the same kind of
// 302 redirect that Google uses. The passcode is random for each run.
import http from 'node:http'; import fs from 'node:fs'; import vm from 'node:vm'; import crypto from 'node:crypto';
const PORT = Number(process.argv[2]), PASS = process.env.BOOTH_TEST_PASSCODE;
const FOLDER = 'pretend-folder', OWN = /^(PASSCODE|FOLDER_ID)$/;
const props = new Map(Object.entries({ PASSCODE: PASS, FOLDER_ID: FOLDER }));
const files = []; let mode = 'ok', posts = 0, replies = new Map(), preflights = 0, types = new Set(), forbidden = [];
const signed = (b) => Array.from(b, (v) => (v > 127 ? v - 256 : v));
const no = (n) => () => { forbidden.push(n); throw new Error('forbidden call: ' + n); };
const folder = { getUrl: () => 'https://drive.google.com/pretend-folder', getName: () => 'Pretend', addViewer: no('addViewer'), addEditor: no('addEditor'), setSharing: no('setSharing'), createFolder: no('createFolder'),
  getFilesByName: (n) => ({ hasNext: () => files.some((f) => f.name === n && !f.trashed) }),
  createFile: (blob) => { const f = { ...blob, trashed: false, setTrashed(v) { f.trashed = v; return f; }, setSharing: no('file.setSharing') }; files.push(f); return f; } };
const ctx = vm.createContext({ console, Date, JSON, Math, Number, String,
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, String(v)), deleteProperty: (k) => props.delete(k) }) },
  DriveApp: { getFolderById: (id) => { if (id !== FOLDER) throw new Error('no folder'); return folder; }, createFolder: no('DriveApp.createFolder') },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  Utilities: { DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' }, computeDigest: (a, s) => signed(crypto.createHash(a).update(s, 'utf8').digest()), base64Decode: (s) => signed(Buffer.from(s, 'base64')), newBlob: (bytes, type, name) => ({ bytes, type, name }) },
  ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: (t) => ({ text: t, setMimeType() { return this; } }) } });
vm.runInContext(fs.readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8'), ctx);
http.createServer((q, s) => {
  const u = new URL(q.url, 'http://x'), cors = { 'Access-Control-Allow-Origin': '*' };
  if (u.pathname === '/control') {
    if (u.searchParams.has('mode')) mode = u.searchParams.get('mode');
    if (u.searchParams.has('reset')) { files.length = 0; posts = 0; preflights = 0; types.clear(); mode = 'ok'; for (const k of [...props.keys()]) if (!OWN.test(k)) props.delete(k); }
    s.end(JSON.stringify({ posts, preflights, types: [...types], forbidden, files: files.map((f) => ({ name: f.name, size: f.bytes.length, trashed: f.trashed })) })); return;
  }
  if (u.pathname === '/file') { s.end(Buffer.from(files.find((f) => f.name === u.searchParams.get('name')).bytes.map((v) => v & 255))); return; }
  if (mode === 'offline') { q.socket.destroy(); return; }
  if (q.method === 'OPTIONS') { preflights++; s.writeHead(405).end(); return; } // Apps Script cannot answer a preflight
  if (q.method === 'GET') { s.writeHead(200, { ...cors, 'Content-Type': 'application/json' }).end(replies.get(u.search) || '{}'); return; }
  const parts = []; q.on('data', (d) => parts.push(d)); q.on('end', () => {
    posts++; types.add(q.headers['content-type']);
    const out = ctx.doPost({ postData: { contents: Buffer.concat(parts).toString('utf8') } }).text;
    if (mode === 'lose-reply') { q.socket.destroy(); return; } // saved, but the phone never hears about it
    const k = '?r=' + crypto.randomUUID(); replies.set(k, out);
    s.writeHead(302, { ...cors, Location: `http://localhost:${PORT}/echo${k}` }).end();
  });
}).listen(PORT, () => console.log('ready'));
