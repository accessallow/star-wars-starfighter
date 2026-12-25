import * as THREE from 'three';
import { mergeStaticMeshes } from './fx.js';

/**
 * Shared materials cache for performance.
 */
const MAT = {
  rebelRed: new THREE.MeshStandardMaterial({ color: 0xc92828, roughness: 0.4, metalness: 0.25 }),
  r2Blue: new THREE.MeshStandardMaterial({ color: 0x2066cc, roughness: 0.35, metalness: 0.5 }),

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
  // Elite TIEs: gunmetal hull and crimson-lit solar panels, so they read as a threat at a glance
  eliteHull: new THREE.MeshStandardMaterial({
    color: 0x5d636e,
    roughness: 0.3,
    metalness: 0.6,
    emissive: 0x2a0a0a,
    emissiveIntensity: 0.5
  }),
  eliteSolar: new THREE.MeshStandardMaterial({
    color: 0x3a1418,
    roughness: 0.26,
    metalness: 0.55,
    emissive: 0x7a1010,
    emissiveIntensity: 0.55
  }),
  // Imperial gunboat (boss): dark plating, lit viewports and blue-white ion engines
  gunboatPlate: new THREE.MeshStandardMaterial({
    color: 0x6d7684,
    roughness: 0.48,
    metalness: 0.52,
    emissive: 0x161b24,
    emissiveIntensity: 0.4
  }),
  gunboatWindow: new THREE.MeshBasicMaterial({ color: 0xffc46b }),
  ionGlow: new THREE.MeshBasicMaterial({ color: 0x9fdcff })
};
const ELITE_MATERIALS = new Map([
  [MAT.tieHull, MAT.eliteHull],
  [MAT.tieSolar, MAT.eliteSolar]
]);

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
export function createTieShip(variant = 'fighter', { elite = false } = {}) {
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
  // Elites share the geometry and only swap two materials (no extra draw calls or shader variants)
  for (const part of tpl.parts) root.add(new THREE.Mesh(part.geometry, (elite && ELITE_MATERIALS.get(part.material)) || part.material));
  const muzzleOffsets = tpl.muzzles.map((p) => {
    const m = new THREE.Object3D();
    m.position.copy(p);
    root.add(m);
    return m;
  });
  root.userData = { muzzleOffsets, variant, sharedGeometry: true };
  return root;
}

let _gunboatTemplate = null;
let _turretTemplate = null;

/** Clones a merged template (shared geometry/materials) and re-creates its muzzle markers. */
function instantiateTemplate(tpl, extraUserData = {}) {
  const root = new THREE.Group();
  for (const part of tpl.parts) root.add(new THREE.Mesh(part.geometry, part.material));
  const muzzleOffsets = tpl.muzzles.map((p) => {
    const m = new THREE.Object3D();
    m.position.copy(p);
    root.add(m);
    return m;
  });
  root.userData = { muzzleOffsets, sharedGeometry: true, ...extraUserData };
  return root;
}

function bakeTemplate(src) {
  const muzzles = (src.userData.muzzleOffsets || []).map((m) => m.position.clone());
  for (const m of src.userData.muzzleOffsets || []) m.removeFromParent();
  const meshes = mergeStaticMeshes(src);
  return { parts: meshes.map((m) => ({ geometry: m.geometry, material: m.material })), muzzles };
}

/**
 * Overall size of the gunboat. The parts below are laid out at full size (a 34 m wedge) and the baked
 * geometry is scaled by this, so the ship is about 24 m long in game. The game scales the hull's hit
 * radius, contact capsule, hangar bays and turret mounts by the same factor.
 */
export const GUNBOAT_SCALE = 0.72;
const GUNBOAT_TURRET_SCALE = 0.85;

/** Scales a baked template's geometry and muzzle points in place. */
function scaleTemplate(tpl, s) {
  for (const part of tpl.parts) part.geometry.scale(s, s, s);
  for (const m of tpl.muzzles) m.multiplyScalar(s);
  return tpl;
}

/**
 * Imperial gunboat, the boss of every 5th wave: an armoured wedge with a command tower, two hangar
 * sponsons and a bank of ion engines (see GUNBOAT_SCALE for its size). Nose toward -Z like the TIEs.
 * Its turrets are separate ships (createGunboatTurret) that the game keeps on GUNBOAT_TURRET_MOUNTS.
 */
export function createGunboat() {
  if (!_gunboatTemplate) {
    const root = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 4.4, 30, 6), MAT.gunboatPlate);
    hull.rotateX(-Math.PI / 2); // narrow end forward (-Z)
    hull.scale.set(1.35, 1, 0.62);
    root.add(hull);
    const keel = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.4, 22), MAT.tieDark);
    keel.position.set(0, -1.9, 2.5);
    root.add(keel);
    const spine = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.1, 20), MAT.tieHull);
    spine.position.set(0, 2.2, 2.5);
    root.add(spine);
    // command tower with a lit viewport band
    const tower = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, 5.4), MAT.tieDark);
    tower.position.set(0, 3.9, 8.2);
    root.add(tower);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.45, 0.3), MAT.gunboatWindow);
    bridge.position.set(0, 4.4, 5.45);
    root.add(bridge);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.2, 4.6), MAT.tieHull);
    fin.position.set(0, 6.4, 10.2);
    root.add(fin);
    // hangar sponsons
    for (const side of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 11), MAT.tieHull);
      pod.position.set(side * 5.6, -0.3, 3.4);
      root.add(pod);
      const strut = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.7, 4), MAT.tieDark);
      strut.position.set(side * 3.8, -0.2, 3.4);
      root.add(strut);
      const bay = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.2, 4.2), MAT.gunboatWindow);
      bay.position.set(side * 6.95, -0.4, 4.4);
      root.add(bay);
      for (let k = 0; k < 4; k++) {
        const port = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 0.5), MAT.gunboatWindow);
        port.position.set(side * 2.9, 0.9, -6 + k * 2.6);
        root.add(port);
      }
    }
    // ion engine bank
    for (const [x, y] of [[-2.4, 0.2], [0, 0.4], [2.4, 0.2], [-1.2, -1.6], [1.2, -1.6]]) {
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.2, 1.6, 12), MAT.tieDark);
      bell.rotateX(Math.PI / 2);
      bell.position.set(x, y, 15.4);
      root.add(bell);
      const glow = new THREE.Mesh(new THREE.CircleGeometry(0.85, 14), MAT.ionGlow);
      glow.position.set(x, y, 16.25);
      root.add(glow);
    }
    _gunboatTemplate = scaleTemplate(bakeTemplate(root), GUNBOAT_SCALE);
  }
  return instantiateTemplate(_gunboatTemplate, { variant: 'gunboat' });
}

const REBEL_MAT = {
  hull: new THREE.MeshStandardMaterial({ color: 0xd9d3c7, roughness: 0.55, metalness: 0.25, emissive: 0x23211d, emissiveIntensity: 0.35 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x7c7a74, roughness: 0.6, metalness: 0.35, emissive: 0x14130f, emissiveIntensity: 0.3 }),
  window: new THREE.MeshBasicMaterial({ color: 0xbfe6ff }),
  engine: new THREE.MeshBasicMaterial({ color: 0x8fd0ff }),
  // the cruiser's faceted hull plating (flat shading keeps the facets crisp) and a darker panel tone
  plate: new THREE.MeshStandardMaterial({ color: 0xd4cfc4, roughness: 0.5, metalness: 0.3, emissive: 0x23211d, emissiveIntensity: 0.35, flatShading: true }),
  panel: new THREE.MeshStandardMaterial({ color: 0xa7a296, roughness: 0.6, metalness: 0.3, emissive: 0x1a1915, emissiveIntensity: 0.3, flatShading: true })
};
let _transportTemplate = null;
let _cruiserTemplate = null;

/**
 * Rebel transport for escort missions: a rounded cockpit fuselage, a spine of four cargo modules and a
 * twin engine block; about 26 m long, nose toward -Z, red Alliance stripes.
 */
export function createRebelTransport() {
  if (!_transportTemplate) {
    const root = new THREE.Group();
    const cockpit = new THREE.Mesh(new THREE.SphereGeometry(2.4, 16, 12), REBEL_MAT.hull);
    cockpit.scale.set(1, 0.85, 1.35);
    cockpit.position.z = -11;
    root.add(cockpit);
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.5, 0.2), REBEL_MAT.window);
    canopy.position.set(0, 0.9, -13.9);
    root.add(canopy);
    const spine = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 20), REBEL_MAT.dark);
    spine.position.z = 0;
    root.add(spine);
    for (let k = 0; k < 4; k++) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(4.6, 3.2, 3.6), REBEL_MAT.hull);
      pod.position.set(0, 0.2, -5 + k * 4.2);
      root.add(pod);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.7, 0.5, 0.8), MAT.rebelRed);
      stripe.position.set(0, 1.0, -5 + k * 4.2);
      root.add(stripe);
    }
    const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.6, 4), REBEL_MAT.dark);
    engineBlock.position.z = 12;
    root.add(engineBlock);
    for (const x of [-1.8, 1.8]) {
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 1.4, 14), REBEL_MAT.dark);
      bell.rotateX(Math.PI / 2);
      bell.position.set(x, 0, 14.6);
      root.add(bell);
      const glow = new THREE.Mesh(new THREE.CircleGeometry(0.95, 16), REBEL_MAT.engine);
      glow.position.set(x, 0, 15.35);
      root.add(glow);
    }
    _transportTemplate = bakeTemplate(root);
  }
  return instantiateTemplate(_transportTemplate, { variant: 'transport' });
}

/**
 * Rebel cruiser for defence missions: an angular capital ship about 105 m long. A faceted, flattened
 * hexagonal hull tapers to the prow; a stepped superstructure carries a T-shaped bridge, two engine
 * nacelles hang off the flanks, and an engine bank with five thrusters closes the stern. Red Alliance
 * bands mark the prow flanks and nacelles; lit window rows run along the decks. Nose toward -Z.
 * (The first version was a stretched sphere, which read as a balloon rather than a warship.)
 */
export function createRebelCruiser() {
  if (!_cruiserTemplate) {
    const root = new THREE.Group();
    const add = (geo, mat, x, y, z, setup) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      if (setup) setup(m);
      root.add(m);
      return m;
    };
    // Main hull: six-sided prism, narrow at the prow, flattened so its dorsal and ventral ridges show.
    // HULL_R(z) is the prism's radius along its length; the flank (the vertical side face) sits at
    // x = 0.866 * r * 1.25 and spans y = +-0.3 * r.
    const Z0 = -50, LEN = 88, R0 = 3.2, R1 = 14;
    const hullR = (z) => R0 + ((z - Z0) / LEN) * (R1 - R0);
    const flankX = (z) => 0.866 * hullR(z) * 1.25;
    const flankYaw = Math.atan((0.866 * 1.25 * (R1 - R0)) / LEN);
    add(new THREE.CylinderGeometry(R0, R1, LEN, 6), REBEL_MAT.plate, 0, 0, Z0 + LEN / 2, (m) => {
      m.rotateX(-Math.PI / 2);
      m.scale.set(1.25, 1, 0.6);
    });
    // ventral keel hull, darker
    add(new THREE.CylinderGeometry(2.4, 9.5, 70, 6), REBEL_MAT.dark, 0, -4.2, 0, (m) => {
      m.rotateX(-Math.PI / 2);
      m.scale.set(1.05, 1, 0.5);
    });
    // stepped dorsal superstructure
    add(new THREE.BoxGeometry(17, 4, 36), REBEL_MAT.panel, 0, 5.4, 16);
    add(new THREE.BoxGeometry(11.5, 3, 24), REBEL_MAT.hull, 0, 8.6, 19);
    add(new THREE.BoxGeometry(7, 2.6, 13), REBEL_MAT.panel, 0, 11.3, 22);
    // T-shaped bridge on a short neck
    add(new THREE.BoxGeometry(3.2, 4.4, 4.5), REBEL_MAT.dark, 0, 14.6, 24);
    add(new THREE.BoxGeometry(15, 3.4, 7.5), REBEL_MAT.hull, 0, 17.8, 24);
    add(new THREE.BoxGeometry(15.1, 0.7, 0.25), REBEL_MAT.window, 0, 18.2, 20.2);
    add(new THREE.BoxGeometry(15.2, 0.5, 7.6), MAT.rebelRed, 0, 19.65, 24);
    // sensor mast and dish
    add(new THREE.CylinderGeometry(0.16, 0.22, 7, 6), REBEL_MAT.dark, 4.5, 22.8, 25.5);
    add(new THREE.CylinderGeometry(2.1, 0.5, 0.7, 14), REBEL_MAT.hull, -4, 20.3, 26, (m) => m.rotation.set(0.5, 0, 0.3));
    // window rows on the superstructure tiers
    for (const side of [-1, 1]) {
      for (let z = 0; z <= 32; z += 2.4) add(new THREE.BoxGeometry(0.15, 0.4, 1.1), REBEL_MAT.window, side * 8.55, 5.9, z);
      for (let z = 9; z <= 29; z += 2.4) add(new THREE.BoxGeometry(0.15, 0.35, 1.0), REBEL_MAT.window, side * 5.8, 8.9, z);
    }
    // hull flanks: two window decks and a red band near the prow, all following the hull's taper
    for (const side of [-1, 1]) {
      for (let z = -16; z <= 35; z += 3) {
        const r = hullR(z);
        for (const y of [0.12 * r, -0.12 * r]) {
          add(new THREE.BoxGeometry(0.15, 0.32, 1.3), REBEL_MAT.window, side * (flankX(z) + 0.05), y, z, (m) => (m.rotation.y = side * flankYaw));
        }
      }
      for (const [z, len] of [[-36, 12], [-22, 6]]) {
        add(new THREE.BoxGeometry(0.2, 0.42 * hullR(z), len), MAT.rebelRed, side * (flankX(z) + 0.06), 0, z, (m) => (m.rotation.y = side * flankYaw));
      }
    }
    // dorsal point-defence domes along the forward ridge
    for (const z of [-32, -20, -8]) {
      add(new THREE.SphereGeometry(1.1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), REBEL_MAT.dark, 0, hullR(z) * 0.6 - 0.2, z);
    }
    // engine nacelles on pylons
    for (const side of [-1, 1]) {
      const x = side * 18;
      add(new THREE.BoxGeometry(6, 1.3, 14), REBEL_MAT.dark, side * 13.8, -1, 30);
      add(new THREE.CylinderGeometry(3, 3.4, 28, 8), REBEL_MAT.plate, x, -1, 28, (m) => m.rotateX(Math.PI / 2));
      add(new THREE.CylinderGeometry(1.3, 3, 5, 8), REBEL_MAT.hull, x, -1, 11.5, (m) => m.rotateX(-Math.PI / 2));
      add(new THREE.CylinderGeometry(3.08, 3.12, 2.2, 8), MAT.rebelRed, x, -1, 16.5, (m) => m.rotateX(Math.PI / 2));
      add(new THREE.CylinderGeometry(3.6, 3.3, 2.4, 12), REBEL_MAT.dark, x, -1, 43, (m) => m.rotateX(Math.PI / 2));
      add(new THREE.CircleGeometry(2.7, 18), REBEL_MAT.engine, x, -1, 44.25);
    }
    // stern engine bank: three main thrusters over two smaller ones
    add(new THREE.BoxGeometry(25, 12, 9), REBEL_MAT.dark, 0, 0, 42);
    add(new THREE.BoxGeometry(25.2, 1, 9.2), MAT.rebelRed, 0, 4.6, 42);
    for (const [x, y, r] of [[-7.6, 1.6, 3.3], [0, 1.6, 3.3], [7.6, 1.6, 3.3], [-4, -3.6, 2.2], [4, -3.6, 2.2]]) {
      add(new THREE.CylinderGeometry(r + 0.3, r, 2.4, 16), REBEL_MAT.dark, x, y, 47.6, (m) => m.rotateX(Math.PI / 2));
      add(new THREE.CircleGeometry(r * 0.86, 18), REBEL_MAT.engine, x, y, 48.85);
    }
    _cruiserTemplate = bakeTemplate(root);
  }
  return instantiateTemplate(_cruiserTemplate, { variant: 'cruiser' });
}

/** Turret mount points on the gunboat, in its local frame (dorsal fore, tower, port and starboard sponsons). */
export const GUNBOAT_TURRET_MOUNTS = [
  [0, 2.9, -6.5],
  [0, 5.4, 9.2],
  [-5.6, 1.1, 1.2],
  [5.6, 1.1, 1.2]
].map((p) => p.map((v) => +(v * GUNBOAT_SCALE).toFixed(3)));

/** Twin-barrelled point-defence turret: a dome with two cannons along -Z (it is aimed as a whole). */
export function createGunboatTurret() {
  if (!_turretTemplate) {
    const root = new THREE.Group();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.25, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), MAT.tieDark);
    root.add(dome);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.5, 0.45, 14), MAT.tieHull);
    collar.position.y = -0.2;
    root.add(collar);
    const sensor = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), MAT.tieRedGlow);
    sensor.position.set(0, 0.55, -0.95);
    root.add(sensor);
    const muzzleOffsets = [];
    for (const side of [-1, 1]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 2.8, 8), MAT.tieSolar);
      barrel.rotateX(Math.PI / 2);
      barrel.position.set(side * 0.42, 0.35, -1.9);
      root.add(barrel);
      const muzzle = new THREE.Object3D();
      muzzle.position.set(side * 0.42, 0.35, -3.35);
      root.add(muzzle);
      muzzleOffsets.push(muzzle);
    }
    root.userData.muzzleOffsets = muzzleOffsets;
    _turretTemplate = scaleTemplate(bakeTemplate(root), GUNBOAT_TURRET_SCALE);
  }
  return instantiateTemplate(_turretTemplate, { variant: 'turret' });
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
