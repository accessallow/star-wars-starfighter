// Frame-exact gameplay capture. Runs the game on a virtual clock (performance.now and
// requestAnimationFrame are replaced), so every captured frame is exactly 1/60 s of game time apart
// no matter how slowly the machine renders or screenshots.
// Step 1 of publishing (see tools/publish/README.md). Needs Chrome and a running `python server.py 8123`.
// Usage: node tools/publish/capture.mjs [gameUrl] [framesDir] [sceneName...]
// Writes PNG frames to <framesDir>/<scene>/; tools/publish/encode.mjs turns them into GIFs and WebPs.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

const [url = 'http://localhost:8123/play.html', outDir = 'tools/publish/.frames', ...only] = process.argv.slice(2);
const W = 1280, H = 720;
const STEP = 1000 / 60;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new',
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', `--window-size=${W},${H}`, '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  defaultViewport: { width: W, height: H }
});

// The 16:9 sectors' ids, marked as already flown, so the next-sector picker (least-visited first) sends every
// hyperspace jump in the footage to one of the 360° sectors.
const FLAT_SECTOR_IDS = [...fs.readFileSync('src/environment.js', 'utf8').matchAll(/^\s+id: '([a-z0-9_]+)'/gm)].map((m) => m[1]);

const errs = [];
async function openGame() {
  const page = await browser.newPage();
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.evaluateOnNewDocument((ids) => {
    localStorage.setItem('sw_sector_visits', JSON.stringify(Object.fromEntries(ids.map((id) => [id, 1]))));
  }, FLAT_SECTOR_IDS);
  await page.evaluateOnNewDocument(() => {
    const realNow = performance.now.bind(performance);
    const realRaf = window.requestAnimationFrame.bind(window);
    let manual = false, vt = 0, queue = [], id = 1;
    performance.now = () => (manual ? vt : realNow());
    window.requestAnimationFrame = (cb) => {
      if (manual) { queue.push(cb); return id++; }
      return realRaf(cb);
    };
    window.__clock = {
      start() { vt = realNow(); manual = true; },
      step(ms, n = 1) {
        for (let i = 0; i < n; i++) {
          vt += ms;
          const q = queue; queue = [];
          for (const cb of q) cb(vt);
        }
      }
    };
  });
  // lb=off: recording plays real missions, which must not request run tokens from or count on the live leaderboards
  await page.goto(url + (url.includes('?') ? '&' : '?') + 'quality=high&lb=off', { waitUntil: 'load' });
  await sleep(3500);
  await page.evaluate(() => window.__clock.start());
  return page;
}

const step = (page, n) => page.evaluate((ms, n) => window.__clock.step(ms, n), STEP, n);

// Launch from the menu, pick the sector, make the ship take hits on the shield only, settle in.
// opts.wave: add that wave's squadron on top of wave 1; opts.noJump: stay in the fight (respawn
// a squadron instead of jumping to hyperspace when the sector is cleared).
async function launch(page, sectorId, settleSteps = 240, opts = {}) {
  await page.click('#btn-start');
  await step(page, 30);
  await page.evaluate((sectorId, opts) => {
    const g = window.starfighter;
    if (sectorId) g.currentSectorName = g.env.setSectorById(sectorId, g.yaw, g.playerRoot.position, 1).name;
    g._damagePlayer = (amount, hitPos) => { if (g.mode === 'playing') g.shieldFx.hit(hitPos, 0.9); };
    if (opts.noJump) {
      g._startHyperspaceJump = () => { g.waveClearTimer = 0; g._spawnWave(Math.max(2, g.wave)); };
    }
    if (opts.wave) g._spawnWave(opts.wave);
    else g.hud.showWaveBanner(`WAVE ${g.wave}: ${g.waveLabel}`, g.currentSectorName);
  }, sectorId, opts);
  await sleep(1500); // backdrop texture upload (real time, game clock frozen)
  await step(page, settleSteps);
}

async function record(page, dir, frames, every, perFrame) {
  fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < frames; i++) {
    if (perFrame) await perFrame(i);
    await step(page, every);
    await page.screenshot({ path: path.join(dir, String(i).padStart(4, '0') + '.png') });
    if (i % 30 === 0) process.stdout.write(`${path.basename(dir)} ${i}/${frames}\n`);
  }
}

const keys = (page, codes, on) => page.evaluate((codes, on) => {
  const g = window.starfighter;
  for (const c of codes) on ? g.keys.add(c) : g.keys.delete(c);
}, codes, on);

const EVERY = 4;   // 60 / 4 = 15 fps clips
const SCENES = {
  // Chase-cam dogfight over Naboo (a 360° sector): auto-aim focus lock (Z) with the guns open (Space),
  // a barrel roll (1) early on and decoy flares (H) near the end
  async gameplay(page, dir) {
    await launch(page, 'naboo_lake_country', 200, { wave: 4, noJump: true });
    await keys(page, ['KeyZ', 'Space'], true);
    await record(page, dir, 100, EVERY, async (i) => {
      if (i === 16) await page.evaluate(() => { const g = window.starfighter; g.boostEnergy = 100; g.maneuvers.cooldown.roll = 0; g.maneuvers.trigger('roll'); });
      if (i === 80) await page.evaluate(() => window.starfighter.maneuvers.fireFlares());
      if (i === 40) await keys(page, ['ShiftLeft'], true);
      if (i === 62) await keys(page, ['ShiftLeft'], false);
      if (i === 55) await page.evaluate(() => window.starfighter.fireTorpedo());
    });
  },
  // Finish the wave, then ride the jump into the next sector (a 360° one, see FLAT_SECTOR_IDS): the scanner turns into the galaxy map, and
  // holding Space (a real key press, as a player would) opens the hologram for a moment
  async hyperspace_jump(page, dir) {
    await launch(page, 'mon_cala_reef', 120);
    await page.evaluate(() => {
      const g = window.starfighter;
      for (let i = g.enemies.length - 1; i >= 0; i--) g._destroyEnemy(i);
    });
    let pressedAt = -1;
    await record(page, dir, 120, EVERY, async (i) => {
      if (pressedAt < 0 && (await page.evaluate(() => window.starfighter.warpIgnited && window.starfighter.warpElapsed > 1.0))) {
        pressedAt = i;
        await page.keyboard.down('Space');
      }
      if (pressedAt >= 0 && i === pressedAt + 30) await page.keyboard.up('Space');
    });
  },
  // Five-ring Jedi blast wave: enemies malfunction, then detonate
  async jedi_blast(page, dir) {
    await launch(page, 'kessel_maelstrom', 200);
    await keys(page, ['KeyZ'], true);
    await record(page, dir, 90, EVERY, async (i) => {
      if (i === 8) await page.evaluate(() => { const g = window.starfighter; g.jediBlasts = Math.max(1, g.jediBlasts); g.activateJediBlast(); });
    });
  },
  // Cockpit view over Corellia's shipyards (360°): instruments, boost, quad lasers and proton torpedoes
  async cockpit_assault(page, dir) {
    await launch(page, 'corellia_smog_ceiling', 200, { wave: 3, noJump: true });
    await page.evaluate(() => window.starfighter.toggleCamera());
    await keys(page, ['KeyZ', 'Space'], true);
    await record(page, dir, 100, EVERY, async (i) => {
      if (i === 20 || i === 60) await page.evaluate(() => window.starfighter.fireTorpedo());
      if (i === 35) await keys(page, ['ShiftLeft'], true);
      if (i === 55) await keys(page, ['ShiftLeft'], false);
    });
  },
  // Full-resolution stills: the title screen, then HUD-free cinematic frames in several sectors
  async stills(page, dir) {
    fs.mkdirSync(dir, { recursive: true });
    await step(page, 60);
    await page.screenshot({ path: path.join(dir, 'title.png') });
    await launch(page, null, 60, { wave: 4, noJump: true });
    await keys(page, ['KeyZ', 'Space'], true);
    const shots = [
      ['hoth_aurora_twilight_sky', 'hoth', false],
      ['mustafar_volcanic_sky', 'mustafar', false],
      ['scarif_shield_atoll_sky', 'scarif', false],
      ['kuat_shipyard_eclipse', 'kuat', false],
      ['exegol_storm_nebula', 'exegol', false],
      ['naboo_lake_country', 'naboo', false],
      ['jedha_orbital_cataclysm', 'jedha', false],
      ['starkiller_draining_sun', 'starkiller', false],
      ['felucia_spore_skies', 'felucia', false],
      ['crait_red_dust', 'crait', false],
      ['scarif_shield_atoll_sky', 'cockpit', true]
    ];
    for (const [sector, name, cockpit] of shots) {
      await page.evaluate((sector, cockpit) => {
        const g = window.starfighter;
        g.currentSectorName = g.env.setSectorById(sector, g.yaw, g.playerRoot.position, g.wave).name;
        if ((g.cameraMode === 'cockpit') !== cockpit) g.toggleCamera();
        document.getElementById('hud').style.visibility = cockpit ? '' : 'hidden';
      }, sector, cockpit);
      await sleep(1500);
      for (let k = 0; k < 3; k++) {
        await step(page, 50);
        await page.screenshot({ path: path.join(dir, `${name}-${k}.png`) });
      }
      console.log('still', name);
    }
  }
};

for (const [name, scene] of Object.entries(SCENES)) {
  if (only.length && !only.includes(name)) continue;
  const page = await openGame();
  const dir = path.join(outDir, name);
  fs.rmSync(dir, { recursive: true, force: true });
  await scene(page, dir);
  console.log(name, 'sector:', await page.evaluate(() => window.starfighter.currentSectorName));
  await page.close();
}
console.log('errors', errs.filter((e) => !/404|favicon/.test(e)));
await browser.close();
