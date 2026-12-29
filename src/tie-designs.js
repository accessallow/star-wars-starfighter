// The Imperial TIE ships: fighter, interceptor, bomber and Vader's Advanced x1. Nose toward -Z.
// Many fly at once, so every ship uses the same six materials (six draw calls) and only a few thousand triangles.
import * as THREE from 'three';
import { V, getShipTextures, plating, plain, glow, bake, loft, chamfer, builder } from './ship-kit.js';

/** The grey of the first film's models: planned blue, but shot in grey to suit the bluescreen. */
const GREY = { hull: 0xa6aaad, frame: 0x8b9094, solar: '#17191d', ridge: '#3a3e45' };
const RED = 0x9c2018;

/** Wing panels: rows of thin raised ridges. The texture repeats once per world unit. */
function solarPanel() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = GREY.solar; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8; i++) { g.fillStyle = GREY.ridge; g.fillRect(0, i * 32, 256, 7); g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, i * 32 + 7, 256, 5); }
  g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, 0, 4, 256); // cell joints
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  getShipTextures().push(t);
  return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 0.8, metalness: 0.05, side: THREE.DoubleSide });
}

let shared = null;
/** Materials of the standard ships, of Vader's darker one, and the elite versions of the hull and frame. */
function materials() {
  if (shared) return shared;
  // the darker hulls reuse the painted texture and only tint it
  const tint = (m, k) => { const t = m.clone(); t.color.setScalar(k); t.emissive.setScalar(k); return t; };
  const standard = {
    hull: plating({ px: 512, base: GREY.hull, seed: 37, tile: 2.6, contrast: 0.09, grime: 0.45, chips: 5, minPanel: 60 }),
    frame: plain(GREY.frame, 0.6, 0.25),
    solar: solarPanel(),
    dark: plain(0x3a3d42, 0.7, 0.3),
    glass: plain(0x0a0c10, 0.1, 0.4),
    glow: glow(0xff1c12, 0.95)
  };
  const vader = { ...standard, hull: tint(standard.hull, 0.55), frame: plain(new THREE.Color(GREY.frame).multiplyScalar(0.55).getHex(), 0.6, 0.25) };
  const elite = new Map([[standard.hull, tint(standard.hull, 0.42)], [standard.frame, plain(RED, 0.6, 0.25)]]);
  // flat colours of the same parts for the distant version (see buildFarTie)
  const flat = new Map([[standard.hull, new THREE.Color(GREY.hull)], [vader.hull, new THREE.Color(GREY.hull).multiplyScalar(0.55)], [standard.solar, new THREE.Color(0x1e2126)], [standard.glow, new THREE.Color(0xff1c12).multiplyScalar(3)]]);
  flat.set(elite.get(standard.hull), new THREE.Color(GREY.hull).multiplyScalar(0.42));
  return (shared = { standard, vader, elite, flat });
}
/** Elite pilots' version of a TIE material: gunmetal hull, red frame, the rest unchanged. */
export const eliteMaterial = (m) => materials().elite.get(m) || m;

let far = false; // building the distant version: rounder parts get fewer sides, machinery is left out

/** TIE parts on top of the kit's builder. Wings are drawn flat as [z, height] points, then leaned by `lean`. */
function tieBuilder(M) {
  const B = builder(), muzzles = [], round = far ? 0.5 : 1;
  if (far) B.greeble = () => {};
  const plane = (x, y, side, lean) => { // a wing's own axes: along the ship, up the wing, outward
    const up = V(-side * Math.sin(lean), Math.cos(lean), 0), out = V(0, 0, 1).cross(up);
    return { at: ([z, h]) => V(x, y, z).addScaledVector(up, h), up, out, o: V(x, y, 0) };
  };
  /** Ridged panel; `dir` turns the ridges (0 = along the ship). */
  const panel = (P, pts, dir = 0, t = 0.06) => {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b))), { depth: t, bevelEnabled: false });
    const p = g.attributes.position, uv = g.attributes.uv, c = Math.cos(dir), s = Math.sin(dir);
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * c + p.getY(i) * s, -p.getX(i) * s + p.getY(i) * c);
    g.translate(0, 0, -t / 2);
    g.applyMatrix4(new THREE.Matrix4().makeBasis(V(0, 0, 1), P.up, P.out).setPosition(P.o));
    B.add(g, M.solar);
  };
  /** Frame bar in the wing's plane: w across, h through the wing. */
  const strut = (P, a, b, w = 0.12, h = 0.17, m = M.frame) => {
    const A = P.at(a), E = P.at(b), o = B.add(new THREE.BoxGeometry(w, h, A.distanceTo(E) + w * 0.6), m);
    o.position.copy(A).add(E).multiplyScalar(0.5); o.up.copy(P.out); o.lookAt(E);
  };
  const outline = (P, pts, w, h) => pts.forEach((p, i) => strut(P, p, pts[(i + 1) % pts.length], w, h));
  /** Six- or eight-sided cone along X, from the ship's centre outward. */
  const spar = (m, side, x0, r0, x1, r1, seg = 8, flat = 1, y = 0) => { const g = new THREE.CylinderGeometry(r1, r0, x1 - x0, seg); g.rotateY(Math.PI / seg); g.rotateZ(-Math.PI / 2 * side); g.scale(1, flat, 1); B.add(g, m, side * (x0 + x1) / 2, y, 0); };
  /** Round window of eight panes around a small centre pane, sunk in a collar. */
  const windscreen = (x, y, z, r) => {
    B.tube(M.hull, r * 1.13, r * 1.2, z, z + 0.3, x, y, 24, true); B.ring(M.frame, r * 1.1, 0.045, x, y, z, 24);
    B.disc(M.glass, r * 1.1, x, y, z + 0.03, false);
    const c = r * 0.36; B.add(new THREE.TorusGeometry(c, 0.022, 4, 8), M.frame, x, y, z + 0.02, 0, 0, Math.PI / 8);
    for (let k = 0; k < 8; k++) { const a = (k + 0.5) * Math.PI / 4, q = V(Math.cos(a), Math.sin(a), 0); B.bar(M.frame, V(x, y, z + 0.02).addScaledVector(q, c), V(x, y, z + 0.02).addScaledVector(q, r * 1.08), 0.045, 0.045); }
  };
  const engine = (x, y, z, r) => { B.tube(M.dark, r * 1.25, r, z - 0.2, z + 0.1, x, y, 14, true); B.disc(M.glow, r * 0.95, x, y, z + 0.02); };
  const gun = (x, y, z0, z1, r = 0.05) => { B.tube(M.dark, r, r, z0, z1, x, y, 8); B.tube(M.frame, r * 1.7, r * 1.7, z1 - 0.3, z1, x, y, 8); };
  const muzzle = (x, y, z) => muzzles.push(V(x, y, z));
  /** The ball cockpit shared by the fighter, the interceptor and Vader's ship. */
  const ball = () => {
    B.add(new THREE.SphereGeometry(1.05, 28 * round, 18 * round), M.hull);
    windscreen(0, 0, -1.1, 0.6);
    B.add(new THREE.CylinderGeometry(0.42, 0.46, 0.08, 20), M.hull, 0, 1.0, 0); B.add(new THREE.TorusGeometry(0.42, 0.025, 5, 20), M.dark, 0, 1.04, 0, Math.PI / 2);
    B.box(M.dark, 0.16, 0.05, 0.1, 0, 1.06, -0.2);
    for (const s of [-1, 1]) { gun(s * 0.33, -0.62, -1.12, -0.6); B.box(M.dark, 0.17, 0.14, 0.3, s * 0.33, -0.64, -0.74); }
  };
  const stern = (z) => { // hexagonal rear window between the two ion engines
    B.add(new THREE.CylinderGeometry(0.32, 0.38, 0.2, 6), M.frame, 0, 0.14, z, Math.PI / 2); B.add(new THREE.CylinderGeometry(0.23, 0.23, 0.22, 6), M.glass, 0, 0.14, z + 0.01, Math.PI / 2);
    for (const s of [-1, 1]) engine(s * 0.4, -0.24, z - 0.09, 0.13);
    B.greeble([M.dark, M.hull], V(0, -0.42, z - 0.07), V(0.3, 0, 0), V(0, 0.12, 0), V(0, -0.35, 1), 12, 0.04, 0.16, 0.09, 61);
  };
  /** Pylon from the hull to a wing, with machinery on top and below. */
  const pylon = (s, x0, x1, r = 0.5) => {
    const mid = x1 - 0.38;
    spar(M.hull, s, x0, r, mid, r * 0.52, 8, 0.8); spar(M.frame, s, mid - 0.02, r * 0.5, x1, r * 1.12, 6); spar(M.dark, s, mid - 0.14, r * 0.62, mid - 0.04, r * 0.62, 8, 0.85);
    for (const u of [-1, 1]) B.greeble([M.dark, M.hull], V(s * (x0 + mid) / 2, u * r * 0.56, 0), V((mid - x0) * 0.42, 0, 0), V(0, 0, r * 0.3), V(s * 0.3, u, 0), 12, 0.05, 0.22, 0.09, 71 + s + u * 3);
  };
  const done = () => { bake(B.root); B.root.userData = { muzzles }; return B.root; };
  return { ...B, plane, panel, strut, outline, spar, windscreen, engine, gun, muzzle, ball, stern, pylon, done };
}

function fighter(M) {
  const T = tieBuilder(M), X = 2.35;
  T.ball(); T.stern(1.02);
  // tall hexagon: points fore and aft, flat top and bottom, six panels between spokes
  const rim = [[-2.3, 0], [-1.3, 2.4], [1.3, 2.4], [2.3, 0], [1.3, -2.4], [-1.3, -2.4]], hub = rim.map(([z, y]) => [z * 0.2, y * 0.2]);
  for (const s of [-1, 1]) {
    const P = T.plane(s * X, 0, s, 0);
    T.pylon(s, 0.85, X);
    rim.forEach((a, i) => { const j = (i + 1) % 6, b = rim[j]; T.panel(P, [hub[i], a, b, hub[j]], Math.atan2(b[1] - a[1], b[0] - a[0])); T.strut(P, hub[i], a, 0.15, 0.17); });
    T.outline(P, rim, 0.13, 0.2);
    T.spar(M.frame, s, X - 0.02, 0.56, X + 0.17, 0.42, 6); T.spar(M.dark, s, X + 0.1, 0.24, X + 0.2, 0.2, 6);
    T.muzzle(s * 0.33, -0.62, -1.15);
  }
  return T.done();
}

function interceptor(M) {
  const T = tieBuilder(M), X = 2.5, LEAN = 0.4;
  T.ball(); T.stern(1.02);
  // each wing is two leaning daggers that leave a slot in front of the pilot
  const blade = [[-0.75, 0.2], [-3.05, 1.42], [-2.95, 1.6], [1.15, 2.45], [2.15, 0.2]];
  for (const s of [-1, 1]) {
    T.pylon(s, 0.85, X);
    for (const u of [-1, 1]) {
      const P = T.plane(s * X, 0, s, u * LEAN), pts = blade.map(([z, y]) => [z, y * u]);
      T.panel(P, pts, u * 0.2); T.outline(P, pts, 0.11, 0.17);
      T.strut(P, [0.1, 0.2 * u], [-0.35, 2.1 * u], 0.11, 0.15); T.strut(P, [0.1, 0.2 * u], [-2.9, 1.5 * u], 0.1, 0.15);
      const tip = P.at([-3.0, 1.5 * u]); T.gun(tip.x, tip.y, -3.65, -2.7, 0.045); T.muzzle(tip.x, tip.y, -3.7);
    }
    T.add(loft([{ z: -1.0, pts: chamfer(0.09, 0.1, 0.1) }, { z: -0.5, pts: chamfer(0.17, 0.26, 0.26) }, { z: 1.6, pts: chamfer(0.17, 0.26, 0.26) }, { z: 2.25, pts: chamfer(0.1, 0.16, 0.16) }]), M.hull, s * X, 0, 0);
    T.greeble([M.dark, M.hull], V(s * (X + 0.17), 0, 0.5), V(0, 0, 0.95), V(0, 0.14, 0), V(s, 0, 0), 22, 0.05, 0.24, 0.09, 83 + s);
  }
  return T.done();
}

/** Bent wing of the bomber and Vader's ship: an upright middle strip with a leaning panel above and below. */
function bentWing(T, M, s, X, { mid, root, tip, cut, h, lean }) {
  const P = T.plane(s * X, 0, s, 0), strip = [[-root, -mid], [-root, mid], [root, mid], [root, -mid]];
  T.panel(P, strip); T.outline(P, strip, 0.12, 0.18);
  for (const z of [-0.5, 0.5]) T.strut(P, [root * z, -mid], [root * z, mid], 0.09, 0.15);
  for (const u of [-1, 1]) {
    const Q = T.plane(s * X, u * mid, s, u * lean), pts = [[-root, 0], [-root + (root - tip) * 0.8, h - cut], [-tip + cut * 0.6, h], [tip - cut * 0.6, h], [root - (root - tip) * 0.8, h - cut], [root, 0]].map(([z, y]) => [z, y * u]);
    T.panel(Q, pts); T.outline(Q, pts, 0.12, 0.18);
    for (const z of [-0.5, 0, 0.5]) T.strut(Q, [root * z, 0], [tip * z * 0.9, h * u], 0.09, 0.15);
    const w = root - ((root - tip) * 0.4 * h) / (h - cut) - 0.05; T.strut(Q, [-w, h * 0.5 * u], [w, h * 0.5 * u], 0.07, 0.14);
  }
  T.spar(M.frame, s, X - 0.04, 0.6, X + 0.16, 0.46, 6); T.spar(M.dark, s, X + 0.1, 0.27, X + 0.19, 0.22, 6);
}

function bomber(M) {
  const T = tieBuilder(M), R = 0.84, PX = 0.95;
  const pod = (x, prof) => { const g = new THREE.LatheGeometry(prof.map(([r, z]) => new THREE.Vector2(r, z)), far ? 13 : 26); g.rotateX(Math.PI / 2); T.add(g, M.hull, x, 0, 0); };
  const tail = [[R, 1.45], [R * 0.86, 1.75], [R * 0.55, 1.95], [0, 1.95]];
  pod(PX, [[0, -1.5], [R * 0.72, -1.5], [R * 0.92, -1.25], [R, -0.85], ...tail]); // starboard: the pilot
  pod(-PX, [[0, -1.75], [R * 0.4, -1.72], [R * 0.74, -1.5], [R * 0.94, -1.15], [R, -0.75], ...tail]); // port: the bombs
  T.windscreen(PX, 0, -1.56, 0.5);
  for (const s of [-1, 1]) {
    for (const z of [-0.7, 0.25, 1.35]) T.ring(M.frame, R + 0.005, 0.035, s * PX, 0, z, 26);
    T.engine(s * PX - 0.26, 0, 1.98, 0.15); T.engine(s * PX + 0.26, 0, 1.98, 0.15);
    for (const u of [-1, 1]) T.greeble([M.dark, M.hull], V(s * PX, u * R, 0.8), V(0.2, 0, 0), V(0, 0, 0.45), V(0, u, 0), 16, 0.05, 0.26, 0.12, 97 + s + 3 * u);
  }
  // torpedo tubes in the ordnance pod's nose, bomb bay below
  for (const [x, y] of [[-0.24, 0.14], [0.24, 0.14], [0, -0.26]]) { T.tube(M.frame, 0.15, 0.15, -1.86, -1.5, -PX + x, y, 14, true); T.disc(M.dark, 0.14, -PX + x, y, -1.8, false); }
  T.box(M.dark, 0.5, 0.06, 1.3, -PX, -R, -0.1);
  // the bridge between the pods
  T.add(loft([{ z: -0.95, pts: chamfer(0.5, 0.3, 0.3) }, { z: -0.6, pts: chamfer(0.5, 0.48, 0.48) }, { z: 1.2, pts: chamfer(0.5, 0.48, 0.48) }]), M.hull);
  T.greeble([M.dark, M.hull], V(0, 0.48, 0.3), V(0.22, 0, 0), V(0, 0, 0.8), V(0, 1, 0), 26, 0.05, 0.28, 0.16, 101);
  for (const s of [-1, 1]) { T.pylon(s, 1.6, 2.65, 0.52); bentWing(T, M, s, 2.65, { mid: 0.75, root: 2.0, tip: 1.95, cut: 0.4, h: 1.8, lean: 0.62 }); }
  T.gun(PX + 0.2, -0.72, -1.75, -1.0); T.gun(PX - 0.2, -0.72, -1.75, -1.0);
  T.muzzle(PX, -0.72, -1.8);
  return T.done();
}

function vader(M) {
  const T = tieBuilder(M), O = (z, w, t, b) => ({ z, pts: chamfer(w, t, b, 0.42) });
  T.ball();
  // long hull behind the cockpit that widens into the wing roots
  T.add(loft([O(-0.35, 0.95, 0.8, 0.75), O(0.4, 1.2, 0.72, 0.68), O(1.7, 1.12, 0.6, 0.56), O(2.35, 0.8, 0.42, 0.4)]), M.hull);
  T.greeble([M.dark, M.hull], V(0, 0.66, 1.15), V(0.4, 0, 0), V(0, 0, 0.75), V(0, 1, 0.09), 40, 0.05, 0.3, 0.14, 113);
  T.greeble([M.dark, M.hull], V(0, 0, 2.36), V(0.6, 0, 0), V(0, 0.28, 0), V(0, 0, 1), 24, 0.05, 0.22, 0.1, 127);
  for (const s of [-1, 1]) {
    T.engine(s * 0.45, 0, 2.45, 0.19);
    T.pylon(s, 0.95, 2.45, 0.55);
    bentWing(T, M, s, 2.45, { mid: 0.62, root: 2.2, tip: 1.35, cut: 0.25, h: 1.95, lean: 0.68 });
    T.muzzle(s * 0.33, -0.62, -1.15);
  }
  return T.done();
}

const BUILD = { fighter, interceptor, bomber, vader };
/** Builds one TIE from scratch; the game shares its geometry between copies (createTieShip in models.js). */
export const buildTie = (variant) => BUILD[variant](variant === 'vader' ? materials().vader : materials().standard);

let farMaterial = null;
/** The ship as seen from far away: one mesh in flat colours, so a whole squadron costs one draw call per ship. */
export function buildFarTie(variant, elite = false) {
  far = true;
  const src = buildTie(variant);
  far = false;
  const { flat } = materials(), P = [], N = [], C = [];
  for (const { geometry: g, material } of src.children) {
    const m = elite ? eliteMaterial(material) : material, c = flat.get(m) || m.color;
    for (const v of g.attributes.position.array) P.push(v);
    for (const v of g.attributes.normal.array) N.push(v);
    for (let i = g.attributes.position.count; i > 0; i--) C.push(c.r, c.g, c.b);
    g.dispose();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  if (!farMaterial) {
    farMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0.15, side: THREE.DoubleSide });
    // the same faint self-light as the detailed hulls
    farMaterial.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * 0.3;'); };
  }
  return { geometry, material: farMaterial };
}
