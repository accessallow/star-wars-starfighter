// Modelling kit for the detailed ships (ship-designs.js): lofted hulls, painted panel textures, surface detail
// ("greebles").
import * as THREE from 'three';
import { mergeStaticMeshes } from './fx.js';

/**
 * Detail level, set once before the first ship is built: texture size factor, share of the machinery, bump maps, and
 * the distance from which TIEs switch to their simple version.
 */
export const shipDetail = { textures: 1, greebles: 1, bump: true, farTies: 90 };
export const setShipDetail = (d) => Object.assign(shipDetail, d);
/** Share of a surface's own colour it shows even in shadow: keeps ships readable when a sector's sun is ahead of you. */
const FILL = 0.3;
const WINDOW_GAIN = 2.4;
const shipTextures = [];
/** Every hull texture made so far, for uploading them to the graphics card before a ship first appears. */
export const getShipTextures = () => shipTextures;

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/**
 * Painted hull plating: panels of irregular size (recursive splits) with small tone shifts, thin seams, grime streaks
 * and chips. Returns a standard material; `tile` is the size in world units that one texture repeat covers.
 */
export function plating({ base, seed = 7, tile = 6, contrast = 0.1, grime = 0.35, minPanel = 26, chips = 0, windows = 0, rough = 0.68, metal = 0.12, flat = false, px = 1024 }) {
  const S = 1024;
  // painted in 1024 units whatever the real size; relief and window lights need only half the colour map's resolution
  const mk = (k) => { const c = document.createElement('canvas'); c.width = c.height = px * k * shipDetail.textures; const g = c.getContext('2d'); g.scale(c.width / S, c.width / S); return [c, g]; };
  const [cc, c] = mk(1), [bc, b] = mk(0.5), [ec, e] = mk(0.5);
  const R = rng(seed);
  const col = new THREE.Color(base);
  const tone = (k, a = 1) => { const f = (v) => Math.round(Math.min(1, Math.max(0, v * k)) * 255); const s = col.clone().convertLinearToSRGB(); return `rgba(${f(s.r)},${f(s.g)},${f(s.b)},${a})`; };
  c.fillStyle = tone(1); c.fillRect(0, 0, S, S);
  b.fillStyle = '#808080'; b.fillRect(0, 0, S, S);
  const dim = col.clone().multiplyScalar(FILL / WINDOW_GAIN).convertLinearToSRGB();
  e.fillStyle = `rgb(${[dim.r, dim.g, dim.b].map((v) => Math.round(v * 255)).join()})`; e.fillRect(0, 0, S, S);
  const split = (x, y, w, h, d) => {
    if (d > 0 && (w > minPanel * 2 || h > minPanel * 2) && (d > 4 || R() < 0.86)) {
      const f = 0.3 + R() * 0.4;
      if (w > h ? R() < 0.85 : R() < 0.15) { const k = Math.round(w * f); split(x, y, k, h, d - 1); split(x + k, y, w - k, h, d - 1); }
      else { const k = Math.round(h * f); split(x, y, w, k, d - 1); split(x, y + k, w, h - k, d - 1); }
      return;
    }
    c.fillStyle = tone(1 + (R() - 0.5) * 2 * contrast * (R() < 0.07 ? 1.5 : 0.55)); c.fillRect(x, y, w, h);
    b.fillStyle = `rgb(${[0, 0, 0].fill(118 + Math.round(R() * 22)).join()})`; b.fillRect(x, y, w, h);
    c.strokeStyle = tone(0.45, 0.75); c.lineWidth = 1.4; c.strokeRect(x + 0.5, y + 0.5, w, h);
    b.strokeStyle = '#3a3a3a'; b.lineWidth = 2; b.strokeRect(x + 0.5, y + 0.5, w, h);
    if (R() < 0.25 && w > 30 && h > 24) { // access hatch or vent
      const hw = w * 0.4, hh = Math.min(h * 0.4, 16), hx = x + w * 0.2 + R() * w * 0.2, hy = y + h * 0.3;
      c.fillStyle = tone(0.66, 0.8); b.fillStyle = '#565656';
      if (R() < 0.5) for (let k = 0; k < 3; k++) { c.fillRect(hx, hy + k * hh * 0.36, hw, hh * 0.18); b.fillRect(hx, hy + k * hh * 0.36, hw, hh * 0.18); }
      else { c.strokeStyle = tone(0.5, 0.7); c.strokeRect(hx, hy, hw, hh); b.strokeStyle = '#4a4a4a'; b.strokeRect(hx, hy, hw, hh); }
    }
  };
  split(0, 0, S, S, 11);
  // soot and rain-like streaks along the airflow (v axis = ship's length, see boxUV)
  for (let i = 0; i < 240 * grime; i++) {
    const x = R() * S, y = R() * S, w = 2 + R() * 12, h = 40 + R() * 200;
    const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, tone(0.28, 0.32 * R())); g.addColorStop(1, tone(0.28, 0));
    c.fillStyle = g; c.fillRect(x, y, w, h);
  }
  for (let i = 0; i < 26 * grime; i++) {
    const x = R() * S, y = R() * S, r = 30 + R() * 110; const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, tone(0.3, 0.3)); g.addColorStop(1, tone(0.3, 0)); c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  // paint chips: ragged clusters of bare primer
  for (let i = 0; i < chips; i++) {
    const x = R() * S, y = R() * S, n = 4 + R() * 14;
    for (let k = 0; k < n; k++) { c.fillStyle = R() < 0.6 ? '#b9b6ad' : '#77756f'; const s = 1 + R() * 9; c.fillRect(x + (R() - 0.5) * 50, y + (R() - 0.5) * 34, s * (1 + R()), s); }
  }
  for (let i = 0; i < windows; i++) { // lit viewports in short rows, mostly unlit gaps
    const x = R() * S, y = R() * S, n = 3 + (R() * 14 | 0);
    e.fillStyle = R() < 0.8 ? '#ffe9bd' : '#cfe6ff';
    for (let k = 0; k < n; k++) if (R() < 0.7) e.fillRect(x, y + k * 9, 3.4, 5);
  }
  const tex = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; shipTextures.push(t); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const m = new THREE.MeshStandardMaterial({ map: tex(cc, true), bumpMap: shipDetail.bump ? tex(bc) : null, bumpScale: 1.1, roughness: rough, metalness: metal, flatShading: flat, side: THREE.DoubleSide });
  if (windows) { m.emissiveMap = tex(ec, true); m.emissive = new THREE.Color(0xffffff); m.emissiveIntensity = WINDOW_GAIN; }
  else { m.emissiveMap = m.map; m.emissive = new THREE.Color(0xffffff); m.emissiveIntensity = FILL; }
  m.userData.tile = tile;
  return m;
}

export const plain = (color, rough = 0.7, metal = 0.15) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive: color, emissiveIntensity: FILL * 0.8, side: THREE.DoubleSide });
export const glow = (color, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) });

/** Box-projected UVs, so panels have one size on every part of a ship, whatever the part's own shape. */
function boxUV(geo, tile) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 3) { // one projection per triangle (merged geometry is non-indexed)
    const ax = Math.abs(n.getX(i) + n.getX(i + 1) + n.getX(i + 2)), ay = Math.abs(n.getY(i) + n.getY(i + 1) + n.getY(i + 2)), az = Math.abs(n.getZ(i) + n.getZ(i + 1) + n.getZ(i + 2));
    for (let k = i; k < i + 3; k++) {
      const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
      const [u, v] = az > ax && az > ay ? [x, y] : ax > ay ? [y + 0.37 * tile, z] : [x, z];
      uv[k * 2] = u / tile; uv[k * 2 + 1] = v / tile;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** One mesh per material, then even panel UVs. */
export function bake(root) {
  for (const o of [...root.children]) if (o.userData.mergeBoundary) bake(o);
  for (const m of mergeStaticMeshes(root)) if (m.material.userData.tile) boxUV(m.geometry, m.material.userData.tile);
  return root;
}

/** Skins a hull through cross-sections [{z, pts: [[x, y], ...]}], all with the same number of points. */
export function loft(sections, { smooth = false, closed = true, caps = true } = {}) {
  const n = sections[0].pts.length, pos = [], idx = [];
  for (const s of sections) for (const [x, y] of s.pts) pos.push(x, y, s.z);
  const m = closed ? n : n - 1;
  for (let i = 0; i < sections.length - 1; i++) for (let k = 0; k < m; k++) {
    const a = i * n + k, b = i * n + ((k + 1) % n), c = a + n, d = b + n;
    idx.push(a, c, b, b, c, d);
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  if (smooth) g.computeVertexNormals();
  g = g.toNonIndexed(); if (!smooth) g.computeVertexNormals();
  if (caps && closed) {
    const P = [...g.attributes.position.array], N = [...g.attributes.normal.array];
    for (const [s, dir] of [[sections[0], -1], [sections[sections.length - 1], 1]]) {
      const cx = s.pts.reduce((t, p) => t + p[0], 0) / n, cy = s.pts.reduce((t, p) => t + p[1], 0) / n;
      for (let k = 0; k < n; k++) { let a = s.pts[k], b = s.pts[(k + 1) % n]; const cr = (a[0] - cx) * (b[1] - cy) - (a[1] - cy) * (b[0] - cx); if (cr * dir < 0) [a, b] = [b, a]; P.push(cx, cy, s.z, a[0], a[1], s.z, b[0], b[1], s.z); for (let q = 0; q < 3; q++) N.push(0, 0, dir); }
    }
    g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  }
  // consistent outward facing: DoubleSide lighting flips normals by winding, so make winding match the outside
  fixWinding(g, sections);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  return g;
}
function fixWinding(g, sections) {
  const p = g.attributes.position, nn = g.attributes.normal, a = V(), b = V(), c = V(), f = V(), o = V();
  const centre = (z) => { let i = 0; while (i < sections.length - 2 && z > sections[i + 1].z) i++; const s = sections[i], t = sections[i + 1], k = THREE.MathUtils.clamp((z - s.z) / (t.z - s.z || 1), 0, 1); const m = (q) => q.pts.reduce((r, v) => [r[0] + v[0] / q.pts.length, r[1] + v[1] / q.pts.length], [0, 0]); const A = m(s), B = m(t); return [A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k]; };
  const z0 = sections[0].z, z1 = sections[sections.length - 1].z;
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    f.copy(b).sub(a).cross(c.clone().sub(a)); o.copy(a).add(b).add(c).divideScalar(3);
    const cap = Math.abs(a.z - b.z) < 1e-6 && Math.abs(a.z - c.z) < 1e-6;
    const [cx, cy] = centre(o.z);
    const out = cap ? V(0, 0, Math.abs(o.z - z0) < Math.abs(o.z - z1) ? -1 : 1) : V(o.x - cx, o.y - cy, 0);
    if (f.dot(out) < 0) { p.setXYZ(i + 1, c.x, c.y, c.z); p.setXYZ(i + 2, b.x, b.y, b.z); const t = [nn.getX(i + 1), nn.getY(i + 1), nn.getZ(i + 1)]; nn.setXYZ(i + 1, nn.getX(i + 2), nn.getY(i + 2), nn.getZ(i + 2)); nn.setXYZ(i + 2, ...t); }
    for (let k = i; k < i + 3; k++) if (nn.getX(k) * out.x + nn.getY(k) * out.y + nn.getZ(k) * out.z < -0.05) nn.setXYZ(k, -nn.getX(k), -nn.getY(k), -nn.getZ(k));
  }
}

/** Rectangle with cut corners: half width w, top t, bottom b, corner cut c (0..1). */
export const chamfer = (w, t, b, c = 0.4, y = 0) => {
  const cx = w * c, ct = t * c, cb = b * c;
  return [[-w + cx, t], [w - cx, t], [w, t - ct], [w, -b + cb], [w - cx, -b], [-w + cx, -b], [-w, -b + cb], [-w, t - ct]].map(([px, py]) => [px, py + y]);
};
export const ellipse = (rx, ry, n = 28, x = 0, y = 0, a0 = 0, a1 = Math.PI * 2) => Array.from({ length: n }, (_, i) => { const a = a0 + ((a1 - a0) * i) / (a1 - a0 > 6.28 ? n : n - 1); return [x + Math.cos(a) * rx, y + Math.sin(a) * ry]; });

/** Small builder around a group: boxes, tubes along Z, bars between points, and random surface detail. */
export function builder(root = new THREE.Group()) {
  const add = (g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); root.add(o); return o; };
  const box = (m, w, h, d, x, y, z, rx, ry, rz) => add(new THREE.BoxGeometry(w, h, d), m, x, y, z, rx, ry, rz);
  /** Tube along Z from z0 (radius r0) to z1 (radius r1). */
  const tube = (m, r0, r1, z0, z1, x = 0, y = 0, seg = 20, open = false) => { const g = new THREE.CylinderGeometry(r1, r0, z1 - z0, seg, 1, open); g.rotateX(Math.PI / 2); return add(g, m, x, y, (z0 + z1) / 2); };
  const ring = (m, r, t, x, y, z, seg = 24) => add(new THREE.TorusGeometry(r, t, 6, seg), m, x, y, z);
  const disc = (m, r, x, y, z, back = true) => add(new THREE.CircleGeometry(r, 24), m, x, y, z, 0, back ? 0 : Math.PI, 0);
  const bar = (m, a, b, w, h = w) => { const g = new THREE.BoxGeometry(w, h, a.distanceTo(b)); const o = add(g, m); o.position.copy(a).add(b).multiplyScalar(0.5); o.lookAt(b); return o; };
  /**
   * Machinery on a rectangle: centre c, half-axes u and v, outward normal n. Heights up to h, sizes s0..s1.
   * mats: materials to pick from.
   */
  const greeble = (mats, c, u, v, n, count, s0, s1, h, seed = 3) => {
    count = Math.round(count * shipDetail.greebles);
    const R = rng(seed), N = n.clone().normalize(), U = u.clone().normalize(), W = V().crossVectors(U, N);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(U, N, W));
    for (let i = 0; i < count; i++) {
      const sx = s0 + R() * R() * (s1 - s0), sz = s0 + R() * R() * (s1 - s0), hh = h * (0.25 + 0.75 * R());
      const pipe = R() < 0.22;
      const g = pipe ? new THREE.CylinderGeometry(hh * 0.35, hh * 0.35, sz * 2.2, 6).rotateX(Math.PI / 2) : new THREE.BoxGeometry(sx, hh, sz);
      const o = add(g, mats[(R() * mats.length) | 0]);
      let ku = (R() * 2 - 1) * Math.max(0, 1 - sx / 2 / u.length()), kv = (R() * 2 - 1) * Math.max(0, 1 - (pipe ? sz * 1.1 : sz / 2) / v.length());
      // line parts up on a coarse grid: machinery is laid out in rows, random offsets read as rubble
      const gx = s0 / u.length(), gz = s0 / v.length();
      ku = Math.round(ku / gx) * gx; kv = Math.round(kv / gz) * gz;
      o.position.copy(c).addScaledVector(u, ku).addScaledVector(v, kv).addScaledVector(N, pipe ? hh * 0.2 : hh / 2 - h * 0.06);
      o.quaternion.copy(q);
    }
  };
  return { root, add, box, tube, ring, disc, bar, greeble };
}
