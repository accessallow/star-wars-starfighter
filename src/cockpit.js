/**
 * The cockpit view: a 3D dashboard and canopy struts around the X-Wing's own nose, drawn in a second pass over the
 * game's picture. It has its own scene, lights and fixed field of view, so boost and hyperspace never stretch it.
 *
 * Everything is in eye space: the pilot's eye is the origin, -Z is forward, units are about a metre.
 *
 * What it costs is kept down by drawing only what changed: the displays are redrawn one at a time, a few times a second,
 * and shadows only when the light has moved. Low quality has no shadows, mirrored surroundings or lamp light.
 */
import * as THREE from 'three';
import { V, plating, plain, glow, bake, builder, rng } from './ship-kit.js';
import { MANEUVERS } from './maneuvers.js';
import { COLORS, drawSystems, drawTactical, drawWarnings } from './cockpit-displays.js';

/** Where the pilot's eye is in the ship's own space; the game's camera sits here in cockpit view. */
export const COCKPIT_EYE = new THREE.Vector3(0, 0.8, -1.6);

const FOV = 68;
const DISPLAY_HZ = 20; // both displays together
const DISPLAY_PX = [640, 173]; // about twice the size a display has on a 1080p screen
const SCANNER_RANGE = 520;
const SHADOW_STEP = Math.cos(0.006); // the light must turn this far (radians) before shadows are redrawn
const NOSE_STEPS = 48, NOSE_REACH = 0.6; // outline of the nose: steps across, and how far to each side it goes
const noseStep = (x) => Math.floor((x / NOSE_REACH + 1) * 0.5 * NOSE_STEPS);
const { clamp, lerp, smoothstep } = THREE.MathUtils;

// ---- Shape of the dashboard: low in the middle, where the nose is, and wrapping round the pilot at the ends
const topY = (x) => {
  const a = Math.abs(x);
  return lerp(-0.455, -0.34, smoothstep(a, 0.17, 0.32)) + 0.05 * smoothstep(a, 0.72, 1.3);
};
const sweep = (x) => 0.12 * (x / 1.3) ** 2;
const TILT = -0.34; // the instrument panel leans back
/** A point on the instrument panel, `d` below its top edge and `lift` in front of it. */
const onPanel = (x, d, lift = 0) =>
  V(x, -0.366 - d * Math.cos(TILT) - lift * Math.sin(TILT), -0.722 + sweep(x) - d * Math.sin(TILT) + lift * Math.cos(TILT));
const panelYaw = (x) => -Math.atan((0.24 * x) / 1.69);

/** Surface along X through a row of [y, z] points per step. */
function ribbon(rowAt, steps = 120, half = 1.5) {
  const pos = [], uv = [], idx = [];
  const n = rowAt(0).length;
  for (let i = 0; i <= steps; i++) {
    const x = -half + (2 * half * i) / steps;
    rowAt(x).forEach(([y, z], k) => {
      pos.push(x, y, z);
      uv.push(x / 0.25, k / (n - 1));
    });
  }
  for (let i = 0; i < steps; i++) for (let k = 0; k < n - 1; k++) {
    const a = i * n + k, b = a + n;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Kept in main memory (willReadFrequently): reading a graphics-card canvas back for each upload stalled frames for 40 ms
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d', { willReadFrequently: true });
}
function canvasTexture(ctx, srgb = true) {
  const t = new THREE.CanvasTexture(ctx.canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** A texture that is redrawn in flight: no mipmaps to rebuild. */
function liveTexture(ctx) {
  const t = canvasTexture(ctx);
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return t;
}

/** Padded anti-glare cover: fine grain, and a stitched seam along the lip. */
function coverMaterial(bumpy) {
  const W = 512, H = 256, c = makeCanvas(W, H), b = makeCanvas(W, H), R = rng(41);
  c.fillStyle = '#212326';
  c.fillRect(0, 0, W, H);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, W, H);
  for (let i = 0; i < 16000; i++) {
    const x = R() * W, y = R() * H, light = R() > 0.5;
    c.fillStyle = `rgba(${light ? '255,250,240' : '0,0,0'},${0.05 * R()})`;
    c.fillRect(x, y, 2, 2);
    b.fillStyle = `rgba(${light ? '255,255,255' : '0,0,0'},.16)`;
    b.fillRect(x, y, 2, 2);
  }
  const seam = H / 2;
  b.fillStyle = 'rgba(0,0,0,.6)';
  b.fillRect(0, seam - 2, W, 4);
  for (let x = 0; x < W; x += 16) {
    c.fillStyle = '#8d8577';
    c.fillRect(x, seam - 9, 9, 2.4);
    c.fillStyle = 'rgba(0,0,0,.5)';
    c.fillRect(x, seam - 6.4, 9, 2);
    b.fillStyle = '#fff';
    b.fillRect(x, seam - 9, 9, 3);
  }
  const map = canvasTexture(c), bumpMap = bumpy ? canvasTexture(b, false) : null;
  map.wrapS = THREE.RepeatWrapping;
  if (bumpMap) bumpMap.wrapS = THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({ map, bumpMap, bumpScale: 1.2, roughness: 0.93, metalness: 0, side: THREE.DoubleSide });
}

/** Faint upside-down reflection of the two displays, low on the canopy glass. Placed directly in screen space. */
function reflectionMesh(left, right) {
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { left: { value: left }, right: { value: right } },
    vertexShader: 'varying vec2 p; void main() { p = position.xy; gl_Position = vec4(position.xy, 0.99995, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec2 p;
      uniform sampler2D left, right;
      void main() {
        vec2 r = vec2((abs(p.x) - 0.37) / 0.38, (p.y + 0.60) / 0.2);
        if (r.x < 0.0 || r.x > 1.0) discard;
        vec3 c = p.x < 0.0 ? texture2D(left, vec2(1.0 - r.x, r.y)).rgb : texture2D(right, r).rgb;
        float edges = smoothstep(0.0, 0.12, r.x) * smoothstep(1.0, 0.88, r.x);
        gl_FragColor = vec4(c * 0.075 * (1.0 - r.y) * edges, 1.0);
      }`
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.2).translate(0, -0.5, 0), material);
  mesh.frustumCulled = false;
  return mesh;
}

export class Cockpit {
  /** @param {object} game the running game: its values, its ship and its sector's light are read from here */
  constructor(game) {
    this.game = game;
    this.visible = false;
    this.scene = null; // built by build(), in the background while the menu shows
    this._time = 0;
    this._flash = 0;
    this._displayWait = 0;
    this._leftTurn = false;
    this._warningKey = '';
    this._oddFrame = false;
    this._sunDir = new THREE.Vector3();
    this._shadowDir = new THREE.Vector3();
    this._invShip = new THREE.Quaternion();
    this._vec = new THREE.Vector3();
    this._size = new THREE.Vector2();
    this._white = new THREE.Color(0xffffff);
    this._hsl = {};
    this._calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this._state = { contacts: [], moves: [] };
  }

  setVisible(on) {
    this.visible = on;
    document.getElementById('hud')?.classList.toggle('in-cockpit', on);
    if (!on) return;
    this.build(); // only does something if the view is opened before the background preparation got to it
    this._displayWait = 0;
    this._shadowDir.set(0, 0, 0); // draw shadows afresh
  }

  /** The cannons fired: light the cockpit up for a moment. */
  flash(strength, boosted) {
    if (!this.scene || !this.visible) return;
    this._flash = Math.max(this._flash, strength);
    this.flashLight?.color.setHex(boosted ? 0x55c8ff : 0xff5a30);
  }

  build() {
    if (this.scene) return;
    this.low = this.game.quality.tier === 'low';
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.03, 40);
    this.rig = new THREE.Group();
    this.scene.add(this.rig);
    this._buildDashboard();
    this._buildLights();
    this._buildNose();
  }

  /** Compiles the shaders without freezing the page. */
  compile(renderer) {
    this.build();
    return this._withShadows(renderer, () => renderer.compileAsync(this.scene, this.camera));
  }

  /** Draws everything once, displays and shadows included, so that opening the view later does not stall. */
  warm(renderer) {
    for (let i = 0; i < 2; i++) {
      this._displayWait = 0;
      this.update(0);
    }
    this.render(renderer);
  }

  _buildDashboard() {
    const B = builder(), parts = B.root, { rig, low } = this;
    const px = low ? 512 : 1024;
    const paint = plating({ base: 0x4a5052, seed: 23, tile: 0.42, px, contrast: 0.09, grime: 0.5, minPanel: 60, rough: 0.55, metal: 0.45 });
    const frame = plating({ base: 0x6a7074, seed: 61, tile: 0.9, px: px / 2, contrast: 0.06, grime: 0.8, minPanel: 260, rough: 0.4, metal: 0.6 });
    paint.bumpScale = 0.5;
    paint.emissiveIntensity = 0.1; // inside, only the sun and the displays give light
    frame.emissiveIntensity = 0.08;
    const dark = plain(0x17191b, 0.6, 0.4), rubber = plain(0x0c0d0e, 0.95, 0), steel = plain(0xb9bbb8, 0.28, 0.9), bezel = plain(0x24282a, 0.38, 0.65);
    for (const m of [dark, rubber, steel, bezel]) m.emissiveIntensity = 0.04;

    // the padded cover, and the instrument panel under its lip
    rig.add(new THREE.Mesh(ribbon((x) => {
      const y = topY(x), z = sweep(x);
      return [[-0.05, -0.8], [-0.012, -0.803], [0, -0.795], [0.004, -0.77], [0.003, -0.74], [-0.002, -0.722], [-0.011, -0.712], [-0.021, -0.711], [-0.028, -0.718], [-0.028, -0.735]].map(([dy, dz]) => [y + dy, z + dz]);
    }), coverMaterial(!low)));
    B.add(ribbon((x) => {
      const y = topY(x) - 0.024, z = sweep(x) - 0.722, d = 0.2;
      return [[y, z], [y - d * Math.cos(TILT), z - d * Math.sin(TILT)]];
    }).toNonIndexed(), paint);

    this.displays = [-1, 1].map((side) => this._buildDisplay(B, side, bezel, steel));
    this._buildSwitches(B, { dark, bezel, steel });
    this._buildWarnings(B, bezel);
    this._buildStruts(B, { frame, rubber, steel });
    bake(parts);
    rig.add(parts);

    if (!low) {
      // behind the pilot, never seen: seat, helmet and rear canopy frames, for the shadows they throw on the dashboard
      const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
      const G = builder();
      G.box(unseen, 0.5, 0.75, 0.08, 0, -0.42, 0.34);
      G.add(new THREE.SphereGeometry(0.15, 16, 12), unseen, 0, 0.02, 0.17);
      for (const s of [-1, 1]) {
        for (const z of [0.12, 0.62]) G.bar(unseen, V(s * 0.75, -0.3, z), V(s * 0.3, 0.55, z), 0.05);
        G.bar(unseen, V(s * 0.33, 0.55, -0.74), V(s * 0.3, 0.6, 0.6), 0.05);
      }
      bake(G.root);
      rig.add(G.root);
      rig.traverse((o) => {
        if (!o.isMesh || o.material.transparent) return;
        const lit = o.material.isMeshStandardMaterial;
        o.receiveShadow = lit;
        o.castShadow = lit || o.material === unseen;
      });
      this.scene.environment = this._surroundings();
    }
    this.scene.add(reflectionMesh(this.displays[0].texture, this.displays[1].texture));
  }

  _buildDisplay(B, side, bezel, steel) {
    const w = 0.318, h = 0.0855, edge = 0.0052, x = side * 0.502;
    const at = onPanel(x, 0.0475, 0.004), turn = new THREE.Euler(TILT, panelYaw(x), 0), q = new THREE.Quaternion().setFromEuler(turn);
    const fix = (mesh) => { // from the display's own axes to the dashboard's
      mesh.position.applyQuaternion(q).add(at);
      mesh.quaternion.premultiply(q);
      return mesh;
    };
    for (const s of [-1, 1]) {
      const ox = w / 2 + edge * 0.8, oy = h / 2 + edge * 0.8;
      fix(B.box(bezel, w + 4 * edge, edge * 1.7, 0.013, 0, s * oy, 0.002));
      fix(B.box(bezel, edge * 1.7, h + edge, 0.013, s * ox, 0, 0.002));
      for (const u of [-1, 1]) fix(B.add(new THREE.CylinderGeometry(0.0021, 0.0021, 0.002, 10), steel, s * ox, u * oy, 0.009, Math.PI / 2));
    }
    const ctx = makeCanvas(...DISPLAY_PX);
    ctx.scale(DISPLAY_PX[0] / 1024, DISPLAY_PX[0] / 1024);
    const texture = liveTexture(ctx), plane = new THREE.PlaneGeometry(w, h);
    this.rig.add(fix(new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }))));
    if (!this.low) { // glossy front
      const gloss = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.16, transparent: true, opacity: 0.1, depthWrite: false }));
      gloss.position.z = 0.002;
      this.rig.add(fix(gloss));
    }
    return { ctx, texture, key: '' };
  }

  /** Lamps, toggle switches, knobs and buttons at both ends of the panel. */
  _buildSwitches(B, { dark, bezel, steel }) {
    const redCap = plain(0x9c1f14, 0.45, 0.1), brass = plain(0xa98a4c, 0.35, 0.85), mark = glow('#e9e2d0', 0.7);
    const lamps = [COLORS.amber, COLORS.laser, COLORS.amber, COLORS.shield].map((c) => glow(c, 1.1));
    const R = rng(9), start = 0.69;
    const place = (mesh, x, d, lift, lean = 0) => {
      mesh.position.copy(onPanel(x, d, lift));
      mesh.rotation.set(TILT + lean, panelYaw(x), 0);
      return mesh;
    };
    const cylinder = (material, r0, r1, height, x, d, lift, lean = Math.PI / 2, seg = 14) => place(B.add(new THREE.CylinderGeometry(r0, r1, height, seg), material), x, d, lift, lean);
    const box = (material, w, h, depth, x, d, lift) => place(B.box(material, w, h, depth, 0, 0, 0), x, d, lift);
    this._blinking = [];
    for (const side of [-1, 1]) {
      box(dark, 0.205, 0.092, 0.004, side * (start + 0.1), 0.0475, 0.001);
      for (const u of [0.003, 0.197]) for (const v of [0.006, 0.089]) place(B.add(new THREE.SphereGeometry(0.0022, 8, 6), steel), side * (start + u), v, 0.003);
      for (let i = 0; i < 7; i++) {
        const x = side * (start + 0.018 + i * 0.028);
        box(dark, 0.02, 0.011, 0.006, x, 0.016, 0.004);
        const lamp = lamps[(R() * 4) | 0];
        const lit = R() < 0.62, blinks = lit && R() < 0.3;
        if (blinks) {
          const o = place(new THREE.Mesh(new THREE.BoxGeometry(0.0155, 0.0068, 0.003), lamp), x, 0.016, 0.007);
          this.rig.add(o);
          this._blinking.push({ mesh: o, speed: 2 + R() * 5, phase: R() * 5 });
        } else box(lit ? lamp : bezel, 0.0155, 0.0068, 0.003, x, 0.016, 0.007);
        cylinder(steel, 0.0062, 0.0066, 0.005, x, 0.043, 0.004);
        const up = R() < 0.6;
        cylinder(steel, 0.0033, 0.0018, 0.02, x, 0.043 + (up ? -0.006 : 0.006), 0.013, up ? 0.95 : 2.2, 10);
        if (i % 3 === 1) { // knob
          cylinder(bezel, 0.0088, 0.0098, 0.011, x, 0.073, 0.007, Math.PI / 2, 20);
          box(mark, 0.0014, 0.007, 0.001, x, 0.0705, 0.0132);
        } else if (i === 3) box(redCap, 0.017, 0.022, 0.011, x, 0.073, 0.007); // switch under a safety cover
        else cylinder(i % 2 ? brass : redCap, 0.0055, 0.0055, 0.006, x, 0.073, 0.005);
      }
    }
  }

  _buildWarnings(B, bezel) {
    B.box(bezel, 0.196, 0.029, 0.03, 0, -0.4465, -0.74, -0.25);
    const ctx = makeCanvas(384, 48);
    ctx.scale(0.5, 0.5);
    this.warnings = { ctx, texture: liveTexture(ctx) };
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.188, 0.0235), new THREE.MeshBasicMaterial({ map: this.warnings.texture, toneMapped: false }));
    face.position.set(0, -0.4425, -0.7245);
    face.rotation.x = -0.25;
    this.rig.add(face);
  }

  _buildStruts(B, { frame, rubber, steel }) {
    const seal = V(0, 0, -0.009);
    for (const side of [-1, 1]) {
      const a = V(side * 0.675, -0.37, -0.79), b = V(side * 0.335, 0.62, -0.745);
      B.bar(frame, a, b, 0.016, 0.0115);
      B.bar(rubber, a.clone().add(seal), b.clone().add(seal), 0.004, 0.0165);
      B.box(frame, 0.036, 0.012, 0.034, side * 0.672, -0.342, -0.775, 0, 0, side * 0.1);
      for (let k = 0.07; k < 1; k += 0.075) {
        const rivet = B.add(new THREE.SphereGeometry(0.0016, 6, 5), steel);
        rivet.position.lerpVectors(a, b, k);
        rivet.position.z += 0.0082;
      }
    }
  }

  _buildLights() {
    this.ambient = new THREE.HemisphereLight(0xffffff, 0x222222, 0.7);
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.scene.add(this.ambient, this.sun, this.sun.target);
    if (this.low) return;
    const { shadow } = this.sun;
    this.sun.castShadow = true;
    Object.assign(shadow.camera, { left: -1.15, right: 1.15, bottom: -1.15, top: 1.15, near: 0.1, far: 6 });
    shadow.mapSize.set(1024, 1024);
    shadow.autoUpdate = false;
    shadow.bias = -0.0012;
    shadow.normalBias = 0.003;
    shadow.radius = 2.5;
    const displayGlow = new THREE.PointLight(0xffe0c0, 0.035, 1.6);
    displayGlow.position.set(0, -0.3, -0.5);
    this.flashLight = new THREE.PointLight(0xff5a30, 0, 4);
    this.flashLight.position.set(0, 0.05, -1.3);
    this.scene.add(displayGlow, this.flashLight);
  }

  /** The ship's own hull, sharing its geometry and paint. Its wings and canopy are left out: they are never in view. */
  _buildNose() {
    const nose = new THREE.Group();
    nose.position.copy(COCKPIT_EYE).negate();
    for (const o of this.game.playerModel.children) {
      if (!o.isMesh || !o.material.isMeshStandardMaterial || o.material.transparent || o.material.roughness < 0.2) continue;
      const part = new THREE.Mesh(o.geometry, o.material);
      part.position.copy(o.position);
      part.quaternion.copy(o.quaternion);
      part.scale.copy(o.scale);
      nose.add(part);
    }
    this.rig.add(nose);
    this._noseTop = this._outlineNose(nose);
  }

  /**
   * How high the nose reaches in the picture, in steps from left to right, so that markers can keep off it. Both axes
   * are slopes seen from the eye (distance to the side or up, over distance ahead).
   */
  _outlineNose(nose) {
    const top = new Float32Array(NOSE_STEPS).fill(-Infinity), corner = [0, 1, 2].map(() => new THREE.Vector3());
    const from = new THREE.Vector3(), to = new THREE.Vector3(), near = -0.6;
    nose.updateMatrixWorld(true);
    for (const { geometry, matrixWorld } of nose.children) {
      const { position } = geometry.attributes, { index } = geometry;
      for (let i = 0, n = index ? index.count : position.count; i < n; i += 3) {
        for (let k = 0; k < 3; k++) corner[k].fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(matrixWorld);
        for (let k = 0; k < 3; k++) { // along each edge, the highest point per step
          from.copy(corner[k]);
          to.copy(corner[(k + 1) % 3]);
          if (from.z > near && to.z > near) continue;
          // keep only the part of the edge that lies ahead of the pilot
          if (from.z > near) from.lerp(to, (near - from.z) / (to.z - from.z));
          else if (to.z > near) to.lerp(from, (near - to.z) / (from.z - to.z));
          const x0 = from.x / -from.z, y0 = from.y / -from.z, x1 = to.x / -to.z, y1 = to.y / -to.z, s = noseStep(x0), e = noseStep(x1);
          for (let q = Math.max(0, Math.min(s, e)); q <= Math.min(NOSE_STEPS - 1, Math.max(s, e)); q++) {
            const y = s === e ? Math.max(y0, y1) : lerp(y0, y1, (q - s) / (e - s));
            if (y > top[q]) top[q] = y;
          }
        }
      }
    }
    return top;
  }

  /** Whether the dashboard or the nose covers this point of the picture (both from -1 to 1, up is positive). */
  hides(x, y) {
    if (!this.scene) return false;
    const reach = Math.tan(THREE.MathUtils.degToRad(FOV / 2)), sx = (x * reach * this.camera.aspect) / this.rig.scale.x, sy = y * reach;
    const side = sx * 0.795;
    if (sy < topY(side) / (0.795 - sweep(side))) return true;
    const q = noseStep(sx);
    return q >= 0 && q < NOSE_STEPS && sy < this._noseTop[q];
  }

  /** Something for the metal to mirror: bright sky above a dark cabin. One neutral picture; the lights bring the colour. */
  _surroundings() {
    const g = makeCanvas(16, 128), fade = g.createLinearGradient(0, 0, 0, 128);
    [[0, '#4a5058'], [0.44, '#b9bcc0'], [0.54, '#94979b'], [0.62, '#0a0b0c'], [1, '#050505']].forEach(([k, c]) => fade.addColorStop(k, c));
    g.fillStyle = fade;
    g.fillRect(0, 0, 16, 128);
    const map = canvasTexture(g), geometry = new THREE.SphereGeometry(5, 24, 16), material = new THREE.MeshBasicMaterial({ map, side: THREE.BackSide });
    const room = new THREE.Scene();
    room.add(new THREE.Mesh(geometry, material));
    const generator = new THREE.PMREMGenerator(this.game.renderer), { texture } = generator.fromScene(room);
    generator.dispose();
    geometry.dispose();
    material.dispose();
    map.dispose();
    return texture;
  }

  /** Once per frame while the view is open. */
  update(dt) {
    const G = this.game, t = (this._time += dt);
    this._flash *= Math.exp(-16 * dt);
    if (this.flashLight) this.flashLight.intensity = this._flash * 1.6;

    // shakes with hits and, very slightly, with speed; perfectly still in a hyperspace jump
    const tremble = this._calm ? 0 : Math.min(1, G.speed / G.boostSpeed) ** 2 * 0.0007;
    const shake = G.isWarping ? 0 : G.cameraShake * 0.02 + tremble;
    const wave = (f) => (Math.sin(t * f) + Math.sin(t * f * 1.73 + 1)) * shake * 0.5;
    this.rig.rotation.set(wave(47), wave(41) * 0.8, 0);
    this.rig.position.y = wave(53);

    // the sector's sun, turned into the ship's axes
    const { sun } = G.env, sky = G.scene.background;
    this._invShip.copy(G.playerRoot.quaternion).invert();
    this._sunDir.copy(sun.position).normalize().applyQuaternion(this._invShip);
    this.sun.position.copy(this._sunDir).multiplyScalar(3);
    this.sun.color.copy(sun.color);
    const light = sky.getHSL(this._hsl).l;
    this.ambient.color.copy(sky).lerp(this._white, 0.45);
    this.ambient.intensity = 0.55 + 0.35 * light;
    this.scene.environmentIntensity = 0.25 + light;
    this._oddFrame = !this._oddFrame;
    if (this.sun.castShadow && this._oddFrame && this._sunDir.dot(this._shadowDir) < SHADOW_STEP) {
      this._shadowDir.copy(this._sunDir);
      this.sun.shadow.needsUpdate = true;
    }

    for (const b of this._blinking) b.mesh.visible = Math.sin(t * b.speed + b.phase) > -0.4;
    this._displayWait -= dt;
    if (this._displayWait <= 0) {
      this._displayWait = 1 / DISPLAY_HZ;
      this._drawDisplays(this._readGame(), t);
    }
  }

  /** One display at a time, and the systems display only when something on it changed. */
  _drawDisplays(s, t) {
    this._leftTurn = !this._leftTurn;
    if (this._leftTurn) {
      const blink = s.shield < 0.3 && t % 0.6 < 0.3, pct = (v) => Math.round(v * 100);
      const key = `${pct(s.shield)},${pct(s.hull)},${pct(s.laser)},${pct(s.boost)},${Math.round(s.speed)},${s.firing},${s.overcharged},${blink},${s.message}`;
      const d = this.displays[0];
      if (key !== d.key) {
        d.key = key;
        drawSystems(d.ctx, s, blink);
        d.texture.needsUpdate = true;
      }
    } else {
      drawTactical(this.displays[1].ctx, s, t);
      this.displays[1].texture.needsUpdate = true;
    }
    const on = t % 0.5 < 0.3;
    const lamps = [['LOCK', s.locked, COLORS.target], ['MISSILE', s.missile && on, COLORS.red], ['SHIELD', s.shield < 0.3 && on, COLORS.red], ['HULL', s.hull < 0.35 && on, COLORS.red]];
    const key = lamps.map((l) => (l[1] ? 1 : 0)).join('');
    if (key === this._warningKey) return;
    this._warningKey = key;
    drawWarnings(this.warnings.ctx, lamps);
    this.warnings.texture.needsUpdate = true;
  }

  /** What the instruments show, from the game's own values. */
  _readGame() {
    const G = this.game, s = this._state, mv = G.maneuvers;
    s.shield = clamp(G.shield / G.maxShield, 0, 1);
    s.hull = clamp(G.hull / G.maxHull, 0, 1);
    s.laser = clamp(G.laserEnergy / 100, 0, 1);
    s.boost = clamp(G.boostEnergy / 100, 0, 1);
    s.speed = G.speed;
    s.firing = this._flash > 0.05;
    s.overcharged = G.laserBoostTimer > 0;
    s.torpedoes = G.torpedoes;
    s.maxTorpedoes = G.maxTorpedoes;
    s.jedi = G.jediBlasts;
    s.missile = G.enemyMissiles.length > 0;
    s.hasTarget = Boolean(G.lockedTarget);
    s.locked = s.hasTarget && G.lockProgress >= 1;
    s.contacts.length = 0;
    for (const p of G.powerups) this._addContact(p, { color: COLORS.shield, square: true });
    for (const f of G.friendlies || []) this._addContact(f, { color: COLORS.friend, square: true });
    for (const e of G.enemies) this._addContact(e, { color: e.elite || e.variant === 'vader' ? COLORS.elite : COLORS.red, big: e.kind === 'gunboat', target: e === G.lockedTarget });
    s.moves = MANEUVERS.map((d) => ({ key: String(d.key), ready: !(mv.cooldown[d.id] > 0), active: mv.active?.def === d }));
    s.moves.push({ key: 'H', ready: mv.flares > 0 && !(mv.flareCooldown > 0), active: false });
    [s.message, s.alert] = this._droidMessage(s);
    return s;
  }

  _addContact(o, look) {
    const v = this._vec.copy(o.mesh.position).sub(this.game.playerRoot.position).applyQuaternion(this._invShip).divideScalar(SCANNER_RANGE);
    const flat = Math.hypot(v.x, v.z);
    const k = flat > 1e-4 ? Math.min(0.92, Math.sqrt(flat)) / flat : 1; // square root: near ships spread out, far ones still fit
    this._state.contacts.push({ x: v.x * k, y: v.y * k, z: v.z * k, ...look });
  }

  _droidMessage(s) {
    if (s.missile) return ['MISSILE BEHIND US. BREAK OR FIRE FLARES', true];
    if (s.hull < 0.3) return ['HULL FAILING. PULL OUT OF THE FIGHT', true];
    if (s.shield < 0.05) return ['SHIELDS ARE DOWN', true];
    if (s.shield < 0.3) return ['SHIELDS LOW, REROUTING POWER', true];
    if (this.game.isWarping) return ['HYPERDRIVE ENGAGED', false];
    if (s.overcharged) return ['LASERS OVERCHARGED', false];
    if (s.laser < 0.2) return ['LASERS RECHARGING', false];
    if (s.boost < 0.2) return ['BOOST NEARLY EMPTY', false];
    if (s.jedi >= 3) return ['JEDI BLAST WAVE READY', false];
    if (s.locked && s.torpedoes > 0) return [`${this.game.lockedTarget.label || 'TARGET'} LOCKED. TORPEDO READY`, false];
    return ['ALL SYSTEMS GREEN', false];
  }

  /** Draws the cockpit over the picture already on the canvas. */
  render(renderer) {
    renderer.getSize(this._size);
    const aspect = this._size.x / this._size.y;
    if (aspect !== this.camera.aspect) {
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
      this.rig.scale.x = Math.min(1, aspect / 1.55); // narrow windows still show both displays
    }
    const { autoClear } = renderer, { autoReset } = renderer.info;
    renderer.autoClear = false;
    renderer.info.autoReset = false; // the performance overlay counts both passes
    renderer.clearDepth();
    this._withShadows(renderer, () => renderer.render(this.scene, this.camera));
    renderer.autoClear = autoClear;
    renderer.info.autoReset = autoReset;
  }

  /** Shadows are on for the cockpit only: the game's own scene has none. */
  _withShadows(renderer, fn) {
    renderer.shadowMap.enabled = !this.low;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    try {
      return fn();
    } finally {
      renderer.shadowMap.enabled = false;
    }
  }
}
