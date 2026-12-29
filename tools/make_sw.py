"""Writes sw.js with the exact file list and a version that changes when any file does.
Run after every change to the app:  python3 tools/make_sw.py"""
import hashlib, json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
pats = ["index.html", "manifest.webmanifest", "css/*", "js/*", "icons/*", "models/*", "vendor/**/*.mjs", "vendor/**/*.js", "vendor/**/*.wasm"]
files = sorted({p.relative_to(root).as_posix() for g in pats for p in root.glob(g) if p.is_file() and not p.name.startswith(".")})
h = hashlib.sha256()
for f in files: h.update(f.encode()); h.update((root / f).read_bytes())
(root / "sw.js").write_text(f"""// Made by tools/make_sw.py. Do not edit by hand.
// Stores the whole booth on the phone, so it keeps working without internet.
const CACHE = 'nye-booth-{h.hexdigest()[:12]}';
const FILES = {json.dumps(['./'] + files, indent=1)};
self.addEventListener('install', (e) => e.waitUntil((async () => {{
  const c = await caches.open(CACHE);
  await c.addAll(FILES.map((f) => new Request(f, {{ cache: 'no-cache' }})));
  await self.skipWaiting();
}})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {{
  for (const k of await caches.keys()) if (k.startsWith('nye-booth-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
}})()));
self.addEventListener('fetch', (e) => {{
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // uploads go straight to the network
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, {{ ignoreSearch: true }})).then((hit) => hit || fetch(e.request)));
}});
""")
print(len(files), "files,", sum((root / f).stat().st_size for f in files) // 1_000_000, "MB")
