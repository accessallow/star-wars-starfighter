// What the cockpit's displays show (src/cockpit.js puts them on the dashboard). Both are drawn in 1024 x 276 units.
const FONT = "Bahnschrift, 'Segoe UI', sans-serif";
const TAU = Math.PI * 2;
export const COLORS = {
  amber: '#ffb454', shield: '#62d2ff', laser: '#7dffa4', red: '#ff5340', torpedo: '#ff8ad8', jedi: '#b4ceff',
  target: '#ffe25a', friend: '#5dff8f', elite: '#ff4dff', ink: '#e9eef0', dim: '#8b8778'
};
const C = COLORS;

export function label(g, s, x, y, size, fill, align = 'left', weight = 600) {
  g.font = `${weight} ${size}px ${FONT}`;
  g.textAlign = align;
  g.fillStyle = fill;
  g.fillText(s, x, y);
}

function segments(g, x, y, w, h, value, color, n = 24) {
  const step = w / n;
  g.fillStyle = color;
  for (let i = 0; i < n; i++) {
    g.globalAlpha = i < Math.round(value * n) ? 1 : 0.15;
    g.fillRect(x + i * step, y, step - 3, h);
  }
  g.globalAlpha = 1;
}

function arc(g, x, y, r, from, to) {
  g.beginPath();
  g.arc(x, y, r, from, to);
  g.stroke();
}

function clear(g) {
  g.globalAlpha = 1;
  g.fillStyle = '#090f0f';
  g.fillRect(0, 0, 1024, 276);
}

/** Left display: the ship inside its shield, shield / hull / laser, speed and boost, and the droid's message. */
export function drawSystems(g, s, blinkOn) {
  clear(g);
  const cx = 122, cy = 118, lowShield = s.shield < 0.3;
  const shieldColor = lowShield ? C.red : C.shield, hullColor = s.hull < 0.35 ? C.red : C.amber, boostColor = s.boost < 0.2 ? C.red : C.amber;
  g.lineWidth = 9;
  g.strokeStyle = shieldColor;
  g.globalAlpha = 0.16;
  arc(g, cx, cy, 92, 0, TAU);
  g.globalAlpha = lowShield && blinkOn ? 0.35 : 1;
  arc(g, cx, cy, 92, -Math.PI / 2 - Math.PI * s.shield, -Math.PI / 2 + Math.PI * s.shield);
  g.globalAlpha = 1;

  g.save(); // the X-Wing from above
  g.translate(cx, cy + 6);
  g.strokeStyle = g.fillStyle = hullColor;
  g.lineWidth = 2.4;
  g.lineJoin = 'round';
  g.beginPath();
  [[0, -78], [5, -70], [11, -8], [12, 48], [-12, 48], [-11, -8], [-5, -70]].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.globalAlpha = 0.25;
  g.fill();
  g.globalAlpha = 1;
  g.stroke();
  for (const m of [-1, 1]) {
    g.strokeStyle = hullColor;
    g.beginPath();
    g.moveTo(m * 12, 6); g.lineTo(m * 66, 18); g.lineTo(m * 66, 40); g.lineTo(m * 12, 44);
    g.stroke();
    g.strokeRect(m * 24 - 7, 20, 14, 30);
    g.strokeStyle = s.firing ? C.laser : hullColor;
    g.beginPath();
    g.moveTo(m * 66, 40); g.lineTo(m * 66, -34);
    g.stroke();
  }
  g.restore();

  const row = (y, name, value, color) => {
    label(g, name, 236, y + 24, 32, color);
    segments(g, 354, y - 1, 236, 28, value, color);
    label(g, Math.round(value * 100), 672, y + 27, 40, C.ink, 'right');
  };
  row(28, 'SHIELD', s.shield, shieldColor);
  row(82, 'HULL', s.hull, hullColor);
  row(136, 'LASER', s.laser, s.overcharged ? C.shield : s.laser < 0.2 ? C.red : C.laser);

  g.fillStyle = 'rgba(255,180,84,.25)';
  g.fillRect(693, 22, 2, 164);
  const wide = s.speed >= 99.5;
  label(g, 'SPEED', 722, 44, 22, C.dim);
  label(g, Math.round(s.speed), 722, wide ? 118 : 126, wide ? 66 : 88, C.ink, 'left', 500);
  g.lineWidth = 14;
  g.strokeStyle = C.amber;
  g.globalAlpha = 0.18;
  arc(g, 926, 116, 62, 2.5, 6.92);
  g.globalAlpha = 1;
  arc(g, 926, 116, 62, 2.5, 2.5 + 4.42 * Math.min(1, s.speed / 112));
  label(g, 'BOOST', 722, 180, 22, boostColor);
  segments(g, 806, 162, 196, 18, s.boost, boostColor, 18);

  g.fillStyle = 'rgba(255,180,84,.1)';
  g.fillRect(16, 220, 992, 44);
  label(g, 'DROID', 30, 253, 27, C.dim);
  label(g, s.message, 130, 253, 31, s.alert ? C.red : C.ink);
}

/** Right display: the scanner (stalks show how far above or below you a contact is), torpedoes, Jedi blasts, evasive moves. */
export function drawTactical(g, s, t) {
  clear(g);
  const cx = 250, cy = 146, rx = 226, ry = 96;
  const ring = (k) => {
    g.beginPath();
    g.ellipse(cx, cy, rx * k, ry * k, 0, 0, TAU);
  };
  g.lineWidth = 2.4;
  g.strokeStyle = C.shield;
  g.fillStyle = 'rgba(98,210,255,.07)';
  ring(1);
  g.fill();
  g.globalAlpha = 0.75;
  g.stroke();
  g.globalAlpha = 0.28;
  for (const k of [0.66, 0.33]) {
    ring(k);
    g.stroke();
  }
  g.beginPath();
  g.moveTo(cx - rx, cy); g.lineTo(cx + rx, cy); g.moveTo(cx, cy - ry); g.lineTo(cx, cy + ry);
  g.stroke();
  g.fillStyle = C.shield; // sweep
  const a = (t * 1.6) % TAU;
  for (let k = 0; k < 5; k++) {
    g.globalAlpha = 0.1 * (1 - k / 5);
    g.beginPath();
    g.moveTo(cx, cy);
    g.ellipse(cx, cy, rx, ry, 0, a - (k + 1) * 0.14, a - k * 0.14);
    g.fill();
  }
  g.globalAlpha = 1;
  for (const c of s.contacts) {
    const x = cx + c.x * rx, y = cy + c.z * ry, top = y - Math.max(-46, Math.min(60, c.y * 90));
    g.strokeStyle = g.fillStyle = c.color;
    g.globalAlpha = 0.6;
    g.beginPath();
    g.moveTo(x, y); g.lineTo(x, top);
    g.stroke();
    g.globalAlpha = 1;
    if (c.square) g.fillRect(x - 6, top - 6, 12, 12);
    else {
      g.beginPath();
      g.arc(x, top, c.big ? 11 : 6.5, 0, TAU);
      g.fill();
    }
    if (c.target) {
      g.strokeStyle = C.target;
      g.strokeRect(x - 13, top - 13, 26, 26);
    }
  }
  g.fillStyle = C.target;
  g.beginPath();
  g.moveTo(cx, cy - 11); g.lineTo(cx + 9, cy + 9); g.lineTo(cx - 9, cy + 9);
  g.fill();
  g.fillStyle = 'rgba(98,210,255,.2)';
  g.fillRect(505, 22, 2, 232);

  label(g, 'TORPEDO', 524, 59, 31, C.torpedo);
  for (let i = 0; i < s.maxTorpedoes; i++) {
    const x = 684 + i * 52;
    g.globalAlpha = i < s.torpedoes ? 1 : 0.2;
    g.beginPath();
    g.moveTo(x, 38); g.lineTo(x + 28, 38); g.quadraticCurveTo(x + 44, 48, x + 28, 58); g.lineTo(x, 58);
    g.fill();
  }
  g.globalAlpha = 1;
  label(g, 'JEDI', 524, 117, 31, C.jedi);
  g.strokeStyle = C.jedi;
  for (let i = 0; i < 3; i++) {
    g.globalAlpha = i < s.jedi ? 1 : 0.35;
    g.beginPath();
    g.arc(698 + i * 44, 107, 13, 0, TAU);
    if (i < s.jedi) g.fill();
    else g.stroke();
  }
  g.globalAlpha = 1;
  label(g, 'EVADE', 524, 174, 31, C.laser);
  label(g, s.locked ? 'LOCKED' : s.hasTarget ? 'TRACKING' : 'NO TARGET', 1000, 174, 31, s.locked ? C.red : C.dim, 'right');
  s.moves.forEach((m, i) => {
    const x = 524 + i * 69;
    g.globalAlpha = m.ready || m.active ? 1 : 0.35;
    g.strokeStyle = C.laser;
    g.fillStyle = m.active ? C.laser : 'rgba(125,255,164,.13)';
    g.fillRect(x, 192, 58, 58);
    g.strokeRect(x, 192, 58, 58);
    label(g, m.key, x + 29, 233, 34, m.active ? '#04100a' : C.laser, 'center');
  });
  g.globalAlpha = 1;
}

/** The four warning lights under the ship's nose; `lamps` is [text, lit, colour] each. 768 x 96 units. */
export function drawWarnings(g, lamps) {
  g.fillStyle = '#08090a';
  g.fillRect(0, 0, 768, 96);
  lamps.forEach(([text, lit, color], i) => {
    g.fillStyle = lit ? color : '#1c1d1c';
    g.fillRect(i * 192 + 5, 5, 182, 86);
    label(g, text, i * 192 + 96, 63, 42, lit ? '#120a06' : '#5e5b50', 'center', 700);
  });
}
