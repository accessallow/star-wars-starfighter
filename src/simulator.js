import * as THREE from 'three';
import { SoundEngine } from './audio.js';
import { buildSpaceEnvironment } from './environment.js';
import { PANORAMA_SECTORS } from './panorama-sectors.js';
import { HudManager } from './hud.js';
import { createTieShip, createXWing } from './models.js';
import { WorldBuilder } from './world-builder.js';
import { createLaserBoltGeometry, createLaserBoltMaterial } from './fx.js';
import {
  createVfxResources,
  initCombatVfx,
  createTorpedoMesh,
  createJediWaveMaterial,
  createJediRingMaterial,
  buildEnemyArcPoints,
  spawnImpactSparks,
  spawnExplosionVfx,
  updateParticlesAndExplosions
} from './sim-vfx.js';

const ENEMY_PRESETS = {
  patrol: ['fighter', 'fighter', 'fighter', 'interceptor', 'fighter'],
  pincer: ['interceptor', 'interceptor', 'interceptor', 'interceptor', 'fighter', 'fighter'],
  bomber: ['bomber', 'bomber', 'fighter', 'fighter', 'interceptor'],
  vader: ['vader', 'interceptor', 'interceptor', 'bomber', 'fighter', 'fighter']
};

const ENEMY_META = {
  fighter: { label: 'TIE FIGHTER', speed: 24, turnRate: 1.05, hitRadius: 4.8 },
  interceptor: { label: 'TIE INTERCEPTOR', speed: 30, turnRate: 1.32, hitRadius: 5.0 },
  bomber: { label: 'TIE BOMBER', speed: 16, turnRate: 0.78, hitRadius: 6.0 },
  vader: { label: 'TIE ADVANCED X1', speed: 31, turnRate: 1.35, hitRadius: 5.6 }
};

const SMALL_ASTEROID_MAX_RADIUS = 10.5;

/**
 * Experimental 3D World Simulator ("kitchen sink") for building, tuning, and testing
 * Star Wars orbital and atmospheric sectors, warp transitions, flight patterns, and AI runs.
 */
export class WorldSimulator {
  constructor(canvas) {
    this.canvas = canvas;
    this.sound = new SoundEngine();
    this.sound.setMusicMuted(true);
    this.hud = new HudManager();

    this._initRendererAndScene();
    this._initPlayerShip();
    this._initWeaponAndWarpRigs();
    this._initSimulatorState();
    this._initInput();
    this._bindSimulatorUI();
    this.worldBuilder = new WorldBuilder({
      env: this.env,
      camera: this.camera,
      // the stage the world was built on travels with it, so an import shows the same backdrop
      collectSkySnapshot: () => ({
        ...this._collectOverridesFromUI(),
        sectorId: this.env.getCurrentTheme().id,
        renderMode: this.renderMode,
        exposure: this.renderer.toneMappingExposure,
        bg: `#${this.scene.background.getHexString()}`
      }),
      applySkySnapshot: (sky) => {
        if (sky.sectorId) {
          const idx = this.env.getThemes().findIndex((t) => t.id === sky.sectorId);
          if (idx >= 0) {
            this.worldSelect.value = String(idx);
            this._selectWorldValue(String(idx));
          }
        }
        if (sky.renderMode !== undefined) this._setRenderMode(sky.renderMode);
        if (sky.exposure !== undefined) this.renderer.toneMappingExposure = sky.exposure;
        this.env.applyLiveOverrides(sky);
        this._syncControlsFromEnv();
      },
      onLayoutChange: () => this._syncHudLayout()
    });

    this.env.setSectorByIndex(0, 0, this.playerRoot.position, 1);
    this._setRenderMode(null);
    this._syncControlsFromEnv();
    this.hud.setVisible(true);
    this._lastTime = performance.now();
    this._animate = this._animate.bind(this);
    requestAnimationFrame(this._animate);
  }

  _initRendererAndScene() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.ecoMode = false;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.5, 16000);
    // the simulator also gets the 360° panorama stages, which the game doesn't have yet
    this.env = buildSpaceEnvironment(this.scene, this.renderer, { extraThemes: PANORAMA_SECTORS });

    this.cameraMode = 'chase'; // 'chase' | 'cockpit' | 'orbit'
    this.cameraSmoothPos = new THREE.Vector3(0, 2.7, 133);
    this.orbitYawOffset = 0;
    this.orbitPitchOffset = 0.16;
    this.orbitDist = 22;
    this.turntable = false;
    this.cameraShake = 0;
  }

  _initPlayerShip() {
    this.playerRoot = new THREE.Group();
    this.playerRoot.position.set(0, 0, 120);
    this.playerModel = createXWing();
    this.playerRoot.add(this.playerModel);
    this.scene.add(this.playerRoot);

    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.visualBank = 0;
    this.cruiseSpeed = 46;
    this.boostSpeed = 98;
    this.speed = this.cruiseSpeed;
  }

  _initWeaponAndWarpRigs() {
    this.playerBeamsGroup = new THREE.Group();
    this.playerBeamsGroup.visible = false;
    this.playerBeams = [];

    const beamOuterGeo = new THREE.CylinderGeometry(0.15, 0.15, 1, 8);
    beamOuterGeo.rotateX(Math.PI / 2);
    beamOuterGeo.translate(0, 0, -0.5);
    this.beamOuterMat = new THREE.MeshBasicMaterial({
      color: 0xff2218,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    const beamCoreGeo = new THREE.CylinderGeometry(0.06, 0.06, 1, 8);
    beamCoreGeo.rotateX(Math.PI / 2);
    beamCoreGeo.translate(0, 0, -0.5);
    this.beamCoreMat = new THREE.MeshBasicMaterial({
      color: 0xfff5ec,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    const muzzleFlareGeo = new THREE.SphereGeometry(0.28, 8, 8);
    for (let i = 0; i < 4; i++) {
      const root = new THREE.Group();
      const beamCyl = new THREE.Group();
      beamCyl.add(new THREE.Mesh(beamOuterGeo, this.beamOuterMat));
      beamCyl.add(new THREE.Mesh(beamCoreGeo, this.beamCoreMat));
      root.add(beamCyl);
      const flare = new THREE.Mesh(muzzleFlareGeo, this.beamCoreMat);
      root.add(flare);
      this.playerBeamsGroup.add(root);
      this.playerBeams.push({ root, beamCyl, flare });
    }
    this.scene.add(this.playerBeamsGroup);

    this.beamHitFlare = new THREE.Mesh(
      new THREE.SphereGeometry(1.6, 10, 10),
      new THREE.MeshBasicMaterial({
        color: 0xff8844,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.beamHitFlare.visible = false;
    this.scene.add(this.beamHitFlare);

    this.vfxRes = createVfxResources();
    initCombatVfx(this.scene, this.vfxRes);
    this.greenLaserGeo = createLaserBoltGeometry(10.2, 0.42);
    this.greenLaserMat = createLaserBoltMaterial(0x2bff4f, this.greenLaserGeo.userData.halfLength);

    // Hyperspace vortex shader & 650 starlines
    this.warpTunnel = new THREE.Group();
    this.warpTunnel.visible = false;
    const vortexGeo = new THREE.CylinderGeometry(24, 78, 520, 48, 1, true);
    vortexGeo.rotateX(Math.PI / 2);
    vortexGeo.translate(0, 0, -210);
    this.warpVortexMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } },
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
        varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                     mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        float fbm(vec2 p) {
          float v = 0.0, a = 0.5;
          for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.05; a *= 0.5; }
          return v;
        }
        void main() {
          float angle = vUv.x * 6.2831853;
          vec2 polar = vec2(cos(angle) * 2.2, sin(angle) * 2.2);
          float flow = vUv.y * 5.5 - uTime * 3.8;
          float streak = pow(clamp(fbm(polar * 1.4 + vec2(flow, uTime * 0.4)) * 0.65 +
                                   fbm(polar * 2.8 - vec2(flow * 1.4, -uTime * 0.7)) * 0.55, 0.0, 1.0), 1.8);
          vec3 col = mix(vec3(0.06, 0.22, 0.72), vec3(0.32, 0.82, 1.0), smoothstep(0.25, 0.7, streak));
          col = mix(col, vec3(0.95, 0.99, 1.0), smoothstep(0.72, 0.98, streak));
          float edgeFade = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.75, vUv.y);
          gl_FragColor = vec4(col, streak * edgeFade * uOpacity * 0.85);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false
    });
    this.warpTunnel.add(new THREE.Mesh(vortexGeo, this.warpVortexMat));

    const starlineCount = 650;
    const linePositions = new Float32Array(starlineCount * 6);
    this.warpStarData = [];
    for (let i = 0; i < starlineCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 9 + Math.random() * 88;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      const z = -380 + Math.random() * 405;
      this.warpStarData.push({ x, y, z, speed: 240 + Math.random() * 320 });
      const idx = i * 6;
      linePositions[idx] = x;
      linePositions[idx + 1] = y;
      linePositions[idx + 2] = z;
      linePositions[idx + 3] = x;
      linePositions[idx + 4] = y;
      linePositions[idx + 5] = z - 4;
    }
    this.warpLinesGeo = new THREE.BufferGeometry();
    this.warpLinesGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    this.warpLinesMat = new THREE.LineBasicMaterial({
      color: 0xd8f4ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.warpLines = new THREE.LineSegments(this.warpLinesGeo, this.warpLinesMat);
    this.warpTunnel.add(this.warpLines);
    this.scene.add(this.warpTunnel);
  }

  _initSimulatorState() {
    this.keys = new Set();
    this.mouseDragging = false;
    this.laserToggle = false;
    this.laserBoostActive = false;
    this.boostToggle = false;
    this.beamSoundTimer = 0;
    this.beamSparkTimer = 0;

    this.flightPattern = 'manual'; // 'manual' | 'cruise' | 's_turn' | 'barrel' | 'climb' | 'dive'
    this.patternTime = 0;
    this.moveEnemies = true;
    this.enemyDemoFire = false;
    this.renderMode = null; // null = Auto: each stage's own render mode (360° wrap for panorama stages)
    this.customBackdropLabel = '';
    this.customPresets = [];

    this.warpState = {
      active: false,
      paused: false,
      mode: 'cycle', // 'cycle' | 'out' | 'in'
      ignited: false,
      alignElapsed: 0,
      progress: 0,
      duration: 4.4,
      visualTime: 0,
      destMode: 'same',
      destIndex: 0,
      relocated: false,
      flashInDone: false,
      flashOutDone: false,
      targetYaw: 0,
      targetPitch: 0
    };

    this.enemies = [];
    this.lasers = [];
    this.torpedoes = [];
    this.particles = [];
    this.explosions = [];
    this.jediBlastWaves = [];
    this.jediLight = new THREE.PointLight(0x88e8ff, 0, 750);
    this.scene.add(this.jediLight);

    this.lockedTarget = null;
    this.lockProgress = 0;
    this.leadWorldPos = new THREE.Vector3();

    this._fpsFrames = 0;
    this._fpsAccum = 0;
    this._fps = 60;
    this._ms = 16.7;

    this._tmpVec = new THREE.Vector3();
    this._tmpVec2 = new THREE.Vector3();
    this._tmpVec3 = new THREE.Vector3();
    this._tmpVec4 = new THREE.Vector3();
    this._tmpVec5 = new THREE.Vector3();
    this._tmpVec6 = new THREE.Vector3();
    this._forward = new THREE.Vector3(0, 0, -1);
    this._up = new THREE.Vector3(0, 1, 0);
    this._zNeg = new THREE.Vector3(0, 0, -1);
    this._lookMatrix = new THREE.Matrix4();
    this._targetQuat = new THREE.Quaternion();
  }

  _initInput() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this._syncHudLayout();
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        this._lastTime = performance.now();
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
      if (this.worldBuilder?.isBuilderTabActive()) {
        if ((e.ctrlKey || e.metaKey) && e.code === 'KeyD') {
          e.preventDefault();
          this.worldBuilder.duplicateSelected();
          return;
        }
        if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.shiftKey) {
          e.preventDefault();
          this.worldBuilder.undo();
          return;
        }
        if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey))) {
          e.preventDefault();
          this.worldBuilder.redo();
          return;
        }
        if (e.code === 'Delete' || e.code === 'Backspace') {
          e.preventDefault();
          this.worldBuilder.deleteSelected();
          return;
        }
      }
      this._ensureAudioStarted();
      this.keys.add(e.code);
      if (e.code === 'KeyC') this._cycleCameraMode();
      if (e.code === 'KeyV') this._toggleXWing();
      if (e.code === 'KeyH') this._toggleAllUI();
      if (e.code === 'KeyU') this._toggleGameHud();
      if (e.code === 'KeyM') this._toggleAudio();
      if (e.code === 'KeyN') this._toggleMusic();
      if (e.code === 'KeyJ') this.triggerJediBlast();
      if (e.code === 'KeyX' || e.code === 'KeyR') this.fireTorpedo();
      if (e.code === 'Digit0') this._setRenderMode(null);
      if (e.code === 'Digit1') this._setRenderMode(0);
      if (e.code === 'Digit2') this._setRenderMode(1);
      if (e.code === 'Digit3') this._setRenderMode(2);
      if (e.code === 'BracketLeft') this._stepWorld(-1);
      if (e.code === 'BracketRight') this._stepWorld(1);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    this.canvas.addEventListener('mousedown', (e) => {
      this._ensureAudioStarted();
      if (this.worldBuilder?.handlePointerDown(e)) {
        this._draggingBuilderLayer = true;
        return;
      }
      this.mouseDragging = true;
    });
    this.uiEl = document.getElementById('sim-ui');
    this.uiEl?.addEventListener('pointerdown', () => this._ensureAudioStarted(), { once: true });
    window.addEventListener('mouseup', () => {
      if (this._draggingBuilderLayer) {
        this._draggingBuilderLayer = false;
        this.worldBuilder?.handlePointerUp();
      }
      this.mouseDragging = false;
    });
    window.addEventListener('mousemove', (e) => {
      if (this._draggingBuilderLayer && this.worldBuilder?.handlePointerMove(e)) return;
      if (!this.mouseDragging) return;
      if (this.cameraMode === 'orbit') {
        this.orbitYawOffset -= e.movementX * 0.006;
        this.orbitPitchOffset = THREE.MathUtils.clamp(this.orbitPitchOffset + e.movementY * 0.006, -1.25, 1.25);
      } else if (this.flightPattern === 'manual' && !this.warpState.active) {
        this.yaw -= e.movementX * 0.0032;
        this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * 0.0028, -1.35, 1.35);
      }
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.worldBuilder?.handleWheel(e)) return;
        if (this.cameraMode === 'orbit') {
          this.orbitDist = THREE.MathUtils.clamp(this.orbitDist + e.deltaY * 0.025, 8, 90);
        }
      },
      { passive: true }
    );
  }

  _bindSimulatorUI() {
    this.uiEl = document.getElementById('sim-ui');
    this.worldSelect = document.getElementById('sim-world-select');
    this.warpDestSelect = document.getElementById('sim-warp-dest');
    this.telemetryEl = document.getElementById('sim-telemetry');
    this.warpStatusEl = document.getElementById('sim-warp-status');
    this.warpScrubEl = document.getElementById('sim-warp-scrub');

    this._populateWorldSelects();

    this.worldSelect.addEventListener('change', (e) => this._selectWorldValue(e.target.value));
    this.warpDestSelect.addEventListener('change', (e) => {
      const val = e.target.value;
      if (val === 'same') {
        this.warpState.destMode = 'same';
      } else {
        this.warpState.destMode = 'explicit';
        this.warpState.destIndex = val;
      }
    });
    document.getElementById('sim-prev-world').addEventListener('click', () => this._stepWorld(-1));
    document.getElementById('sim-next-world').addEventListener('click', () => this._stepWorld(1));

    // Render mode pills
    document.querySelectorAll('[data-sim-mode]').forEach((btn) => {
      btn.addEventListener('click', () => this._setRenderMode(btn.dataset.simMode === 'auto' ? null : Number(btn.dataset.simMode)));
    });

    // Camera snap buttons
    document.querySelectorAll('[data-sim-snap]').forEach((btn) => {
      btn.addEventListener('click', () => this._applyCameraSnap(btn.dataset.simSnap));
    });
    document.getElementById('sim-cam-mode').addEventListener('click', () => this._cycleCameraMode());
    document.getElementById('sim-turntable').addEventListener('click', (e) => {
      this.turntable = !this.turntable;
      e.currentTarget.classList.toggle('active', this.turntable);
    });
    document.getElementById('sim-toggle-panels').addEventListener('click', (e) => {
      this.uiEl.classList.toggle('panels-collapsed');
      e.currentTarget.textContent = this.uiEl.classList.contains('panels-collapsed') ? 'SHOW PANELS' : 'HIDE PANELS';
      this._syncHudLayout();
    });
    this.gameHudVisible = true;
    this.xwingVisible = true;
    document.getElementById('sim-xwing-btn')?.addEventListener('click', () => this._toggleXWing());
    document.getElementById('sim-hud-btn').addEventListener('click', () => this._toggleGameHud());
    document.getElementById('sim-toggle-ui').addEventListener('click', () => this._toggleAllUI());
    const musicBtn = document.getElementById('sim-music-btn');
    musicBtn.classList.toggle('active', !this.sound.musicMuted);
    musicBtn.addEventListener('click', () => this._toggleMusic());
    const audioBtn = document.getElementById('sim-audio-btn');
    audioBtn.classList.toggle('active', !this.sound.muted);
    audioBtn.addEventListener('click', () => this._toggleAudio());
    document.getElementById('sim-dpr-btn')?.addEventListener('click', () => this._toggleEcoRes());

    // Sync & wire full-HUD buttons shown when Simulator UI is hidden with [H]
    document.getElementById('btn-music')?.addEventListener('click', () => this._toggleMusic());
    document.getElementById('btn-mute')?.addEventListener('click', () => this._toggleAudio());
    document.getElementById('btn-camera')?.addEventListener('click', () => this._cycleCameraMode());
    document.getElementById('btn-fullscreen')?.addEventListener('click', () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
      else document.exitFullscreen().catch(() => {});
    });
    this._syncMiniHudButtons();
    const topbarEl = document.getElementById('sim-topbar');
    if (topbarEl && typeof ResizeObserver === 'function') {
      this._topbarObserver = new ResizeObserver(() => this._syncHudLayout());
      this._topbarObserver.observe(topbarEl);
    }
    requestAnimationFrame(() => this._syncHudLayout());

    // Flight Pattern controls
    document.getElementById('sim-flight-pattern').addEventListener('change', (e) => {
      this.flightPattern = e.target.value;
      this.patternTime = 0;
    });
    document.getElementById('sim-boost-toggle').addEventListener('click', (e) => {
      this.boostToggle = !this.boostToggle;
      e.currentTarget.classList.toggle('active', this.boostToggle);
    });
    document.getElementById('sim-reset-pose').addEventListener('click', () => this._resetPose());

    // Warp Lab controls
    document.getElementById('sim-warp-cycle').addEventListener('click', () => this.startWarp('cycle'));
    document.getElementById('sim-warp-out').addEventListener('click', () => this.startWarp('out'));
    document.getElementById('sim-warp-in').addEventListener('click', () => this.startWarp('in'));
    document.getElementById('sim-warp-pause').addEventListener('click', (e) => {
      this.warpState.paused = !this.warpState.paused;
      e.currentTarget.textContent = this.warpState.paused ? 'Resume' : 'Pause';
    });
    this.warpScrubEl.addEventListener('input', (e) => {
      const p = Number(e.target.value) / 100;
      this._scrubWarpProgress(p);
    });

    // Enemy Run controls
    document.querySelectorAll('[data-sim-squad]').forEach((btn) => {
      btn.addEventListener('click', () => this.spawnSquadron(btn.dataset.simSquad));
    });
    document.getElementById('sim-clear-enemies').addEventListener('click', () => this.clearEnemies());
    document.getElementById('sim-enemy-move').addEventListener('change', (e) => {
      this.moveEnemies = e.target.checked;
    });
    document.getElementById('sim-enemy-fire').addEventListener('change', (e) => {
      this.enemyDemoFire = e.target.checked;
    });

    // Weapons & VFX buttons
    document.getElementById('sim-laser-btn').addEventListener('click', (e) => {
      this._ensureAudioStarted();
      this.laserToggle = !this.laserToggle;
      e.currentTarget.classList.toggle('active', this.laserToggle);
    });
    document.getElementById('sim-laser-boost').addEventListener('click', (e) => {
      this._ensureAudioStarted();
      this.laserBoostActive = !this.laserBoostActive;
      e.currentTarget.classList.toggle('active', this.laserBoostActive);
    });
    document.getElementById('sim-torpedo-btn').addEventListener('click', () => {
      this._ensureAudioStarted();
      this.fireTorpedo();
    });
    document.getElementById('sim-jedi-btn').addEventListener('click', () => {
      this._ensureAudioStarted();
      this.triggerJediBlast();
    });

    this._bindBackdropDropZone();
    this._bindShaderInputs();
  }

  _populateWorldSelects() {
    const themes = this.env.getThemes();
    const buildGrouped = (sel) => {
      sel.innerHTML = '';
      const spaceGroup = document.createElement('optgroup');
      spaceGroup.label = 'Orbital Space Sectors';
      const atmoGroup = document.createElement('optgroup');
      atmoGroup.label = 'Atmospheric Planetary Skies';
      const panoGroup = document.createElement('optgroup');
      panoGroup.label = '360° Panorama Stages (simulator only)';
      themes.forEach((t, i) => {
        const opt = document.createElement('option');
        opt.value = String(i);
        opt.textContent = `${i + 1}. ${t.name}`;
        (t.panorama ? panoGroup : t.atmosphere ? atmoGroup : spaceGroup).appendChild(opt);
      });
      sel.append(spaceGroup, atmoGroup);
      if (panoGroup.children.length) sel.append(panoGroup);

      if (this.customPresets.length > 0) {
        const customGroup = document.createElement('optgroup');
        customGroup.label = 'Custom Sandbox Worlds';
        this.customPresets.forEach((p, ci) => {
          const opt = document.createElement('option');
          opt.value = `custom:${ci}`;
          opt.textContent = `* ${p.name}`;
          customGroup.appendChild(opt);
        });
        sel.appendChild(customGroup);
      }
    };
    buildGrouped(this.worldSelect);
    buildGrouped(this.warpDestSelect);
    const sameOpt = document.createElement('option');
    sameOpt.value = 'same';
    sameOpt.textContent = '↻ Same Active Stage (Loop)';
    this.warpDestSelect.prepend(sameOpt);
    this.warpDestSelect.value = 'same';
    this.warpState.destMode = 'same';
  }

  _selectWorldValue(val) {
    if (val.startsWith('custom:')) {
      const preset = this.customPresets[Number(val.slice(7))];
      if (!preset) return;
      this.env.setSectorByIndex(preset.baseIndex, this.yaw, this.playerRoot.position, 1);
      this.env.applyLiveOverrides(preset.overrides);
      this._setRenderMode(preset.renderMode ?? null);
      if (preset.customUrl) this.env.setCustomBackdropUrl(preset.customUrl);
      this._syncControlsFromEnv();
      this.hud.showWaveBanner(preset.name, 'CUSTOM SANDBOX PRESET');
      return;
    }
    const idx = Number(val);
    const theme = this.env.setSectorByIndex(idx, this.yaw, this.playerRoot.position, 1);
    this.customBackdropLabel = '';
    // a new stage starts in its own render mode (a forced mode from the buttons would hide a panorama)
    this.env.applyLiveOverrides({ edgeW: -1.0, spanAz: 1.84 });
    this._setRenderMode(null);
    this._syncControlsFromEnv();
    const kind = theme.panorama ? `360° PANORAMA — ${theme.atmosphere ? 'ATMOSPHERE' : 'ORBIT'}` : theme.atmosphere ? 'ATMOSPHERIC WORLD' : 'ORBITAL SPACE SECTOR';
    this.hud.showWaveBanner(theme.name, kind);
  }

  _stepWorld(delta) {
    const count = this.env.getThemeCount();
    const cur = this.env.getCurrentThemeIndex();
    const next = ((cur + delta) % count + count) % count;
    this.worldSelect.value = String(next);
    this._selectWorldValue(String(next));
  }

  /** mode: 0 / 1 / 2 forces that render mode on every stage; null = Auto (each stage's own). */
  _setRenderMode(mode) {
    this.renderMode = mode === null || mode === undefined ? null : Number(mode);
    this.env.applyLiveOverrides({ renderMode: this.renderMode });
    document.querySelectorAll('[data-sim-mode]').forEach((b) => {
      const isAuto = b.dataset.simMode === 'auto';
      b.classList.toggle('active', isAuto ? this.renderMode === null : Number(b.dataset.simMode) === this.renderMode);
    });
    const autoBtn = document.getElementById('sim-mode-auto');
    if (autoBtn) {
      const names = ['16:9', '360°', 'Procedural'];
      autoBtn.textContent = this.renderMode === null ? `0. Auto · ${names[Math.round(this.env.getRenderMode())] || ''}` : '0. Auto';
    }
  }

  _bindBackdropDropZone() {
    const dropEl = document.getElementById('sim-dropzone');
    const fileEl = document.getElementById('sim-backdrop-file');

    const loadFile = (file) => {
      if (!file) return;
      const url = URL.createObjectURL(file);
      this.customBackdropLabel = url;
      this.env.setCustomBackdropUrl(url).then((tex) => {
        if (!tex) return;
        // a very wide image (about 4:1) is a 360° panorama: wrap it around instead of feathering it
        const wide = (tex.userData.aspect || 0) >= 3;
        this._setRenderMode(wide ? 1 : 0);
        this.hud.showWaveBanner(file.name.replace(/\.[^.]+$/, '').toUpperCase(), wide ? 'CUSTOM 360° PANORAMA LOADED' : 'CUSTOM BACKDROP LOADED');
      });
    };

    dropEl.addEventListener('click', () => fileEl.click());
    fileEl.addEventListener('change', (e) => loadFile(e.target.files?.[0]));

    const onDrag = (e, active) => {
      e.preventDefault();
      dropEl.classList.toggle('dragover', active);
    };
    window.addEventListener('dragover', (e) => onDrag(e, true));
    window.addEventListener('dragleave', (e) => onDrag(e, false));
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      dropEl.classList.remove('dragover');
      const file = e.dataTransfer?.files?.[0];
      if (file && file.type.startsWith('image/')) loadFile(file);
    });

    document.getElementById('sim-save-preset').addEventListener('click', () => {
      const snap = this._collectOverridesFromUI();
      const idx = this.customPresets.length + 1;
      const name = `${this.env.getCurrentTheme().name} (DRAFT ${idx})`;
      this.customPresets.push({
        name,
        baseIndex: this.env.getCurrentThemeIndex(),
        overrides: snap,
        customUrl: this.customBackdropLabel || null,
        renderMode: this.renderMode
      });
      this._populateWorldSelects();
      this.worldSelect.value = `custom:${this.customPresets.length - 1}`;
      this.hud.showWaveBanner('SAVED DRAFT', name);
    });
  }

  _bindShaderInputs() {
    const bindRange = (id, key, scale = 1, fmt = (v) => v.toFixed(2)) => {
      const el = document.getElementById(id);
      const valEl = document.getElementById(`${id}-val`);
      el.addEventListener('input', () => {
        const raw = Number(el.value) * scale;
        if (valEl) valEl.textContent = fmt(raw);
        if (key === 'exposure') {
          this.renderer.toneMappingExposure = raw;
        } else {
          this.env.applyLiveOverrides({ [key]: raw });
        }
      });
    };

    const bindColor = (id, key) => {
      const el = document.getElementById(id);
      el.addEventListener('input', () => {
        this.env.applyLiveOverrides({ [key]: el.value });
      });
    };

    bindRange('sim-brightness', 'brightness');
    bindRange('sim-span-az', 'spanAz');
    bindRange('sim-edge-w', 'edgeW');
    bindRange('sim-exposure', 'exposure');
    bindRange('sim-fog', 'fogDensity', 0.00001, (v) => v.toFixed(5));
    bindRange('sim-stars', 'starOpacity');
    bindRange('sim-pano-stars', 'panoStars');
    bindRange('sim-nebula', 'nebulaIntensity');
    bindRange('sim-clouds', 'cloudDensity');
    bindRange('sim-aurora', 'auroraStrength');

    bindColor('sim-col-top', 'atmoTop');
    bindColor('sim-col-mid', 'atmoMid');
    bindColor('sim-col-lhoriz', 'leftHoriz');
    bindColor('sim-col-rhoriz', 'rightHoriz');
    bindColor('sim-col-ground', 'atmoGround');
    bindColor('sim-col-startint', 'starTint');
    bindColor('sim-col-sun', 'sunColor');
    bindColor('sim-col-rim', 'rimColor');

    document.getElementById('sim-atmo-check').addEventListener('change', (e) => {
      this.env.applyLiveOverrides({ atmosphere: e.target.checked });
    });
    document.getElementById('sim-galaxies-check').addEventListener('change', (e) => {
      const checked = e.target.checked;
      this.env.applyLiveOverrides({
        showAtmoGalaxies: checked,
        showSpaceGalaxies: checked
      });
    });

    document.getElementById('sim-reset-theme').addEventListener('click', () => {
      this._selectWorldValue(String(this.env.getCurrentThemeIndex()));
    });

    document.getElementById('sim-copy-json').addEventListener('click', (e) => {
      const btn = e.currentTarget;
      const cfg = this._exportThemeJS();
      navigator.clipboard?.writeText(cfg).then(() => {
        const prev = btn.textContent;
        btn.textContent = 'COPIED!';
        setTimeout(() => { btn.textContent = prev; }, 1400);
      }).catch(() => {});
    });
  }

  _collectOverridesFromUI() {
    const num = (id) => Number(document.getElementById(id).value);
    const str = (id) => document.getElementById(id).value;
    return {
      atmosphere: document.getElementById('sim-atmo-check').checked,
      brightness: num('sim-brightness'),
      spanAz: num('sim-span-az'),
      edgeW: num('sim-edge-w'),
      fogDensity: num('sim-fog') * 0.00001,
      starOpacity: num('sim-stars'),
      panoStars: num('sim-pano-stars'),
      nebulaIntensity: num('sim-nebula'),
      cloudDensity: num('sim-clouds'),
      auroraStrength: num('sim-aurora'),
      atmoTop: str('sim-col-top'),
      atmoMid: str('sim-col-mid'),
      leftHoriz: str('sim-col-lhoriz'),
      rightHoriz: str('sim-col-rhoriz'),
      atmoGround: str('sim-col-ground'),
      starTint: str('sim-col-startint'),
      sunColor: str('sim-col-sun'),
      rimColor: str('sim-col-rim')
    };
  }

  _syncControlsFromEnv() {
    const bdU = this.env.backdropDome.material.uniforms;
    const toHex = (col) => `#${col.getHexString()}`;
    const setRange = (id, val, fmt = (v) => v.toFixed(2)) => {
      const el = document.getElementById(id);
      el.value = String(val);
      const valEl = document.getElementById(`${id}-val`);
      if (valEl) valEl.textContent = fmt(val);
    };

    const isAtmo = this.env.isAtmosphere();
    document.getElementById('sim-atmo-check').checked = isAtmo;
    const hasGal = this.env.mustafarGalaxyGroup.visible || this.env.galaxyMeshes.some((g) => g.visible);
    document.getElementById('sim-galaxies-check').checked = hasGal;

    setRange('sim-brightness', bdU.uBrightness.value);
    setRange('sim-span-az', bdU.uSpanAz ? bdU.uSpanAz.value : 1.84);
    const curEdge = bdU.uEdgeW && bdU.uEdgeW.value >= 0 ? bdU.uEdgeW.value : (isAtmo ? 0.17 : 0.06);
    setRange('sim-edge-w', curEdge);
    setRange('sim-exposure', this.renderer.toneMappingExposure);
    setRange('sim-fog', this.scene.fog.density / 0.00001, (v) => (v * 0.00001).toFixed(5));
    setRange('sim-stars', this.env.getStarBaseOpacity());
    setRange('sim-pano-stars', bdU.uPanoStars.value);
    setRange('sim-nebula', this.env.nebulaDome.material.uniforms.uIntensity.value);
    setRange('sim-clouds', bdU.uCloudDensity.value);
    setRange('sim-aurora', bdU.uAuroraStrength.value);

    document.getElementById('sim-col-top').value = toHex(bdU.uAtmoTop.value);
    document.getElementById('sim-col-mid').value = toHex(bdU.uAtmoMid.value);
    document.getElementById('sim-col-lhoriz').value = toHex(bdU.uLeftHoriz.value);
    document.getElementById('sim-col-rhoriz').value = toHex(bdU.uRightHoriz.value);
    document.getElementById('sim-col-ground').value = toHex(bdU.uAtmoGround.value);
    document.getElementById('sim-col-startint').value = toHex(this.env.starMat.color);
    document.getElementById('sim-col-sun').value = toHex(this.env.sun.color);
    document.getElementById('sim-col-rim').value = toHex(this.env.rimLight.color);
  }

  /**
   * The current stage as a complete SECTOR_THEMES / PANORAMA_SECTORS entry: every field of the base stage,
   * with the live panel values on top. (It used to emit only the tuned fields, without bg, the nebula and
   * asteroid colours or the panorama settings, so a pasted entry broke applyTheme.)
   */
  _exportThemeJS() {
    const t = this.env.getCurrentTheme();
    const o = this._collectOverridesFromUI();
    const num = (h) => parseInt(String(h).replace('#', ''), 16);
    const theme = {
      ...t,
      id: `${t.id}_tuned`,
      atmosphere: o.atmosphere,
      bg: this.scene.background.getHex(),
      sunColor: num(o.sunColor),
      rimColor: num(o.rimColor),
      atmoTop: num(o.atmoTop),
      atmoMid: num(o.atmoMid),
      leftHoriz: num(o.leftHoriz),
      rightHoriz: num(o.rightHoriz),
      atmoGround: num(o.atmoGround),
      cloudDensity: Number(o.cloudDensity.toFixed(2)),
      auroraStrength: Number(o.auroraStrength.toFixed(2)),
      starOpacity: Number(o.starOpacity.toFixed(2)),
      ...(t.panorama ? { panoStars: Number(o.panoStars.toFixed(2)) } : {}),
      starTint: num(o.starTint),
      nebulaIntensity: Number(o.nebulaIntensity.toFixed(2)),
      fogDensity: Number(o.fogDensity.toFixed(6)),
      brightness: Number(o.brightness.toFixed(2))
    };
    if (this.customBackdropLabel) theme.image = './assets/backgrounds/REPLACE_WITH_YOUR_IMAGE.jpg';
    // colours as 0x literals, ready to paste into a JS array
    const colourKeys = new Set(['bg', 'sunColor', 'rimColor', 'asteroidColor', 'nebulaA', 'nebulaB', 'nebulaC', 'atmoTop', 'atmoMid', 'leftHoriz', 'rightHoriz', 'atmoGround', 'cloudLight', 'cloudDark', 'auroraTint', 'starTint']);
    const lines = Object.entries(theme)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `  ${k}: ${colourKeys.has(k) && typeof v === 'number' ? `0x${v.toString(16).padStart(6, '0')}` : JSON.stringify(v)}`);
    return `{\n${lines.join(',\n')}\n}`;
  }

  _applyCameraSnap(snap) {
    this.flightPattern = 'manual';
    document.getElementById('sim-flight-pattern').value = 'manual';
    this.turntable = false;
    document.getElementById('sim-turntable').classList.remove('active');
    const baseYaw = this.env.getBackdropYaw();
    if (snap === 'front') { this.yaw = baseYaw; this.pitch = 0; }
    else if (snap === 'left') { this.yaw = baseYaw + 0.7; this.pitch = 0; }
    else if (snap === 'right') { this.yaw = baseYaw - 0.7; this.pitch = 0; }
    else if (snap === 'rear') { this.yaw = baseYaw + Math.PI; this.pitch = 0; }
    else if (snap === 'zenith') { this.yaw = baseYaw; this.pitch = 1.32; }
    else if (snap === 'nadir') { this.yaw = baseYaw; this.pitch = -1.25; }
    this.roll = 0;
    this.visualBank = 0;
  }

  _syncPlayerModelVisibility() {
    this.playerModel.visible = this.xwingVisible && this.cameraMode !== 'cockpit';
  }

  _toggleXWing() {
    this.xwingVisible = !this.xwingVisible;
    this._syncPlayerModelVisibility();
    document.getElementById('sim-xwing-btn')?.classList.toggle('active', this.xwingVisible);
  }

  _cycleCameraMode() {
    const order = ['chase', 'cockpit', 'orbit'];
    this.cameraMode = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this._syncPlayerModelVisibility();
    document.getElementById('sim-cam-mode').textContent = `CAM: ${this.cameraMode.toUpperCase()}`;
    this._syncMiniHudButtons();
  }

  _toggleGameHud() {
    this.gameHudVisible = !this.gameHudVisible;
    this.hud.hudEl.classList.toggle('sim-minimal', !this.gameHudVisible);
    document.getElementById('sim-hud-btn')?.classList.toggle('active', this.gameHudVisible);
    this._syncHudLayout();
  }

  _syncHudLayout() {
    if (!this.uiEl || !this.hud?.hudEl) return;
    const uiHidden = this.uiEl.classList.contains('hidden-all');
    const panelsCollapsed = this.uiEl.classList.contains('panels-collapsed');
    const docked = !uiHidden && !panelsCollapsed;
    this.hud.hudEl.classList.toggle('sim-docked', docked);
    this.hud.hudEl.classList.toggle('sim-topbar-only', !uiHidden && panelsCollapsed);
    this.uiEl.classList.toggle('hud-bottom-active', docked && this.gameHudVisible);

    const topbarH = document.getElementById('sim-topbar')?.offsetHeight || 40;
    this.hud.hudEl.style.setProperty('--sim-hud-top', `${topbarH + 10}px`);

    if (docked && this.gameHudVisible) {
      const hudTopH = this.hud.hudEl.querySelector('.hud-top')?.offsetHeight || 90;
      const dockEl = document.getElementById('wb-asset-dock');
      const dockOpen = dockEl && !dockEl.classList.contains('hidden');
      const vitalsH = this.hud.hudEl.querySelector('.hud-vitals')?.offsetHeight || 82;
      const weaponsH = this.hud.hudEl.querySelector('.hud-weapons')?.offsetHeight || 130;
      const sideBottomClear = dockOpen ? 6 : Math.max(vitalsH, weaponsH) + 34;
      const topGap = hudTopH + 10;
      this.uiEl.style.setProperty('--sim-panel-top-gap', `${topGap}px`);
      this.uiEl.style.setProperty('--sim-panel-max-h', `calc(100% - ${topGap + sideBottomClear}px)`);
    } else {
      this.uiEl.style.removeProperty('--sim-panel-top-gap');
      this.uiEl.style.removeProperty('--sim-panel-max-h');
    }
  }

  _syncMiniHudButtons() {
    const hudMusicBtn = document.getElementById('btn-music');
    if (hudMusicBtn) {
      hudMusicBtn.textContent = `MUSIC: ${this.sound.musicMuted ? 'OFF' : 'ON'}`;
      hudMusicBtn.classList.toggle('active', !this.sound.musicMuted);
    }
    const hudMuteBtn = document.getElementById('btn-mute');
    if (hudMuteBtn) {
      hudMuteBtn.textContent = `AUDIO: ${this.sound.muted ? 'OFF' : 'ON'}`;
      hudMuteBtn.classList.toggle('active', !this.sound.muted);
    }
    const hudCamBtn = document.getElementById('btn-camera');
    if (hudCamBtn) {
      hudCamBtn.textContent = `CAM: ${this.cameraMode.toUpperCase()}`;
    }
  }

  _toggleEcoRes() {
    this.ecoMode = !this.ecoMode;
    const dpr = this.ecoMode ? 1.0 : Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    const btn = document.getElementById('sim-dpr-btn');
    if (btn) {
      btn.textContent = this.ecoMode ? 'RES: ECO 1×' : 'RES: HD';
      btn.classList.toggle('active', this.ecoMode);
    }
  }

  _toggleAllUI() {
    this.uiEl.classList.toggle('hidden-all');
    this._syncHudLayout();
    if (this.worldBuilder?._selectionFrame) {
      this.worldBuilder._updateSelectionFrame();
      if (this.uiEl.classList.contains('hidden-all')) {
        this.worldBuilder._selectionFrame.visible = false;
      }
    }
  }

  _ensureAudioStarted() {
    this.sound.init();
    if (!this._musicStarted && !this.sound.musicMuted && !this.sound.muted) {
      this._musicStarted = true;
      this.sound.startMusic(1);
    }
  }

  _toggleAudio() {
    this.sound.init();
    const muted = !this.sound.muted;
    this.sound.setMuted(muted);
    document.getElementById('sim-audio-btn')?.classList.toggle('active', !muted);
    this._syncMiniHudButtons();
    if (!muted && !this.sound.musicMuted && this.sound.musicAudio.paused) {
      this.sound.startMusic(1);
    }
  }

  _toggleMusic() {
    this.sound.init();
    const muted = !this.sound.musicMuted;
    this.sound.setMusicMuted(muted);
    if (!muted) {
      this._musicStarted = true;
      this.sound.startMusic(1);
    }
    document.getElementById('sim-music-btn')?.classList.toggle('active', !muted);
    this._syncMiniHudButtons();
  }

  _resetPose() {
    this.yaw = this.env.getBackdropYaw();
    this.pitch = 0;
    this.roll = 0;
    this.visualBank = 0;
    this.playerRoot.position.set(0, 0, 120);
    this.playerRoot.rotation.set(0, this.yaw, 0, 'YXZ');
  }

  startWarp(mode = 'cycle') {
    this._ensureAudioStarted();
    const ws = this.warpState;
    ws.active = true;
    ws.paused = false;
    ws.mode = mode;
    ws.alignElapsed = 0;
    ws.visualTime = 0;
    ws.flashInDone = false;
    ws.flashOutDone = false;
    document.getElementById('sim-warp-pause').textContent = 'Pause';

    if (mode === 'in') {
      ws.ignited = true;
      ws.progress = 0.56;
      ws.relocated = false;
      this.warpTunnel.visible = true;
      this.hud.setWarpFx(true);
      this.hud.showWaveBanner('WARP-IN DROP TEST', 'DROPPING INTO DESTINATION SECTOR');
    } else {
      ws.ignited = false;
      ws.progress = 0;
      ws.relocated = false;
      ws.targetPitch = this.env.isAtmosphere() ? 0.54 : 0;
      ws.targetYaw = this.env.isAtmosphere() ? this.yaw : this.env.getBackdropYaw() + Math.PI * 0.85;
      this.warpTunnel.visible = false;
      this.hud.showWaveBanner(
        this.env.isAtmosphere() ? 'BREAKING ATMOSPHERE' : 'ALIGNING JUMP VECTOR',
        mode === 'out' ? 'TESTING WARP-OUT ESCAPE' : 'TESTING FULL WARP CYCLE'
      );
    }
  }

  _relocateWarpStage() {
    const ws = this.warpState;
    if (ws.destMode === 'same') {
      // Loop back into the same active world with live overrides/custom backdrop preserved
      this.env.applyLiveOverrides({ backdropYaw: this.yaw });
      const theme = this.env.getCurrentTheme();
      this.hud.showWaveBanner(`RE-ENTERING: ${theme.name}`, 'SAME-STAGE WARP LOOP');
      return;
    }

    const val = String(ws.destIndex);
    if (val.startsWith('custom:')) {
      this.worldSelect.value = val;
      this._selectWorldValue(val);
      return;
    }
    const idx = Number(val) || 0;
    const destTheme = this.env.setSectorByIndex(idx, this.yaw, this.playerRoot.position, 2);
    this.worldSelect.value = String(idx);
    this._syncControlsFromEnv();
    this.hud.showWaveBanner(`DROPPING: ${destTheme.name}`, 'WARP-IN EMERGENCE');
  }

  _scrubWarpProgress(progress) {
    const ws = this.warpState;
    ws.active = true;
    ws.paused = true;
    ws.ignited = true;
    ws.progress = THREE.MathUtils.clamp(progress, 0, 1);
    document.getElementById('sim-warp-pause').textContent = 'Resume';
    this.warpTunnel.visible = ws.progress > 0.01 && ws.progress < 0.99;
    this.hud.setWarpFx(ws.progress > 0.05 && ws.progress < 0.96);

    if (ws.progress >= 0.5 && !ws.relocated) {
      ws.relocated = true;
      this._relocateWarpStage();
    } else if (ws.progress < 0.5 && ws.relocated) {
      ws.relocated = false;
    }
    this._applyWarpVisuals(ws.progress, 0.016);
  }

  _updateWarp(dt) {
    const ws = this.warpState;
    if (!ws.active) {
      if (this.warpStatusEl.textContent !== 'IDLE') this.warpStatusEl.textContent = 'IDLE';
      return;
    }
    if (ws.paused) {
      this.warpStatusEl.textContent = `PAUSED ${Math.round(ws.progress * 100)}%`;
      return;
    }

    let yawDiff = ws.targetYaw - this.yaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

    if (!ws.ignited) {
      ws.alignElapsed += dt;
      this.warpStatusEl.textContent = 'ALIGN';
      this.yaw += Math.sign(yawDiff) * Math.min(Math.abs(yawDiff), 4.6 * dt);
      this.pitch = THREE.MathUtils.lerp(this.pitch, ws.targetPitch, Math.min(1, dt * 5.2));
      this.playerRoot.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
      this.speed = this.cruiseSpeed * 1.25;
      this._forward.set(0, 0, -1).applyQuaternion(this.playerRoot.quaternion);
      this.playerRoot.position.addScaledVector(this._forward, this.speed * dt);
      if ((Math.abs(yawDiff) < 0.12 && Math.abs(this.pitch - ws.targetPitch) < 0.09) || ws.alignElapsed >= 1.15) {
        ws.ignited = true;
        ws.progress = 0;
        this.warpTunnel.visible = true;
        this.hud.setWarpFx(true);
        this.sound.playHyperspaceJump(ws.duration);
        this.hud.showWaveBanner('ENTERING HYPERSPACE', ws.mode === 'out' ? 'WARP-OUT SEQUENCE' : 'TRANSIT ACTIVE');
      }
      return;
    }

    ws.visualTime += dt;
    ws.progress = Math.min(1, ws.progress + dt / ws.duration);
    // Only touch the DOM when the displayed value changes (avoids per-frame style/layout work)
    const pct = Math.round(ws.progress * 100);
    if (pct !== this._lastWarpPct) {
      this._lastWarpPct = pct;
      this.warpScrubEl.value = String(pct);
      this.warpStatusEl.textContent = `${ws.progress < 0.5 ? 'OUT' : 'IN'} ${pct}%`;
    }

    if (ws.mode === 'out' && ws.progress >= 0.48) {
      ws.paused = true;
      document.getElementById('sim-warp-pause').textContent = 'Resume';
      this.warpStatusEl.textContent = 'HOLD VORTEX (48%)';
      return;
    }

    if (ws.progress >= 0.5 && !ws.relocated) {
      ws.relocated = true;
      this._relocateWarpStage();
    }

    this._applyWarpVisuals(ws.progress, dt);

    if (ws.progress >= 1) {
      ws.active = false;
      this.warpTunnel.visible = false;
      this.hud.setWarpFx(false);
      this._applyWorldWarpScale(1.0);
      this.speed = this.cruiseSpeed;
      this.warpStatusEl.textContent = 'DONE';
    }
  }

  _applyWarpVisuals(progress, dt) {
    const ws = this.warpState;
    const warpCurve = Math.sin(progress * Math.PI);
    this.speed = this.cruiseSpeed + warpCurve * 380;
    if (ws.relocated) this.pitch = THREE.MathUtils.lerp(this.pitch, 0, Math.min(1, dt * 5));
    this.playerRoot.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this._forward.set(0, 0, -1).applyQuaternion(this.playerRoot.quaternion);
    if (!ws.paused) this.playerRoot.position.addScaledVector(this._forward, this.speed * dt);

    this.warpTunnel.position.copy(this.playerRoot.position);
    this.warpTunnel.quaternion.copy(this.playerRoot.quaternion);

    if (progress >= 0.14 && !ws.flashInDone && !ws.paused) {
      ws.flashInDone = true;
      this.hud.flashWarpBurst();
    }
    if (progress >= 0.86 && !ws.flashOutDone && !ws.paused) {
      ws.flashOutDone = true;
      this.hud.flashWarpBurst();
    }

    let starStretch = 0.05;
    let vortexOpacity = 0;
    if (progress < 0.14) starStretch = (progress / 0.14) * 0.12;
    else if (progress < 0.30) {
      const t = (progress - 0.14) / 0.16;
      starStretch = 0.12 + t * 0.88;
      vortexOpacity = t;
    } else if (progress < 0.74) {
      starStretch = 1.0;
      vortexOpacity = 1.0;
    } else {
      const t = (progress - 0.74) / 0.26;
      starStretch = Math.max(0.02, 1 - Math.pow(t, 0.85));
      vortexOpacity = Math.max(0, 1 - t * 1.35);
    }

    this.warpVortexMat.uniforms.uTime.value = ws.visualTime;
    this.warpVortexMat.uniforms.uOpacity.value = vortexOpacity;
    const lineLen = 0.6 + starStretch * 78;
    const speedFactor = 0.15 + starStretch * 1.85;
    this.warpLinesMat.opacity = Math.min(0.95, 0.25 + starStretch * 0.75) * (progress > 0.94 ? (1 - progress) / 0.06 : 1);

    const posAttr = this.warpLinesGeo.attributes.position;
    const arr = posAttr.array;
    for (let i = 0; i < this.warpStarData.length; i++) {
      const s = this.warpStarData[i];
      if (!ws.paused) {
        s.z += s.speed * speedFactor * dt;
        if (s.z > 28) s.z = -380 - Math.random() * 40;
      }
      const idx = i * 6;
      arr[idx] = s.x; arr[idx + 1] = s.y; arr[idx + 2] = s.z;
      arr[idx + 3] = s.x; arr[idx + 4] = s.y; arr[idx + 5] = s.z - lineLen;
    }
    posAttr.needsUpdate = true;

    if (progress < 0.12) this._applyWorldWarpScale(1.0);
    else if (progress < 0.34) this._applyWorldWarpScale(Math.pow(1 - (progress - 0.12) / 0.22, 1.8));
    else if (progress < 0.74) this._applyWorldWarpScale(0.001);
    else this._applyWorldWarpScale(0.05 + 0.95 * (1 - Math.pow(1 - (progress - 0.74) / 0.26, 1.7)));
  }

  _applyWorldWarpScale(scale) {
    const visible = scale > 0.02;
    const starBase = this.env.getStarBaseOpacity();
    this.env.stars.material.opacity = starBase * Math.min(1, scale * 1.4);
    this.env.stars.visible = visible && starBase > 0.01;
    this.env.deepSpaceGroup.visible = visible;
    const fade = Math.min(1, scale * 1.35);
    this.env.setWarpFade(fade);
    this.worldBuilder?.setFade(fade);
    for (const ast of this.env.asteroids) {
      ast.mesh.visible = visible && !ast.destroyed;
      ast.mesh.scale.setScalar(Math.max(0.001, scale));
    }
  }

  spawnSquadron(presetKey = 'patrol') {
    this.clearEnemies();
    const variants = ENEMY_PRESETS[presetKey] || ENEMY_PRESETS.patrol;
    variants.forEach((variant, idx) => {
      const meta = ENEMY_META[variant];
      const mesh = createTieShip(variant);
      const spreadX = (idx - (variants.length - 1) * 0.5) * 32;
      const offset = new THREE.Vector3(spreadX, (idx % 2 === 0 ? 1 : -1) * 14, -220 - idx * 28);
      offset.applyQuaternion(this.playerRoot.quaternion);
      mesh.position.copy(this.playerRoot.position).add(offset);
      mesh.lookAt(this.playerRoot.position);
      this.scene.add(mesh);
      this.enemies.push({
        variant,
        label: meta.label,
        mesh,
        hp: 100,
        maxHp: 100,
        speed: meta.speed,
        turnRate: meta.turnRate,
        hitRadius: meta.hitRadius,
        flankSign: idx % 2 === 0 ? 1 : -1,
        vertSign: idx % 3 === 0 ? 1 : -1,
        aiMode: 'attack',
        evadeTimer: 0,
        fireTimer: 0.9 + Math.random() * 1.2,
        weaveSeed: Math.random() * Math.PI * 2,
        empTriggered: false,
        empTimer: 0,
        empVelocity: null,
        empArcLines: null,
        empGroup: null
      });
    });
    this.lockedTarget = this.enemies[0] || null;
  }

  clearEnemies() {
    for (const e of this.enemies) {
      if (e.empArcLines) {
        for (const item of e.empArcLines) {
          item.geo.dispose();
          item.sparkMat.dispose();
        }
      }
      if (e.empArcMat) e.empArcMat.dispose();
      this.scene.remove(e.mesh);
    }
    this.enemies.length = 0;
    this.lockedTarget = null;
  }

  fireTorpedo() {
    const startPos = new THREE.Vector3(0, -0.4, -3.5)
      .applyQuaternion(this.playerRoot.quaternion)
      .add(this.playerRoot.position);
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerRoot.quaternion);
    const { group, haloMat } = createTorpedoMesh(this.vfxRes);
    group.position.copy(startPos);
    this.scene.add(group);
    this.torpedoes.push({
      mesh: group,
      haloMat,
      vel: dir.multiplyScalar(175),
      target: this.lockedTarget || this.enemies[0] || null,
      life: 4.5
    });
    this.sound.playTorpedoLaunch();
  }

  triggerJediBlast() {
    if (this.jediBlastWaves.length > 0) return;
    const origin = this.playerRoot.position.clone();
    const group = new THREE.Group();
    group.position.copy(origin);
    group.quaternion.copy(this.playerRoot.quaternion);

    const outerMat = createJediWaveMaterial(0x38ccff, 0xf2fdff, 1.0);
    const outerSphere = new THREE.Mesh(this.vfxRes.jediSphereGeo, outerMat);
    outerSphere.frustumCulled = false;
    group.add(outerSphere);

    const innerMat = createJediWaveMaterial(0x7ae8ff, 0xffffff, 0.85);
    const innerSphere = new THREE.Mesh(this.vfxRes.jediSphereGeo, innerMat);
    innerSphere.scale.setScalar(0.84);
    innerSphere.frustumCulled = false;
    group.add(innerSphere);

    const ringGeo = new THREE.PlaneGeometry(2.4, 2.4);
    const ringFrontMat = createJediRingMaterial(0x4dd2ff, 0xf4fdff, false);
    const ringFront = new THREE.Mesh(ringGeo, ringFrontMat);
    ringFront.position.z = -0.35;
    ringFront.scale.setScalar(0.92);
    ringFront.frustumCulled = false;
    group.add(ringFront);

    const ringArcMat = createJediRingMaterial(0x4dd2ff, 0xf4fdff, true);
    const ringArc = new THREE.Mesh(ringGeo, ringArcMat);
    ringArc.rotation.x = -Math.PI * 0.34;
    ringArc.frustumCulled = false;
    group.add(ringArc);

    const mistCount = 160;
    const mistPos = new Float32Array(mistCount * 3);
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < mistCount; i++) {
      const y = 1 - (i / (mistCount - 1)) * 2;
      const rSlice = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      const jitter = 0.96 + Math.random() * 0.08;
      mistPos[i * 3] = Math.cos(theta) * rSlice * jitter;
      mistPos[i * 3 + 1] = y * jitter;
      mistPos[i * 3 + 2] = -Math.abs(Math.sin(theta) * rSlice) * jitter - 0.04;
    }
    const mistGeo = new THREE.BufferGeometry();
    mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPos, 3));
    const mistMat = new THREE.PointsMaterial({
      map: this.vfxRes.blueSparkTex,
      color: 0xbef6ff,
      size: 0.48,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const mistPoints = new THREE.Points(mistGeo, mistMat);
    mistPoints.frustumCulled = false;
    group.add(mistPoints);

    group.scale.setScalar(1.2);
    this.scene.add(group);
    this.jediLight.position.copy(origin);
    this.jediLight.intensity = 52;

    this.jediBlastWaves.push({
      group,
      origin,
      elapsed: 0,
      duration: 2.35,
      radius: 1.2,
      maxRadius: 1250,
      outerMat,
      innerMat,
      ringFrontMat,
      ringArcMat,
      ringGeo,
      mistGeo,
      mistMat
    });

    this.hud.flashJediBlast();
    this.sound.playJediBlast();
    spawnImpactSparks(this.scene, this.particles, origin, 0xa8f4ff, 16, 0.65, 58);
  }

  _triggerEnemyMalfunction(e) {
    if (e.empTriggered) return;
    e.empTriggered = true;
    e.empTimer = 1.0;
    e.empSparkTimer = 0.06;
    e.empArcFlickerTimer = 0.07;
    e.empVelocity = new THREE.Vector3(0, 0, -1).applyQuaternion(e.mesh.quaternion).multiplyScalar(e.speed);

    const zones = ['wing', 'hull', 'surface'];
    const empGroup = new THREE.Group();
    const arcMat = new THREE.LineBasicMaterial({
      color: 0xd8fbff,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const arcCount = 1 + Math.floor(Math.random() * 2);
    const arcLines = [];
    for (let k = 0; k < arcCount; k++) {
      const zone = zones[Math.floor(Math.random() * zones.length)];
      const pts = buildEnemyArcPoints(e.variant, zone);
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(lineGeo, arcMat);
      empGroup.add(line);

      const sparkMat = new THREE.SpriteMaterial({
        map: this.vfxRes.empSparkTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0.98,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const sparkSprite = new THREE.Sprite(sparkMat);
      const anchor = pts[Math.floor(pts.length / 2)].clone();
      sparkSprite.position.copy(anchor);
      const sSize = 3.0 + Math.random() * 1.3;
      sparkSprite.scale.set(sSize, sSize, 1);
      empGroup.add(sparkSprite);
      arcLines.push({ line, geo: lineGeo, sparkSprite, sparkMat, zone, anchorLocal: anchor });
    }
    e.mesh.add(empGroup);
    e.empGroup = empGroup;
    e.empArcMat = arcMat;
    e.empArcLines = arcLines;
    this.sound.playEmpZap();
  }

  _updateFlight(dt) {
    if (this.turntable) {
      this.yaw += dt * 0.42;
      this.playerRoot.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
      return;
    }

    const isBoost = this.boostToggle || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const targetSpeed = isBoost ? this.boostSpeed : this.cruiseSpeed;
    this.speed = THREE.MathUtils.lerp(this.speed, targetSpeed, Math.min(1, dt * 4));

    if (this.flightPattern === 'manual') {
      let yawRate = 0;
      let pitchRate = 0;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) yawRate += 1.65;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) yawRate -= 1.65;
      if (this.keys.has('ArrowUp')) pitchRate += 1.25;
      if (this.keys.has('ArrowDown')) pitchRate -= 1.25;
      if (this.keys.has('KeyW')) this.speed = Math.min(this.boostSpeed, this.speed + 55 * dt);
      if (this.keys.has('KeyS')) this.speed = Math.max(18, this.speed - 55 * dt);
      this.yaw += yawRate * dt;
      this.pitch = THREE.MathUtils.clamp(this.pitch + pitchRate * dt, -1.35, 1.35);
      this.visualBank = THREE.MathUtils.lerp(this.visualBank, THREE.MathUtils.clamp(yawRate * 0.3, -0.55, 0.55), dt * 6);
    } else {
      this.patternTime += dt;
      const t = this.patternTime;
      if (this.flightPattern === 'cruise') {
        this.pitch = THREE.MathUtils.lerp(this.pitch, 0, dt * 2.5);
        this.visualBank = THREE.MathUtils.lerp(this.visualBank, 0, dt * 3);
      } else if (this.flightPattern === 's_turn') {
        const turn = Math.sin(t * 1.1) * 0.85;
        this.yaw += turn * dt;
        this.pitch = Math.sin(t * 0.7) * 0.14;
        this.visualBank = THREE.MathUtils.lerp(this.visualBank, -turn * 0.55, dt * 6);
      } else if (this.flightPattern === 'barrel') {
        this.yaw += Math.cos(t * 0.9) * 1.1 * dt;
        this.pitch = Math.sin(t * 1.4) * 0.36;
        this.roll += 2.6 * dt;
      } else if (this.flightPattern === 'climb') {
        this.pitch = THREE.MathUtils.lerp(this.pitch, 0.52, dt * 2.5);
        this.yaw += 0.25 * dt;
        this.visualBank = THREE.MathUtils.lerp(this.visualBank, -0.15, dt * 3);
      } else if (this.flightPattern === 'dive') {
        this.pitch = THREE.MathUtils.lerp(this.pitch, -0.45 + Math.sin(t * 0.6) * 0.22, dt * 2.5);
        this.yaw -= 0.35 * dt;
        this.visualBank = THREE.MathUtils.lerp(this.visualBank, 0.25, dt * 3);
      }
    }

    if (this.flightPattern !== 'barrel') this.roll = THREE.MathUtils.lerp(this.roll, 0, dt * 4);
    this.playerRoot.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
    this.playerModel.rotation.z = this.visualBank;

    this._forward.set(0, 0, -1).applyQuaternion(this.playerRoot.quaternion);
    this.playerRoot.position.addScaledVector(this._forward, this.speed * dt);

    const wingAngles = isBoost ? [0.16, -0.16, -0.16, 0.16] : [0.27, -0.27, -0.27, 0.27];
    this.playerModel.userData.wings.forEach((w, i) => {
      w.rotation.z = THREE.MathUtils.lerp(w.rotation.z, wingAngles[i], dt * 8);
    });
    const flameScale = 0.75 + (this.speed / this.boostSpeed) * 1.2 + Math.random() * 0.2;
    for (const flame of this.playerModel.userData.engineFlames) {
      flame.scale.set(1, 1, flameScale);
    }
  }

  _raySphereIntersect(origin, dir, center, radius) {
    const oc = this._tmpVec3.copy(origin).sub(center);
    const b = oc.dot(dir);
    const c = oc.lengthSq() - radius * radius;
    const disc = b * b - c;
    if (disc < 0) return -1;
    const t = -b - Math.sqrt(disc);
    if (t >= 0) return t;
    const t2 = -b + Math.sqrt(disc);
    return t2 >= 0 ? t2 : -1;
  }

  _updateWeaponsAndVfx(dt) {
    const boosted = this.laserBoostActive;
    this.playerModel.userData.setLaserBoostGlow(boosted, performance.now() * 0.001);
    const firing = this.laserToggle || this.keys.has('Space');
    this.beamOuterMat.color.setHex(boosted ? 0x38c8ff : 0xff2218);
    this.beamCoreMat.color.setHex(boosted ? 0xf4fcff : 0xfff5ec);
    this.beamHitFlare.material.color.setHex(boosted ? 0x77ebff : 0xff8844);

    if (firing && !this.warpState.active) {
      this.playerBeamsGroup.visible = true;
      if (this.playerModel.userData.setMuzzleGlow) {
        this.playerModel.userData.setMuzzleGlow(0.75 + Math.random() * 0.25, boosted);
      }
      this.playerRoot.updateMatrixWorld(true);
      this._forward.set(0, 0, -1).applyQuaternion(this.playerRoot.quaternion);

      const rayOrigin = this.playerRoot.position;
      const rayDir = this._tmpVec.copy(this._forward);
      const aimDotMin = boosted ? 0.94 : 0.965;
      if (this.lockedTarget) {
        const toEnemy = this._tmpVec2.copy(this.lockedTarget.mesh.position).sub(rayOrigin);
        const dist = toEnemy.length();
        if (dist > 5 && dist < 750) {
          toEnemy.divideScalar(dist);
          if (this._forward.dot(toEnemy) > aimDotMin) {
            rayDir.copy(toEnemy);
          }
        }
      }

      const maxRange = 750;
      const enemyHitPad = boosted ? 4.0 : 2.0;
      let closestDist = maxRange;
      let hitEnemyIdx = -1;
      let hitAsteroid = null;

      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        const t = this._raySphereIntersect(rayOrigin, rayDir, e.mesh.position, e.hitRadius + enemyHitPad);
        if (t >= 0 && t < closestDist) {
          closestDist = t;
          hitEnemyIdx = i;
          hitAsteroid = null;
        }
      }

      for (const ast of this.env.asteroids) {
        if (ast.destroyed) continue;
        const t = this._raySphereIntersect(rayOrigin, rayDir, ast.mesh.position, ast.radius + (boosted ? 1.2 : 0));
        if (t >= 0 && t < closestDist) {
          if (boosted && ast.radius <= SMALL_ASTEROID_MAX_RADIUS) {
            ast.destroyed = true;
            ast.mesh.visible = false;
            spawnExplosionVfx(this.scene, this.vfxRes, this.explosions, ast.mesh.position, Math.max(0.7, ast.radius * 0.12), true);
            spawnImpactSparks(this.scene, this.particles, ast.mesh.position, 0x80ecff, 12, 0.5, 48);
            this.sound.playExplosion(0.65);
            continue;
          }
          closestDist = t;
          hitEnemyIdx = -1;
          hitAsteroid = ast;
        }
      }

      const beamEnd = this._tmpVec4.copy(rayOrigin).addScaledVector(rayDir, closestDist);
      const pulse = (0.85 + Math.random() * 0.35) * (boosted ? 1.85 : 1.0);
      const startPos = this._tmpVec5;
      const beamVec = this._tmpVec6;

      for (let i = 0; i < 4; i++) {
        const muzzle = this.playerModel.userData.muzzleOffsets[i];
        const { root, beamCyl, flare } = this.playerBeams[i];
        muzzle.getWorldPosition(startPos);
        beamVec.copy(beamEnd).sub(startPos);
        const len = Math.max(1, beamVec.length());
        beamVec.divideScalar(len);
        root.position.copy(startPos);
        beamCyl.quaternion.setFromUnitVectors(this._zNeg, beamVec);
        beamCyl.scale.set(pulse, pulse, len);
        flare.scale.setScalar(pulse);
      }

      this.beamSparkTimer -= dt;
      if (hitEnemyIdx !== -1) {
        const enemy = this.enemies[hitEnemyIdx];
        this.beamHitFlare.visible = true;
        this.beamHitFlare.position.copy(beamEnd);
        this.beamHitFlare.scale.setScalar((0.9 + Math.random() * 0.6) * (boosted ? 1.7 : 1.0));
        if (this.beamSparkTimer <= 0) {
          this.beamSparkTimer = boosted ? 0.035 : 0.05;
          spawnImpactSparks(this.scene, this.particles, beamEnd, boosted ? 0x80ecff : 0xff5533, boosted ? 6 : 3, boosted ? 0.35 : 0.25, boosted ? 38 : 28);
        }
        enemy.hp -= (boosted ? 315 : 105) * dt;
        if (enemy.hp <= 0) {
          const sc = enemy.variant === 'vader' ? 2.2 : enemy.variant === 'bomber' ? 1.5 : 1.0;
          spawnExplosionVfx(this.scene, this.vfxRes, this.explosions, enemy.mesh.position, sc, boosted);
          this.sound.playExplosion(sc);
          this.scene.remove(enemy.mesh);
          this.enemies.splice(hitEnemyIdx, 1);
          if (this.lockedTarget === enemy) this.lockedTarget = this.enemies[0] || null;
        }
      } else if (hitAsteroid) {
        this.beamHitFlare.visible = true;
        this.beamHitFlare.position.copy(beamEnd);
        this.beamHitFlare.scale.setScalar((0.6 + Math.random() * 0.4) * (boosted ? 1.5 : 1.0));
        if (this.beamSparkTimer <= 0) {
          this.beamSparkTimer = boosted ? 0.04 : 0.06;
          spawnImpactSparks(this.scene, this.particles, beamEnd, boosted ? 0x77ebff : 0xffaa44, boosted ? 4 : 2, 0.26, 28);
        }
      } else {
        this.beamHitFlare.visible = false;
      }

      this.beamSoundTimer -= dt;
      if (this.beamSoundTimer <= 0) {
        this.beamSoundTimer = boosted ? 0.075 : 0.11;
        this.sound.playXWingLaser(boosted);
      }
    } else {
      this.playerBeamsGroup.visible = false;
      this.beamHitFlare.visible = false;
      if (this.playerModel.userData.setMuzzleGlow) {
        this.playerModel.userData.setMuzzleGlow(0, boosted);
      }
    }

    // Update torpedoes (homing + glowing plasma exhaust trail + explosion impact)
    for (let i = this.torpedoes.length - 1; i >= 0; i--) {
      const tp = this.torpedoes[i];
      tp.life -= dt;
      if (tp.target && this.enemies.includes(tp.target)) {
        const desired = this._tmpVec2.copy(tp.target.mesh.position).sub(tp.mesh.position).normalize();
        const curDir = this._tmpVec3.copy(tp.vel).normalize();
        curDir.lerp(desired, Math.min(1, dt * 5.2)).normalize();
        tp.vel.copy(curDir).multiplyScalar(195);
      }
      tp.mesh.position.addScaledVector(tp.vel, dt);
      if (Math.random() < 0.78) {
        spawnImpactSparks(this.scene, this.particles, tp.mesh.position, 0xff66ff, 1, 0.35, 18, 0.45);
      }

      let done = tp.life <= 0;
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        if (tp.mesh.position.distanceTo(e.mesh.position) < e.hitRadius + 4.0) {
          done = true;
          const sc = e.variant === 'vader' ? 2.2 : e.variant === 'bomber' ? 1.5 : 1.1;
          spawnExplosionVfx(this.scene, this.vfxRes, this.explosions, e.mesh.position, sc, false);
          this.sound.playExplosion(sc);
          this.scene.remove(e.mesh);
          this.enemies.splice(j, 1);
          break;
        }
      }
      if (!done) {
        for (const ast of this.env.asteroids) {
          if (!ast.destroyed && tp.mesh.position.distanceTo(ast.mesh.position) < ast.radius + 3) {
            done = true;
            if (ast.radius <= SMALL_ASTEROID_MAX_RADIUS) {
              ast.destroyed = true;
              ast.mesh.visible = false;
              spawnExplosionVfx(this.scene, this.vfxRes, this.explosions, ast.mesh.position, Math.max(0.75, ast.radius * 0.12), false);
            } else {
              spawnExplosionVfx(this.scene, this.vfxRes, this.explosions, tp.mesh.position, 1.0, false);
            }
            this.sound.playExplosion(0.95);
            break;
          }
        }
      }
      if (done) {
        tp.haloMat.dispose();
        this.scene.remove(tp.mesh);
        this.torpedoes.splice(i, 1);
      }
    }

    // Update front-hemisphere Patronus Jedi Blast Waves (2-phase emergence + EMP arcs)
    for (let i = this.jediBlastWaves.length - 1; i >= 0; i--) {
      const w = this.jediBlastWaves[i];
      w.elapsed += dt;
      const t = Math.min(1, w.elapsed / w.duration);

      w.origin.copy(this.playerRoot.position);
      w.group.position.copy(w.origin);
      w.group.quaternion.copy(this.playerRoot.quaternion);
      this.jediLight.position.copy(w.origin);

      if (t < 0.32) {
        const u = t / 0.32;
        w.radius = 1.2 + 14.8 * (u * (2 - u));
      } else {
        const u = (t - 0.32) / 0.68;
        w.radius = 16.0 + (w.maxRadius - 16.0) * Math.pow(u, 1.9);
      }
      w.group.scale.setScalar(w.radius);

      const fade = t < 0.68 ? 1.0 : Math.max(0, 1.0 - (t - 0.68) / 0.32);
      w.outerMat.uniforms.uTime.value = w.elapsed;
      w.outerMat.uniforms.uOpacity.value = 1.0 * fade;
      w.innerMat.uniforms.uTime.value = w.elapsed + 0.35;
      w.innerMat.uniforms.uOpacity.value = 0.85 * fade;
      w.ringFrontMat.uniforms.uTime.value = w.elapsed;
      w.ringFrontMat.uniforms.uOpacity.value = 0.95 * fade;
      w.ringArcMat.uniforms.uTime.value = w.elapsed;
      w.ringArcMat.uniforms.uOpacity.value = 0.95 * fade;
      w.mistMat.size = Math.min(2.4, 0.45 + w.radius * 0.005);
      w.mistMat.opacity = 0.48 * fade;
      this.jediLight.intensity = 52 * fade;

      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        if (!e.empTriggered && e.mesh.position.distanceTo(w.origin) <= w.radius + e.hitRadius) {
          this._triggerEnemyMalfunction(e);
        }
      }

      for (const ast of this.env.asteroids) {
        if (ast.destroyed || ast.radius > SMALL_ASTEROID_MAX_RADIUS) continue;
        if (ast.mesh.position.distanceTo(w.origin) <= w.radius + ast.radius) {
          ast.destroyed = true;
          ast.mesh.visible = false;
          spawnImpactSparks(this.scene, this.particles, ast.mesh.position, 0xa8f4ff, 12, 0.55, 52);
        }
      }

      if (t >= 1) {
        this.scene.remove(w.group);
        w.outerMat.dispose();
        w.innerMat.dispose();
        w.ringFrontMat.dispose();
        w.ringArcMat.dispose();
        w.ringGeo.dispose();
        w.mistGeo.dispose();
        w.mistMat.dispose();
        this.jediLight.intensity = 0;
        this.jediBlastWaves.splice(i, 1);
      }
    }
  }

  _updateEnemies(dt) {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.empTriggered) {
        e.empTimer -= dt;
        e.mesh.position.addScaledVector(e.empVelocity, dt);
        if (e.empArcLines) {
          e.empArcFlickerTimer -= dt;
          if (e.empArcFlickerTimer <= 0) {
            e.empArcFlickerTimer = 0.06 + Math.random() * 0.04;
            for (const item of e.empArcLines) {
              const pts = buildEnemyArcPoints(e.variant, item.zone);
              item.geo.setFromPoints(pts);
              item.anchorLocal.copy(pts[Math.floor(pts.length / 2)]);
              item.sparkSprite.position.copy(item.anchorLocal);
              const s = 2.6 + Math.random() * 1.8;
              item.sparkSprite.scale.set(s, s, 1);
            }
          }
        }
        e.empSparkTimer -= dt;
        if (e.empSparkTimer <= 0) {
          e.empSparkTimer = 0.05;
          spawnImpactSparks(this.scene, this.particles, e.mesh.position, 0x99f2ff, 2, 0.28, 22, 0.3);
        }
        if (e.empTimer <= 0) {
          const sc = e.variant === 'vader' ? 2.2 : e.variant === 'bomber' ? 1.5 : 1.0;
          spawnExplosionVfx(this.scene, this.vfxRes, this.explosions, e.mesh.position, sc, true);
          this.sound.playExplosion(sc);
          if (e.empArcLines) {
            for (const item of e.empArcLines) {
              item.geo.dispose();
              item.sparkMat.dispose();
            }
          }
          if (e.empArcMat) e.empArcMat.dispose();
          this.scene.remove(e.mesh);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      if (!this.moveEnemies) continue;
      const toPlayer = this._tmpVec.copy(this.playerRoot.position).sub(e.mesh.position);
      const dist = toPlayer.length();
      if (dist > 0.001) toPlayer.divideScalar(dist);

      if (dist < 82 && e.aiMode === 'attack') {
        e.aiMode = 'evade';
        e.evadeTimer = 2.4;
      } else if (e.aiMode === 'evade') {
        e.evadeTimer -= dt;
        if (e.evadeTimer <= 0 || dist > 260) e.aiMode = 'attack';
      }

      const desired = this._tmpVec2;
      const t = performance.now() * 0.00055 + e.weaveSeed;
      if (e.aiMode === 'attack') {
        desired.set(-toPlayer.z * e.flankSign, 0.25 * e.vertSign + Math.sin(t) * 0.14, toPlayer.x * e.flankSign);
        desired.addScaledVector(toPlayer, dist > 160 ? 0.85 : 0.22);
      } else {
        desired.set(-toPlayer.x + Math.sin(t * 1.4) * 0.55 * e.flankSign, 0.4 * e.vertSign, -toPlayer.z);
      }
      if (desired.lengthSq() < 0.001) desired.copy(toPlayer);
      desired.normalize();

      this._lookMatrix.lookAt(e.mesh.position, this._tmpVec3.copy(e.mesh.position).add(desired), this._up);
      this._targetQuat.setFromRotationMatrix(this._lookMatrix);
      e.mesh.quaternion.slerp(this._targetQuat, Math.min(1, e.turnRate * dt * 2.2));
      const fwd = this._tmpVec3.set(0, 0, -1).applyQuaternion(e.mesh.quaternion);
      e.mesh.position.addScaledVector(fwd, e.speed * dt);

      if (this.enemyDemoFire) {
        e.fireTimer -= dt;
        if (e.fireTimer <= 0 && dist < 420) {
          e.fireTimer = 1.6;
          const bolt = new THREE.Mesh(this.greenLaserGeo, this.greenLaserMat);
          bolt.position.copy(e.mesh.position);
          bolt.lookAt(this.playerRoot.position);
          this.scene.add(bolt);
          this.lasers.push({ mesh: bolt, vel: toPlayer.clone().multiplyScalar(220), life: 1.5 });
        }
      }
    }

    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      l.life -= dt;
      l.mesh.position.addScaledVector(l.vel, dt);
      if (l.life <= 0) {
        this.scene.remove(l.mesh);
        this.lasers.splice(i, 1);
      }
    }

    this.lockedTarget = this.enemies[0] || null;
    if (this.lockedTarget) this.leadWorldPos.copy(this.lockedTarget.mesh.position);
  }

  _updateCamera(dt) {
    this.playerRoot.updateMatrixWorld(true);
    const prevFov = this.camera.fov;
    let targetFov;
    let chaseBack = 13.0;
    if (this.warpState.ignited) {
      const progress = this.warpState.progress;
      let fovKick = 0;
      if (progress >= 0.12 && progress < 0.32) {
        const t = (progress - 0.12) / 0.2;
        fovKick = t * t * (3 - 2 * t);
      } else if (progress >= 0.32 && progress < 0.74) {
        fovKick = 1;
      } else if (progress >= 0.74) {
        const t = 1 - (progress - 0.74) / 0.26;
        fovKick = t * t * (3 - 2 * t);
      }
      targetFov = 68 + fovKick * 38;
      chaseBack = 13.0 + fovKick * 3.0;
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 16));
    } else {
      const speedRatio = Math.max(0, (this.speed - 20) / (this.boostSpeed - 20));
      targetFov = 66 + speedRatio * 18;
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 10));
    }
    if (Math.abs(this.camera.fov - prevFov) > 1e-4) {
      this.camera.updateProjectionMatrix();
    }

    if (this.cameraMode === 'cockpit') {
      const cockpitPos = this._tmpVec4
        .set(0, 0.72, -0.8)
        .applyQuaternion(this.playerRoot.quaternion)
        .add(this.playerRoot.position);
      this.camera.position.copy(cockpitPos);
      this.camera.quaternion.copy(this.playerRoot.quaternion);
    } else if (this.cameraMode === 'orbit') {
      const ox = Math.sin(this.orbitYawOffset) * Math.cos(this.orbitPitchOffset) * this.orbitDist;
      const oy = Math.sin(this.orbitPitchOffset) * this.orbitDist;
      const oz = Math.cos(this.orbitYawOffset) * Math.cos(this.orbitPitchOffset) * this.orbitDist;
      const camOffset = this._tmpVec4.set(ox, oy, oz).applyQuaternion(this.playerRoot.quaternion);
      this.camera.position.copy(this.playerRoot.position).add(camOffset);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(this.playerRoot.position);
    } else {
      // Match main game: level 3rd-person chase cam parallel to ship forward axis so lasers converge inside reticle
      const camOffset = this._tmpVec4.set(0, 2.7, chaseBack).applyQuaternion(this.playerRoot.quaternion);
      const desiredPos = this._tmpVec.copy(this.playerRoot.position).add(camOffset);
      this.cameraSmoothPos.lerp(desiredPos, Math.min(1, dt * 24));
      const lookAhead = this._tmpVec5
        .set(0, 2.7, -220)
        .applyQuaternion(this.playerRoot.quaternion)
        .add(this.playerRoot.position);
      this.camera.position.copy(this.cameraSmoothPos);
      this.camera.up.set(0, 1, 0).applyQuaternion(this.playerRoot.quaternion);
      this.camera.lookAt(lookAhead);
    }

    this.env.stars.position.copy(this.camera.position);
    this.env.deepSpaceGroup.position.copy(this.camera.position);
  }

  _updateTelemetry(dt) {
    this._fpsFrames += 1;
    this._fpsAccum += dt;
    if (this._fpsAccum >= 0.35) {
      this._fps = Math.round(this._fpsFrames / this._fpsAccum);
      this._ms = (this._fpsAccum / this._fpsFrames) * 1000;
      this._fpsFrames = 0;
      this._fpsAccum = 0;
      const info = this.renderer.info.render;
      const hdg = (((-this.yaw * 180) / Math.PI) % 360 + 360) % 360;
      const pitchDeg = Math.round((this.pitch * 180) / Math.PI);
      this.telemetryEl.textContent =
        `${this._fps} FPS (${this._ms.toFixed(1)}ms) | ${info.calls} calls | ${Math.round(info.triangles / 1000)}k tris | HDG ${hdg.toFixed(0)}° P ${pitchDeg}°`;
    }
  }

  _animate(now) {
    requestAnimationFrame(this._animate);
    if (document.hidden) {
      this._lastTime = now;
      return;
    }
    const dt = Math.min(0.05, (now - this._lastTime) / 1000);
    this._lastTime = now;

    if (this.warpState.active) {
      this._updateWarp(dt);
    } else {
      this._updateFlight(dt);
    }
    this._updateEnemies(dt);
    this._updateWeaponsAndVfx(dt);
    this.worldBuilder?.update(dt);
    updateParticlesAndExplosions(this.scene, this.particles, this.explosions, dt);
    this._updateCamera(dt);

    this.hud.update(dt, {
      score: 0,
      kills: 0,
      highScore: 0,
      wave: this.env.getCurrentThemeIndex() + 1,
      waveLabel: this.env.getCurrentTheme().name,
      shield: 100,
      maxShield: 100,
      hull: 100,
      maxHull: 100,
      laserEnergy: 100,
      boostEnergy: 100,
      speed: this.speed,
      torpedoes: 6,
      maxTorpedoes: 6,
      jediBlasts: 3,
      maxJediBlasts: 3,
      jediBlastTestMode: true,
      laserBoostTimer: this.laserBoostActive ? 5.0 : 0,
      laserBoostMax: 5.0,
      incomingMissile: false,
      lockedTarget: this.lockedTarget,
      lockProgress: this.lockedTarget ? 0.65 : 0,
      leadWorldPos: this.leadWorldPos,
      enemies: this.enemies,
      powerups: [],
      jediBlastWaves: this.jediBlastWaves,
      playerMesh: this.playerRoot,
      camera: this.camera,
      yaw: this.yaw,
      pitch: this.pitch
    });

    this._updateTelemetry(dt);
    this.renderer.render(this.scene, this.camera);
  }
}
