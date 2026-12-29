// A small GIF reader. Safari only draws one frame of a GIF onto a canvas, so moving
// backgrounds need their frames decoded here. Frames are decoded one at a time, as needed.
const MAX_SIDE = 2560;

export const isGif = (b) => b.length > 13 && String.fromCharCode(...b.subarray(0, 6)).match(/^GIF8[79]a$/) !== null;

function parse(b) {
  const u16 = (i) => b[i] | (b[i + 1] << 8), width = u16(6), height = u16(8);
  if (!width || !height || width > MAX_SIDE || height > MAX_SIDE) throw new Error('GIF size not supported');
  const table = (at, flags) => b.subarray(at, at + 3 * (2 << (flags & 7)));
  let p = 13, globalColors = null, delay = 100, dispose = 0, clear = -1;
  if (b[10] & 0x80) { globalColors = table(p, b[10]); p += globalColors.length; }
  const skip = () => { while (p < b.length && b[p]) p += b[p] + 1; p++; };
  const frames = [];
  while (p < b.length) {
    const kind = b[p++];
    if (kind === 0x21) {
      if (b[p++] === 0xf9 && b[p] === 4) { const f = b[p + 1], d = u16(p + 2); dispose = (f >> 2) & 7; delay = d < 2 ? 100 : d * 10; clear = f & 1 ? b[p + 4] : -1; }
      skip();
    } else if (kind === 0x2c) {
      const f = { x: u16(p), y: u16(p + 2), w: u16(p + 4), h: u16(p + 6), delay, dispose, clear }, flags = b[p + 8]; p += 9;
      f.colors = globalColors; f.interlaced = !!(flags & 0x40);
      if (flags & 0x80) { f.colors = table(p, flags); p += f.colors.length; }
      f.bits = b[p++]; f.data = p; skip();
      if (f.w && f.h && f.w <= MAX_SIDE && f.h <= MAX_SIDE && f.colors && f.bits >= 1 && f.bits <= 8) frames.push(f);
      delay = 100; dispose = 0; clear = -1;
    } else break; // 0x3b is the end; anything else is damage, so keep what was read
  }
  if (!frames.length) throw new Error('no frames in GIF');
  return { width, height, frames };
}

function unpack(b, at, bits, n) { // LZW
  const out = new Uint8Array(n), before = new Uint16Array(4096), last = new Uint8Array(4096), stack = new Uint8Array(4097);
  const reset = 1 << bits, end = reset + 1;
  for (let i = 0; i < reset; i++) last[i] = i;
  let size = bits + 1, mask = (1 << size) - 1, next = reset + 2, old = -1, first = 0, have = 0, hold = 0, o = 0, left = 0, p = at;
  while (o < n) {
    while (have < size) {
      if (!left) { left = b[p++]; if (!left) return out; }
      if (p >= b.length) return out;
      hold |= b[p++] << have; have += 8; left--;
    }
    let code = hold & mask; hold >>= size; have -= size;
    if (code === end) break;
    if (code === reset) { size = bits + 1; mask = (1 << size) - 1; next = reset + 2; old = -1; continue; }
    if (old < 0) { if (code >= reset) return out; out[o++] = first = code; old = code; continue; }
    if (code > next) return out;
    const now = code; let top = 0;
    if (code === next) { stack[top++] = first; code = old; }
    while (code >= reset) { stack[top++] = last[code]; code = before[code]; }
    stack[top++] = first = last[code];
    if (next < 4096) { before[next] = old; last[next++] = first; if ((next & mask) === 0 && next < 4096) mask = (1 << ++size) - 1; }
    old = now;
    while (top && o < n) out[o++] = stack[--top];
  }
  return out;
}

// step(ms) moves on by at most one frame, so a slow phone plays slower instead of freezing.
export function openGif(b) {
  const { width, height, frames } = parse(b), image = document.createElement('canvas'), part = document.createElement('canvas');
  image.width = width; image.height = height;
  const g = image.getContext('2d', { willReadFrequently: true });
  let i = -1, due = 0, under = null;
  function show(n) {
    if (n === 0) g.clearRect(0, 0, width, height);
    else {
      const was = frames[i];
      if (was.dispose === 2) g.clearRect(was.x, was.y, was.w, was.h);
      else if (was.dispose === 3 && under) g.putImageData(under, 0, 0);
    }
    const f = frames[i = n], index = unpack(b, f.data, f.bits, f.w * f.h), px = new ImageData(f.w, f.h), d = px.data;
    under = f.dispose === 3 ? g.getImageData(0, 0, width, height) : null;
    const row = (from, y) => { for (let x = 0, k = y * f.w * 4, q = from * f.w; x < f.w; x++, k += 4, q++) { const c = index[q]; if (c === f.clear) continue; const j = c * 3; d[k] = f.colors[j]; d[k + 1] = f.colors[j + 1]; d[k + 2] = f.colors[j + 2]; d[k + 3] = 255; } };
    if (f.interlaced) { let from = 0; for (const [start, by] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let y = start; y < f.h; y += by) row(from++, y); }
    else for (let y = 0; y < f.h; y++) row(y, y);
    part.width = f.w; part.height = f.h; part.getContext('2d').putImageData(px, 0, 0); g.drawImage(part, f.x, f.y); // drawn, so clear dots keep what is under them
  }
  show(0);
  return {
    image, width, height, moving: frames.length > 1, frames: frames.length,
    step(ms) { if (frames.length < 2) return; if (!due) { due = ms + frames[i].delay; return; } if (ms < due) return; show((i + 1) % frames.length); due = Math.max(due + frames[i].delay, ms); },
    close() { image.width = part.width = 0; under = null; },
  };
}
