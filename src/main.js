import { StarfighterGame } from './game.js';
import { QUALITY_OPTIONS, getQualityPreference, setQualityPreference } from './quality.js';
import { DIFFICULTIES, DIFFICULTY_ORDER, readHighScore } from './difficulty.js';

const canvas = document.getElementById('game-canvas');
const game = new StarfighterGame(canvas);
// Handy for debugging / automated perf runs (e.g. starfighter.renderer.info in the console)
window.starfighter = game;

// LAUNCH, RESUME and CONTINUE also lock the mouse (see StarfighterGame.autoLockMouse). The lock is requested
// before fullscreen: requestFullscreen uses up the click's user activation, and pointer lock needs it.
document.getElementById('btn-start').addEventListener('click', () => {
  game.sound.init();
  game.autoLockMouse();
  game.enterFullscreen();
  game.startNewGame();
});

// The pause screen shows the same controls guide as the launch screen. It is copied from there at start-up
// (one source of truth in play.html); ids inside the copy, such as the SVG arrow marker, get a suffix so
// the copy's url(#…) references point at its own definitions and not at the hidden launch screen's.
const launchGuide = document.querySelector('#start-screen .visual-controls-grid');
const pauseActions = document.querySelector('#pause-screen .menu-actions');
if (launchGuide && pauseActions) {
  let html = launchGuide.outerHTML;
  for (const el of launchGuide.querySelectorAll('[id]')) {
    html = html.split(`id="${el.id}"`).join(`id="${el.id}-pause"`).split(`#${el.id})`).join(`#${el.id}-pause)`);
  }
  pauseActions.insertAdjacentHTML('beforebegin', html);
}

document.getElementById('btn-resume').addEventListener('click', () => {
  game.resume();
  game.autoLockMouse();
});

document.getElementById('btn-restart-pause').addEventListener('click', () => {
  game.startNewGame();
  game.autoLockMouse();
});

// EXIT GAME (launch and pause screens): back to the showcase site; a paused mission is ended and submitted first
for (const id of ['btn-exit-menu', 'btn-exit-pause']) {
  document.getElementById(id)?.addEventListener('click', () => game.exitToWebsite());
}

document.getElementById('btn-continue').addEventListener('click', () => {
  game.sound.init();
  game.autoLockMouse();
  game.enterFullscreen();
  game.continueGame();
});

document.getElementById('btn-restart').addEventListener('click', () => {
  game.sound.init();
  game.autoLockMouse();
  game.enterFullscreen();
  game.startNewGame();
});

document.getElementById('btn-fullscreen').addEventListener('click', () => {
  game.toggleFullscreen();
});

document.getElementById('btn-mouselock').addEventListener('click', () => {
  game.togglePointerLock();
});

document.getElementById('btn-autoaim').addEventListener('click', () => {
  game.toggleAutoAim();
});

document.getElementById('btn-autostab').addEventListener('click', () => {
  game.toggleAutoStab();
});

document.getElementById('btn-pause').addEventListener('click', () => {
  if (game.mode === 'playing') game.pause();
  else if (game.mode === 'paused') {
    game.resume();
    game.autoLockMouse();
  }
});

document.getElementById('btn-camera').addEventListener('click', () => {
  game.toggleCamera();
});

document.getElementById('btn-mute').addEventListener('click', () => {
  game.toggleMute();
});

// Music switches on the main menu and the pause menu (they stay in step with N and the HUD button)
for (const id of ['btn-music-menu', 'btn-music-pause']) {
  const btn = document.getElementById(id);
  if (btn) btn.addEventListener('click', () => game.toggleMusic());
}

document.getElementById('btn-music').addEventListener('click', () => {
  game.toggleMusic();
});

const fileInput = document.getElementById('music-file-input');
const btnCustomMusic = document.getElementById('btn-custom-music');
if (btnCustomMusic && fileInput) {
  btnCustomMusic.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) {
      game.sound.setCustomMusicFile(file);
      // short enough to keep the launch screen's buttons on one line; the full name is in the tooltip
      btnCustomMusic.textContent = `THEME: ${file.name.length > 10 ? `${file.name.slice(0, 10)}…` : file.name}`;
      btnCustomMusic.title = `Theme: ${file.name}`;
    }
  });
}

// Graphics quality selector (AUTO / HIGH / MEDIUM / LOW). Antialiasing and buffer sizes are fixed when
// the WebGL context is created, so a change reloads the page from the launch screen.
const btnQuality = document.getElementById('btn-quality');
if (btnQuality) {
  const pref = getQualityPreference();
  const label = pref === 'auto' ? `AUTO (${game.quality.tier.toUpperCase()})` : pref.toUpperCase();
  btnQuality.textContent = `QUALITY: ${label}`;
  btnQuality.addEventListener('click', () => {
    const next = QUALITY_OPTIONS[(QUALITY_OPTIONS.indexOf(getQualityPreference()) + 1) % QUALITY_OPTIONS.length];
    setQualityPreference(next);
    const url = new URL(window.location.href);
    url.searchParams.delete('quality');
    window.location.replace(url.toString());
  });
}

// Difficulty selector on the launch screen (one radio button per level, with its own high score)
const diffOptions = document.getElementById('difficulty-options');
const diffBlurb = document.getElementById('difficulty-blurb');
let renderDifficulty = () => {};
if (diffOptions) {
  renderDifficulty = () => {
    diffOptions.innerHTML = '';
    for (const id of DIFFICULTY_ORDER) {
      const d = DIFFICULTIES[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `diff-opt diff-${id}`;
      btn.setAttribute('role', 'radio');
      const selected = game.difficultyId === id;
      btn.setAttribute('aria-checked', String(selected));
      btn.classList.toggle('selected', selected);
      const best = readHighScore(id);
      btn.innerHTML = `<span class="diff-name">${d.label}</span><span class="diff-meta">x${d.scoreMult} SCORE${best ? ` &bull; BEST ${best}` : ''}</span>`;
      btn.addEventListener('click', () => {
        game.setDifficulty(id);
        renderDifficulty();
      });
      diffOptions.appendChild(btn);
    }
    if (diffBlurb) diffBlurb.textContent = DIFFICULTIES[game.difficultyId].blurb;
  };
  renderDifficulty();
}

document.getElementById('btn-menu')?.addEventListener('click', () => {
  game.returnToMenu();
  renderDifficulty(); // refresh the per-level best scores
});
