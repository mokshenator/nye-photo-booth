// Made by tools/make_sw.py. Do not edit by hand.
// Stores the whole booth on the phone, so it keeps working without internet.
const CACHE = 'nye-booth-440acc2df3d4';
const FILES = [
 "./",
 "css/app.css",
 "icons/icon-180.png",
 "icons/icon-192.png",
 "icons/icon-512.png",
 "index.html",
 "js/backgrounds.js",
 "js/camera.js",
 "js/engine.js",
 "js/gif.js",
 "js/host.js",
 "js/library.js",
 "js/main.js",
 "js/media.js",
 "js/no-metrics.js",
 "js/render.js",
 "js/segment-worker.js",
 "js/segment.js",
 "js/settings.js",
 "js/sound.js",
 "js/store.js",
 "js/upload.js",
 "js/zip.js",
 "manifest.webmanifest",
 "models/selfie_multiclass_256x256.tflite",
 "vendor/mediapipe-tasks-vision-1.5.0/vision_bundle.mjs",
 "vendor/mediapipe-tasks-vision-1.5.0/wasm/vision_wasm_internal.js",
 "vendor/mediapipe-tasks-vision-1.5.0/wasm/vision_wasm_internal.wasm",
 "vendor/qrcode-generator-2.0.4/qrcode.mjs"
];
self.addEventListener('install', (e) => e.waitUntil((async () => {
  const c = await caches.open(CACHE);
  await c.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })));
  await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('nye-booth-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // uploads go straight to the network
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true })).then((hit) => hit || fetch(e.request)));
});
