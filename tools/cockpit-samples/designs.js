// Cockpit design samples, drawn as SVG over a picture of a real fight (1600 x 900). Values are examples.
const V = { shield: 0.82, hull: 1, laser: 0.64, boost: 0.71, speed: 83, torps: 6, torpsLeft: 4, jedi: 1 };
const C = { shield: '#58d0ff', hull: '#ffb14a', laser: '#6dff9b', boost: '#ff8a45', torp: '#ff6ad5', jedi: '#a9c8ff', ink: '#dfeaf2', dim: '#8396a5' };
const f = (n) => +n.toFixed(1);
const text = (x, y, s, { size = 12, fill = C.ink, anchor = 'start', weight = 600, gap = 0.06, o = 1 } = {}) => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" font-weight="${weight}" letter-spacing="${gap}em" opacity="${o}">${s}</text>`;
const bar = (x, y, w, v, c, h = 5) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1" fill="${c}" opacity=".16"/><rect x="${x}" y="${y}" width="${f(w * v)}" height="${h}" rx="1" fill="${c}"/>`;
const row = (x, y, label, v, c, w) => text(x, y, label, { size: 11, fill: c }) + bar(x + 62, y - 8, w, v, c, 7) + text(x + 72 + w, y, Math.round(v * 100), { size: 12 });
const pips = (x, y, n, on, c, w = 9, h = 10, step = 14) => Array.from({ length: n }, (_, i) => `<rect x="${x + i * step}" y="${y}" width="${w}" height="${h}" rx="1.5" fill="${i < on ? c : 'none'}" stroke="${c}" stroke-opacity=".6"/>`).join('');
const chips = (x, y, step = 25) => ['1', '2', '3', '4', '5', '6', 'H'].map((k, i) => `<rect x="${x + i * step}" y="${y}" width="${step - 5}" height="17" rx="2" fill="${C.laser}" fill-opacity=".1" stroke="${C.laser}" stroke-opacity=".5"/>` + text(x + i * step + (step - 5) / 2, y + 13, k, { size: 12, fill: C.laser, anchor: 'middle' })).join('');
const CONTACTS = [[-0.42, -0.5, 14], [0.3, -0.62, 20], [0.05, -0.8, -12], [0.55, -0.7, -16], [-0.7, -0.15, 24]];
/** Scanner: ry < rx tilts it into perspective, and contacts then stand on stalks showing height. */
function scanner(cx, cy, rx, ry, { c = C.shield, fill = 'rgba(4,14,20,.75)', stalks = ry < rx * 0.7 } = {}) {
  let s = `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${c}" stroke-opacity=".8" stroke-width="1.5"/>`;
  for (const k of [0.66, 0.33]) s += `<ellipse cx="${cx}" cy="${cy}" rx="${rx * k}" ry="${ry * k}" fill="none" stroke="${c}" stroke-opacity=".3"/>`;
  s += `<path d="M${cx - rx},${cy}H${cx + rx}M${cx},${cy - ry}V${cy + ry}" stroke="${c}" stroke-opacity=".22"/><path d="M${cx},${cy}L${f(cx - rx * 0.5)},${f(cy - ry * 0.866)}A${rx},${ry} 0 0 1 ${f(cx + rx * 0.5)},${f(cy - ry * 0.866)}Z" fill="${c}" opacity=".13"/>`;
  for (const [x, y, h] of CONTACTS) { const px = f(cx + x * rx), py = f(cy + y * ry), t = stalks ? f(py - h * rx / 110) : py; s += (stalks ? `<path d="M${px},${py}V${t}" stroke="#ff5a4a" stroke-opacity=".6"/>` : '') + `<circle cx="${px}" cy="${t}" r="3.4" fill="#ff5a4a"/>`; }
  return s + `<path d="M${cx},${cy - 6}l5,10h-10z" fill="#ffe25a"/>`;
}
const top = `<g style="filter:drop-shadow(0 1px 3px rgba(0,0,0,.9))">${text(32, 38, '012,450', { size: 22, fill: '#ffe25a', gap: 0.04 })}${text(32, 57, '7 KILLS', { size: 12, fill: C.ink })}${text(1568, 36, 'WAVE 4: TIE PATROL', { size: 15, anchor: 'end' })}${text(1568, 56, '5 HOSTILES', { size: 12, anchor: 'end', fill: C.ink })}</g>`;
const defs = `<defs>
<linearGradient id="skin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3f45"/><stop offset=".12" stop-color="#22262b"/><stop offset="1" stop-color="#0c0e11"/></linearGradient>
<linearGradient id="lit" x1="0" x2="1"><stop offset="0" stop-color="#8d7f86" stop-opacity=".25"/><stop offset=".33" stop-color="#ffd9b0" stop-opacity=".95"/><stop offset=".7" stop-color="#c9b2b4" stop-opacity=".5"/><stop offset="1" stop-color="#8d7f86" stop-opacity=".2"/></linearGradient>
<linearGradient id="glass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1b24"/><stop offset="1" stop-color="#04090d"/></linearGradient>
<linearGradient id="strutL" x1="0" x2="1"><stop offset="0" stop-color="#14171b"/><stop offset=".7" stop-color="#33383e"/><stop offset="1" stop-color="#a08c86"/></linearGradient>
<linearGradient id="strutR" x1="1" x2="0"><stop offset="0" stop-color="#14171b"/><stop offset=".7" stop-color="#33383e"/><stop offset="1" stop-color="#8a7c80"/></linearGradient>
<linearGradient id="beam" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#58d0ff" stop-opacity=".45"/><stop offset="1" stop-color="#58d0ff" stop-opacity="0"/></linearGradient>
<linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".07"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<filter id="glow" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`;

/** A: one-piece bubble canopy, one glass strip. */
function bubble() {
  const lip = 'M-20,776 C70,812 170,826 330,826 C480,826 560,812 640,806 Q800,796 960,806 C1040,812 1120,826 1270,826 C1430,826 1530,812 1620,776';
  return `<path d="M-20,640 C120,-90 1480,-90 1620,640" fill="none" stroke="#fff" stroke-opacity=".08" stroke-width="16"/><path d="M-20,600 C140,-60 1460,-60 1620,600" fill="none" stroke="#fff" stroke-opacity=".1" stroke-width="1.5"/>
  <path d="M210,0H330L70,620H20Z" fill="url(#sheen)"/>
  <path d="${lip}V900H-20Z" fill="url(#skin)"/><path d="${lip}" fill="none" stroke="url(#lit)" stroke-width="2.5"/>
  <path d="M356,840 C500,840 580,826 655,820 Q800,811 945,820 C1020,826 1100,840 1244,840 L1230,893 H370 Z" fill="url(#glass)" stroke="#4b555e" stroke-width="1.5"/>
  <path d="M356,840 C500,840 580,826 655,820 L560,893 H370Z" fill="url(#sheen)"/>
  ${row(392, 856, 'SHIELD', V.shield, C.shield, 120)}${row(388, 872, 'HULL', V.hull, C.hull, 120)}${row(384, 888, 'LASER', V.laser, C.laser, 120)}
  ${scanner(800, 855, 122, 33)}
  ${text(664, 850, 'SPEED', { size: 10, fill: C.dim, anchor: 'end' })}${text(664, 874, V.speed, { size: 22, anchor: 'end', gap: 0 })}
  ${text(938, 850, 'BOOST', { size: 10, fill: C.boost })}${bar(938, 858, 74, V.boost, C.boost, 8)}
  ${text(1036, 857, 'TORPEDO', { size: 11, fill: C.torp })}${pips(1112, 847, V.torps, V.torpsLeft, C.torp)}
  ${chips(1036, 868)}${text(938, 886, 'JEDI', { size: 11, fill: C.jedi })}${pips(976, 877, 3, V.jedi, C.jedi, 9, 9, 13)}
  ${[70, 96, 122].map((x, i) => `<rect x="${x}" y="852" width="16" height="7" rx="1.5" fill="${[C.laser, C.hull, C.laser][i]}" opacity=".75"/>`).join('')}${[1462, 1488, 1514].map((x, i) => `<rect x="${x}" y="852" width="16" height="7" rx="1.5" fill="${[C.shield, C.laser, C.hull][i]}" opacity=".75"/>`).join('')}`;
}

/** B: split dashboard around the ship's own nose, two slim canopy struts. */
function nose() {
  const L = 'M-20,742 L120,772 L560,800 L640,846 L664,900 H-20Z', edge = 'M-20,742 L120,772 L560,800 L640,846 L664,900';
  const side = (m) => `<g transform="${m ? 'translate(1600 0) scale(-1 1)' : ''}">
    <path d="M250,784 L262,784 L486,0 H470Z" fill="url(#strutL)"/>
    <path d="${L}" fill="url(#skin)"/><path d="${edge}" fill="none" stroke="${m ? '#a99a9e' : 'url(#lit)'}" stroke-opacity=".7" stroke-width="2.5"/>
    <path d="M206,796 L540,816 L604,858 L614,892 H196Z" fill="url(#glass)" stroke="#4b555e" stroke-width="1.5"/>
    <path d="M20,790 L160,806 L154,890 H20Z" fill="#15181c" stroke="#2c3238"/>
    ${[0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => `<rect x="${34 + c * 29}" y="${814 + r * 23 + c * 2}" width="20" height="11" rx="2" fill="#20252b" stroke="#3a424a"/>${(r * 4 + c) % 3 === 0 ? `<rect x="${38 + c * 29}" y="${817 + r * 23 + c * 2}" width="12" height="5" rx="1" fill="${[C.hull, C.laser, C.shield][(r + c) % 3]}" opacity=".8"/>` : ''}`).join('')).join('')}</g>`;
  return `${side(0)}${side(1)}
  ${row(222, 829, 'SHIELD', V.shield, C.shield, 140)}${row(220, 852, 'HULL', V.hull, C.hull, 140)}${row(218, 875, 'LASER', V.laser, C.laser, 140)}
  ${text(496, 838, 'SPEED', { size: 10, fill: C.dim })}${text(496, 866, V.speed, { size: 28, gap: 0 })}${text(496, 884, 'BOOST', { size: 10, fill: C.boost })}${bar(540, 877, 56, V.boost, C.boost, 6)}
  ${text(1190, 830, 'TORPEDO', { size: 11, fill: C.torp })}${pips(1270, 820, V.torps, V.torpsLeft, C.torp, 11, 12, 17)}
  ${text(1190, 855, 'JEDI', { size: 11, fill: C.jedi })}${pips(1270, 846, 3, V.jedi, C.jedi, 11, 10, 17)}${chips(1190, 867, 27)}
  ${scanner(1085, 856, 66, 34)}`;
}

/** C: almost no dashboard; instruments are light. */
function hologram() {
  const lip = 'M-20,824 C200,862 480,872 800,872 C1120,872 1400,862 1620,824';
  const arc = (r, a0, a1, v, c) => { const P = (a) => `${f(800 + r * Math.cos(a))},${f(450 + r * Math.sin(a))}`, big = (e) => (Math.abs(e - a0) > Math.PI ? 1 : 0), sw = a1 > a0 ? 1 : 0, e = a0 + (a1 - a0) * v; return `<path d="M${P(a0)}A${r},${r} 0 ${big(a1)} ${sw} ${P(a1)}" fill="none" stroke="#04090d" stroke-opacity=".45" stroke-width="8"/><path d="M${P(a0)}A${r},${r} 0 ${big(a1)} ${sw} ${P(a1)}" fill="none" stroke="${c}" stroke-opacity=".22" stroke-width="5"/><path d="M${P(a0)}A${r},${r} 0 ${big(e)} ${sw} ${P(e)}" fill="none" stroke="${c}" stroke-width="5"/>`; };
  const D = Math.PI / 180;
  return `<path d="M-20,900 L-20,250 L34,820 L52,900Z" fill="url(#strutL)"/><path d="M1620,900 L1620,250 L1566,820 L1548,900Z" fill="url(#strutR)"/>
  <path d="${lip}V900H-20Z" fill="url(#skin)"/><path d="${lip}" fill="none" stroke="url(#lit)" stroke-width="2"/>
  <path d="M690,878H910" stroke="#9fe6ff" stroke-width="4" stroke-linecap="round"/><path d="M700,876 L655,806 H945 L900,876Z" fill="url(#beam)"/>
  <g filter="url(#glow)">${scanner(800, 806, 145, 40, { fill: 'rgba(20,90,120,.22)' })}
  ${arc(150, 140 * D, 218 * D, V.shield, C.shield)}${arc(162, 140 * D, 218 * D, V.hull, C.hull)}${arc(150, 40 * D, -38 * D, V.laser, C.laser)}${arc(162, 40 * D, -38 * D, V.boost, C.boost)}</g>
  <g style="filter:drop-shadow(0 0 2px #000) drop-shadow(0 0 4px rgba(0,0,0,.9))">${text(668, 574, 'SHIELD ' + Math.round(V.shield * 100), { size: 14, fill: C.shield, anchor: 'end' })}${text(668, 593, 'HULL ' + Math.round(V.hull * 100), { size: 14, fill: C.hull, anchor: 'end' })}${text(932, 574, 'LASER ' + Math.round(V.laser * 100), { size: 14, fill: C.laser })}${text(932, 593, 'SPEED ' + V.speed, { size: 14, fill: C.boost })}
  ${text(1000, 812, 'TORPEDO', { size: 11, fill: C.torp })}${pips(1078, 802, V.torps, V.torpsLeft, C.torp, 10, 11, 16)}${text(1000, 838, 'JEDI', { size: 11, fill: C.jedi })}${pips(1078, 829, 3, V.jedi, C.jedi, 10, 10, 16)}
  ${text(600, 812, 'TARGET', { size: 11, fill: C.ink, anchor: 'end' })}${text(600, 834, 'TIE FIGHTER 81 M', { size: 15, fill: '#ffe25a', anchor: 'end' })}</g>
  <g transform="translate(0 6)">${chips(1190, 826, 27)}</g>`;
}

export const DESIGNS = {
  a: { name: 'A: Bubble canopy', plate: 'fight.jpg', draw: bubble, note: 'Like an F-16: one piece of glass with no struts, a low dashboard and a single glass display.' },
  b: { name: 'B: Over the nose', plate: 'fight-nose.jpg', draw: nose, note: 'You look out over your own X-Wing\u2019s nose. The dashboard splits around it, with two slim canopy struts.' },
  c: { name: 'C: Hologram', plate: 'fight.jpg', draw: hologram, note: 'Almost no dashboard. A holographic scanner floats above it, and shield, hull, laser and boost curve around the crosshair.' }
};
export const svg = (id) => `<svg viewBox="0 0 1600 900" xmlns="http://www.w3.org/2000/svg" font-family="Bahnschrift, 'Segoe UI', sans-serif">${defs}${DESIGNS[id].draw()}${top}</svg>`;
