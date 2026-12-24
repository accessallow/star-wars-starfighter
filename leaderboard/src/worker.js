/**
 * Rogue Starfighter leaderboard API (Cloudflare Worker + D1 + one Durable Object).
 *
 *   POST /api/runs     {difficulty}                        -> {token}       a signed "run started" ticket
 *   POST /api/scores   {token, name, score, kills, wave}   -> result        submit a run's first game over
 *   GET  /api/boards?top=N                                  -> boards        all-time and weekly top N, per level
 *   GET  /api/live?role=pilot|watch   (WebSocket)           -> live events   pilots-in-flight count, new records
 *
 * Anti-cheat is best effort (the game is open source, so any score can be forged): runs need a server-signed
 * token whose start time the server trusts, each token scores once, scores must be plausible for the kills,
 * wave and time, names are filtered, and each device is rate-limited. Bad rows can be hidden (README).
 */

const DIFFICULTIES = ['cadet', 'pilot', 'ace', 'master'];
const SCORE_MULT = { cadet: 0.75, pilot: 1, ace: 1.5, master: 2.2 };
const NAME_RE = /^[A-Za-z0-9 ._-]{1,15}$/;
const MAX_TOP = 25;
const BOARDS_CACHE_S = 15;
const LIMITS = { run: 120, score: 40 }; // per device per hour
// A short blocklist, matched after folding look-alike characters (0->o, 1->i, 4->a, ...) and dropping separators
const BLOCKED = ['fuck', 'shit', 'cunt', 'nigg', 'fag', 'bitch', 'whore', 'slut', 'rape', 'nazi', 'hitler', 'dick', 'cock', 'pussy', 'asshole', 'bastard', 'retard', 'penis', 'vagina', 'porn'];

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      if (url.pathname === '/api/live') return liveSocket(request, env, url);
      if (url.pathname === '/api/boards' && request.method === 'GET') return withCors(await getBoards(request, env, ctx, url), cors);
      if (url.pathname === '/api/runs' && request.method === 'POST') return withCors(await startRun(request, env), cors);
      if (url.pathname === '/api/scores' && request.method === 'POST') return withCors(await submitScore(request, env, ctx), cors);
      if (url.pathname === '/' || url.pathname === '/api') return withCors(json({ ok: true, service: 'starfighter-leaderboard' }), cors);
      return withCors(json({ error: 'not_found' }, 404), cors);
    } catch (err) {
      console.error(err);
      return withCors(json({ error: 'server_error' }, 500), cors);
    }
  }
};

// ---------------------------------------------------------------- runs and scores

async function startRun(request, env) {
  const body = await readJson(request);
  const difficulty = String(body.difficulty || '');
  if (!DIFFICULTIES.includes(difficulty)) return json({ error: 'bad_difficulty' }, 400);
  const ipHash = await deviceHash(request, env);
  if (!(await allow(env, ipHash, 'run'))) return json({ error: 'rate_limited' }, 429);
  const payload = { r: crypto.randomUUID(), d: difficulty, t: Date.now() };
  return json({ token: await sign(payload, env) });
}

async function submitScore(request, env, ctx) {
  const body = await readJson(request);
  const run = await verify(String(body.token || ''), env);
  if (!run) return json({ error: 'bad_token' }, 400);
  const name = cleanName(body.name);
  if (!name) return json({ error: 'bad_name' }, 400);
  if (isBlocked(name)) return json({ error: 'name_not_allowed' }, 400);
  const score = Math.floor(Number(body.score));
  const kills = Math.floor(Number(body.kills));
  const wave = Math.floor(Number(body.wave));
  const now = Date.now();
  const durationS = Math.floor((now - run.t) / 1000);
  const why = implausible(run.d, score, kills, wave, durationS);
  if (why) return json({ error: 'implausible', reason: why }, 422);
  const ipHash = await deviceHash(request, env);
  if (!(await allow(env, ipHash, 'score'))) return json({ error: 'rate_limited' }, 429);

  const nameKey = name.toLowerCase();
  const weekStart = startOfWeek(now);
  // standings before this run: the pilot's previous best and the current #1 (all-time and this week)
  const [prev, topAll, topWeek] = await env.DB.batch([
    env.DB.prepare('SELECT MAX(score) AS s FROM scores WHERE difficulty = ?1 AND hidden = 0 AND name_key = ?2').bind(run.d, nameKey),
    env.DB.prepare('SELECT MAX(score) AS s FROM scores WHERE difficulty = ?1 AND hidden = 0').bind(run.d),
    env.DB.prepare('SELECT MAX(score) AS s FROM scores WHERE difficulty = ?1 AND hidden = 0 AND created_at >= ?2').bind(run.d, weekStart)
  ]);
  const prevBest = prev.results[0].s;
  const prevTop = topAll.results[0].s;
  const prevWeekTop = topWeek.results[0].s;

  try {
    await env.DB.prepare(
      'INSERT INTO scores (run_id, name, name_key, difficulty, score, kills, wave, duration_s, created_at, ip_hash) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)'
    ).bind(run.r, name, nameKey, run.d, score, kills, wave, durationS, now, ipHash).run();
  } catch (e) {
    if (String(e).includes('UNIQUE')) return json({ error: 'already_submitted' }, 409);
    throw e;
  }

  const best = Math.max(score, prevBest ?? 0);
  const [rankAll, rankWeek, totals] = await env.DB.batch([
    rankQuery(env, run.d, 0, nameKey, best),
    rankQuery(env, run.d, weekStart, nameKey, Math.max(score, await weekBest(env, run.d, weekStart, nameKey))),
    env.DB.prepare('SELECT COUNT(DISTINCT name_key) AS n FROM scores WHERE difficulty = ?1 AND hidden = 0').bind(run.d)
  ]);
  const result = {
    accepted: true,
    difficulty: run.d,
    score,
    personalBest: prevBest == null || score > prevBest,
    previousBest: prevBest ?? null,
    best,
    rank: rankAll.results[0].n + 1,
    weekRank: rankWeek.results[0].n + 1,
    pilots: totals.results[0].n,
    record: prevTop == null || score > prevTop,
    weekRecord: prevWeekTop == null || score > prevWeekTop,
    board: await boardFor(env, run.d, MAX_TOP, weekStart)
  };
  if (result.record || result.weekRecord) {
    // tell every open game (the lobby keeps the connections)
    const event = { type: 'record', name, difficulty: run.d, score, period: result.record ? 'all' : 'week', at: now };
    ctx.waitUntil(lobby(env).fetch('https://lobby/broadcast', { method: 'POST', body: JSON.stringify(event) }));
  }
  return json(result);
}

function rankQuery(env, difficulty, since, nameKey, best) {
  return env.DB.prepare(
    `SELECT COUNT(*) AS n FROM (
       SELECT MAX(score) AS s FROM scores
       WHERE difficulty = ?1 AND hidden = 0 AND created_at >= ?2 AND name_key != ?3
       GROUP BY name_key
     ) WHERE s > ?4`
  ).bind(difficulty, since, nameKey, best);
}

async function weekBest(env, difficulty, weekStart, nameKey) {
  const r = await env.DB.prepare('SELECT MAX(score) AS s FROM scores WHERE difficulty = ?1 AND hidden = 0 AND created_at >= ?2 AND name_key = ?3')
    .bind(difficulty, weekStart, nameKey).first();
  return r && r.s != null ? r.s : 0;
}

/**
 * A generous ceiling on what a real run can reach, from the game's own scoring rules (src/game.js): the best
 * kill (an elite Vader, 2400) at the top streak (x4) flying without auto-target (x1.25); a gunboat (5000) every
 * 5th wave; per-wave speed, flawless and mission bonuses (about 5000 x wave); all times the level's multiplier.
 * Wave and kill counts are also checked against the server-measured run time.
 */
function implausible(difficulty, score, kills, wave, durationS) {
  if (![score, kills, wave].every(Number.isFinite)) return 'not_numbers';
  if (score < 0 || kills < 0 || wave < 1) return 'negative';
  if (wave > 500 || kills > 20000) return 'too_large';
  if (durationS < 5 || durationS > 6 * 3600) return 'duration';
  if (wave > 1 + durationS / 5) return 'waves_too_fast';
  if (kills > 12 + durationS * 2.5) return 'kills_too_fast';
  const mult = SCORE_MULT[difficulty] * 4 * 1.25;
  const bosses = Math.floor(wave / 5) + 1;
  const ceiling = mult * (kills * 2400 + bosses * 5000) + SCORE_MULT[difficulty] * 5200 * (wave * (wave + 1)) / 2;
  if (score > ceiling) return 'score_too_high';
  return '';
}

// ---------------------------------------------------------------- boards

async function getBoards(request, env, ctx, url) {
  const top = Math.max(1, Math.min(MAX_TOP, parseInt(url.searchParams.get('top') || '5', 10) || 5));
  // Boards change rarely and many games ask for them: serve from the edge cache for a few seconds
  const cacheKey = new Request(`https://cache.starfighter/boards?top=${top}`);
  const cache = caches.default;
  let res = await cache.match(cacheKey);
  if (!res) {
    const weekStart = startOfWeek(Date.now());
    const boards = {};
    for (const d of DIFFICULTIES) boards[d] = await boardFor(env, d, top, weekStart);
    const online = await onlineCount(env);
    res = json({ boards, online, weekStart, at: Date.now() }, 200, { 'Cache-Control': `public, max-age=${BOARDS_CACHE_S}` });
    ctx.waitUntil(cache.put(cacheKey, res.clone()));
  }
  return res;
}

/** Each pilot's best run (all time and since Monday 00:00 UTC), highest first, plus how many pilots are listed. */
async function boardFor(env, difficulty, top, weekStart) {
  const q = (since) =>
    env.DB.prepare(
      `SELECT name, score, kills, wave, created_at AS at FROM (
         SELECT name, score, kills, wave, created_at,
                ROW_NUMBER() OVER (PARTITION BY name_key ORDER BY score DESC, created_at ASC) AS rn
         FROM scores WHERE difficulty = ?1 AND hidden = 0 AND created_at >= ?2
       ) WHERE rn = 1 ORDER BY score DESC, at ASC LIMIT ?3`
    ).bind(difficulty, since, top);
  const count = (since) => env.DB.prepare('SELECT COUNT(DISTINCT name_key) AS n FROM scores WHERE difficulty = ?1 AND hidden = 0 AND created_at >= ?2').bind(difficulty, since);
  const [all, week, nAll, nWeek] = await env.DB.batch([q(0), q(weekStart), count(0), count(weekStart)]);
  return { all: all.results, week: week.results, pilots: nAll.results[0].n, weekPilots: nWeek.results[0].n };
}

// ---------------------------------------------------------------- live presence (Durable Object)

function lobby(env) {
  return env.LOBBY.get(env.LOBBY.idFromName('lobby'));
}

async function onlineCount(env) {
  try {
    const r = await lobby(env).fetch('https://lobby/count');
    return (await r.json()).pilots;
  } catch {
    return null;
  }
}

function liveSocket(request, env, url) {
  if (request.headers.get('Upgrade') !== 'websocket') return json({ error: 'expected_websocket' }, 426);
  if (!originAllowed(request, env)) return json({ error: 'origin' }, 403);
  const role = url.searchParams.get('role') === 'pilot' ? 'pilot' : 'watch';
  return lobby(env).fetch(`https://lobby/socket?role=${role}`, request);
}

/**
 * The lobby: every open game (role "pilot") and website visitor (role "watch") keeps one WebSocket here.
 * Uses the hibernation API, so idle connections cost nothing; "ping" is answered without waking the object.
 * It pushes {type:'online', pilots} when the count settles and relays {type:'record', ...} events.
 */
export class Lobby {
  constructor(state) {
    this.state = state;
    this.state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/count') return json({ pilots: this.state.getWebSockets('pilot').length });
    if (url.pathname === '/broadcast') {
      this.broadcast(await request.text());
      return json({ ok: true });
    }
    if (url.pathname === '/socket') {
      const role = url.searchParams.get('role') === 'pilot' ? 'pilot' : 'watch';
      const pair = new WebSocketPair();
      this.state.acceptWebSocket(pair[1], [role]);
      pair[1].send(JSON.stringify({ type: 'online', pilots: this.state.getWebSockets('pilot').length }));
      await this.scheduleCount();
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    return json({ error: 'not_found' }, 404);
  }

  async webSocketClose(ws) {
    try {
      ws.close();
    } catch {
      /* already closed */
    }
    await this.scheduleCount();
  }

  async webSocketError() {
    await this.scheduleCount();
  }

  async webSocketMessage() {
    /* clients only ping (auto-answered); nothing else is accepted */
  }

  /** Count changes are batched: one 'online' message at most every 2 s, however many games open or close. */
  async scheduleCount() {
    if ((await this.state.storage.getAlarm()) == null) await this.state.storage.setAlarm(Date.now() + 2000);
  }

  async alarm() {
    this.broadcast(JSON.stringify({ type: 'online', pilots: this.state.getWebSockets('pilot').length }));
  }

  broadcast(message) {
    for (const ws of this.state.getWebSockets()) {
      try {
        ws.send(message);
      } catch {
        /* a closing socket */
      }
    }
  }
}

// ---------------------------------------------------------------- helpers

function cleanName(raw) {
  const name = String(raw ?? '').replace(/\s+/g, ' ').trim();
  return NAME_RE.test(name) ? name : '';
}

function isBlocked(name) {
  const folded = name
    .toLowerCase()
    .replace(/[0@]/g, 'o').replace(/[1!|]/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/[5$]/g, 's').replace(/7/g, 't')
    .replace(/[^a-z]/g, '');
  return BLOCKED.some((w) => folded.includes(w));
}

/** Monday 00:00 UTC of the current week, in ms. */
function startOfWeek(now) {
  const d = new Date(now);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day);
}

async function allow(env, ipHash, action) {
  const bucket = Math.floor(Date.now() / 3600000);
  const row = await env.DB.prepare(
    `INSERT INTO rate (ip_hash, bucket, action, n) VALUES (?1, ?2, ?3, 1)
     ON CONFLICT (ip_hash, bucket, action) DO UPDATE SET n = n + 1 RETURNING n`
  ).bind(ipHash, bucket, action).first();
  if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM rate WHERE bucket < ?1').bind(bucket - 24).run();
  return row.n <= LIMITS[action];
}

async function deviceHash(request, env) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const data = new TextEncoder().encode(`${ip}|${env.RUN_SECRET}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return b64url(new Uint8Array(digest).slice(0, 12));
}

async function hmacKey(env) {
  if (!env.RUN_SECRET) throw new Error('RUN_SECRET is not set (wrangler secret put RUN_SECRET, or .dev.vars locally)');
  return crypto.subtle.importKey('raw', new TextEncoder().encode(env.RUN_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function sign(payload, env) {
  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(env), new TextEncoder().encode(body));
  return `${body}.${b64url(new Uint8Array(sig))}`;
}

async function verify(token, env) {
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  let sigBytes;
  try {
    sigBytes = fromB64url(sig);
  } catch {
    return null;
  }
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(env), sigBytes, new TextEncoder().encode(body));
  if (!ok) return null;
  try {
    const p = JSON.parse(new TextDecoder().decode(fromB64url(body)));
    return p && typeof p.r === 'string' && DIFFICULTIES.includes(p.d) && Number.isFinite(p.t) ? p : null;
  } catch {
    return null;
  }
}

function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function readJson(request) {
  const text = await request.text();
  if (text.length > 2048) return {};
  try {
    return JSON.parse(text) || {};
  } catch {
    return {};
  }
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

function originAllowed(request, env) {
  const origin = request.headers.get('Origin');
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim());
  return !origin || allowed.includes(origin);
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin');
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim());
  const h = { 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
  if (origin && allowed.includes(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

function withCors(res, cors) {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
  return out;
}
