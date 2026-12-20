import { StarfighterGame } from './game.js';

const canvas = document.getElementById('game-canvas');
const game = new StarfighterGame(canvas);

document.getElementById('btn-start').addEventListener('click', () => {
  game.sound.init();
  game.enterFullscreen();
  game.startNewGame();
});

document.getElementById('btn-resume').addEventListener('click', () => {
  game.resume();
});

document.getElementById('btn-restart-pause').addEventListener('click', () => {
  game.startNewGame();
});

document.getElementById('btn-continue').addEventListener('click', () => {
  game.sound.init();
  game.enterFullscreen();
  game.continueGame();
});

document.getElementById('btn-restart').addEventListener('click', () => {
  game.sound.init();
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
  else if (game.mode === 'paused') game.resume();
});

document.getElementById('btn-camera').addEventListener('click', () => {
  game.toggleCamera();
});

document.getElementById('btn-mute').addEventListener('click', () => {
  game.toggleMute();
});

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
      btnCustomMusic.textContent = `THEME: ${file.name.slice(0, 18)}`;
    }
  });
}
