import * as THREE from 'three';

const SHARED_SPARK_BOX_GEO = new THREE.BoxGeometry(1, 1, 1);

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
  return {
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
    jediSphereGeo: new THREE.SphereGeometry(1, 96, 64)
  };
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
    blending: THREE.AdditiveBlending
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
    blending: THREE.AdditiveBlending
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
 * Spawns small impact/exhaust spark cubes cleanly into the simulator particle array.
 */
export function spawnImpactSparks(scene, particles, pos, color, count, duration = 0.4, speed = 35, size = 0.45) {
  for (let i = 0; i < count; i++) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });
    const mesh = new THREE.Mesh(SHARED_SPARK_BOX_GEO, mat);
    mesh.scale.setScalar(size);
    mesh.position.copy(pos);
    scene.add(mesh);
    const vel = new THREE.Vector3(
      (Math.random() - 0.5) * 2,
      (Math.random() - 0.5) * 2,
      (Math.random() - 0.5) * 2
    ).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.8));
    particles.push({ mesh, vel, life: duration * (0.7 + Math.random() * 0.5), maxLife: duration, sharedGeo: true });
  }
}

/**
 * Spawns a multi-layer flash, shockwave ring, fireball puffs, shrapnel, and spark explosion.
 */
export function spawnExplosionVfx(scene, res, explosions, pos, scale = 1, blueWhite = false) {
  const group = new THREE.Group();
  group.position.copy(pos);

  let flashLight = null;
  if (explosions.length < 3) {
    flashLight = new THREE.PointLight(blueWhite ? 0x70e6ff : 0xffaa44, 28 * scale, 180 * scale);
    group.add(flashLight);
  }

  const flashMat = new THREE.MeshBasicMaterial({
    color: blueWhite ? 0xecfbff : 0xfff6dd,
    transparent: true,
    opacity: 1,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const flashMesh = new THREE.Mesh(res.expFlashGeo, flashMat);
  flashMesh.scale.setScalar(scale);
  group.add(flashMesh);

  const ringMat = new THREE.MeshBasicMaterial({
    color: blueWhite ? 0x77e8ff : 0xffcc77,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const ringMesh = new THREE.Mesh(res.expRingGeo, ringMat);
  ringMesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
  group.add(ringMesh);

  const firePuffs = [];
  const puffCount = Math.floor(9 * Math.max(1, scale * 0.8));
  for (let i = 0; i < puffCount; i++) {
    const mat = new THREE.SpriteMaterial({
      map: blueWhite ? res.blueFireTex : res.fireTex,
      color: blueWhite ? 0xeefbff : 0xfff0aa,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const sprite = new THREE.Sprite(mat);
    const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    const speed = (6 + Math.random() * 14) * scale;
    const baseSize = (5.5 + Math.random() * 5.0) * scale;
    sprite.scale.set(baseSize * 0.4, baseSize * 0.4, 1);
    group.add(sprite);
    firePuffs.push({ sprite, vel: dir.multiplyScalar(speed), baseSize });
  }

  const debrisCount = Math.floor(16 * scale);
  const debrisMesh = new THREE.InstancedMesh(res.expDebrisGeo, res.expDebrisMat, debrisCount);
  const debrisData = [];
  const dummy = new THREE.Object3D();
  for (let i = 0; i < debrisCount; i++) {
    const vel = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
      .normalize()
      .multiplyScalar((16 + Math.random() * 34) * scale);
    debrisData.push({
      pos: new THREE.Vector3(),
      vel,
      rot: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
      rotVel: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14),
      pieceScale: (0.65 + Math.random() * 0.95) * Math.min(1.8, scale)
    });
    dummy.updateMatrix();
    debrisMesh.setMatrixAt(i, dummy.matrix);
  }
  group.add(debrisMesh);

  const sparkCount = Math.floor(70 * scale);
  const sparkPos = new Float32Array(sparkCount * 3);
  const sparkVels = [];
  for (let i = 0; i < sparkCount; i++) {
    sparkVels.push(
      new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
        .normalize()
        .multiplyScalar((26 + Math.random() * 58) * scale)
    );
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparkMat = new THREE.PointsMaterial({
    map: blueWhite ? res.blueSparkTex : res.sparkTex,
    color: blueWhite ? 0xc8f4ff : 0xffdf99,
    size: 3.4 * Math.min(1.7, scale),
    transparent: true,
    opacity: 1,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  group.add(sparkPoints);

  scene.add(group);
  explosions.push({
    group,
    age: 0,
    maxDuration: 1.2 + scale * 0.35,
    scale,
    blueWhite,
    flashLight,
    flashMesh,
    ringMesh,
    firePuffs,
    debrisMesh,
    debrisData,
    debrisCount,
    sparkPoints,
    sparkVels,
    dummy
  });
}

/**
 * Updates particles and multi-layer explosions cleanly per frame.
 */
export function updateParticlesAndExplosions(scene, particles, explosions, dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      scene.remove(p.mesh);
      if (!p.sharedGeo) p.mesh.geometry.dispose();
      p.mesh.material.dispose();
      particles.splice(i, 1);
      continue;
    }
    p.mesh.position.addScaledVector(p.vel, dt);
    p.mesh.material.opacity = Math.max(0, p.life / p.maxLife);
  }

  for (let i = explosions.length - 1; i >= 0; i--) {
    const ex = explosions[i];
    ex.age += dt;
    const t = ex.age / ex.maxDuration;
    if (t >= 1) {
      scene.remove(ex.group);
      ex.flashMesh.material.dispose();
      ex.ringMesh.material.dispose();
      for (const p of ex.firePuffs) p.sprite.material.dispose();
      ex.debrisMesh.dispose();
      ex.sparkPoints.geometry.dispose();
      ex.sparkPoints.material.dispose();
      explosions.splice(i, 1);
      continue;
    }

    const flashFade = Math.max(0, 1 - t * 5.2);
    if (ex.flashLight) ex.flashLight.intensity = 28 * ex.scale * flashFade;
    ex.flashMesh.scale.setScalar(ex.scale * (1 + t * 5.0));
    ex.flashMesh.material.opacity = flashFade;

    ex.ringMesh.scale.setScalar(Math.pow(t, 0.42) * 19 * ex.scale);
    ex.ringMesh.material.opacity = Math.max(0, 0.9 * (1 - t * 1.45));

    for (const p of ex.firePuffs) {
      p.sprite.position.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(Math.pow(0.28, dt));
      const size = p.baseSize * (0.45 + Math.pow(t, 0.55) * 1.65);
      p.sprite.scale.set(size, size, 1);
      p.sprite.material.opacity = Math.max(0, (1 - t) * 0.95);
      if (ex.blueWhite) p.sprite.material.color.setHSL(0.54 + t * 0.06, 0.95, Math.max(0.24, 0.86 - t * 0.62));
      else p.sprite.material.color.setHSL(0.12 - t * 0.11, 1.0, Math.max(0.18, 0.72 - t * 0.55));
    }

    const debrisFade = t > 0.7 ? Math.max(0, (1 - t) / 0.3) : 1;
    for (let j = 0; j < ex.debrisCount; j++) {
      const d = ex.debrisData[j];
      d.pos.addScaledVector(d.vel, dt);
      d.vel.multiplyScalar(Math.pow(0.55, dt));
      d.rot.x += d.rotVel.x * dt;
      d.rot.y += d.rotVel.y * dt;
      d.rot.z += d.rotVel.z * dt;
      ex.dummy.position.copy(d.pos);
      ex.dummy.rotation.copy(d.rot);
      ex.dummy.scale.setScalar(d.pieceScale * debrisFade);
      ex.dummy.updateMatrix();
      ex.debrisMesh.setMatrixAt(j, ex.dummy.matrix);
    }
    ex.debrisMesh.instanceMatrix.needsUpdate = true;

    const posAttr = ex.sparkPoints.geometry.attributes.position;
    const arr = posAttr.array;
    for (let j = 0; j < ex.sparkVels.length; j++) {
      const v = ex.sparkVels[j];
      arr[j * 3] += v.x * dt;
      arr[j * 3 + 1] += v.y * dt;
      arr[j * 3 + 2] += v.z * dt;
      v.multiplyScalar(Math.pow(0.22, dt));
    }
    posAttr.needsUpdate = true;
    ex.sparkPoints.material.opacity = Math.max(0, 1 - t * 1.15);
  }
}
