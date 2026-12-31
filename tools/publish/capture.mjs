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
async function openGame(query = 'quality=high&lb=off', setup = null) {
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
  if (setup) await setup(page);
  // lb=off: recording plays real missions, which must not request run tokens from or count on the live leaderboards
  await page.goto(url + (url.includes('?') ? '&' : '?') + query, { waitUntil: 'load' });
  // the menu builds every ship in the background; start only when they are all there
  await page.waitForFunction(() => window.starfighter?.shipsReady, { timeout: 90000 });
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
    await wave(page, 1, [[-20, 9, 95], [18, 12, 110], [-44, 16, 140], [42, 6, 150], [2, 24, 165]]);
    await step(page, 10);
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
    await page.evaluate(() => { window.starfighter.hud.showWaveBanner = () => {}; });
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
      ['kessel_maelstrom', 'kessel', false],
      ['scarif_shield_atoll_sky', 'cockpit', true],
      // a second angle on three of them: [yaw, pitch, bank]
      ['hoth_aurora_twilight_sky', 'aurora', false, [-0.2, 0.12, -0.45]],
      ['mustafar_volcanic_sky', 'inferno', false, [0.3, 0.05, 0.5]],
      ['scarif_shield_atoll_sky', 'atoll', false, [0.12, -0.22, 0.4]]
    ];
    for (const [id, name, cockpit, pose] of shots) {
      await page.evaluate((cockpit) => {
        const g = window.starfighter;
        g.wave = 4;
        if ((g.cameraMode === 'cockpit') !== cockpit) g.toggleCamera();
        document.getElementById('hud').style.visibility = cockpit ? '' : 'hidden';
      }, cockpit);
      // level flight toward the sector's best view, with TIEs coming in ahead; guns open from the third picture on
      await sector(page, id);
      if (pose) await page.evaluate(([yaw, pitch, bank]) => {
        const g = window.starfighter;
        g.yaw += yaw;
        g.pitch = pitch;
        g.roll = bank;
        g.autoAim = g.autoStab = false;
        g.playerRoot.rotation.set(g.pitch, g.yaw, g.roll, 'YXZ');
      }, pose);
      await wave(page, 4, [[-16, 9, 95], [24, 14, 130], [-38, 20, 150], [44, 8, 170], [6, 26, 190]]);
      for (let k = 0; k < 5; k++) {
        await keys(page, ['Space'], k > 1);
        await step(page, k ? 16 : 24);
        await page.screenshot({ path: path.join(dir, `${name}-${k}.png`) });
      }
      await keys(page, ['Space'], false);
      console.log('still', name);
    }
  }
};

// ---------------------------------------------------------------- pictures for the course (learn/img/)
// Only recorded when named: node tools/publish/capture.mjs <url> <framesDir> lessons-fight lessons-sky lessons-menu
// Each picture is staged, then saved as <name>-0.png, -1.png ...: look through them and convert the best one.

const shooter = (page, dir) => {
  fs.mkdirSync(dir, { recursive: true });
  return async (name, count = 1, frames = 6, clip = null) => {
    for (let k = 0; k < count; k++) {
      if (k) await step(page, frames);
      await page.screenshot({ path: path.join(dir, `${name}-${k}.png`), ...(clip ? { clip } : {}) });
    }
  };
};
const box = (page, selector, pad = 0) => page.$eval(selector, (e, pad) => {
  const r = e.getBoundingClientRect();
  return { x: Math.round(r.x - pad), y: Math.round(r.y - pad), width: Math.round(r.width + 2 * pad), height: Math.round(r.height + 2 * pad) };
}, pad);
const sector = async (page, id) => {
  await page.evaluate((id) => {
    const g = window.starfighter;
    g.pitch = g.roll = 0; // the painting's best part is at eye level, straight ahead
    g.currentSectorName = g.env.setSectorById(id, g.yaw, g.playerRoot.position, 1).name;
    document.getElementById('wave-banner')?.classList.add('hidden');
    g.hud._bannerTimer = 0;
  }, id);
  await sleep(1500);
  await step(page, 20);
};
/** Starts a wave and puts its first ships at the given [right, up, ahead] places, facing the player. */
const wave = (page, n, places = []) => page.evaluate((n, places) => {
  const g = window.starfighter;
  for (const e of g.enemies) g.scene.remove(e.mesh);
  g.enemies.length = 0;
  g.hud.showWaveBanner = () => {};
  g.wave = n;
  g._spawnWave(n);
  g.waveClearTimer = 0;
  window.__place = (list) => list.forEach(([x, y, z], i) => {
    const e = g.enemies[i];
    if (!e) return;
    e.mesh.position.set(x, y, -z).applyQuaternion(g.playerRoot.quaternion).add(g.playerRoot.position);
    e.mesh.quaternion.copy(g.playerRoot.quaternion);
    e.mesh.rotateY(Math.PI * (i % 2 ? 0.9 : 1.1));
  });
  window.__place(places);
}, n, places);
const calm = (page) => page.evaluate(() => { // no banner or callout from the staging itself
  const g = window.starfighter;
  g._tactics.timer = 99;
  g.maneuvers.flares = 3;
  g.boostEnergy = 100;
});

const LESSON_SCENES = {
  async 'lessons-fight'(page, dir) {
    const shot = shooter(page, dir);
    await launch(page, 'kuat_shipyard_eclipse', 30, { noJump: true });
    await sector(page, 'kuat_shipyard_eclipse'); // faces the shipyard and takes the launch banner away
    await wave(page, 3, [[6, 12, 115], [34, 16, 135], [-34, 14, 125], [-58, 26, 160], [62, 24, 170]]);
    await calm(page);
    await keys(page, ['KeyZ', 'Space'], true);
    await step(page, 26);
    await shot('hud-overview', 6, 8);
    await shot('radar', 1, 1, await box(page, '.hud-radar-wrap', 4));
    await keys(page, ['Space'], false);

    const stage = async (places, settle) => {
      await sector(page, 'kessel_maelstrom');
      await wave(page, 3, places);
      await calm(page);
      await step(page, settle);
    };
    await stage([[8, 13, 105], [-34, 12, 140], [40, 14, 150], [-60, 20, 170]], 34);
    await keys(page, ['Space'], true);
    await shot('target-lock', 6, 5);
    await keys(page, ['Space'], false);

    await stage([[4, 10, 190], [-38, 12, 180], [44, 10, 190]], 50);
    await page.evaluate(() => window.starfighter.fireTorpedo());
    await step(page, 8);
    await shot('torpedo', 7, 3);

    await stage([[4, 12, 100], [-38, 12, 170], [44, 10, 180]], 20);
    await page.evaluate(() => { window.__place([[7, 11, 60]]); window.starfighter._destroyEnemy(0); });
    await step(page, 6);
    await shot('explosion', 6, 4);

    await stage([[-26, 12, 150], [34, 10, 165], [-50, 18, 180]], 40);
    await page.evaluate(() => {
      const g = window.starfighter, p = g.playerRoot.position.clone().set(-1.6, 1.4, -3.5).applyQuaternion(g.playerRoot.quaternion).add(g.playerRoot.position);
      g.shield = g.maxShield;
      Object.getPrototypeOf(g)._damagePlayer.call(g, 14, p);
    });
    await step(page, 2);
    await shot('shield-hit', 5, 2);

    await stage([[-30, 14, 110], [30, 12, 120], [-8, 26, 150]], 30);
    await page.evaluate(() => { const g = window.starfighter; g.jediBlasts = 1; g.activateJediBlast(); });
    await step(page, 24);
    await shot('jedi-blast', 7, 5);
  },

  async 'lessons-sky'(page, dir) {
    const shot = shooter(page, dir);
    await launch(page, 'scarif_shield_atoll_sky', 30, { noJump: true });
    const four = [[-22, 8, 75], [20, 10, 80], [-6, 16, 105], [12, 4, 120]];
    await wave(page, 2, four);
    await sector(page, 'scarif_shield_atoll_sky');
    await page.evaluate((four) => {
      const g = window.starfighter, random = Math.random;
      window.__place(four);
      for (const e of g.enemies) { e.tactic = null; e.aiMode = 'attack'; }
      g._tactics.timer = 0;
      Math.random = () => 0; // the first option is the pincer
      g._updateSquadTactics(0.01);
      Math.random = random;
    }, four);
    await step(page, 10);
    await shot('squadron-pincer', 6, 10);
    await page.evaluate(() => window.starfighter.togglePerfOverlay());
    await wave(page, 2, [[-22, 8, 160], [20, 10, 170], [-6, 16, 190]]);
    await sector(page, 'scarif_shield_atoll_sky');
    await sleep(700);
    await step(page, 40);
    await shot('perf-overlay', 3, 8);
    await page.evaluate(() => window.starfighter.togglePerfOverlay());
    // over a 360° sector, so there is something to see in every direction
    for (const [id, name, first] of [['roll', 'barrel-roll', 10], ['loop', 'loop', 40]]) {
      await sector(page, 'naboo_lake_country');
      await wave(page, 2, [[-30, 14, 200], [34, 10, 210]]);
      await calm(page);
      await page.evaluate((id) => { const m = window.starfighter.maneuvers; m.cooldown[id] = 0; m.trigger(id); }, id);
      await step(page, first);
      await shot(name, 9, id === 'loop' ? 10 : 5);
      await step(page, 100);
    }
    await sector(page, 'jedha_orbital_cataclysm'); // a dark sky, so the flares do not wash the picture out
    await wave(page, 2, [[-22, 8, 170], [20, 10, 180]]);
    await calm(page);
    await page.evaluate(() => { const m = window.starfighter.maneuvers; m.flareCooldown = 0; m.fireFlares(); });
    await step(page, 9);
    await shot('flares', 6, 4);

    await sector(page, 'kuat_shipyard_eclipse');
    await wave(page, 8);
    await page.evaluate(() => { // the cruiser comes alongside, ahead and to the right
      const g = window.starfighter, f = g.friendlies[0];
      f.mesh.position.set(62, 6, -165).applyQuaternion(g.playerRoot.quaternion).add(g.playerRoot.position);
    });
    await step(page, 30);
    await shot('objective-defend', 6, 20);

    // empty skies: arriving at Naboo, then looking up over two 360° sectors
    await page.evaluate(() => {
      const g = window.starfighter;
      g._spawnWave = () => {};
      for (const e of [...g.enemies, ...g.friendlies]) g.scene.remove(e.mesh);
      g.enemies.length = g.friendlies.length = 0;
      g.objective = null;
      g._startHyperspaceJump = () => {};
      g.hud.showCallout = g.hud.showWaveBanner = () => {};
    });
    await step(page, 200);
    await shot('evasive-chips', 1, 1, await box(page, '.hud-weapons', 10));
    await page.addStyleTag({ content: '.hud-panel, .hud-radar-wrap, .hud-btn { visibility: hidden !important; }' });
    for (const [id, name, up] of [['naboo_lake_country', 'pano-hero-naboo', false], ['naboo_lake_country', 'pano-up-naboo', true], ['jedha_orbital_cataclysm', 'pano-up-jedha', true]]) {
      await page.evaluate(() => { const g = window.starfighter; g.playerRoot.position.set(0, 0, 0); g.pitch = g.roll = 0; });
      await sector(page, id);
      if (up) {
        await keys(page, ['ArrowUp'], true);
        await step(page, 38);
        await keys(page, ['ArrowUp'], false);
      } else await step(page, 60);
      await shot(name, 4, 8);
    }
  },

  /** The menus and the leaderboard, against a stand-in server with made-up pilots. */
  async 'lessons-menu'(page, dir) {
    const shot = shooter(page, dir);
    await step(page, 60);
    await shot('launch-screen');
    await page.evaluate(() => { const c = window.starfighter.leaderboard.client; c.online = 3; c._emit('online', 3); });
    await shot('pilot-live', 1, 1, await page.evaluate(() => { const a = document.querySelector('.pilot-select').getBoundingClientRect(), b = document.querySelector('.pilot-meta').getBoundingClientRect(); return { x: a.x - 6, y: a.y - 6, width: a.width + 12, height: b.bottom - a.y + 10 }; }));
    await shot('pilot-name', 1, 1, await box(page, '.pilot-select', 6));
    await shot('controls-guide', 1, 1, await box(page, '.visual-controls-grid', 8));
    await shot('difficulty-select', 1, 1, await box(page, '#difficulty-options', 4));
    await page.evaluate(() => { const g = window.starfighter; g.setDifficulty('ace'); g.highScore = 0; });
    await page.click('#btn-start');
    await sleep(600);
    await sector(page, 'twin_tatoo_suns');
    await page.evaluate(() => { const c = window.starfighter.leaderboard.client; c.online = 1; c._emit('online', 1); });
    await sleep(1200);
    await step(page, 60);
    await page.evaluate(() => { const b = window.starfighter.leaderboard; b._scoreToBeat(b.run); }); // the launch message has passed by now
    await step(page, 10);
    await shot('score-to-beat', 6, 16);
    await step(page, 200);
    await page.evaluate(() => {
      const g = window.starfighter;
      g._damagePlayer = () => {};
      g.leaderboard.showPanel();
    });
    await step(page, 10);
    await shot('leaderboard-panel', 2, 20);
    await page.evaluate(() => {
      const g = window.starfighter;
      g.leaderboard.hidePanel();
      g.score = 4323; g.kills = 8;
      g.leaderboard.onScore(g.score);
      g.leaderboard._lastCalloutAt = -1e9;
      g.leaderboard._tick();
    });
    await step(page, 12);
    await shot('rival-pass', 4, 15);
    await page.evaluate(() => window.starfighter.pause());
    await step(page, 4);
    await sleep(500);
    await shot('pause-screen');
    await page.evaluate(() => {
      const g = window.starfighter;
      g.resume();
      g.score = 36573; g.kills = 22; g.wave = 2;
      g._gameOver();
    });
    await step(page, 180);
    await sleep(1200);
    await shot('gameover-record');

    const plain = await openGame();
    const shotPlain = shooter(plain, dir);
    await plain.click('#btn-start');
    await step(plain, 90);
    await plain.evaluate(() => { const g = window.starfighter; g.score = 5120; g.highScore = g.leaderboard.run.localBestAtStart = 0; g.pause(); g.exitToWebsite(); });
    await sleep(700);
    await shotPlain('pause-exit');
    await plain.close();
  }
};

const BOARD = {
  cadet: [['Jek', 2100, 5, 1]], pilot: [['Biggs', 6200, 15, 2], ['Luke', 5100, 13, 2]], master: [['Hobbie', 3900, 9, 1]],
  ace: [['Leia', 30000, 24, 2], ['John', 11733, 20, 2], ['Mara Jade', 9000, 18, 2], ['Biggs', 7400, 16, 2], ['Porkins', 4100, 11, 1]]
};
const board = (rows) => { const all = rows.map(([name, score, kills, wave]) => ({ name, score, kills, wave })); return { all, week: all, pilots: all.length }; };
async function fakeLeaderboard(page) {
  await page.evaluateOnNewDocument(() => localStorage.setItem('sw_rogue_pilot_name', 'Wedge'));
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const { pathname, host } = new URL(r.url());
    if (host !== 'localhost:8787') return r.continue();
    let data = { boards: Object.fromEntries(Object.entries(BOARD).map(([id, rows]) => [id, board(rows)])), online: 1 };
    if (pathname === '/api/runs') data = { token: 'test' };
    if (pathname === '/api/scores') data = { difficulty: 'ace', score: 36573, best: 36573, rank: 1, pilots: 6, record: true, personalBest: true, board: board([['Wedge', 36573, 22, 2], ...BOARD.ace]) };
    r.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }, body: JSON.stringify(data) });
  });
}

for (const name of only.filter((n) => LESSON_SCENES[n])) {
  const page = name === 'lessons-menu' ? await openGame('quality=high&lb=http://localhost:8787', fakeLeaderboard) : await openGame();
  await LESSON_SCENES[name](page, path.join(outDir, 'lessons'));
  console.log(name, 'done');
  await page.close();
}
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
