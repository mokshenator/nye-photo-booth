// Background worker for cutting people out. If the library ever gets stuck, the page
// stops this worker and carries on, so the booth itself cannot freeze.
let engine = null;
self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'check') {
      let gl = false;
      try { gl = !!new OffscreenCanvas(1, 1).getContext('webgl2'); } catch { /* not supported */ }
      return self.postMessage({ type: 'check', gl });
    }
    if (data.type === 'load') {
      const { loadEngine } = await import('./engine.js');
      engine = await loadEngine(data.kind, new OffscreenCanvas(1, 1));
      return self.postMessage({ type: 'done' });
    }
    const out = engine.run(data.px);
    self.postMessage({ type: 'done', out }, out.alpha ? [out.alpha.buffer] : []);
  } catch (e) { self.postMessage({ type: 'failed', message: String(e?.message || e) }); }
};
