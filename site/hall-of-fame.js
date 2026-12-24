/**
 * Hall of Fame on the showcase page: the game's shared leaderboards (top 10 per difficulty, all-time or this
 * week) and a live "pilots in flight" count. Loads only when the section comes near the screen, refreshes
 * every minute while it is visible, and listens for new records over the same live socket the game uses (as a
 * watcher, so it isn't counted as a pilot). With no leaderboard configured, the section explains that instead.
 */
import { leaderboardApi } from '../src/leaderboard-config.js';

const LEVELS = [
  ['cadet', 'Cadet'],
  ['pilot', 'Pilot'],
  ['ace', 'Ace'],
  ['master', 'Jedi Master']
];
const section = document.getElementById('hall-of-fame');
const grid = section && section.querySelector('.hof-grid');
const live = section && section.querySelector('.hof-live');
const tabs = section ? [...section.querySelectorAll('.hof-tabs button')] : [];
const api = leaderboardApi();
const fmt = (n) => Math.floor(n).toLocaleString('en-US');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let data = null;
let period = 'all';
let visible = false;
let timer = 0;
let ws = null;
let online = null;

function render() {
  if (!grid) return;
  if (!api) {
    grid.dataset.state = 'off';
    grid.innerHTML = '<p class="hof-msg">The leaderboards are warming up. Check back soon, pilot.</p>';
    return;
  }
  if (!data) return;
  grid.dataset.state = 'ok';
  grid.innerHTML = LEVELS.map(([id, label]) => {
    const b = data.boards[id] || { all: [], week: [], pilots: 0, weekPilots: 0 };
    const list = (period === 'week' ? b.week : b.all).slice(0, 10);
    const count = period === 'week' ? b.weekPilots : b.pilots;
    const rows = list.length
      ? `<ol>${list.map((e, i) => `<li><span class="r">${i + 1}</span><span class="n">${esc(e.name)}</span><span class="s">${fmt(e.score)}</span><span class="k">${e.kills} kills · wave ${e.wave}</span></li>`).join('')}</ol>`
      : `<p class="hof-empty">${period === 'week' ? 'No flights yet this week.' : 'No scores yet. Be the first!'}</p>`;
    return `<article class="hof-card${id === 'master' ? ' master' : ''}"><header><h3>${label}</h3><span>${count} pilot${count === 1 ? '' : 's'}</span></header>${rows}</article>`;
  }).join('');
  renderLive();
}

function renderLive() {
  if (!live) return;
  live.innerHTML = online == null ? '' : `<span class="dot"></span>${online} pilot${online === 1 ? '' : 's'} in flight right now`;
}

async function load() {
  try {
    const res = await fetch(`${api}/api/boards?top=10`);
    if (!res.ok) throw new Error(String(res.status));
    data = await res.json();
    if (data.online != null) online = data.online;
    render();
  } catch {
    if (!data && grid) {
      grid.dataset.state = 'error';
      grid.innerHTML = '<p class="hof-msg">The leaderboards are out of contact right now. Try again in a moment.</p>';
    }
  }
}

function connect() {
  if (ws || typeof WebSocket === 'undefined') return;
  ws = new WebSocket(`${api.replace(/^http/, 'ws')}/api/live?role=watch`);
  ws.onmessage = (e) => {
    let msg;
    try {
      msg = JSON.parse(e.data);
    } catch {
      return;
    }
    if (msg.type === 'online') {
      online = msg.pilots;
      renderLive();
    } else if (msg.type === 'record' && visible) {
      load();
    }
  };
  ws.onclose = () => {
    ws = null;
    if (visible) setTimeout(connect, 15000);
  };
}

function setVisible(v) {
  visible = v;
  clearInterval(timer);
  if (!v || !api) return;
  load();
  connect();
  timer = setInterval(load, 60000);
}

if (section) {
  tabs.forEach((btn) =>
    btn.addEventListener('click', () => {
      period = btn.dataset.period;
      tabs.forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
      render();
    })
  );
  if (!api) render();
  else if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => setVisible(entries.some((e) => e.isIntersecting)), { rootMargin: '300px 0px' }).observe(section);
  } else setVisible(true);
}
