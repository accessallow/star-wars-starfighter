import { DIFFICULTIES } from './difficulty.js';
import { leaderboardApi } from './leaderboard-config.js';
import { LeaderboardClient, cleanPilotName, getPilotName, setPilotName, PILOT_NAME_MAX } from './leaderboard.js';

/**
 * Everything the player sees of the leaderboards:
 *   - the pilot name on the launch screen ("Rebel Pilot <name>", kept in localStorage, with CLEAR)
 *   - the board while L is held (any screen; the fight keeps running underneath)
 *   - the result on the game-over screen (only a mission's FIRST game over counts; continues don't add to it)
 *   - live presence: "pilots in flight", and other pilots' new records as callouts at calm moments
 *   - rivalry: the score to beat at launch, and "passed Rebel Pilot X, now #N" as your score climbs
 * The network side is LeaderboardClient (leaderboard.js); nothing here runs per frame.
 */

const fmt = (n) => Math.floor(n).toLocaleString('en-US');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const level = (id) => (DIFFICULTIES[id] ? DIFFICULTIES[id].label : String(id).toUpperCase());
const FEED_GAP_MS = 4000;

export class LeaderboardUI {
  constructor(game) {
    this.game = game;
    this.client = new LeaderboardClient(leaderboardApi());
    this.pilot = getPilotName();
    this.run = null;
    this.feed = [];
    this._lastCalloutAt = 0;
    this._pendingPass = null;
    this.panelOpen = false;

    this.panel = document.getElementById('lb-panel');
    this.hudOnline = document.getElementById('hud-online');
    this.goCongrats = document.getElementById('gameover-congrats');
    this.goBoard = document.getElementById('gameover-board');
    this.liveLine = document.getElementById('lb-live');
    this._bindLaunchScreen();

    this.client.on((type, data) => this._onClient(type, data));
    if (this.client.enabled) {
      this.client.connectLive('watch');
      this.client.refresh();
      this.client.flushPending();
    }
    this._renderLive();
    setInterval(() => this._tick(), 500);
  }

  get pilotLabel() {
    return this.pilot ? `Rebel Pilot ${this.pilot}` : 'Rebel Pilot';
  }

  // ---------------------------------------------------------------- launch screen

  _bindLaunchScreen() {
    const input = document.getElementById('pilot-name');
    const clear = document.getElementById('btn-pilot-clear');
    const boardBtn = document.getElementById('btn-leaderboard');
    this.nameInput = input;
    if (input) {
      input.maxLength = PILOT_NAME_MAX;
      input.value = this.pilot;
      input.addEventListener('input', () => {
        // keep only the characters a name may have, as it is typed
        const kept = input.value.replace(/[^A-Za-z0-9 ._-]/g, '').slice(0, PILOT_NAME_MAX);
        if (kept !== input.value) input.value = kept;
        this._renderPilotNote(cleanPilotName(input.value)); // the warning goes away as soon as a name is typed
      });
      const commit = () => {
        this.pilot = cleanPilotName(input.value);
        input.value = this.pilot;
        setPilotName(this.pilot);
        this._renderPilotNote();
      };
      input.addEventListener('change', commit);
      input.addEventListener('blur', commit);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') input.blur();
      });
    }
    if (clear) {
      clear.addEventListener('click', () => {
        this.pilot = '';
        setPilotName('');
        if (input) {
          input.value = '';
          input.focus();
        }
        this._renderPilotNote();
      });
    }
    if (boardBtn) boardBtn.addEventListener('click', () => (this.panelOpen ? this.hidePanel() : this.showPanel()));
    this._renderPilotNote();
  }

  /** The line under the name field. `typed` is the name being typed (not saved until the field loses focus). */
  _renderPilotNote(typed = this.pilot) {
    const note = document.getElementById('pilot-note');
    if (!note) return;
    const missing = this.client.enabled && !typed;
    note.classList.toggle('warn', missing);
    document.querySelector('.pilot-select')?.classList.toggle('no-name', missing);
    if (!this.client.enabled) note.textContent = 'Leaderboards are offline. Your personal bests are kept on this device.';
    else if (missing) note.textContent = '⚠ No Rebel Pilot name: your flights won\'t be on the leaderboard. Enter your name above (letters, numbers, space . _ -, up to 15).';
    else note.textContent = `Flying as Rebel Pilot ${typed}. Your pilot name and scores appear on the public leaderboard.`;
  }

  /** "● 7 pilots in flight · Rebel Pilot Mara took #1 on ACE — 9,000" on the launch screen. */
  _renderLive() {
    if (!this.liveLine) return;
    if (!this.client.enabled) {
      this.liveLine.textContent = '';
      return;
    }
    const n = this.client.online;
    const parts = [];
    if (n != null) parts.push(`<span class="lb-dot"></span>${n} pilot${n === 1 ? '' : 's'} in flight`);
    if (this._lastRecordText) parts.push(esc(this._lastRecordText));
    this.liveLine.innerHTML = parts.join(' &middot; ');
  }

  // ---------------------------------------------------------------- mission hooks (called by the game)

  onRunStart(difficulty) {
    this.run = {
      difficulty,
      tokenPromise: this.client.startRun(difficulty),
      firstOver: false,
      result: null,
      localBestAtStart: this.game.highScore,
      rivals: [],
      ptr: 0,
      onBoard: false
    };
    this.feed.length = 0;
    this._pendingPass = null;
    if (!this.client.enabled) return;
    this.client.connectLive('pilot');
    const run = this.run;
    this.client.refresh(30000).then(() => {
      if (this.run !== run) return;
      this._setupRivals(run);
      this._scoreToBeat(run);
      // Flying without a name: remind once, after the score-to-beat line has had its moment
      if (!this.pilot) {
        setTimeout(() => {
          if (this.run === run) this.game.hud.showCallout('NO PILOT NAME — THIS FLIGHT WON\'T BE RANKED', 'warn', 3.5);
        }, 3800);
      }
    });
  }

  onMenu() {
    this.run = null;
    if (this.client.enabled) this.client.connectLive('watch');
    this._renderLive();
  }

  /** Other pilots' best scores on this level, lowest first, so passing them is one comparison per score change. */
  _setupRivals(run) {
    const board = this._board(run.difficulty);
    const me = this.pilot.toLowerCase();
    run.rivals = board ? board.all.filter((e) => e.name.toLowerCase() !== me).sort((a, b) => a.score - b.score) : [];
    run.ptr = 0;
    while (run.ptr < run.rivals.length && this.game.score > run.rivals[run.ptr].score) run.ptr++;
  }

  _scoreToBeat(run) {
    const board = this._board(run.difficulty);
    if (!board) return;
    const top = board.all[0];
    const L = level(run.difficulty);
    let text;
    if (!top) text = `NO ${L} RECORD YET — SET THE FIRST ONE`;
    else if (this.pilot && top.name.toLowerCase() === this.pilot.toLowerCase()) text = `DEFEND YOUR ${L} RECORD: ${fmt(top.score)}`;
    else text = `SCORE TO BEAT: ${fmt(top.score)} — REBEL PILOT ${top.name.toUpperCase()}`;
    this.game.hud.showCallout(text, 'warn', 3.5);
    this._lastCalloutAt = performance.now();
  }

  /** Called whenever the score changes during a mission. */
  onScore(score) {
    const run = this.run;
    if (!run || run.firstOver || !run.rivals.length || run.ptr >= run.rivals.length || score <= run.rivals[run.ptr].score) return;
    let passed = null;
    while (run.ptr < run.rivals.length && score > run.rivals[run.ptr].score) passed = run.rivals[run.ptr++];
    const rank = run.rivals.length - run.ptr + 1;
    let text = null;
    if (!run.onBoard) {
      run.onBoard = true;
      text = `ON THE ${level(run.difficulty)} BOARD — #${rank}`;
    }
    if (rank <= 10) text = rank === 1 ? `PASSED REBEL PILOT ${passed.name.toUpperCase()} — YOU LEAD ${level(run.difficulty)}!` : `PASSED REBEL PILOT ${passed.name.toUpperCase()} — NOW #${rank}`;
    if (text) this._pendingPass = text;
  }

  /**
   * The mission's first game over is the one that counts: submit it and show how it placed. Later game overs
   * (after a continue) only show the board and what was recorded.
   */
  onGameOver({ score, kills, wave, difficulty }) {
    const run = this.run;
    const L = level(difficulty);
    if (run && run.firstOver) {
      this._say(run.result && run.result.rank
        ? `The leaderboard counts your first flight: ${fmt(run.result.score)} — #${run.result.rank} on ${L}.`
        : 'The leaderboard counts your first flight only.', 'note');
      this._renderGameOverBoard(difficulty);
      return;
    }
    if (run) run.firstOver = true;
    const localBest = run ? score > run.localBestAtStart : false;
    this._renderGameOverBoard(difficulty);

    if (!this.client.enabled || !this.pilot) {
      const pb = localBest ? (this.pilot ? `New personal best, ${this.pilotLabel}!` : 'New personal best!') : '';
      const hint = this.client.enabled ? ' Enter a pilot name on the launch screen to join the leaderboard.' : '';
      this._say(`${pb}${hint}`.trim(), pb ? 'gold' : 'note');
      return;
    }
    this._say(`Transmitting your flight log to Rebel command, ${this.pilotLabel}…`, 'note');
    const myRun = run;
    (async () => {
      const token = myRun ? await myRun.tokenPromise : null;
      if (!token) {
        this._say("Couldn't reach the leaderboard, so this flight wasn't recorded.", 'note');
        return;
      }
      const result = await this.client.submit({ token, name: this.pilot, score: Math.floor(score), kills, wave });
      if (this.run !== myRun) return;
      if (myRun) myRun.result = result.error ? null : result;
      this._say(this._resultMessage(result, L, localBest), result.record || result.weekRecord ? 'gold' : result.error ? 'note' : 'good');
      this._renderGameOverBoard(difficulty);
    })();
  }

  /**
   * EXIT GAME on a paused mission ends it there, so a flight that hasn't been submitted yet is submitted now, by the
   * same rule as a first game over (the server keeps it only if it beats this pilot's best, all-time or this week).
   * Resolves with { text, tone } to show while the page leaves, or null when there is nothing to send.
   */
  async onExit({ score, kills, wave, difficulty }) {
    const run = this.run;
    if (!run || run.firstOver) return null; // no mission, or its first game over was already submitted
    run.firstOver = true;
    const points = Math.floor(score);
    const localBest = points > run.localBestAtStart;
    if (!this.client.enabled || !this.pilot || points <= 0) {
      return localBest ? { text: this.pilot ? `New personal best, ${this.pilotLabel}!` : 'New personal best!', tone: 'gold' } : null;
    }
    const token = await run.tokenPromise;
    if (!token) return { text: "Couldn't reach the leaderboard, so this flight wasn't recorded.", tone: 'note' };
    const result = await this.client.submit({ token, name: this.pilot, score: points, kills, wave });
    run.result = result.error ? null : result;
    return { text: this._resultMessage(result, level(difficulty), localBest), tone: result.record || result.weekRecord ? 'gold' : result.error ? 'note' : 'good' };
  }

  /** True when leaving now would transmit a flight (so the exit shows "transmitting…" instead of leaving at once). */
  willSubmitOnExit(score) {
    return Boolean(this.run && !this.run.firstOver && this.client.enabled && this.pilot && Math.floor(score) > 0);
  }

  _resultMessage(r, L, localBest) {
    const who = this.pilotLabel;
    if (r.error) {
      if (r.error === 'offline') return `No connection right now, ${who}. Your score will be sent the next time you fly.`;
      if (r.error === 'name_not_allowed' || r.error === 'bad_name') return "That pilot name isn't allowed on the leaderboard. Pick another on the launch screen.";
      if (r.error === 'rate_limited') return 'Too many flights from this device in the last hour, so this one was not recorded.';
      return localBest ? `New personal best, ${who}! (The leaderboard did not accept this flight.)` : 'The leaderboard did not accept this flight.';
    }
    if (r.record) return `Congratulations, ${who}! New ${L} record: ${fmt(r.score)}`;
    if (r.weekRecord) return `Congratulations, ${who}! Top pilot of the week on ${L}: ${fmt(r.score)}`;
    if (r.personalBest && r.rank <= 5) return `Great flying, ${who}! You're #${r.rank} on the ${L} leaderboard`;
    if (r.personalBest) return `New personal best, ${who}! #${r.rank} of ${r.pilots} on ${L}`;
    return `${who}, your best on ${L} (${fmt(r.best)}) stands at #${r.rank} of ${r.pilots}`;
  }

  _say(text, tone) {
    if (!this.goCongrats) return;
    this.goCongrats.textContent = text;
    this.goCongrats.className = `gameover-congrats ${tone || ''}`;
    this.goCongrats.classList.toggle('hidden', !text);
  }

  _renderGameOverBoard(difficulty) {
    if (!this.goBoard) return;
    if (!this.client.enabled) {
      this.goBoard.innerHTML = '';
      return;
    }
    const board = this._board(difficulty);
    this.goBoard.innerHTML = board
      ? `<div class="lb-mini-title">${esc(level(difficulty))} — TOP 5 ALL-TIME</div>${this._rows(board.all.slice(0, 5), 'all')}`
      : `<div class="lb-mini-title">${esc(level(difficulty))} LEADERBOARD</div><div class="lb-empty">${this.client.status === 'error' ? 'Leaderboard unreachable right now.' : 'Loading…'}</div>`;
  }

  // ---------------------------------------------------------------- the board while L is held

  showPanel() {
    if (!this.panel) return;
    this.panelOpen = true;
    this.panel.classList.remove('hidden');
    this._renderPanel();
    this.client.refresh(60000);
  }

  hidePanel() {
    if (!this.panel) return;
    this.panelOpen = false;
    this.panel.classList.add('hidden');
  }

  _currentLevel() {
    return this.run && this.game.mode !== 'menu' ? this.run.difficulty : this.game.difficultyId;
  }

  _renderPanel() {
    if (!this.panelOpen) return;
    const id = this._currentLevel();
    const L = level(id);
    const n = this.client.online;
    const head = `<div class="lb-head"><span class="lb-title">LEADERBOARD · ${esc(L)}</span>${n != null ? `<span class="lb-online"><span class="lb-dot"></span>${n} PILOT${n === 1 ? '' : 'S'} IN FLIGHT</span>` : ''}</div>`;
    if (!this.client.enabled) {
      this.panel.innerHTML = `${head}<div class="lb-empty">Leaderboards are offline in this build.</div>`;
      return;
    }
    const board = this._board(id);
    if (!board) {
      this.panel.innerHTML = `${head}<div class="lb-empty">${this.client.status === 'error' ? 'Leaderboard unreachable right now.' : 'Loading the leaderboard…'}</div>`;
      return;
    }
    const others = Object.keys(DIFFICULTIES)
      .filter((d) => d !== id)
      .map((d) => {
        const top = this._board(d) && this._board(d).all[0];
        return `<span><b>${esc(level(d))}</b> ${top ? `${esc(top.name)} ${fmt(top.score)}` : '—'}</span>`;
      })
      .join('');
    const me = this._myStanding(board);
    this.panel.innerHTML =
      head +
      `<div class="lb-cols"><div><div class="lb-col-title">ALL-TIME</div>${this._rows(board.all.slice(0, 5), 'all')}</div>` +
      `<div><div class="lb-col-title">THIS WEEK</div>${this._rows(board.week.slice(0, 5), 'week')}</div></div>` +
      `<div class="lb-foot">${me ? `<span class="lb-me">${esc(me)}</span>` : ''}<span class="lb-others">RECORDS ${others}</span></div>`;
  }

  _myStanding(board) {
    const run = this.run;
    if (run && !run.firstOver && this.game.mode !== 'menu' && run.difficulty === this._currentLevel()) {
      // the board is from before this flight: show where the flight in progress would place
      const pace = run.rivals.length ? run.rivals.length - run.ptr + 1 : 1;
      return `This flight: ${fmt(this.game.score)} — on pace for #${pace}`;
    }
    if (!this.pilot) return 'Set a pilot name on the launch screen to get ranked';
    const me = this.pilot.toLowerCase();
    const i = board.all.findIndex((e) => e.name.toLowerCase() === me);
    if (i >= 0) return `${this.pilotLabel}: #${i + 1} of ${board.pilots}`;
    return `${this.pilotLabel}: not in the top ${board.all.length} yet`;
  }

  _rows(list, period) {
    if (!list.length) return `<div class="lb-empty">${period === 'week' ? 'No flights this week yet.' : 'No scores yet. Be the first!'}</div>`;
    const me = this.pilot.toLowerCase();
    return (
      '<table class="lb-table"><thead><tr><th>#</th><th>PILOT</th><th>SCORE</th><th>KILLS</th><th>WAVE</th></tr></thead><tbody>' +
      list
        .map((e, i) => `<tr class="${e.name.toLowerCase() === me ? 'me' : ''}"><td>${i + 1}</td><td>${esc(e.name)}</td><td>${fmt(e.score)}</td><td>${e.kills}</td><td>${e.wave}</td></tr>`)
        .join('') +
      '</tbody></table>'
    );
  }

  _board(id) {
    const b = this.client.boards;
    return b && b.boards ? b.boards[id] || null : null;
  }

  // ---------------------------------------------------------------- live events

  _onClient(type, data) {
    if (type === 'online') {
      if (this.hudOnline) {
        this.hudOnline.textContent = `${data} IN FLIGHT`;
        this.hudOnline.title = `${data} pilot${data === 1 ? '' : 's'} flying right now`;
        this.hudOnline.classList.remove('hidden');
      }
      this._renderLive();
      this._renderPanel();
    } else if (type === 'boards' || type === 'status') {
      this._renderPanel();
      if (this.game.mode === 'gameover' && this.run) this._renderGameOverBoard(this.run.difficulty);
      if (type === 'boards' && this.run && !this.run.firstOver && !this.run.rivals.length) this._setupRivals(this.run);
    } else if (type === 'record') {
      const mine = this.pilot && data.name.toLowerCase() === this.pilot.toLowerCase();
      const L = level(data.difficulty);
      const text = data.period === 'all'
        ? `REBEL PILOT ${data.name.toUpperCase()} TOOK #1 ON ${L} — ${fmt(data.score)}`
        : `REBEL PILOT ${data.name.toUpperCase()} TOPS THE ${L} WEEK — ${fmt(data.score)}`;
      this._lastRecordText = `Rebel Pilot ${data.name} took #1 on ${L} — ${fmt(data.score)}`;
      this._renderLive();
      if (!mine) {
        this.feed.push(text);
        if (this.feed.length > 3) this.feed.shift();
      }
    }
  }

  /**
   * Twice a second: show a waiting overtake right away (it is about your own flight), and other pilots' records
   * only at calm moments: in hyperspace or with no hostiles left, never mid-dogfight.
   */
  _tick() {
    const g = this.game;
    if (g.mode !== 'playing') return;
    const now = performance.now();
    if (now - this._lastCalloutAt < FEED_GAP_MS) return;
    if (this._pendingPass) {
      g.hud.showCallout(this._pendingPass, 'good', 2.6);
      this._pendingPass = null;
      this._lastCalloutAt = now;
      return;
    }
    if (this.feed.length && (g.isWarping || g.enemies.length === 0)) {
      g.hud.showCallout(this.feed.shift(), 'good', 3.5);
      this._lastCalloutAt = now;
    }
  }
}
