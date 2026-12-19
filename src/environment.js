import * as THREE from 'three';
import {
  createDeathStar,
  createStarDestroyer,
  createAsteroid,
  createPlanet,
  createSpiralGalaxy,
  createNebulaDome,
  createDistantStar
} from './models.js';

const SECTOR_THEMES = [
  {
    name: 'DEATH STAR SECTOR',
    type: 'deathstar',
    bg: 0x02040a,
    sunColor: 0xfff5e0,
    rimColor: 0x3888ff,
    asteroidColor: 0x5c5752
  },
  {
    name: 'BESPIN GAS GIANT',
    type: 'gas_giant',
    bg: 0x0a0507,
    sunColor: 0xffd7a8,
    rimColor: 0xff7b38,
    asteroidColor: 0x735b4c
  },
  {
    name: 'MUSTAFAR VOLCANIC SYSTEM',
    type: 'volcanic',
    bg: 0x0e0304,
    sunColor: 0xff9e66,
    rimColor: 0xff3311,
    asteroidColor: 0x3d2825
  },
  {
    name: 'HOTH ICE SECTOR',
    type: 'ice',
    bg: 0x020814,
    sunColor: 0xe6f8ff,
    rimColor: 0x44bbff,
    asteroidColor: 0x6f8ca6
  },
  {
    name: 'CORUSCANT CORE',
    type: 'city',
    bg: 0x050312,
    sunColor: 0xffe4b5,
    rimColor: 0x7766ff,
    asteroidColor: 0x4f566b
  },
  {
    name: 'SCARIF OCEANIC SECTOR',
    type: 'ocean',
    bg: 0x020a0d,
    sunColor: 0xfff6d6,
    rimColor: 0x22d3aa,
    asteroidColor: 0x536658
  }
];

/**
 * Sets up the Star Wars orbital battlefield with deep-space galaxies, nebulae,
 * distant stars, and per-stage planetary scenery.
 */
export function buildSpaceEnvironment(scene) {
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
    sizeAttenuation: true
  });
  const stars = new THREE.Points(starGeo, starMat);
  scene.add(stars);

  // Deep-space astronomical objects placed far in the background with subtle brightness
  const deepSpaceGroup = new THREE.Group();

  const galaxies = [
    { core: '#ffe8b8', arm: '#66b8ff', size: 280, pos: [-6200, 2400, -7200], rot: [0.55, 0.3, 0.2] },
    { core: '#ffd0ec', arm: '#b366ff', size: 240, pos: [6800, -1900, -6100], rot: [-0.45, -0.6, 0.35] },
    { core: '#fff2cc', arm: '#ff944d', size: 260, pos: [1800, 3600, 7100], rot: [0.85, 0.15, -0.4] }
  ];
  const galaxyMeshes = galaxies.map((g) => {
    const mesh = createSpiralGalaxy(g.core, g.arm, g.size);
    mesh.position.set(...g.pos);
    mesh.rotation.set(...g.rot);
    deepSpaceGroup.add(mesh);
    return mesh;
  });

  // Seamless 360-degree domain-warped FBM nebula sky-dome (zero square borders)
  const nebulaDome = createNebulaDome(8200);
  deepSpaceGroup.add(nebulaDome);

  // Distant primary sun & binary blue giant star
  const primarySun = createDistantStar('#fff4cc', 760);
  primarySun.position.set(4800, 3600, 3000);
  deepSpaceGroup.add(primarySun);

  const companionStar = createDistantStar('#77ccff', 420);
  companionStar.position.set(4350, 3200, 3250);
  deepSpaceGroup.add(companionStar);

  const redSupergiant = createDistantStar('#ff7744', 500);
  redSupergiant.position.set(-5100, -1600, 3100);
  deepSpaceGroup.add(redSupergiant);

  // Far background exoplanet silhouettes
  const farMoon1 = new THREE.Mesh(
    new THREE.SphereGeometry(180, 24, 18),
    new THREE.MeshStandardMaterial({ color: 0x3b4454, roughness: 0.92 })
  );
  farMoon1.position.set(-4400, -1200, -3600);
  deepSpaceGroup.add(farMoon1);

  const farMoon2 = new THREE.Mesh(
    new THREE.SphereGeometry(145, 24, 18),
    new THREE.MeshStandardMaterial({ color: 0x54443a, roughness: 0.92 })
  );
  farMoon2.position.set(4500, 1100, 3500);
  deepSpaceGroup.add(farMoon2);

  scene.add(deepSpaceGroup);

  // Stage 1: Death Star & Star Destroyers group
  const deathStarGroup = new THREE.Group();
  const deathStar = createDeathStar();
  deathStar.position.set(780, 310, -1350);
  deathStar.rotation.y = -0.55;
  deathStar.rotation.z = 0.14;
  deathStarGroup.add(deathStar);

  const isd1 = createStarDestroyer();
  isd1.position.set(-280, 65, -520);
  isd1.rotation.set(0.08, 0.45, -0.05);
  isd1.scale.setScalar(1.35);
  deathStarGroup.add(isd1);

  const isd2 = createStarDestroyer();
  isd2.position.set(410, -90, -760);
  isd2.rotation.set(-0.06, -0.35, 0.08);
  isd2.scale.setScalar(1.05);
  deathStarGroup.add(isd2);
  scene.add(deathStarGroup);

  // Pre-build planetary backdrops for stages 2+
  const planets = {
    gas_giant: createPlanet('gas_giant', 500),
    volcanic: createPlanet('volcanic', 460),
    ice: createPlanet('ice', 470),
    city: createPlanet('city', 480),
    ocean: createPlanet('ocean', 470)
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

  let activeBody = deathStar;

  /**
   * Switches backdrop scenery for the wave, keeping the forward flight path clear open space.
   */
  function setSector(waveNum, shipYaw = 0, shipPos = new THREE.Vector3(0, 0, 120)) {
    const themeIdx = waveNum <= 1 ? 0 : 1 + ((waveNum - 2) % (SECTOR_THEMES.length - 1));
    const theme = SECTOR_THEMES[themeIdx];

    scene.background.setHex(theme.bg);
    scene.fog.color.setHex(theme.bg);
    sun.color.setHex(theme.sunColor);
    rimLight.color.setHex(theme.rimColor);

    deathStarGroup.visible = false;
    Object.values(planets).forEach((p) => {
      p.visible = false;
    });

    if (theme.type === 'deathstar') {
      deathStarGroup.visible = true;
      activeBody = deathStar;
    } else {
      const planet = planets[theme.type];
      planet.visible = true;

      // Place planet off to the diagonal flank (~35 deg left or right) so forward space stays open
      const side = Math.random() < 0.5 ? -1 : 1;
      const vistaAngle = shipYaw + side * (0.55 + Math.random() * 0.25);
      const dist = 1520 + Math.random() * 280;
      planet.position.set(
        shipPos.x - Math.sin(vistaAngle) * dist,
        shipPos.y + 130 + (Math.random() - 0.5) * 240,
        shipPos.z - Math.cos(vistaAngle) * dist
      );
      planet.rotation.y = Math.random() * Math.PI * 2;
      planet.rotation.z = (Math.random() - 0.5) * 0.35;
      activeBody = planet;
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

  return {
    stars,
    deepSpaceGroup,
    galaxyMeshes,
    deathStar,
    deathStarGroup,
    starDestroyers: [isd1, isd2],
    planets,
    asteroids,
    setSector,
    getActiveBody: () => activeBody
  };
}
