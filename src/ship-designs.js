// The detailed ships: X-Wing, Rebel transport and cruisers, Imperial gunboats and their turrets. Nose toward -Z.
// models.js wraps them for the game; tools/ship-viewer/ shows them on their own.
import * as THREE from 'three';
import { V, plating, plain, glow, bake, loft, chamfer, ellipse, builder, rng } from './ship-kit.js';
import { createExhaust } from './exhaust.js';

const once = (fn) => { let v; return () => (v ??= fn()); };
const COMMON = once(() => ({
  dark: plain(0x33353a, 0.75, 0.3), mid: plain(0x6b6c6c, 0.7, 0.25), black: plain(0x121316, 0.6, 0.3),
  metal: plain(0x8b8984, 0.45, 0.45), glass: plain(0x0b1016, 0.12, 0.35),
  ion: glow(0x9fd4ff, 1.5), red: glow(0xff5a3c, 1.5), warm: glow(0xffdca0), redLamp: glow(0xff3020)
}));

// ---------------------------------------------------------------- X-Wing
/** style 't65': the classic film fighter, worn. style 't70': the later model with split half-round engines. */
export function xwing(style = 't65') {
  const C = COMMON(), t70 = style === 't70';
  const hull = plating({ base: t70 ? 0xc9cdd0 : 0xcfcabd, seed: t70 ? 91 : 17, tile: 3.2, contrast: 0.07, grime: t70 ? 0.35 : 0.8, chips: t70 ? 8 : 30, minPanel: 34 });
  const paint = plating({ px: 512, base: t70 ? 0x24466e : 0x8a2a20, seed: 5, tile: 2.2, contrast: 0.07, grime: 0.6, chips: t70 ? 30 : 95, minPanel: 90 });
  const M = [C.dark, C.mid, C.mid, C.metal];
  const B = builder(), { root } = B;
  // fuselage: long flat-sided nose that swells gently into the body (one continuous skin)
  const S = (z, w, t, b, c = 0.42, y = 0) => ({ z, pts: chamfer(w, t, b, c, y) });
  const slim = t70 ? 0.88 : 1;
  const fuselage = B.add(loft([S(-5.35, 0.12, 0.05, 0.08, 0.5, -0.1), S(-5.2, 0.2 * slim, 0.09, 0.13, 0.5, -0.1), S(-4.6, 0.25 * slim, 0.12, 0.16, 0.45, -0.09), S(-2.6, 0.36 * slim, 0.22, 0.24, 0.42, -0.05), S(-1.15, 0.45, 0.31, 0.32), S(-0.5, 0.5, 0.36, 0.38), S(0.9, 0.53, 0.44, 0.43), S(2.9, 0.53, 0.44, 0.43), S(3.15, 0.47, 0.38, 0.38)]), hull);
  B.tube(C.metal, 0.02, 0.03, -5.75, -5.3, 0, -0.1, 6);
  for (const s of [-1, 1]) { // nose side stripe, torpedo tube in the lower flank, side trench with machinery
    B.bar(paint, V(s * 0.262 * slim, -0.09, -4.5), V(s * 0.445, 0, -1.35), 0.02, 0.1);
    B.tube(C.dark, 0.075, 0.075, -1.5, -0.2, s * 0.43, -0.27, 12); B.disc(C.black, 0.055, s * 0.43, -0.27, -1.51, false);
    B.box(C.dark, 0.03, 0.16, 2.6, s * 0.525, 0.0, 1.45);
    B.greeble(M, V(s * 0.53, 0, 1.45), V(0, 0, 1.25), V(0, 0.075, 0), V(s, 0, 0), 46, 0.03, 0.16, 0.06, 11 + s);
  }
  // canopy: long raked windscreen, framed panes, solid fairing behind
  const K = (z, w0, w1, h, y = 0.33) => ({ z, pts: [[-w1, y + h], [w1, y + h], [w0, y], [-w0, y]] });
  B.add(loft([K(-1.5, 0.27, 0.2, 0.0, 0.29), K(-0.62, 0.35, 0.2, 0.33), K(0.3, 0.36, 0.21, 0.4)]), C.glass);
  B.add(loft([K(0.3, 0.37, 0.22, 0.41), K(0.55, 0.38, 0.24, 0.36), K(1.15, 0.4, 0.3, 0.14)]), hull);
  for (const s of [-1, 1]) {
    B.bar(hull, V(s * 0.2, 0.3, -1.5), V(s * 0.2, 0.665, -0.62), 0.035);
    B.bar(hull, V(s * 0.2, 0.665, -0.62), V(s * 0.215, 0.74, 0.3), 0.035);
    B.bar(hull, V(s * 0.28, 0.3, -1.5), V(s * 0.37, 0.34, 0.3), 0.045);
    for (const [z, h] of [[-0.62, 0.665], [-0.15, 0.705]]) B.bar(hull, V(s * 0.2, h, z), V(s * 0.36, 0.34, z), 0.03);
  }
  for (const [z, h] of [[-0.62, 0.67], [-0.15, 0.705], [0.28, 0.74]]) B.bar(hull, V(-0.21, h, z), V(0.21, h, z), 0.035);
  // astromech: only the dome shows
  const droid = plain(0xb9bcc0, 0.4, 0.35), droidC = plain(t70 ? 0xc06a22 : 0x2b4f86, 0.5, 0.2);
  B.tube(C.dark, 0.3, 0.3, 0, 0.05).rotation.x = Math.PI / 2; root.children.at(-1).position.set(0, 0.45, 1.5);
  B.add(new THREE.SphereGeometry(0.23, 24, 12, 0, 6.3, 0, 1.6), droid, 0, 0.46, 1.5);
  for (let k = 0; k < 7; k++) { const a = (k / 7) * 6.28; B.box(droidC, 0.1, 0.07, 0.03, Math.sin(a) * 0.215, 0.56, 1.5 + Math.cos(a) * 0.215, -0.45, a, 0); }
  B.add(new THREE.SphereGeometry(0.045, 10, 8), C.black, 0.02, 0.6, 1.32);
  // spine and stern: this is what the chase camera looks at all game long
  B.box(C.mid, 0.3, 0.06, 1.0, 0, 0.455, 2.4);
  B.greeble(M, V(0, 0.46, 2.4), V(0.32, 0, 0), V(0, 0, 0.62), V(0, 1, 0), 60, 0.03, 0.17, 0.1, 23);
  B.box(C.dark, 0.78, 0.6, 0.06, 0, 0, 3.15);
  B.greeble(M, V(0, 0, 3.17), V(0.36, 0, 0), V(0, 0.27, 0), V(0, 0, 1), 75, 0.03, 0.17, 0.12, 31);

  const wings = [], flames = [], muzzleOffsets = [], tips = [];
  // parts that light up blue during a laser boost: remembered here, because baking merges the meshes away
  const lit = [], glows = (parent, mesh) => { mesh.updateMatrix(); lit.push([parent, mesh.geometry.clone().applyMatrix4(mesh.matrix)]); };
  glows(root, fuselage);
  const exhaust = createExhaust('red');
  for (const [sx, sy, ang] of [[1, 1, 0.27], [-1, 1, -0.27], [1, -1, -0.27], [-1, -1, 0.27]]) {
    const pv = new THREE.Group(); pv.userData.mergeBoundary = true; pv.position.set(sx * 0.43, sy * 0.1, 1.85); pv.rotation.z = ang; root.add(pv);
    const W = builder(pv);
    // thin slab wing, blunt edges, tapering in chord and thickness
    const wing = (x0, x1, a0, a1, b0, b1, t0, t1, m, yo = 0) => { // spanwise loft, built along z then turned onto x
      const g = loft([{ z: x0, pts: [[a0, t0 * 0.4], [a0 + 0.1, t0], [b0 - 0.06, t0], [b0, t0 * 0.5], [b0, -t0 * 0.5], [b0 - 0.06, -t0], [a0 + 0.1, -t0], [a0, -t0 * 0.4]] }, { z: x1, pts: [[a1, t1 * 0.4], [a1 + 0.1, t1], [b1 - 0.06, t1], [b1, t1 * 0.5], [b1, -t1 * 0.5], [b1 - 0.06, -t1], [a1 + 0.1, -t1], [a1, -t1 * 0.4]] }]);
      g.rotateY(Math.PI / 2); // z -> x, x -> -z
      g.scale(1, 1, -1); if (sx < 0) g.scale(-1, 1, 1);
      const flips = sx < 0 ? 2 : 1; if (flips % 2) { const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i += 3) for (const at of [p, n]) { const q = [at.getX(i + 1), at.getY(i + 1), at.getZ(i + 1)]; at.setXYZ(i + 1, at.getX(i + 2), at.getY(i + 2), at.getZ(i + 2)); at.setXYZ(i + 2, ...q); } }
      return W.add(g, m, 0, yo, 0);
    };
    const f0 = -1.0, f1 = -0.42, r0 = 1.0, r1 = 0.86; // leading and trailing edge at root and tip
    glows(pv, wing(0.05, 3.42, f0, f1, r0, r1, 0.052, 0.036, hull));
    const fz = (x) => f0 + ((f1 - f0) * (x - 0.05)) / 3.37, rz = (x) => r0 + ((r1 - r0) * (x - 0.05)) / 3.37;
    // squadron markings: chordwise bars, worn through to primer, just proud of the skin
    const bars = t70 ? [[1.75, 2.75, 0.02, 0.3]] : [[2.02, 2.16], [2.26, 2.4], [2.5, 2.64], [2.74, 2.88], [2.98, 3.12]];
    for (const [a, b, u0 = 0.03, u1 = 0.42] of bars) { const L = (x, u) => fz(x) + (rz(x) - fz(x)) * u; wing(a, b, L(a, u0), L(b, u0), L(a, u1), L(b, u1), 0.05, 0.046, paint); }
    // inner face of each foil (seen when the X is open): exposed structure and pipe runs
    // (one open bay with a dark floor and a frame, so the parts read as machinery behind a removed panel)
    const bay = (y, x, z, hx, hz, n, sd) => { W.box(C.black, hx * 2, 0.012, hz * 2, sx * x, y, z); W.greeble(M, V(sx * x, y, z), V(hx, 0, 0), V(0, 0, hz), V(0, Math.sign(y), 0), n, 0.05, 0.24, 0.045, sd); for (const q of [-1, 1]) { W.box(hull, hx * 2 + 0.06, 0.05, 0.03, sx * x, y, z + q * hz); W.box(hull, 0.03, 0.05, hz * 2, sx * x + q * hx, y, z); } };
    bay(-sy * 0.05, 1.5, 0.28, 0.36, 0.38, 70, 41 + sx + sy * 3);
    for (const x of [1.35, 1.9]) W.bar(C.dark, V(sx * x, sy * 0.05, fz(x) + 0.12), V(sx * x, sy * 0.05, rz(x) - 0.05), 0.018);
    // engine: wide intake drum, banded mid-section, then a much thinner exhaust pipe
    const ex = sx * 0.72, ey = sy * (t70 ? 0.06 : 0.3);
    if (t70) { // half-round housings that make one full circle when the foils close
      const half = (m, ra, rb, z0, z1) => { const g = new THREE.CylinderGeometry(rb, ra, z1 - z0, 20, 1, false, 0, Math.PI); g.rotateX(Math.PI / 2); g.rotateZ(Math.PI / 2); const p = g.attributes.position; let up = 0; for (let i = 0; i < p.count; i++) up += p.getY(i); if (up * sy < 0) g.rotateZ(Math.PI); return W.add(g, m, ex, ey, (z0 + z1) / 2); };
      glows(pv, half(hull, 0.43, 0.43, -1.15, -0.2)); half(C.black, 0.36, 0.36, -1.17, -1.1); half(C.dark, 0.38, 0.36, -0.2, 0.1); half(hull, 0.4, 0.34, 0.1, 1.2); half(C.mid, 0.3, 0.24, 1.2, 2.0);
      W.box(C.dark, 0.8, 0.05, 2.9, ex, ey - sy * 0.0, 0.4);
      W.tube(C.metal, 0.15, 0.19, 1.7, 2.35, ex, ey + sy * 0.13, 18, true); W.disc(C.red, 0.15, ex, ey + sy * 0.13, 2.15);
    } else {
      W.tube(hull, 0.35, 0.37, -1.2, -0.98, ex, ey, 26, true); W.tube(hull, 0.37, 0.36, -0.98, -0.12, ex, ey, 26);
      W.disc(C.black, 0.34, ex, ey, -1.0, false); W.ring(hull, 0.35, 0.025, ex, ey, -1.2, 26);
      for (let k = 0; k < 9; k++) { const b = W.box(C.mid, 0.022, 0.27, 0.05, ex, ey, -1.05, 0, 0, (k / 9) * 6.283); b.translateY(0.19); }
      W.tube(C.mid, 0.09, 0.12, -1.16, -0.98, ex, ey, 14);
      W.tube(C.dark, 0.32, 0.32, -0.12, 0.02, ex, ey, 24); W.tube(hull, 0.33, 0.31, 0.02, 0.62, ex, ey, 24); W.tube(C.dark, 0.27, 0.27, 0.62, 0.72, ex, ey, 22); W.tube(C.metal, 0.29, 0.2, 0.72, 1.02, ex, ey, 22);
      W.tube(hull, 0.185, 0.175, 1.02, 2.1, ex, ey, 20);
      for (const z of [1.2, 1.42, 1.64]) W.ring(C.mid, 0.185, 0.018, ex, ey, z, 20);
      W.tube(C.metal, 0.19, 0.21, 2.1, 2.42, ex, ey, 20, true); W.disc(C.red, 0.165, ex, ey, 2.2);
      W.greeble(M, V(ex, ey + sy * 0.32, 0.3), V(0.13, 0, 0), V(0, 0, 0.42), V(0, sy, 0), 24, 0.03, 0.14, 0.07, 71 + sx + sy * 3);
      W.box(hull, 0.34, 0.24, 1.5, ex, ey - sy * 0.2, 0.15);
    }
    // wingtip cannon: breech, long thin barrel, flash-back dish near the muzzle
    const tx = sx * 3.45;
    W.tube(hull, 0.07, 0.1, -0.75, -0.35, tx, 0, 14); W.tube(hull, 0.1, 0.1, -0.35, 0.75, tx, 0, 14); W.tube(C.dark, 0.085, 0.05, 0.75, 1.15, tx, 0, 12);
    for (const z of [-0.2, 0.05, 0.5]) W.ring(C.dark, 0.1, 0.014, tx, 0, z, 14);
    glows(pv, W.tube(C.metal, 0.032, 0.04, -3.3, -0.75, tx, 0, 10)); W.tube(C.mid, 0.05, 0.05, -1.5, -1.2, tx, 0, 10);
    W.tube(C.mid, 0.105, 0.045, -3.22, -3.1, tx, 0, 14); W.tube(C.metal, 0.018, 0.02, -3.65, -3.2, tx, 0, 8);
    // exhaust plume (transparent parts are not merged)
    const fl = exhaust.make(t70 ? 0.17 : 0.18); fl.position.set(ex, t70 ? ey + sy * 0.13 : ey, t70 ? 2.2 : 2.24);
    pv.add(fl); flames.push(fl); wings.push(pv);
    const muzzle = new THREE.Object3D(); muzzle.position.set(tx, 0, -3.67); pv.add(muzzle); muzzleOffsets.push(muzzle);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff4422, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    tip.position.copy(muzzle.position); pv.add(tip); tips.push(tip);
  }
  root.userData = { wings, engineFlames: flames, exhaust, muzzleOffsets, tips, lit };
  return bake(root);
}

// ---------------------------------------------------------------- Rebel fleet
/** GR-75 style evacuation transport: two long shell halves around racks of cargo pods, bridge pod aft on top. */
export function gr75() {
  const C = COMMON(), B = builder();
  const hull = plating({ base: 0xb0a794, seed: 29, tile: 9, contrast: 0.09, grime: 0.9, chips: 24, minPanel: 26 });
  const pod = plating({ px: 512, base: 0x7d715f, seed: 43, tile: 4, contrast: 0.16, grime: 0.6, minPanel: 40 });
  const pod2 = plating({ px: 512, base: 0x6f3b2d, seed: 47, tile: 4, contrast: 0.12, grime: 0.7, chips: 40, minPanel: 60 });
  const M = [C.dark, C.mid, pod, C.metal];
  // outline from above: a long flat-iron, blunt prow, widest two thirds back
  const prof = [[-14, 1.2, 0.3], [-13.4, 2.4, 0.65], [-12, 3.5, 1.05], [-9, 4.7, 1.6], [-4, 5.5, 2.05], [2, 5.8, 2.3], [8, 5.4, 2.2], [12, 4.5, 1.9], [13.4, 3.9, 1.7]];
  const shell = (sy, k, m) => B.add(loft(prof.map(([z, w, h]) => ({ z, pts: Array.from({ length: 25 }, (_, i) => { const a = (Math.PI * i) / 24, c = Math.cos(a), s = Math.sin(a); return [Math.sign(c) * Math.abs(c) ** 0.8 * w * k, sy * (0.75 + s ** 0.72 * h * k)]; }) })), { smooth: true, closed: false }), m);
  shell(1, 1, hull); shell(-1, 0.94, hull);
  for (const sy of [1, -1]) for (let i = 0; i < prof.length - 1; i++) for (const s of [-1, 1]) { // thick rim of each half
    const k = sy > 0 ? 1 : 0.94, [a, b] = [prof[i], prof[i + 1]]; B.bar(hull, V(s * a[1] * k, sy * 0.75, a[0]), V(s * b[1] * k, sy * 0.75, b[0]), 0.22, 0.2);
  }
  // central spar, and cargo pods showing in the gap all the way round
  B.box(C.dark, 5.6, 0.9, 22, 0, 0, 1.5);
  const R = rng(77);
  for (const s of [-1, 1]) for (let z = -11; z < 12.4; z += 0.98) {
    let i = 0; while (i < prof.length - 2 && z > prof[i + 1][0]) i++; const t = (z - prof[i][0]) / (prof[i + 1][0] - prof[i][0]), w = prof[i][1] + (prof[i + 1][1] - prof[i][1]) * t;
    B.box(R() < 0.16 ? pod2 : pod, 1.3, 1.2 + R() * 0.14, 0.84, s * (w - 0.78 - R() * 0.12), 0, z); B.box(C.dark, 0.05, 1.3, 0.08, s * (w - 0.12), 0, z + 0.46);
  }
  // dorsal trench of machinery, plus raised plates
  B.box(C.dark, 1.1, 0.3, 15, 0, 2.95, 1, -0.012); B.greeble(M, V(0, 3.05, 1.5), V(0.5, 0, 0), V(0, 0, 7), V(0, 1, 0), 150, 0.1, 0.7, 0.32, 13);
  B.greeble(M, V(0, -2.75, 2), V(0.9, 0, 0), V(0, 0, 6), V(0, -1, 0), 90, 0.12, 0.8, 0.4, 15);
  for (const [x, z, w, d] of [[2.2, -3, 1.3, 2.6], [-2.2, 1, 1.3, 3.4], [2.3, 5, 1.1, 2.2]]) B.box(hull, w, 0.16, d, x, 2.72, z, 0, 0, x > 0 ? -0.2 : 0.2);
  // bridge pod aft on a short neck
  B.box(C.mid, 0.9, 1.3, 1.6, 0, 3.4, 9.6); B.add(loft([{ z: 7.4, pts: chamfer(0.6, 0.2, 0.25, 0.5, 4.3) }, { z: 8.3, pts: chamfer(1.15, 0.5, 0.42, 0.45, 4.35) }, { z: 10.6, pts: chamfer(1.15, 0.55, 0.45, 0.45, 4.35) }, { z: 11.4, pts: chamfer(0.75, 0.35, 0.3, 0.45, 4.35) }]), hull);
  B.box(C.warm, 1.0, 0.09, 0.05, 0, 4.62, 7.98, -0.32); B.tube(C.metal, 0.03, 0.03, 0, 1.6).rotation.x = Math.PI / 2; B.root.children.at(-1).position.set(0.5, 5.5, 10.4);
  // stern bulkhead with the cluster of seven engines
  B.add(loft([{ z: 12.6, pts: ellipse(3.3, 1.9, 28) }, { z: 13.5, pts: ellipse(3.2, 1.8, 28) }]), C.dark); B.greeble(M, V(0, 0, 13.5), V(2.6, 0, 0), V(0, 1.3, 0), V(0, 0, 1), 90, 0.1, 0.6, 0.3, 19);
  for (const [x, y, r] of [[0, 0, 0.78], [-1.55, 0.55, 0.52], [1.55, 0.55, 0.52], [-1.55, -0.6, 0.52], [1.55, -0.6, 0.52], [-2.55, 0, 0.38], [2.55, 0, 0.38]]) { B.tube(C.mid, r * 0.9, r, 13.3, 14.4, x, y, 20, true); B.ring(C.metal, r, 0.05, x, y, 14.4); B.disc(C.ion, r * 0.82, x, y, 14.0); }
  return bake(B.root);
}

/** Nebulon-B style escort frigate: tall slab of a bow, long thin connecting spine, heavy engine block aft. */
export function nebulon() {
  const C = COMMON(), B = builder();
  const hull = plating({ base: 0xa9abaa, seed: 61, tile: 22, contrast: 0.1, grime: 0.6, windows: 46, minPanel: 18 });
  const hull2 = plating({ px: 512, base: 0x8d8f8e, seed: 67, tile: 15, contrast: 0.13, grime: 0.6, windows: 26, minPanel: 18 });
  const mark = plating({ px: 512, base: 0x84352a, seed: 5, tile: 10, contrast: 0.08, grime: 0.6, chips: 60, minPanel: 90 });
  const M = [hull2, hull2, C.mid, C.dark];
  const O = (z, w, t, b, c = 0.35, y = 0) => ({ z, pts: chamfer(w, t, b, c, y) });
  // bow: stacked, narrow and very tall; stepped down to the long ventral blade
  B.add(loft([O(-52, 2.2, 3, 5, 0.5, 1), O(-48, 4.4, 6.5, 9, 0.2, 1), O(-38, 5.6, 8.5, 12, 0.16, 1), O(-26, 5.6, 8, 12, 0.16, 1), O(-21, 3.6, 5, 7, 0.4, 1)]), hull);
  B.add(loft([O(-46, 1.6, 0, 9, 0.3, -10), O(-42, 3.2, 0, 13, 0.3, -10), O(-33, 3.4, 0, 14, 0.3, -10), O(-27, 1.8, 0, 9, 0.3, -10)]), hull2);
  B.box(hull, 2, 12, 3.6, 0, -27, -36); B.box(C.mid, 0.6, 12, 0.8, 0, -37, -36.5); B.box(C.mid, 0.4, 7, 0.4, 0.9, -33, -34.5);
  B.box(hull2, 8.6, 3.4, 13, 0, 10.4, -33); B.box(hull, 5, 2.6, 8, 0, 13, -32); B.box(C.warm, 4.2, 0.35, 0.2, 0, 13.4, -36.1); B.box(C.mid, 0.35, 6, 0.35, 1.2, 17, -30); B.box(C.mid, 0.25, 4, 0.25, -1.2, 16, -30);
  for (const s of [-1, 1]) {
    B.box(hull2, 1.6, 7, 11, s * 6.4, 1, -33); B.box(mark, 0.25, 2.2, 10.5, s * 7.25, 3.2, -33);
    B.greeble(M, V(s * 6.2, -3, -33), V(0, 0, 8), V(0, 7, 0), V(s, 0, 0), 130, 0.4, 3, 0.8, 101 + s); B.greeble(M, V(s * 3.4, -16, -36), V(0, 0, 4.5), V(0, 5, 0), V(s, 0, 0), 50, 0.4, 2, 0.6, 107 + s);
    B.box(C.dark, 0.3, 2.6, 5, s * 7.25, -1.4, -33); // docking bay
  }
  // spine: thin and structural
  B.add(loft([O(-23, 2.0, 1.8, 2.2, 0.4, 0), O(-10, 1.35, 1.2, 1.6, 0.4, 0), O(12, 1.35, 1.2, 1.6, 0.4, 0), O(20, 2.4, 2, 2.6, 0.4, 0)]), hull2);
  B.bar(C.mid, V(0, 2.4, -20), V(0, 2.4, 18), 0.6); B.bar(C.mid, V(0, -2.8, -20), V(0, -2.8, 18), 0.8);
  for (let z = -18; z <= 16; z += 3.1) { B.box(C.dark, 3.2, 4.6, 0.5, 0, -0.2, z); } for (const s of [-1, 1]) B.greeble(M, V(s * 1.35, -0.2, -1), V(0, 0, 17), V(0, 1.1, 0), V(s, 0, 0), 110, 0.3, 1.8, 0.6, 113 + s);
  B.greeble(M, V(0, 1.4, -1), V(1, 0, 0), V(0, 0, 17), V(0, 1, 0), 70, 0.3, 1.6, 0.7, 117);
  // engine block: broad, layered, seven thrusters
  B.add(loft([O(16, 3, 3, 3.4, 0.4), O(21, 8.5, 6, 6.5, 0.3), O(27, 10.5, 7.5, 8, 0.28), O(43, 10.5, 7.5, 8, 0.28), O(46, 9.4, 6.6, 7, 0.28)]), hull);
  B.box(hull2, 14, 3, 17, 0, 8.6, 34); B.box(hull, 8, 3.2, 11, 0, 11.4, 35); B.box(hull2, 4, 4.4, 5, 0, 14.6, 37); B.box(C.mid, 0.4, 9, 0.4, 0.8, 20, 38); B.box(C.mid, 5, 0.3, 0.3, 0.8, 21.5, 38);
  B.box(hull2, 11, 3.6, 17, 0, -9.4, 34); B.box(C.mid, 6, 3, 9, 0, -12, 35);
  for (const s of [-1, 1]) {
    B.box(hull2, 3, 8.5, 18, s * 11.6, 0, 35); B.box(mark, 0.25, 2.2, 12, s * 13.2, 2.4, 34); B.greeble(M, V(s * 13.1, -1.4, 35), V(0, 0, 8.5), V(0, 2.4, 0), V(s, 0, 0), 90, 0.4, 2.6, 0.8, 127 + s);
    B.greeble(M, V(s * 8.4, 7.4, 34), V(2, 0, 0), V(0, 0, 9), V(0, 1, 0), 50, 0.4, 2.2, 0.8, 131 + s);
    for (const [y, z] of [[5, -42], [5, -26], [8.2, 27], [-9, 27]]) turret(B, s * (z < 0 ? 5.4 : 8.6), y + (y > 0 ? 1.6 : -1), z, 0.9, hull2, C.dark, y > 0 ? 1 : -1);
  }
  B.greeble(M, V(0, 10.2, 34), V(6.6, 0, 0), V(0, 0, 8), V(0, 1, 0), 90, 0.4, 2.4, 0.8, 137);
  B.box(C.dark, 19, 12, 1, 0, -0.3, 46.2); B.greeble(M, V(0, -0.3, 46.6), V(9, 0, 0), V(0, 5.6, 0), V(0, 0, 1), 110, 0.4, 2.4, 1, 139);
  for (const [x, y, r] of [[0, 2.6, 2.3], [-6, 2.6, 2.3], [6, 2.6, 2.3], [-3, -3, 2], [3, -3, 2], [-8, -3.2, 1.4], [8, -3.2, 1.4]]) { B.tube(C.mid, r * 0.86, r, 46, 49.6, x, y, 24, true); B.ring(C.metal, r, 0.16, x, y, 49.6); B.disc(C.ion, r * 0.82, x, y, 48.3); }
  return bake(B.root);
}
function turret(B, x, y, z, k, m, d, up = 1) {
  B.add(new THREE.CylinderGeometry(k, k * 1.15, k * 0.5, 12), d, x, y, z); B.box(m, k * 1.5, k * 0.8, k * 1.6, x, y + up * k * 0.5, z);
  for (const s of [-1, 1]) B.tube(d, k * 0.1, k * 0.14, z - k * 2.6, z - k * 0.6, x + s * k * 0.35, y + up * k * 0.55, 8);
}

/** Mon Calamari style star cruiser: one long organic hull, no two bulges alike. */
export function moncal() {
  const C = COMMON(), B = builder();
  const hull = plating({ base: 0x9aa0a2, seed: 83, tile: 26, contrast: 0.09, grime: 0.55, windows: 70, minPanel: 16 });
  const hull2 = plating({ px: 512, base: 0x8c8478, seed: 89, tile: 20, contrast: 0.12, grime: 0.6, windows: 40, minPanel: 16 });
  const M = [hull, hull2, C.mid, C.dark];
  const prof = [[-52, 0.6, 0.5, -1], [-50.5, 3.2, 2.4, -1], [-46, 6.2, 4.6, -0.8], [-38, 8.6, 6.4, -0.4], [-24, 10.4, 7.8, 0.2], [-8, 11.2, 8.8, 0.6], [8, 12.2, 9.4, 0.6], [22, 12.6, 9.2, 0.3], [34, 10.8, 7.8, 0], [42, 8.4, 6, 0], [45, 7.4, 5.2, 0]];
  const R = rng(311);
  B.add(loft(prof.map(([z, w, h, y]) => ({ z, pts: ellipse(w, h, 48).map(([x, q]) => [x, y + (q < 0 ? q * 0.82 : q)]) })), { smooth: true }), hull);
  const at = (z) => { let i = 0; while (i < prof.length - 2 && z > prof[i + 1][0]) i++; const t = (z - prof[i][0]) / (prof[i + 1][0] - prof[i][0]); return [1, 2, 3].map((k) => prof[i][k] + (prof[i + 1][k] - prof[i][k]) * t); };
  const blister = (z, a, rx, ry, rz, m) => { const [w, h, y] = at(z); const o = B.add(new THREE.SphereGeometry(1, rx > 1.5 ? 26 : 9, rx > 1.5 ? 16 : 6), m, Math.cos(a) * w * 0.93, y + Math.sin(a) * h * (a < 0 ? 0.78 : 0.93), z); o.scale.set(rx, ry, rz); o.rotation.z = Math.atan2(Math.sin(a) * w, Math.cos(a) * h) - Math.PI / 2; };
  for (const [z, a, rx, ry, rz] of [[-30, 0.35, 3, 1.6, 9], [-30, 2.8, 2.6, 1.5, 7], [-14, 0.15, 3.6, 2.2, 10], [-10, 3.05, 3.8, 2.3, 12], [6, 0.7, 3, 1.7, 8], [10, 2.5, 3.2, 1.8, 7], [20, 0.05, 4, 2.6, 12], [22, 3.15, 4, 2.6, 11], [-20, 1.35, 3, 1.4, 8], [2, 1.8, 3.4, 1.5, 9], [26, 1.4, 3.6, 2, 8], [-22, -0.8, 3, 1.6, 9], [-18, -2.4, 3, 1.6, 8], [8, -0.9, 3.6, 2, 11], [12, -2.2, 3.4, 2, 10], [-40, 1.7, 1.8, 1, 5], [32, 0.8, 2.4, 1.5, 6], [33, 2.4, 2.2, 1.4, 5]]) blister(z, a, rx, ry, rz, R() < 0.4 ? hull2 : hull);
  for (let i = 0; i < 90; i++) { const z = -44 + R() * 84, a = R() * 6.28 - Math.PI, s = 0.3 + R() * 0.8; blister(z, a, s, s * 0.6, s * (1 + R() * 2), R() < 0.5 ? hull2 : C.mid); }
  // machinery trench along each flank, observation blister, command pod
  for (const s of [-1, 1]) for (let i = 2; i < prof.length - 2; i++) { const [a, b] = [prof[i], prof[i + 1]]; const c = V((s * (a[1] + b[1])) / 2, (a[3] + b[3]) / 2 - 0.6, (a[0] + b[0]) / 2), u = V((s * (b[1] - a[1])) / 2, 0, (b[0] - a[0]) / 2); B.greeble(M, c, u, V(0, 0.8, 0), V(s, 0, 0), 26, 0.4, 2, 0.8, 211 + i * 7 + s); }
  B.add(new THREE.SphereGeometry(1, 24, 14), hull2, 0, 10.6, 25).scale.set(3, 1.8, 6); B.add(new THREE.SphereGeometry(1, 20, 12), C.glass, 0, 11.6, 20.6).scale.set(1.5, 0.9, 1.6); B.box(C.mid, 0.3, 6, 0.3, 0.6, 14, 28); B.box(C.mid, 0.2, 4, 0.2, -0.8, 13.5, 29);
  // engines: a ring of large bells around the tail
  B.add(loft([{ z: 44.6, pts: ellipse(7.4, 5.2, 32) }, { z: 46, pts: ellipse(6.6, 4.6, 32) }]), C.dark); B.greeble(M, V(0, 0, 46), V(4.5, 0, 0), V(0, 3, 0), V(0, 0, 1), 60, 0.4, 2, 0.8, 223);
  for (const [x, y, r] of [[-4.2, 1.9, 1.9], [4.2, 1.9, 1.9], [-4.2, -2, 1.9], [4.2, -2, 1.9], [0, 2.9, 1.4], [0, -2.9, 1.4], [-10, 0.3, 1.7], [10, 0.3, 1.7]]) { const z = Math.abs(x) > 8 ? 37 : 45.6; if (z < 40) B.add(new THREE.SphereGeometry(1, 20, 12), hull, x, y, 31).scale.set(2.2, 2.2, 8); B.tube(C.mid, r * 0.85, r, z, z + 3, x, y, 24, true); B.ring(C.metal, r, 0.14, x, y, z + 3); B.disc(C.ion, r * 0.8, x, y, z + 2); }
  return bake(B.root);
}

// ---------------------------------------------------------------- Imperial gunboat
const IMP = once(() => ({
  hull: plating({ base: 0x8b9097, seed: 151, tile: 8, contrast: 0.09, grime: 0.4, windows: 26, minPanel: 22 }),
  hull2: plating({ px: 512, base: 0x676c74, seed: 157, tile: 6, contrast: 0.13, grime: 0.45, minPanel: 22 }),
  panel: plating({ px: 512, base: 0x23262b, seed: 163, tile: 2.6, contrast: 0.16, grime: 0.1, minPanel: 60, rough: 0.4, metal: 0.3 })
}));
/** Gunboat turret: a low armoured mount with twin barrels along -Z (the game aims it as a whole). */
export function gunTurret() {
  const C = COMMON(), I = IMP(), B = builder(), x = 0, y = 0, z = 0;
  B.add(new THREE.CylinderGeometry(1.0, 1.12, 0.4, 20), C.dark, x, y - 0.1, z);
  B.add(loft([{ z: -1, pts: chamfer(0.5, 0.35, 0.1, 0.4) }, { z: -0.2, pts: chamfer(0.85, 0.6, 0.1, 0.4) }, { z: 0.8, pts: chamfer(0.8, 0.55, 0.1, 0.4) }]), I.hull2, x, y + 0.2, z);
  for (const s of [-1, 1]) { B.tube(C.metal, 0.055, 0.08, z - 2.7, z - 0.7, x + s * 0.3, y + 0.42, 10); B.tube(C.dark, 0.09, 0.09, z - 2.75, z - 2.45, x + s * 0.3, y + 0.42, 10); }
  B.box(C.redLamp, 0.12, 0.06, 0.04, x, y + 0.62, z - 0.72);
  bake(B.root);
  B.root.userData.muzzles = [-1, 1].map((s) => V(s * 0.3, 0.42, -2.8));
  return B.root;
}

/** Raider-corvette style gunboat: dagger bow, stepped superstructure, black panelled fins on the flanks. */
export function raider() {
  const C = COMMON(), I = IMP(), B = builder(), M = [I.hull2, I.hull2, C.mid, C.dark];
  const D = (z, w, t, b, e = 0.12) => ({ z, pts: [[-w * 0.3, t], [w * 0.3, t], [w, e], [w, -e], [w * 0.35, -b], [-w * 0.35, -b], [-w, -e], [-w, e]] });
  B.add(loft([D(-12.5, 0.15, 0.1, 0.1, 0.05), D(-9, 1.05, 0.62, 0.55), D(-3, 2.45, 1.35, 1.1), D(3, 3.3, 1.75, 1.45), D(9.5, 3.3, 1.7, 1.4), D(10.6, 2.8, 1.4, 1.2)]), I.hull);
  for (const s of [-1, 1]) { // notch line along the dagger's edge
    B.bar(C.dark, V(s * 0.2, 0, -12.2), V(s * 3.33, 0, 3), 0.1, 0.16); B.greeble(M, V(s * 3.32, 0, 6), V(0, 0, 3.2), V(0, 0.12, 0), V(s, 0, 0), 26, 0.1, 0.6, 0.22, 401 + s);
    B.greeble(M, V(s * 1.5, 1.3, 4), V(0.55, -0.32, 0), V(0, 0, 4), V(s * 0.5, 0.86, 0), 60, 0.12, 0.7, 0.24, 407 + s);
  }
  B.add(loft([D(-7, 0.35, 0.95, 0, 0.5), D(-5, 0.95, 1.75, 0, 0.6), D(3, 1.25, 2.3, 0, 0.8), D(9.4, 1.25, 2.3, 0, 0.8)]), I.hull2);
  B.greeble(M, V(0, 2.25, 0.8), V(0.32, 0, 0), V(0, 0, 2.4), V(0, 1, 0), 40, 0.1, 0.6, 0.25, 419);
  // command tower
  B.add(loft([{ z: 4.4, pts: chamfer(0.9, 0.5, 1, 0.3, 2.7) }, { z: 5.3, pts: chamfer(1.35, 0.9, 1, 0.3, 2.7) }, { z: 8.6, pts: chamfer(1.35, 0.9, 1, 0.3, 2.7) }]), I.hull);
  B.box(C.warm, 1.5, 0.1, 0.05, 0, 3.14, 4.78, -0.42); for (const s of [-1, 1]) { B.box(I.hull2, 0.5, 0.45, 1.5, s * 1.5, 3.1, 7.2); B.box(C.mid, 0.07, 1.7, 0.07, s * 0.8, 4.4, 8.2); }
  // side weapon sponsons on pylons, with black radiator fins above and below
  for (const s of [-1, 1]) {
    B.box(I.hull2, 1.6, 0.5, 3.4, s * 3.3, 0, 2); B.add(loft([{ z: -3.4, pts: chamfer(0.18, 0.14, 0.14, 0.4) }, { z: -1.6, pts: chamfer(0.55, 0.5, 0.5, 0.4) }, { z: 5.6, pts: chamfer(0.6, 0.55, 0.55, 0.4) }, { z: 7.2, pts: chamfer(0.38, 0.35, 0.35, 0.4) }]), I.hull, s * 4.25, 0, 0);
    for (const u of [-1, 1]) {
      const fin = (g0, m, t) => { const sh = new THREE.Shape(g0.map(([z, y]) => new THREE.Vector2(z, y))); const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false }); g.rotateY(-Math.PI / 2); g.translate(t / 2, 0, 0); const o = B.add(g, m, s * 4.55, u * 0.45, 0); o.rotation.z = u > 0 ? s * -0.3 : Math.PI + s * 0.3; return o; };
      const pts = [[2.4, 0], [4.2, 2.7], [8.9, 3.3], [8.2, 0]]; fin(pts, I.panel, 0.08);
      for (let k = 0; k < 4; k++) { const a = pts[k], b = pts[(k + 1) % 4]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const g = new THREE.BoxGeometry(0.18, 0.12, L); g.rotateX(-Math.atan2(b[1] - a[1], b[0] - a[0])); g.translate(0, (a[1] + b[1]) / 2, (a[0] + b[0]) / 2); const o = B.add(g, I.hull, s * 4.55, u * 0.45, 0); o.rotation.z = u > 0 ? s * -0.3 : Math.PI + s * 0.3; }
    }
    B.greeble(M, V(s * 4.86, 0, 2.2), V(0, 0, 3), V(0, 0.25, 0), V(s, 0, 0), 30, 0.1, 0.6, 0.2, 431 + s);
    B.tube(C.mid, 0.3, 0.38, 7, 8, s * 4.25, 0, 18, true); B.disc(C.ion, 0.3, s * 4.25, 0, 7.6);
    // hangar mouth under the hull edge
    B.box(C.black, 0.1, 0.6, 2.4, s * 2.55, -0.62, 3.2, 0, 0, s * -0.65); B.box(C.warm, 0.12, 0.05, 2.2, s * 2.62, -0.36, 3.2, 0, 0, s * -0.65);
  }
  B.greeble(M, V(0, -1.45, 4), V(1, 0, 0), V(0, 0, 5), V(0, -1, 0), 70, 0.15, 0.9, 0.35, 443);
  B.box(C.dark, 4.6, 2, 0.4, 0, 0.1, 10.6); B.greeble(M, V(0, 0.1, 10.8), V(2.2, 0, 0), V(0, 0.9, 0), V(0, 0, 1), 50, 0.1, 0.6, 0.3, 449);
  for (const [x, y, r] of [[-1.6, 0.1, 0.72], [0, 0.45, 0.62], [1.6, 0.1, 0.72], [0, -0.7, 0.42]]) { B.tube(C.mid, r * 0.84, r, 10.5, 12, x, y, 22, true); B.ring(C.metal, r, 0.05, x, y, 12); B.disc(C.ion, r * 0.8, x, y, 11.5); }
  return bake(B.root);
}

/** Gozanti-cruiser style gunboat: long armoured freighter hull, forked bow, big engines slung on the flanks. */
export function gozanti() {
  const C = COMMON(), I = IMP(), B = builder(), M = [I.hull2, I.hull2, C.mid, C.dark];
  const O = (z, w, t, b, c = 0.35, y = 0) => ({ z, pts: chamfer(w, t, b, c, y) });
  B.add(loft([O(-9.4, 1.3, 0.5, 0.45, 0.4), O(-7.6, 2.1, 1.05, 0.8, 0.4), O(-3, 2.6, 1.55, 1.05, 0.35), O(6, 2.6, 1.65, 1.1, 0.35), O(9.6, 2.1, 1.3, 0.9, 0.35), O(10.4, 1.7, 1, 0.7, 0.35)]), I.hull);
  for (const s of [-1, 1]) { // forked bow prongs around the bridge windows
    B.add(loft([O(-12.4, 0.22, 0.16, 0.2, 0.4), O(-11, 0.5, 0.4, 0.42, 0.4), O(-6.5, 0.75, 0.7, 0.6, 0.4)]), I.hull2, s * 1.55, -0.1, 0);
    B.greeble(M, V(s * 2.62, 0.2, 1.5), V(0, 0, 5), V(0, 0.6, 0), V(s, 0, 0), 80, 0.12, 0.9, 0.25, 501 + s);
  }
  B.box(C.warm, 1.5, 0.12, 0.06, 0, 0.62, -8.75, -0.5); B.box(C.dark, 1.7, 0.06, 0.4, 0, 0.72, -8.5, 0.3);
  // stepped dorsal deck and tower
  B.add(loft([O(-6.6, 0.8, 0.3, 0.5, 0.3, 1.5), O(-5.6, 1.35, 0.5, 0.5, 0.3, 1.5), O(8.4, 1.35, 0.55, 0.5, 0.3, 1.5)]), I.hull2); B.greeble(M, V(0, 2.02, 0.4), V(0.95, 0, 0), V(0, 0, 3.4), V(0, 1, 0), 90, 0.12, 0.8, 0.28, 509);
  B.add(loft([O(4.2, 0.8, 0.5, 0.9, 0.3, 2.7), O(5, 1.2, 1, 0.9, 0.3, 2.7), O(8.2, 1.2, 0.95, 0.9, 0.3, 2.7)]), I.hull); B.box(C.warm, 1.3, 0.1, 0.05, 0, 3.12, 4.5, -0.55);
  for (const s of [-1, 1]) {
    B.box(C.mid, 0.06, 1.8, 0.06, s * 0.9, 4.4, 7.9);
    // engine nacelle: big drum on a pylon, armoured cowl, intake grille
    B.box(I.hull2, 1.8, 0.7, 4.6, s * 3.0, 0, 2.6); B.tube(I.hull, 0.72, 1.02, -2.4, -0.8, s * 4.1, -0.35, 26); B.tube(I.hull, 1.02, 1.02, -0.8, 5.4, s * 4.1, -0.35, 26); B.tube(C.dark, 0.94, 0.94, 5.4, 5.8, s * 4.1, -0.35, 26); B.tube(I.hull2, 1.0, 0.8, 5.8, 8, s * 4.1, -0.35, 26);
    B.disc(C.black, 0.6, s * 4.1, -0.35, -2.42, false); B.ring(I.hull2, 0.7, 0.07, s * 4.1, -0.35, -2.4); for (let k = -2; k <= 2; k++) B.box(C.mid, 0.05, 1.1 - Math.abs(k) * 0.18, 0.06, s * 4.1 + k * 0.2, -0.35, -2.46);
    for (const z of [0.4, 2.6, 4.6]) B.ring(C.dark, 1.02, 0.045, s * 4.1, -0.35, z, 28); B.greeble(M, V(s * 5.05, -0.35, 2.4), V(0, 0, 2.6), V(0, 0.4, 0), V(s, 0, 0), 40, 0.1, 0.7, 0.22, 521 + s); B.box(I.hull2, 1.2, 0.35, 2.6, s * 4.03, 0.68, 1);
    B.tube(C.mid, 0.7, 0.84, 8, 9.2, s * 4.1, -0.35, 24, true); B.ring(C.metal, 0.84, 0.05, s * 4.1, -0.35, 9.2); B.disc(C.ion, 0.68, s * 4.1, -0.35, 8.7);
    // TIE docking rails below
    B.box(C.dark, 0.25, 0.8, 7, s * 1.2, -1.4, 1.5); for (let z = -1.4; z < 5; z += 1.6) B.box(C.mid, 0.9, 0.12, 0.2, s * 1.5, -1.75, z);
  }
  B.greeble(M, V(0, -1.08, 1.5), V(1, 0, 0), V(0, 0, 6), V(0, -1, 0), 80, 0.12, 0.8, 0.35, 541);
  B.box(C.dark, 3, 1.4, 0.3, 0, 0.1, 10.4); B.greeble(M, V(0, 0.1, 10.55), V(1.4, 0, 0), V(0, 0.6, 0), V(0, 0, 1), 34, 0.1, 0.5, 0.25, 547);
  for (const x of [-0.8, 0.8]) { B.tube(C.mid, 0.42, 0.52, 10.4, 11.4, x, 0.1, 20, true); B.disc(C.ion, 0.42, x, 0.1, 11.05); }
  return bake(B.root);
}
