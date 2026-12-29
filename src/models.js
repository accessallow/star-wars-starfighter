import * as THREE from 'three';
import { gozanti, gr75, gunTurret, moncal, nebulon, raider, xwing } from './ship-designs.js';
import { shipDetail } from './ship-kit.js';
import { buildFarTie, buildTie, eliteMaterial } from './tie-designs.js';

/**
 * The player's T-70 X-Wing (hull in ship-designs.js, exhaust in exhaust.js) with what the game drives on it: S-foils,
 * exhaust, muzzle flashes and markers, and the blue laser-boost glow. Forward direction is -Z.
 */
export function createXWing({ boostLight: withBoostLight = true } = {}) {
  const root = xwing('t70');
  const { wings, engineFlames, muzzleOffsets, exhaust, tips: muzzleTips, lit } = root.userData;

  // Laser-boost glow: bright edges plus a shell pushed out along the surface normals
  const outlineLineMat = new THREE.LineBasicMaterial({
    color: 0x70efff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending
  });
  const auraShellMat = new THREE.MeshBasicMaterial({
    color: 0x38c8ff,
    transparent: true,
    opacity: 0.25,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    depthWrite: false
  });
  auraShellMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normal * 0.06;');
  };
  const boostGlowItems = [];
  for (const [parent, geo] of lit) {
    for (const item of [new THREE.LineSegments(new THREE.EdgesGeometry(geo, 22), outlineLineMat), new THREE.Mesh(geo, auraShellMat)]) {
      item.visible = false;
      parent.add(item);
      boostGlowItems.push(item);
    }
  }

  // Boost light stays in the scene permanently (intensity 0 when idle) so toggling
  // laser boost never changes the scene's light count (which would rebuild every lit shader).
  let boostLight = null;
  if (withBoostLight) {
    boostLight = new THREE.PointLight(0x44d8ff, 0, 22);
    boostLight.position.set(0, 0.5, 0);
    root.add(boostLight);
  }

  let glowActive = null;
  let lastMuzzleHex = -1;
  let lastMuzzleOpacity = -1;
  root.userData = {
    wings,
    engineFlames,
    muzzleOffsets,
    exhaust,
    boostLight,
    setMuzzleGlow(intensity, boosted = false) {
      const hex = boosted ? 0x55e2ff : 0xff4422;
      const opacity = intensity * 0.85;
      if (hex === lastMuzzleHex && opacity === lastMuzzleOpacity) return;
      lastMuzzleHex = hex;
      lastMuzzleOpacity = opacity;
      for (const tip of muzzleTips) {
        tip.material.color.setHex(hex);
        tip.material.opacity = opacity;
      }
    },
    setLaserBoostGlow(active, pulse = 1) {
      if (glowActive !== active) {
        glowActive = active;
        for (const item of boostGlowItems) {
          item.visible = active;
        }
        if (boostLight) boostLight.intensity = active ? 8 : 0;
      }
      if (active) {
        outlineLineMat.opacity = 0.78 + Math.sin(pulse * 12) * 0.2;
        auraShellMat.opacity = 0.2 + Math.sin(pulse * 12) * 0.08;
      }
    }
  };

  return root;
}

/** Clones a merged template (shared geometry/materials) and re-creates its muzzle markers. */
function instantiateTemplate(tpl, extraUserData = {}) {
  const root = new THREE.Group();
  const still = (o) => { o.updateMatrix(); o.matrixAutoUpdate = false; return o; }; // parts never move within the ship
  for (const part of tpl.parts) root.add(still(new THREE.Mesh(part.geometry, part.material)));
  const muzzleOffsets = tpl.muzzles.map((p) => {
    const m = new THREE.Object3D();
    m.position.copy(p);
    root.add(still(m));
    return m;
  });
  root.userData = { muzzleOffsets, sharedGeometry: true, ...extraUserData };
  return root;
}

/**
 * Scale from the gunboat's layout units (the turret mounts below, and the hangar bays, hit radius and contact capsule
 * in game.js) to metres. The hulls in ship-designs.js are drawn at their final size, about 24 m long.
 */
export const GUNBOAT_SCALE = 0.72;

/** Ships that come in two designs: each new one is picked at random. */
export const GUNBOAT_DESIGNS = { raider, gozanti };
export const CRUISER_DESIGNS = { nebulon, moncal };
const pickDesign = (designs) => {
  const ids = Object.keys(designs);
  return ids[Math.floor(Math.random() * ids.length)];
};

const _shipTemplates = new Map();
/** One copy of a detailed ship. Its geometry is built once and shared by every later copy. */
function instantiateShip(design, build, variant) {
  if (!_shipTemplates.has(design)) {
    const src = build();
    _shipTemplates.set(design, { parts: src.children.map((m) => ({ geometry: m.geometry, material: m.material })), muzzles: src.userData.muzzles || [] });
  }
  return instantiateTemplate(_shipTemplates.get(design), { variant, design });
}

/**
 * Imperial gunboat, the boss of every 5th wave: a Raider-style corvette or a Gozanti-style armoured cruiser.
 * Its turrets are separate ships (createGunboatTurret) that the game keeps on GUNBOAT_TURRET_MOUNTS.
 */
export function createGunboat(design = pickDesign(GUNBOAT_DESIGNS)) {
  return instantiateShip(design, GUNBOAT_DESIGNS[design], 'gunboat');
}

/** Rebel transport for escort missions: a GR-75, about 28 m long. */
export function createRebelTransport() {
  return instantiateShip('gr75', gr75, 'transport');
}

/** Rebel cruiser for defence missions, about 100 m long: a Nebulon-B-style frigate or a Mon Calamari-style cruiser. */
export function createRebelCruiser(design = pickDesign(CRUISER_DESIGNS)) {
  return instantiateShip(design, CRUISER_DESIGNS[design], 'cruiser');
}

/** Turret mount points on the gunboat, in its local frame (dorsal fore, tower, port and starboard sponsons). */
export const GUNBOAT_TURRET_MOUNTS = [
  [0, 2.9, -6.5],
  [0, 5.4, 9.2],
  [-5.6, 1.1, 1.2],
  [5.6, 1.1, 1.2]
].map((p) => p.map((v) => +(v * GUNBOAT_SCALE).toFixed(3)));

const _farTies = new Map();
/** An Imperial TIE: 'fighter', 'interceptor', 'bomber' or 'vader'. Elite pilots' ships have red wing frames. */
export function createTieShip(variant = 'fighter', { elite = false } = {}) {
  const ship = instantiateShip(variant, () => buildTie(variant), variant);
  const key = `${variant}|${elite}`;
  if (!_farTies.has(key)) _farTies.set(key, buildFarTie(variant, elite));
  const far = _farTies.get(key), near = new THREE.Group(), lod = new THREE.LOD();
  for (const o of ship.children.filter((c) => c.isMesh)) {
    if (elite) o.material = eliteMaterial(o.material);
    near.add(o);
  }
  lod.addLevel(near, 0).addLevel(new THREE.Mesh(far.geometry, far.material), shipDetail.farTies, 0.06);
  for (const o of [lod, ...lod.children]) o.matrixAutoUpdate = false;
  ship.add(lod);
  return ship;
}

/** Twin-barrelled point-defence turret with its cannons along -Z (it is aimed as a whole). */
export function createGunboatTurret() {
  return instantiateShip('turret', gunTurret, 'turret');
}

let _powerupAssets = null;
function getPowerupAssets() {
  if (_powerupAssets) return _powerupAssets;
  _powerupAssets = {
    spireGeo: new THREE.ConeGeometry(1.15, 3.4, 6),
    auraGeo: new THREE.OctahedronGeometry(2.0, 0),
    gyro1Geo: new THREE.TorusGeometry(3.8, 0.24, 8, 28),
    gyro2Geo: new THREE.TorusGeometry(4.5, 0.16, 8, 28),
    shieldCoreGeo: new THREE.SphereGeometry(1.85, 14, 12),
    torpCoreGeo: new THREE.OctahedronGeometry(2.1, 0),
    ringGeo: new THREE.TorusGeometry(3.2, 0.22, 8, 24),
    white: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    aura: new THREE.MeshBasicMaterial({
      color: 0x44d8ff,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }),
    gyro1: new THREE.MeshBasicMaterial({ color: 0x38c8ff }),
    gyro2: new THREE.MeshBasicMaterial({ color: 0xe6fbff }),
    shieldCore: new THREE.MeshBasicMaterial({ color: 0x3ee6ff }),
    torpCore: new THREE.MeshBasicMaterial({ color: 0xff4dff })
  };
  return _powerupAssets;
}

/**
 * Creates a collectible glowing power-up orb ('shield', 'torpedo', or 'laser').
 * Each type has a distinct 3D silhouette. Geometry & materials are shared across pickups
 * (never dispose them). No PointLight: runtime lights would force shader recompiles.
 */
export function createPowerupMesh(type) {
  const A = getPowerupAssets();
  const group = new THREE.Group();

  if (type === 'laser') {
    // Distinct Twin-Gyro Kyber Crystal Spire in electric blue-white
    const topCone = new THREE.Mesh(A.spireGeo, A.white);
    topCone.position.y = 1.7;
    group.add(topCone);

    const botCone = new THREE.Mesh(A.spireGeo, A.white);
    botCone.rotation.x = Math.PI;
    botCone.position.y = -1.7;
    group.add(botCone);

    group.add(new THREE.Mesh(A.auraGeo, A.aura));

    const gyro1 = new THREE.Mesh(A.gyro1Geo, A.gyro1);
    gyro1.rotation.x = Math.PI * 0.35;
    group.add(gyro1);

    const gyro2 = new THREE.Mesh(A.gyro2Geo, A.gyro2);
    gyro2.rotation.y = Math.PI * 0.45;
    group.add(gyro2);

    group.userData = { isLaserBoost: true, gyro1, gyro2 };
    return group;
  }

  const isShield = type === 'shield';
  group.add(new THREE.Mesh(isShield ? A.shieldCoreGeo : A.torpCoreGeo, isShield ? A.shieldCore : A.torpCore));
  group.add(new THREE.Mesh(A.ringGeo, A.white));
  return group;
}

/**
 * Creates a distant glowing spiral galaxy plane for deep-space backgrounds.
 */
export function createSpiralGalaxy(coreHex = '#ffe8b8', armHex = '#66b8ff', size = 1200) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const cx = 256;
  const cy = 256;

  // Bright galactic core glow
  const coreGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 175);
  coreGrad.addColorStop(0, '#ffffff');
  coreGrad.addColorStop(0.18, coreHex);
  coreGrad.addColorStop(0.55, armHex + '55');
  coreGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = coreGrad;
  ctx.fillRect(0, 0, 512, 512);

  // Swirling spiral star arms
  for (let arm = 0; arm < 2; arm++) {
    const baseAngle = arm * Math.PI;
    for (let i = 0; i < 420; i++) {
      const t = i / 420;
      const angle = baseAngle + t * Math.PI * 2.6 + (Math.random() - 0.5) * 0.42;
      const r = 12 + t * 215 + (Math.random() - 0.5) * 26;
      const x = cx + Math.cos(angle) * r;
      const y = cy + Math.sin(angle) * r;
      const alpha = (1 - t) * (0.25 + Math.random() * 0.45);
      ctx.fillStyle = i % 4 === 0 ? `rgba(255,255,255,${alpha})` : armHex;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(x, y, 1 + Math.random() * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // Radial mask so galaxy fades smoothly to 0 before hitting canvas edges
  ctx.globalCompositeOperation = 'destination-in';
  const mask = ctx.createRadialGradient(cx, cy, 40, cx, cy, 245);
  mask.addColorStop(0, 'rgba(255,255,255,1)');
  mask.addColorStop(0.65, 'rgba(255,255,255,0.65)');
  mask.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, 512, 512);
  ctx.globalCompositeOperation = 'source-over';

  const mat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(canvas),
    transparent: true,
    opacity: 0.32,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
    fog: false
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
}

// Equirectangular lookup shared by the sky domes: direction -> (azimuth, elevation) texture coordinates.
const EQUIRECT_UV_GLSL = `
  vec2 equirectUv(float az, float el) {
    return vec2(fract(0.5 + az / 6.28318530718), clamp(0.5 + el / 3.14159265359, 0.002, 0.998));
  }
`;

/**
 * 360-degree nebula sky dome. The domain-warped FBM noise only depends on direction, so it is
 * pre-baked into assets/sky/nebula-noise.png (see tools/bake-sky-noise.html) and the sector colours
 * are blended per pixel: no noise shader to compile or run on the player's GPU, and colour changes
 * apply instantly. Invisible until that texture is loaded (uHasNoise).
 *
 * In the game this mesh is not added to the scene: createBackdropDome() draws the nebula in the same
 * full-screen pass, reading these uniforms. It stays usable on its own (e.g. for tools).
 */
export function createNebulaDome(radius = 8200) {
  const geo = new THREE.SphereGeometry(radius, 48, 32);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColorA: { value: new THREE.Color(0x124488) },
      uColorB: { value: new THREE.Color(0x7c2266) },
      uColorC: { value: new THREE.Color(0x18888a) },
      uIntensity: { value: 0.28 },
      uNoise: { value: null },
      uHasNoise: { value: 0.0 }
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform vec3 uColorC;
      uniform float uIntensity;
      uniform sampler2D uNoise;
      uniform float uHasNoise;
      varying vec3 vDir;
      ${EQUIRECT_UV_GLSL}
      void main() {
        vec3 p = normalize(vDir);
        // R: colour A->B blend, G: colour C weight, B: cloud opacity
        vec3 w = texture2D(uNoise, equirectUv(atan(p.x, -p.z), asin(clamp(p.y, -1.0, 1.0)))).rgb;
        vec3 col = mix(mix(uColorA, uColorB, w.r), uColorC, w.g * 0.65);
        float alpha = w.b * uIntensity * uHasNoise;
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
    side: THREE.BackSide,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false
  });
  return new THREE.Mesh(geo, mat);
}

/**
 * Creates a seamless 360-degree sky-dome projecting a 16:9 painted vista across
 * the forward viewport while blending into either deep space or matching 360° FBM clouds.
 */
/**
 * Painted backdrop / atmospheric sky dome. Pass a nebula dome to draw its nebula in this same pass
 * (one full-screen pass instead of two); its uniforms and rotation keep controlling it.
 */
export function createBackdropDome(radius = 9000, nebulaDome = null) {
  const geo = new THREE.SphereGeometry(radius, 64, 48);
  const neb = nebulaDome
    ? nebulaDome.material.uniforms
    : { uColorA: { value: new THREE.Color() }, uColorB: { value: new THREE.Color() }, uColorC: { value: new THREE.Color() }, uIntensity: { value: 0 }, uNoise: { value: null }, uHasNoise: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      // Nebula, shared with nebulaDome's material
      uNebColorA: neb.uColorA,
      uNebColorB: neb.uColorB,
      uNebColorC: neb.uColorC,
      uNebIntensity: neb.uIntensity,
      uNebNoise: neb.uNoise,
      uHasNebNoise: neb.uHasNoise,
      uNebUOffset: { value: 0.5 },
      uMap: { value: null },
      uHasMap: { value: 0.0 },
      uBgColor: { value: new THREE.Color(0x02040a) },
      uBrightness: { value: 0.84 },
      uFade: { value: 1.0 },
      uAtmosphere: { value: 0.0 },
      uAtmoTop: { value: new THREE.Color(0x121d46) },
      uAtmoMid: { value: new THREE.Color(0x4d3458) },
      uLeftHoriz: { value: new THREE.Color(0xa66448) },
      uRightHoriz: { value: new THREE.Color(0x664564) },
      uAtmoGround: { value: new THREE.Color(0x3e2444) },
      uCloudLight: { value: new THREE.Color(0xdba07a) },
      uCloudDark: { value: new THREE.Color(0x3c2544) },
      uCloudDensity: { value: 0.55 },
      uAuroraTint: { value: new THREE.Color(0x38cfa0) },
      uAuroraStrength: { value: 0.0 },
      uRenderMode: { value: 0.0 },
      // 360° panorama: the colours its top and bottom edges ease into toward the zenith and nadir
      uPanoTop: { value: new THREE.Color(0x101820) },
      uPanoBottom: { value: new THREE.Color(0x101010) },
      // procedural stars above the painting's top edge (strength; gated by how dark the sky is there)
      uPanoStars: { value: 1.0 },
      uSpanAz: { value: 1.84 },
      uEdgeW: { value: -1.0 },
      uAtmoNoise: { value: null },
      uHasAtmoNoise: { value: 0.0 }
    },
    vertexShader: `
      varying vec3 vLocalDir;
      void main() {
        vLocalDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uNebColorA;
      uniform vec3 uNebColorB;
      uniform vec3 uNebColorC;
      uniform float uNebIntensity;
      uniform sampler2D uNebNoise;
      uniform float uHasNebNoise;
      uniform float uNebUOffset;
      uniform sampler2D uMap;
      uniform float uHasMap;
      uniform vec3 uBgColor;
      uniform float uBrightness;
      uniform float uFade;
      uniform float uAtmosphere;
      uniform vec3 uAtmoTop;
      uniform vec3 uAtmoMid;
      uniform vec3 uLeftHoriz;
      uniform vec3 uRightHoriz;
      uniform vec3 uAtmoGround;
      uniform vec3 uCloudLight;
      uniform vec3 uCloudDark;
      uniform float uCloudDensity;
      uniform vec3 uAuroraTint;
      uniform float uAuroraStrength;
      uniform float uRenderMode;
      uniform vec3 uPanoTop;
      uniform vec3 uPanoBottom;
      uniform float uPanoStars;
      uniform float uSpanAz;
      uniform float uEdgeW;
      uniform sampler2D uAtmoNoise;
      uniform float uHasAtmoNoise;
      varying vec3 vLocalDir;
      ${EQUIRECT_UV_GLSL}

      // Atmospheric sky: colour gradient computed here; the horizon cloud wisps (R) and aurora
      // rays (G) come from assets/sky/atmo-noise.png (pre-baked FBM, see tools/bake-sky-noise.html).
      vec3 atmoSky(vec3 dir, float az, float el) {
        float sideT = 0.5 + 0.5 * sin(az);
        vec3 skyCol = mix(uLeftHoriz, uRightHoriz, sideT);
        skyCol = mix(skyCol, uAtmoGround, smoothstep(0.02, -0.58, dir.y));
        skyCol = mix(skyCol, uAtmoMid, smoothstep(-0.02, 0.34, dir.y));
        skyCol = mix(skyCol, uAtmoTop, smoothstep(0.28, 0.78, dir.y));

        vec2 noise = texture2D(uAtmoNoise, equirectUv(az, el)).rg * uHasAtmoNoise;
        float outZone = max(smoothstep(0.62, 1.55, abs(az)), smoothstep(0.35, 0.92, abs(el)));
        float horizBand = smoothstep(0.50, 0.0, abs(dir.y + 0.05));
        vec3 subtleCloud = mix(uCloudDark, uCloudLight, 0.52);
        skyCol = mix(skyCol, subtleCloud, noise.r * horizBand * outZone * uCloudDensity * 0.14);
        if (uAuroraStrength > 0.01) {
          float band = smoothstep(0.04, 0.22, dir.y) * (1.0 - smoothstep(0.30, 0.56, dir.y));
          skyCol += uAuroraTint * (band * noise.g * uAuroraStrength * outZone * 0.75);
        }
        return skyCol;
      }

      // 360° cylindrical panorama: the image's width is the whole horizon and its height is 45° above to
      // 45° below eye level (a 4:1 image keeps square pixels).
      // Star field for the sky above a 360° painting. Space is cut into 3D cells; a cell holds at most one
      // star, placed at a random point and pushed onto the unit sphere, and drawn only if it still lies in that
      // cell, so no star is ever clipped by a neighbouring cell or drawn twice. px is the angular size of one
      // pixel, which keeps every star 1-2 pixels across at any resolution or field of view.
      vec3 starHash(vec3 p) {
        p = fract(p * vec3(0.1031, 0.1030, 0.0973));
        p += dot(p, p.yxz + 33.33);
        return fract((p.xxy + p.yxx) * p.zyx);
      }
      vec3 starLayer(vec3 dir, float scale, float fill, float px) {
        vec3 p = dir * scale;
        vec3 c = floor(p);
        vec3 h = starHash(c);
        if (h.x > fill) return vec3(0.0);
        vec3 sp = normalize(c + 0.1 + 0.8 * starHash(c + 19.19)) * scale;
        if (any(notEqual(floor(sp), c))) return vec3(0.0);
        float d = length(p - sp) / scale;
        float mag = pow(h.y, 8.0);
        float r = px * mix(0.38, 0.85, mag);
        float b = exp(-d * d / (r * r)) * mix(0.16, 1.5, mag);
        vec3 tint = h.z < 0.25 ? vec3(0.75, 0.85, 1.0) : (h.z > 0.85 ? vec3(1.0, 0.86, 0.7) : vec3(1.0));
        return tint * b;
      }
      vec3 zenithStars(vec3 dir, float px) {
        return starLayer(dir, 80.0, 0.07, px) + starLayer(dir.zxy, 34.0, 0.16, px);
      }

      vec3 panoSample(vec3 dir, float az, float el) {
        float px = max(length(fwidth(dir)), 1e-5);
        float u = 0.5 + az * 0.15915494309;
        float v = 0.5 + el * 0.63661977237;
        // u jumps from 1 to 0 directly behind the viewer (az = ±pi). Mipmap selection would see that jump
        // as a huge gradient and draw a one-pixel seam line of the smallest mip there, so each derivative
        // is taken from whichever of u and fract(u + 0.5) is continuous at this pixel.
        float u2 = fract(u + 0.5);
        vec2 gx = vec2(dFdx(u), dFdx(v));
        vec2 gy = vec2(dFdy(u), dFdy(v));
        float gx2 = dFdx(u2), gy2 = dFdy(u2);
        if (abs(gx2) < abs(gx.x)) gx.x = gx2;
        if (abs(gy2) < abs(gy.x)) gy.x = gy2;
        vec3 col = textureGrad(uMap, vec2(u, clamp(v, 0.002, 0.998)), gx, gy).rgb;
        // The painting covers 45° above and below eye level. Its last ~14° fade into haze: first a very blurred
        // copy of its own edge (only the broad colour of each direction, from a 16x4 mip), which then eases
        // into one average colour toward straight up / down. A sharper continuation of the edge rows smeared
        // into rays converging on the pole.
        if (el > 0.55) {
          vec3 haze = mix(textureLod(uMap, vec2(u, 0.96), 7.0).rgb, uPanoTop, smoothstep(0.80, 1.15, el));
          float cover = smoothstep(0.55, 0.80, el);
          col = mix(col, haze, cover);
          // Above the painting there is no detail, so the sky gets procedural stars, but only as far as it is
          // dark: none on a daylight sky, faint ones at dusk, a full field over space.
          if (uPanoStars > 0.001) {
            float dark = 1.0 - smoothstep(0.006, 0.07, dot(haze, vec3(0.2126, 0.7152, 0.0722)));
            float vis = cover * dark * uPanoStars;
            if (vis > 0.001) col += zenithStars(dir, px) * vis;
          }
        } else if (el < -0.55) {
          vec3 haze = mix(textureLod(uMap, vec2(u, 0.04), 7.0).rgb, uPanoBottom, smoothstep(-0.80, -1.15, el));
          col = mix(col, haze, smoothstep(-0.55, -0.80, el));
        }
        return col;
      }

      void main() {
        vec3 dir = normalize(vLocalDir);
        float az = atan(dir.x, -dir.z);
        float el = asin(clamp(dir.y, -1.0, 1.0));

        // Mode 0: 16:9 Feathered backdrop | Mode 1: 360 Cylindrical Panorama Wrap | Mode 2: Pure Procedural Sky
        float spanAz = max(0.5, uSpanAz);
        float spanEl = spanAz * (9.0 / 16.0);
        vec2 uv = vec2(0.5 + az / spanAz, 0.5 + el / spanEl);

        float edgeW = uEdgeW >= 0.0 ? uEdgeW : mix(0.06, 0.17, uAtmosphere);
        float mask = 0.0;
        vec3 texCol = vec3(0.0);

        // uFade is 0 in the hyperspace tunnel: the painting isn't shown, so it isn't sampled either (every output below
        // reduces to the void / background colour then; uFade is a uniform, so derivatives stay well defined).
        if (uRenderMode > 1.5 || uFade <= 0.001) {
          mask = 0.0;
        } else if (uRenderMode > 0.5) {
          // 360-degree cylindrical wrap: covers the whole sphere (see panoSample)
          if (uHasMap > 0.5) {
            mask = 1.0;
            texCol = panoSample(dir, az, el) * uBrightness;
          }
        } else {
          float maskU = smoothstep(0.0, edgeW, uv.x) * (1.0 - smoothstep(1.0 - edgeW, 1.0, uv.x));
          float maskV = smoothstep(0.0, edgeW, uv.y) * (1.0 - smoothstep(1.0 - edgeW, 1.0, uv.y));
          mask = maskU * maskV;
          if (uHasMap > 0.5 && mask > 0.001) {
            vec2 safeUv = clamp(uv, 0.002, 0.998);
            texCol = texture2D(uMap, safeUv).rgb * uBrightness;
          }
        }

        vec3 finalCol;
        if (uAtmosphere > 0.5) {
          vec3 spaceVoid = vec3(0.006, 0.012, 0.028);
          if (uFade <= 0.001) {
            finalCol = spaceVoid;
          } else if (mask >= 0.999) {
            finalCol = mix(spaceVoid, texCol, uFade);
          } else {
            vec3 skyCol = atmoSky(dir, az, el) * uBrightness;
            vec3 blendedSky = mix(skyCol, texCol, mask);
            finalCol = mix(spaceVoid, blendedSky, uFade);
          }
        } else {
          finalCol = mix(uBgColor, max(uBgColor, texCol), mask * uFade);
        }

        gl_FragColor = vec4(finalCol, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>

        // Nebula, added in output space exactly as its own additive pass (SrcAlpha, One) did.
        if (uNebIntensity > 0.001) {
          vec2 nebUv = equirectUv(az, el);
          nebUv.x = fract(nebUv.x + uNebUOffset);
          vec3 w = texture2D(uNebNoise, nebUv).rgb; // R: A->B blend, G: colour C weight, B: cloud opacity
          vec3 nebCol = mix(mix(uNebColorA, uNebColorB, w.r), uNebColorC, w.g * 0.65);
          float a = w.b * uNebIntensity * uHasNebNoise;
          gl_FragColor.rgb += nebCol * (a * a);
        }
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -20;
  if (nebulaDome) {
    // The nebula keeps its own rotation (normally half a turn from the backdrop): azimuth offset in turns.
    mesh.onBeforeRender = () => {
      mat.uniforms.uNebUOffset.value = (nebulaDome.rotation.y - mesh.rotation.y) / 6.28318530718;
    };
  }
  return mesh;
}
