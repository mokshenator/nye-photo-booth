// Stands in for the phone camera. Left third is red, right third is blue, so a
// mirrored photo is easy to spot. Set window.__camera.photo to an image URL to use a photo.
(() => {
  const cam = window.__camera = { mode: 'ok', opened: 0, wants: null, beeps: 0, locks: 0, track: null };
  const W = window.__camW || 1280, H = window.__camH || 720;
  const fail = (name) => Promise.reject(new DOMException('mock', name));
  const getUserMedia = async (want) => {
    cam.wants = want; cam.opened++;
    if (cam.mode === 'blocked') return fail('NotAllowedError');
    if (cam.mode === 'missing') return fail('NotFoundError');
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    let img = null; if (cam.photo) { img = new Image(); img.src = cam.photo; await img.decode(); }
    let n = 0; const paint = () => {
      if (img) g.drawImage(img, 0, 0, W, H);
      else { g.fillStyle = '#808080'; g.fillRect(0, 0, W, H); g.fillStyle = '#e00000'; g.fillRect(0, 0, W / 3, H); g.fillStyle = '#0000e0'; g.fillRect(W * 2 / 3, 0, W / 3 + 1, H); }
      g.fillStyle = n++ % 2 ? '#777' : '#787878'; g.fillRect(W / 2, 0, 4, 4);
    };
    paint(); setInterval(paint, 66);
    const s = c.captureStream(15); cam.track = s.getVideoTracks()[0]; return s;
  };
  // Patch the prototype: WebKit may throw away and rebuild the navigator.mediaDevices object.
  const devices = { getUserMedia };
  Object.defineProperty(Navigator.prototype, 'mediaDevices', { configurable: true, get: () => devices });
  Object.defineProperty(Navigator.prototype, 'wakeLock', { configurable: true, value: { request: async () => { cam.locks++; const l = new EventTarget(); l.released = false; cam.lock = l; return l; } } });
  const start = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (...a) { cam.beeps++; return start.apply(this, a); };
})();
