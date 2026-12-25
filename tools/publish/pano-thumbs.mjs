// Showcase atlas thumbnails for the 360° sectors: a 16:9 crop of each panorama centred on its hero view (heroAz),
// written to site/media/pano-<id>.webp. Re-run after adding or replacing a panorama.
// Usage: node tools/publish/pano-thumbs.mjs
import sharp from 'sharp';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// The game's .js files are ES modules for the browser, which this package's Node settings would load as CommonJS;
// panorama-sectors.js imports nothing, so it is loaded from its source text.
const source = fs.readFileSync(path.join(ROOT, 'src/panorama-sectors.js'), 'utf8');
const { PANORAMA_SECTORS } = await import('data:text/javascript,' + encodeURIComponent(source));

for (const t of PANORAMA_SECTORS) {
  const src = path.join(ROOT, t.image);
  const { width: W, height: H } = await sharp(src).metadata();
  const ch = Math.round(H * 0.74), cw = Math.round((ch * 16) / 9);
  const cx = Math.round((0.5 + (t.heroAz || 0) / 360) * W);
  const left = cx - Math.round(cw / 2) + W; // in a 3x tiled strip, so a crop across the wrap seam still works
  const tiled = await sharp({ create: { width: W * 3, height: H, channels: 3, background: '#000' } })
    .composite([0, 1, 2].map((k) => ({ input: src, left: k * W, top: 0 })))
    .png()
    .toBuffer();
  const out = path.join(ROOT, 'site/media', `pano-${t.id}.webp`);
  await sharp(tiled).extract({ left, top: Math.round((H - ch) / 2), width: cw, height: ch }).resize(640, 360).webp({ quality: 80 }).toFile(out);
  console.log(path.basename(out));
}
