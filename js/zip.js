// A tiny ZIP writer (no compression: JPEGs are already compressed).
const T = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b) => { let c = ~0; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
export function zip(files) {
  const parts = [], dir = []; let at = 0;
  const head = (sig, f, sum, extra) => {
    const name = new TextEncoder().encode(f.name), v = new DataView(new ArrayBuffer(extra ? 46 : 30)); let o = 0;
    const u16 = (n) => { v.setUint16(o, n, true); o += 2; }, u32 = (n) => { v.setUint32(o, n, true); o += 4; };
    u32(sig); if (extra) u16(20); u16(20); u16(0); u16(0); u16(0); u16(0x5c21); u32(sum); u32(f.bytes.length); u32(f.bytes.length); u16(name.length); u16(0);
    if (extra) { u16(0); u16(0); u16(0); u32(0); u32(at); }
    return [new Uint8Array(v.buffer), name];
  };
  for (const f of files) { const sum = crc(f.bytes), h = head(0x04034b50, f, sum), d = head(0x02014b50, f, sum, true); parts.push(...h, f.bytes); dir.push(...d); at += 30 + h[1].length + f.bytes.length; }
  const size = dir.reduce((n, p) => n + p.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
  return new Blob([...parts, ...dir, e.buffer], { type: 'application/zip' });
}
