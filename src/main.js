import { WorldSimulator } from './simulator.js';

const canvas = document.getElementById('game-canvas');
window.__simulator = new WorldSimulator(canvas);
