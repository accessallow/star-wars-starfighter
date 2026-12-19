import * as THREE from 'three';
import {
  createDeathStar,
  createStarDestroyer,
  createAsteroid,
  createPlanet,
  createSpiralGalaxy,
  createNebulaDome,
  createBackdropDome
} from './models.js';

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
  }
];

/**
 * Sets up the Star Wars orbital battlefield with 13 painted panoramic sectors,
 * deep-space galaxies, 360-degree nebulae, distant stars, and asteroids.
 */
export function buildSpaceEnvironment(scene, renderer = null) {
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
  const starCount = 4200;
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
    if (i < 1300) {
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

  const backdropDome = createBackdropDome(9000);
  deepSpaceGroup.add(backdropDome);

  // Seamless 360-degree domain-warped FBM nebula sky-dome (fills rear/flanks around painting)
  const nebulaDome = createNebulaDome(8200);
  nebulaDome.material.uniforms.uIntensity.value = 0.16;
  nebulaDome.renderOrder = -15;
  deepSpaceGroup.add(nebulaDome);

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

  scene.add(deepSpaceGroup);

  // Kept hidden for API compatibility with warp scaling helpers
  const deathStarGroup = new THREE.Group();
  deathStarGroup.visible = false;
  const deathStar = createDeathStar();
  deathStarGroup.add(deathStar);
  const isd1 = createStarDestroyer();
  const isd2 = createStarDestroyer();
  deathStarGroup.add(isd1, isd2);
  scene.add(deathStarGroup);

  const planets = {
    gas_giant: createPlanet('gas_giant', 500)
  };
  Object.values(planets).forEach((p) => {
    p.visible = false;
    scene.add(p);
  });

  // Asteroid field around combat arena
  const asteroids = [];
  for (let i = 0; i < 42; i++) {
    const radius = 5 + Math.random() * 13;
    const mesh = createAsteroid(radius);

    const dist = 180 + Math.random() * 480;
    const angle = Math.random() * Math.PI * 2;
    const y = (Math.random() - 0.5) * 260;

    mesh.position.set(Math.cos(angle) * dist, y, Math.sin(angle) * dist);
    mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);

    scene.add(mesh);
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

  // Texture cache + random non-repeating shuffle-bag across all 13 backgrounds
  const texLoader = new THREE.TextureLoader();
  const texCache = new Map();
  const resolvedTextures = new Map();
  let settledCount = 0;
  let remainingPool = [];
  let lastThemeIdx = -1;
  let activeThemeIdx = 0;
  let queuedThemeIdx = -1;
  let activeLoadToken = 0;
  let currentBackdropYaw = 0;

  function loadBackdropTexture(imagePath) {
    if (texCache.has(imagePath)) return texCache.get(imagePath);
    const promise = new Promise((resolve) => {
      texLoader.load(
        imagePath,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.needsUpdate = true;
          if (renderer && typeof renderer.initTexture === 'function') {
            renderer.initTexture(tex);
          }
          resolvedTextures.set(imagePath, tex);
          settledCount += 1;
          resolve(tex);
        },
        undefined,
        () => {
          settledCount += 1;
          resolve(null);
        }
      );
    });
    texCache.set(imagePath, promise);
    return promise;
  }

  function refillPool() {
    remainingPool = SECTOR_THEMES.map((_, idx) => idx);
    for (let i = remainingPool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [remainingPool[i], remainingPool[j]] = [remainingPool[j], remainingPool[i]];
    }
    // Never repeat the exact same sector back-to-back across reshuffles
    if (remainingPool.length > 1 && remainingPool[remainingPool.length - 1] === lastThemeIdx) {
      const swapIdx = Math.floor(Math.random() * (remainingPool.length - 1));
      const lastPos = remainingPool.length - 1;
      [remainingPool[lastPos], remainingPool[swapIdx]] = [remainingPool[swapIdx], remainingPool[lastPos]];
    }
  }

  function drawRandomThemeIdx() {
    if (remainingPool.length === 0) refillPool();
    const idx = remainingPool.pop();
    lastThemeIdx = idx;
    return idx;
  }

  // Prime first queued sector & preload
  queuedThemeIdx = drawRandomThemeIdx();
  loadBackdropTexture(SECTOR_THEMES[queuedThemeIdx].image);

  function applyTheme(theme, shipYaw = 0, shipPos = new THREE.Vector3(0, 0, 120), waveNum = 1) {
    scene.background.setHex(theme.bg);
    scene.fog.color.setHex(theme.bg);
    sun.color.setHex(theme.sunColor);
    rimLight.color.setHex(theme.rimColor);

    const bdUniforms = backdropDome.material.uniforms;
    bdUniforms.uBgColor.value.setHex(theme.bg);
    bdUniforms.uBrightness.value = theme.brightness ?? 0.82;
    currentBackdropYaw = shipYaw;
    backdropDome.rotation.set(0, shipYaw, 0);

    const nebUniforms = nebulaDome.material.uniforms;
    nebUniforms.uColorA.value.setHex(theme.nebulaA);
    nebUniforms.uColorB.value.setHex(theme.nebulaB);
    nebUniforms.uColorC.value.setHex(theme.nebulaC);
    nebulaDome.rotation.y = shipYaw + Math.PI;

    const token = ++activeLoadToken;
    if (resolvedTextures.has(theme.image)) {
      bdUniforms.uMap.value = resolvedTextures.get(theme.image);
      bdUniforms.uHasMap.value = 1.0;
    } else {
      bdUniforms.uHasMap.value = 0.0;
      loadBackdropTexture(theme.image).then((tex) => {
        if (token !== activeLoadToken || !tex) return;
        bdUniforms.uMap.value = tex;
        bdUniforms.uHasMap.value = 1.0;
      });
    }

    // Scatter asteroids away from ship's forward exit corridor & give drift from Wave 3+
    const driftSpeed = waveNum <= 2 ? 0 : Math.min(14, (waveNum - 2) * 3.0);
    const fwdX = -Math.sin(shipYaw);
    const fwdZ = -Math.cos(shipYaw);
    for (const ast of asteroids) {
      ast.destroyed = false;
      ast.mesh.visible = true;
      ast.mesh.material.color.setHex(theme.asteroidColor);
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
   * Switches to the next random painted background sector and preloads the following one.
   */
  function setSector(waveNum, shipYaw = 0, shipPos = new THREE.Vector3(0, 0, 120)) {
    activeThemeIdx = queuedThemeIdx >= 0 ? queuedThemeIdx : drawRandomThemeIdx();
    queuedThemeIdx = drawRandomThemeIdx();

    const theme = SECTOR_THEMES[activeThemeIdx];
    const nextTheme = SECTOR_THEMES[queuedThemeIdx];
    loadBackdropTexture(nextTheme.image);

    return applyTheme(theme, shipYaw, shipPos, waveNum);
  }

  function setWarpFade(alpha) {
    const clamped = Math.max(0, Math.min(1, alpha));
    backdropDome.material.uniforms.uFade.value = clamped;
    nebulaDome.material.uniforms.uIntensity.value = 0.16 * clamped;
  }

  // Show a painted backdrop immediately on initial menu load and preload all 13 assets
  setSector(1, 0);
  const preloadAllPromise = Promise.all(SECTOR_THEMES.map((t) => loadBackdropTexture(t.image)));

  return {
    stars,
    deepSpaceGroup,
    backdropDome,
    nebulaDome,
    galaxyMeshes,
    deathStar,
    deathStarGroup,
    starDestroyers: [isd1, isd2],
    planets,
    asteroids,
    setSector,
    setWarpFade,
    preloadAllBackdrops: () => preloadAllPromise,
    areAllBackdropsReady: () => settledCount >= SECTOR_THEMES.length,
    isCurrentBackdropReady: () => {
      const img = SECTOR_THEMES[activeThemeIdx].image;
      return resolvedTextures.has(img) && backdropDome.material.uniforms.uHasMap.value > 0.5;
    },
    getLoadedBackdropCount: () => resolvedTextures.size,
    getThemeCount: () => SECTOR_THEMES.length,
    getBackdropYaw: () => currentBackdropYaw,
    getCurrentSectorName: () => SECTOR_THEMES[activeThemeIdx].name,
    getActiveBody: () => null
  };
}
