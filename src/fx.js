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
  PUFF: 1, // grows over life, alpha (1-t)*0.95, colour from the batch's ramp
  EMBER: 2, // constant size, alpha 1 - t*1.15
  FLASH: 3, // fast-expanding bright flash, alpha (1-t)^2
  STREAK: 4, // velocity-stretched spark that cools from white-hot to red
  SMOKE: 5 // slow billowing smoke: fades in, lingers, fades out
};

const billboardVertex = /* glsl */ `
  attribute vec3 iPos;
  attribute float iSize;
  attribute vec4 iColor;
  attribute float iRot;
  #ifdef USE_STREAK
    attribute vec3 iVel;
    uniform float uStretch;
  #endif
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    vUv = uv;
    vColor = iColor;
    vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
    #ifdef USE_STREAK
      // Quad stretched along the on-screen direction of travel (motion-blurred spark)
      vec2 v2 = (mat3(modelViewMatrix) * iVel).xy;
      float len = length(v2);
      vec2 d = len > 1e-4 ? v2 / len : vec2(0.0, 1.0);
      vec2 side = vec2(d.y, -d.x); // (side, d) must be a rotation, not a mirror, or the quad is back-face culled
      mv.xy += side * position.x * iSize + d * position.y * iSize * (1.0 + len * uStretch);
    #else
      float c = cos(iRot);
      float s = sin(iRot);
      mv.xy += mat2(c, s, -s, c) * position.xy * iSize;
    #endif
    gl_Position = projectionMatrix * mv;
  }
`;

const billboardFragment = /* glsl */ `
  #ifdef USE_PARTICLE_MAP
    uniform sampler2D map;
  #endif
  #ifdef USE_PREMULT
    uniform float uOcclusion;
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
    #ifdef USE_PREMULT
      // Glow + occlusion: emits its colour AND hides part of what is behind it, so fire and smoke read
      // over bright clouds and planets as well as black space (pure additive vanished on white).
      gl_FragColor = vec4(gl_FragColor.rgb * c.a, c.a * uOcclusion);
    #endif
  }
`;

// Colour ramps (linear RGB), sampled by normalised age t in [0, 1]
const RAMPS = {
  // white-hot core -> yellow -> orange -> deep red -> dim ember
  fireball: [[0, 1.0, 0.88, 0.62], [0.1, 1.0, 0.66, 0.26], [0.35, 0.95, 0.38, 0.07], [0.65, 0.62, 0.15, 0.03], [1, 0.16, 0.04, 0.02]],
  blueFireball: [[0, 0.92, 0.98, 1.0], [0.15, 0.55, 0.88, 1.0], [0.45, 0.2, 0.55, 1.0], [1, 0.05, 0.12, 0.35]],
  spark: [[0, 1.0, 0.97, 0.88], [0.25, 1.0, 0.8, 0.42], [0.6, 1.0, 0.42, 0.1], [1, 0.6, 0.12, 0.03]],
  blueSpark: [[0, 0.95, 1.0, 1.0], [0.4, 0.55, 0.9, 1.0], [1, 0.15, 0.4, 1.0]],
  // lit by the fire at first, then a cool grey cloud catching the starlight
  smoke: [[0, 0.78, 0.5, 0.3], [0.22, 0.52, 0.46, 0.4], [1, 0.32, 0.32, 0.34]]
};

function sampleRamp(ramp, t, out) {
  let k = 1;
  while (k < ramp.length - 1 && ramp[k][0] < t) k++;
  const a = ramp[k - 1];
  const b = ramp[k];
  const f = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0] || 1)));
  out[0] = a[1] + (b[1] - a[1]) * f;
  out[1] = a[2] + (b[2] - a[2]) * f;
  out[2] = a[3] + (b[3] - a[3]) * f;
}
const _rampOut = [0, 0, 0];

/**
 * Soft billowing puff (fbm value noise inside a soft circle): fire and smoke billboards that, rotated
 * randomly per particle, read as turbulent volume instead of smooth round blobs. White; tinted per particle.
 */
export function createPuffTexture(size = 128) {
  const lattice = 16;
  const rnd = new Float32Array((lattice + 1) * (lattice + 1));
  let seed = 1337;
  for (let i = 0; i < rnd.length; i++) {
    seed = (seed * 16807) % 2147483647;
    rnd[i] = seed / 2147483647;
  }
  const noise = (x, y) => {
    const xi = Math.floor(x) % lattice;
    const yi = Math.floor(y) % lattice;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const at = (ix, iy) => rnd[(iy % lattice) * (lattice + 1) + (ix % lattice)];
    const a = at(xi, yi);
    const b = at(xi + 1, yi);
    const c = at(xi, yi + 1);
    const d = at(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const ny = y / size;
      let n = 0;
      let amp = 0.5;
      let freq = 4;
      for (let o = 0; o < 4; o++) {
        n += amp * noise(nx * freq, ny * freq);
        freq *= 2;
        amp *= 0.5;
      }
      const dx = nx - 0.5;
      const dy = ny - 0.5;
      const r = Math.sqrt(dx * dx + dy * dy) * 2; // 0 centre .. 1 edge
      const falloff = Math.max(0, 1 - r);
      const a = Math.min(1, Math.max(0, (n * 1.35 - 0.28) * 1.6) * Math.pow(falloff, 1.2) * 1.4);
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft radial glow (white), for flashes, streaks and laser/torpedo halos. */
export function createGlowTexture(size = 64, stops = [[0, 1], [0.18, 0.85], [0.45, 0.28], [1, 0]]) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, a] of stops) grad.addColorStop(o, `rgba(255,255,255,${a})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Jagged hull shard for explosion debris (a flattened, skewed tetrahedron): reads as torn plating
 * instead of the flat rectangular boxes, which looked like black squares tumbling past the camera.
 */
export function createShardGeometry() {
  const geo = new THREE.TetrahedronGeometry(0.75);
  geo.scale(1.55, 0.32, 1.15);
  geo.rotateY(0.4);
  geo.computeVertexNormals();
  return geo;
}

export function createShardMaterial() {
  return new THREE.MeshStandardMaterial({
    color: 0x6a7280,
    roughness: 0.42,
    metalness: 0.55,
    emissive: 0x2a1206, // faint heat glow from the blast
    flatShading: true
  });
}

/**
 * Soft shockwave band for the explosion RingGeometry(0.65, 1.35): its planar UVs put the ring between
 * radius 0.24 and 0.5 of the texture; brightest just inside the outer (leading) edge.
 */
export function createRingTexture(size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0)');
  grad.addColorStop(0.84, 'rgba(255,255,255,0.1)');
  grad.addColorStop(0.95, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Batch of camera-facing particles drawn as instanced quads.
 * Simulation lives in typed arrays; dead particles are swap-removed so the
 * live range is always [0, count) and maps 1:1 onto instanceCount.
 */
export class BillboardBatch {
  /**
   * @param {THREE.Scene} scene
   * @param {object} opts
   *   capacity, map (texture|null), blending, kind (PARTICLE_KIND), drag (per-second velocity multiplier),
   *   colorRamp: null | 'fire' | 'blue' | a RAMPS key, stretch (STREAK: quad length per unit/s of speed)
   */
  constructor(scene, opts) {
    const cap = opts.capacity;
    this.capacity = cap;
    this.kind = opts.kind ?? PARTICLE_KIND.SPARK;
    this.drag = opts.drag ?? 1;
    this.colorRamp = opts.colorRamp ?? null;
    this.ramp = RAMPS[this.colorRamp] || null;
    this.streak = this.kind === PARTICLE_KIND.STREAK;
    this.count = 0;

    // Simulation state (struct of arrays)
    this.pos = new Float32Array(cap * 3);
    this.vel = new Float32Array(cap * 3);
    this.age = new Float32Array(cap);
    this.life = new Float32Array(cap);
    this.size = new Float32Array(cap);
    this.fadeRef = new Float32Array(cap);
    this.rgb = new Float32Array(cap * 3);
    this.rot = new Float32Array(cap);
    this.spin = new Float32Array(cap);

    // GPU attributes
    const quad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('uv', quad.getAttribute('uv'));
    this.iPos = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    this.iSize = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    this.iColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    this.iRot = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    const attrs = [this.iPos, this.iSize, this.iColor, this.iRot];
    if (this.streak) {
      this.iVel = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      attrs.push(this.iVel);
      geo.setAttribute('iVel', this.iVel);
    }
    for (const a of attrs) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', this.iPos);
    geo.setAttribute('iSize', this.iSize);
    geo.setAttribute('iColor', this.iColor);
    geo.setAttribute('iRot', this.iRot);
    geo.instanceCount = 0;
    this.geometry = geo;

    const defines = {};
    const uniforms = {};
    if (opts.map) {
      defines.USE_PARTICLE_MAP = '';
      uniforms.map = { value: opts.map };
    }
    if (this.streak) {
      defines.USE_STREAK = '';
      uniforms.uStretch = { value: opts.stretch ?? 0.03 };
    }
    const premult = opts.occlusion !== undefined;
    if (premult) {
      defines.USE_PREMULT = '';
      uniforms.uOcclusion = { value: opts.occlusion };
    }
    this.material = new THREE.ShaderMaterial({
      defines,
      uniforms,
      vertexShader: billboardVertex,
      fragmentShader: billboardFragment,
      transparent: true,
      depthWrite: false,
      blending: premult ? THREE.CustomBlending : opts.blending ?? THREE.AdditiveBlending
    });
    if (premult) {
      this.material.blendSrc = THREE.OneFactor;
      this.material.blendDst = THREE.OneMinusSrcAlphaFactor;
    }

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = opts.renderOrder ?? 2;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /**
   * Spawn one particle. Returns false when the batch is full (particle dropped).
   * color: linear-space r,g,b (THREE.Color components). delay: seconds before it appears.
   * spin: rotation speed (rad/s); the start angle is random.
   */
  spawn(x, y, z, vx, vy, vz, life, size, r, g, b, fadeRef = life, delay = 0, spin = 0) {
    if (this.count >= this.capacity) return false;
    const i = this.count++;
    const i3 = i * 3;
    this.pos[i3] = x;
    this.pos[i3 + 1] = y;
    this.pos[i3 + 2] = z;
    this.vel[i3] = vx;
    this.vel[i3 + 1] = vy;
    this.vel[i3 + 2] = vz;
    this.age[i] = -delay;
    this.life[i] = life;
    this.size[i] = size;
    this.fadeRef[i] = fadeRef;
    this.rgb[i3] = r;
    this.rgb[i3 + 1] = g;
    this.rgb[i3 + 2] = b;
    this.rot[i] = Math.random() * Math.PI * 2;
    this.spin[i] = spin;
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
    this.rot[i] = this.rot[last];
    this.spin[i] = this.spin[last];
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
    const legacyRamp = this.colorRamp;
    const ramp = this.ramp;
    const P = this.pos;
    const V = this.vel;
    const outP = this.iPos.array;
    const outS = this.iSize.array;
    const outC = this.iColor.array;
    const outR = this.iRot.array;
    const outV = this.streak ? this.iVel.array : null;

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
      const i4 = i * 4;
      if (age < 0) {
        // Delayed spawn: not visible yet
        outP[i3] = P[i3];
        outP[i3 + 1] = P[i3 + 1];
        outP[i3 + 2] = P[i3 + 2];
        outS[i] = 0;
        outC[i4 + 3] = 0;
        if (outV) outV[i3] = outV[i3 + 1] = outV[i3 + 2] = 0;
        i++;
        continue;
      }
      P[i3] += V[i3] * dt;
      P[i3 + 1] += V[i3 + 1] * dt;
      P[i3 + 2] += V[i3 + 2] * dt;
      if (dragF !== 1) {
        V[i3] *= dragF;
        V[i3 + 1] *= dragF;
        V[i3 + 2] *= dragF;
      }
      this.rot[i] += this.spin[i] * dt;

      const t = age / life;
      let size = this.size[i];
      let alpha;
      let r = this.rgb[i3];
      let g = this.rgb[i3 + 1];
      let b = this.rgb[i3 + 2];
      if (kind === PARTICLE_KIND.PUFF) {
        size *= 0.45 + Math.pow(t, 0.55) * 1.65;
        alpha = (1 - t) * 0.95;
        if (ramp) {
          // Fireball: quick swell, hot core cooling through orange to deep red
          size = this.size[i] * (0.35 + Math.pow(t, 0.4) * 1.45);
          alpha = Math.min(1, t * 14) * Math.pow(1 - t, 0.85);
          sampleRamp(ramp, t, _rampOut);
          r *= _rampOut[0];
          g *= _rampOut[1];
          b *= _rampOut[2];
        } else if (legacyRamp === 'blue') {
          _color.setHSL(0.54 + t * 0.06, 0.95, Math.max(0.24, 0.86 - t * 0.62));
          r = _color.r;
          g = _color.g;
          b = _color.b;
        } else if (legacyRamp === 'fire') {
          _color.setHSL(0.12 - t * 0.11, 1.0, Math.max(0.18, 0.72 - t * 0.55));
          r = _color.r;
          g = _color.g;
          b = _color.b;
        }
      } else if (kind === PARTICLE_KIND.SMOKE) {
        size *= 0.55 + Math.pow(t, 0.5) * 1.9;
        alpha = Math.min(1, t * 5) * Math.pow(1 - t, 1.2) * 0.78;
        if (ramp) {
          sampleRamp(ramp, t, _rampOut);
          r *= _rampOut[0];
          g *= _rampOut[1];
          b *= _rampOut[2];
        }
      } else if (kind === PARTICLE_KIND.FLASH) {
        size *= 0.55 + t * 1.6;
        alpha = (1 - t) * (1 - t);
      } else if (kind === PARTICLE_KIND.STREAK) {
        alpha = 1 - Math.pow(t, 1.6);
        size *= 1 - t * 0.45;
        if (ramp) {
          sampleRamp(ramp, t, _rampOut);
          r *= _rampOut[0];
          g *= _rampOut[1];
          b *= _rampOut[2];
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
      outR[i] = this.rot[i];
      if (outV) {
        outV[i3] = V[i3];
        outV[i3 + 1] = V[i3 + 1];
        outV[i3 + 2] = V[i3 + 2];
      }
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
      this._markDirty(this.iRot, n);
      if (outV) this._markDirty(this.iVel, n * 3);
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
   * @param {object} res  { expRingGeo, expDebrisGeo, expDebrisMat } (+ optional puffTex, glowTex, ringTex)
   * @param {object} quality  tier settings from quality.js (capacities, fxScale, explosionRigs)
   * @param {LightPool|null} lightPool
   */
  constructor(scene, res, quality, lightPool = null) {
    const Q = quality;
    this.fxScale = Q.fxScale ?? 1;
    this.lightPool = lightPool;
    this.explosions = [];
    const puffTex = res.puffTex || createPuffTexture();
    const glowTex = res.glowTex || createGlowTexture();
    this.glowTex = glowTex;
    this.batches = {
      // Impact sparks: soft glowing streaks stretched along their motion (were flat square quads)
      sparks: new BillboardBatch(scene, { capacity: Q.sparkCapacity, map: glowTex, kind: PARTICLE_KIND.STREAK, drag: 0.55, stretch: 0.028, renderOrder: 4 }),
      // Smoke first (normal blending), then additive fire glowing through it
      smoke: new BillboardBatch(scene, { capacity: Q.puffCapacity, map: puffTex, occlusion: 1, kind: PARTICLE_KIND.SMOKE, drag: 0.42, colorRamp: 'smoke', renderOrder: 1 }),
      fireball: new BillboardBatch(scene, { capacity: Q.puffCapacity, map: puffTex, occlusion: 0.55, kind: PARTICLE_KIND.PUFF, drag: 0.3, colorRamp: 'fireball', renderOrder: 3 }),
      blueFireball: new BillboardBatch(scene, { capacity: Math.ceil(Q.puffCapacity * 0.6), map: puffTex, occlusion: 0.4, kind: PARTICLE_KIND.PUFF, drag: 0.3, colorRamp: 'blueFireball', renderOrder: 3 }),
      streaks: new BillboardBatch(scene, { capacity: Math.ceil(Q.emberCapacity * 0.6), map: glowTex, kind: PARTICLE_KIND.STREAK, drag: 0.5, colorRamp: 'spark', stretch: 0.035, renderOrder: 4 }),
      blueStreaks: new BillboardBatch(scene, { capacity: Math.ceil(Q.emberCapacity * 0.4), map: glowTex, kind: PARTICLE_KIND.STREAK, drag: 0.5, colorRamp: 'blueSpark', stretch: 0.035, renderOrder: 4 }),
      embers: new BillboardBatch(scene, { capacity: Math.ceil(Q.emberCapacity * 0.25), map: glowTex, kind: PARTICLE_KIND.EMBER, drag: 0.6, renderOrder: 4 }),
      flash: new BillboardBatch(scene, { capacity: 160, map: glowTex, kind: PARTICLE_KIND.FLASH, renderOrder: 5 })
    };
    this.debris = new DebrisSystem(scene, res.expDebrisGeo, res.expDebrisMat, Q.debrisCapacity);

    // Reusable shockwave rings (no per-explosion materials)
    this.rigs = [];
    for (let i = 0; i < Q.explosionRigs; i++) {
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffcc77,
        map: res.ringTex || createRingTexture(),
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      ringMat.forceSinglePass = true; // additive => draw order irrelevant: one pass instead of two
      const ring = new THREE.Mesh(res.expRingGeo, ringMat);
      ring.visible = false;
      scene.add(ring);
      this.rigs.push({ ring, ringMat, busy: false });
    }
  }

  get particleCount() {
    let n = 0;
    for (const b of Object.values(this.batches)) n += b.count;
    return n;
  }

  /** A quick bright glow (muzzle flashes, torpedo launches, impacts). */
  /**
   * One puff of a decoy flare's smoke trail. Smoke is drawn with normal blending, so unlike the flare's additive glow
   * it still shows against a bright daylight sky (Naboo, Crait, Vandor).
   */
  spawnFlareSmoke(pos) {
    const r = Math.random;
    this.batches.smoke.spawn(pos.x, pos.y, pos.z, (r() - 0.5) * 1.6, 0.5 + r() * 0.6, (r() - 0.5) * 1.6, 0.9 + r() * 0.5, 1.5 + r() * 0.9, 1.25, 1.2, 1.15, 1, 0, (r() - 0.5) * 0.8);
  }

  spawnFlash(pos, colorHex, size, life = 0.12, delay = 0) {
    _color.setHex(colorHex);
    this.batches.flash.spawn(pos.x, pos.y, pos.z, 0, 0, 0, life, size, _color.r, _color.g, _color.b, life, delay);
  }

  /**
   * Layered explosion: flash + light, turbulent fireball cooling from white-hot to deep red, billowing
   * smoke that lingers after the fire, motion-streaked sparks, slow embers, tumbling debris and a
   * shockwave ring. Big ships (scale >= 1.4) add staggered secondary blasts. blueWhite: Jedi/Force kill.
   */
  spawnExplosion(pos, scale = 1, blueWhite = false) {
    const fx = this.fxScale;
    const s = scale;
    const maxDuration = 1.45 + s * 0.35;
    const ex = { rig: null, light: null, age: 0, maxDuration, scale: s, blueWhite };

    // Shockwave ring
    const rig = this.rigs.find((r) => !r.busy);
    if (rig) {
      rig.busy = true;
      ex.rig = rig;
      rig.ringMat.color.setHex(blueWhite ? 0x77e8ff : 0xffc98a);
      rig.ringMat.opacity = 0.6;
      rig.ring.position.copy(pos);
      rig.ring.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
      rig.ring.scale.setScalar(0.001);
      rig.ring.visible = true;
    }

    // Light flash from the fixed pool (never changes the scene's light count)
    const light = this.lightPool ? this.lightPool.acquire(ex, 28 * s) : null;
    if (light) {
      ex.light = light;
      light.color.setHex(blueWhite ? 0x70e6ff : 0xffaa44);
      light.distance = 180 * s;
      light.position.copy(pos);
      light.intensity = 28 * s;
    }

    this._burst(pos.x, pos.y, pos.z, s, blueWhite, 0, fx, true);

    // Secondary detonations ripple through larger hulls
    if (s >= 1.4) {
      const n = s >= 2 ? 3 : 2;
      for (let k = 0; k < n; k++) {
        let dx = Math.random() - 0.5;
        let dy = Math.random() - 0.5;
        let dz = Math.random() - 0.5;
        const d = ((2.5 + Math.random() * 2.5) * s) / (Math.hypot(dx, dy, dz) || 1);
        this._burst(pos.x + dx * d, pos.y + dy * d, pos.z + dz * d, s * 0.55, blueWhite, 0.14 + k * 0.13 + Math.random() * 0.1, fx, false);
      }
    }

    // Tumbling hull & solar-array shrapnel
    const debrisCount = Math.floor(18 * s * fx);
    for (let i = 0; i < debrisCount; i++) {
      let vx = Math.random() - 0.5;
      let vy = Math.random() - 0.5;
      let vz = Math.random() - 0.5;
      const sp = ((16 + Math.random() * 34) * s) / (Math.hypot(vx, vy, vz) || 1);
      this.debris.spawn(
        pos.x, pos.y, pos.z,
        vx * sp, vy * sp, vz * sp,
        Math.random() * 6, Math.random() * 6, Math.random() * 6,
        (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14,
        (0.65 + Math.random() * 0.95) * Math.min(1.8, s),
        maxDuration
      );
    }

    this.explosions.push(ex);
    return ex;
  }

  /** One fireball burst (flash, fire, smoke, streaks, embers) at (x, y, z), optionally delayed. */
  _burst(x, y, z, s, blue, delay, fx, main) {
    const B = this.batches;
    const rand = (a, b) => a + Math.random() * (b - a);
    const dirScaled = (speed) => {
      let dx = Math.random() - 0.5;
      let dy = Math.random() - 0.5;
      let dz = Math.random() - 0.5;
      const k = speed / (Math.hypot(dx, dy, dz) || 1);
      return [dx * k, dy * k, dz * k];
    };

    // Flash: a white-hot bloom, then a softer tinted one
    if (blue) {
      B.flash.spawn(x, y, z, 0, 0, 0, 0.16, 13 * s, 0.85, 0.95, 1.0, 0.16, delay);
      B.flash.spawn(x, y, z, 0, 0, 0, 0.3, 19 * s, 0.18, 0.45, 0.8, 0.3, delay + 0.03);
    } else {
      B.flash.spawn(x, y, z, 0, 0, 0, 0.15, 12 * s, 1.0, 0.93, 0.8, 0.15, delay);
      B.flash.spawn(x, y, z, 0, 0, 0, 0.3, 18 * s, 0.7, 0.33, 0.1, 0.3, delay + 0.03);
    }

    // Fireball: overlapping turbulent puffs, slightly staggered so it swells instead of popping
    const fire = blue ? B.blueFireball : B.fireball;
    const puffs = Math.max(3, Math.round((main ? 11 : 5) * Math.max(1, s * 0.8) * fx));
    for (let i = 0; i < puffs; i++) {
      const [ox, oy, oz] = dirScaled(rand(0, 1.6) * s);
      const [vx, vy, vz] = dirScaled(rand(4, 15) * s);
      // per-puff brightness: dimmer for big blasts, where many overlapping puffs build up the core
      const k = rand(0.85, 1.05) / Math.sqrt(Math.max(1, s * 0.9));
      fire.spawn(x + ox, y + oy, z + oz, vx, vy, vz, rand(1.0, 1.7) * (0.8 + 0.2 * s), rand(5.5, 10) * s, k, k, k, 1, delay + rand(0, 0.07), rand(-1.6, 1.6));
    }

    // Smoke: appears as the fire cools and lingers, drifting outward
    const smokeN = Math.max(main ? 3 : 1, Math.round((main ? 7 : 3) * s * fx));
    const tr = blue ? 0.7 : 1;
    const tg = blue ? 0.9 : 1;
    const tb = blue ? 1.3 : 1;
    for (let i = 0; i < smokeN; i++) {
      const [ox, oy, oz] = dirScaled(rand(0.5, 2.5) * s);
      const [vx, vy, vz] = dirScaled(rand(2, 7) * s);
      B.smoke.spawn(x + ox, y + oy, z + oz, vx, vy, vz, rand(2.2, 3.4), rand(7, 12) * s, tr, tg, tb, 1, delay + rand(0.1, 0.28), rand(-0.45, 0.45));
    }

    // Sparks streaking outward, cooling from white-hot to red
    const streaks = blue ? B.blueStreaks : B.streaks;
    const sparkN = Math.round((main ? 42 : 14) * s * fx);
    for (let i = 0; i < sparkN; i++) {
      const [vx, vy, vz] = dirScaled(rand(30, 95) * s);
      streaks.spawn(x, y, z, vx, vy, vz, rand(0.35, 0.9), 0.55 * s * rand(0.6, 1.2), 1, 1, 1, 1, delay + rand(0, 0.05));
    }

    // A few slow glowing embers drifting away
    if (main) {
      const emberN = Math.round(10 * s * fx);
      const er = blue ? 0.45 : 1.0;
      const eg = blue ? 0.85 : 0.55;
      const eb = blue ? 1.0 : 0.16;
      for (let i = 0; i < emberN; i++) {
        const [vx, vy, vz] = dirScaled(rand(5, 18) * s);
        B.embers.spawn(x, y, z, vx, vy, vz, rand(1.4, 2.4), 0.7 * s, er, eg, eb, 1, delay + rand(0.05, 0.2));
      }
    }
  }

  spawnImpactSparks(pos, color, count, duration = 0.4, speed = 35, size = 0.45) {
    if (count > 1 && this.fxScale < 1) count = Math.max(1, Math.round(count * this.fxScale));
    _color.setHex(color);
    // Hot whitish core: blend the spark colour a quarter of the way to white
    const r = _color.r * 0.75 + 0.25;
    const g = _color.g * 0.75 + 0.25;
    const b = _color.b * 0.75 + 0.25;
    const quad = size * 2.4; // soft glow sprite: larger quad for the same visible core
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
        // Shockwave ring expansion
        ex.rig.ring.scale.setScalar(Math.max(0.001, Math.pow(t, 0.42) * 19 * ex.scale));
        const ringOpacity = Math.max(0, 0.6 * (1 - t * 1.8));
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

/**
 * Blaster bolt: a soft-edged capsule with a white-hot core inside a coloured glow, brightest at the
 * head and dimming toward the tail. Additive, so overlapping bolts glow. Works on a Mesh or an
 * InstancedMesh. The bolt points down -Z (head at -Z).
 */
export function createLaserBoltGeometry(length = 10.2, radius = 0.42) {
  const geo = new THREE.CapsuleGeometry(radius, length, 4, 10);
  geo.rotateX(Math.PI / 2);
  geo.userData.halfLength = length / 2 + radius;
  return geo;
}

export function createLaserBoltMaterial(colorHex, halfLength, intensity = 1) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uHalfLen: { value: halfLength },
      uIntensity: { value: intensity }
    },
    vertexShader: /* glsl */ `
      uniform float uHalfLen;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying float vAlong;
      void main() {
        mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
          m = modelMatrix * instanceMatrix;
        #endif
        vec4 mv = viewMatrix * (m * vec4(position, 1.0));
        vNormalV = normalize(mat3(viewMatrix) * mat3(m) * normal);
        vViewDir = normalize(-mv.xyz);
        vAlong = position.z / uHalfLen; // -1 at the head, +1 at the tail
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying float vAlong;
      void main() {
        float facing = abs(dot(normalize(vNormalV), normalize(vViewDir)));
        float core = smoothstep(0.7, 0.97, facing);
        float glow = facing * facing;
        float tail = 1.0 - smoothstep(-0.3, 1.0, vAlong) * 0.8;
        vec3 col = uColor * (0.55 + 1.25 * glow) + vec3(1.0, 1.0, 0.96) * core;
        gl_FragColor = vec4(col * uIntensity, clamp(glow * tail * 1.15, 0.0, 1.0));
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
}

/** Four- and eight-point flare for torpedo coronas (white; tinted by the sprite colour). */
export function createStarburstTexture(size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const c = size / 2;
  ctx.globalCompositeOperation = 'lighter';
  const spike = (angle, len, width, alpha) => {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(angle);
    const g = ctx.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, `rgba(255,255,255,${alpha})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -width);
    ctx.lineTo(len, 0);
    ctx.lineTo(0, width);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  for (let i = 0; i < 4; i++) spike((i * Math.PI) / 2, c, size * 0.035, 0.95);
  for (let i = 0; i < 4; i++) spike((i * Math.PI) / 2 + Math.PI / 4, c * 0.6, size * 0.022, 0.55);
  const core = ctx.createRadialGradient(c, c, 0, c, c, c * 0.45);
  core.addColorStop(0, 'rgba(255,255,255,0.9)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const _ribA = new THREE.Vector3();
const _ribB = new THREE.Vector3();
const _ribT = new THREE.Vector3();
const _ribS = new THREE.Vector3();

/**
 * Smooth camera-facing ribbon trail following a moving point (e.g. a torpedo): tapers and fades from a
 * hot head to the tail. One small dynamic strip per trail (2 x points vertices), additive.
 */
export class TrailRibbon {
  constructor(scene, { points = 26, width = 1.3, segment = 1.6, color = 0xff55ff } = {}) {
    this.n = points;
    this.width = width;
    this.segment = segment;
    this.pts = new Float32Array(points * 3);
    this.filled = 0;
    const pos = new Float32Array(points * 2 * 3);
    const t = new Float32Array(points * 2);
    const side = new Float32Array(points * 2);
    for (let i = 0; i < points; i++) {
      t[i * 2] = t[i * 2 + 1] = i / (points - 1);
      side[i * 2] = -1;
      side[i * 2 + 1] = 1;
    }
    const index = [];
    for (let i = 0; i < points - 1; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('aT', new THREE.BufferAttribute(t, 1));
    geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    geo.setIndex(index);
    this.material = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float aT;
        attribute float aSide;
        varying float vT;
        varying float vSide;
        void main() {
          vT = aT;
          vSide = aSide;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vT;
        varying float vSide;
        void main() {
          float edge = 1.0 - vSide * vSide;            // soft across the width
          float fade = pow(1.0 - vT, 1.7);             // fades toward the tail
          vec3 col = mix(vec3(1.0, 0.92, 1.0), uColor, smoothstep(0.0, 0.35, vT));
          gl_FragColor = vec4(col, edge * fade * uOpacity);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });
    this.material.forceSinglePass = true;
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  reset(p) {
    for (let i = 0; i < this.n; i++) {
      this.pts[i * 3] = p.x;
      this.pts[i * 3 + 1] = p.y;
      this.pts[i * 3 + 2] = p.z;
    }
    this.filled = 1;
    this.mesh.visible = true;
  }

  hide() {
    this.mesh.visible = false;
  }

  /** Move the head to p and rebuild the strip facing the camera position. */
  update(p, cameraPos) {
    const P = this.pts;
    _ribA.set(P[3], P[4], P[5]);
    if (_ribA.distanceTo(p) >= this.segment) {
      P.copyWithin(3, 0, (this.n - 1) * 3);
      this.filled = Math.min(this.n, this.filled + 1);
    }
    P[0] = p.x;
    P[1] = p.y;
    P[2] = p.z;
    const out = this.posAttr.array;
    for (let i = 0; i < this.n; i++) {
      const i3 = i * 3;
      const j = Math.min(i, this.filled - 1); // collapse the not-yet-filled tail onto the last real point
      const k3 = j * 3;
      const prev = Math.max(0, j - 1) * 3;
      const next = Math.min(this.filled - 1, j + 1) * 3;
      _ribT.set(P[prev] - P[next], P[prev + 1] - P[next + 1], P[prev + 2] - P[next + 2]);
      _ribA.set(P[k3], P[k3 + 1], P[k3 + 2]);
      _ribB.copy(cameraPos).sub(_ribA);
      _ribS.crossVectors(_ribT, _ribB);
      const len = _ribS.length();
      const w = this.width * Math.pow(1 - i / (this.n - 1), 0.6);
      if (len > 1e-6) _ribS.multiplyScalar(w / len);
      else _ribS.set(0, 0, 0);
      out[i3 * 2] = _ribA.x - _ribS.x;
      out[i3 * 2 + 1] = _ribA.y - _ribS.y;
      out[i3 * 2 + 2] = _ribA.z - _ribS.z;
      out[i3 * 2 + 3] = _ribA.x + _ribS.x;
      out[i3 * 2 + 4] = _ribA.y + _ribS.y;
      out[i3 * 2 + 5] = _ribA.z + _ribS.z;
    }
    this.posAttr.needsUpdate = true;
  }
}

/**
 * Proton torpedo look: white-hot core, pulsing magenta halo, a rotating starburst corona and a
 * ribbon trail. Returns { group, update(dt, cameraPos), start(pos), stop() }; the group is what moves.
 */
export function createTorpedoRig(scene, { glowTex, starTex, color = 0xff4dff } = {}) {
  const group = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.5, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xfff0ff, toneMapped: false })
  );
  const haloMat = new THREE.SpriteMaterial({ map: glowTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.setScalar(6.5);
  const coronaMat = new THREE.SpriteMaterial({ map: starTex, color: 0xff9cff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const corona = new THREE.Sprite(coronaMat);
  corona.scale.setScalar(9);
  group.add(core, halo, corona);
  group.visible = false;
  scene.add(group);
  const trail = new TrailRibbon(scene, { color, width: 1.25, points: 26, segment: 1.6 });
  let time = Math.random() * 10;
  return {
    group,
    start(pos) {
      group.position.copy(pos);
      group.visible = true;
      trail.reset(pos);
    },
    stop() {
      group.visible = false;
      trail.hide();
    },
    update(dt, cameraPos) {
      time += dt;
      const pulse = 1 + Math.sin(time * 38) * 0.08 + Math.sin(time * 23.7) * 0.05;
      halo.scale.setScalar(6.5 * pulse);
      haloMat.opacity = 0.85 + Math.sin(time * 51) * 0.15;
      coronaMat.rotation += dt * 4.2;
      corona.scale.setScalar(9 * (0.92 + Math.sin(time * 17) * 0.08));
      trail.update(group.position, cameraPos);
    }
  };
}
