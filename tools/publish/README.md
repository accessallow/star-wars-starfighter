# Publishing

"Publishing" means refreshing everything people see of the game outside the game itself:

1. **New gameplay footage**: README GIFs in `assets/*.gif`, plus the reels and stills used by the showcase page in `site/media/`.
2. **The showcase site**: `index.html` + `site/` (the landing page at https://accessallow.github.io/star-wars-starfighter/). Its Play buttons open the game, `play.html`. The docs link goes to the course in `learn/`.
3. **Hosting**: GitHub Pages serves `main` from the repository root, so pushing to `main` deploys all of it.
4. **The GitHub profile** (`accessallow/accessallow`, README) shows the four GIFs straight from this repo's `assets/` folder.
5. **The portfolio** (`accessallow/accessallow.github.io`, `index.html`) features the game with a poster image and links.

## 1. Capture footage

```bash
npm install                       # once: puppeteer-core, gifenc, sharp (dev dependencies)
python server.py 8123             # in another terminal
npm run publish:capture           # ~3 minutes; frames go to tools/publish/.frames/ (git-ignored)
```

`capture.mjs` drives real Chrome (headless, GPU on). It replaces `performance.now` and `requestAnimationFrame` with a virtual clock, so every frame is exactly 1/60 s of game time apart, however slowly the machine renders or screenshots. Each clip records 1 frame in 4 (15 fps).

Scenes (edit `SCENES` in `capture.mjs` to change them):

| Scene | What it shows |
| --- | --- |
| `gameplay` | Chase cam over Naboo (360°) against Vader's Black Squadron: focus lock, lasers, boost, a torpedo |
| `hyperspace_jump` | Wave cleared over Mon Cala, jump, drop-out in a random 360° sector |
| `jedi_blast` | Jedi Blast Wave over Kessel |
| `cockpit_assault` | Cockpit view over Corellia's shipyards (360°): instruments, boost, torpedoes |
| `stills` | Title screen, then HUD-free shots in eleven sectors, one cockpit shot and a second angle on three sectors, 5 frames each |
| `lessons-fight`, `lessons-sky`, `lessons-menu` | Pictures for the course (`learn/img/`), written to `.frames/lessons/<picture>-<n>.png`. Recorded only when named. `lessons-menu` answers leaderboard requests itself with made-up pilots. Pick the best frame of each and convert it to WebP by hand |

Every capture starts as a browser that has already flown the 16:9 sectors (`FLAT_SECTOR_IDS`), so the game's
least-visited-first sector order sends each hyperspace jump to a 360° sector.

During capture the player only takes shield hits (no damage), and `noJump` scenes stay in the fight instead of jumping when the sector is cleared.

Re-run one scene with `node tools/publish/capture.mjs http://localhost:8123/play.html tools/publish/.frames jedi_blast`.

The game uses `Math.random`, so each run differs. Before encoding, look through the frames, for example `tools/publish/.frames/stills/`, and update `stills.json` to pick the best stills. A run's frames can be weaker than the ones already published: then encode only the clips you want (`node tools/publish/encode.mjs tools/publish/.frames gameplay cockpit_assault`) and convert just the new stills, so the good published files stay.

The atlas thumbnails of the 360° sectors (`site/media/pano-<id>.webp`, a 16:9 crop around each one's hero view) come from `node tools/publish/pano-thumbs.mjs`. Re-run it after adding or replacing a panorama.

## 2. Encode

```bash
npm run publish:encode
```

This writes `assets/<clip>.gif`, `site/media/<clip>.webp`, `site/media/<clip>-poster.webp`, `site/media/still-*.webp` and `site/media/og-card.jpg`.

Keep each GIF around 5 MB or less, so it loads in READMEs. `GIF_SIZE` in `encode.mjs` sets the size per clip.

## 3. Check and push

```bash
python server.py 8123             # open http://localhost:8123/ and click through: Play, Academy, lightbox, mobile width
git add -A && git commit && git push origin main
```

If the game's HTML moved or changed, rebuild the course too: `cd learn/_build && python build.py`. Its code links point at the current commit, so rebuild after committing the game change, then commit the course.

## 4. Profile and portfolio

- **Profile README**: the GIFs are loaded from `raw.githubusercontent.com/.../main/assets/<clip>.gif?v=N`. Bump `?v=N` so GitHub's image cache fetches the new files. Update the captions if the scenes changed.
- **Portfolio**: the featured-project card uses `site/media/still-*.webp` and `<clip>.webp` from the live site. Update the copy there when features change.
