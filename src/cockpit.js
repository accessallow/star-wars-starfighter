/**
 * Cockpit-view instrument overlay: canopy frame and an instrument panel along the bottom, drawn as
 * static SVG between the 3D view and the HUD (the HUD's vitals, scanner and weapons panels then sit
 * on the dashboard like its screens). Only the gauge needles change, about 12 times a second, so it
 * costs almost nothing per frame. Shown only in cockpit camera mode.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
const NEEDLE_HZ = 12;

// Gauge layout in dashboard coordinates (viewBox 0 0 1600 300, bottom-anchored)
const GAUGES = [
  { id: 'speed', label: 'VELOCITY', cx: 515, cy: 212, r: 50, color: '#7fdcff' },
  { id: 'thrust', label: 'THRUST', cx: 638, cy: 226, r: 38, color: '#ff9d4d' },
  { id: 'laser', label: 'LSR PWR', cx: 962, cy: 226, r: 38, color: '#62ff8a' },
  { id: 'shield', label: 'DEFLECTOR', cx: 1085, cy: 212, r: 50, color: '#5fc8ff' }
];
const SWEEP_START = -135; // needle angle (degrees) at 0%
const SWEEP_RANGE = 270; // degrees from 0% to 100%

function gaugeMarkup({ id, label, cx, cy, r, color }) {
  let ticks = '';
  for (let i = 0; i <= 10; i++) {
    const a = ((SWEEP_START + (SWEEP_RANGE * i) / 10 - 90) * Math.PI) / 180;
    const r1 = r - (i % 5 === 0 ? 11 : 7);
    const r2 = r - 3;
    ticks += `<line x1="${(cx + Math.cos(a) * r1).toFixed(1)}" y1="${(cy + Math.sin(a) * r1).toFixed(1)}" x2="${(cx + Math.cos(a) * r2).toFixed(1)}" y2="${(cy + Math.sin(a) * r2).toFixed(1)}" />`;
  }
  // Red zone on the last 15% of the dial
  const redA0 = ((SWEEP_START + SWEEP_RANGE * 0.85 - 90) * Math.PI) / 180;
  const redA1 = ((SWEEP_START + SWEEP_RANGE - 90) * Math.PI) / 180;
  const rr = r - 5;
  const red = `M ${(cx + Math.cos(redA0) * rr).toFixed(1)} ${(cy + Math.sin(redA0) * rr).toFixed(1)} A ${rr} ${rr} 0 0 1 ${(cx + Math.cos(redA1) * rr).toFixed(1)} ${(cy + Math.sin(redA1) * rr).toFixed(1)}`;
  return `
    <g class="cp-gauge">
      <circle cx="${cx}" cy="${cy}" r="${r + 7}" fill="url(#cpBezel)" stroke="#05070a" stroke-width="2" />
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#cpDial)" stroke="${color}" stroke-opacity="0.35" stroke-width="1.5" />
      <g stroke="${color}" stroke-opacity="0.75" stroke-width="1.6">${ticks}</g>
      <path d="${red}" fill="none" stroke="#ff4a3a" stroke-opacity="0.7" stroke-width="3" />
      <text x="${cx}" y="${cy + r * 0.48}" class="cp-gauge-label" fill="${color}">${label}</text>
      <g id="cp-needle-${id}" transform="rotate(${SWEEP_START} ${cx} ${cy})">
        <path d="M ${cx - 2.2} ${cy + 8} L ${cx} ${cy - r + 9} L ${cx + 2.2} ${cy + 8} Z" fill="#fff4e0" />
      </g>
      <circle cx="${cx}" cy="${cy}" r="5" fill="#1b2027" stroke="${color}" stroke-width="1.5" />
      <ellipse cx="${cx - r * 0.3}" cy="${cy - r * 0.45}" rx="${r * 0.55}" ry="${r * 0.22}" fill="#ffffff" opacity="0.06" />
    </g>`;
}

function ledRow(x0, y, count, colors, step = 22, w = 12, h = 6) {
  let out = '';
  for (let i = 0; i < count; i++) {
    const c = colors[i % colors.length];
    const blink = i % 4 === 1 ? ' cp-blink' : i % 7 === 3 ? ' cp-blink-slow' : i % 5 === 4 ? ' cp-blink-fast' : '';
    out += `<rect class="cp-led${blink}" x="${x0 + i * step}" y="${y}" width="${w}" height="${h}" rx="1.5" fill="${c}" />`;
  }
  return out;
}

let _clipId = 0;

/** Small CRT display: 'text' readouts, scrolling 'wave', 'bars' graph or targeting 'grid'. */
function crt(x, y, w, h, kind, label) {
  const id = `cpClip${_clipId++}`;
  const green = '#5dff9a';
  let body = '';
  if (kind === 'text') {
    const lines = ['NAV 0x3F  OK', 'ION  98.2 %', 'HYP  RDY 7', 'DFL  FWD+AFT'];
    body = lines
      .map((t, i) => `<text x="${x + 6}" y="${y + 13 + i * 10}" class="cp-crt-text">${t}</text>`)
      .join('');
    body += `<rect class="cp-blink-fast" x="${x + 6}" y="${y + h - 9}" width="6" height="2" fill="${green}" />`;
  } else if (kind === 'wave') {
    let d = '';
    for (let i = 0; i <= 40; i++) {
      const px = x + i * ((w * 2) / 40);
      const py = y + h / 2 + Math.sin(i * 0.95) * h * 0.28 + Math.sin(i * 2.3) * h * 0.08;
      d += `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)} `;
    }
    body = `<g clip-path="url(#${id})"><path class="cp-scroll" d="${d}" fill="none" stroke="${green}" stroke-width="1.4" /></g>`;
  } else if (kind === 'bars') {
    const n = 9;
    for (let i = 0; i < n; i++) {
      const bh = (0.25 + ((i * 37) % 10) / 13) * (h - 12);
      const cls = i % 3 === 1 ? ' class="cp-flicker"' : i % 4 === 2 ? ' class="cp-blink-slow"' : '';
      body += `<rect${cls} x="${x + 6 + i * ((w - 12) / n)}" y="${y + h - 5 - bh}" width="${(w - 12) / n - 3}" height="${bh}" fill="${green}" opacity="0.85" />`;
    }
  } else {
    const cx = x + w / 2;
    const cy = y + h / 2;
    body = `<g stroke="${green}" stroke-opacity="0.45" stroke-width="1">
      <line x1="${x + 4}" y1="${cy}" x2="${x + w - 4}" y2="${cy}" /><line x1="${cx}" y1="${y + 4}" x2="${cx}" y2="${y + h - 4}" />
      <rect x="${cx - w * 0.28}" y="${cy - h * 0.3}" width="${w * 0.56}" height="${h * 0.6}" fill="none" />
      <rect x="${cx - w * 0.12}" y="${cy - h * 0.14}" width="${w * 0.24}" height="${h * 0.28}" fill="none" /></g>
      <circle class="cp-blink" cx="${cx + w * 0.17}" cy="${cy - h * 0.1}" r="2.6" fill="#ff5a4a" />`;
  }
  return `
    <defs><clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" /></clipPath></defs>
    <rect x="${x - 3}" y="${y - 3}" width="${w + 6}" height="${h + 6}" rx="4" fill="#05070a" stroke="#3a434f" />
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="#03140b" />
    ${body}
    <rect x="${x}" y="${y}" width="${w}" height="${h * 0.45}" rx="2" fill="#ffffff" opacity="0.04" />
    ${label ? `<text x="${x + w / 2}" y="${y + h + 12}" class="cp-label">${label}</text>` : ''}`;
}

/** Labelled warning / status lamp. */
function lamp(x, y, w, h, label, color, blink = '') {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="#0a0d12" stroke="#2c333d" />
    <rect class="cp-lamp${blink ? ` ${blink}` : ''}" x="${x + 2}" y="${y + 2}" width="${w - 4}" height="${h - 4}" rx="1.5" fill="${color}" opacity="0.8" />
    <text x="${x + w / 2}" y="${y + h / 2 + 3}" class="cp-lamp-text">${label}</text>`;
}

/** Rotary knob with a pointer. */
function knob(x, y, r, angle) {
  const a = (angle * Math.PI) / 180;
  return `<circle cx="${x}" cy="${y}" r="${r + 3}" fill="#0a0d12" stroke="#2c333d" />
    <circle cx="${x}" cy="${y}" r="${r}" fill="url(#cpBezel)" />
    <line x1="${x}" y1="${y}" x2="${(x + Math.sin(a) * r * 0.85).toFixed(1)}" y2="${(y - Math.cos(a) * r * 0.85).toFixed(1)}" stroke="#e8eef6" stroke-width="2" stroke-linecap="round" />`;
}

/** Bank of small push buttons, some lit. */
function buttons(x0, y0, cols, rows, colors) {
  let out = '';
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const lit = (i * 7) % 5 < 2;
      const col = colors[i % colors.length];
      const cls = lit && i % 6 === 0 ? ' class="cp-blink-slow"' : '';
      out += `<rect x="${x0 + c * 20}" y="${y0 + r * 13}" width="15" height="9" rx="1.5" fill="#151a21" stroke="#323a45" />`;
      if (lit) out += `<rect${cls} x="${x0 + c * 20 + 3}" y="${y0 + r * 13 + 2}" width="9" height="5" rx="1" fill="${col}" opacity="0.85" />`;
    }
  }
  return out;
}

/** Segmented level meter (horizontal or vertical), lit up to `level` of `count` segments. */
function meter(x, y, count, level, vertical = false) {
  let out = '';
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const col = t > 0.8 ? '#ff4a3a' : t > 0.6 ? '#ffb020' : '#3cff7a';
    const on = i < level;
    const cls = on && i === level - 1 ? ' class="cp-blink-fast"' : '';
    const rx = vertical ? x : x + i * 9;
    const ry = vertical ? y - i * 9 : y;
    out += `<rect${cls} x="${rx}" y="${ry}" width="${vertical ? 12 : 7}" height="${vertical ? 7 : 6}" rx="1" fill="${on ? col : '#1a2028'}" />`;
  }
  return out;
}

/** Amber digital readout. */
function readout(x, y, w, text) {
  return `<rect x="${x}" y="${y}" width="${w}" height="16" rx="2" fill="#120a02" stroke="#3a2a14" />
    <text x="${x + w / 2}" y="${y + 12}" class="cp-digits">${text}</text>`;
}

function toggleRow(x0, y, count) {
  let out = '';
  for (let i = 0; i < count; i++) {
    const x = x0 + i * 26;
    out += `<rect x="${x}" y="${y}" width="14" height="22" rx="2" fill="#0c1016" stroke="#2c333d" />`;
    out += `<rect x="${x + 4}" y="${y + (i % 3 === 0 ? 3 : 11)}" width="6" height="8" rx="1" fill="#aab4c2" />`;
  }
  return out;
}

const DASH_SVG = `
<svg class="cp-dash" viewBox="0 0 1600 300" preserveAspectRatio="xMidYMax meet" overflow="visible" xmlns="${SVG_NS}">
  <defs>
    <linearGradient id="cpPanel" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3b4350" />
      <stop offset="0.06" stop-color="#1d232c" />
      <stop offset="1" stop-color="#090b0f" />
    </linearGradient>
    <linearGradient id="cpRim" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#8b97a8" stop-opacity="0.15" />
      <stop offset="0.5" stop-color="#c9d4e2" stop-opacity="0.55" />
      <stop offset="1" stop-color="#8b97a8" stop-opacity="0.15" />
    </linearGradient>
    <radialGradient id="cpDial" cx="0.5" cy="0.4" r="0.7">
      <stop offset="0" stop-color="#16202b" />
      <stop offset="1" stop-color="#05080c" />
    </radialGradient>
    <linearGradient id="cpBezel" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#5d6776" />
      <stop offset="1" stop-color="#1a1f26" />
    </linearGradient>
  </defs>
  <!-- Coaming: high at the sides, low in the middle, with a raised housing around the scanner.
       Extends past the viewBox so wider screens still get panel to their edges. -->
  <path d="M-1200,40 H0 C200,40 300,110 440,118 L640,118 C690,118 700,62 800,62 C900,62 910,118 960,118 L1160,118 C1300,110 1400,40 1600,40 H2800 V300 H-1200 Z" fill="url(#cpPanel)" />
  <path d="M-1200,40 H0 C200,40 300,110 440,118 L640,118 C690,118 700,62 800,62 C900,62 910,118 960,118 L1160,118 C1300,110 1400,40 1600,40 H2800" fill="none" stroke="url(#cpRim)" stroke-width="3" />
  <!-- Panel seams and fasteners -->
  <g stroke="#05070a" stroke-width="2" opacity="0.8">
    <line x1="440" y1="122" x2="440" y2="300" />
    <line x1="1160" y1="122" x2="1160" y2="300" />
    <line x1="700" y1="150" x2="700" y2="300" />
    <line x1="900" y1="150" x2="900" y2="300" />
  </g>
  <g fill="#4a5361">
    <circle cx="452" cy="134" r="3" /><circle cx="688" cy="134" r="3" /><circle cx="912" cy="134" r="3" /><circle cx="1148" cy="134" r="3" />
    <circle cx="30" cy="62" r="3" /><circle cx="1570" cy="62" r="3" />
  </g>
  <!-- Left console -->
  <g>${ledRow(20, 56, 5, ['#ff4a3a', '#ffb020', '#3cff7a', '#4fc3ff'], 20, 11, 5)}</g>
  ${crt(22, 72, 112, 58, 'text', 'NAV COMP')}
  ${crt(150, 84, 92, 46, 'wave', 'ION FLUX')}
  ${lamp(20, 150, 70, 16, 'S-FOILS', '#ffb020')}
  ${lamp(96, 150, 70, 16, 'R2 LINK', '#3cff7a')}
  ${lamp(172, 150, 74, 16, 'MSTR CAUT', '#ff4a3a', 'cp-blink-slow')}
  ${knob(272, 118, 11, -40)}
  ${knob(312, 140, 10, 70)}
  ${knob(358, 152, 9, 15)}
  <g>${meter(254, 166, 10, 7)}</g>
  <g class="cp-std-only">${meter(18, 292, 12, 9, true)}${meter(36, 292, 12, 6, true)}</g>
  <g>${buttons(80, 270, 16, 2, ['#3cff7a', '#4fc3ff', '#ffb020', '#ff4a3a'])}</g>
  <!-- Centre: switches above the gauges -->
  <g>${toggleRow(470, 136, 8)}</g>
  <g>${toggleRow(928, 136, 8)}</g>
  <!-- Right console -->
  <g>${ledRow(1484, 56, 5, ['#4fc3ff', '#3cff7a', '#ffb020', '#ff4a3a'], 20, 11, 5)}</g>
  ${crt(1466, 72, 112, 58, 'bars', 'PWR DIST')}
  ${crt(1358, 84, 92, 46, 'grid', 'TGT LOCK')}
  ${knob(1328, 114, 10, 120)}
  ${knob(1290, 124, 8, -70)}
  ${lamp(1538, 140, 58, 15, 'SHLD FWD', '#4fc3ff')}
  ${lamp(1538, 159, 58, 15, 'SHLD AFT', '#4fc3ff')}
  ${lamp(1538, 178, 58, 15, 'HYPRDRV', '#3cff7a')}
  ${lamp(1538, 197, 58, 15, 'INERTIAL', '#ffb020', 'cp-blink')}
  ${lamp(1538, 216, 58, 15, 'COMM', '#3cff7a')}
  ${readout(1538, 240, 58, '04 51')}
  <g>${buttons(1200, 270, 16, 2, ['#ffb020', '#3cff7a', '#4fc3ff', '#ff4a3a'])}</g>
  <!-- Outer wings, only visible on wide screens: kept high, clear of the edge-anchored HUD panels -->
  ${lamp(-420, 46, 80, 15, 'FUEL CELL', '#3cff7a')}
  ${lamp(-332, 46, 80, 15, 'COOLANT', '#4fc3ff')}
  ${lamp(-244, 46, 80, 15, 'TORP ARM', '#ff4a3a', 'cp-blink')}
  ${crt(-420, 70, 150, 46, 'wave', '')}
  ${crt(-250, 70, 150, 46, 'text', '')}
  ${lamp(1700, 46, 80, 15, 'THRUST VEC', '#ffb020')}
  ${lamp(1788, 46, 80, 15, 'GRAV COMP', '#3cff7a')}
  ${lamp(1876, 46, 80, 15, 'PROXIMITY', '#ff4a3a', 'cp-blink-slow')}
  ${crt(1700, 70, 150, 46, 'bars', '')}
  ${crt(1870, 70, 150, 46, 'grid', '')}
  ${GAUGES.map(gaugeMarkup).join('')}
</svg>`;

const CANOPY_SVG = `
<svg class="cp-canopy" viewBox="0 0 1600 900" preserveAspectRatio="none" xmlns="${SVG_NS}">
  <defs>
    <linearGradient id="cpStrutL" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#0b0e13" />
      <stop offset="0.7" stop-color="#262d37" />
      <stop offset="1" stop-color="#4b5564" />
    </linearGradient>
    <linearGradient id="cpStrutR" x1="1" y1="0" x2="0" y2="0">
      <stop offset="0" stop-color="#0b0e13" />
      <stop offset="0.7" stop-color="#262d37" />
      <stop offset="1" stop-color="#4b5564" />
    </linearGradient>
    <linearGradient id="cpTop" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#090b0f" />
      <stop offset="1" stop-color="#2b323c" />
    </linearGradient>
    <radialGradient id="cpVignette" cx="0.5" cy="0.45" r="0.75">
      <stop offset="0.6" stop-color="#000" stop-opacity="0" />
      <stop offset="1" stop-color="#000" stop-opacity="0.45" />
    </radialGradient>
    <linearGradient id="cpGlare" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0" />
      <stop offset="0.5" stop-color="#cfe8ff" stop-opacity="0.05" />
      <stop offset="1" stop-color="#ffffff" stop-opacity="0" />
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="1600" height="900" fill="url(#cpVignette)" />
  <!-- Canopy glass glare -->
  <polygon points="250,0 420,0 190,560 150,560" fill="url(#cpGlare)" />
  <polygon points="1290,0 1350,0 1480,420 1450,420" fill="url(#cpGlare)" />
  <!-- Thin canopy ribs converging forward -->
  <g stroke="#0a0d12" stroke-opacity="0.32" stroke-width="2.5">
    <line x1="178" y1="600" x2="520" y2="22" />
    <line x1="1422" y1="600" x2="1080" y2="22" />
  </g>
  <!-- Side struts -->
  <polygon points="0,0 46,0 128,600 104,648 0,652" fill="url(#cpStrutL)" />
  <polygon points="1600,0 1554,0 1472,600 1496,648 1600,652" fill="url(#cpStrutR)" />
  <g stroke="#7d8898" stroke-opacity="0.35" stroke-width="2" fill="none">
    <polyline points="46,0 128,600" />
    <polyline points="1554,0 1472,600" />
  </g>
  <!-- Top frame -->
  <path d="M0,0 H1600 V20 Q800,48 0,20 Z" fill="url(#cpTop)" />
  <path d="M0,20 Q800,48 1600,20" fill="none" stroke="#7d8898" stroke-opacity="0.35" stroke-width="2" />
  <g>${ledRow(330, 6, 9, ['#3cff7a', '#4fc3ff', '#ffb020'], 18, 8, 4)}</g>
  <g>${ledRow(1110, 6, 9, ['#ffb020', '#4fc3ff', '#3cff7a'], 18, 8, 4)}</g>
</svg>`;

export class CockpitOverlay {
  /** @param {HTMLElement} hudEl the HUD container; the overlay is inserted behind its panels */
  constructor(hudEl) {
    const root = document.createElement('div');
    root.id = 'cockpit';
    root.className = 'hidden';
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = CANOPY_SVG + DASH_SVG;
    hudEl.insertBefore(root, hudEl.firstChild);
    this.root = root;
    this.visible = false;
    this._needleAccum = 0;
    this._shaking = false;
    this.needles = {};
    for (const g of GAUGES) {
      this.needles[g.id] = { el: root.querySelector(`#cp-needle-${g.id}`), cx: g.cx, cy: g.cy, value: -1 };
    }
  }

  setVisible(visible) {
    if (this.visible === visible) return;
    this.visible = visible;
    this.root.classList.toggle('hidden', !visible);
    this._needleAccum = 1; // refresh needles on the next update
  }

  /**
   * @param {number} dt
   * @param {object} v values in 0..1: speed, thrust, laser, shield; shake: camera shake amount
   */
  update(dt, v) {
    if (!this.visible) return;
    this._needleAccum += dt;
    if (this._needleAccum >= 1 / NEEDLE_HZ) {
      this._needleAccum = 0;
      for (const id in this.needles) this._setNeedle(this.needles[id], v[id]);
    }
    // Hits jolt the whole cockpit frame (compositor-only transform)
    if (v.shake > 0.02) {
      const k = Math.min(1, v.shake) * 7;
      this.root.style.transform = `translate3d(${((Math.random() - 0.5) * k).toFixed(1)}px, ${((Math.random() - 0.5) * k).toFixed(1)}px, 0)`;
      this._shaking = true;
    } else if (this._shaking) {
      this.root.style.transform = '';
      this._shaking = false;
    }
  }

  _setNeedle(n, value) {
    const v = Math.round(Math.max(0, Math.min(1, value || 0)) * 200) / 200;
    if (v === n.value) return;
    n.value = v;
    n.el.setAttribute('transform', `rotate(${(SWEEP_START + SWEEP_RANGE * v).toFixed(1)} ${n.cx} ${n.cy})`);
  }
}
