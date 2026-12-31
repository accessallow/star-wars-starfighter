# STAR WARS: Rogue Starfighter — Orbital Assault

A browser-playable 3D Star Wars space combat game built with **HTML5**, **Three.js**, **WebGL**, and the **Web Audio API**. Pilot a T-70 X-Wing through shifting planetary sectors, dogfight Imperial TIE squadrons, shatter meteoroid fields, and jump through hyperspace between waves.

**[▶ Play now](https://accessallow.github.io/star-wars-starfighter/play.html)** · **[Showcase site](https://accessallow.github.io/star-wars-starfighter/)** · **[Starfighter Academy (course)](https://accessallow.github.io/star-wars-starfighter/learn/)**

<p align="center">
  <a href="https://accessallow.github.io/star-wars-starfighter/">
    <img src="./assets/gameplay.gif" width="100%" alt="STAR WARS: Rogue Starfighter gameplay — Sculpted T-70 X-Wing dogfight, quad lasers, and explosions" />
  </a>
</p>

## Gameplay Showcase

<table>
  <tr>
    <td width="50%" align="center">
      <a href="https://accessallow.github.io/star-wars-starfighter/">
        <img src="./assets/gameplay.gif" width="100%" alt="T-70 X-Wing Orbital Dogfight" />
      </a>
      <br /><sub><b>Orbital &amp; Atmospheric Dogfight</b> — The X-Wing takes on Vader's Black Squadron high above Theed and Naboo's lake country, one of the full-360° sectors</sub>
    </td>
    <td width="50%" align="center">
      <a href="https://accessallow.github.io/star-wars-starfighter/">
        <img src="./assets/hyperspace_jump.gif" width="100%" alt="Open-Stars Hyperspace Jump" />
      </a>
      <br /><sub><b>Hyperspace Sector Jump</b> — Clear Mon Cala Reef Orbit, turn toward open stars and drop out into the next sector's dogfight</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="https://accessallow.github.io/star-wars-starfighter/">
        <img src="./assets/jedi_blast.gif" width="100%" alt="Jedi Blast Wave Shockwave" />
      </a>
      <br /><sub><b>Jedi Blast Wave (`J`)</b> — Five rings of blue Force energy over the Kessel Maelstrom: TIEs malfunction, then detonate</sub>
    </td>
    <td width="50%" align="center">
      <a href="https://accessallow.github.io/star-wars-starfighter/">
        <img src="./assets/cockpit_assault.gif" width="100%" alt="Cockpit View Dogfight & Torpedo Strike" />
      </a>
      <br /><sub><b>Cockpit View Assault (`C`)</b> — Live instruments, boost runs and proton torpedoes against a bomber wing over the smokestacks and shipyard cranes of Corellia</sub>
    </td>
  </tr>
</table>

---

## Features

- **Four Difficulty Levels**: Pick **Cadet**, **Pilot**, **Ace** or **Jedi Master** on the launch screen. Each level sets TIE aim, damage, hull, fire rate and squadron size, your shield recharge, power-up drops and continues (unlimited on Cadet and Pilot; two on Ace; none on Jedi Master; each continue resets your score to 0), and pays a score multiplier from ×0.75 to ×2.2. Every level keeps its own high score; Pilot is the classic balance. All the numbers live in `src/difficulty.js`.
- **Endless Escalation & Gunboat Bosses**: Squadrons keep getting faster, tougher and sharper-eyed past wave 9 instead of levelling off, grow to 19 ships, and field red-trimmed **elite** TIEs (more hull, better aim, double points). Vader flies every wave from wave 10. Every 5th wave an **Imperial gunboat** circles the fight launching TIE fighters: its hull is shielded until you destroy its four turrets.
- **Squadron Tactics**: Every few seconds the Imperials coordinate a manoeuvre, announced on the HUD: a **pincer** from both sides, a TIE closing on **your six** before overshooting into view, a **bomber attack run** ending in a missile pair, or a **head-on pass** by Vader or an elite. TIEs also jink out of your crosshairs, more often on harder levels.
- **Evasive Manoeuvres & Flares**: Six flight patterns on the number keys: **barrel roll** (`1`), **break turn** (`2`), **Split-S** (`3`), **loop** (`4`), **throttle cut** (`5`) and **weave** (hold `6`), plus **decoy flares** (`H`, a rack per wave). While a manoeuvre runs many TIE bolts become near misses; breaks, Split-S and loops shake every missile lock (a roll shakes close ones); breaks, Split-S, loops and throttle cuts make a TIE on your tail overshoot into your sights; flares pull incoming missiles onto decoys. Each move cools down after use and most cost boost energy; the HUD shows which are ready and suggests one when a missile locks on or a bandit sits on your six. Cooldowns, dodge strength and flare count scale with difficulty.
- **Shared Leaderboards & Live Pilots**: Enter a pilot name on the launch screen and the game calls you *Rebel Pilot <name>* (kept on your device; CLEAR it when someone else flies). Every mission's first game over is ranked on a shared board for its difficulty (score, kills and wave; all-time and this week), with a congratulation for a new record, a top-5 place or a personal best. Hold `L` at any time for the top 5; during a mission the HUD shows how many pilots are flying right now, other pilots' new records arrive as callouts at calm moments, and you see the score to beat at launch and each pilot you pass. The showcase page has a live Hall of Fame. The service is a small Cloudflare Worker in `leaderboard/` (see its README).
- **Galaxy Map in Hyperspace**: During every jump the tactical scanner becomes a galaxy map of all 29 sectors: the one you're leaving in green, the destination in red with a flashing jump line, and the sectors already visited this run in cyan along your route ("sectors charted" count). Hold `Space` during the jump to expand it into a full hologram with every sector named; the first time you do, the jump lasts one extra second so you can take it in.
- **Objective Waves**: **Escort** a Rebel transport through the sector (waves 7, 13, 19…), **defend** a Rebel cruiser from a bomber wing (8, 14, 26…), and **hold the line** for 60 seconds against endless reinforcements and, in space, an asteroid storm (11, 17, 23…). Success pays a mission bonus and refills your shields.
- **Risk & Reward Scoring**: A **kill streak** multiplier grows by ×0.5 every 3 kills up to ×4 and is lost when your hull takes damage; flying with auto-target off adds 25% per kill; clearing a wave quickly and without hull damage earns **speed** and **flawless** bonuses.
- **T-70 X-Wing Flight, Visuals & Camera Modes**: Sculpted T-70 X-Wing with weathered hull plates, split engines that close with the S-foils, framed glass canopy, astromech, exposed machinery, glowing exhaust plumes and wingtip cannons. Supports full 360° aiming and steering with **Auto-Stabilization (`B`)**, **Mouse Pointer Lock (`F`)**, **Chase / Cockpit Camera (`C`)**, and **Fullscreen (`G`)**.
- **Quad Continuous Lasers & Targeting**: Continuous quad wingtip blaster beams with **Auto-Targeting (`T`)**, **Focus Lock (`Z`)**, and target cycling (`Tab`).
- **Stackable Laser Boost Overcharge**: Drops as a glowing blue-white twin-gyro crystal spire with an audio chime. Overcharges lasers to 3× damage with widened lock/hit tolerance, shatters small meteoroids cleanly without blocking targets behind them, sparks heavier blue-white plasma explosions with snappier overcharged blaster audio, outlines the X-Wing in an electric blue glow, and displays a draining battery timer HUD (persists across hyperspace warps; stacks `+3s` up to `10s` max).
- **Proton Torpedoes & Meteoroid Physics**: Auto-recharging locking proton torpedoes (`RMB` / `X` / `R`) destroy small meteoroids on impact and deflect large ones; continuous laser fire also pushes and tumbles meteoroids off course.
- **Jedi Blast Wave (`J`)**: Completing every 5 stages grants 1 charge (accumulating up to `3`). Launches a bright Patronus sky-blue front-hemisphere Force shockwave that radiates outward on the Tactical Scanner, induces 1 second of randomized electrical malfunctions across enemy ships before detonating them, shatters small meteoroids, and jumps to hyperspace 1 second after clearing the sector. Launching it dissolves every enemy bolt and missile in flight, enemies cannot fire again until the next wave, and the X-Wing is invulnerable until that wave begins.
- **Deflector Shields**: While shields are up, shots that reach the X-Wing flare on a shield bubble at the point of impact, with a ripple spreading across it, instead of striking the hull.
- **Cockpit Instruments**: In cockpit view (`C`) you sit in a 3D cockpit and look down the X-Wing's own nose. Two displays in the dashboard show shield, hull, laser energy, speed and boost, and the tactical scanner, torpedoes and evasive manoeuvres; warning lights call out a lock, a missile, low shields and hull damage. The cockpit is lit by the sector's sun and reflects in the canopy, and it jolts when you take hits.
- **Explosions**: Layered blasts with a white-hot flash, a turbulent fireball cooling from yellow through orange to deep red, billowing smoke that lingers, motion-streaked sparks, embers, tumbling debris and a shockwave ring; bombers and Vader's TIE ripple with secondary detonations. Their sound (`assets/audio/explosion.wav`: a crack, a churning distorted roar, a deep rumble, chained secondary bursts, debris crackle and a reverb tail) is varied slightly in pitch each time, played deeper for bigger ships, placed left/right and muffled by distance.
- **Fair Fights**: Only TIEs on your screen can hit you. Ships out of view still fire now and then, but those bolts are near misses that streak past and can't do damage.
- **Weapons Fire**: TIE blaster bolts glow with a white-hot core and fade along their tail, with a muzzle flash when fired, and hits throw glowing streak sparks; proton torpedoes burn with a pulsing core, a rotating starburst corona and a ribbon trail.
- **29 Sectors, Every One Visited Before Any Repeats**: The next sector is always one you've played the fewest times, so every sector comes up once before any comes up twice, and the count is kept on your device across runs: even short runs work through the whole galaxy, and a newly added sector is where you go next.
- **11 Full-360° Sectors**: Painted panoramas that wrap all the way around you, with the sky above them filled in (a star field over space, haze over daylight): *Naboo — Lake Country*, *Felucia — Spore Skies*, *Kashyyyk — Crown of the Giants*, *Dagobah — Over the Mist*, *Mandalore — Storm Front*, *Crait — Red Dust*, *Vandor — Snow Peaks*, *Corellia — Above the Smog Ceiling*, *Corellia — Hidden Base*, *Jedha — Orbital Cataclysm* and *Starkiller Base — Draining the Sun*. Each opens on its best view and lights your ship from the painted sun.
- **18 Painted Sectors (13 Deep Space + 5 Atmospheric Skies)**: Preloaded 16:9 vistas spanning **13 orbital worlds** (*Kessel Maelstrom*, *Endor Binary Orbit*, *Geonosis Ringed Sector*, *Exegol Storm Nebula*, *Kuat Orbital Shipyard*, *Tatooine Binary Suns*, *Kamino Tempest Orbit*, *Coruscant Core Orbit*, *Dathomir Blood Nebula*, *Unknown Regions Ice Belt*, *Peridia Shattered World*, *Mon Cala Reef Orbit*, and *Umbara Shadow Sector*) plus **5 atmospheric planetary dogfights** (*Bespin — Cloud City Sunset*, *Coruscant — Upper Skyways Dusk*, *Scarif — Shield Gate Sky*, *Hoth — Polar Aurora Sky*, and *Mustafar — Volcanic Spire Sky* featuring red stars and distant crimson galaxies). Seamless 360° sky gradients and deep-space fills blend around the frame; between waves, your X-Wing aligns toward open stars or climbs through the upper atmosphere (`BREAKING ATMOSPHERE`) before jumping straight into the next sector's dogfight.
- **Tactical HUD, Graphic Controls & Stage Scaling**: Real-time `X` / `Y` / `Z` coordinate rulers along viewport edges, top heading compass (`HDG`), tactical 3D scanner radar, offscreen target arrows, evasive-manoeuvre readiness chips, visual control cards on the launch and pause screens, kill-streak and objective readouts, short tactical callouts above the reticle, and stage-scaled weapon power against agile flanking/evasive Imperial squadrons.
- **Dynamic Soundtrack & Web Audio SFX**: Synthesized X-wing laser pulses, TIE engine howls that peak as a ship passes you (a different one per TIE type), a cannon sound per TIE type, torpedo launches, multi-layered explosions, hyperspace boom, and background music playback (`assets/star_wars_theme.mp3` or custom uploaded audio).

---

## Controls

| Input | Action |
|---|---|
| **Mouse / Arrow Keys** | Aim & steer 360° |
| **A / D** | Turn left / right |
| **W / S** | Throttle up / brake |
| **Shift** | Afterburner boost |
| **LMB / Space** | Fire quad lasers |
| **RMB / X / R** | Fire proton torpedo |
| **J** | Launch Jedi Blast Wave (earned every 5 stages, max 3) |
| **1** | Barrel roll (sideways corkscrew; bolts miss) |
| **2** | Break turn (hard 90° afterburner turn; breaks missile locks) |
| **3** | Split-S (roll and dive; reverses your heading) |
| **4** | Loop (your chaser overshoots into your sights) |
| **5** | Throttle cut (brake, then burn; chasers fly past) |
| **6** (hold) | Weave (jink while held; drains boost) |
| **H** | Decoy flares (pull incoming missiles away) |
| **Space** (hold, during a hyperspace jump) | Expand the galaxy map into a hologram |
| **L** (hold) | Leaderboard: top 5 for your level, all-time and this week |
| **Z** | Hold to focus locked target |
| **Tab** | Cycle enemy target |
| **T** | Toggle Auto-Target |
| **B** | Toggle Auto-Stabilization |
| **C** | Switch camera (Chase / Cockpit) |
| **F** | Toggle Mouse Lock |
| **G** | Toggle Fullscreen |
| **M / N** | Toggle SFX / Music |
| **P / Esc** | Pause / Resume |

---

## Performance & Low-End Devices

The game picks a **graphics quality tier** automatically (`HIGH` / `MEDIUM` / `LOW`) from the GPU, CPU cores and memory, and keeps adjusting the render resolution if frames stay slow (changes are applied at calm moments such as a hyperspace jump).

- **Change it:** the `QUALITY` button on the launch screen (saved in the browser), or add `?quality=low|medium|high` to the URL.
- **Performance overlay:** press **`` ` ``** (backquote) in flight, or open the page with `?perf`, to see FPS, frame time, draw calls, triangles, GPU memory objects, particles and the current pixel ratio.
- **LOW** turns off MSAA and dynamic point lights, caps the pixel ratio at 1.0, halves particle counts, throttles the radar and menu redraws, and removes CSS blur and drop shadows.

Under the hood:
- Lights are a fixed budget, created once, so shaders never recompile mid-fight.
- Every shader is compiled on the menu screen.
- Explosions, sparks and debris are pooled and instanced.
- Ships share merged geometry, and asteroids are instanced.
- Only the current and next sector backdrops are kept on the GPU, and at most four stay decoded in memory.
- Backdrops are decoded and flipped off the main thread (`createImageBitmap`), so uploading one is a straight copy.
- The HUD, music and first sector backdrop are prepared while the menu is idle, so pressing LAUNCH doesn't stall.
- The coordinate and heading tapes are drawn once onto long ruler canvases and slid with CSS transforms, so flying redraws nothing; ship markers, arrows and chips touch the page only when a value changes; enemy bolts are recycled from a free list.
- The GPU name is remembered between visits, so the quality tier is picked without opening a second WebGL context.
- The sky's procedural noise (nebula clouds, atmospheric cloud wisps and aurora rays) only depends on direction, so it is pre-baked into two small textures in `assets/sky/` instead of being compiled and evaluated on the player's GPU, and the nebula is drawn in the same full-screen pass as the backdrop. To regenerate the textures, open `tools/bake-sky-noise.html` through the dev server, then run `node tools/optimize-png.mjs assets/sky/*.png`.
- The HUD status bars animate with compositor transforms, not widths, so they no longer re-run page layout every frame.

`vendor/three/three.module.min.js` is a minified single-file build of the vendored three.js. Rebuild it with `npm install && npm run build:three` after updating three.js.

---

## Project Structure

```text
star-wars-starfighter/
├── index.html          # Showcase landing page (reels, sector atlas, gallery, links); Play opens play.html
├── play.html           # The game: entry HTML, importmap, HUD, and overlays
├── simulator.html      # World simulator & builder (sector tuning sandbox)
├── site/               # Showcase CSS/JS and media (animated WebP reels, stills)
├── learn/              # Starfighter Academy: interactive course about this codebase
├── leaderboard/        # Cloudflare Worker + D1 + Durable Object behind the shared leaderboards
├── styles.css          # HUD, reticle, battery indicator, and menu styling
├── server.py           # Local no-cache Python HTTP dev server
├── package.json        # Three.js dependency metadata
├── tools/
│   ├── build-three.mjs # Builds the minified single-file three.js bundle
│   ├── galaxy-map.html # Renders the spiral-galaxy picture behind the galaxy map (assets/galaxy-map.webp)
│   └── publish/        # Gameplay capture + GIF/WebP encoding for the showcase and READMEs
├── vendor/
│   └── three/          # Self-contained ES module build for static hosting (+ minified bundle)
├── assets/
│   ├── backgrounds/    # 18 painted 16:9 space & atmospheric backdrop textures
│   ├── panoramas/      # 11 painted 4:1 panoramas wrapped 360° (src/panorama-sectors.js)
│   ├── gameplay.gif
│   ├── hyperspace_jump.gif
│   ├── jedi_blast.gif
│   ├── cockpit_assault.gif
│   └── star_wars_theme.mp3
└── src/
    ├── main.js         # Bootstrap and menu/button event wiring
    ├── game.js         # Core loop, flight, weapons, waves, bosses, squadron tactics, objectives, hyperspace
    ├── difficulty.js   # Difficulty levels (Cadet / Pilot / Ace / Jedi Master) and per-level high scores
    ├── maneuvers.js    # Evasive manoeuvres (roll, break, Split-S, loop, throttle cut, weave) and decoy flares
    ├── galaxy-map.js   # Galaxy map shown during hyperspace jumps (scanner view; hold Space for the hologram)
    ├── leaderboard.js  # Leaderboard client (boards, run tokens, submissions, live socket) and the pilot name
    ├── leaderboard-ui.js     # Pilot name field, hold-L board, game-over results, live callouts and rivalry
    ├── leaderboard-config.js # The leaderboard API's address (empty = leaderboards off)
    ├── models.js       # Hands out the ships (shared copies, near/far TIEs), power-ups, galaxies, sky domes
    ├── ship-kit.js     # Modelling kit: lofted hulls, painted hull plates, small machinery
    ├── ship-designs.js # X-Wing, Imperial gunboats, Rebel transport and cruisers
    ├── tie-designs.js  # TIE fighter, interceptor, bomber and Vader's TIE
    ├── exhaust.js      # Engine exhaust plumes
    ├── environment.js  # Space skybox, planetary sectors, asteroid fields, which sector comes next
    ├── panorama-sectors.js # The 11 full-360° sectors (painting, colours, hero view, sun)
    ├── hud.js          # Tactical radar, target brackets, X/Y/Z coordinate rulers
    ├── target-markers.js # Health bars, names, focus corners and arrows for the ships in view
    ├── cockpit.js      # 3D cockpit: nose, canopy frame, dashboard, warning lights, reflections
    ├── cockpit-displays.js # The two dashboard displays, drawn on canvases
    ├── fx.js           # Pooled/instanced VFX (particles, debris, explosions), light pool, mesh merging
    ├── quality.js      # Quality tiers, low-end detection, adaptive resolution
    ├── tie-sounds.js   # TIE engine and cannon sounds, computed in a worker (tie-sounds-worker.js)
    └── audio.js        # Web Audio API sound effects & soundtrack playback
```

---

## Running Locally

Because the game uses native ES modules, serve the directory over HTTP rather than opening `play.html` via `file://`:

```bash
python server.py 8123
```

Then open [http://localhost:8123/play.html](http://localhost:8123/play.html) to play, or [http://localhost:8123](http://localhost:8123) for the showcase page.

---

## Publishing Updates to GitHub & GitHub Pages

GitHub Pages is configured to serve directly from the `main` branch root (`/`). To publish future updates:

```bash
git add .
git commit -m "Describe your update"
git push origin main
```

GitHub Pages automatically rebuilds and updates `https://accessallow.github.io/star-wars-starfighter/` shortly after each push to `main`.

To refresh the gameplay GIFs, the showcase reels and stills, see [tools/publish/README.md](tools/publish/README.md) (`npm run publish:capture`, then `npm run publish:encode`).
