# Authoring guide: Starfighter Academy course

The course teaches a beginner game developer how THEIR game works. The game lives at
`C:\Code\star-wars-starfighter` (branch `perf/low-end-optimizations`, commit be20648). It is a browser
space shooter: plain ES modules + Three.js r187, no framework. Entry points: `play.html` -> `src/main.js`
-> `StarfighterGame` in `src/game.js`; and `simulator.html` -> `src/sim-main.js` -> `WorldSimulator`
(`src/simulator.js`) + `WorldBuilder` (`src/world-builder.js`).

**NEVER modify anything in `C:\Code\star-wars-starfighter` except by running `build.py` (which writes `learn/`).**
Write only your own files in this course folder: `pages/<slug>.html` and `parts/<slug>.*`.

## Files you produce per page (slug = e.g. `06-enemies-and-ai`)
1. `pages/<slug>.html`: the lesson body (an HTML fragment, see below).
2. `parts/<slug>.quiz.html`: 5–7 multiple-choice questions (format below).
3. `parts/<slug>.exercises.html`: 2–4 exercises that modify THEIR game (mix of easy/medium/hard).
4. `parts/<slug>.glossary.json`: terms your lesson introduces.

Build and check: `cd <course folder> && python build.py <slug> [<slug> ...]`. It writes `learn/<slug>.html` in the game
repo and prints every unresolved code anchor, broken link or missing glossary id. **Fix until it prints no problems.**
Other pages may not exist yet; that's fine (only links to them would fail: link only to existing slugs below).

## Page fragment format
```html
<!--
title: Enemies & AI
subtitle: One-sentence promise of what the reader will understand.
minutes: 35
-->
<h2>What this system does</h2>
<p>...</p>
```
- Use `<h2>` for sections (they become the "On this page" table of contents) and `<h3>` for sub-sections. No `<h1>`.
- Plain HTML only. Inline `<script>` is allowed for visualisations (wrap in an IIFE, no globals, no external libs).
- Valid slugs for links (`href="<slug>.html"` or `href="<slug>.html#section-id"`): index, 00-big-picture,
  01-web-and-js-foundations, 02-threejs-fundamentals, 3d-math-primer, 03-game-loop, 04-player-flight-and-camera,
  05-input-and-controls, 06-enemies-and-ai, 07-weapons-and-collisions, 08-procedural-models, 09-environment-and-sky,
  10-visual-effects, 11-hud-and-cockpit, 12-audio, 13-game-flow-and-levels, 14-performance, 15-world-simulator, 16-leaderboards,
  exercises, quizzes, glossary, next-steps. Heading ids are auto-generated from heading text (lowercase, non-alphanumerics -> '-').
  Avoid `#anchors` into other people's pages (their headings may change); link to the page itself.

## Real code from the game (ALWAYS use these, never paste code by hand)
Line numbers are resolved at build time from the real files, so they are always exact.
- `{{code:src/game.js|symbol=_damagePlayer}}`: a whole function/method/class (`symbol=` matches `name(`... `{`, `function name(`, `class name`, `const name =`).
- `{{code:src/game.js|symbol=_animate|max=45}}`: the first 45 lines only (adds "continues to line N").
- `{{code:src/game.js|find=const dt = Math.min|before=3|after=10}}`: the lines around the FIRST line containing that exact text
  (add `|nth=2` for the second match). The text must be a literal substring of one line (no `|` or `}` in it).
- Options: `|hl=text one;text two` highlights lines containing those texts; `|title=Short caption`.
- Keep blocks focused: usually 5–40 lines. Prefer `find=` with distinctive text over long `symbol=` dumps.
- Inline reference chip: `{{ref:src/game.js|symbol=_spawnWave}}` -> `src/game.js:1044` (a link that opens VS Code at that line).
  `{{ref:src/fx.js|find=class BillboardBatch}}` also works.
- Line badge for walkthroughs: `{{ln:src/game.js|find=const dt = Math.min}}` -> `L1163`. Hovering it highlights that line in any code block on the page.

Annotated walkthrough pattern:
```html
{{code:src/game.js|find=_fireEnemyLaser(enemy) {|after=24|hl=project(this.camera)}}
<ol class="annot">
  <li>{{ln:src/game.js|find=_fireEnemyLaser(enemy) {}} <b>Entry.</b> Called by the AI when its fire timer runs out…</li>
  <li>{{ln:src/game.js|find=const onScreen = this._isOnScreen}} <b>Fairness check.</b> …</li>
</ol>
```
Explain line by line where it matters (not every line). Never write raw line numbers in prose; use `{{ref}}`/`{{ln}}`.

## Teaching components
Callouts (label text is added automatically):
```html
<aside class="callout key"><p>Key idea text…</p></aside>       <!-- also: warn, try, why, bug, analogy, alt, note -->
```
- `key` Key idea · `warn` Watch out · `try` Try it (a concrete experiment in THEIR game, e.g. "change 46 to 90 in …")
- `why` Why it's done this way · `alt` Alternatives & trade-offs · `bug` Weak spot / possible bug (be honest!)
- `analogy` Analogy · `note` Note

Game screenshots live in `learn/img/*.webp` (1280x720, WebP q80, about 50 KB each). Use them wherever a picture of the game makes the code
concrete, with a caption that ties what you see to the code:
```html
<figure class="shot"><img src="img/loop.webp" alt="What the picture shows" loading="lazy" width="1280" height="720"><figcaption>…</figcaption></figure>
```
`class="shot small"` for crops (centred, max 560 px), `class="shot pair"` with two `<img>` for side-by-side comparisons. The capture recipe
(puppeteer, a mission that can't be lost, leaderboard shots against a local `wrangler dev` with test pilots, never the live server) is in the
history below.

Diagrams: Mermaid (rendered from CDN, re-themed for light/dark) or inline SVG.
```html
<figure class="diagram"><pre class="mermaid">
flowchart LR
  A[Input] --> B[_updatePlayer]
  B --> C["Camera (chase/cockpit)"]
</pre><figcaption>What talks to what.</figcaption></figure>
```
Mermaid tips: quote labels containing parentheses, slashes or dots: `B["_updatePlayer(dt)"]`. Keep diagrams small (≤ 15 nodes).
Sequence diagrams (`sequenceDiagram`) and state diagrams (`stateDiagram-v2`) work too.

Hand-written example code (not from the game, e.g. a simplified version or a solution):
```html
<pre class="code" data-lang="js" data-title="Simplified">
const x = 1; // escape &lt; and &gt; and &amp; inside!
</pre>
```

Live, editable Three.js demo (runs in a sandboxed iframe, Three.js r187 from CDN; `three/addons/...` works, e.g. OrbitControls):
```html
<div class="demo" data-title="Spinning cube" data-height="300"><textarea class="demo-code" spellcheck="false">
import * as THREE from 'three';
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 100);
camera.position.z = 4;
const cube = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshNormalMaterial());
scene.add(cube);
renderer.setAnimationLoop((t) => { cube.rotation.y = t / 1000; renderer.render(scene, camera); });
</textarea></div>
```
Inside the textarea escape `<` as `&lt;` and `&` as `&amp;` (it is HTML). Keep demos short (< 60 lines), self-contained,
mirroring the game's real technique (same Three.js calls / numbers where possible). Use `innerWidth/innerHeight` of the iframe.

Canvas visualisation (no Three.js needed, e.g. a timeline, a 2D top-down AI sim, a graph):
```html
<div class="viz" id="my-viz">
  <canvas width="800" height="260"></canvas>
  <div class="controls"><label>Speed <input type="range" min="0" max="2" step="0.1" value="1"><output>1</output></label><button>Reset</button></div>
</div>
<script>(function(){ const root=document.getElementById('my-viz'); const c=root.querySelector('canvas'); const ctx=c.getContext('2d');
  const col=(v)=>Academy.css(v); // theme colours: --text --muted --accent --accent-2 --border --panel --code-bg --try --bug
  /* draw with requestAnimationFrame; re-read colours each frame so dark/light switching works */ })();</script>
```
Glossary links in prose: `<a class="term" href="glossary.html#delta-time">delta time</a>`: the id must exist in some
`parts/*.glossary.json`. Shared ids already defined (you may link to these): see `parts/00-big-picture.glossary.json`
and `parts/03-game-loop.glossary.json`. For new terms, define them in YOUR glossary file and link to those.

## Quiz format (`parts/<slug>.quiz.html`)
```html
<div class="quiz-q" data-correct="1">
  <p class="prompt">Why does `_animate` clamp dt to 0.05?</p>
  <ul class="choices"><li>Choice A</li><li>Correct choice B</li><li>Choice C</li><li>Choice D</li></ul>
  <div class="explain">Explanation shown after answering (why B is right, why the tempting wrong ones are wrong).</div>
</div>
```
`data-correct` is the 0-based index. Vary the position of the right answer. Questions must be answerable from your lesson.

## Exercise format (`parts/<slug>.exercises.html`)
```html
<article class="exercise" data-level="easy">
  <h3>Make the X-Wing faster</h3>
  <p>Goal… Where: {{ref:src/game.js|find=this.cruiseSpeed = 46}}</p>
  <details class="hint"><summary>Hint 1</summary><p>…</p></details>
  <details class="hint"><summary>Hint 2</summary><p>…</p></details>
  <details class="solution"><summary>Show solution</summary><p>…</p><pre class="code" data-lang="js">…</pre><p>How to verify…</p></details>
</article>
```
Levels: `easy` (change a value / one line), `medium` (new behaviour in one system), `hard` (new feature across systems).
Exercises must target THEIR code with real file references and must be doable (check the code you reference).

## Glossary format (`parts/<slug>.glossary.json`)
```json
[{"term": "Delta time (dt)", "id": "delta-time", "def": "Seconds elapsed since the previous frame…", "lesson": "03-game-loop", "anchor": ""}]
```
- `id`: lowercase-hyphenated, stable. If the same id appears in several files, the first definition wins and all lessons are listed.
- `def` may contain simple HTML (`<code>`). 1–3 sentences, beginner-friendly.

## Content requirements for a system deep-dive lesson
1. **What it does**, in plain language, with an analogy (`callout analogy`).
2. **How it connects**: a diagram of the system and its neighbours (other systems/files/functions).
3. **Annotated code walkthroughs**: real snippets via `{{code:…}}` + `<ol class="annot">` explanations. The heart of the lesson.
4. **Why it's done this way** (`callout why`) + **alternatives & trade-offs** (`callout alt`).
5. **Pitfalls & weak spots** (`callout bug`/`warn`): be honest about bugs, magic numbers, duplication with the
   simulator, god-class size, frame-rate dependence, etc. Verify claims by reading the code.
6. **A live demo or interactive visualisation** (Three.js demo or canvas viz) where it helps understanding.
7. Explain jargon on first use (and link the glossary term). Assume the reader can read JS but is new to game dev and 3D.
8. Length: roughly 2,500–4,500 words, 4–10 code blocks. Write in clear, warm, direct English; short paragraphs; use lists/tables.
9. End with a short "Recap" section and a "Where to look next" pointer to related lessons.

## Facts worth knowing (history of this codebase)
The code was AI-generated ("vibe coded"), then given a performance pass (commits 9c162ce…be20648). Things changed by that pass, which
you may mention as "why it's done this way": quality tiers (`src/quality.js`), a fixed light pool (lights never added/removed ->
no shader recompiles), instanced particles/debris/enemy lasers/asteroids, merged static meshes, shader pre-compilation with
`renderer.compileAsync`, frame-rate-independent chase camera (`1 - Math.exp(-30 * dt)`), pre-baked sky noise textures, pooled
torpedoes/missiles, HUD warm-up under the menu, enemy lasers fixed (the original stored a shared scratch vector `this._tmpVec`
as every bolt's velocity, so bolts veered randomly; now `dir.clone()`), two enemy-laser balance knobs (aim scatter, damage per
bolt; once constants, now per difficulty level), the "only on-screen TIEs can hit you" fairness rule, Jedi wave clears enemy fire + invulnerability, shield
impact bubble, cockpit view (first an SVG overlay, now 3D), explosion sound from `assets/audio/explosion.wav`, X-Wing death blast before game over.

A later "difficulty" change (commit 2a4c794) added: difficulty levels in `src/difficulty.js` (CADET / PILOT / ACE / JEDI MASTER, read
as `this.diff.*`; PILOT is the original balance; per-level high scores through guarded `readHighScore`/`writeHighScore`); `_planWave` +
`_waveScaling` + `_addEnemy` replacing the old monolithic `_spawnWave` (scaling keeps climbing past wave 9 via an "effective wave"
`rw`; elite TIEs); a gunboat boss every 5th wave (`_spawnGunboat`, turrets as separate enemies kept on mounts, shield in
`_damageEnemy`, the single damage entry point); squadron tactics (`_updateSquadTactics` / `_tacticSteer`) and defensive jinks; kill
streak / manual-flying / speed / flawless scoring (`_scoreKill`, `_awardWaveBonus`); HUD callouts; and objective waves (escort,
defend, survive: `_setupObjective`, `_updateObjective`, `_resolveObjective`, `this.friendlies`).

After that: gunboat fixes (turrets could not be hit through the hull sphere, so beams/torpedoes now test turrets first; hull contact is a
capsule with a 1 s damage cooldown and a glancing deflection, `_gunboatContact`, because the old sphere re-hit every 2-3 frames; the
gunboat is scaled by `GUNBOAT_SCALE` = 0.72 via `scaleTemplate`), a rebuilt faceted Rebel cruiser (`createRebelCruiser`, flat-shaded
prism hull), the launch screen's controls guide cloned into the pause screen, and the **evasive manoeuvres** (`src/maneuvers.js`,
`ManeuverSystem`: keys 1-6 + H flares; loop/Split-S own the orientation as a quaternion and hand it back via `_finish`; near misses via
`evadeChance` in `_fireEnemyLaser`; missiles `lost`/`decoy`; TIE `overshootTimer`/`overshootDir`; knobs `maneuverCooldown`, `evadeMult`,
`flares`). Same round of performance work: coordinate tapes are pre-drawn rulers moved by CSS transform (`_layoutCoordStrip`,
`_drawCoordRuler`), brackets/arrows/chips write the DOM only on change, enemy bolts are recycled (`_newLaser`, `_laserFree`, so
`dir.clone()` became `l.vel.copy(dir)`), hot `for...of` loops became indexed loops (`astIdx`, `eIdx`, `tpIdx`...). Measured GC: ~0.75 ms/s.
Then the **galaxy map** (`src/galaxy-map.js`, `GalaxyMap`): scanner view during every jump, hologram while SPACE is held (fresh keydown
only), +1 s at the 0.70 hold point on first open (`_extendWarpForMap`, `warpExtraHold`) with the jump sound stretched by
`SoundEngine.extendHyperspaceJump` (event-lane automation); from/to from `env.getCurrentThemeIndex()` / `getQueuedThemeIndex()`, visits
in `visitedSectors`; picture `assets/galaxy-map.webp` from `tools/galaxy-map.html`; built before ignition and prewarmed under the menu.
Then **Lesson 16, Leaderboards & the Server** (`pages/16-leaderboards.html`): the Cloudflare Worker in `leaderboard/` (run tokens signed with
HMAC, `implausible()`, window-function ranking in `boardFor`, edge cache, the `Lobby` Durable Object with hibernating WebSockets) and the client
(`src/leaderboard.js`, `src/leaderboard-ui.js`, `site/hall-of-fame.js`). Lessons 05 and 12 gained the typing guard (`isTypingTarget`), hold-L
and the remembered music switch (`setMusicMuted`). 35 screenshots were added across lessons 00-16 (`learn/img/`).

Then a **redesign round** (commits 21dad1b, ac07d11): detailed ships built with a small kit (`src/ship-kit.js`: `loft`, `plating`, `builder`,
`bake`) in `src/ship-designs.js` (T-70 X-Wing; two gunboat and two cruiser designs picked at random; GR-75 transport), `src/tie-designs.js`
and `src/exhaust.js`, with `models.js` as the front desk (`instantiateShip`, near/far TIEs in a `THREE.LOD`); ships built one by one under
the menu (`_prepareShips`); TIE cannons and fly-bys computed in a worker (`src/tie-sounds.js`); the automatic U-turn at the edge of the
combat zone (`_updateArenaEdge`), last-pressed-wins steering (`_heldAxis`); the **3D cockpit** (`src/cockpit.js`, `src/cockpit-displays.js`:
own scene and camera, drawn by `_render` over the picture; no target computer, head movement, glass cracks or damage effects, by
decision); no camera shake during hyperspace. Lessons 01, 02, 04, 05, 08, 11, 12 and 14 were updated to match.
