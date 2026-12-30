// Step 2 of publishing (see tools/publish/README.md): turn the frames from capture.mjs into
//   assets/<clip>.gif                  README / GitHub-profile GIFs (15 fps, one shared palette)
//   site/media/<clip>.webp             animated WebP reels for the showcase page (960x540)
//   site/media/<clip>-poster.webp      still poster shown until a reel scrolls into view
//   site/media/still-<name>.webp       HUD-free gallery/hero stills, picked in stills.json
//   site/media/og-card.jpg             1200x630 social preview
// Usage: node tools/publish/encode.mjs [framesDir] [clip...]
import sharp from 'sharp';
import gifenc from 'gifenc';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { GIFEncoder, quantize, applyPalette } = gifenc;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [framesDir = path.join(ROOT, 'tools/publish/.frames'), ...only] = process.argv.slice(2);
const ASSETS = path.join(ROOT, 'assets');
const MEDIA = path.join(ROOT, 'site/media');
fs.mkdirSync(MEDIA, { recursive: true });

const FPS = 15;
// Hyperspace streaks and the detailed 360° backdrops compress badly, so those GIFs are a little smaller
// (keeps each GIF near 5 MB)
const GIF_SIZE = { default: [640, 360], gameplay: [576, 324], hyperspace_jump: [480, 270], cockpit_assault: [512, 288] };
// Poster frame (fraction of the clip), where one third in is not the best moment
const POSTER_AT = { default: 1 / 3, gameplay: 0.2, jedi_blast: 0.17, hyperspace_jump: 0.6 };
const WEBP_W = 960, WEBP_H = 540;
const kb = (f) => (fs.statSync(f).size / 1024).toFixed(0) + ' KB';

const clips = fs.readdirSync(framesDir).filter((d) => d !== 'stills' && d !== 'lessons' && fs.statSync(path.join(framesDir, d)).isDirectory());
for (const clip of clips) {
  if (only.length && !only.includes(clip)) continue;
  const dir = path.join(framesDir, clip);
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.png')).sort().map((f) => path.join(dir, f));
  const [gw, gh] = GIF_SIZE[clip] || GIF_SIZE.default;
  const delay = Math.round(1000 / FPS);

  // GIF: one palette for every frame (no colour flicker), sampled from every 4th frame
  const frames = await Promise.all(files.map((f) => sharp(f).resize(gw, gh, { kernel: 'lanczos3' }).ensureAlpha().raw().toBuffer()));
  const sample = Buffer.concat(frames.filter((_, i) => i % 4 === 0));
  const palette = quantize(new Uint8Array(sample.buffer, sample.byteOffset, sample.length), 256, { format: 'rgb565' });
  const gif = GIFEncoder();
  frames.forEach((buf, i) => {
    const rgba = new Uint8Array(buf.buffer, buf.byteOffset, buf.length);
    gif.writeFrame(applyPalette(rgba, palette, 'rgb565'), gw, gh, { palette: i === 0 ? palette : undefined, delay, repeat: 0 });
  });
  gif.finish();
  const gifPath = path.join(ASSETS, clip + '.gif');
  fs.writeFileSync(gifPath, gif.bytes());

  // Animated WebP for the showcase: larger and much lighter than the GIF
  const big = await Promise.all(files.map((f) => sharp(f).resize(WEBP_W, WEBP_H, { kernel: 'lanczos3' }).png({ compressionLevel: 1 }).toBuffer()));
  const webpPath = path.join(MEDIA, clip + '.webp');
  await sharp(big, { join: { animated: true } })
    .webp({ quality: 70, effort: 5, loop: 0, delay: files.map(() => delay) })
    .toFile(webpPath);
  await sharp(files[Math.floor(files.length * (POSTER_AT[clip] ?? POSTER_AT.default))]).resize(WEBP_W, WEBP_H).webp({ quality: 80 }).toFile(path.join(MEDIA, clip + '-poster.webp'));
  console.log(`${clip}: ${files.length} frames  gif ${kb(gifPath)}  webp ${kb(webpPath)}`);
}

// Stills: stills.json maps a name to a frame from the 'stills' scene (look through the frames and pick)
const stillsDir = path.join(framesDir, 'stills');
if (fs.existsSync(stillsDir) && (!only.length || only.includes('stills'))) {
  const picks = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/publish/stills.json'), 'utf8'));
  for (const [name, frame] of Object.entries(picks.stills)) {
    await sharp(path.join(stillsDir, frame + '.png')).webp({ quality: 82 }).toFile(path.join(MEDIA, `still-${name}.webp`));
  }
  await sharp(path.join(stillsDir, picks.ogCard + '.png')).resize(1200, 630, { fit: 'cover' }).jpeg({ quality: 85, mozjpeg: true })
    .toFile(path.join(MEDIA, 'og-card.jpg'));
  console.log(`stills: ${Object.keys(picks.stills).length} + og-card`);
}
