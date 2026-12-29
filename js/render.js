// Puts a finished photo together: background, people, filter, frame.
import { BACKGROUNDS } from './backgrounds.js';

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const free = (c) => { c.width = c.height = 0; }; // Safari holds canvas memory until told otherwise

function cover(g, img, w, h) {
  const iw = img.width, ih = img.height, k = Math.max(w / iw, h / ih);
  g.fillStyle = '#11122b'; g.fillRect(0, 0, w, h); // shows through see-through pictures
  g.drawImage(img, (w - iw * k) / 2, (h - ih * k) / 2, iw * k, ih * k);
}
const find = (id) => BACKGROUNDS.find((b) => b.id === id);
const isMedia = (id) => id === 'own' || id.startsWith('lib-'); // a picture or GIF, held in look.source
export const moves = (look) => (isMedia(look.background) ? !!look.source?.moving : !!find(look.background)?.over);

function cut(photo, alpha, w, h) {
  const people = canvas(w, h), p = people.getContext('2d');
  p.imageSmoothingQuality = 'high'; p.drawImage(photo, 0, 0, w, h);
  p.globalCompositeOperation = 'destination-in'; p.drawImage(alpha, 0, 0, w, h);
  return people;
}
// Moving backgrounds are a still base plus an "over" layer that depends only on the time.
function scene(g, w, h, look, base) {
  if (isMedia(look.background)) return cover(g, look.source.image, w, h);
  const b = find(look.background);
  if (base) g.drawImage(base, 0, 0); else b.draw(g, w, h);
  b.over?.(g, w, h, look.time);
}
function filter(g, out, w, h, name) {
  if (name === 'glam') glam(g, out, w, h);
  if (PIXEL[name]) eachPixel(g, w, h, PIXEL[name]);
}

// look = { background: 'none' | id | 'own' | 'lib-…', source: from openMedia, time: seconds, filter, frame }
export function compose(photo, alpha, look, maxSide = Infinity) {
  const k = Math.min(1, maxSide / Math.max(photo.width, photo.height));
  const w = Math.round(photo.width * k), h = Math.round(photo.height * k), out = canvas(w, h), g = out.getContext('2d');
  g.imageSmoothingQuality = 'high';
  if (look.background !== 'none' && alpha) {
    const people = cut(photo, alpha, w, h);
    scene(g, w, h, look); g.drawImage(people, 0, 0); free(people);
  } else g.drawImage(photo, 0, 0, w, h);
  filter(g, out, w, h, look.filter);
  if (look.frame) frame(g, w, h);
  return out;
}

// Repaints a moving background quickly: everything that stays still is prepared once.
export function mover(photo, alpha, look, maxSide) {
  const k = Math.min(1, maxSide / Math.max(photo.width, photo.height)), w = Math.round(photo.width * k), h = Math.round(photo.height * k);
  const out = canvas(w, h), g = out.getContext('2d', { willReadFrequently: !!PIXEL[look.filter] }), people = cut(photo, alpha, w, h), b = find(look.background);
  let base = null, top = null;
  if (b) { base = canvas(w, h); b.draw(base.getContext('2d'), w, h); }
  if (look.frame) { top = canvas(w, h); frame(top.getContext('2d'), w, h); }
  return {
    paint(target) {
      scene(g, w, h, look, base); g.drawImage(people, 0, 0); filter(g, out, w, h, look.filter); if (top) g.drawImage(top, 0, 0);
      const t = target.getContext('2d'); t.imageSmoothingQuality = 'high'; t.drawImage(out, 0, 0, target.width, target.height);
    },
    close() { [out, people, base, top].forEach((c) => c && free(c)); },
  };
}

const curve = (v, c) => { v /= 255; return 255 * (v + c * (v * v * (3 - 2 * v) - v)); }; // gentle contrast
const PIXEL = {
  warm: (d, i) => { const r = d[i], g = d[i + 1], b = d[i + 2]; d[i] = r * 1.09 + 9; d[i + 1] = g * 1.02 + 4; d[i + 2] = b * 0.84; },
  mono: (d, i) => { d[i] = d[i + 1] = d[i + 2] = curve(d[i] * 0.34 + d[i + 1] * 0.55 + d[i + 2] * 0.11, 0.55) * 1.03; },
  glam: (d, i) => { const l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; for (let c = 0; c < 3; c++) d[i + c] = curve(l + (d[i + c] - l) * 1.1, 0.25) * 1.02 + (c ? 1 : 5); },
};
function eachPixel(g, w, h, fn) { // in bands, to keep memory low on big photos
  for (let y = 0; y < h; y += 256) {
    const px = g.getImageData(0, y, w, Math.min(256, h - y)), d = px.data;
    for (let i = 0; i < d.length; i += 4) fn(d, i);
    g.putImageData(px, 0, y);
  }
}
// Soft glow. Shrinking and enlarging gives the blur, because Safari lacks canvas filters.
function glam(g, src, w, h) {
  let a = src, first = true;
  const target = Math.max(24, Math.round(Math.min(w, h) / 40)) / Math.min(w, h);
  const tw = Math.round(w * target), th = Math.round(h * target);
  while (a.width > tw * 2) { const b = canvas(Math.max(tw, a.width >> 1), Math.max(th, a.height >> 1)); b.getContext('2d').drawImage(a, 0, 0, b.width, b.height); if (!first) free(a); a = b; first = false; }
  while (a.width * 2 < w / 2) { const b = canvas(a.width * 2, a.height * 2), c = b.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(a, 0, 0, b.width, b.height); if (!first) free(a); a = b; first = false; }
  g.save(); g.imageSmoothingQuality = 'high';
  g.globalCompositeOperation = 'screen'; g.globalAlpha = 0.3; g.drawImage(a, 0, 0, w, h);
  g.globalCompositeOperation = 'soft-light'; g.globalAlpha = 0.35; g.drawImage(a, 0, 0, w, h);
  g.restore(); if (!first) free(a);
}

export function frame(g, w, h) {
  const s = Math.min(w, h), m = s * 0.028, foot = s * 0.145;
  g.save();
  const shade = g.createLinearGradient(0, h - foot * 1.9, 0, h); shade.addColorStop(0, 'rgba(9,10,34,0)'); shade.addColorStop(0.6, 'rgba(9,10,34,.72)'); shade.addColorStop(1, 'rgba(9,10,34,.9)');
  g.fillStyle = shade; g.fillRect(0, h - foot * 1.9, w, foot * 1.9);
  const gold = g.createLinearGradient(0, 0, w, h); ['#fff0c2', '#d9a441', '#fff3cf', '#c98d2c', '#ffe6a6'].forEach((c, i) => gold.addColorStop(i / 4, c));
  g.strokeStyle = gold; g.fillStyle = gold;
  // double line with stepped corners
  const box = (o, c, lw) => { g.lineWidth = lw; g.beginPath(); const a = o, x = w - o, y = h - o; g.moveTo(a + c, a); g.lineTo(x - c, a); g.lineTo(x - c, a + c); g.lineTo(x, a + c); g.lineTo(x, y - c); g.lineTo(x - c, y - c); g.lineTo(x - c, y); g.lineTo(a + c, y); g.lineTo(a + c, y - c); g.lineTo(a, y - c); g.lineTo(a, a + c); g.lineTo(a + c, a + c); g.closePath(); g.stroke(); };
  box(m, s * 0.045, s * 0.0065); box(m * 1.55, s * 0.045, s * 0.002);
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const text = 'Happy New Year 2027';
  let f = s * 0.08; const font = () => { g.font = `700 ${f}px Didot, "Bodoni 72", Georgia, serif`; };
  font(); const room = w - m * 2 - s * 0.16, wide = g.measureText(text).width; if (wide > room) { f *= room / wide; font(); }
  const y = h - m - s * 0.062, tw = g.measureText(text).width;
  g.fillText(text, w / 2, y);
  g.lineWidth = s * 0.0025; g.beginPath(); g.moveTo(w / 2 - tw / 2, y - f * 1.02); g.lineTo(w / 2 - f * 0.4, y - f * 1.02); g.moveTo(w / 2 + f * 0.4, y - f * 1.02); g.lineTo(w / 2 + tw / 2, y - f * 1.02); g.stroke();
  const st = f * 0.24, sy = y - f * 1.02; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, q = i % 2 ? st * 0.3 : st; g.lineTo(w / 2 + Math.cos(a) * q, sy + Math.sin(a) * q); } g.fill();
  g.restore();
}

const LIMIT = 9.5e6; // the script refuses 10 MB and over
export async function toJpeg(c) {
  let last;
  for (const q of [0.93, 0.86, 0.76, 0.6]) {
    last = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', q));
    if (!last) throw new Error('could not make a JPEG');
    if (last.size < LIMIT) break;
  }
  return last.arrayBuffer();
}
export { canvas, cover, free };
