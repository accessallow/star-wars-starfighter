import * as THREE from 'three';

/**
 * Shared materials cache for performance.
 */
const MAT = {
  xwingHull: new THREE.MeshStandardMaterial({ color: 0xe6e9ef, roughness: 0.42, metalness: 0.28 }),
  xwingGrey: new THREE.MeshStandardMaterial({ color: 0x7c8594, roughness: 0.5, metalness: 0.4 }),
  rebelRed: new THREE.MeshStandardMaterial({ color: 0xc92828, roughness: 0.4, metalness: 0.25 }),
  canopy: new THREE.MeshStandardMaterial({
    color: 0x182e44,
    roughness: 0.15,
    metalness: 0.85,
    emissive: 0x081828,
    emissiveIntensity: 0.5
  }),
  r2Blue: new THREE.MeshStandardMaterial({ color: 0x2066cc, roughness: 0.35, metalness: 0.5 }),
  engineGlow: new THREE.MeshBasicMaterial({ color: 0xff7722 }),

  tieHull: new THREE.MeshStandardMaterial({
    color: 0xc2ccd9,
    roughness: 0.34,
    metalness: 0.45,
    emissive: 0x26303d,
    emissiveIntensity: 0.38
  }),
  tieDark: new THREE.MeshStandardMaterial({
    color: 0x8290a3,
    roughness: 0.42,
    metalness: 0.48,
    emissive: 0x161c26,
    emissiveIntensity: 0.25
  }),
  tieSolar: new THREE.MeshStandardMaterial({
    color: 0x2d3f59,
    roughness: 0.28,
    metalness: 0.55,
    emissive: 0x0d192b,
    emissiveIntensity: 0.35
  }),
  tieGlass: new THREE.MeshStandardMaterial({
    color: 0x1c2838,
    roughness: 0.15,
    metalness: 0.85,
    emissive: 0x330d0d,
    emissiveIntensity: 0.55
  }),
  tieRedGlow: new THREE.MeshBasicMaterial({ color: 0xff3232 }),
  vaderTrim: new THREE.MeshStandardMaterial({
    color: 0xe63b2e,
    roughness: 0.3,
    metalness: 0.45,
    emissive: 0x66110c,
    emissiveIntensity: 0.45
  }),

  isdHull: new THREE.MeshStandardMaterial({ color: 0x9aa3b0, roughness: 0.55, metalness: 0.4 }),
  isdDark: new THREE.MeshStandardMaterial({ color: 0x454d59, roughness: 0.6, metalness: 0.5 }),
  isdEngine: new THREE.MeshBasicMaterial({ color: 0x55ccff })
};

/**
 * Builds the player's T-65 X-Wing Starfighter.
 * Forward direction is -Z.
 */
export function createXWing() {
  const root = new THREE.Group();

  // Main fuselage (tapered nose to rear)
  const noseGeo = new THREE.ConeGeometry(0.58, 5.2, 6);
  noseGeo.rotateX(-Math.PI / 2);
  const nose = new THREE.Mesh(noseGeo, MAT.xwingHull);
  nose.position.set(0, 0, -2.1);
  root.add(nose);

  const bodyGeo = new THREE.BoxGeometry(1.08, 0.85, 3.8);
  const body = new THREE.Mesh(bodyGeo, MAT.xwingHull);
  body.position.set(0, -0.02, 1.3);
  root.add(body);

  // Red Squadron nose stripes
  const stripeGeo = new THREE.BoxGeometry(0.22, 0.2, 2.8);
  const stripe = new THREE.Mesh(stripeGeo, MAT.rebelRed);
  stripe.position.set(0, 0.35, -0.6);
  root.add(stripe);

  // Cockpit canopy
  const canopyGeo = new THREE.BoxGeometry(0.76, 0.5, 1.85);
  const canopy = new THREE.Mesh(canopyGeo, MAT.canopy);
  canopy.position.set(0, 0.54, 0.15);
  canopy.rotation.x = 0.12;
  root.add(canopy);

  // Astromech droid (R2 unit) behind cockpit
  const r2Dome = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), MAT.r2Blue);
  r2Dome.position.set(0, 0.56, 1.55);
  root.add(r2Dome);

  // 4 S-Foils (top-left, top-right, bottom-left, bottom-right)
  const wings = [];
  const engineFlames = [];
  const muzzleOffsets = [];
  const boostGlowItems = [];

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

  const addBlueGlow = (parentMesh, geo, scaleMult = 1.12) => {
    const outline = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 18), outlineLineMat);
    outline.scale.setScalar(1.03);
    outline.visible = false;
    parentMesh.add(outline);
    boostGlowItems.push(outline);

    const aura = new THREE.Mesh(geo, auraShellMat);
    aura.scale.setScalar(scaleMult);
    aura.visible = false;
    parentMesh.add(aura);
    boostGlowItems.push(aura);
  };

  addBlueGlow(nose, noseGeo, 1.15);
  addBlueGlow(body, bodyGeo, 1.13);

  const boostLight = new THREE.PointLight(0x44d8ff, 8, 22);
  boostLight.position.set(0, 0.5, 0);
  boostLight.visible = false;
  root.add(boostLight);
  boostGlowItems.push(boostLight);

  const wingConfigs = [
    { sx: 1, sy: 1, angle: 0.27 },
    { sx: -1, sy: 1, angle: -0.27 },
    { sx: 1, sy: -1, angle: -0.27 },
    { sx: -1, sy: -1, angle: 0.27 }
  ];

  wingConfigs.forEach((cfg) => {
    const pivot = new THREE.Group();
    pivot.position.set(cfg.sx * 0.45, cfg.sy * 0.15, 1.75);
    pivot.rotation.z = cfg.angle;

    // Wing blade
    const wingGeo = new THREE.BoxGeometry(3.4, 0.1, 1.45);
    const wing = new THREE.Mesh(wingGeo, MAT.xwingHull);
    wing.position.set(cfg.sx * 1.7, 0, 0);
    pivot.add(wing);
    addBlueGlow(wing, wingGeo, 1.12);

    // Wing stripe
    const wStripe = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.35), MAT.rebelRed);
    wStripe.position.set(cfg.sx * 2.1, 0, -0.25);
    pivot.add(wStripe);

    // Engine intake nacelle near wing root
    const nacGeo = new THREE.CylinderGeometry(0.32, 0.35, 2.2, 12);
    nacGeo.rotateX(Math.PI / 2);
    const nacelle = new THREE.Mesh(nacGeo, MAT.xwingGrey);
    nacelle.position.set(cfg.sx * 0.62, cfg.sy * 0.1, 0.25);
    pivot.add(nacelle);

    // Engine glow cone
    const flameGeo = new THREE.ConeGeometry(0.25, 1.4, 10);
    flameGeo.rotateX(Math.PI / 2);
    const flame = new THREE.Mesh(flameGeo, MAT.engineGlow);
    flame.position.set(cfg.sx * 0.62, cfg.sy * 0.1, 1.95);
    pivot.add(flame);
    engineFlames.push(flame);

    // Wingtip laser cannon
    const cannonGeo = new THREE.CylinderGeometry(0.07, 0.11, 3.6, 8);
    cannonGeo.rotateX(Math.PI / 2);
    const cannon = new THREE.Mesh(cannonGeo, MAT.xwingGrey);
    cannon.position.set(cfg.sx * 3.35, 0, -1.45);
    pivot.add(cannon);
    addBlueGlow(cannon, cannonGeo, 1.28);

    // Tip marker for muzzle world position calculation (clearly ahead of wing & cockpit)
    const muzzle = new THREE.Object3D();
    muzzle.position.set(cfg.sx * 3.35, 0, -3.3);
    pivot.add(muzzle);
    muzzleOffsets.push(muzzle);

    root.add(pivot);
    wings.push(pivot);
  });

  root.userData = {
    wings,
    engineFlames,
    muzzleOffsets,
    setLaserBoostGlow(active, pulse = 1) {
      for (const item of boostGlowItems) {
        item.visible = active;
      }
      if (active) {
        outlineLineMat.opacity = 0.78 + Math.sin(pulse * 12) * 0.2;
        auraShellMat.opacity = 0.2 + Math.sin(pulse * 12) * 0.08;
      }
    }
  };

  return root;
}

/**
 * Builds an Imperial TIE-series starfighter.
 * Variants: 'fighter', 'interceptor', 'bomber', 'vader'
 */
export function createTieShip(variant = 'fighter') {
  const root = new THREE.Group();
  const muzzleOffsets = [];

  if (variant === 'bomber') {
    // Twin hull pods
    const podLeft = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 12), MAT.tieHull);
    podLeft.scale.set(0.95, 0.95, 1.5);
    podLeft.position.set(-0.95, 0, 0);
    root.add(podLeft);

    const podRight = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 12), MAT.tieHull);
    podRight.scale.set(0.95, 0.95, 1.5);
    podRight.position.set(0.95, 0, 0);
    root.add(podRight);

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, 0.8), MAT.tieDark);
    root.add(bridge);

    const viewport = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.25, 8), MAT.tieGlass);
    viewport.rotateX(Math.PI / 2);
    viewport.position.set(0.95, 0, -1.35);
    root.add(viewport);

    // Silvery collar + red Imperial cockpit & rear engine lighting
    const vpRim = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.05, 6, 12), MAT.tieRedGlow);
    vpRim.position.set(0.95, 0, -1.38);
    root.add(vpRim);

    [-0.95, 0.95].forEach((px) => {
      const thruster = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), MAT.tieRedGlow);
      thruster.position.set(px, 0, 1.42);
      root.add(thruster);
    });

    // Bent solar wings
    [-1, 1].forEach((side) => {
      const wingGroup = createBentTieWing(side, 4.4, 3.8);
      wingGroup.position.set(side * 2.55, 0, 0);
      root.add(wingGroup);
    });

    const m1 = new THREE.Object3D();
    m1.position.set(0.95, -0.4, -1.6);
    root.add(m1);
    muzzleOffsets.push(m1);
  } else {
    // Standard central spherical cockpit pod
    const pod = new THREE.Mesh(new THREE.SphereGeometry(1.05, 16, 14), MAT.tieHull);
    root.add(pod);

    const viewport = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.22, 8), MAT.tieGlass);
    viewport.rotateX(Math.PI / 2);
    viewport.position.set(0, 0, -0.98);
    root.add(viewport);

    // Glowing red cockpit rim & twin-ion rear thrusters for clear visibility
    const vpRim = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.05, 6, 12), MAT.tieRedGlow);
    vpRim.position.set(0, 0, -1.0);
    root.add(vpRim);

    [-0.28, 0.28].forEach((tx) => {
      const thruster = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), MAT.tieRedGlow);
      thruster.position.set(tx, 0, 1.04);
      root.add(thruster);
    });

    // Silvery wing pylons with red pylon stripes
    const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 4.6, 8), MAT.tieHull);
    pylon.rotateZ(Math.PI / 2);
    root.add(pylon);

    const pylonAccent = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.1, 0.12), MAT.tieRedGlow);
    pylonAccent.position.set(0, 0.26, 0);
    root.add(pylonAccent);

    if (variant === 'interceptor') {
      // Swept-back dagger wings
      [-1, 1].forEach((side) => {
        const wingGroup = createInterceptorWing(side);
        wingGroup.position.set(side * 2.35, 0, 0);
        root.add(wingGroup);

        [-1.35, 1.35].forEach((wy) => {
          const m = new THREE.Object3D();
          m.position.set(side * 2.45, wy, -2.5);
          root.add(m);
          muzzleOffsets.push(m);
        });
      });
    } else if (variant === 'vader') {
      // Darth Vader's TIE Advanced x1
      const rearHull = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.0, 2.2), MAT.tieDark);
      rearHull.position.set(0, 0, 1.0);
      root.add(rearHull);

      [-1, 1].forEach((side) => {
        const wingGroup = createBentTieWing(side, 4.6, 4.0, true);
        wingGroup.position.set(side * 2.45, 0, 0);
        root.add(wingGroup);
      });

      [-0.45, 0.45].forEach((x) => {
        const m = new THREE.Object3D();
        m.position.set(x, -0.45, -1.2);
        root.add(m);
        muzzleOffsets.push(m);
      });
    } else {
      // Classic TIE/ln Fighter hexagonal solar wings
      [-1, 1].forEach((side) => {
        const wingGroup = createHexTieWing();
        wingGroup.position.set(side * 2.35, 0, 0);
        root.add(wingGroup);
      });

      [-0.35, 0.35].forEach((x) => {
        const m = new THREE.Object3D();
        m.position.set(x, -0.42, -1.15);
        root.add(m);
        muzzleOffsets.push(m);
      });
    }
  }

  root.userData = { muzzleOffsets, variant };
  return root;
}

function createHexTieWing() {
  const g = new THREE.Group();
  const panelGeo = new THREE.CylinderGeometry(2.35, 2.35, 0.12, 6);
  panelGeo.rotateZ(Math.PI / 2);
  const panel = new THREE.Mesh(panelGeo, MAT.tieSolar);
  g.add(panel);

  // Structural struts
  for (let i = 0; i < 3; i++) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.18, 4.4, 0.2), MAT.tieHull);
    strut.rotation.x = (i * Math.PI) / 3;
    g.add(strut);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.3, 8), MAT.tieHull);
  hub.rotateZ(Math.PI / 2);
  g.add(hub);

  // Silvery outer rim ring & glowing red center beacon
  const hexRim = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.08, 6, 6), MAT.tieHull);
  hexRim.rotateY(Math.PI / 2);
  g.add(hexRim);

  const redHub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.36, 8), MAT.tieRedGlow);
  redHub.rotateZ(Math.PI / 2);
  g.add(redHub);
  return g;
}

function createInterceptorWing(side) {
  const g = new THREE.Group();
  const upper = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.85, 3.8), MAT.tieSolar);
  upper.position.set(side * -0.25, 1.0, -0.3);
  upper.rotation.z = side * -0.38;
  g.add(upper);

  const upperTrim = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 3.85), MAT.tieHull);
  upperTrim.position.set(side * -0.58, 1.68, -0.3);
  upperTrim.rotation.z = side * -0.38;
  g.add(upperTrim);

  const lower = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.85, 3.8), MAT.tieSolar);
  lower.position.set(side * -0.25, -1.0, -0.3);
  lower.rotation.z = side * 0.38;
  g.add(lower);

  const lowerTrim = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 3.85), MAT.tieHull);
  lowerTrim.position.set(side * -0.58, -1.68, -0.3);
  lowerTrim.rotation.z = side * 0.38;
  g.add(lowerTrim);

  const mid = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 3.2), MAT.tieHull);
  mid.position.set(0, 0, 0);
  g.add(mid);

  const redStrip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 2.4), MAT.tieRedGlow);
  redStrip.position.set(0, 0, 0.1);
  g.add(redStrip);
  return g;
}

function createBentTieWing(side, h, d, isVader = false) {
  const g = new THREE.Group();
  const trimMat = isVader ? MAT.vaderTrim : MAT.tieHull;

  const mid = new THREE.Mesh(new THREE.BoxGeometry(0.16, h * 0.45, d), MAT.tieSolar);
  g.add(mid);

  const top = new THREE.Mesh(new THREE.BoxGeometry(0.14, h * 0.38, d * 0.88), MAT.tieSolar);
  top.position.set(side * -0.45, h * 0.34, 0);
  top.rotation.z = side * 0.45;
  g.add(top);

  const bot = new THREE.Mesh(new THREE.BoxGeometry(0.14, h * 0.38, d * 0.88), MAT.tieSolar);
  bot.position.set(side * -0.45, -h * 0.34, 0);
  bot.rotation.z = side * -0.45;
  g.add(bot);

  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, d), trimMat);
  g.add(spine);

  const topEdge = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, d * 0.9), MAT.tieHull);
  topEdge.position.set(side * -0.78, h * 0.56, 0);
  g.add(topEdge);

  const botEdge = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, d * 0.9), MAT.tieHull);
  botEdge.position.set(side * -0.78, -h * 0.56, 0);
  g.add(botEdge);

  const redLight = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, d * 0.65), MAT.tieRedGlow);
  g.add(redLight);
  return g;
}

/**
 * Builds an Imperial Star Destroyer capital ship for the battlefield backdrop.
 */
export function createStarDestroyer() {
  const root = new THREE.Group();

  // Main wedge hull
  const shape = new THREE.Shape();
  shape.moveTo(0, -110);
  shape.lineTo(52, 75);
  shape.lineTo(-52, 75);
  shape.closePath();

  const extrudeSettings = {
    steps: 1,
    depth: 14,
    bevelEnabled: true,
    bevelThickness: 4,
    bevelSize: 4,
    bevelSegments: 2
  };

  const hullGeo = new THREE.ExtrudeGeometry(shape, extrudeSettings);
  hullGeo.rotateX(Math.PI / 2);
  const hull = new THREE.Mesh(hullGeo, MAT.isdHull);
  hull.position.y = 7;
  root.add(hull);

  // Upper superstructure tiers
  const tier1 = new THREE.Mesh(new THREE.BoxGeometry(42, 10, 62), MAT.isdHull);
  tier1.position.set(0, 12, 34);
  root.add(tier1);

  const tier2 = new THREE.Mesh(new THREE.BoxGeometry(26, 8, 36), MAT.isdDark);
  tier2.position.set(0, 19, 44);
  root.add(tier2);

  // Bridge neck & command tower
  const neck = new THREE.Mesh(new THREE.BoxGeometry(8, 16, 10), MAT.isdDark);
  neck.position.set(0, 29, 52);
  root.add(neck);

  const bridge = new THREE.Mesh(new THREE.BoxGeometry(28, 7, 11), MAT.isdHull);
  bridge.position.set(0, 38, 52);
  root.add(bridge);

  // Twin deflector shield domes
  [-8.5, 8.5].forEach((x) => {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(3.4, 12, 10), MAT.isdHull);
    dome.position.set(x, 43, 52);
    root.add(dome);
  });

  // Main rear sublight engines
  [-18, 0, 18].forEach((x) => {
    const thruster = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 6.2, 6, 14), MAT.isdEngine);
    thruster.rotateX(Math.PI / 2);
    thruster.position.set(x, 3, 81);
    root.add(thruster);
  });

  return root;
}

/**
 * Creates a colossal Death Star battlestation using a procedural canvas texture.
 */
export function createDeathStar() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#5f6773';
  ctx.fillRect(0, 0, 1024, 512);

  // Surface metallic plating
  for (let i = 0; i < 650; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 512;
    const w = 12 + Math.random() * 38;
    const h = 6 + Math.random() * 18;
    const shade = 75 + Math.floor(Math.random() * 48);
    ctx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 10})`;
    ctx.fillRect(x, y, w, h);
  }

  // Equatorial trench
  ctx.fillStyle = '#1f242c';
  ctx.fillRect(0, 244, 1024, 24);
  ctx.fillStyle = '#333a45';
  ctx.fillRect(0, 248, 1024, 16);

  // Superlaser concave dish look
  const dishX = 360;
  const dishY = 170;
  const grad = ctx.createRadialGradient(dishX, dishY, 8, dishX, dishY, 74);
  grad.addColorStop(0, '#2a303a');
  grad.addColorStop(0.65, '#464e5a');
  grad.addColorStop(0.95, '#727b88');
  grad.addColorStop(1, '#2a303a');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(dishX, dishY, 74, 0, Math.PI * 2);
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  const geo = new THREE.SphereGeometry(420, 48, 36);
  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.85,
    metalness: 0.25
  });
  const mesh = new THREE.Mesh(geo, mat);
  return mesh;
}

/**
 * Creates a jagged low-poly asteroid.
 */
export function createAsteroid(radius = 8) {
  const geo = new THREE.IcosahedronGeometry(radius, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const noise = 0.78 + Math.sin(vx * 0.7 + vy * 1.1) * 0.16 + Math.cos(vz * 0.9) * 0.14;
    pos.setXYZ(i, vx * noise, vy * noise, vz * noise);
  }
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: 0x5c5752,
    roughness: 0.92,
    metalness: 0.08,
    flatShading: true
  });
  return new THREE.Mesh(geo, mat);
}

/**
 * Creates a collectible glowing power-up orb ('shield', 'torpedo', or 'laser').
 * Each type has a distinct 3D silhouette.
 */
export function createPowerupMesh(type) {
  const group = new THREE.Group();

  if (type === 'laser') {
    // Distinct Twin-Gyro Kyber Crystal Spire in electric blue-white
    const spireGeo = new THREE.ConeGeometry(1.15, 3.4, 6);
    const topCone = new THREE.Mesh(spireGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    topCone.position.y = 1.7;
    group.add(topCone);

    const botCone = new THREE.Mesh(spireGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    botCone.rotation.x = Math.PI;
    botCone.position.y = -1.7;
    group.add(botCone);

    const auraCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(2.0, 0),
      new THREE.MeshBasicMaterial({
        color: 0x44d8ff,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    group.add(auraCore);

    const gyro1 = new THREE.Mesh(
      new THREE.TorusGeometry(3.8, 0.24, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0x38c8ff })
    );
    gyro1.rotation.x = Math.PI * 0.35;
    group.add(gyro1);

    const gyro2 = new THREE.Mesh(
      new THREE.TorusGeometry(4.5, 0.16, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0xe6fbff })
    );
    gyro2.rotation.y = Math.PI * 0.45;
    group.add(gyro2);

    const glowLight = new THREE.PointLight(0x44ddff, 14, 55);
    group.add(glowLight);

    group.userData = { isLaserBoost: true, gyro1, gyro2 };
    return group;
  }

  const isShield = type === 'shield';
  const coreGeo = isShield
    ? new THREE.SphereGeometry(1.85, 14, 12)
    : new THREE.OctahedronGeometry(2.1, 0);
  const coreColor = isShield ? 0x3ee6ff : 0xff4dff;

  const core = new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({ color: coreColor }));
  group.add(core);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(3.2, 0.22, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  group.add(ring);

  return group;
}

/**
 * Creates a procedural Star Wars planet with 2048x1024 textures, bump maps,
 * atmospheric Fresnel halo, concentric planetary rings, and cratered moons.
 * Themes: 'gas_giant' | 'volcanic' | 'ice' | 'city' | 'ocean'
 */
export function createPlanet(theme = 'gas_giant', radius = 440) {
  const group = new THREE.Group();

  const W = 2048;
  const H = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = W;
  bumpCanvas.height = H;
  const bCtx = bumpCanvas.getContext('2d');
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, W, H);

  let emissiveCanvas = null;
  let emissiveIntensity = 0;
  let bumpScale = 6;
  let ringColors = null;
  let atmoColor = new THREE.Color(0x66ccff);
  let moonColor = 0xb8c0cc;
  let moonCount = 1;

  if (theme === 'gas_giant') {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0.0, '#623018');
    grad.addColorStop(0.14, '#b86230');
    grad.addColorStop(0.28, '#eab06e');
    grad.addColorStop(0.42, '#9e4b22');
    grad.addColorStop(0.55, '#f2c891');
    grad.addColorStop(0.7, '#c7723e');
    grad.addColorStop(0.84, '#8a4220');
    grad.addColorStop(1.0, '#4f2412');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Wavy atmospheric bands & turbulent eddies
    for (let i = 0; i < 160; i++) {
      const y = Math.random() * H;
      const h = 4 + Math.random() * 28;
      ctx.fillStyle =
        i % 3 === 0
          ? 'rgba(255, 232, 195, 0.16)'
          : i % 3 === 1
            ? 'rgba(85, 34, 14, 0.18)'
            : 'rgba(235, 145, 78, 0.14)';
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= W; x += 128) {
        ctx.lineTo(x, y + Math.sin(x * 0.008 + i) * 10);
      }
      ctx.lineTo(W, y + h);
      ctx.lineTo(0, y + h);
      ctx.closePath();
      ctx.fill();

      bCtx.fillStyle = i % 2 === 0 ? 'rgba(220,220,220,0.12)' : 'rgba(60,60,60,0.12)';
      bCtx.fillRect(0, y, W, h * 0.6);
    }

    // Giant storm ovals
    for (let s = 0; s < 5; s++) {
      const sx = 280 + s * 360;
      const sy = 260 + (s % 2) * 380;
      const rx = 65 + (s % 3) * 35;
      const ry = rx * 0.52;
      const sGrad = ctx.createRadialGradient(sx, sy, 4, sx, sy, rx);
      sGrad.addColorStop(0, 'rgba(255, 215, 165, 0.55)');
      sGrad.addColorStop(0.6, 'rgba(195, 85, 42, 0.38)');
      sGrad.addColorStop(1, 'rgba(120, 45, 20, 0)');
      ctx.fillStyle = sGrad;
      ctx.beginPath();
      ctx.ellipse(sx, sy, rx, ry, 0.1, 0, Math.PI * 2);
      ctx.fill();
    }

    ringColors = ['#f0d1a8', '#8f6a4b', '#d9b07e'];
    atmoColor.setHex(0xffa860);
    moonColor = 0xd2c4b4;
    bumpScale = 2.5;
    moonCount = 2;
  } else if (theme === 'volcanic') {
    ctx.fillStyle = '#191212';
    ctx.fillRect(0, 0, W, H);

    emissiveCanvas = document.createElement('canvas');
    emissiveCanvas.width = W;
    emissiveCanvas.height = H;
    const eCtx = emissiveCanvas.getContext('2d');
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, W, H);

    // Craggy basalt tectonic plates & craters
    for (let i = 0; i < 420; i++) {
      const x = Math.random() * W;
      const y = Math.random() * H;
      const r = 10 + Math.random() * 55;
      const shade = 20 + Math.floor(Math.random() * 24);
      ctx.fillStyle = `rgb(${shade + 8}, ${shade}, ${shade})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();

      bCtx.fillStyle = i % 2 === 0 ? 'rgba(240,240,240,0.22)' : 'rgba(25,25,25,0.28)';
      bCtx.beginPath();
      bCtx.arc(x, y, r, 0, Math.PI * 2);
      bCtx.fill();
    }

    // Glowing magma rivers & calderas
    for (let i = 0; i < 240; i++) {
      let x = Math.random() * W;
      let y = Math.random() * H;
      const steps = 4 + Math.floor(Math.random() * 5);
      const lw = 1.5 + Math.random() * 4.5;

      ctx.strokeStyle = '#ff4b14';
      ctx.lineWidth = lw;
      eCtx.strokeStyle = i % 3 === 0 ? '#ffcc33' : '#ff3c00';
      eCtx.lineWidth = lw * 1.15;

      ctx.beginPath();
      eCtx.beginPath();
      ctx.moveTo(x, y);
      eCtx.moveTo(x, y);
      for (let s = 0; s < steps; s++) {
        x += (Math.random() - 0.5) * 90;
        y += (Math.random() - 0.5) * 70;
        ctx.lineTo(x, y);
        eCtx.lineTo(x, y);
      }
      ctx.stroke();
      eCtx.stroke();

      bCtx.strokeStyle = '#202020';
      bCtx.lineWidth = lw * 1.4;
      bCtx.stroke();
    }

    // Molten lava lakes
    for (let l = 0; l < 18; l++) {
      const lx = Math.random() * W;
      const ly = 120 + Math.random() * (H - 240);
      const lr = 14 + Math.random() * 34;
      const lg = eCtx.createRadialGradient(lx, ly, 2, lx, ly, lr);
      lg.addColorStop(0, '#ffee66');
      lg.addColorStop(0.55, '#ff4400');
      lg.addColorStop(1, 'rgba(0,0,0,0)');
      eCtx.fillStyle = lg;
      eCtx.beginPath();
      eCtx.arc(lx, ly, lr, 0, Math.PI * 2);
      eCtx.fill();
    }

    emissiveIntensity = 1.55;
    atmoColor.setHex(0xff5522);
    moonColor = 0x5c4640;
    bumpScale = 12;
    moonCount = 1;
  } else if (theme === 'ice') {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0.0, '#f4fbff');
    grad.addColorStop(0.25, '#a8e3ff');
    grad.addColorStop(0.5, '#529ec9');
    grad.addColorStop(0.75, '#b2eaff');
    grad.addColorStop(1.0, '#f4fbff');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Glacial plates & jagged ice ridges
    for (let i = 0; i < 300; i++) {
      const x = Math.random() * W;
      const y = Math.random() * H;
      const rx = 25 + Math.random() * 110;
      const ry = 10 + Math.random() * 35;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.28)' : 'rgba(35, 95, 155, 0.22)';
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, Math.random() * Math.PI, 0, Math.PI * 2);
      ctx.fill();

      bCtx.fillStyle = i % 2 === 0 ? 'rgba(245,245,245,0.22)' : 'rgba(55,55,55,0.2)';
      bCtx.beginPath();
      bCtx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      bCtx.fill();
    }

    // Deep blue ice fissures
    for (let f = 0; f < 130; f++) {
      let x = Math.random() * W;
      let y = Math.random() * H;
      ctx.strokeStyle = 'rgba(30, 88, 145, 0.48)';
      ctx.lineWidth = 1.2 + Math.random() * 2.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 4; s++) {
        x += (Math.random() - 0.5) * 110;
        y += (Math.random() - 0.5) * 60;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    ringColors = ['#d8f6ff', '#65add6', '#a8e6ff'];
    atmoColor.setHex(0x7ad6ff);
    moonColor = 0xdaf4ff;
    bumpScale = 9;
    moonCount = 2;
  } else if (theme === 'city') {
    ctx.fillStyle = '#182030';
    ctx.fillRect(0, 0, W, H);

    emissiveCanvas = document.createElement('canvas');
    emissiveCanvas.width = W;
    emissiveCanvas.height = H;
    const eCtx = emissiveCanvas.getContext('2d');
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, W, H);

    // Megacity sectors, glowing street networks & spaceport hubs
    for (let i = 0; i < 650; i++) {
      const x = Math.random() * W;
      const y = 40 + Math.random() * (H - 80);
      const w = 14 + Math.random() * 64;
      const h = 6 + Math.random() * 24;
      const shade = 28 + Math.floor(Math.random() * 26);
      ctx.fillStyle = `rgb(${shade}, ${shade + 8}, ${shade + 22})`;
      ctx.fillRect(x, y, w, h);

      bCtx.fillStyle = `rgb(${110 + (i % 90)}, ${110 + (i % 90)}, ${110 + (i % 90)})`;
      bCtx.fillRect(x, y, w, h);

      eCtx.fillStyle = i % 5 === 0 ? '#5ce1ff' : i % 3 === 0 ? '#ffd873' : '#ff9944';
      for (let d = 0; d < 10; d++) {
        eCtx.fillRect(x + Math.random() * w, y + Math.random() * h, 2, 2);
      }
    }

    // Glowing arterial skylanes
    for (let r = 0; r < 60; r++) {
      const y = 80 + Math.random() * (H - 160);
      eCtx.strokeStyle = r % 2 === 0 ? 'rgba(255, 210, 100, 0.45)' : 'rgba(90, 220, 255, 0.4)';
      eCtx.lineWidth = 1.4;
      eCtx.beginPath();
      eCtx.moveTo(0, y);
      eCtx.lineTo(W, y + (Math.random() - 0.5) * 40);
      eCtx.stroke();
    }

    emissiveIntensity = 1.2;
    atmoColor.setHex(0x8877ff);
    moonColor = 0x9aa8bf;
    bumpScale = 7;
    moonCount = 1;
  } else {
    // 'ocean' / lush tropical archipelago world
    const oGrad = ctx.createLinearGradient(0, 0, 0, H);
    oGrad.addColorStop(0.0, '#d8f4ff');
    oGrad.addColorStop(0.1, '#0d457a');
    oGrad.addColorStop(0.5, '#125a99');
    oGrad.addColorStop(0.9, '#0d457a');
    oGrad.addColorStop(1.0, '#d8f4ff');
    ctx.fillStyle = oGrad;
    ctx.fillRect(0, 0, W, H);

    // Continents with turquoise coastal reefs & mountain bumps
    for (let i = 0; i < 95; i++) {
      const cx = Math.random() * W;
      const cy = 110 + Math.random() * (H - 220);
      const rx = 26 + Math.random() * 110;
      const ry = 18 + Math.random() * 60;
      const rot = Math.random() * Math.PI;

      // Shallow turquoise reef halo
      ctx.fillStyle = 'rgba(45, 200, 185, 0.48)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * 1.16, ry * 1.16, rot, 0, Math.PI * 2);
      ctx.fill();

      // Emerald landmass
      ctx.fillStyle = i % 3 === 0 ? '#2b8a4e' : i % 3 === 1 ? '#3ca65c' : '#528c45';
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();

      bCtx.fillStyle = 'rgba(220,220,220,0.42)';
      bCtx.beginPath();
      bCtx.ellipse(cx, cy, rx * 0.85, ry * 0.85, rot, 0, Math.PI * 2);
      bCtx.fill();
    }

    // Swirling atmospheric cloud bands
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.beginPath();
      ctx.ellipse(
        Math.random() * W,
        Math.random() * H,
        45 + Math.random() * 140,
        8 + Math.random() * 20,
        (Math.random() - 0.5) * 0.35,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    atmoColor.setHex(0x38d8c8);
    moonColor = 0x7cb088;
    bumpScale = 8;
    moonCount = 2;
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);

  const matOpts = {
    map: texture,
    bumpMap,
    bumpScale,
    roughness: 0.76,
    metalness: 0.1
  };
  if (emissiveCanvas) {
    matOpts.emissive = new THREE.Color(0xffffff);
    matOpts.emissiveMap = new THREE.CanvasTexture(emissiveCanvas);
    matOpts.emissiveIntensity = emissiveIntensity;
  }

  const planetMesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 56, 40),
    new THREE.MeshStandardMaterial(matOpts)
  );
  group.add(planetMesh);

  // Atmospheric Fresnel rim glow shell
  const atmoGeo = new THREE.SphereGeometry(radius * 1.045, 48, 32);
  const atmoMat = new THREE.ShaderMaterial({
    uniforms: {
      glowColor: { value: atmoColor }
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewPos = -mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 glowColor;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        float rim = 1.0 - max(0.0, dot(normalize(vNormal), normalize(vViewPos)));
        float intensity = pow(rim, 3.2) * 0.85;
        gl_FragColor = vec4(glowColor, intensity);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    depthWrite: false
  });
  group.add(new THREE.Mesh(atmoGeo, atmoMat));

  // Optional concentric planetary rings with radial UV mapping & Cassini-style gaps
  if (ringColors) {
    const rCanvas = document.createElement('canvas');
    rCanvas.width = 512;
    rCanvas.height = 16;
    const rCtx = rCanvas.getContext('2d');
    const rGrad = rCtx.createLinearGradient(0, 0, 512, 0);
    rGrad.addColorStop(0.0, 'rgba(0,0,0,0)');
    rGrad.addColorStop(0.15, ringColors[0]);
    rGrad.addColorStop(0.32, ringColors[1]);
    rGrad.addColorStop(0.42, 'rgba(0,0,0,0.08)'); // Ring gap
    rGrad.addColorStop(0.55, ringColors[2]);
    rGrad.addColorStop(0.78, ringColors[0]);
    rGrad.addColorStop(1.0, 'rgba(0,0,0,0)');
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(0, 0, 512, 16);

    const innerR = radius * 1.32;
    const outerR = radius * 2.18;
    const ringGeo = new THREE.RingGeometry(innerR, outerR, 72, 1);
    const pos = ringGeo.attributes.position;
    const uv = ringGeo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const dist = Math.hypot(vx, vy);
      uv.setXY(i, (dist - innerR) / (outerR - innerR), 0.5);
    }

    const ringMat = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(rCanvas),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = Math.PI * 0.42;
    ringMesh.rotation.y = 0.25;
    group.add(ringMesh);
  }

  // Textured & cratered orbiting moons
  for (let m = 0; m < moonCount; m++) {
    const mCanvas = document.createElement('canvas');
    mCanvas.width = 256;
    mCanvas.height = 128;
    const mCtx = mCanvas.getContext('2d');
    const c = new THREE.Color(moonColor);
    mCtx.fillStyle = `#${c.getHexString()}`;
    mCtx.fillRect(0, 0, 256, 128);
    for (let k = 0; k < 55; k++) {
      mCtx.fillStyle = k % 2 === 0 ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.14)';
      mCtx.beginPath();
      mCtx.arc(Math.random() * 256, Math.random() * 128, 3 + Math.random() * 12, 0, Math.PI * 2);
      mCtx.fill();
    }

    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(radius * (0.14 + m * 0.04), 24, 18),
      new THREE.MeshStandardMaterial({
        map: new THREE.CanvasTexture(mCanvas),
        roughness: 0.88
      })
    );
    const angle = m * 2.1 + 0.7;
    const orbitDist = radius * (1.75 + m * 0.55);
    moon.position.set(
      Math.cos(angle) * orbitDist,
      (m === 0 ? 1 : -1) * radius * 0.45,
      Math.sin(angle) * orbitDist * 0.5
    );
    group.add(moon);
  }

  group.userData.planetMesh = planetMesh;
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

/**
 * Creates a seamless 360-degree 3D domain-warped FBM cosmic nebula sky-dome
 * on a SphereGeometry so there are zero flat planes or square edges anywhere.
 */
export function createNebulaDome(radius = 8200) {
  const geo = new THREE.SphereGeometry(radius, 48, 32);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColorA: { value: new THREE.Color(0x124488) },
      uColorB: { value: new THREE.Color(0x7c2266) },
      uColorC: { value: new THREE.Color(0x18888a) },
      uIntensity: { value: 0.28 }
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
      varying vec3 vDir;

      vec4 permute(vec4 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
      vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

      float snoise(vec3 v) {
        const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
        const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
        vec3 i  = floor(v + dot(v, C.yyy));
        vec3 x0 = v - i + dot(i, C.xxx);
        vec3 g = step(x0.yzx, x0.xyz);
        vec3 l = 1.0 - g;
        vec3 i1 = min(g.xyz, l.zxy);
        vec3 i2 = max(g.xyz, l.zxy);
        vec3 x1 = x0 - i1 + C.xxx;
        vec3 x2 = x0 - i2 + C.yyy;
        vec3 x3 = x0 - D.yyy;
        i = mod(i, 289.0);
        vec4 p = permute(permute(permute(
                  i.z + vec4(0.0, i1.z, i2.z, 1.0))
                + i.y + vec4(0.0, i1.y, i2.y, 1.0))
                + i.x + vec4(0.0, i1.x, i2.x, 1.0));
        float n_ = 0.142857142857;
        vec3  ns = n_ * D.wyz - D.xzx;
        vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
        vec4 x_ = floor(j * ns.z);
        vec4 y_ = floor(j - 7.0 * x_);
        vec4 x = x_ * ns.x + ns.yyyy;
        vec4 y = y_ * ns.x + ns.yyyy;
        vec4 h = 1.0 - abs(x) - abs(y);
        vec4 b0 = vec4(x.xy, y.xy);
        vec4 b1 = vec4(x.zw, y.zw);
        vec4 s0 = floor(b0) * 2.0 + 1.0;
        vec4 s1 = floor(b1) * 2.0 + 1.0;
        vec4 sh = -step(h, vec4(0.0));
        vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
        vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
        vec3 p0 = vec3(a0.xy, h.x);
        vec3 p1 = vec3(a0.zw, h.y);
        vec3 p2 = vec3(a1.xy, h.z);
        vec3 p3 = vec3(a1.zw, h.w);
        vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
        p0 *= norm.x;
        p1 *= norm.y;
        p2 *= norm.z;
        p3 *= norm.w;
        vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
        m = m * m;
        return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
      }

      float fbm(vec3 p) {
        float val = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
          val += amp * snoise(p);
          p *= 2.05;
          amp *= 0.5;
        }
        return val;
      }

      void main() {
        vec3 p = normalize(vDir);

        // Domain-warped 3D FBM for organic cosmic gas filaments
        vec3 q = vec3(
          fbm(p * 1.6),
          fbm(p * 1.6 + vec3(5.2, 1.3, 2.8)),
          fbm(p * 1.6 + vec3(1.7, 9.2, 4.1))
        );
        float d = fbm(p * 2.1 + 1.8 * q);
        float cloud = smoothstep(0.05, 0.72, d * 0.5 + 0.5);
        cloud = pow(cloud, 2.2);

        // Subtle cosmic color blend along filaments
        vec3 col = mix(uColorA, uColorB, smoothstep(-0.3, 0.45, q.x));
        col = mix(col, uColorC, smoothstep(0.0, 0.6, q.y) * 0.65);

        float alpha = cloud * uIntensity;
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
 * Creates a distant blazing star/sun corona sprite.
 */
export function createDistantStar(colorHex = '#fff5cc', size = 420) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 2, 128, 128, 124);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.16, colorHex);
  g.addColorStop(0.45, colorHex + '44');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  const mat = new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(canvas),
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(size, size, 1);
  return sprite;
}
