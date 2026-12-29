// Beeps. iPhone only allows sound after a tap, so unlock() runs on the Start tap.
let ctx;
export function unlock() {
  try {
    // Lets the beeps play even when the ring switch is on silent (Safari 16.4+).
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const s = ctx.createBufferSource();
    s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0);
  } catch { /* the booth works without sound */ }
}
function tone(freq, length, volume = 0.5, delay = 0) {
  if (!ctx) return;
  try {
    const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = freq; o.type = 'triangle';
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(volume, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + length + 0.02);
  } catch { /* ignore */ }
}
export const beep = (n) => tone(n === 1 ? 1175 : 880, 0.18);
export const shutter = () => { tone(1568, 0.35); tone(2093, 0.4, 0.35, 0.06); };
