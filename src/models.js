import * as THREE from 'three';
import { mergeStaticMeshes } from './fx.js';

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

let _xwingAssets = null;

/**
 * Generates procedural "used-universe" Rebel hull & gunmetal textures with panel seams,
 * rivets, and subtle carbon weathering so the X-Wing reads crisp in chase & menu views.
 */
function getXWingAssets() {
  if (_xwingAssets) return _xwingAssets;

  const paintPanelTexture = (baseHex, lightHex, darkHex, sootAlpha = 0.14) => {
    const size = 512;
    const diffCanvas = document.createElement('canvas');
    diffCanvas.width = size;
    diffCanvas.height = size;
    const ctx = diffCanvas.getContext('2d');

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d');

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    // Deterministic pseudo-random helper so ship patterns stay crisp & consistent
    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Armor panel tiles with subtle tonal variation
    const cols = 8;
    const rows = 8;
    const cw = size / cols;
    const ch = size / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const px = c * cw;
        const py = r * ch;
        const pick = rand();
        if (pick < 0.28) ctx.fillStyle = lightHex;
        else if (pick < 0.56) ctx.fillStyle = darkHex;
        else ctx.fillStyle = baseHex;
        ctx.fillRect(px + 1, py + 1, cw - 2, ch - 2);

        bCtx.fillStyle = pick < 0.45 ? '#8c8c8c' : '#767676';
        bCtx.fillRect(px + 2, py + 2, cw - 4, ch - 4);

        // Panel seam + bevel highlight
        ctx.strokeStyle = 'rgba(26, 32, 42, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px + 0.5, py + 0.5, cw - 1, ch - 1);

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px + 2, py + ch - 2);
        ctx.lineTo(px + 2, py + 2);
        ctx.lineTo(px + cw - 2, py + 2);
        ctx.stroke();

        bCtx.strokeStyle = '#383838';
        bCtx.lineWidth = 2;
        bCtx.strokeRect(px + 0.5, py + 0.5, cw - 1, ch - 1);

        // Corner rivets
        ctx.fillStyle = 'rgba(40, 48, 60, 0.42)';
        for (const [rx, ry] of [
          [px + 6, py + 6],
          [px + cw - 6, py + 6],
          [px + 6, py + ch - 6],
          [px + cw - 6, py + ch - 6]
        ]) {
          ctx.fillRect(rx, ry, 2, 2);
        }
      }
    }

    // Subtle Star Wars carbon-scoring & battle grime streaks
    for (let i = 0; i < 42; i++) {
      const sx = rand() * size;
      const sy = rand() * size;
      const sw = 18 + rand() * 55;
      const sh = 2 + rand() * 5;
      ctx.fillStyle = `rgba(22, 26, 34, ${sootAlpha * (0.4 + rand() * 0.6)})`;
      ctx.fillRect(sx, sy, sw, sh);
    }

    const map = new THREE.CanvasTexture(diffCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(0.55, 0.55);

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(0.55, 0.55);

    return { map, bumpMap };
  };

  const hullTex = paintPanelTexture('#dde2ea', '#e8ecf2', '#c8d0dc', 0.14);
  const gunmetalTex = paintPanelTexture('#586272', '#687385', '#424a58', 0.22);

  _xwingAssets = {
    hull: new THREE.MeshStandardMaterial({
      map: hullTex.map,
      bumpMap: hullTex.bumpMap,
      bumpScale: 0.022,
      roughness: 0.42,
      metalness: 0.34
    }),
    gunmetal: new THREE.MeshStandardMaterial({
      map: gunmetalTex.map,
      bumpMap: gunmetalTex.bumpMap,
      bumpScale: 0.026,
      roughness: 0.38,
      metalness: 0.65
    }),
    nozzle: new THREE.MeshStandardMaterial({
      color: 0x2e343f,
      roughness: 0.28,
      metalness: 0.84
    }),
    antiGlare: new THREE.MeshStandardMaterial({
      color: 0x272d38,
      roughness: 0.72,
      metalness: 0.18
    }),
    rebelRed: new THREE.MeshStandardMaterial({
      color: 0xc22a24,
      roughness: 0.45,
      metalness: 0.24
    }),
    canopyGlass: new THREE.MeshStandardMaterial({
      color: 0x102235,
      roughness: 0.08,
      metalness: 0.92,
      emissive: 0x0a223a,
      emissiveIntensity: 0.62
    }),
    cockpitGlow: new THREE.MeshBasicMaterial({ color: 0x38b8ff }),
    r2Silver: new THREE.MeshStandardMaterial({
      color: 0xd0d8e2,
      roughness: 0.26,
      metalness: 0.78
    }),
    r2Blue: new THREE.MeshStandardMaterial({
      color: 0x1e66cc,
      roughness: 0.35,
      metalness: 0.52
    }),
    r2Lens: new THREE.MeshStandardMaterial({
      color: 0x11151d,
      roughness: 0.12,
      metalness: 0.9
    }),
    turbineCore: new THREE.MeshBasicMaterial({ color: 0xffb380 })
  };

  return _xwingAssets;
}

/**
 * Builds the player's T-65 X-Wing Starfighter with sculpted fuselage chines,
 * framed canopy, R2 unit, tapered swept S-foils, stepped thruster nozzles,
 * additive plasma plumes, and KX9 laser cannons.
 * Forward direction is -Z.
 */
export function createXWing({ boostLight: withBoostLight = true } = {}) {
  const root = new THREE.Group();
  const XMAT = getXWingAssets();

  // 1. Sculpted hexagonal-chine rear/mid fuselage (ExtrudeGeometry along Z)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-0.31, 0.42);
  hullShape.lineTo(0.31, 0.42);
  hullShape.lineTo(0.58, 0.10);
  hullShape.lineTo(0.55, -0.18);
  hullShape.lineTo(0.33, -0.44);
  hullShape.lineTo(-0.33, -0.44);
  hullShape.lineTo(-0.55, -0.18);
  hullShape.lineTo(-0.58, 0.10);
  hullShape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 3.55,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.03,
    bevelSegments: 2
  });
  bodyGeo.translate(0, 0, -0.4);
  const body = new THREE.Mesh(bodyGeo, XMAT.hull);
  root.add(body);

  // Side fuselage intake chines & gunmetal service trim
  [-1, 1].forEach((sx) => {
    const chine = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 3.15), XMAT.gunmetal);
    chine.position.set(sx * 0.56, -0.04, 1.28);
    root.add(chine);
  });

  // 2. Tapered faceted nose section + sensor cone + pitot probe
  const noseGeo = new THREE.CylinderGeometry(0.13, 0.56, 4.25, 6);
  noseGeo.rotateX(-Math.PI / 2);
  noseGeo.scale(1.0, 0.78, 1.0);
  const nose = new THREE.Mesh(noseGeo, XMAT.hull);
  nose.position.set(0, -0.02, -2.52);
  root.add(nose);

  const noseTip = new THREE.Mesh(
    new THREE.ConeGeometry(0.14, 0.62, 8).rotateX(-Math.PI / 2),
    XMAT.gunmetal
  );
  noseTip.position.set(0, -0.02, -4.92);
  root.add(noseTip);

  const sensorNeedle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.024, 0.45, 6).rotateX(-Math.PI / 2),
    XMAT.nozzle
  );
  sensorNeedle.position.set(0, -0.02, -5.36);
  root.add(sensorNeedle);

  // Ventral proton torpedo launcher bays tucked beneath nose
  [-0.19, 0.19].forEach((px) => {
    const torpBay = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.095, 1.65, 8).rotateX(Math.PI / 2),
      XMAT.gunmetal
    );
    torpBay.position.set(px, -0.34, -0.75);
    root.add(torpBay);
  });

  // Red Squadron nose markings + dark anti-glare hood
  const antiGlare = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 1.15), XMAT.antiGlare);
  antiGlare.position.set(0, 0.34, -1.05);
  antiGlare.rotation.x = 0.08;
  root.add(antiGlare);

  const noseStripe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 2.25), XMAT.rebelRed);
  noseStripe.position.set(0, 0.25, -2.6);
  noseStripe.rotation.x = 0.09;
  root.add(noseStripe);

  [-1, 1].forEach((sx) => {
    const cheekStripe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 1.55), XMAT.rebelRed);
    cheekStripe.position.set(sx * 0.37, 0.02, -2.1);
    cheekStripe.rotation.y = sx * -0.09;
    root.add(cheekStripe);
  });

  // 3. Angled strut-framed glass cockpit canopy + subtle instrument glow
  const canopyGroup = new THREE.Group();
  canopyGroup.position.set(0, 0.42, 0.18);

  const canopyProfile = new THREE.Shape();
  canopyProfile.moveTo(-0.92, 0.0);
  canopyProfile.lineTo(-0.28, 0.34);
  canopyProfile.lineTo(0.45, 0.32);
  canopyProfile.lineTo(0.95, 0.0);
  canopyProfile.closePath();

  const canopyGeo = new THREE.ExtrudeGeometry(canopyProfile, {
    depth: 0.62,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.02,
    bevelSegments: 2
  });
  canopyGeo.rotateY(Math.PI / 2);
  canopyGeo.translate(-0.31, 0, 0);
  const canopyGlass = new THREE.Mesh(canopyGeo, XMAT.canopyGlass);
  canopyGroup.add(canopyGlass);

  // Metallic canopy ribs & side sills
  [-0.31, 0.31].forEach((cx) => {
    const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 1.85), XMAT.gunmetal);
    sideRail.position.set(cx, 0.02, 0.0);
    canopyGroup.add(sideRail);
  });
  const frontStrut = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.05, 0.07), XMAT.hull);
  frontStrut.position.set(0, 0.19, -0.58);
  frontStrut.rotation.x = 0.46;
  canopyGroup.add(frontStrut);

  const midArch = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.05, 0.08), XMAT.hull);
  midArch.position.set(0, 0.34, 0.08);
  canopyGroup.add(midArch);

  const rearFairing = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.08, 0.56), XMAT.hull);
  rearFairing.position.set(0, 0.2, 0.68);
  rearFairing.rotation.x = -0.52;
  canopyGroup.add(rearFairing);

  const hudGlow = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.16), XMAT.cockpitGlow);
  hudGlow.position.set(0, 0.11, -0.35);
  canopyGroup.add(hudGlow);

  root.add(canopyGroup);

  // 4. Detailed R2 Astromech Droid behind canopy
  const r2Group = new THREE.Group();
  r2Group.position.set(0, 0.43, 1.56);
  const r2Socket = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.33, 0.08, 16), XMAT.gunmetal);
  r2Group.add(r2Socket);
  const r2Dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.25, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    XMAT.r2Silver
  );
  r2Dome.position.y = 0.02;
  r2Group.add(r2Dome);
  const r2Cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.255, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.22),
    XMAT.r2Blue
  );
  r2Cap.position.y = 0.025;
  r2Group.add(r2Cap);
  const r2Band = new THREE.Mesh(new THREE.CylinderGeometry(0.248, 0.252, 0.055, 16), XMAT.r2Blue);
  r2Band.position.y = 0.07;
  r2Group.add(r2Band);
  const r2Eye = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.06), XMAT.r2Lens);
  r2Eye.position.set(0, 0.14, -0.22);
  r2Group.add(r2Eye);
  root.add(r2Group);

  // 5. Rear Fuselage Reactor Bulkhead & Dorsal Cooling Spine (featured in chase cam!)
  const spineHump = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 1.25), XMAT.gunmetal);
  spineHump.position.set(0, 0.47, 2.52);
  root.add(spineHump);

  const rearFrame = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.68, 0.2), XMAT.gunmetal);
  rearFrame.position.set(0, -0.01, 3.16);
  root.add(rearFrame);

  const rearRecess = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.48, 0.08), XMAT.nozzle);
  rearRecess.position.set(0, -0.01, 3.24);
  root.add(rearRecess);

  for (let v = -1; v <= 1; v++) {
    const louver = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.04, 0.06), XMAT.gunmetal);
    louver.position.set(0, v * 0.14, 3.28);
    root.add(louver);
  }

  const reactorRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.14, 0.03, 8, 18),
    XMAT.cockpitGlow
  );
  reactorRing.position.set(0, -0.01, 3.29);
  root.add(reactorRing);

  // 6. 4 Tapered Swept S-Foils + Stepped Thruster Nozzles + Layered Plumes + KX9 Cannons
  const wings = [];
  const engineFlames = [];
  const muzzleOffsets = [];
  const muzzleTips = [];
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
    const outline = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 22), outlineLineMat);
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

  addBlueGlow(nose, noseGeo, 1.14);
  addBlueGlow(body, bodyGeo, 1.1);

  // Boost light stays in the scene permanently (intensity 0 when idle) so toggling
  // laser boost never changes the scene's light count (which would rebuild every lit shader).
  let boostLight = null;
  if (withBoostLight) {
    boostLight = new THREE.PointLight(0x44d8ff, 0, 22);
    boostLight.position.set(0, 0.5, 0);
    root.add(boostLight);
  }

  const plasmaCoreMat = new THREE.MeshBasicMaterial({
    color: 0xfff0e6,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const plasmaOuterMat = new THREE.MeshBasicMaterial({
    color: 0xff5a36,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });

  const wingConfigs = [
    { sx: 1, sy: 1, angle: 0.27 },
    { sx: -1, sy: 1, angle: -0.27 },
    { sx: 1, sy: -1, angle: -0.27 },
    { sx: -1, sy: -1, angle: 0.27 }
  ];

  wingConfigs.forEach((cfg) => {
    const pivot = new THREE.Group();
    pivot.userData.mergeBoundary = true; // animated S-foil: merged on its own
    pivot.position.set(cfg.sx * 0.43, cfg.sy * 0.14, 1.85);
    pivot.rotation.z = cfg.angle;

    // Tapered swept S-foil blade (ExtrudeGeometry)
    const wingShape = new THREE.Shape();
    if (cfg.sx > 0) {
      wingShape.moveTo(0.1, -0.92);
      wingShape.lineTo(3.42, -0.24);
      wingShape.lineTo(3.42, 0.82);
      wingShape.lineTo(0.1, 0.92);
    } else {
      wingShape.moveTo(-0.1, -0.92);
      wingShape.lineTo(-0.1, 0.92);
      wingShape.lineTo(-3.42, 0.82);
      wingShape.lineTo(-3.42, -0.24);
    }
    wingShape.closePath();

    const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.025,
      bevelSegments: 1
    });
    wingGeo.rotateX(Math.PI / 2);
    wingGeo.translate(0, 0.04, 0);
    const wing = new THREE.Mesh(wingGeo, XMAT.hull);
    pivot.add(wing);
    addBlueGlow(wing, wingGeo, 1.1);

    // Wing root mechanical hinge collar & hydraulic strut
    const hingeBlock = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.18, 1.15), XMAT.gunmetal);
    hingeBlock.position.set(cfg.sx * 0.25, 0, 0.08);
    pivot.add(hingeBlock);

    // Red Squadron wing markings (top & bottom flush bars)
    const wStripe = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.115, 0.28), XMAT.rebelRed);
    wStripe.position.set(cfg.sx * 2.15, 0, 0.24);
    wStripe.rotation.y = cfg.sx * -0.11;
    pivot.add(wStripe);

    const wTipMark = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.115, 0.88), XMAT.rebelRed);
    wTipMark.position.set(cfg.sx * 3.12, 0, 0.28);
    pivot.add(wTipMark);

    // Stepped turbine nacelle near wing root
    const nacX = cfg.sx * 0.68;
    const nacY = cfg.sy * 0.16;

    const nacGeo = new THREE.CylinderGeometry(0.31, 0.34, 2.2, 16);
    nacGeo.rotateX(Math.PI / 2);
    const nacelle = new THREE.Mesh(nacGeo, XMAT.hull);
    nacelle.position.set(nacX, nacY, 0.22);
    pivot.add(nacelle);
    addBlueGlow(nacelle, nacGeo, 1.12);

    // Front turbine intake cowl + recessed dark turbine core
    const intakeCowl = new THREE.Mesh(
      new THREE.TorusGeometry(0.28, 0.045, 8, 16),
      XMAT.gunmetal
    );
    intakeCowl.position.set(nacX, nacY, -0.89);
    pivot.add(intakeCowl);

    const intakeDark = new THREE.Mesh(
      new THREE.CircleGeometry(0.26, 14).rotateY(Math.PI),
      XMAT.nozzle
    );
    intakeDark.position.set(nacX, nacY, -0.87);
    pivot.add(intakeDark);

    // Top nacelle heat-sink rib
    const nacRib = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 1.75), XMAT.gunmetal);
    nacRib.position.set(nacX, nacY + cfg.sy * 0.31, 0.25);
    pivot.add(nacRib);

    // Heat-tempered stepped thruster bell + inner glowing turbine core
    const nozzleBell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.33, 0.62, 16).rotateX(Math.PI / 2),
      XMAT.nozzle
    );
    nozzleBell.position.set(nacX, nacY, 1.56);
    pivot.add(nozzleBell);

    const turbineCoreDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.21, 16),
      XMAT.turbineCore
    );
    turbineCoreDisc.position.set(nacX, nacY, 1.84);
    pivot.add(turbineCoreDisc);

    // Layered translucent additive plasma exhaust plume (anchored at z = 1.84, stretches +Z)
    const flameGroup = new THREE.Group();
    flameGroup.position.set(nacX, nacY, 1.84);

    const innerPlumeGeo = new THREE.ConeGeometry(0.16, 1.15, 12);
    innerPlumeGeo.rotateX(Math.PI / 2);
    innerPlumeGeo.translate(0, 0, 0.575);
    const innerPlume = new THREE.Mesh(innerPlumeGeo, plasmaCoreMat);
    flameGroup.add(innerPlume);

    const outerPlumeGeo = new THREE.ConeGeometry(0.26, 1.95, 14);
    outerPlumeGeo.rotateX(Math.PI / 2);
    outerPlumeGeo.translate(0, 0, 0.975);
    const outerPlume = new THREE.Mesh(outerPlumeGeo, plasmaOuterMat);
    flameGroup.add(outerPlume);

    pivot.add(flameGroup);
    engineFlames.push(flameGroup);

    // Multi-stage KX9 Wingtip Laser Cannon
    const tipX = cfg.sx * 3.45;
    const tipPod = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 1.12), XMAT.gunmetal);
    tipPod.position.set(tipX, 0, 0.28);
    pivot.add(tipPod);

    const chamberGeo = new THREE.CylinderGeometry(0.11, 0.125, 1.15, 10).rotateX(Math.PI / 2);
    const chamber = new THREE.Mesh(chamberGeo, XMAT.hull);
    chamber.position.set(tipX, 0, -0.82);
    pivot.add(chamber);

    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.125, 0.125, 0.16, 10).rotateX(Math.PI / 2),
      XMAT.gunmetal
    );
    collar.position.set(tipX, 0, -1.35);
    pivot.add(collar);

    const cannonGeo = new THREE.CylinderGeometry(0.048, 0.072, 2.25, 8).rotateX(Math.PI / 2);
    const cannon = new THREE.Mesh(cannonGeo, XMAT.gunmetal);
    cannon.position.set(tipX, 0, -2.52);
    pivot.add(cannon);
    addBlueGlow(cannon, cannonGeo, 1.32);

    // Forked KX9 flash suppressor prongs
    [-0.06, 0.06].forEach((py) => {
      const prong = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.028, 0.42), XMAT.nozzle);
      prong.position.set(tipX, py, -3.48);
      pivot.add(prong);
    });

    const muzzleGlowMat = new THREE.MeshBasicMaterial({
      color: 0xff4422,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const muzzleTip = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), muzzleGlowMat);
    muzzleTip.position.set(tipX, 0, -3.6);
    pivot.add(muzzleTip);
    muzzleTips.push(muzzleTip);

    // Tip marker for muzzle world position calculation
    const muzzle = new THREE.Object3D();
    muzzle.position.set(tipX, 0, -3.65);
    pivot.add(muzzle);
    muzzleOffsets.push(muzzle);

    root.add(pivot);
    wings.push(pivot);
  });

  // Collapse ~110 static part meshes into one mesh per material (body + each S-foil):
  // ~110 draw calls -> ~30, with identical visuals.
  for (const pivot of wings) mergeStaticMeshes(pivot);
  mergeStaticMeshes(root);

  let glowActive = null;
  let lastMuzzleHex = -1;
  let lastMuzzleOpacity = -1;
  root.userData = {
    wings,
    engineFlames,
    muzzleOffsets,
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

// TIE variants: 'fighter', 'interceptor', 'bomber', 'vader'
const _tieTemplates = new Map();

/**
 * Builds an Imperial TIE-series starfighter.
 * Geometry is built & merged once per variant and shared by every ship of that
 * variant (~4 draw calls per ship instead of ~20, and no per-spawn GPU uploads/leaks).
 * Never dispose the returned meshes' geometry/material: they are shared.
 */
export function createTieShip(variant = 'fighter') {
  let tpl = _tieTemplates.get(variant);
  if (!tpl) {
    const src = buildTieTemplate(variant);
    const muzzles = src.userData.muzzleOffsets.map((m) => m.position.clone());
    for (const m of src.userData.muzzleOffsets) m.removeFromParent();
    const meshes = mergeStaticMeshes(src);
    tpl = { parts: meshes.map((m) => ({ geometry: m.geometry, material: m.material })), muzzles };
    _tieTemplates.set(variant, tpl);
  }
  const root = new THREE.Group();
  for (const part of tpl.parts) root.add(new THREE.Mesh(part.geometry, part.material));
  const muzzleOffsets = tpl.muzzles.map((p) => {
    const m = new THREE.Object3D();
    m.position.copy(p);
    root.add(m);
    return m;
  });
  root.userData = { muzzleOffsets, variant, sharedGeometry: true };
  return root;
}

function buildTieTemplate(variant = 'fighter') {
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

const SIMPLEX_FBM_GLSL = `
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
`;

const NEBULA_EVAL_GLSL = `
  vec4 evalNebulaSample(vec3 p, vec3 colorA, vec3 colorB, vec3 colorC) {
    vec3 q = vec3(
      fbm(p * 1.6),
      fbm(p * 1.6 + vec3(5.2, 1.3, 2.8)),
      fbm(p * 1.6 + vec3(1.7, 9.2, 4.1))
    );
    float d = fbm(p * 2.1 + 1.8 * q);
    float cloud = smoothstep(0.05, 0.72, d * 0.5 + 0.5);
    cloud = pow(cloud, 2.2);
    vec3 col = mix(colorA, colorB, smoothstep(-0.3, 0.45, q.x));
    col = mix(col, colorC, smoothstep(0.0, 0.6, q.y) * 0.65);
    return vec4(col, cloud);
  }
`;

const ATMO_EVAL_GLSL = `
  vec3 evalAtmoSky(
    vec3 dir,
    float az,
    float el,
    vec3 atmoTop,
    vec3 atmoMid,
    vec3 leftHoriz,
    vec3 rightHoriz,
    vec3 atmoGround,
    vec3 cloudLight,
    vec3 cloudDark,
    float cloudDensity,
    vec3 auroraTint,
    float auroraStrength
  ) {
    float sideT = 0.5 + 0.5 * sin(az);
    vec3 skyCol = mix(leftHoriz, rightHoriz, sideT);
    skyCol = mix(skyCol, atmoGround, smoothstep(0.02, -0.58, dir.y));
    skyCol = mix(skyCol, atmoMid, smoothstep(-0.02, 0.34, dir.y));
    skyCol = mix(skyCol, atmoTop, smoothstep(0.28, 0.78, dir.y));

    float outAz = smoothstep(0.62, 1.55, abs(az));
    float outEl = smoothstep(0.35, 0.92, abs(el));
    float outZone = max(outAz, outEl);
    if (outZone > 0.001) {
      float horizBand = smoothstep(0.50, 0.0, abs(dir.y + 0.05));
      if (cloudDensity > 0.001 && horizBand > 0.001) {
        vec3 cCoord = vec3(dir.x * 1.15, dir.y * 2.2, dir.z * 1.15);
        float softN = fbm(cCoord + 0.45 * fbm(cCoord * 0.65 + vec3(2.3, 1.4, 4.7)));
        float cloudWisp = smoothstep(0.42, 0.88, softN * 0.5 + 0.5) * horizBand * outZone;
        vec3 subtleCloud = mix(cloudDark, cloudLight, 0.52);
        skyCol = mix(skyCol, subtleCloud, cloudWisp * cloudDensity * 0.14);
      }
      if (auroraStrength > 0.01) {
        float band = smoothstep(0.04, 0.22, dir.y) * (1.0 - smoothstep(0.30, 0.56, dir.y));
        if (band > 0.001) {
          float rays = smoothstep(0.08, 0.68, fbm(vec3(dir.x * 4.5, dir.y * 1.2, dir.z * 4.5)));
          skyCol += auroraTint * (band * rays * auroraStrength * outZone * 0.75);
        }
      }
    }
    return skyCol;
  }
`;

/**
 * Bakes static 3D FBM nebula & atmospheric sky domes once per stage/parameter change
 * into seamless equirectangular textures so per-frame sky rendering becomes a fast texture read.
 */
export function createSkyBaker(renderer, backdropDome, nebulaDome) {
  if (!renderer || typeof renderer.setRenderTarget !== 'function') {
    return { bakeNebula() {}, bakeAtmo() {}, prewarm() { return Promise.resolve(); } };
  }

  const makeTarget = (w, h) => {
    const rt = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false
    });
    rt.texture.wrapS = THREE.RepeatWrapping;
    rt.texture.wrapT = THREE.ClampToEdgeWrapping;
    return rt;
  };

  const nebRt = makeTarget(512, 256);
  const atmoRt = makeTarget(1024, 512);
  const bakeScene = new THREE.Scene();
  const bakeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeo = new THREE.PlaneGeometry(2, 2);

  const nebU = nebulaDome.material.uniforms;
  const nebBakeMat = new THREE.ShaderMaterial({
    uniforms: {
      uColorA: nebU.uColorA,
      uColorB: nebU.uColorB,
      uColorC: nebU.uColorC
    },
    vertexShader: `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
    `,
    fragmentShader: `
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform vec3 uColorC;
      varying vec2 vUv;
      ${SIMPLEX_FBM_GLSL}
      ${NEBULA_EVAL_GLSL}
      void main() {
        float az = (vUv.x - 0.5) * 6.28318530718;
        float el = (vUv.y - 0.5) * 3.14159265359;
        float cEl = cos(el);
        vec3 p = vec3(cEl * sin(az), sin(el), -cEl * cos(az));
        vec4 s = evalNebulaSample(p, uColorA, uColorB, uColorC);
        gl_FragColor = vec4(pow(clamp(s.rgb * 0.5, 0.0, 1.0), vec3(1.0 / 2.2)), clamp(s.a, 0.0, 1.0));
      }
    `,
    depthTest: false,
    depthWrite: false
  });

  const bdU = backdropDome.material.uniforms;
  const atmoBakeMat = new THREE.ShaderMaterial({
    uniforms: {
      uAtmoTop: bdU.uAtmoTop,
      uAtmoMid: bdU.uAtmoMid,
      uLeftHoriz: bdU.uLeftHoriz,
      uRightHoriz: bdU.uRightHoriz,
      uAtmoGround: bdU.uAtmoGround,
      uCloudLight: bdU.uCloudLight,
      uCloudDark: bdU.uCloudDark,
      uCloudDensity: bdU.uCloudDensity,
      uAuroraTint: bdU.uAuroraTint,
      uAuroraStrength: bdU.uAuroraStrength
    },
    vertexShader: `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
    `,
    fragmentShader: `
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
      varying vec2 vUv;
      ${SIMPLEX_FBM_GLSL}
      ${ATMO_EVAL_GLSL}
      void main() {
        float az = (vUv.x - 0.5) * 6.28318530718;
        float el = (vUv.y - 0.5) * 3.14159265359;
        float cEl = cos(el);
        vec3 dir = vec3(cEl * sin(az), sin(el), -cEl * cos(az));
        vec3 col = evalAtmoSky(dir, az, el, uAtmoTop, uAtmoMid, uLeftHoriz, uRightHoriz, uAtmoGround, uCloudLight, uCloudDark, uCloudDensity, uAuroraTint, uAuroraStrength);
        gl_FragColor = vec4(pow(clamp(col * 0.5, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false
  });

  const quad = new THREE.Mesh(quadGeo, nebBakeMat);
  bakeScene.add(quad);

  const renderTarget = (rt, mat) => {
    const prevTarget = renderer.getRenderTarget();
    const prevTone = renderer.toneMapping;
    quad.material = mat;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(rt);
    renderer.render(bakeScene, bakeCam);
    renderer.setRenderTarget(prevTarget);
    renderer.toneMapping = prevTone;
  };

  /**
   * Compiles both bake shaders ahead of time (in parallel/off-thread where KHR_parallel_shader_compile
   * is available). The atmosphere bake shader alone takes ~1.5 s to compile on Windows/ANGLE, which
   * used to freeze the game the first time an atmospheric sector appeared.
   */
  const prewarm = () => {
    if (typeof renderer.compileAsync !== 'function') return Promise.resolve();
    const warmScene = new THREE.Scene();
    warmScene.add(new THREE.Mesh(quadGeo, nebBakeMat));
    warmScene.add(new THREE.Mesh(quadGeo, atmoBakeMat));
    // Program parameters depend on the active render target & tone mapping: match the bake state
    const prevTarget = renderer.getRenderTarget();
    const prevTone = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(atmoRt);
    let p;
    try {
      p = renderer.compileAsync(warmScene, bakeCam);
    } finally {
      renderer.setRenderTarget(prevTarget);
      renderer.toneMapping = prevTone;
    }
    return p.catch(() => {});
  };

  return {
    prewarm,
    bakeNebula() {
      renderTarget(nebRt, nebBakeMat);
      nebU.uBakedNebula.value = nebRt.texture;
      nebU.uHasBakedNebula.value = 1.0;
    },
    bakeAtmo() {
      renderTarget(atmoRt, atmoBakeMat);
      bdU.uBakedAtmo.value = atmoRt.texture;
      bdU.uHasBakedAtmo.value = 1.0;
    }
  };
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
      uIntensity: { value: 0.28 },
      uBakedNebula: { value: null },
      uHasBakedNebula: { value: 0.0 }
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
      uniform sampler2D uBakedNebula;
      uniform float uHasBakedNebula;
      varying vec3 vDir;
      ${SIMPLEX_FBM_GLSL}
      ${NEBULA_EVAL_GLSL}
      void main() {
        vec3 p = normalize(vDir);
        vec4 s;
        if (uHasBakedNebula > 0.5) {
          float az = atan(p.x, -p.z);
          float el = asin(clamp(p.y, -1.0, 1.0));
          vec2 eqUv = vec2(fract(0.5 + az / 6.28318530718), clamp(0.5 + el / 3.14159265359, 0.002, 0.998));
          vec4 b = texture2D(uBakedNebula, eqUv);
          s = vec4(pow(b.rgb, vec3(2.2)) * 2.0, b.a);
        } else {
          s = evalNebulaSample(p, uColorA, uColorB, uColorC);
        }
        float alpha = s.a * uIntensity;
        gl_FragColor = vec4(s.rgb * alpha, alpha);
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

/**
 * Creates a seamless 360-degree sky-dome projecting a 16:9 painted vista across
 * the forward viewport while blending into either deep space or matching 360° FBM clouds.
 */
export function createBackdropDome(radius = 9000) {
  const geo = new THREE.SphereGeometry(radius, 64, 48);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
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
      uSpanAz: { value: 1.84 },
      uEdgeW: { value: -1.0 },
      uBakedAtmo: { value: null },
      uHasBakedAtmo: { value: 0.0 }
    },
    vertexShader: `
      varying vec3 vLocalDir;
      void main() {
        vLocalDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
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
      uniform float uSpanAz;
      uniform float uEdgeW;
      uniform sampler2D uBakedAtmo;
      uniform float uHasBakedAtmo;
      varying vec3 vLocalDir;
      ${SIMPLEX_FBM_GLSL}
      ${ATMO_EVAL_GLSL}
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

        if (uRenderMode > 1.5) {
          mask = 0.0;
        } else if (uRenderMode > 0.5) {
          // 360-degree seamless cylindrical wrap with soft zenith/nadir cap fade
          float panoU = fract(0.5 + az / 6.28318530718);
          float panoV = clamp(0.5 + el / 1.57079632679, 0.002, 0.998);
          float vCap = smoothstep(0.0, max(0.02, edgeW * 0.55), panoV) * (1.0 - smoothstep(1.0 - max(0.02, edgeW * 0.55), 1.0, panoV));
          mask = vCap;
          if (uHasMap > 0.5 && mask > 0.001) {
            texCol = texture2D(uMap, vec2(panoU, panoV)).rgb * uBrightness;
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
            vec3 skyCol;
            if (uHasBakedAtmo > 0.5) {
              vec2 eqUv = vec2(fract(0.5 + az / 6.28318530718), clamp(0.5 + el / 3.14159265359, 0.002, 0.998));
              skyCol = pow(texture2D(uBakedAtmo, eqUv).rgb, vec3(2.2)) * 2.0 * uBrightness;
            } else {
              skyCol = evalAtmoSky(dir, az, el, uAtmoTop, uAtmoMid, uLeftHoriz, uRightHoriz, uAtmoGround, uCloudLight, uCloudDark, uCloudDensity, uAuroraTint, uAuroraStrength) * uBrightness;
            }
            vec3 blendedSky = mix(skyCol, texCol, mask);
            finalCol = mix(spaceVoid, blendedSky, uFade);
          }
        } else {
          finalCol = mix(uBgColor, max(uBgColor, texCol), mask * uFade);
        }

        gl_FragColor = vec4(finalCol, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -20;
  return mesh;
}
