import * as THREE from 'three';
import { CombatVfx, LightPool } from './fx.js';
import { resolveQuality } from './quality.js';

// One pooled CombatVfx system per scene (shared implementation with the game, see fx.js)
const _vfxSystems = new WeakMap();
let _lastRes = null;

/**
 * Creates the pooled VFX system (and its fixed point-light pool) for a scene. Call once at startup,
 * before the first render, so the scene's light count never changes afterwards.
 */
export function initCombatVfx(scene, res, quality = resolveQuality()) {
  let sys = _vfxSystems.get(scene);
  if (!sys) {
    sys = new CombatVfx(scene, res, quality, new LightPool(scene, quality.explosionLights));
    _vfxSystems.set(scene, sys);
  }
  return sys;
}

function getVfx(scene, res = _lastRes) {
  return _vfxSystems.get(scene) || initCombatVfx(scene, res);
}

/**
 * Creates a soft radial CanvasTexture for fire, glow, and spark sprites.
 */
export function createRadialTexture(stops) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  for (const [offset, color] of stops) {
    grad.addColorStop(offset, color);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Builds the pre-allocated textures and geometries shared by simulator explosions and sparks.
 */
export function createVfxResources() {
  const res = {
    fireTex: createRadialTexture([
      [0, 'rgba(255,255,240,1)'],
      [0.28, 'rgba(255,190,65,0.92)'],
      [0.62, 'rgba(255,75,15,0.52)'],
      [1, 'rgba(40,12,6,0)']
    ]),
    sparkTex: createRadialTexture([
      [0, 'rgba(255,255,255,1)'],
      [0.45, 'rgba(255,190,70,0.85)'],
      [1, 'rgba(255,90,0,0)']
    ]),
    blueFireTex: createRadialTexture([
      [0, 'rgba(255,255,255,1)'],
      [0.3, 'rgba(170,238,255,0.95)'],
      [0.65, 'rgba(56,178,255,0.58)'],
      [1, 'rgba(12,40,95,0)']
    ]),
    blueSparkTex: createRadialTexture([
      [0, 'rgba(255,255,255,1)'],
      [0.45, 'rgba(130,228,255,0.9)'],
      [1, 'rgba(30,130,255,0)']
    ]),
    empSparkTex: createRadialTexture([
      [0, 'rgba(255,255,255,1)'],
      [0.36, 'rgba(215,252,255,0.98)'],
      [0.68, 'rgba(70,210,255,0.72)'],
      [1, 'rgba(0,140,255,0)']
    ]),
    torpedoHaloTex: createRadialTexture([
      [0, 'rgba(255,255,255,1)'],
      [0.28, 'rgba(255,130,255,0.92)'],
      [0.65, 'rgba(220,40,255,0.42)'],
      [1, 'rgba(120,0,180,0)']
    ]),
    expFlashGeo: new THREE.SphereGeometry(2.8, 16, 12),
    expRingGeo: new THREE.RingGeometry(0.65, 1.35, 36),
    expDebrisGeo: new THREE.BoxGeometry(1.15, 0.09, 0.85),
    expDebrisMat: new THREE.MeshStandardMaterial({
      color: 0x2f3644,
      roughness: 0.45,
      metalness: 0.72
    }),
    torpedoGeo: new THREE.SphereGeometry(0.65, 12, 12),
    torpedoMat: new THREE.MeshBasicMaterial({ color: 0xffbbff }),
    jediSphereGeo: new THREE.SphereGeometry(1, 64, 40)
  };
  _lastRes = res;
  return res;
}

/**
 * Creates a luminous proton torpedo mesh group (white-hot core + magenta corona sprite).
 */
export function createTorpedoMesh(res) {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(res.torpedoGeo, res.torpedoMat));
  const haloMat = new THREE.SpriteMaterial({
    map: res.torpedoHaloTex,
    color: 0xff66ff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.set(6.2, 6.2, 1);
  group.add(halo);
  return { group, haloMat };
}

/**
 * Patronus sky-blue front-hemisphere shader material for the Jedi Blast Wave dome.
 */
export function createJediWaveMaterial(colorOuterHex, colorCoreHex, baseOpacity) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: baseOpacity },
      uColorOuter: { value: new THREE.Color(colorOuterHex) },
      uColorCore: { value: new THREE.Color(colorCoreHex) }
    },
    vertexShader: `
      varying vec3 vLocalPos;
      varying vec3 vViewNormal;
      varying vec3 vViewPos;
      void main() {
        vLocalPos = position;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewPos = mvPosition.xyz;
        vViewNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uColorOuter;
      uniform vec3 uColorCore;
      varying vec3 vLocalPos;
      varying vec3 vViewNormal;
      varying vec3 vViewPos;

      float patronusMist(vec3 p, float t) {
        float n1 = sin(p.x * 7.0 + t * 5.0) * cos(p.y * 7.0 - t * 4.2) * sin(p.z * 7.0 + t * 4.6);
        float n2 = sin(p.y * 13.0 - t * 6.8 + p.x * 5.0) * cos(p.z * 12.0 + t * 5.4);
        return 0.5 + 0.3 * n1 + 0.2 * n2;
      }

      void main() {
        float frontMask = smoothstep(0.04, -0.14, vLocalPos.z);
        if (frontMask < 0.01) discard;

        vec3 N = normalize(vViewNormal);
        vec3 V = normalize(-vViewPos);
        float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 1.9);
        float mist = patronusMist(vLocalPos, uTime);
        float mistRibbons = smoothstep(0.28, 0.85, mist);
        float waveBands = pow(0.5 + 0.5 * sin(vLocalPos.z * 16.0 - uTime * 9.0 + mist * 2.5), 4.0);
        float intensity = (fresnel * (1.55 + 0.9 * mistRibbons) +
          (0.14 + 0.34 * mistRibbons + 0.38 * waveBands) * (0.45 + 0.55 * (1.0 - ndotv))) * uOpacity;

        vec3 color = mix(uColorOuter, uColorCore, clamp(fresnel * 0.78 + mistRibbons * 0.4, 0.0, 1.0));
        float alpha = clamp(intensity * 0.88 * frontMask, 0.0, 0.92);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(color, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    forceSinglePass: true
  });
}

/**
 * Leading equatorial shockwave halo shader for the Jedi Blast Wave.
 */
export function createJediRingMaterial(colorOuterHex, colorCoreHex, clipFrontHalf = false) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
      uClipFront: { value: clipFrontHalf ? 1.0 : 0.0 },
      uColorOuter: { value: new THREE.Color(colorOuterHex) },
      uColorCore: { value: new THREE.Color(colorCoreHex) }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uClipFront;
      uniform vec3 uColorOuter;
      uniform vec3 uColorCore;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float frontMask = uClipFront > 0.5 ? smoothstep(-0.04, 0.14, p.y) : 1.0;
        if (frontMask < 0.01) discard;
        float d = length(p);
        float outerCut = smoothstep(1.08, 0.96, d);
        float leadingEdge = exp(-pow((d - 0.94) / 0.05, 2.0));
        float innerEcho = exp(-pow((d - 0.78) / 0.04, 2.0)) * 0.55;
        float wake = smoothstep(0.55, 0.94, d) * outerCut * 0.42;
        float ang = atan(p.y, p.x);
        float shimmer = 0.82 + 0.18 * sin(ang * 12.0 + uTime * 8.0) * cos(ang * 7.0 - uTime * 5.0);
        float intensity = (leadingEdge * 1.35 + innerEcho + wake) * outerCut * shimmer * uOpacity * frontMask;
        vec3 color = mix(uColorOuter, uColorCore, clamp(leadingEdge * 0.85, 0.0, 1.0));
        float alpha = clamp(intensity, 0.0, 0.95);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(color, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    forceSinglePass: true
  });
}

/**
 * Generates jagged local-space electrical arc vertices bounded to a TIE wing, hull, or surface.
 */
export function buildEnemyArcPoints(variant, zone) {
  const pts = [];
  const segs = 6;
  const isBomber = variant === 'bomber';
  const wingX = (Math.random() < 0.5 ? -1 : 1) * (isBomber ? 2.52 : 2.35);
  let p0;
  let p1;

  if (zone === 'wing') {
    const y0 = (Math.random() - 0.5) * 2.2;
    const z0 = (Math.random() - 0.5) * 1.8;
    p0 = new THREE.Vector3(wingX + (Math.random() - 0.5) * 0.14, y0, z0);
    p1 = new THREE.Vector3(
      wingX + (Math.random() - 0.5) * 0.14,
      THREE.MathUtils.clamp(y0 + (Math.random() - 0.5) * 1.5, -1.75, 1.75),
      THREE.MathUtils.clamp(z0 + (Math.random() - 0.5) * 1.3, -1.35, 1.35)
    );
  } else if (zone === 'hull') {
    const centerX = isBomber ? (Math.random() < 0.5 ? -0.95 : 0.95) : 0;
    const a0 = Math.random() * Math.PI * 2;
    const b0 = (Math.random() - 0.5) * 1.5;
    const a1 = a0 + (Math.random() - 0.5) * 1.3;
    const b1 = THREE.MathUtils.clamp(b0 + (Math.random() - 0.5) * 1.0, -1.05, 1.05);
    const r = 1.08;
    p0 = new THREE.Vector3(centerX + Math.cos(a0) * Math.cos(b0) * r, Math.sin(b0) * r, Math.sin(a0) * Math.cos(b0) * r);
    p1 = new THREE.Vector3(centerX + Math.cos(a1) * Math.cos(b1) * r, Math.sin(b1) * r, Math.sin(a1) * Math.cos(b1) * r);
  } else {
    const side = Math.random() < 0.5 ? -1 : 1;
    p0 = new THREE.Vector3(side * (0.7 + Math.random() * 0.6), (Math.random() - 0.5) * 0.55, (Math.random() - 0.5) * 0.65);
    p1 = new THREE.Vector3(side * (1.65 + Math.random() * 0.55), (Math.random() - 0.5) * 0.85, (Math.random() - 0.5) * 0.85);
  }

  for (let i = 0; i <= segs; i++) {
    const pt = new THREE.Vector3().lerpVectors(p0, p1, i / segs);
    if (i > 0 && i < segs) {
      pt.x += (Math.random() - 0.5) * 0.22;
      pt.y += (Math.random() - 0.5) * 0.22;
      pt.z += (Math.random() - 0.5) * 0.22;
    }
    pts.push(pt);
  }
  return pts;
}

/**
 * Spawns small impact/exhaust sparks (pooled; the `particles` array argument is kept for API compatibility).
 */
export function spawnImpactSparks(scene, particles, pos, color, count, duration = 0.4, speed = 35, size = 0.45) {
  getVfx(scene).spawnImpactSparks(pos, color, count, duration, speed, size);
}

/**
 * Spawns a multi-layer explosion (pooled; `res` / `explosions` arguments kept for API compatibility).
 */
export function spawnExplosionVfx(scene, res, explosions, pos, scale = 1, blueWhite = false) {
  getVfx(scene, res).spawnExplosion(pos, scale, blueWhite);
}

/**
 * Updates pooled particles and explosions once per frame.
 */
export function updateParticlesAndExplosions(scene, particles, explosions, dt) {
  const sys = _vfxSystems.get(scene);
  if (sys) sys.update(dt);
}
