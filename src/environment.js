import * as THREE from 'three';
import { createSpiralGalaxy, createNebulaDome, createBackdropDome } from './models.js';
import { PANORAMA_SECTORS } from './panorama-sectors.js';

const ASTEROID_SHAPE_RADII = [6, 9.5, 13, 16.5];

/** Jagged low-poly asteroid shape normalised to unit radius (same noise as the original per-rock mesh). */
function createUnitAsteroidGeometry(shapeRadius) {
  const geo = new THREE.IcosahedronGeometry(shapeRadius, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const noise = 0.78 + Math.sin(vx * 0.7 + vy * 1.1) * 0.16 + Math.cos(vz * 0.9) * 0.14;
    pos.setXYZ(i, (vx * noise) / shapeRadius, (vy * noise) / shapeRadius, (vz * noise) / shapeRadius);
  }
  geo.computeVertexNormals();
  return geo;
}

export const SECTOR_THEMES = [
  {
    id: 'kessel_maelstrom',
    name: 'KESSEL MAELSTROM',
    image: './assets/backgrounds/kessel_maelstrom.jpg',
    bg: 0x050202,
    sunColor: 0xffcf94,
    rimColor: 0xff6a2b,
    asteroidColor: 0x694c3f,
    nebulaA: 0x5c1d0c,
    nebulaB: 0x8f3f16,
    nebulaC: 0x241226,
    brightness: 0.84
  },
  {
    id: 'endor_binary_orbit',
    name: 'ENDOR BINARY ORBIT',
    image: './assets/backgrounds/endor_binary_orbit.jpg',
    bg: 0x030506,
    sunColor: 0xfff0cc,
    rimColor: 0x5ad49a,
    asteroidColor: 0x5c6154,
    nebulaA: 0x1e3326,
    nebulaB: 0x665538,
    nebulaC: 0x143844,
    brightness: 0.82
  },
  {
    id: 'geonosis_ringed_sector',
    name: 'GEONOSIS RINGED SECTOR',
    image: './assets/backgrounds/geonosis_ringed_sector.jpg',
    bg: 0x070403,
    sunColor: 0xffd09a,
    rimColor: 0xd96b38,
    asteroidColor: 0x735643,
    nebulaA: 0x5c2c16,
    nebulaB: 0x8c5528,
    nebulaC: 0x2b1b16,
    brightness: 0.82
  },
  {
    id: 'exegol_storm_nebula',
    name: 'EXEGOL STORM NEBULA',
    image: './assets/backgrounds/exegol_storm_nebula.jpg',
    bg: 0x02040b,
    sunColor: 0xd8ecff,
    rimColor: 0x4ca8ff,
    asteroidColor: 0x465269,
    nebulaA: 0x16295c,
    nebulaB: 0x422666,
    nebulaC: 0x2278a8,
    brightness: 0.84
  },
  {
    id: 'kuat_shipyard_eclipse',
    name: 'KUAT ORBITAL SHIPYARD',
    image: './assets/backgrounds/kuat_shipyard_eclipse.jpg',
    bg: 0x040509,
    sunColor: 0xffe4ad,
    rimColor: 0x4ea8e8,
    asteroidColor: 0x585e6b,
    nebulaA: 0x1e324a,
    nebulaB: 0x664424,
    nebulaC: 0x18263b,
    brightness: 0.82
  },
  {
    id: 'twin_tatoo_suns',
    name: 'TATOOINE BINARY SUNS',
    image: './assets/backgrounds/twin_tatoo_suns.jpg',
    bg: 0x060403,
    sunColor: 0xffe2a3,
    rimColor: 0xff7733,
    asteroidColor: 0x7a634b,
    nebulaA: 0x4d3018,
    nebulaB: 0x7a3b1c,
    nebulaC: 0x1a1e33,
    brightness: 0.82
  },
  {
    id: 'kamino_tempest',
    name: 'KAMINO TEMPEST ORBIT',
    image: './assets/backgrounds/kamino_tempest.jpg',
    bg: 0x02050b,
    sunColor: 0xdceeff,
    rimColor: 0x4eb8ff,
    asteroidColor: 0x536375,
    nebulaA: 0x123254,
    nebulaB: 0x2b4a78,
    nebulaC: 0x185c75,
    brightness: 0.82
  },
  {
    id: 'coruscant_city_lights',
    name: 'CORUSCANT CORE ORBIT',
    image: './assets/backgrounds/coruscant_city_lights.jpg',
    bg: 0x03040a,
    sunColor: 0xffe6bd,
    rimColor: 0x6499ff,
    asteroidColor: 0x525866,
    nebulaA: 0x1a264d,
    nebulaB: 0x5e4124,
    nebulaC: 0x1c3d6e,
    brightness: 0.84
  },
  {
    id: 'dathomir_blood_nebula',
    name: 'DATHOMIR BLOOD NEBULA',
    image: './assets/backgrounds/dathomir_blood_nebula.jpg',
    bg: 0x070203,
    sunColor: 0xff9482,
    rimColor: 0xd92626,
    asteroidColor: 0x573333,
    nebulaA: 0x6b1218,
    nebulaB: 0x3b1224,
    nebulaC: 0x144236,
    brightness: 0.86
  },
  {
    id: 'unknown_regions_ice',
    name: 'UNKNOWN REGIONS ICE BELT',
    image: './assets/backgrounds/unknown_regions_ice.jpg',
    bg: 0x02060c,
    sunColor: 0xdcf7ff,
    rimColor: 0x4ee0ff,
    asteroidColor: 0x637e91,
    nebulaA: 0x104466,
    nebulaB: 0x236a8a,
    nebulaC: 0x19355c,
    brightness: 0.82
  },
  {
    id: 'shattered_planet_debris',
    name: 'PERIDIA SHATTERED WORLD',
    image: './assets/backgrounds/shattered_planet_debris.jpg',
    bg: 0x070303,
    sunColor: 0xffb36b,
    rimColor: 0xff4d1a,
    asteroidColor: 0x523c33,
    nebulaA: 0x592212,
    nebulaB: 0x873b18,
    nebulaC: 0x28213d,
    brightness: 0.84
  },
  {
    id: 'mon_cala_reef',
    name: 'MON CALA REEF ORBIT',
    image: './assets/backgrounds/mon_cala_reef.jpg',
    bg: 0x02060a,
    sunColor: 0xe6fbff,
    rimColor: 0x2ee0cc,
    asteroidColor: 0x54686d,
    nebulaA: 0x0e4754,
    nebulaB: 0x1e5c78,
    nebulaC: 0x1b3a54,
    brightness: 0.82
  },
  {
    id: 'umbara_shadow_world',
    name: 'UMBARA SHADOW SECTOR',
    image: './assets/backgrounds/umbara_shadow_world.jpg',
    bg: 0x04020a,
    sunColor: 0xd8c7ff,
    rimColor: 0x9b4dff,
    asteroidColor: 0x4a4263,
    nebulaA: 0x2e1454,
    nebulaB: 0x4a1d66,
    nebulaC: 0x183c63,
    brightness: 0.88
  },
  {
    id: 'bespin_cloud_city_sky',
    name: 'BESPIN — CLOUD CITY SUNSET',
    image: './assets/backgrounds/bespin_cloud_city_sky.jpg',
    atmosphere: true,
    bg: 0x3b2640,
    sunColor: 0xffc985,
    rimColor: 0x7858c8,
    asteroidColor: 0x5c4a5e,
    nebulaA: 0x2a1438,
    nebulaB: 0x6e3530,
    nebulaC: 0x16244a,
    atmoTop: 0x2f3353,
    atmoMid: 0x564862,
    leftHoriz: 0x8b696a,
    rightHoriz: 0x675b70,
    atmoGround: 0x705458,
    cloudLight: 0xdba07a,
    cloudDark: 0x45324e,
    cloudDensity: 0.34,
    starOpacity: 0.22,
    brightness: 0.9
  },
  {
    id: 'coruscant_upper_sky',
    name: 'CORUSCANT — UPPER SKYWAYS DUSK',
    image: './assets/backgrounds/coruscant_upper_sky.jpg',
    atmosphere: true,
    bg: 0x282738,
    sunColor: 0xffcf9a,
    rimColor: 0x5c84d6,
    asteroidColor: 0x4e5464,
    nebulaA: 0x101836,
    nebulaB: 0x4a3430,
    nebulaC: 0x1e2c52,
    atmoTop: 0x151e32,
    atmoMid: 0x33374d,
    leftHoriz: 0x323648,
    rightHoriz: 0x8c7374,
    atmoGround: 0x544d50,
    cloudLight: 0x9b8278,
    cloudDark: 0x2a2c3d,
    cloudDensity: 0.32,
    starOpacity: 0.12,
    brightness: 0.9
  },
  {
    id: 'scarif_shield_atoll_sky',
    name: 'SCARIF — SHIELD GATE SKY',
    image: './assets/backgrounds/scarif_shield_atoll_sky.jpg',
    atmosphere: true,
    bg: 0x3e6f94,
    sunColor: 0xfff4dc,
    rimColor: 0x38b8cc,
    asteroidColor: 0x536658,
    nebulaA: 0x1c4a82,
    nebulaB: 0x4a8cb2,
    nebulaC: 0x1b4e6e,
    atmoTop: 0x275587,
    atmoMid: 0x4d82b0,
    leftHoriz: 0x98b2c6,
    rightHoriz: 0x618cb0,
    atmoGround: 0x26546a,
    cloudLight: 0xd6e8f2,
    cloudDark: 0x5a84a8,
    cloudDensity: 0.3,
    starOpacity: 0.0,
    brightness: 0.86
  },
  {
    id: 'hoth_aurora_twilight_sky',
    name: 'HOTH — POLAR AURORA SKY',
    image: './assets/backgrounds/hoth_aurora_twilight_sky.jpg',
    atmosphere: true,
    bg: 0x263a52,
    sunColor: 0xdcf2ff,
    rimColor: 0x44d8b0,
    asteroidColor: 0x6f8ca6,
    nebulaA: 0x0c1b36,
    nebulaB: 0x2a546e,
    nebulaC: 0x1b4852,
    atmoTop: 0x112133,
    atmoMid: 0x294460,
    leftHoriz: 0x697c8e,
    rightHoriz: 0x344e6a,
    atmoGround: 0x6f8194,
    cloudLight: 0xb8cde0,
    cloudDark: 0x2d435e,
    cloudDensity: 0.28,
    auroraTint: 0x38cfa0,
    auroraStrength: 0.36,
    starOpacity: 0.22,
    brightness: 0.88
  },
  {
    id: 'mustafar_volcanic_sky',
    name: 'MUSTAFAR — VOLCANIC SPIRE SKY',
    image: './assets/backgrounds/mustafar_volcanic_sky.jpg',
    atmosphere: true,
    bg: 0x260d08,
    sunColor: 0xff9642,
    rimColor: 0xe63814,
    asteroidColor: 0x3d2825,
    nebulaA: 0x280c08,
    nebulaB: 0x661e0c,
    nebulaC: 0x140808,
    atmoTop: 0x181310,
    atmoMid: 0x1b1411,
    leftHoriz: 0x18120f,
    rightHoriz: 0x19120f,
    atmoGround: 0x1c1310,
    cloudLight: 0x6e2a16,
    cloudDark: 0x18110e,
    cloudDensity: 0.3,
    starOpacity: 0.92,
    starTint: 0xff5c3a,
    showAtmoGalaxies: true,
    brightness: 0.92
  }
];

/**
 * Loads a pre-baked sky noise texture: raw data, so no colour-space conversion, no mipmaps,
 * equirectangular (wraps horizontally). Resolves to null if it cannot be loaded.
 */
function loadSkyNoiseTexture(path) {
  const configure = (tex) => {
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  };
  const viaImage = () =>
    new Promise((resolve) => {
      new THREE.TextureLoader().load(path, (tex) => resolve(configure(tex)), undefined, () => resolve(null));
    });
  if (typeof createImageBitmap !== 'function') return viaImage();
  return fetch(path)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.blob();
    })
    .then((blob) => createImageBitmap(blob, { imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: 'none' }))
    .then((bitmap) => {
      const tex = new THREE.Texture(bitmap);
      tex.flipY = false; // already flipped by createImageBitmap
      return configure(tex);
    })
    .catch(viaImage);
}

/** Every sector the game flies: the 16:9 painted backdrops above plus the 360° panoramas (panorama-sectors.js). */
export const GAME_SECTORS = SECTOR_THEMES.concat(PANORAMA_SECTORS);

// How many times this browser has played each sector (localStorage, by sector id). See pickNextThemeIdx.
const SECTOR_VISITS_KEY = 'sw_sector_visits';

/**
 * Sets up the Star Wars orbital battlefield: the painted sectors (16:9 backdrops and 360° panoramas),
 * deep-space galaxies, 360-degree nebulae, distant stars, and asteroids.
 */
export function buildSpaceEnvironment(scene, renderer = null, options = {}) {
  // The sectors this environment can show: the game's, plus any extra ones the caller registers for testing.
  // options.halfPanoramas (the low quality tier) swaps each 360° painting for its half-size copy (<name>_2k.jpg,
  // 1946×512): a quarter of the memory and upload time, the same as a 16:9 backdrop.
  const allThemes = options.extraThemes && options.extraThemes.length ? GAME_SECTORS.concat(options.extraThemes) : GAME_SECTORS;
  const THEMES = options.halfPanoramas
    ? allThemes.map((t) => (t.panorama && /\.jpg$/.test(t.image) ? { ...t, image: t.image.replace(/\.jpg$/, '_2k.jpg') } : t))
    : allThemes;
  const starCount = options.starCount ?? 4200;
  const preloadAllInBackground = options.preloadAllBackdrops ?? true;
  scene.background = new THREE.Color(0x02040a);
  scene.fog = new THREE.FogExp2(0x02040a, 0.00018);

  // Lighting
  const ambient = new THREE.AmbientLight(0x5577aa, 0.95);
  scene.add(ambient);

  const sun = new THREE.DirectionalLight(0xfff5e0, 2.4);
  sun.position.set(450, 350, 280);
  scene.add(sun);

  const rimLight = new THREE.DirectionalLight(0x3888ff, 0.9);
  rimLight.position.set(-400, -180, -350);
  scene.add(rimLight);

  // Starfield (multi-color stars + dense tilted galactic Milky Way band)
  const starGeo = new THREE.BufferGeometry();
  const bandCount = Math.round(starCount * (1300 / 4200));
  const positions = new Float32Array(starCount * 3);
  const colors = new Float32Array(starCount * 3);

  const palette = [
    new THREE.Color(0xffffff),
    new THREE.Color(0xcce8ff),
    new THREE.Color(0xffe8c2),
    new THREE.Color(0xffc9a8),
    new THREE.Color(0xb8d4ff)
  ];

  for (let i = 0; i < starCount; i++) {
    const r = 1850 + Math.random() * 2100;
    const theta = Math.random() * Math.PI * 2;
    let phi;
    if (i < bandCount) {
      // Concentrated galactic plane band tilted across the sky
      const bandTilt = (Math.random() - 0.5) * 0.28;
      phi = Math.PI / 2 + bandTilt + Math.sin(theta) * 0.42;
    } else {
      phi = Math.acos(2 * Math.random() - 1);
    }

    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = r * Math.cos(phi);

    const c = palette[Math.floor(Math.random() * palette.length)];
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const starMat = new THREE.PointsMaterial({
    size: 3.6,
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    sizeAttenuation: true
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -5;
  scene.add(stars);

  // Deep-space container centered on camera: painted backdrop dome + 360 nebula + flank galaxies
  const deepSpaceGroup = new THREE.Group();

  // Seamless 360-degree nebula. Not added to the scene: the backdrop dome draws it in its own pass
  // (one full-screen pass instead of two). Its uniforms, rotation and intensity still control it.
  const nebulaDome = createNebulaDome(8200);
  nebulaDome.material.uniforms.uIntensity.value = 0.16;

  const backdropDome = createBackdropDome(9000, nebulaDome);
  deepSpaceGroup.add(backdropDome);

  // The sky domes' FBM noise is pre-baked into two small textures (tools/bake-sky-noise.html) instead
  // of being compiled into and evaluated by shaders on the player's GPU. Until they arrive the nebula
  // is hidden and atmospheric skies show their plain colour gradient.
  loadSkyNoiseTexture('./assets/sky/nebula-noise.png').then((tex) => {
    if (!tex) return;
    nebulaDome.material.uniforms.uNoise.value = tex;
    nebulaDome.material.uniforms.uHasNoise.value = 1.0;
  });
  loadSkyNoiseTexture('./assets/sky/atmo-noise.png').then((tex) => {
    if (!tex) return;
    backdropDome.material.uniforms.uAtmoNoise.value = tex;
    backdropDome.material.uniforms.uHasAtmoNoise.value = 1.0;
  });

  const galaxies = [
    { core: '#ffe8b8', arm: '#66b8ff', size: 280, pos: [-6800, 2200, 4200], rot: [0.55, 0.3, 0.2] },
    { core: '#ffd0ec', arm: '#b366ff', size: 240, pos: [6900, -1800, 3800], rot: [-0.45, -0.6, 0.35] },
    { core: '#fff2cc', arm: '#ff944d', size: 260, pos: [1800, 3600, 7100], rot: [0.85, 0.15, -0.4] }
  ];
  const galaxyMeshes = galaxies.map((g) => {
    const mesh = createSpiralGalaxy(g.core, g.arm, g.size);
    mesh.position.set(...g.pos);
    mesh.rotation.set(...g.rot);
    mesh.renderOrder = -10;
    deepSpaceGroup.add(mesh);
    return mesh;
  });

  // Distant tilted crimson/amber spiral galaxies across Mustafar's obsidian left/rear sky
  const mustafarGalaxyGroup = new THREE.Group();
  mustafarGalaxyGroup.visible = false;
  const mustafarGalaxySpecs = [
    { core: '#ffcca8', arm: '#ff4b2b', size: 460, pos: [-5100, 1150, -3400], tiltX: 1.02, tiltZ: 0.38 },
    { core: '#ffbfa0', arm: '#d93218', size: 520, pos: [-6500, 750, 1100], tiltX: 1.08, tiltZ: -0.45 },
    { core: '#ffd4b5', arm: '#ff6633', size: 420, pos: [-2600, 1050, 6100], tiltX: 0.98, tiltZ: 0.52 },
    { core: '#ffc4b0', arm: '#cc261b', size: 480, pos: [5200, 1100, 4200], tiltX: 1.05, tiltZ: -0.28 }
  ];
  for (const g of mustafarGalaxySpecs) {
    const mesh = createSpiralGalaxy(g.core, g.arm, g.size);
    mesh.position.set(...g.pos);
    mesh.lookAt(0, 0, 0);
    mesh.rotateX(g.tiltX);
    mesh.rotateZ(g.tiltZ);
    mesh.material.color.setHex(0xff9673);
    mesh.material.opacity = 0.5;
    mesh.userData.baseOpacity = 0.5;
    mesh.renderOrder = -10;
    mustafarGalaxyGroup.add(mesh);
  }
  deepSpaceGroup.add(mustafarGalaxyGroup);

  scene.add(deepSpaceGroup);

  // Empty placeholders kept for API compatibility with warp scaling helpers.
  // (The Death Star, Star Destroyers and procedural planet were always hidden, but cost
  //  2048x1024 canvas painting + geometry at every page load. They are no longer built.)
  const deathStarGroup = new THREE.Group();
  deathStarGroup.visible = false;
  scene.add(deathStarGroup);
  const planets = {};

  // Asteroid field around combat arena.
  // Rendered as 4 InstancedMeshes (one per rock shape) with ONE shared material instead of
  // 42 meshes/materials. `ast.mesh` is a lightweight transform proxy (position/rotation/scale/
  // visible) whose matrix is copied into the instanced buffer right before each render.
  const asteroidMaterial = new THREE.MeshStandardMaterial({
    color: 0x5c5752,
    roughness: 0.92,
    metalness: 0.08,
    flatShading: true
  });
  const ASTEROID_COUNT = 42;
  const shapeBuckets = ASTEROID_SHAPE_RADII.map((r) => ({ geo: createUnitAsteroidGeometry(r), members: [] }));
  const asteroids = [];
  for (let i = 0; i < ASTEROID_COUNT; i++) {
    const radius = 5 + Math.random() * 13;
    let shape = 0;
    for (let k = 1; k < ASTEROID_SHAPE_RADII.length; k++) {
      if (Math.abs(ASTEROID_SHAPE_RADII[k] - radius) < Math.abs(ASTEROID_SHAPE_RADII[shape] - radius)) shape = k;
    }
    const mesh = new THREE.Object3D();
    mesh.userData.baseRadius = radius;
    mesh.material = asteroidMaterial;

    const dist = 180 + Math.random() * 480;
    const angle = Math.random() * Math.PI * 2;
    const y = (Math.random() - 0.5) * 260;

    mesh.position.set(Math.cos(angle) * dist, y, Math.sin(angle) * dist);
    mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);

    shapeBuckets[shape].members.push(mesh);
    asteroids.push({
      mesh,
      radius: radius * 0.92,
      destroyed: false,
      vel: new THREE.Vector3(),
      rotSpeed: new THREE.Vector3(
        (Math.random() - 0.5) * 0.35,
        (Math.random() - 0.5) * 0.35,
        (Math.random() - 0.5) * 0.35
      )
    });
  }

  const asteroidInstances = shapeBuckets.map((bucket) => {
    const inst = new THREE.InstancedMesh(bucket.geo, asteroidMaterial, Math.max(1, bucket.members.length));
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.count = bucket.members.length;
    inst.frustumCulled = false;
    scene.add(inst);
    return { inst, members: bucket.members };
  });
  const _astScale = new THREE.Vector3();
  const _astMatrix = new THREE.Matrix4();
  const _zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  function syncAsteroids() {
    for (const { inst, members } of asteroidInstances) {
      for (let k = 0; k < members.length; k++) {
        const proxy = members[k];
        if (proxy.visible) {
          _astScale.copy(proxy.scale).multiplyScalar(proxy.userData.baseRadius);
          _astMatrix.compose(proxy.position, proxy.quaternion, _astScale);
          inst.setMatrixAt(k, _astMatrix);
        } else {
          inst.setMatrixAt(k, _zeroMatrix);
        }
      }
      inst.instanceMatrix.needsUpdate = true;
    }
  }
  // Copy proxy transforms into the instance buffers right before every render of this scene
  // (runs before the renderer uploads geometry, so there is no frame of latency).
  const prevSceneBeforeRender = scene.onBeforeRender;
  scene.onBeforeRender = function (...args) {
    syncAsteroids();
    stepStagedUploads();
    return prevSceneBeforeRender.apply(this, args);
  };

  // Texture cache, plus the visit counts that decide which sector comes next
  const texLoader = new THREE.TextureLoader();
  const texCache = new Map();
  const resolvedTextures = new Map();
  let activeThemeIdx = 0;
  let currentTheme = THEMES[0];
  let queuedThemeIdx = -1;
  let activeLoadToken = 0;
  let currentBackdropYaw = 0;
  let starOpacityOverride = null;

  // Textures that currently hold GPU memory. Only the active backdrop and the queued next one
  // are kept resident (~5.4 MB each); everything else is released (~97 MB when all 18 were resident).
  const gpuResident = new Set();
  // Decoded backdrops kept in RAM (~4 MB each as ImageBitmaps), least recently used evicted first.
  // Current + queued + two recent ones, so flipping between sectors in the simulator stays instant.
  const MAX_DECODED_BACKDROPS = 4;

  // 360° panorama stages (see panorama-sectors.js): their textures wrap around horizontally
  const panoramaPaths = new Set(THEMES.filter((t) => t.panorama).map((t) => t.image));
  let forcedRenderMode = null; // the simulator's render-mode buttons; null = each sector's own mode

  /**
   * Average colour of a panorama's top and bottom rows: the backdrop shader eases the painting's edges into
   * these toward the zenith and nadir. Read once per image from a 64x32 copy (well under a millisecond).
   */
  function measurePanoramaEdges(tex) {
    const img = tex.image;
    if (!img || !img.width) return;
    try {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 32;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, 64, 32);
      const d = ctx.getImageData(0, 0, 64, 32).data;
      const avg = (y0, y1) => {
        const a = [0, 0, 0];
        for (let y = y0; y < y1; y++) for (let x = 0; x < 64; x++) for (let k = 0; k < 3; k++) a[k] += d[(y * 64 + x) * 4 + k];
        const n = (y1 - y0) * 64 * 255;
        return new THREE.Color().setRGB(a[0] / n, a[1] / n, a[2] / n, THREE.SRGBColorSpace);
      };
      // a bitmap decoded with imageOrientation 'flipY' (tex.flipY false) is stored bottom row first
      const first = avg(0, 2), last = avg(30, 32);
      const flipped = tex.flipY === false;
      tex.userData.panoEdges = { top: flipped ? last : first, bottom: flipped ? first : last };
    } catch {
      /* no canvas: the shader falls back to the sector's bg colour */
    }
  }

  function preparePanoramaTexture(tex) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    if (!tex.userData.panoEdges) measurePanoramaEdges(tex);
  }

  function configureBackdropTexture(tex) {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  }

  // Preferred path: fetch + createImageBitmap decodes AND flips the JPEG off the main thread, so the
  // GPU upload is a straight copy. Uploading an <img> with three.js's default flipY made Chrome redo
  // that work synchronously: ~30 ms on an Iris Xe, on the first frame of play and at every jump.
  async function loadBackdropBitmap(imagePath) {
    const res = await fetch(imagePath);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bitmap = await createImageBitmap(await res.blob(), { imageOrientation: 'flipY' });
    const tex = new THREE.Texture(bitmap);
    tex.flipY = false; // already flipped by createImageBitmap
    return configureBackdropTexture(tex);
  }

  // Fallback for browsers without createImageBitmap options (older Safari).
  function loadBackdropImage(imagePath) {
    return new Promise((resolve, reject) => {
      texLoader.load(
        imagePath,
        (tex) => {
          configureBackdropTexture(tex);
          const img = tex.image;
          const done = () => resolve(tex);
          if (img && typeof img.decode === 'function') img.decode().then(done, done);
          else done();
        },
        undefined,
        reject
      );
    });
  }

  function loadBackdropTexture(imagePath) {
    if (texCache.has(imagePath)) return texCache.get(imagePath);
    const viaBitmap = typeof createImageBitmap === 'function'
      ? loadBackdropBitmap(imagePath).catch(() => loadBackdropImage(imagePath))
      : loadBackdropImage(imagePath);
    const promise = viaBitmap.then(
      (tex) => {
        if (panoramaPaths.has(imagePath)) preparePanoramaTexture(tex);
        tex.userData.sectorBackdrop = true; // uploaded in strips (see startStagedUpload)
        resolvedTextures.set(imagePath, tex);
        return tex;
      },
      () => {
        texCache.delete(imagePath); // allow a retry later
        return null;
      }
    );
    texCache.set(imagePath, promise);
    return promise;
  }

  // Visit counts per sector id, kept across runs and page loads: a player who only survives a few jumps per run
  // still works through every sector before seeing any of them twice. (The old shuffle-bag did that only until the
  // page was reloaded.) A sector added later starts at 0, so returning players are sent to it first.
  let sectorVisits = {};
  try {
    const saved = JSON.parse(localStorage.getItem(SECTOR_VISITS_KEY) || '{}');
    if (saved && typeof saved === 'object') sectorVisits = saved;
  } catch {
    sectorVisits = {}; // storage blocked or corrupt: count in memory for this session
  }
  const visitsOf = (idx) => {
    const n = Number(sectorVisits[THEMES[idx].id]);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };

  /**
   * The next sector: a random one among those visited the fewest times, never the one on screen (or any other
   * index in `exclude`). So every sector is played once before any is played twice, then all twice, and so on.
   */
  function pickNextThemeIdx(...exclude) {
    let min = Infinity;
    let pool = [];
    for (let i = 0; i < THEMES.length; i++) {
      if (exclude.includes(i)) continue;
      const v = visitsOf(i);
      if (v < min) {
        min = v;
        pool = [i];
      } else if (v === min) {
        pool.push(i);
      }
    }
    if (pool.length === 0) return exclude[0] ?? 0; // a one-sector list
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /** Counts the sector on screen as visited (the game calls this when a run starts there or a jump arrives). */
  function recordVisit() {
    const id = THEMES[activeThemeIdx].id;
    sectorVisits[id] = (Number(sectorVisits[id]) || 0) + 1;
    try {
      localStorage.setItem(SECTOR_VISITS_KEY, JSON.stringify(sectorVisits));
    } catch {
      // storage full or blocked: the in-memory count still works for this session
    }
  }

  // Prime first queued sector & preload
  queuedThemeIdx = pickNextThemeIdx();
  loadBackdropTexture(THEMES[queuedThemeIdx].image);

  // ---- Staged GPU upload of sector backdrops ----
  // A 4096-wide panorama is 16 MB to copy to the GPU. Done by three.js in one call it measured ~35 ms on an Iris Xe
  // (a 16:9 backdrop: 10-15 ms): a visible hitch as the ship turns to jump. So the queued backdrop is copied STAGE_ROWS
  // rows per rendered frame (3-10 ms each) into a WebGL texture the environment owns, and its mipmaps are built after
  // the last strip. The dome samples it through a THREE.ExternalTexture; three.js's state cache is kept in step by
  // binding through renderer.state.
  // Each strip is a sub-rectangle of the decoded bitmap picked with UNPACK_SKIP_ROWS, which WebGL 2 requires browsers
  // to honour for image sources. A browser that didn't would upload the first rows over and over, so that is checked
  // once at start-up (skipRowsWorks); until it passes, a backdrop is copied whole, in one call, when it is needed.
  // (Cropping strips with createImageBitmap instead cost ~45 ms on the main thread: worse than the single copy.)
  const gl = renderer && typeof renderer.getContext === 'function' ? renderer.getContext() : null;
  const canStage = Boolean(
    gl && renderer.state && THREE.ExternalTexture &&
      typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext
  );
  const STAGE_ROWS = 128;
  const staged = new Map(); // decoded three.js Texture -> { glTex, w, h, row, ext }
  let skipRowsWorks = false;
  /** The decoded texture behind whatever the dome shows (its staged ExternalTexture or itself). */
  const srcOf = (t) => (t && t.userData && t.userData.stagedSource) || t;
  // Every sector backdrop is staged (16:9 ones too: ~10-15 ms in one call on an Iris Xe, 30-100 ms on a slow CPU).
  // Staging needs a pre-flipped ImageBitmap (the createImageBitmap path); the <img> fallback goes through three.js.
  const canStageTexture = (tex) =>
    canStage && tex.userData.sectorBackdrop === true && typeof ImageBitmap !== 'undefined' && tex.image instanceof ImageBitmap;

  // Through three.js's own state cache: set directly, three.js would not know, and the next canvas texture it uploads
  // came out upside down.
  const pixelStore = (name, value) => (renderer.state.pixelStorei ? renderer.state.pixelStorei(name, value) : gl.pixelStorei(name, value));

  function setUnpack(skipRows) {
    pixelStore(gl.UNPACK_FLIP_Y_WEBGL, false); // the bitmap was flipped when it was decoded
    pixelStore(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    pixelStore(gl.UNPACK_ALIGNMENT, 4);
    pixelStore(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
    pixelStore(gl.UNPACK_SKIP_ROWS, skipRows);
  }

  // The start-up check: upload row 1 of a 1x2 bitmap (red over green) with UNPACK_SKIP_ROWS = 1, read it back.
  if (canStage && typeof createImageBitmap === 'function' && typeof ImageData !== 'undefined') {
    createImageBitmap(new ImageData(new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255]), 1, 2))
      .then((bmp) => {
        const t = gl.createTexture();
        const fb = gl.createFramebuffer();
        try {
          renderer.state.bindTexture(gl.TEXTURE_2D, t);
          gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 1, 1);
          setUnpack(1);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
          pixelStore(gl.UNPACK_SKIP_ROWS, 0);
          renderer.state.bindFramebuffer(gl.FRAMEBUFFER, fb);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
          const px = new Uint8Array(4);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          skipRowsWorks = px[1] > 200 && px[0] < 50;
        } catch {
          skipRowsWorks = false;
        } finally {
          pixelStore(gl.UNPACK_SKIP_ROWS, 0);
          renderer.state.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.deleteFramebuffer(fb);
          gl.deleteTexture(t);
          bmp.close();
        }
      })
      .catch(() => {});
  }

  function startStagedUpload(tex) {
    let job = staged.get(tex);
    if (job) return job;
    const { width: w, height: h } = tex.image;
    job = { glTex: gl.createTexture(), w, h, row: 0, ext: null };
    renderer.state.bindTexture(gl.TEXTURE_2D, job.glTex);
    // the same format three.js picks for an sRGB 8-bit texture, so the dome's colours are identical
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, h))) + 1, gl.SRGB8_ALPHA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, tex.wrapS === THREE.RepeatWrapping ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    staged.set(tex, job);
    return job;
  }

  /** Copies `rows` more rows (all of them when rows >= the rest); true once complete, mipmaps included. */
  function stepStagedUpload(tex, job, rows) {
    if (job.ext) return true;
    renderer.state.bindTexture(gl.TEXTURE_2D, job.glTex);
    const n = Math.min(rows, job.h - job.row);
    setUnpack(job.row);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, job.row, job.w, n, gl.RGBA, gl.UNSIGNED_BYTE, tex.image);
    pixelStore(gl.UNPACK_SKIP_ROWS, 0);
    job.row += n;
    if (job.row < job.h) return false;
    gl.generateMipmap(gl.TEXTURE_2D);
    job.ext = new THREE.ExternalTexture(job.glTex);
    job.ext.userData.stagedSource = tex;
    return true;
  }

  /** Completes a staged texture now: the remaining rows in one copy (the whole bitmap when none went yet). */
  function finishStagedNow(tex, job) {
    if (!job.ext) stepStagedUpload(tex, job, job.h);
  }

  /** One strip per rendered frame for the first unfinished staged upload. */
  function stepStagedUploads() {
    if (!skipRowsWorks) return; // then the panorama is copied whole when the sector switches (gpuTextureFor)
    for (const [tex, job] of staged) {
      if (!job.ext) {
        stepStagedUpload(tex, job, STAGE_ROWS);
        return;
      }
    }
  }

  /** What the dome should sample for a decoded backdrop: a staged panorama is finished now if it isn't yet. */
  function gpuTextureFor(tex) {
    if (!tex || !canStageTexture(tex)) return tex;
    const job = startStagedUpload(tex);
    finishStagedNow(tex, job);
    return job.ext;
  }

  function releaseStaged(tex) {
    const job = staged.get(tex);
    if (!job) return;
    gl.deleteTexture(job.glTex);
    if (job.ext) job.ext.dispose();
    staged.delete(tex);
  }

  // After a lost and restored WebGL context three.js re-uploads its own textures; the staged ones are gone with
  // the old context, so they are forgotten and the one on screen is staged again (its bitmap is still decoded).
  if (canStage && renderer.domElement) {
    renderer.domElement.addEventListener('webglcontextrestored', () => {
      const shown = srcOf(backdropDome.material.uniforms.uMap.value);
      staged.clear();
      if (shown && canStageTexture(shown)) backdropDome.material.uniforms.uMap.value = gpuTextureFor(shown);
    });
  }

  /**
   * Release GPU copies of backdrops that are neither displayed nor queued next, and forget the
   * least recently used decoded images beyond MAX_DECODED_BACKDROPS (they are re-fetched from the
   * HTTP cache and re-decoded off-thread if that sector comes up again).
   */
  function trimBackdropGpu() {
    const current = srcOf(backdropDome.material.uniforms.uMap.value);
    const queuedPath = queuedThemeIdx >= 0 ? THEMES[queuedThemeIdx].image : null;
    for (const [path, tex] of resolvedTextures) {
      if (tex === current || path === queuedPath) continue;
      if (gpuResident.has(tex)) {
        tex.dispose(); // GPU memory only; the decoded image stays cached for a later re-upload
        gpuResident.delete(tex);
      }
      releaseStaged(tex);
    }
    if (current) gpuResident.add(current);

    let excess = resolvedTextures.size - MAX_DECODED_BACKDROPS;
    for (const [path, tex] of resolvedTextures) {
      if (excess <= 0) break;
      if (tex === current || path === queuedPath) continue;
      tex.dispose();
      releaseStaged(tex);
      if (tex.image && typeof tex.image.close === 'function') tex.image.close();
      resolvedTextures.delete(path);
      texCache.delete(path);
      excess -= 1;
    }
  }

  /** Mark a decoded backdrop as most recently used (Map order is the LRU order). */
  function touchBackdrop(path) {
    const tex = resolvedTextures.get(path);
    if (tex) {
      resolvedTextures.delete(path);
      resolvedTextures.set(path, tex);
    }
    return tex;
  }

  /**
   * Uploads the queued next sector's backdrop to the GPU now (call at a calm moment,
   * e.g. when the hyperspace jump starts) so the sector swap itself never stalls.
   */
  function prepareQueuedBackdrop() {
    if (queuedThemeIdx < 0) return;
    const path = THEMES[queuedThemeIdx].image;
    const tex = resolvedTextures.get(path);
    if (tex && canStageTexture(tex)) {
      startStagedUpload(tex); // copied a strip per frame from here on (stepStagedUploads)
      return;
    }
    if (tex && renderer && typeof renderer.initTexture === 'function' && !gpuResident.has(tex)) {
      renderer.initTexture(tex);
      gpuResident.add(tex);
    }
  }

  const DEG = Math.PI / 180;
  const nebulaBase = (theme) => theme.nebulaIntensity ?? (theme.atmosphere ? 0.0 : 0.16);
  const themeRenderMode = (theme) => (theme.panorama ? 1 : 0);

  /** Render mode in use (a simulator override, or the sector's own), with the backdrop's wrap mode to match. */
  function syncRenderMode() {
    const bdUniforms = backdropDome.material.uniforms;
    const mode = forcedRenderMode ?? themeRenderMode(currentTheme);
    bdUniforms.uRenderMode.value = mode;
    const tex = srcOf(bdUniforms.uMap.value);
    if (tex) {
      const wrap = mode > 0.5 && mode < 1.5 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      const job = staged.get(tex);
      if (job) {
        // a staged panorama's GL texture is the environment's own: set its wrap mode directly (no re-upload)
        if (tex.wrapS !== wrap) {
          tex.wrapS = wrap;
          renderer.state.bindTexture(gl.TEXTURE_2D, job.glTex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap === THREE.RepeatWrapping ? gl.REPEAT : gl.CLAMP_TO_EDGE);
        }
      } else if (tex.wrapS !== wrap) {
        // only re-upload (5+ MB + mipmaps) when the wrap mode actually changes
        tex.wrapS = wrap;
        tex.needsUpdate = true;
      }
      if (wrap === THREE.RepeatWrapping && !tex.userData.panoEdges) measurePanoramaEdges(tex);
    }
    const edges = tex && tex.userData.panoEdges;
    if (edges) {
      bdUniforms.uPanoTop.value.copy(edges.top);
      bdUniforms.uPanoBottom.value.copy(edges.bottom);
    } else {
      bdUniforms.uPanoTop.value.setHex(currentTheme.bg ?? 0x101820);
      bdUniforms.uPanoBottom.value.setHex(currentTheme.bg ?? 0x101010);
    }
  }

  /**
   * Turns the backdrop so the sector's hero view (heroAz) faces the arrival heading, and aims the key light
   * from the painted sun (sunAz / sunEl, relative to the painting) so ships are lit from the right side.
   * Sectors without these keep the fixed light rig.
   */
  function orientBackdrop(shipYaw) {
    currentBackdropYaw = shipYaw;
    const yaw = shipYaw + (currentTheme.heroAz ?? 0) * DEG;
    backdropDome.rotation.set(0, yaw, 0);
    mustafarGalaxyGroup.rotation.set(0, shipYaw, 0);
    if (currentTheme.sunAz !== undefined) {
      const az = currentTheme.sunAz * DEG;
      const el = (currentTheme.sunEl ?? 20) * DEG;
      // same convention as the backdrop shader: az = atan(x, -z) in the dome's own frame, then the dome's yaw
      const lx = Math.sin(az) * Math.cos(el), ly = Math.sin(el), lz = -Math.cos(az) * Math.cos(el);
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const wx = lx * c + lz * s, wz = -lx * s + lz * c;
      sun.position.set(wx * 600, ly * 600, wz * 600);
      rimLight.position.set(-wx * 520, -Math.max(0.25, ly) * 300, -wz * 520);
    } else {
      sun.position.set(450, 350, 280);
      rimLight.position.set(-400, -180, -350);
    }
  }

  function applyTheme(theme, shipYaw = 0, shipPos = new THREE.Vector3(0, 0, 120), waveNum = 1) {
    currentTheme = theme;
    starOpacityOverride = null;
    const isAtmo = Boolean(theme.atmosphere);

    scene.background.setHex(theme.bg);
    scene.fog.color.setHex(theme.bg);
    scene.fog.density = theme.fogDensity ?? (isAtmo ? 0.000075 : 0.00018);
    sun.color.setHex(theme.sunColor);
    rimLight.color.setHex(theme.rimColor);

    const bdUniforms = backdropDome.material.uniforms;
    bdUniforms.uBgColor.value.setHex(theme.bg);
    bdUniforms.uBrightness.value = theme.brightness ?? 0.84;
    bdUniforms.uPanoStars.value = theme.panoStars ?? 1.0;
    bdUniforms.uAtmosphere.value = isAtmo ? 1.0 : 0.0;
    if (isAtmo) {
      bdUniforms.uAtmoTop.value.setHex(theme.atmoTop ?? 0x121d46);
      bdUniforms.uAtmoMid.value.setHex(theme.atmoMid ?? 0x4d3458);
      bdUniforms.uLeftHoriz.value.setHex(theme.leftHoriz ?? 0x806060);
      bdUniforms.uRightHoriz.value.setHex(theme.rightHoriz ?? 0x806060);
      bdUniforms.uAtmoGround.value.setHex(theme.atmoGround ?? 0x3e2444);
      bdUniforms.uCloudLight.value.setHex(theme.cloudLight ?? 0xb8a098);
      bdUniforms.uCloudDark.value.setHex(theme.cloudDark ?? 0x2e2538);
      bdUniforms.uCloudDensity.value = theme.cloudDensity ?? 0.55;
      bdUniforms.uAuroraTint.value.setHex(theme.auroraTint ?? 0x38cfa0);
      bdUniforms.uAuroraStrength.value = theme.auroraStrength ?? 0.0;
    }
    orientBackdrop(shipYaw);

    const nebUniforms = nebulaDome.material.uniforms;
    nebUniforms.uColorA.value.setHex(theme.nebulaA);
    nebUniforms.uColorB.value.setHex(theme.nebulaB);
    nebUniforms.uColorC.value.setHex(theme.nebulaC);
    const nebInt = nebulaBase(theme);
    nebUniforms.uIntensity.value = nebInt;
    nebulaDome.visible = nebInt > 0.001;
    nebulaDome.rotation.y = shipYaw + Math.PI;

    const spaceGalaxies = theme.showSpaceGalaxies ?? !isAtmo;
    galaxyMeshes.forEach((g) => {
      g.visible = spaceGalaxies;
    });
    mustafarGalaxyGroup.visible = Boolean(theme.showAtmoGalaxies);
    mustafarGalaxyGroup.children.forEach((g) => {
      g.material.opacity = g.userData.baseOpacity ?? 0.5;
    });
    const baseStarOp = starBase(theme);
    starMat.color.setHex(theme.starTint ?? 0xffffff);
    starMat.opacity = baseStarOp;
    stars.visible = baseStarOp > 0.01;

    const token = ++activeLoadToken;
    if (resolvedTextures.has(theme.image)) {
      bdUniforms.uMap.value = gpuTextureFor(touchBackdrop(theme.image));
      bdUniforms.uHasMap.value = 1.0;
      syncRenderMode();
      trimBackdropGpu();
    } else {
      bdUniforms.uHasMap.value = 0.0;
      syncRenderMode();
      loadBackdropTexture(theme.image).then((tex) => {
        if (token !== activeLoadToken || !tex) return;
        bdUniforms.uMap.value = gpuTextureFor(tex);
        bdUniforms.uHasMap.value = 1.0;
        syncRenderMode();
        trimBackdropGpu();
      });
    }

    asteroidMaterial.color.setHex(theme.asteroidColor);

    // Hide space asteroids inside atmospheric sky fights; scatter outside forward corridor in space stages
    const driftSpeed = waveNum <= 2 ? 0 : Math.min(14, (waveNum - 2) * 3.0);
    const fwdX = -Math.sin(shipYaw);
    const fwdZ = -Math.cos(shipYaw);
    for (const ast of asteroids) {
      if (isAtmo) {
        ast.destroyed = true;
        ast.mesh.visible = false;
        ast.vel.set(0, 0, 0);
        continue;
      }
      ast.destroyed = false;
      ast.mesh.visible = true;
      if (driftSpeed > 0) {
        ast.vel
          .set(Math.random() - 0.5, (Math.random() - 0.5) * 0.5, Math.random() - 0.5)
          .normalize()
          .multiplyScalar(driftSpeed * (0.55 + Math.random() * 0.7));
      } else {
        ast.vel.set(0, 0, 0);
      }
      let placed = false;
      for (let attempt = 0; attempt < 10 && !placed; attempt++) {
        const dist = 200 + Math.random() * 520;
        const angle = Math.random() * Math.PI * 2;
        const ax = Math.cos(angle) * dist;
        const ay = (Math.random() - 0.5) * 260;
        const az = Math.sin(angle) * dist;

        const dx = ax - shipPos.x;
        const dz = az - shipPos.z;
        const len = Math.hypot(dx, dz) || 1;
        const dot = (dx * fwdX + dz * fwdZ) / len;
        if (dot < 0.85 || len > 340) {
          ast.mesh.position.set(ax, ay, az);
          placed = true;
        }
      }
    }

    return theme.name;
  }

  /**
   * Switches to the queued sector and queues (and preloads) the one after it, chosen by pickNextThemeIdx.
   * Showing a sector doesn't count as visiting it: the game calls recordVisit when it is actually played.
   */
  function setSector(waveNum, shipYaw = 0, shipPos = new THREE.Vector3(0, 0, 120)) {
    activeThemeIdx = queuedThemeIdx >= 0 ? queuedThemeIdx : pickNextThemeIdx();
    queuedThemeIdx = pickNextThemeIdx(activeThemeIdx);

    const theme = THEMES[activeThemeIdx];
    const nextTheme = THEMES[queuedThemeIdx];
    loadBackdropTexture(nextTheme.image);

    return applyTheme(theme, shipYaw, shipPos, waveNum);
  }

  // painted panoramas carry their own stars, so their themes set starOpacity even in space
  function starBase(theme) {
    return theme.atmosphere || theme.panorama ? (theme.starOpacity ?? 0.15) : 0.92;
  }

  const _fadeColor = new THREE.Color();
  function setWarpFade(alpha) {
    const clamped = Math.max(0, Math.min(1, alpha));
    const isAtmo = Boolean(currentTheme.atmosphere);
    backdropDome.material.uniforms.uFade.value = clamped;
    const nebInt = nebulaBase(currentTheme) * clamped;
    nebulaDome.material.uniforms.uIntensity.value = nebInt;
    nebulaDome.visible = nebInt > 0.001;
    if (mustafarGalaxyGroup.visible) {
      mustafarGalaxyGroup.children.forEach((g) => {
        g.material.opacity = (g.userData.baseOpacity ?? 0.5) * clamped;
      });
    }
    if (isAtmo) {
      _fadeColor.setHex(currentTheme.bg);
      scene.fog.color.setHex(0x02040a).lerp(_fadeColor, clamped);
      scene.background.copy(scene.fog.color);
    }
  }

  /**
   * Switches directly to a sector by index without perturbing random rotation state (for simulator testing).
   */
  function setSectorByIndex(idx, shipYaw = 0, shipPos = new THREE.Vector3(0, 0, 120), waveNum = 1) {
    const safeIdx = ((idx % THEMES.length) + THEMES.length) % THEMES.length;
    activeThemeIdx = safeIdx;
    starOpacityOverride = null;
    applyTheme(THEMES[safeIdx], shipYaw, shipPos, waveNum);
    return THEMES[safeIdx];
  }

  function setSectorById(id, shipYaw = 0, shipPos = new THREE.Vector3(0, 0, 120), waveNum = 1) {
    const idx = THEMES.findIndex((t) => t.id === id);
    return setSectorByIndex(idx >= 0 ? idx : 0, shipYaw, shipPos, waveNum);
  }

  function setCustomBackdropUrl(url) {
    const bdUniforms = backdropDome.material.uniforms;
    return loadBackdropTexture(url).then((tex) => {
      if (!tex) return null;
      const img = tex.image;
      tex.userData.aspect = img && img.height ? img.width / img.height : 16 / 9;
      bdUniforms.uMap.value = tex;
      bdUniforms.uHasMap.value = 1.0;
      syncRenderMode();
      return tex;
    });
  }

  function applyLiveOverrides(o = {}) {
    const bdUniforms = backdropDome.material.uniforms;
    if (o.renderMode !== undefined) {
      // a number forces that mode for every sector; null hands it back to each sector's own
      forcedRenderMode = o.renderMode === null ? null : Number(o.renderMode);
      syncRenderMode();
    }
    if (o.spanAz !== undefined && bdUniforms.uSpanAz) bdUniforms.uSpanAz.value = o.spanAz;
    if (o.edgeW !== undefined && bdUniforms.uEdgeW) bdUniforms.uEdgeW.value = o.edgeW;
    if (o.brightness !== undefined) bdUniforms.uBrightness.value = o.brightness;
    if (o.panoStars !== undefined) bdUniforms.uPanoStars.value = o.panoStars;
    if (o.atmosphere !== undefined) {
      const atmo = Boolean(o.atmosphere);
      bdUniforms.uAtmosphere.value = atmo ? 1.0 : 0.0;
      currentTheme = { ...currentTheme, atmosphere: atmo };
    }
    if (o.bg !== undefined) {
      scene.background.set(o.bg);
      scene.fog.color.set(o.bg);
      bdUniforms.uBgColor.value.set(o.bg);
    }
    if (o.fogDensity !== undefined) scene.fog.density = o.fogDensity;
    if (o.sunColor !== undefined) sun.color.set(o.sunColor);
    if (o.rimColor !== undefined) rimLight.color.set(o.rimColor);
    if (o.atmoTop !== undefined) bdUniforms.uAtmoTop.value.set(o.atmoTop);
    if (o.atmoMid !== undefined) bdUniforms.uAtmoMid.value.set(o.atmoMid);
    if (o.leftHoriz !== undefined) bdUniforms.uLeftHoriz.value.set(o.leftHoriz);
    if (o.rightHoriz !== undefined) bdUniforms.uRightHoriz.value.set(o.rightHoriz);
    if (o.atmoGround !== undefined) bdUniforms.uAtmoGround.value.set(o.atmoGround);
    if (o.cloudLight !== undefined) bdUniforms.uCloudLight.value.set(o.cloudLight);
    if (o.cloudDark !== undefined) bdUniforms.uCloudDark.value.set(o.cloudDark);
    if (o.cloudDensity !== undefined) bdUniforms.uCloudDensity.value = o.cloudDensity;
    if (o.auroraTint !== undefined) bdUniforms.uAuroraTint.value.set(o.auroraTint);
    if (o.auroraStrength !== undefined) bdUniforms.uAuroraStrength.value = o.auroraStrength;
    if (o.nebulaIntensity !== undefined) {
      nebulaDome.material.uniforms.uIntensity.value = o.nebulaIntensity;
      nebulaDome.visible = o.nebulaIntensity > 0.001;
    }
    if (o.starOpacity !== undefined) {
      starOpacityOverride = o.starOpacity;
      starMat.opacity = o.starOpacity;
      stars.visible = o.starOpacity > 0.01;
    }
    if (o.starTint !== undefined) starMat.color.set(o.starTint);
    if (o.showAtmoGalaxies !== undefined) {
      mustafarGalaxyGroup.visible = Boolean(o.showAtmoGalaxies);
    }
    if (o.showSpaceGalaxies !== undefined) {
      galaxyMeshes.forEach((g) => {
        g.visible = Boolean(o.showSpaceGalaxies);
      });
    }
    if (o.backdropYaw !== undefined) orientBackdrop(o.backdropYaw);
  }

  // Show a painted backdrop immediately on initial menu load. Other sectors are fetched lazily
  // (the queued next sector is always loaded one sector ahead); on capable devices the rest are
  // downloaded in idle time into the HTTP cache only (no decode, no GPU upload, no RAM held).
  setSector(1, 0);
  // The sector LAUNCH will show is the one queued now: upload it while the menu is idle,
  // not on the first frame of play.
  loadBackdropTexture(THEMES[queuedThemeIdx].image).then(() => setTimeout(prepareQueuedBackdrop, 0));
  let preloadAllPromise = null;
  const preloadAll = () => {
    if (!preloadAllPromise) {
      preloadAllPromise = THEMES.reduce(
        (chain, t) => chain.then(() => fetch(t.image).then((r) => r.blob()).catch(() => null)),
        Promise.resolve()
      );
    }
    return preloadAllPromise;
  };
  // Not on a metered or slow connection (data saver, 2G/3G): ~8 MB of sector images the player may never reach.
  // The next sector is always fetched one jump ahead anyway.
  const conn = typeof navigator !== 'undefined' ? navigator.connection : null;
  const frugalNetwork = Boolean(conn && (conn.saveData || /(^|-)2g$|^3g$/.test(conn.effectiveType || '')));
  if (preloadAllInBackground && !frugalNetwork) {
    const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 1));
    setTimeout(() => idle(() => preloadAll()), 5000);
  }

  return {
    stars,
    deepSpaceGroup,
    backdropDome,
    nebulaDome,
    galaxyMeshes,
    mustafarGalaxyGroup,
    deathStar: null,
    deathStarGroup,
    starDestroyers: [],
    planets,
    asteroids,
    asteroidMaterial,
    syncAsteroids,
    prepareQueuedBackdrop,
    sun,
    rimLight,
    ambient,
    starMat,
    setSector,
    recordVisit,
    getSectorVisits: () => ({ ...sectorVisits }),
    setSectorByIndex,
    setSectorById,
    setCustomBackdropUrl,
    applyLiveOverrides,
    setWarpFade,
    preloadAllBackdrops: () => preloadAll(),
    isCurrentBackdropReady: () => {
      const img = THEMES[activeThemeIdx].image;
      return resolvedTextures.has(img) && backdropDome.material.uniforms.uHasMap.value > 0.5;
    },
    isAtmosphere: () => Boolean(currentTheme.atmosphere),
    getStarBaseOpacity: () => (starOpacityOverride !== null ? starOpacityOverride : starBase(currentTheme)),
    getRenderMode: () => backdropDome.material.uniforms.uRenderMode.value,
    isRenderModeForced: () => forcedRenderMode !== null,
    getThemes: () => THEMES,
    getCurrentTheme: () => currentTheme,
    getCurrentThemeIndex: () => activeThemeIdx,
    // the sector the next jump will arrive in (drawn one jump ahead so its backdrop can preload)
    getQueuedThemeIndex: () => queuedThemeIdx,
    getLoadedBackdropCount: () => resolvedTextures.size,
    getThemeCount: () => THEMES.length,
    getBackdropYaw: () => currentBackdropYaw,
    getCurrentSectorName: () => THEMES[activeThemeIdx].name,
    getActiveBody: () => null
  };
}
