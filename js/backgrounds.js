// Eight original party backgrounds. Each is drawn from scratch at any size, and
// the fixed random seed makes the saved photo match the preview exactly.
const TAU = Math.PI * 2;
function rng(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function wash(g, w, h, stops, angle = 90) {
  const a = angle * Math.PI / 180, x = Math.cos(a) * w / 2, y = Math.sin(a) * h / 2;
  const l = g.createLinearGradient(w / 2 - x, h / 2 - y, w / 2 + x, h / 2 + y);
  stops.forEach(([p, c]) => l.addColorStop(p, c)); g.fillStyle = l; g.fillRect(0, 0, w, h);
}
function glow(g, x, y, r, color, mid = 0.4) {
  const c = g.createRadialGradient(x, y, 0, x, y, r);
  c.addColorStop(0, `rgba(${color},1)`); c.addColorStop(mid, `rgba(${color},.35)`); c.addColorStop(1, `rgba(${color},0)`);
  g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
}
const light = (g, fn) => { g.save(); g.globalCompositeOperation = 'lighter'; fn(); g.restore(); };

function fireworks(g, w, h) {
  const r = rng(2027), s = Math.min(w, h);
  wash(g, w, h, [[0, '#060a24'], [0.6, '#1c1f57'], [1, '#6b3a78']]);
  for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(255,255,255,${0.15 + r() * 0.5})`; g.fillRect(r() * w, r() * h * 0.7, s * 0.0025, s * 0.0025); }
  const colors = ['255,196,92', '255,104,120', '120,200,255', '255,236,190', '190,130,255', '130,240,200'];
  light(g, () => {
    [[0.18, 0.2, 0.3], [0.8, 0.16, 0.34], [0.5, 0.1, 0.2], [0.05, 0.5, 0.2], [0.95, 0.47, 0.22], [0.62, 0.34, 0.16], [0.34, 0.42, 0.15]].forEach(([x, y, size], n) => {
      const cx = x * w, cy = y * h, R = size * s, col = colors[n % colors.length];
      glow(g, cx, cy, R * 1.1, col, 0.05);
      const rays = 44;
      for (let i = 0; i < rays; i++) {
        const a = i / rays * TAU + r() * 0.08, L = R * (0.72 + r() * 0.35), drop = R * 0.13;
        const ex = cx + Math.cos(a) * L, ey = cy + Math.sin(a) * L + drop;
        const l = g.createLinearGradient(cx, cy, ex, ey); l.addColorStop(0.15, `rgba(${col},0)`); l.addColorStop(1, `rgba(${col},.95)`);
        g.strokeStyle = l; g.lineWidth = s * 0.0032; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx, cy);
        g.quadraticCurveTo(cx + Math.cos(a) * L * 0.6, cy + Math.sin(a) * L * 0.6, ex, ey); g.stroke();
        glow(g, ex, ey, s * 0.011, '255,250,230', 0.25);
      }
    });
  });
  // skyline with lit windows
  let x = 0;
  while (x < w) {
    const bw = s * (0.05 + r() * 0.08), bh = s * (0.1 + r() * 0.2);
    g.fillStyle = '#080a1c'; g.fillRect(x, h - bh, bw + 1, bh);
    const c = s * 0.012;
    for (let wy = h - bh + c; wy < h - c; wy += c * 2) for (let wx = x + c; wx < x + bw - c; wx += c * 1.9) if (r() > 0.6) { g.fillStyle = `rgba(255,214,130,${0.35 + r() * 0.5})`; g.fillRect(wx, wy, c * 0.8, c); }
    x += bw;
  }
}
function goldBokeh(g, w, h) {
  const r = rng(11), s = Math.min(w, h);
  wash(g, w, h, [[0, '#2a1505'], [0.55, '#7a4310'], [1, '#2c1406']], 60);
  light(g, () => {
    for (let i = 0; i < 120; i++) {
      const x = r() * w, y = r() * h, R = s * (0.015 + r() * r() * 0.11), a = 0.1 + r() * 0.28, c = ['255,190,80', '255,222,150', '255,150,60'][i % 3];
      const d = g.createRadialGradient(x, y, 0, x, y, R); d.addColorStop(0, `rgba(${c},${a * 0.6})`); d.addColorStop(0.82, `rgba(${c},${a})`); d.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = d; g.beginPath(); g.arc(x, y, R, 0, TAU); g.fill();
    }
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,236,180,${r() * 0.8})`; g.beginPath(); g.arc(r() * w, h * (1 - r() * r()), s * (0.001 + r() * 0.0025), 0, TAU); g.fill(); }
  });
}
function deco(g, w, h) {
  const s = Math.min(w, h), R = s / 5;
  wash(g, w, h, [[0, '#0c2b2a'], [1, '#071615']]);
  const gold = g.createLinearGradient(0, 0, w, h); ['#f7e2a4', '#c18f35', '#fbeab8', '#a87525', '#f1d487'].forEach((c, i) => gold.addColorStop(i / 4, c));
  const rows = Math.ceil(h / (R * 0.5)) + 3;
  for (let row = 0; row < rows; row++) for (let x = (row % 2 ? R : 0) - R; x < w + R; x += R * 2) {
    const y = row * R * 0.5;
    g.fillStyle = '#0a2221'; g.beginPath(); g.arc(x, y + R * 0.5, R, Math.PI, 0); g.fill();
    g.strokeStyle = gold;
    [1, 0.8, 0.6, 0.4, 0.2].forEach((k, i) => { g.lineWidth = s * (i ? 0.0025 : 0.006); g.beginPath(); g.arc(x, y + R * 0.5, R * k, Math.PI, 0); g.stroke(); });
    g.lineWidth = s * 0.0018;
    for (let a = 1; a < 8; a++) { const t = Math.PI + a / 8 * Math.PI; g.beginPath(); g.moveTo(x + Math.cos(t) * R * 0.8, y + R * 0.5 + Math.sin(t) * R * 0.8); g.lineTo(x + Math.cos(t) * R, y + R * 0.5 + Math.sin(t) * R); g.stroke(); }
  }
  const v = g.createRadialGradient(w / 2, h * 0.4, s * 0.1, w / 2, h * 0.5, Math.max(w, h) * 0.75); v.addColorStop(0, 'rgba(255,225,150,.16)'); v.addColorStop(1, 'rgba(0,8,8,.65)');
  g.fillStyle = v; g.fillRect(0, 0, w, h);
}
function disco(g, w, h) {
  const r = rng(77), s = Math.min(w, h), R = s * 0.17, cx = w * 0.5, cy = R * 1.25;
  wash(g, w, h, [[0, '#2b0a4d'], [0.55, '#8b1a78'], [1, '#e0467c']]);
  light(g, () => {
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * TAU + 0.1, L = Math.hypot(w, h), t = 0.045, l = g.createRadialGradient(cx, cy, R * 0.6, cx, cy, L * 0.8), c = ['120,190,255', '255,150,220', '255,220,140'][i % 3];
      l.addColorStop(0, `rgba(${c},.34)`); l.addColorStop(1, `rgba(${c},0)`); g.fillStyle = l;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a - t) * L, cy + Math.sin(a - t) * L); g.lineTo(cx + Math.cos(a + t) * L, cy + Math.sin(a + t) * L); g.fill();
    }
    for (let i = 0; i < 130; i++) { const a = r() * TAU, d = R * 1.6 + r() * Math.max(w, h) * 0.9; g.save(); g.translate(cx + Math.cos(a) * d, cy + Math.sin(a) * d); g.rotate(a); g.fillStyle = `rgba(255,235,255,${0.12 + r() * 0.35})`; g.fillRect(0, 0, s * 0.02, s * 0.013); g.restore(); }
  });
  g.fillStyle = '#ded3f2'; g.fillRect(cx - s * 0.002, 0, s * 0.004, cy - R);
  g.save(); g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fillStyle = '#251238'; g.fill(); g.clip();
  const n = 15;
  for (let i = 0; i < n; i++) {
    const p0 = -Math.PI / 2 + i / n * Math.PI, p1 = p0 + Math.PI / n, y0 = cy + Math.sin(p0) * R, y1 = cy + Math.sin(p1) * R, k = Math.cos((p0 + p1) / 2), m = 18;
    for (let j = 0; j < m; j++) {
      const t0 = -Math.PI / 2 + j / m * Math.PI, t1 = t0 + Math.PI / m, x0 = cx + Math.sin(t0) * R * k, x1 = cx + Math.sin(t1) * R * k;
      const lit = Math.max(0, 1 - Math.hypot(x0 - (cx - R * 0.35), y0 - (cy - R * 0.4)) / (R * 1.5)), v = Math.min(1, lit * 0.8 + r() * 0.4);
      g.fillStyle = `rgb(${70 + v * 185 | 0},${50 + v * 195 | 0},${110 + v * 145 | 0})`; g.fillRect(x0 + s * 0.0008, y0 + s * 0.0008, x1 - x0 - s * 0.0016, y1 - y0 - s * 0.0016);
    }
  }
  g.restore();
  light(g, () => [[-0.4, -0.45, 0.5], [0.5, 0.1, 0.3], [-0.1, 0.55, 0.25]].forEach(([x, y, k]) => { glow(g, cx + x * R, cy + y * R, R * k, '255,255,255', 0.12); }));
}
function champagne(g, w, h) {
  const r = rng(5), s = Math.min(w, h);
  wash(g, w, h, [[0, '#fff3d2'], [0.35, '#f8d58a'], [1, '#d48f2f']]);
  g.save(); g.globalAlpha = 0.55; glow(g, w * 0.3, h * 0.15, Math.max(w, h) * 0.6, '255,252,240', 0.5); g.restore();
  for (let i = 0; i < 230; i++) {
    const x = r() * w, y = r() * h, R = s * (0.004 + r() * r() * 0.034);
    const b = g.createRadialGradient(x - R * 0.35, y - R * 0.35, R * 0.1, x, y, R); b.addColorStop(0, 'rgba(255,255,255,.75)'); b.addColorStop(0.5, 'rgba(255,246,215,.15)'); b.addColorStop(0.92, 'rgba(255,255,240,.55)'); b.addColorStop(1, 'rgba(180,110,20,.25)');
    g.fillStyle = b; g.beginPath(); g.arc(x, y, R, 0, TAU); g.fill();
  }
  const foam = g.createLinearGradient(0, 0, 0, h * 0.14); foam.addColorStop(0, 'rgba(255,253,244,.95)'); foam.addColorStop(1, 'rgba(255,250,232,0)'); g.fillStyle = foam; g.fillRect(0, 0, w, h * 0.14);
}
function balloons(g, w, h) {
  const r = rng(31), s = Math.min(w, h);
  wash(g, w, h, [[0, '#7fd3e6'], [0.6, '#c6e9ef'], [1, '#fbe3d8']]);
  const cols = [['#ff6f61', '#c23a35'], ['#ffd166', '#d9982a'], ['#fdf6ec', '#cfc3b2'], ['#2a5caa', '#17386f'], ['#f7a1c4', '#c9638f']];
  const one = (x, y, R, [c, d]) => {
    g.strokeStyle = 'rgba(60,70,90,.35)'; g.lineWidth = s * 0.002; g.beginPath(); g.moveTo(x, y + R * 1.25); g.bezierCurveTo(x - R * 0.4, y + R * 2.2, x + R * 0.4, y + R * 3, x, y + R * 4); g.stroke();
    const b = g.createRadialGradient(x - R * 0.35, y - R * 0.45, R * 0.05, x, y, R * 1.25); b.addColorStop(0, '#fff'); b.addColorStop(0.18, c); b.addColorStop(1, d);
    g.fillStyle = b; g.beginPath(); g.ellipse(x, y, R, R * 1.18, 0, 0, TAU); g.fill();
    g.beginPath(); g.moveTo(x, y + R * 1.13); g.lineTo(x - R * 0.12, y + R * 1.32); g.lineTo(x + R * 0.12, y + R * 1.32); g.fill();
  };
  const list = [];
  for (let i = 0; i < 30; i++) { const side = r(); list.push([side < 0.4 ? r() * 0.24 * w : side > 0.6 ? w - r() * 0.24 * w : r() * w, side < 0.4 || side > 0.6 ? r() * h : r() * h * 0.2, s * (0.055 + r() * 0.055), cols[i % 5]]); }
  list.sort((a, b) => a[2] - b[2]).forEach((b) => one(...b));
  for (let i = 0; i < 190; i++) { g.save(); g.translate(r() * w, r() * h); g.rotate(r() * TAU); g.fillStyle = cols[(r() * 5) | 0][0]; const k = s * (0.006 + r() * 0.009); i % 3 ? g.fillRect(-k, -k / 2.4, k * 2, k * 0.85) : (g.beginPath(), g.arc(0, 0, k * 0.7, 0, TAU), g.fill()); g.restore(); }
}
function neon(g, w, h) {
  const r = rng(84), s = Math.min(w, h), hz = h * 0.62;
  wash(g, w, h, [[0, '#0d0630'], [0.45, '#43107a'], [0.62, '#ff4f8b'], [0.63, '#12062e'], [1, '#0a0420']]);
  for (let i = 0; i < 120; i++) { g.fillStyle = `rgba(255,255,255,${r() * 0.7})`; g.fillRect(r() * w, r() * hz * 0.7, s * 0.003, s * 0.003); }
  const R = s * 0.3, sy = hz - R * 0.45, sun = g.createLinearGradient(0, sy - R, 0, sy + R); sun.addColorStop(0, '#fff07a'); sun.addColorStop(0.5, '#ff8a5c'); sun.addColorStop(1, '#ff2d8e');
  light(g, () => glow(g, w / 2, sy, R * 1.8, '190,40,130', 0.5));
  g.save(); g.beginPath(); g.rect(0, 0, w, hz); g.clip(); g.fillStyle = sun;
  g.beginPath(); g.arc(w / 2, sy, R, 0, TAU); g.clip(); g.fillRect(w / 2 - R, sy - R, R * 2, R * 2);
  for (let i = 0; i < 7; i++) { g.fillStyle = '#7a1d7f'; g.fillRect(w / 2 - R, sy - R * 0.05 + i * R * 0.13, R * 2, R * (0.018 + i * 0.008)); }
  g.restore();
  g.save(); g.beginPath(); g.rect(0, hz, w, h - hz); g.clip(); g.shadowColor = '#29e6ff'; g.shadowBlur = s * 0.012; g.strokeStyle = '#5cecff'; g.lineWidth = s * 0.003;
  for (let i = -16; i <= 16; i++) { g.beginPath(); g.moveTo(w / 2 + i * w * 0.035, hz); g.lineTo(w / 2 + i * w * 0.32, h); g.stroke(); }
  for (let i = 0; i < 11; i++) { const y = hz + (h - hz) * Math.pow(i / 10, 2.2); g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  g.restore();
  const f = Math.min(s * 0.3, w * 0.3); g.save(); g.font = `800 ${f}px "Avenir Next", "Helvetica Neue", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  [['#ff2d8e', 0.05, s * 0.05], ['#ff9ccb', 0.022, s * 0.02], ['#fff', 0.008, 0]].forEach(([c, lw, blur]) => { g.shadowColor = '#ff2d8e'; g.shadowBlur = blur; g.strokeStyle = c; g.lineWidth = f * lw; g.strokeText('2027', w / 2, h * 0.17); });
  g.restore();
}
function aurora(g, w, h) {
  const r = rng(9), s = Math.min(w, h);
  wash(g, w, h, [[0, '#04101f'], [0.6, '#0c3a4a'], [1, '#1d5a63']]);
  for (let i = 0; i < 220; i++) { g.fillStyle = `rgba(255,255,255,${0.2 + r() * 0.7})`; const k = s * (0.001 + r() * 0.0025); g.beginPath(); g.arc(r() * w, r() * h * 0.75, k, 0, TAU); g.fill(); }
  light(g, () => [['70,255,170', 0.42, 0.34, 1], ['90,200,255', 0.32, 0.26, 2.2], ['190,110,255', 0.24, 0.2, 3.7]].forEach(([c, base, tall, ph]) => {
    const step = Math.max(1, w / 260);
    for (let x = -step; x < w + step; x += step) {
      const t = x / w, y = h * (base + 0.07 * Math.sin(t * 5 + ph) + 0.035 * Math.sin(t * 13 + ph * 2)), H = h * tall * (0.65 + 0.35 * Math.sin(t * 21 + ph * 3) * Math.sin(t * 8 + ph));
      const l = g.createLinearGradient(0, y - H, 0, y + H * 0.18); l.addColorStop(0, `rgba(${c},0)`); l.addColorStop(0.8, `rgba(${c},.4)`); l.addColorStop(1, `rgba(${c},0)`); g.fillStyle = l; g.fillRect(x, y - H, step + 0.6, H * 1.18);
    }
  }));
  const ridge = (base, amp, fill, seed) => { const q = rng(seed); g.fillStyle = fill; g.beginPath(); g.moveTo(0, h); let up = q() > 0.5; let x = -s * 0.1; while (x < w + s * 0.2) { g.lineTo(x, h * base - (up ? amp * (0.6 + q() * 0.6) : amp * q() * 0.45) * s); x += s * (0.06 + q() * 0.13); up = !up; } g.lineTo(w, h); g.fill(); };
  ridge(0.8, 0.3, '#174a58', 3); ridge(0.86, 0.2, '#0f3442', 8); ridge(0.92, 0.12, '#0a2430', 21);
  const snow = g.createLinearGradient(0, h * 0.86, 0, h); snow.addColorStop(0, '#d9f1f3'); snow.addColorStop(1, '#8fc0ca'); g.fillStyle = snow; g.beginPath(); g.moveTo(0, h * 0.91); g.quadraticCurveTo(w * 0.3, h * 0.86, w * 0.6, h * 0.91); g.quadraticCurveTo(w * 0.85, h * 0.94, w, h * 0.89); g.lineTo(w, h); g.lineTo(0, h); g.fill();
  for (let i = 0; i < 150; i++) { g.fillStyle = `rgba(255,255,255,${0.25 + r() * 0.6})`; g.beginPath(); g.arc(r() * w, r() * h, s * (0.0015 + r() * 0.005), 0, TAU); g.fill(); }
}

export const BACKGROUNDS = [
  { id: 'fireworks', name: 'Fireworks', draw: fireworks }, { id: 'gold', name: 'Gold lights', draw: goldBokeh },
  { id: 'disco', name: 'Disco', draw: disco }, { id: 'neon', name: 'Neon 2027', draw: neon },
  { id: 'champagne', name: 'Champagne', draw: champagne }, { id: 'balloons', name: 'Balloons', draw: balloons },
  { id: 'deco', name: 'Art Deco', draw: deco }, { id: 'aurora', name: 'Snowy night', draw: aurora },
];
