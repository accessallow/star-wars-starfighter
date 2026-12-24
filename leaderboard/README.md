# Leaderboard service

The shared leaderboards behind Rogue Starfighter: a Cloudflare Worker (`src/worker.js`) with a D1 (SQLite) database for
scores and one Durable Object ("the lobby") for live presence. GitHub Pages only serves static files, so this runs on
Cloudflare's free tier instead; the game and the showcase page call it from the browser.

| Endpoint | What it does |
| --- | --- |
| `POST /api/runs {difficulty}` | Starts a run: returns a signed token holding a run id, the level and the server's start time |
| `POST /api/scores {token, name, score, kills, wave}` | Submits a run's first game over; returns rank, record flags and the fresh board |
| `GET /api/boards?top=N` | All-time and weekly (since Monday 00:00 UTC) top N per level, each pilot's best run only, plus the live pilot count. Edge-cached for 15 s |
| `GET /api/live?role=pilot\|watch` | WebSocket: `{type:'online', pilots}` when the count changes, `{type:'record', name, difficulty, score, period}` on a new #1. Games in a mission connect as `pilot` (counted), menus and the website as `watch` |

## Rules it enforces

- **One score per run.** The token is signed with `RUN_SECRET` and its run id is unique in the database.
- **Plausible scores only.** The run time is measured by the server (token start to submission), and score, kills and
  wave are checked against it and against the game's scoring rules (`implausible()` in the worker). This stops casual
  cheating; it can't stop a determined one, because the game is open source.
- **Names**: 1 to 15 characters, letters, digits, space, `.`, `_`, `-`, with a small profanity filter. Boards list each
  name once (its best run), case-insensitive.
- **Rate limits** per device (a salted hash of the IP address): 120 runs and 40 submissions an hour.
- **CORS**: only the origins in `ALLOWED_ORIGINS` (`wrangler.toml`) can call it from a browser.

## Run it locally

```bash
cd leaderboard
npm install
echo "RUN_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")" > .dev.vars
npm run db:init:local
npm run dev                                   # http://localhost:8787
```

Then open the game with `?lb=http://localhost:8787` (for example `http://localhost:8123/play.html?lb=http://localhost:8787`)
and the showcase the same way. `.dev.vars` and `.wrangler/` are git-ignored.

## Deploy (once)

```bash
cd leaderboard
npx wrangler login                            # opens a browser: sign in to your Cloudflare account
npx wrangler d1 create starfighter-leaderboard   # paste the printed database_id into wrangler.toml
npm run db:init:remote
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))" | npx wrangler secret put RUN_SECRET
npm run deploy                                # prints https://starfighter-leaderboard.<your-subdomain>.workers.dev
```

Put that URL in `src/leaderboard-config.js` (`LEADERBOARD_API`) and push the game. Later deploys are just `npm run deploy`.
Changing `RUN_SECRET` only invalidates runs in progress.

## Moderation

Hide a row (it disappears from every board; nothing is deleted):

```bash
npx wrangler d1 execute starfighter-leaderboard --remote --command "SELECT id, name, difficulty, score, kills, wave, duration_s, datetime(created_at/1000,'unixepoch') FROM scores ORDER BY id DESC LIMIT 20"
npx wrangler d1 execute starfighter-leaderboard --remote --command "UPDATE scores SET hidden = 1 WHERE id = 123"
```

Boards are cached for 15 seconds, so a hidden row can show briefly after the change.
