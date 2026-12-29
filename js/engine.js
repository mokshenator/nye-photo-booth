// The people finder. Runs inside the background worker (normal) or on the page (old Safari).
import './no-metrics.js';

const LIB = new URL('../vendor/mediapipe-tasks-vision-1.5.0/', import.meta.url).href;
const MODEL = new URL('../models/selfie_multiclass_256x256.tflite', import.meta.url).href;
const NOBODY = 0.01;

export async function loadEngine(kind, canvas) {
  const { FilesetResolver, ImageSegmenter } = await import(LIB + 'vision_bundle.mjs');
  const files = await FilesetResolver.forVisionTasks(LIB + 'wasm');
  // The library prints its progress notes as errors. Keep real errors, relabel "INFO" lines.
  const realError = console.error;
  console.error = (...a) => (/^(INFO:|[IW]\d{4} )/.test(String(a[0])) ? console.info(...a) : realError.apply(console, a));
  let seg;
  try {
    seg = await ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetPath: MODEL, delegate: kind }, canvas,
      runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false,
    });
  } finally { console.error = realError; }
  return { kind, close: () => seg.close(), run: (px) => cut(seg, px) };
}

// px is ImageData. Returns { alpha: RGBA bytes, width, height, found }.
function cut(seg, px) {
  const m = people(seg, px), found = m.cover >= NOBODY;
  return { alpha: found ? toAlpha(closerLook(seg, px, m), px) : null, width: px.width, height: px.height, found };
}

// Confidence that each pixel is NOT background: every person, their hair, clothes and props.
function people(seg, px) {
  const result = seg.segment(px);
  try {
    const m = result.confidenceMasks[0], bg = m.getAsFloat32Array(), p = new Float32Array(bg.length);
    let sum = 0;
    for (let i = 0; i < bg.length; i++) { const v = 1 - bg[i]; if (!(v >= -0.01 && v <= 1.01)) throw new Error('bad mask'); p[i] = v; sum += v; }
    return { data: p, w: m.width, h: m.height, cover: sum / bg.length };
  } finally { result.close?.(); }
}

// The model sees only 256 x 256 pixels. In a group photo, raised arms and people at the
// edges get tiny, so look again at three closer squares and keep the surer answer.
function closerLook(seg, px, mask) {
  const { width: w, height: h } = px, side = Math.min(w, h), long = Math.max(w, h);
  if (long / side < 1.15) return mask;
  const out = resize(mask.data, mask.w, mask.h, w, h).slice(), fade = side * 0.12, part = new ImageData(side, side);
  for (const at of [0, 0.5, 1]) {
    const x0 = w > h ? Math.round((w - side) * at) : 0, y0 = w > h ? 0 : Math.round((h - side) * at);
    for (let y = 0; y < side; y++) { const from = ((y + y0) * w + x0) * 4; part.data.set(px.data.subarray(from, from + side * 4), y * side * 4); }
    const m = people(seg, part), d = resize(m.data, m.w, m.h, side, side);
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      const X = x + x0, Y = y + y0, near = Math.min(x0 > 0 ? x : 1e9, y0 > 0 ? y : 1e9, x0 + side < w ? side - 1 - x : 1e9, y0 + side < h ? side - 1 - y : 1e9);
      const v = d[y * side + x] * Math.min(1, near / fade), i = Y * w + X; // fade out where the square cuts through the photo
      if (v > out[i]) out[i] = v;
    }
  }
  return { data: out, w, h, cover: mask.cover };
}

function resize(src, sw, sh, w, h) {
  if (sw === w && sh === h) return src;
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.max(0, Math.min(sh - 1, (y + 0.5) * sh / h - 0.5)), y0 = fy | 0, y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.max(0, Math.min(sw - 1, (x + 0.5) * sw / w - 0.5)), x0 = fx | 0, x1 = Math.min(sw - 1, x0 + 1), tx = fx - x0;
      out[y * w + x] = (src[y0 * sw + x0] * (1 - tx) + src[y0 * sw + x1] * tx) * (1 - ty) + (src[y1 * sw + x0] * (1 - tx) + src[y1 * sw + x1] * tx) * ty;
    }
  }
  return out;
}

function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let s = 0, n = 0; const o = y * w;
    for (let x = 0; x <= r && x < w; x++) { s += src[o + x]; n++; }
    for (let x = 0; x < w; x++) {
      tmp[o + x] = s / n;
      if (x + r + 1 < w) { s += src[o + x + r + 1]; n++; }
      if (x - r >= 0) { s -= src[o + x - r]; n--; }
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0, n = 0;
    for (let y = 0; y <= r && y < h; y++) { s += tmp[y * w + x]; n++; }
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / n;
      if (y + r + 1 < h) { s += tmp[(y + r + 1) * w + x]; n++; }
      if (y - r >= 0) { s -= tmp[(y - r) * w + x]; n--; }
    }
  }
  return out;
}

// Guided filter: pulls the model's soft, low-resolution edge onto the real edge in the photo.
function snapToEdges(mask, luma, w, h, r, eps) {
  const n = w * h, a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { a[i] = luma[i] * mask[i]; b[i] = luma[i] * luma[i]; }
  const mi = boxBlur(luma, w, h, r), mp = boxBlur(mask, w, h, r), ip = boxBlur(a, w, h, r), ii = boxBlur(b, w, h, r);
  for (let i = 0; i < n; i++) { const k = (ip[i] - mi[i] * mp[i]) / (ii[i] - mi[i] * mi[i] + eps); a[i] = k; b[i] = mp[i] - k * mi[i]; }
  const ma = boxBlur(a, w, h, r), mb = boxBlur(b, w, h, r);
  for (let i = 0; i < n; i++) ma[i] = ma[i] * luma[i] + mb[i];
  return ma;
}
const smooth = (lo, hi, v) => { const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); return t * t * (3 - 2 * t); };

function toAlpha(mask, px) {
  const { width: w, height: h, data: d } = px, out = new Uint8ClampedArray(w * h * 4);
  const step = Math.max(1, Math.round(Math.max(w, h) / 340)); // about one model pixel: hides its stair-steps
  const raw = boxBlur(resize(mask.data, mask.w, mask.h, w, h), w, h, step), luma = new Float32Array(w * h);
  for (let i = 0; i < luma.length; i++) luma[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255;
  const fine = snapToEdges(raw, luma, w, h, Math.max(2, Math.round(Math.max(w, h) / 128)), 4e-4);
  const alpha = new Float32Array(luma.length);
  for (let i = 0; i < luma.length; i++) {
    // Trust the model where it is sure; use the edge-aware version only in the uncertain band.
    const sure = Math.abs(raw[i] - 0.5) * 2, v = fine[i] + (raw[i] - fine[i]) * smooth(0.8, 1, sure);
    alpha[i] = smooth(0.35, 0.85, v);
  }
  const soft = boxBlur(alpha, w, h, 1);
  for (let i = 0; i < soft.length; i++) { out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 255; out[i * 4 + 3] = Math.round(255 * soft[i]); }
  return out;
}
