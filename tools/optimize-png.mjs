// Lossless PNG re-encoder (no dependencies): 8-bit RGB/RGBA in, RGB out (alpha must be fully opaque),
// best PNG filter per row, zlib level 9. Verifies the pixels round-trip exactly before replacing a file.
// Used for the sky noise textures: node tools/optimize-png.mjs assets/sky/nebula-noise.png assets/sky/atmo-noise.png
import fs from 'node:fs';
import zlib from 'node:zlib';
const crcTable = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (buf) => { let c = -1; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function decode(file) {
  const d = fs.readFileSync(file); let p = 8; let w, h, ct, idat = [];
  while (p < d.length) { const len = d.readUInt32BE(p); const type = d.toString('ascii', p + 4, p + 8); const body = d.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = body.readUInt32BE(0); h = body.readUInt32BE(4); ct = body[9]; if (body[8] !== 8 || body[12] !== 0) throw new Error('unsupported'); }
    if (type === 'IDAT') idat.push(body); p += 12 + len; }
  const bpp = ct === 6 ? 4 : ct === 2 ? 3 : 0; if (!bpp) throw new Error('colour type ' + ct);
  const raw = zlib.inflateSync(Buffer.concat(idat)); const out = Buffer.alloc(w * h * bpp); const stride = w * bpp;
  for (let y = 0; y < h; y++) { const f = raw[y * (stride + 1)]; const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) { const a = x >= bpp ? out[y * stride + x - bpp] : 0, b = y ? out[(y - 1) * stride + x] : 0, c = x >= bpp && y ? out[(y - 1) * stride + x - bpp] : 0;
      let v = line[x]; if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1; else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[y * stride + x] = v & 255; } }
  return { w, h, bpp, px: out };
}
function encodeRGB({ w, h, bpp, px }) {
  const rgb = Buffer.alloc(w * h * 3);
  for (let i = 0, j = 0; i < w * h; i++) { if (bpp === 4 && px[i * 4 + 3] !== 255) throw new Error('alpha not opaque'); rgb[j++] = px[i * bpp]; rgb[j++] = px[i * bpp + 1]; rgb[j++] = px[i * bpp + 2]; }
  const stride = w * 3, raw = Buffer.alloc(h * (stride + 1));
  for (let y = 0; y < h; y++) {
    let best = null, bestScore = Infinity;
    for (let f = 0; f < 5; f++) { const line = Buffer.alloc(stride + 1); line[0] = f; let score = 0;
      for (let x = 0; x < stride; x++) { const v = rgb[y * stride + x], a = x >= 3 ? rgb[y * stride + x - 3] : 0, b = y ? rgb[(y - 1) * stride + x] : 0, c = x >= 3 && y ? rgb[(y - 1) * stride + x - 3] : 0;
        let pred = 0; if (f === 1) pred = a; else if (f === 2) pred = b; else if (f === 3) pred = (a + b) >> 1; else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
        const r = (v - pred) & 255; line[x + 1] = r; score += r < 128 ? r : 256 - r; }
      if (score < bestScore) { bestScore = score; best = line; } }
    best.copy(raw, y * (stride + 1));
  }
  const chunk = (type, body) => { const len = Buffer.alloc(4); len.writeUInt32BE(body.length); const tb = Buffer.concat([Buffer.from(type, 'ascii'), body]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(tb)); return Buffer.concat([len, tb, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9, memLevel: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
for (const f of process.argv.slice(2)) {
  const img = decode(f); const before = fs.statSync(f).size; const out = encodeRGB(img);
  const back = decode(out === null ? f : (fs.writeFileSync(f + '.tmp', out), f + '.tmp'));
  for (let i = 0; i < img.w * img.h; i++) for (let k = 0; k < 3; k++) if (back.px[i * 3 + k] !== img.px[i * img.bpp + k]) throw new Error('roundtrip mismatch');
  fs.renameSync(f + '.tmp', f);
  console.log(f.split('/').pop(), before, '->', out.length, 'bytes (pixels verified identical)');
}
