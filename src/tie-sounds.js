// Sounds of the TIE ships, computed sample by sample: engine fly-bys and cannon shots. No recordings are used.
// The fly-by follows the recipe Ben Burtt described for the films: an elephant's bellow, slowed down, mixed with a car
// rushing past on a wet road. The cannon follows his blaster: a struck steel cable, where high notes arrive first.

const TAU = Math.PI * 2;
const random = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/** Resonant filter; returns the band around `f` (q = sharpness) or, with `low`, everything below it. */
function filter(rate, low = false) {
  let a = 0, b = 0;
  return (x, f, q) => {
    const g = Math.tan(Math.PI * Math.min(f, rate * 0.45) / rate), k = 1 / q, h = (x - a * (g + k) - b) / (1 + g * (g + k));
    const band = g * h + a, lo = g * band + b;
    a = g * h + band; b = g * band + lo;
    return low ? lo : band * k;
  };
}
/** Sawtooth without the harsh digital edge. */
const saw = (p, dp) => { const s = 2 * p - 1; if (p < dp) { const t = p / dp; return s - (t + t - t * t - 1); } if (p > 1 - dp) { const t = (p - 1) / dp; return s - (t * t + t + t + 1); } return s; };

/**
 * Engine character per ship. time: seconds, pass: when it is closest, width: how long the pass lasts, pitch: Hz of the
 * bellow, bend: pitch drop as it goes by, mouth: resonances of the bellow, growl: roughness, and levels of each layer.
 */
export const TIE_ENGINES = {
  fighter: { time: 2.4, pass: 1.0, width: 0.34, pitch: 310, bend: 0.2, mouth: [780, 1500, 2700], growl: 0.55, howl: 1, road: 0.5, rumble: 0.45 },
  interceptor: { time: 1.9, pass: 0.75, width: 0.22, pitch: 440, bend: 0.27, mouth: [1050, 2050, 3500], growl: 0.42, howl: 1, road: 0.62, rumble: 0.25 },
  bomber: { time: 3.2, pass: 1.4, width: 0.55, pitch: 150, bend: 0.13, mouth: [420, 880, 1700], growl: 0.75, howl: 0.9, road: 0.35, rumble: 1.1, beat: 5 },
  vader: { time: 3.0, pass: 1.15, width: 0.4, pitch: 215, bend: 0.22, mouth: [600, 1250, 2900], growl: 0.85, howl: 1.1, road: 0.5, rumble: 0.8, beat: 9 }
};

/** One fly-by. */
export function renderFlyby(ship, rate, seed = 11) {
  const S = TIE_ENGINES[ship], R = random(seed), n = Math.floor(S.time * rate), out = new Float32Array(n);
  const mouths = S.mouth.map(() => filter(rate)), wet = filter(rate), hiss = filter(rate), low = filter(rate, true), wander = filter(rate, true), splash = filter(rate, true);
  const shift = 0.96 + R() * 0.08; // no two passes at quite the same pitch
  let p1 = R(), p2 = R(), sub = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate, x = (t - S.pass) / S.width, near = 1 / (1 + x * x), white = R() * 2 - 1;
    const doppler = 1 - S.bend * Math.tanh(x * 0.9);
    const shake = wander(white, 28, 0.7) * 1.6 * S.growl;
    // the bellow swells upward before the pass, like an animal's call
    const f = S.pitch * shift * doppler * (0.86 + 0.2 * near) * (1 + shake), dp = f / rate;
    p1 = (p1 + dp) % 1; p2 = (p2 + dp * 1.007 + (S.beat || 1.5) / rate) % 1; sub = (sub + dp / 2) % 1;
    let v = saw(p1, dp) * 0.6 + saw(p2, dp * 1.007) * 0.5;
    v *= 1 + S.growl * Math.sin(TAU * sub); // every other cry louder: the rasp in an elephant's voice
    v += white * 0.22 * S.growl;
    let cry = v * 0.12;
    for (let k = 0; k < 3; k++) cry += mouths[k](v, S.mouth[k] * (0.85 + 0.3 * near) * doppler, 4.5) * [1.5, 1.25, 0.8][k];
    cry = Math.tanh(cry * (1.2 + 1.6 * near));
    const spray = 0.65 + 5 * splash(white, 22, 0.7); // tyres throwing water: hiss in irregular bursts
    const road = (wet(white, 1500 + 1900 * near, 0.8) + 0.7 * hiss(white, 5200 * doppler, 0.9)) * spray * near ** 1.4;
    const rumble = Math.tanh(low(white, 130 + 120 * near, 0.9) * 5);
    const edge = Math.min(1, t / 0.12) * Math.min(1, (S.time - t) / 0.45);
    out[i] = Math.tanh((cry * S.howl * near ** 0.9 * 0.8 + road * S.road * 1.5 + rumble * S.rumble * near * 0.6) * 1.5) * edge;
  }
  return normalise(out, 0.8);
}

/** Cannon per ship: chirp from `top` to `end` Hz, `ring` seconds of tail, `kick` the thump, `double` a second bolt. */
export const TIE_CANNONS = {
  fighter: { top: 5200, end: 340, fall: 0.045, ring: 0.3, kick: 0.45 },
  interceptor: { top: 6800, end: 520, fall: 0.03, ring: 0.2, kick: 0.25 },
  bomber: { top: 3400, end: 170, fall: 0.07, ring: 0.45, kick: 0.9 },
  vader: { top: 4600, end: 230, fall: 0.055, ring: 0.36, kick: 0.8, double: 0.075 }
};

/** One cannon shot. */
export function renderCannon(ship, rate, seed = 5) {
  const C = TIE_CANNONS[ship], R = random(seed), n = Math.floor((C.ring * 1.7 + (C.double || 0)) * rate), out = new Float32Array(n), shift = 0.95 + R() * 0.1;
  for (const [at, gain] of C.double ? [[0, 1], [C.double, 0.8]] : [[0, 1]]) {
    const band = filter(rate); let p = 0, p2 = 0, k = 0;
    for (let i = Math.floor(at * rate); i < n; i++) {
      const t = i / rate - at, f = shift * (C.end + (C.top - C.end) / (1 + t / C.fall) ** 2), white = R() * 2 - 1;
      p += f / rate; p2 += (f * 1.503) / rate; k += (150 * Math.exp(-t * 18) + 45) / rate;
      const ring = Math.sin(TAU * p + 1.4 * Math.sin(TAU * p2)) * Math.exp((-t * 4.2) / C.ring), snap = band(white, 3200, 0.8) * Math.exp(-t * 70), thump = Math.sin(TAU * k) * Math.exp(-t * 16);
      out[i] += gain * Math.min(1, t / 0.0015) * (Math.tanh(ring * 1.7) * 0.6 + snap * 1.1 + thump * C.kick);
    }
  }
  const d = Math.floor(0.021 * rate); // short echo: the metallic tail
  for (let i = d; i < n; i++) out[i] += out[i - d] * 0.3;
  const fade = Math.floor(0.04 * rate); for (let i = 0; i < fade; i++) out[n - 1 - i] *= i / fade;
  return normalise(out, 0.75);
}

/** Every sound the game needs, three takes of each: { kind: 'cannon' | 'flyby', ship, data }. */
export function* renderAll(rate) {
  for (const seed of [101, 2203, 40507]) {
    for (const ship in TIE_CANNONS) yield { kind: 'cannon', ship, data: renderCannon(ship, rate, seed) };
    for (const ship in TIE_ENGINES) yield { kind: 'flyby', ship, data: renderFlyby(ship, rate, seed) };
  }
}

function normalise(a, peak) {
  let m = 0; for (const v of a) m = Math.max(m, Math.abs(v));
  for (let i = 0; i < a.length; i++) a[i] *= peak / m;
  return a;
}
