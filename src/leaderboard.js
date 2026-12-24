/**
 * Leaderboard network client and pilot-name storage. No UI here (see leaderboard-ui.js).
 *
 * Traffic is deliberately small: the boards are fetched once when a mission starts and again only when they are
 * looked at and more than a minute old (requests in flight are shared); a mission asks for one signed run token
 * when it starts and submits once, at its first game over; one WebSocket carries the live pilot count and record
 * events. A submission that fails for network reasons waits in localStorage and is retried later.
 */

const NAME_KEY = 'sw_rogue_pilot_name';
const PENDING_KEY = 'sw_rogue_lb_pending';
export const PILOT_NAME_MAX = 15;
const NAME_RE = /^[A-Za-z0-9 ._-]{1,15}$/;

/** Tidies a typed pilot name the same way the server does; returns '' if it isn't allowed. */
export function cleanPilotName(raw) {
  const name = String(raw ?? '').replace(/\s+/g, ' ').trim();
  return NAME_RE.test(name) ? name : '';
}

export function getPilotName() {
  try {
    return cleanPilotName(localStorage.getItem(NAME_KEY));
  } catch {
    return '';
  }
}

export function setPilotName(name) {
  try {
    if (name) localStorage.setItem(NAME_KEY, name);
    else localStorage.removeItem(NAME_KEY);
  } catch {
    /* storage blocked: the name lasts for this visit only */
  }
}

export class LeaderboardClient {
  constructor(apiBase) {
    this.api = apiBase || '';
    this.enabled = Boolean(this.api);
    this.boards = null; // { boards: {cadet: {all, week, pilots, weekPilots}, ...}, online, at }
    this.fetchedAt = 0;
    this.online = null;
    this.status = this.enabled ? 'idle' : 'off'; // idle | loading | ok | error | off
    this._inflight = null;
    this._listeners = new Set();
    this._ws = null;
    this._role = null;
    this._retry = 0;
    this._pingTimer = 0;
  }

  /** Called with ('boards' | 'online' | 'record' | 'status', data). */
  on(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _emit(type, data) {
    for (const fn of this._listeners) {
      try {
        fn(type, data);
      } catch (e) {
        console.error(e);
      }
    }
  }

  async _request(path, body) {
    const res = await fetch(this.api + path, body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true }
      : { method: 'GET' });
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (!res.ok) {
      const err = new Error((data && data.error) || `http_${res.status}`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  /** The boards, refreshed in the background if older than maxAgeMs; resolves with what is cached. */
  refresh(maxAgeMs = 60000) {
    if (!this.enabled) return Promise.resolve(null);
    if (this.boards && Date.now() - this.fetchedAt < maxAgeMs) return Promise.resolve(this.boards);
    if (this._inflight) return this._inflight;
    this.status = this.boards ? this.status : 'loading';
    this._emit('status', this.status);
    this._inflight = this._request('/api/boards?top=25')
      .then((data) => {
        this.boards = data;
        this.fetchedAt = Date.now();
        if (data.online != null && this.online == null) this.online = data.online;
        this.status = 'ok';
        this._emit('boards', data);
        this._emit('status', this.status);
        return data;
      })
      .catch(() => {
        this.status = 'error';
        this._emit('status', this.status);
        return this.boards;
      })
      .finally(() => {
        this._inflight = null;
      });
    return this._inflight;
  }

  /** Asks for a signed run token (the server notes when the run started). Resolves with the token or null. */
  async startRun(difficulty) {
    if (!this.enabled) return null;
    try {
      return (await this._request('/api/runs', { difficulty })).token;
    } catch {
      return null;
    }
  }

  /**
   * Submits a run. Resolves with the server's result ({rank, record, board, ...}) or {error}. Network failures
   * queue the run in localStorage (it is retried by flushPending) and resolve with {error: 'offline', queued}.
   */
  async submit(run) {
    if (!this.enabled) return { error: 'off' };
    if (!run.token) return { error: 'no_token' };
    try {
      const result = await this._request('/api/scores', run);
      this._applyResult(result);
      return result;
    } catch (e) {
      if (e.status) return { error: e.message, reason: e.data && e.data.reason };
      this._queue(run);
      return { error: 'offline', queued: true };
    }
  }

  /** The submit response carries the fresh board for that level: fold it into the cache. */
  _applyResult(result) {
    if (!result || !result.board) return;
    if (!this.boards) this.boards = { boards: {}, online: this.online, at: Date.now() };
    this.boards.boards[result.difficulty] = result.board;
    this._emit('boards', this.boards);
  }

  _queue(run) {
    try {
      const list = JSON.parse(localStorage.getItem(PENDING_KEY) || '[]').slice(-4);
      list.push({ ...run, queuedAt: Date.now() });
      localStorage.setItem(PENDING_KEY, JSON.stringify(list));
    } catch {
      /* storage blocked */
    }
  }

  /** Retries queued submissions (each token is valid for 6 hours of run time, so old ones are dropped). */
  async flushPending() {
    if (!this.enabled) return;
    let list;
    try {
      list = JSON.parse(localStorage.getItem(PENDING_KEY) || '[]');
    } catch {
      return;
    }
    if (!list.length) return;
    const keep = [];
    for (const run of list) {
      if (Date.now() - run.queuedAt > 5 * 3600 * 1000) continue;
      try {
        const result = await this._request('/api/scores', run);
        this._applyResult(result);
      } catch (e) {
        if (!e.status) keep.push(run); // still offline: try again later; rejected runs are dropped
      }
    }
    try {
      localStorage.setItem(PENDING_KEY, JSON.stringify(keep));
    } catch {
      /* storage blocked */
    }
  }

  /**
   * Keeps one live connection open as a 'pilot' (a game in a mission: counted in "pilots in flight") or a
   * 'watch'er (menu, website). Reconnects with backoff; pings every 45 s so proxies keep it open.
   */
  connectLive(role) {
    if (!this.enabled || typeof WebSocket === 'undefined') return;
    if (this._ws && this._role === role && this._ws.readyState <= 1) return;
    this.disconnectLive();
    this._role = role;
    const ws = new WebSocket(`${this.api.replace(/^http/, 'ws')}/api/live?role=${role}`);
    this._ws = ws;
    ws.onopen = () => {
      this._retry = 0;
      clearInterval(this._pingTimer);
      this._pingTimer = setInterval(() => ws.readyState === 1 && ws.send('ping'), 45000);
    };
    ws.onmessage = (e) => {
      if (e.data === 'pong') return;
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (msg.type === 'online') {
        this.online = msg.pilots;
        this._emit('online', msg.pilots);
      } else if (msg.type === 'record') {
        this.fetchedAt = 0; // the boards changed: next look refetches
        this._emit('record', msg);
      }
    };
    ws.onclose = () => {
      clearInterval(this._pingTimer);
      if (this._ws !== ws) return; // replaced on purpose
      this._ws = null;
      const delay = Math.min(60000, 3000 * 2 ** this._retry++);
      setTimeout(() => {
        if (!this._ws && this._role) this.connectLive(this._role);
      }, delay);
    };
  }

  disconnectLive() {
    const ws = this._ws;
    this._ws = null;
    clearInterval(this._pingTimer);
    if (ws) {
      try {
        ws.close();
      } catch {
        /* already closed */
      }
    }
  }
}
