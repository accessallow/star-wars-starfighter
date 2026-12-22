import * as THREE from 'three';

/**
 * Pooled, allocation-free VFX building blocks.
 *
 * - BillboardBatch: thousands of camera-facing particles in ONE draw call
 *   (instanced quad, struct-of-arrays state, swap-remove compaction).
 * - DebrisSystem: tumbling shrapnel for every explosion in ONE InstancedMesh.
 * - LightPool: a fixed set of PointLights that live in the scene forever.
 *   Lights are never added/removed at runtime, so lit materials never need
 *   their shader programs rebuilt mid-game.
 */

const _color = new THREE.Color();

// Particle behaviour presets (per batch)
export const PARTICLE_KIND = {
  SPARK: 0, // constant size, alpha = remaining life / fadeRef, no drag
  PUFF: 1, // grows over life, alpha (1-t)*0.95, HSL fire color ramp
  EMBER: 2 // constant size, alpha 1 - t*1.15
};

const billboardVertex = /* glsl */ `
  attribute vec3 iPos;
  attribute float iSize;
  attribute vec4 iColor;
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    vUv = uv;
    vColor = iColor;
    vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
    mv.xy += position.xy * iSize;
    gl_Position = projectionMatrix * mv;
  }
`;

const billboardFragment = /* glsl */ `
  #ifdef USE_PARTICLE_MAP
    uniform sampler2D map;
  #endif
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    vec4 c = vColor;
    #ifdef USE_PARTICLE_MAP
      c *= texture2D(map, vUv);
    #endif
    if (c.a < 0.004) discard;
    gl_FragColor = c;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class BillboardBatch {
  /**
   * @param {THREE.Scene} scene
   * @param {object} opts
   *   capacity, map (texture|null), blending, kind (PARTICLE_KIND), drag (per-second velocity multiplier),
   *   colorRamp: null | 'fire' | 'blue'
   */
  constructor(scene, opts) {
    const cap = opts.capacity;
    this.capacity = cap;
    this.kind = opts.kind ?? PARTICLE_KIND.SPARK;
    this.drag = opts.drag ?? 1;
    this.colorRamp = opts.colorRamp ?? null;
    this.count = 0;

    // Simulation state (struct of arrays)
    this.pos = new Float32Array(cap * 3);
    this.vel = new Float32Array(cap * 3);
    this.age = new Float32Array(cap);
    this.life = new Float32Array(cap);
    this.size = new Float32Array(cap);
    this.fadeRef = new Float32Array(cap);
    this.rgb = new Float32Array(cap * 3);

    // GPU attributes
    const quad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('uv', quad.getAttribute('uv'));
    this.iPos = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    this.iSize = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    this.iColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    for (const a of [this.iPos, this.iSize, this.iColor]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', this.iPos);
    geo.setAttribute('iSize', this.iSize);
    geo.setAttribute('iColor', this.iColor);
    geo.instanceCount = 0;
    this.geometry = geo;

    const defines = {};
    const uniforms = {};
    if (opts.map) {
      defines.USE_PARTICLE_MAP = '';
      uniforms.map = { value: opts.map };
    }
    this.material = new THREE.ShaderMaterial({
      defines,
      uniforms,
      vertexShader: billboardVertex,
      fragmentShader: billboardFragment,
      transparent: true,
      depthWrite: false,
      blending: opts.blending ?? THREE.AdditiveBlending
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = opts.renderOrder ?? 2;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /**
   * Spawn one particle. Returns false when the batch is full (particle dropped).
   * color: linear-space r,g,b (THREE.Color components)
   */
  spawn(x, y, z, vx, vy, vz, life, size, r, g, b, fadeRef = life) {
    if (this.count >= this.capacity) return false;
    const i = this.count++;
    const i3 = i * 3;
    this.pos[i3] = x;
    this.pos[i3 + 1] = y;
    this.pos[i3 + 2] = z;
    this.vel[i3] = vx;
    this.vel[i3 + 1] = vy;
    this.vel[i3 + 2] = vz;
    this.age[i] = 0;
    this.life[i] = life;
    this.size[i] = size;
    this.fadeRef[i] = fadeRef;
    this.rgb[i3] = r;
    this.rgb[i3 + 1] = g;
    this.rgb[i3 + 2] = b;
    return true;
  }

  _kill(i) {
    const last = --this.count;
    if (i === last) return;
    const i3 = i * 3;
    const l3 = last * 3;
    for (let k = 0; k < 3; k++) {
      this.pos[i3 + k] = this.pos[l3 + k];
      this.vel[i3 + k] = this.vel[l3 + k];
      this.rgb[i3 + k] = this.rgb[l3 + k];
    }
    this.age[i] = this.age[last];
    this.life[i] = this.life[last];
    this.size[i] = this.size[last];
    this.fadeRef[i] = this.fadeRef[last];
  }

  clear() {
    this.count = 0;
    this.geometry.instanceCount = 0;
    this.mesh.visible = false;
  }

  update(dt) {
    if (this.count === 0) {
      if (this.mesh.visible) this.clear();
      return;
    }
    const dragF = this.drag === 1 ? 1 : Math.pow(this.drag, dt);
    const kind = this.kind;
    const ramp = this.colorRamp;
    const P = this.pos;
    const V = this.vel;
    const outP = this.iPos.array;
    const outS = this.iSize.array;
    const outC = this.iColor.array;

    let i = 0;
    while (i < this.count) {
      this.age[i] += dt;
      const age = this.age[i];
      const life = this.life[i];
      if (age >= life) {
        this._kill(i);
        continue;
      }
      const i3 = i * 3;
      P[i3] += V[i3] * dt;
      P[i3 + 1] += V[i3 + 1] * dt;
      P[i3 + 2] += V[i3 + 2] * dt;
      if (dragF !== 1) {
        V[i3] *= dragF;
        V[i3 + 1] *= dragF;
        V[i3 + 2] *= dragF;
      }

      const t = age / life;
      let size = this.size[i];
      let alpha;
      let r = this.rgb[i3];
      let g = this.rgb[i3 + 1];
      let b = this.rgb[i3 + 2];
      if (kind === PARTICLE_KIND.PUFF) {
        size *= 0.45 + Math.pow(t, 0.55) * 1.65;
        alpha = (1 - t) * 0.95;
        if (ramp === 'blue') {
          _color.setHSL(0.54 + t * 0.06, 0.95, Math.max(0.24, 0.86 - t * 0.62));
          r = _color.r;
          g = _color.g;
          b = _color.b;
        } else if (ramp === 'fire') {
          _color.setHSL(0.12 - t * 0.11, 1.0, Math.max(0.18, 0.72 - t * 0.55));
          r = _color.r;
          g = _color.g;
          b = _color.b;
        }
      } else if (kind === PARTICLE_KIND.EMBER) {
        alpha = Math.max(0, 1 - t * 1.15);
      } else {
        alpha = Math.min(1, (life - age) / this.fadeRef[i]);
      }

      outP[i3] = P[i3];
      outP[i3 + 1] = P[i3 + 1];
      outP[i3 + 2] = P[i3 + 2];
      outS[i] = size;
      const i4 = i * 4;
      outC[i4] = r;
      outC[i4 + 1] = g;
      outC[i4 + 2] = b;
      outC[i4 + 3] = alpha;
      i++;
    }

    const n = this.count;
    this.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n > 0) {
      this._markDirty(this.iPos, n * 3);
      this._markDirty(this.iSize, n);
      this._markDirty(this.iColor, n * 4);
    }
  }

  _markDirty(attr, len) {
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, len);
    attr.needsUpdate = true;
  }
}

/**
 * Instanced tumbling shrapnel shared by every explosion (single draw call).
 */
export class DebrisSystem {
  constructor(scene, geometry, material, capacity) {
    this.capacity = capacity;
    this.count = 0;
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
    scene.add(this.mesh);

    this.pos = new Float32Array(capacity * 3);
    this.vel = new Float32Array(capacity * 3);
    this.rot = new Float32Array(capacity * 3);
    this.rotVel = new Float32Array(capacity * 3);
    this.scale = new Float32Array(capacity);
    this.age = new Float32Array(capacity);
    this.life = new Float32Array(capacity);

    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
  }

  spawn(x, y, z, vx, vy, vz, rx, ry, rz, rvx, rvy, rvz, scale, life) {
    if (this.count >= this.capacity) return false;
    const i = this.count++;
    const i3 = i * 3;
    this.pos[i3] = x;
    this.pos[i3 + 1] = y;
    this.pos[i3 + 2] = z;
    this.vel[i3] = vx;
    this.vel[i3 + 1] = vy;
    this.vel[i3 + 2] = vz;
    this.rot[i3] = rx;
    this.rot[i3 + 1] = ry;
    this.rot[i3 + 2] = rz;
    this.rotVel[i3] = rvx;
    this.rotVel[i3 + 1] = rvy;
    this.rotVel[i3 + 2] = rvz;
    this.scale[i] = scale;
    this.age[i] = 0;
    this.life[i] = life;
    return true;
  }

  _kill(i) {
    const last = --this.count;
    if (i === last) return;
    const i3 = i * 3;
    const l3 = last * 3;
    for (let k = 0; k < 3; k++) {
      this.pos[i3 + k] = this.pos[l3 + k];
      this.vel[i3 + k] = this.vel[l3 + k];
      this.rot[i3 + k] = this.rot[l3 + k];
      this.rotVel[i3 + k] = this.rotVel[l3 + k];
    }
    this.scale[i] = this.scale[last];
    this.age[i] = this.age[last];
    this.life[i] = this.life[last];
  }

  clear() {
    this.count = 0;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  update(dt) {
    if (this.count === 0) {
      if (this.mesh.visible) this.clear();
      return;
    }
    const dragF = Math.pow(0.55, dt);
    const arr = this.mesh.instanceMatrix.array;
    let i = 0;
    while (i < this.count) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) {
        this._kill(i);
        continue;
      }
      const i3 = i * 3;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.vel[i3] *= dragF;
      this.vel[i3 + 1] *= dragF;
      this.vel[i3 + 2] *= dragF;
      this.rot[i3] += this.rotVel[i3] * dt;
      this.rot[i3 + 1] += this.rotVel[i3 + 1] * dt;
      this.rot[i3 + 2] += this.rotVel[i3 + 2] * dt;

      const t = this.age[i] / this.life[i];
      const fade = t > 0.7 ? Math.max(0, (1 - t) / 0.3) : 1;
      const s = this.scale[i] * fade;
      this._e.set(this.rot[i3], this.rot[i3 + 1], this.rot[i3 + 2]);
      this._q.setFromEuler(this._e);
      this._p.set(this.pos[i3], this.pos[i3 + 1], this.pos[i3 + 2]);
      this._s.set(s, s, s);
      this._m.compose(this._p, this._q, this._s);
      this._m.toArray(arr, i * 16);
      i++;
    }
    const n = this.count;
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n > 0) {
      const attr = this.mesh.instanceMatrix;
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, n * 16);
      attr.needsUpdate = true;
    }
  }
}

/**
 * Fixed pool of point lights. Lights stay in the scene (visible) with intensity 0
 * when idle, so the renderer's light count never changes.
 */
export class LightPool {
  constructor(scene, count) {
    this.lights = [];
    for (let i = 0; i < count; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 100);
      light.userData.owner = null;
      scene.add(light);
      this.lights.push(light);
    }
  }

  /** Acquire a light for `owner` (any object with a `light` field). May steal the dimmest light. */
  acquire(owner, intensity) {
    let best = null;
    for (const l of this.lights) {
      if (!l.userData.owner) {
        best = l;
        break;
      }
      if (!best || l.intensity < best.intensity) best = l;
    }
    if (!best) return null;
    if (best.userData.owner) {
      if (best.intensity >= intensity) return null;
      best.userData.owner.light = null;
    }
    best.userData.owner = owner;
    return best;
  }

  release(light) {
    if (!light) return;
    light.intensity = 0;
    light.userData.owner = null;
  }

  releaseAll() {
    for (const l of this.lights) this.release(l);
  }
}

/** Stand-in for a light on tiers with no light budget (keeps call sites branch-free). */
export function createNullLight() {
  return { intensity: 0, position: new THREE.Vector3(), color: new THREE.Color(), distance: 0, isNullLight: true };
}

/**
 * Merges all static meshes under `container` into one mesh per material.
 * - Stops descending at objects flagged with userData.mergeBoundary (those are merged separately).
 * - Skips transparent materials, Lines/Points, and anything flagged userData.noMerge.
 * - Non-mesh children of merged meshes (e.g. glow outlines) are re-parented to `container`
 *   with their transforms preserved.
 * Returns the created meshes.
 */
export function mergeStaticMeshes(container) {
  container.updateMatrix();
  const buckets = new Map();
  const toRemove = [];
  const rehome = [];

  const relMatrix = (obj) => {
    const m = new THREE.Matrix4();
    let node = obj;
    const chain = [];
    while (node && node !== container) {
      chain.push(node);
      node = node.parent;
    }
    for (let i = chain.length - 1; i >= 0; i--) {
      chain[i].updateMatrix();
      m.multiply(chain[i].matrix);
    }
    return m;
  };

  const visit = (obj) => {
    for (const child of [...obj.children]) {
      if (child.userData.mergeBoundary || child.userData.noMerge) continue;
      const mat = child.material;
      const mergeable =
        child.isMesh && !child.isInstancedMesh && !Array.isArray(mat) && mat && !mat.transparent && child.visible;
      if (mergeable) {
        const m = relMatrix(child);
        let geo = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
        for (const name of Object.keys(geo.attributes)) {
          if (name !== 'position' && name !== 'normal' && name !== 'uv') geo.deleteAttribute(name);
        }
        geo.applyMatrix4(m);
        if (!buckets.has(mat)) buckets.set(mat, []);
        buckets.get(mat).push(geo);
        toRemove.push(child);
        for (const gc of child.children) rehome.push({ obj: gc, matrix: relMatrix(gc) });
      } else {
        visit(child);
      }
    }
  };
  visit(container);

  for (const { obj, matrix } of rehome) {
    obj.removeFromParent();
    matrix.decompose(obj.position, obj.quaternion, obj.scale);
    container.add(obj);
  }
  for (const obj of toRemove) obj.removeFromParent();

  // Drop now-empty groups
  const prune = (obj) => {
    for (const child of [...obj.children]) {
      prune(child);
      if (child.type === 'Group' && child.children.length === 0 && !child.userData.keep) child.removeFromParent();
    }
  };
  prune(container);

  const meshes = [];
  for (const [mat, geos] of buckets) {
    const merged = concatGeometries(geos);
    for (const g of geos) g.dispose();
    const mesh = new THREE.Mesh(merged, mat);
    container.add(mesh);
    meshes.push(mesh);
  }
  return meshes;
}

function concatGeometries(geos) {
  const hasUv = geos.every((g) => g.attributes.uv);
  const hasNormal = geos.every((g) => g.attributes.normal);
  let total = 0;
  for (const g of geos) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3);
  const nor = hasNormal ? new Float32Array(total * 3) : null;
  const uv = hasUv ? new Float32Array(total * 2) : null;
  let o = 0;
  for (const g of geos) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array.subarray(0, n * 3), o * 3);
    if (nor) nor.set(g.attributes.normal.array.subarray(0, n * 3), o * 3);
    if (uv) uv.set(g.attributes.uv.array.subarray(0, n * 2), o * 2);
    o += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (nor) out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (uv) out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}

/**
 * Complete pooled combat VFX: explosions (flash + shockwave + fire puffs + shrapnel + embers +
 * pooled flash light) and impact sparks. Shared by the game and the simulator.
 * Zero GPU-resource allocation after construction; ~9 draw calls regardless of explosion count.
 */
export class CombatVfx {
  /**
   * @param {THREE.Scene} scene
   * @param {object} res  { fireTex, blueFireTex, sparkTex, blueSparkTex, expFlashGeo, expRingGeo, expDebrisGeo, expDebrisMat }
   * @param {object} quality  tier settings from quality.js (capacities, fxScale, explosionRigs)
   * @param {LightPool|null} lightPool
   */
  constructor(scene, res, quality, lightPool = null) {
    const Q = quality;
    this.fxScale = Q.fxScale ?? 1;
    this.lightPool = lightPool;
    this.explosions = [];
    this.batches = {
      sparks: new BillboardBatch(scene, { capacity: Q.sparkCapacity, map: null, blending: THREE.NormalBlending, kind: PARTICLE_KIND.SPARK }),
      firePuffs: new BillboardBatch(scene, { capacity: Q.puffCapacity, map: res.fireTex, kind: PARTICLE_KIND.PUFF, drag: 0.28, colorRamp: 'fire' }),
      bluePuffs: new BillboardBatch(scene, { capacity: Math.ceil(Q.puffCapacity * 0.6), map: res.blueFireTex, kind: PARTICLE_KIND.PUFF, drag: 0.28, colorRamp: 'blue' }),
      embers: new BillboardBatch(scene, { capacity: Q.emberCapacity, map: res.sparkTex, kind: PARTICLE_KIND.EMBER, drag: 0.22 }),
      blueEmbers: new BillboardBatch(scene, { capacity: Math.ceil(Q.emberCapacity * 0.6), map: res.blueSparkTex, kind: PARTICLE_KIND.EMBER, drag: 0.22 })
    };
    this.debris = new DebrisSystem(scene, res.expDebrisGeo, res.expDebrisMat, Q.debrisCapacity);

    // Reusable flash + shockwave rigs (no per-explosion materials)
    this.rigs = [];
    for (let i = 0; i < Q.explosionRigs; i++) {
      const flashMat = new THREE.MeshBasicMaterial({ color: 0xfff6dd, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
      const flash = new THREE.Mesh(res.expFlashGeo, flashMat);
      flash.visible = false;
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffcc77,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      ringMat.forceSinglePass = true; // additive => draw order irrelevant: one pass instead of two
      const ring = new THREE.Mesh(res.expRingGeo, ringMat);
      ring.visible = false;
      scene.add(flash, ring);
      this.rigs.push({ flash, ring, flashMat, ringMat, busy: false });
    }
  }

  get particleCount() {
    let n = 0;
    for (const b of Object.values(this.batches)) n += b.count;
    return n;
  }

  spawnExplosion(pos, scale = 1, blueWhite = false) {
    const fxScale = this.fxScale;
    const maxDuration = 1.45 + scale * 0.35;
    const ex = { rig: null, light: null, age: 0, maxDuration, scale, blueWhite };

    // Layers 1+2: thermal flash sphere + tilted shockwave ring
    const rig = this.rigs.find((r) => !r.busy);
    if (rig) {
      rig.busy = true;
      ex.rig = rig;
      rig.flashMat.color.setHex(blueWhite ? 0xecfbff : 0xfff6dd);
      rig.flashMat.opacity = 1;
      rig.flash.position.copy(pos);
      rig.flash.scale.setScalar(scale);
      rig.flash.visible = true;
      rig.ringMat.color.setHex(blueWhite ? 0x77e8ff : 0xffcc77);
      rig.ringMat.opacity = 0.9;
      rig.ring.position.copy(pos);
      rig.ring.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
      rig.ring.scale.setScalar(0.001);
      rig.ring.visible = true;
    }

    // Dynamic flash light from the fixed pool (never changes the scene's light count)
    const light = this.lightPool ? this.lightPool.acquire(ex, 28 * scale) : null;
    if (light) {
      ex.light = light;
      light.color.setHex(blueWhite ? 0x70e6ff : 0xffaa44);
      light.distance = 180 * scale;
      light.position.copy(pos);
      light.intensity = 28 * scale;
    }

    // Layer 3: volumetric fire & smoke puffs
    const puffs = blueWhite ? this.batches.bluePuffs : this.batches.firePuffs;
    const puffCount = Math.max(3, Math.floor(9 * Math.max(1, scale * 0.8) * fxScale));
    for (let i = 0; i < puffCount; i++) {
      let dx = Math.random() - 0.5;
      let dy = Math.random() - 0.5;
      let dz = Math.random() - 0.5;
      const sp = ((6 + Math.random() * 14) * scale) / (Math.hypot(dx, dy, dz) || 1);
      dx *= sp;
      dy *= sp;
      dz *= sp;
      puffs.spawn(pos.x, pos.y, pos.z, dx, dy, dz, maxDuration, (5.5 + Math.random() * 5.0) * scale, 1, 1, 1);
    }

    // Layer 4: tumbling hull & solar-array shrapnel
    const debrisCount = Math.floor(18 * scale * fxScale);
    for (let i = 0; i < debrisCount; i++) {
      let vx = Math.random() - 0.5;
      let vy = Math.random() - 0.5;
      let vz = Math.random() - 0.5;
      const sp = ((16 + Math.random() * 34) * scale) / (Math.hypot(vx, vy, vz) || 1);
      this.debris.spawn(
        pos.x, pos.y, pos.z,
        vx * sp, vy * sp, vz * sp,
        Math.random() * 6, Math.random() * 6, Math.random() * 6,
        (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14,
        (0.65 + Math.random() * 0.95) * Math.min(1.8, scale),
        maxDuration
      );
    }

    // Layer 5: fast glowing round embers
    const embers = blueWhite ? this.batches.blueEmbers : this.batches.embers;
    _color.setHex(blueWhite ? 0xa8f0ff : 0xffb84d);
    const r = _color.r;
    const g = _color.g;
    const b = _color.b;
    const emberSize = 1.8 * scale * 0.72; // matches the old size-attenuated PointsMaterial footprint
    const emberCount = Math.floor(85 * scale * fxScale);
    for (let i = 0; i < emberCount; i++) {
      const vx = Math.random() - 0.5;
      const vy = Math.random() - 0.5;
      const vz = Math.random() - 0.5;
      const sp = ((25 + Math.random() * 52) * scale) / (Math.hypot(vx, vy, vz) || 1);
      embers.spawn(pos.x, pos.y, pos.z, vx * sp, vy * sp, vz * sp, maxDuration, emberSize, r, g, b);
    }

    this.explosions.push(ex);
    return ex;
  }

  spawnImpactSparks(pos, color, count, duration = 0.4, speed = 35, size = 0.45) {
    if (count > 1 && this.fxScale < 1) count = Math.max(1, Math.round(count * this.fxScale));
    _color.setHex(color);
    const r = _color.r;
    const g = _color.g;
    const b = _color.b;
    const quad = size * 1.15; // billboard footprint of the old 1x1x1 spark cube
    const sparks = this.batches.sparks;
    for (let i = 0; i < count; i++) {
      const vx = (Math.random() - 0.5) * 2;
      const vy = (Math.random() - 0.5) * 2;
      const vz = (Math.random() - 0.5) * 2;
      const sp = (speed * (0.4 + Math.random() * 0.8)) / (Math.hypot(vx, vy, vz) || 1);
      sparks.spawn(pos.x, pos.y, pos.z, vx * sp, vy * sp, vz * sp, duration * (0.7 + Math.random() * 0.5), quad, r, g, b, duration);
    }
  }

  _release(ex) {
    if (ex.rig) {
      ex.rig.flash.visible = false;
      ex.rig.ring.visible = false;
      ex.rig.busy = false;
      ex.rig = null;
    }
    if (ex.light && this.lightPool) {
      this.lightPool.release(ex.light);
      ex.light = null;
    }
  }

  update(dt) {
    for (const batch of Object.values(this.batches)) batch.update(dt);
    this.debris.update(dt);

    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      ex.age += dt;
      const t = ex.age / ex.maxDuration;
      if (t >= 1) {
        this._release(ex);
        this.explosions.splice(i, 1);
        continue;
      }
      // Flash light & core decay in first ~18%
      const flashFade = Math.max(0, 1 - t * 5.2);
      if (ex.light) {
        ex.light.intensity = 28 * ex.scale * flashFade;
        if (flashFade <= 0 && this.lightPool) {
          this.lightPool.release(ex.light);
          ex.light = null;
        }
      }
      if (ex.rig) {
        ex.rig.flash.scale.setScalar(ex.scale * (1 + t * 5.0));
        ex.rig.flashMat.opacity = flashFade;
        ex.rig.flash.visible = flashFade > 0.002;
        // Shockwave ring expansion
        ex.rig.ring.scale.setScalar(Math.max(0.001, Math.pow(t, 0.42) * 19 * ex.scale));
        const ringOpacity = Math.max(0, 0.9 * (1 - t * 1.45));
        ex.rig.ringMat.opacity = ringOpacity;
        ex.rig.ring.visible = ringOpacity > 0.002;
      }
    }
  }

  clear() {
    for (const ex of this.explosions) this._release(ex);
    this.explosions.length = 0;
    for (const b of Object.values(this.batches)) b.clear();
    this.debris.clear();
  }
}

const SHIELD_MAX_HITS = 4;
const _shieldLocal = new THREE.Vector3();

/**
 * Deflector-shield bubble around a ship: invisible until hit, then a bright spot at the impact point,
 * a ripple ring spreading across the bubble from it, and a faint rim glow, fading out over `duration`.
 * Up to four overlapping hits. Costs nothing while idle (hidden).
 */
export class ShieldBubble {
  /**
   * @param {THREE.Object3D} ship parent the bubble follows (local space)
   * @param {object} [options]
   * @param {number} [options.color=0x66d9ff]
   * @param {number} [options.duration=0.55] seconds a hit stays visible
   * @param {number} [options.padding=1.18] bubble size relative to the ship's bounding box
   */
  constructor(ship, { color = 0x66d9ff, duration = 0.55, padding = 1.18 } = {}) {
    this.ship = ship;
    this.duration = duration;
    const box = new THREE.Box3().setFromObject(ship);
    const size = box.getSize(new THREE.Vector3()).multiplyScalar(0.5 * padding);
    const center = box.getCenter(new THREE.Vector3());
    ship.worldToLocal(center);
    // Ellipsoid around the ship; never flatter than ~45% of its width so it reads as a bubble
    const rx = size.x;
    const rz = size.z;
    const ry = Math.max(size.y, 0.45 * Math.max(rx, rz));
    this.radii = new THREE.Vector3(rx, ry, rz);

    const hitDirs = [];
    for (let i = 0; i < SHIELD_MAX_HITS; i++) hitDirs.push(new THREE.Vector3(0, 0, -1));
    this.uniforms = {
      uColor: { value: new THREE.Color(color) },
      uHitDir: { value: hitDirs },
      uHitAge: { value: new Array(SHIELD_MAX_HITS).fill(1) }, // normalised age 0..1 (1 = finished)
      uHitStrength: { value: new Array(SHIELD_MAX_HITS).fill(0) }
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        varying vec3 vDir;
        varying vec3 vViewNormal;
        varying vec3 vViewPos;
        void main() {
          vDir = normalize(position);
          vViewNormal = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewPos = mv.xyz;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        #define MAX_HITS ${SHIELD_MAX_HITS}
        uniform vec3 uColor;
        uniform vec3 uHitDir[MAX_HITS];
        uniform float uHitAge[MAX_HITS];
        uniform float uHitStrength[MAX_HITS];
        varying vec3 vDir;
        varying vec3 vViewNormal;
        varying vec3 vViewPos;
        void main() {
          vec3 n = normalize(vViewNormal);
          float facing = abs(dot(n, normalize(-vViewPos)));
          float rim = pow(1.0 - facing, 2.2);
          vec3 dir = normalize(vDir);
          float glow = 0.0;
          float core = 0.0;
          for (int i = 0; i < MAX_HITS; i++) {
            float t = uHitAge[i];
            if (t >= 1.0) continue;
            float fade = (1.0 - t) * (1.0 - t);
            float d = acos(clamp(dot(dir, uHitDir[i]), -1.0, 1.0)); // angle from the impact point
            float spot = exp(-d * d * 38.0) * (1.0 - t * 0.6);        // white-hot flare at the impact
            float halo = exp(-d * d * 4.5) * 0.32;                    // soft glow around it
            float ringR = 0.12 + t * 1.5;                             // ripple spreading over the bubble
            float ring = exp(-pow((d - ringR) * 11.0, 2.0)) * 0.75 * (1.0 - smoothstep(1.2, 2.0, d));
            float bands = 0.6 + 0.4 * sin(d * 30.0 - t * 34.0);       // shimmer in the ripple
            float edge = rim * exp(-d * d * 1.2) * 0.5;               // bubble outline on the struck side
            float s = uHitStrength[i] * fade;
            glow += s * (spot * 2.2 + halo + ring * bands + edge);
            core += s * spot;
          }
          glow = min(glow, 2.5);
          vec3 col = mix(uColor, vec3(1.0), clamp(core * 0.8, 0.0, 1.0));
          gl_FragColor = vec4(col * max(1.0, glow * 0.6), clamp(glow, 0.0, 1.0));
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), this.material);
    this.mesh.scale.copy(this.radii);
    this.mesh.position.copy(center);
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    ship.add(this.mesh);
    this._ages = new Array(SHIELD_MAX_HITS).fill(Infinity);
    this._next = 0;
    this.enabled = true;
  }

  /** Register a hit; worldPos is where the shot struck (null: a random point). */
  hit(worldPos, strength = 1) {
    const dir = this.uniforms.uHitDir.value[this._next];
    if (worldPos) {
      _shieldLocal.copy(worldPos);
      this.ship.worldToLocal(_shieldLocal).sub(this.mesh.position).divide(this.radii);
      if (_shieldLocal.lengthSq() < 1e-6) _shieldLocal.set(0, 0, -1);
      dir.copy(_shieldLocal).normalize();
    } else {
      dir.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    }
    this._ages[this._next] = 0;
    this.uniforms.uHitStrength.value[this._next] = strength;
    this._next = (this._next + 1) % SHIELD_MAX_HITS;
    this.mesh.visible = this.enabled;
  }

  update(dt) {
    let active = false;
    for (let i = 0; i < SHIELD_MAX_HITS; i++) {
      this._ages[i] += dt;
      const t = this._ages[i] / this.duration;
      this.uniforms.uHitAge.value[i] = Math.min(1, t);
      if (t < 1) active = true;
    }
    this.mesh.visible = active && this.enabled;
  }

  clear() {
    this._ages.fill(Infinity);
    this.uniforms.uHitAge.value.fill(1);
    this.mesh.visible = false;
  }
}
