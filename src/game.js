import * as THREE from 'three';
import { SoundEngine } from './audio.js';
import { buildSpaceEnvironment } from './environment.js';
import { HudManager } from './hud.js';
import { Cockpit, COCKPIT_EYE } from './cockpit.js';
import {
  CRUISER_DESIGNS,
  createGunboat,
  createGunboatTurret,
  createPowerupMesh,
  createRebelCruiser,
  createRebelTransport,
  createTieShip,
  createXWing,
  GUNBOAT_DESIGNS,
  GUNBOAT_TURRET_MOUNTS,
  GUNBOAT_SCALE
} from './models.js';
import {
  CombatVfx,
  LightPool,
  ShieldBubble,
  createLaserBoltGeometry,
  createLaserBoltMaterial,
  createShardGeometry,
  createShardMaterial,
  createNullLight,
  createStarburstTexture,
  createTorpedoRig
} from './fx.js';
import { AdaptiveResolution, rememberGpuInfo, resolveQuality } from './quality.js';
import { DIFFICULTIES, getDifficultyId, setDifficultyId, readHighScore, writeHighScore } from './difficulty.js';
import { ManeuverSystem, MANEUVER_KEYS, FLARE_KEY } from './maneuvers.js';
import { GalaxyMap } from './galaxy-map.js';
import { getShipTextures, setShipDetail } from './ship-kit.js';
import { LeaderboardUI } from './leaderboard-ui.js';

// EXIT GAME from a paused mission: how long to wait for the leaderboard's answer, and how long to show it
const EXIT_SUBMIT_WAIT_MS = 6000;
const EXIT_MESSAGE_MS = 2200;

const ARENA_RADIUS = 1200; // beyond this: "leaving combat zone" warning, the pilot keeps full control
const ARENA_TURN_RADIUS = 1400; // beyond this: automatic U-turn back towards the centre
const POWERUP_PULL_RANGE = 165;
const MAX_LASER_BOOST_TIME = 10.0;
const SMALL_ASTEROID_MAX_RADIUS = 10.5;
const JEDI_BLAST_TEST_UNLIMITED = false;
const MAX_JEDI_BLASTS = 3;
const ENEMY_LASER_CAPACITY = 256;
// Enemy laser balance. In the original game every in-flight enemy bolt shared one scratch vector as
// its velocity, so bolts were knocked off course every frame and almost never hit (~0.4% of shots at
// wave 4, against ~5% once fixed). Bolts now fly true; two knobs per difficulty level keep the fight fair
// (see difficulty.js): enemyAimSpread (more bolts streak past as near misses) and enemyLaserDamage.
const EMP_ZONES = ['wing', 'hull', 'surface'];
const CRUISE_WING_ANGLES = [0.04, -0.04, -0.04, 0.04];
const BOOST_WING_ANGLES = [0.16, -0.16, -0.16, 0.16];
const ATTACK_WING_ANGLES = [0.27, -0.27, -0.27, 0.27];
const _ONE = new THREE.Vector3(1, 1, 1);
const MUSIC_MUTED_KEY = 'sw_rogue_music_muted';
const MOUSE_LOCK_KEY = 'sw_rogue_mouse_lock';
/** True for elements that take typed text, where game keys must not fire. */
const isTypingTarget = (el) => Boolean(el && (el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT'));
// gunboat hull contact (see _gunboatContact)
const GUNBOAT_HULL_RADIUS = 7.2 * GUNBOAT_SCALE;
const _gbRel = new THREE.Vector3();
const _gbFwd = new THREE.Vector3();
const _gbInvQ = new THREE.Quaternion();

const OBJECTIVE_LABELS = {
  escort: 'ESCORT THE TRANSPORT',
  defend: 'DEFEND THE CRUISER',
  survive: 'HOLD THE LINE'
};

const ENEMY_SPECS = {
  fighter: {
    label: 'TIE FIGHTER',
    hp: 40,
    speed: 22,
    turnRate: 1.05,
    fireRate: 1.65,
    score: 150,
    hitRadius: 4.8,
    damage: 10
  },
  interceptor: {
    label: 'TIE INTERCEPTOR',
    hp: 58,
    speed: 28,
    turnRate: 1.3,
    fireRate: 1.25,
    score: 260,
    hitRadius: 5.0,
    damage: 13
  },
  bomber: {
    label: 'TIE BOMBER',
    hp: 115,
    speed: 15,
    turnRate: 0.75,
    fireRate: 2.0,
    score: 400,
    hitRadius: 6.0,
    damage: 16
  },
  vader: {
    label: 'TIE ADVANCED X1',
    hp: 290,
    speed: 30,
    turnRate: 1.35,
    fireRate: 0.95,
    score: 1200,
    hitRadius: 5.6,
    damage: 16
  }
};

export class StarfighterGame {
  constructor(canvas) {
    this.canvas = canvas;
    // Quality tier (auto-detected low-end devices get lighter settings; see quality.js)
    this.quality = resolveQuality();
    document.body.classList.toggle('low-fx', this.quality.lowFxCss);
    this.sound = new SoundEngine();
    let musicMuted = false;
    try {
      musicMuted = localStorage.getItem(MUSIC_MUTED_KEY) === '1';
    } catch {
      /* storage blocked */
    }
    this.hud = new HudManager({ dpr: this.quality.hudDpr, fps: this.quality.hudFps });
    // Galaxy map shown during hyperspace jumps (scanner view; hold SPACE for the hologram)
    this.galaxyMap = new GalaxyMap(document.getElementById('hud'));
    // Shared leaderboards: pilot name, the board on L, game-over results, live presence (leaderboard-ui.js)
    this.leaderboard = new LeaderboardUI(this);
    this.visitedSectors = []; // sector ids in the order this run visited them
    this.warpExtraHold = 0; // extra seconds of deep-hyperspace cruise still to spend (see _updateHyperspace)
    this._warpMapHeld = false;
    this._warpMapExtended = false;
    // Dashboard, struts and the ship's nose, shown in cockpit view
    this.cockpit = new Cockpit(this);
    this._warmCockpit = false;

    // Three.js Renderer, Scene, Camera
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.quality.antialias,
      powerPreference: 'high-performance'
    });
    rememberGpuInfo(this.renderer.getContext()); // now, before there is work queued that it would have to wait for
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    // Dynamic resolution: drops the pixel ratio on slow devices, restores it when there is headroom
    this.adaptiveRes = new AdaptiveResolution(this.renderer, this.quality);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.2, 16000);

    // Environment
    this.env = buildSpaceEnvironment(this.scene, this.renderer, {
      starCount: this.quality.starCount,
      preloadAllBackdrops: this.quality.tier !== 'low',
      halfPanoramas: this.quality.halfPanoramas
    });

    // Player X-Wing container (physics transform) + visual model (banks during turns)
    this.playerRoot = new THREE.Group();
    this.playerRoot.rotation.order = 'YXZ';
    setShipDetail(this.quality.shipDetail); // before the first ship is built
    this.playerModel = createXWing({ boostLight: this.quality.boostLight });
    this.playerRoot.add(this.playerModel);
    // On the root, not the model: hiding the model (cockpit view, death) would take the light with it, and a changed number
    // of lights rebuilds every lit shader (measured: a one-second freeze)
    const { boostLight } = this.playerModel.userData;
    if (boostLight) this.playerRoot.add(boostLight);
    this.scene.add(this.playerRoot);
    // Deflector-shield glow where shots strike while shields are up (and during Jedi invincibility)
    this.playerRoot.updateMatrixWorld(true);
    this.shieldFx = new ShieldBubble(this.playerModel);
    // Set when a Jedi wave is launched; the X-Wing takes no damage until the next wave begins
    this.jediInvulnerable = false;

    // Game State
    this.mode = 'menu'; // 'menu' | 'playing' | 'paused' | 'gameover'
    this.cameraMode = 'chase'; // 'chase' | 'cockpit'
    this.autoAim = true;
    this.autoStab = true;

    this.score = 0;
    // Difficulty level (difficulty.js): chosen on the launch screen, fixed for the whole mission
    this.difficultyId = getDifficultyId();
    this.diff = DIFFICULTIES[this.difficultyId];
    this.continuesLeft = this.diff.continues;
    this.highScore = readHighScore(this.difficultyId);
    // Risk & reward (see _awardScore): kill streak, per-wave clock and hull-damage flag for wave bonuses
    this.streak = 0;
    this.bestStreak = 0;
    this._waveClock = 0;
    this._waveHullHit = false;
    this._waveBonusGiven = true;
    this.kills = 0;
    this.wave = 1;
    this.waveLabel = 'TIE PATROL';
    this.waveClearTimer = 0;

    // Player stats
    this.maxShield = 100;
    this.maxHull = 100;
    this.shield = 100;
    this.hull = 100;
    this.shieldRegenDelay = 0;
    this.laserEnergy = 100;
    this.laserBoostTimer = 0;
    this.laserBoostMax = 5.0;
    this.boostEnergy = 100;
    this.maxTorpedoes = 6;
    this.torpedoes = 6;
    this.torpedoRegenTimer = 0;
    this.jediBlasts = 0;
    this.jediBlastPendingWarp = false;
    this.jediPostBlastDelay = 0;
    this._lastJediGrantWave = 0;
    this.continueGraceTimer = 0;

    // Flight state
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.yawVel = 0;
    this.pitchVel = 0;
    this.noPitchTimer = 0;
    this.speed = 46;
    this.minSpeed = 20;
    this.cruiseSpeed = 46;
    this.maxSpeed = 72;
    this.boostSpeed = 112;
    this.cameraShake = 0;
    this.visualBank = 0;
    this.fireCooldown = 0;
    this.torpedoCooldown = 0;
    this.cannonIndex = 0;

    // Targeting
    this.lockedTarget = null;
    this.lockProgress = 0;
    this.lockBeepTimer = 0;
    this.manualTargetTimer = 0;
    this._focusExtend = false; // focus assist is flying out after a pass on a gunboat (see _updatePlayer)
    this._zoneWarnTimer = 0; // seconds until the "leaving combat zone" warning may repeat
    this._zoneTurnAt = ARENA_TURN_RADIUS; // distance of the next automatic U-turn (see _updateArenaEdge)
    this.leadWorldPos = new THREE.Vector3();

    // Dynamic entity pools
    this.enemies = [];
    this._tactics = { timer: 6 };
    // Objective waves (escort / defend / survive): the Rebel ships to protect and the active objective
    this.friendlies = [];
    this.departures = []; // saved Rebel ships on their way into hyperspace
    this.objective = null;
    this.lasers = [];
    this._laserFree = []; // recycled bolt objects (see _newLaser): firing allocates nothing in steady play
    this._laserStart = new THREE.Vector3();
    this.torpedoesList = [];
    this.enemyMissiles = [];
    this.maneuvers = new ManeuverSystem(this);
    this.powerups = [];
    this.jediBlastWaves = [];

    // Fixed light budget: every PointLight is created up-front and never added/removed, so the
    // scene's light count is constant and lit shaders compile exactly once (see fx.js LightPool).
    if (this.quality.jediLight) {
      this.jediLight = new THREE.PointLight(0x88eeff, 0, 560);
      this.scene.add(this.jediLight);
    } else {
      this.jediLight = createNullLight();
    }
    this.lightPool = new LightPool(this.scene, this.quality.explosionLights);

    // Soft sprite textures (explosion fire/smoke/flash textures are generated inside CombatVfx)
    this.blueSparkTex = this._createRadialTexture([
      [0, 'rgba(255,255,255,1)'],
      [0.45, 'rgba(130,228,255,0.9)'],
      [1, 'rgba(30,130,255,0)']
    ]);
    this.empSparkTex = this._createRadialTexture([
      [0, 'rgba(255,255,255,1)'],
      [0.36, 'rgba(215,252,255,0.98)'],
      [0.68, 'rgba(70,210,255,0.72)'],
      [1, 'rgba(0,140,255,0)']
    ]);
    this.expRingGeo = new THREE.RingGeometry(0.65, 1.35, 36);
    this.expDebrisGeo = createShardGeometry();
    this.expDebrisMat = createShardMaterial();

    // Pooled combat VFX: every spark / fire puff / ember / shrapnel piece / flash in the game is drawn
    // by a handful of instanced batches (one draw call each) instead of one Mesh + Material per particle.
    this.vfx = new CombatVfx(
      this.scene,
      {
        expRingGeo: this.expRingGeo,
        expDebrisGeo: this.expDebrisGeo,
        expDebrisMat: this.expDebrisMat
      },
      this.quality,
      this.lightPool
    );
    this.explosions = this.vfx.explosions;

    // Shared projectile geometries & materials
    // TIE blaster bolts: glowing capsule with a white-hot core (see createLaserBoltMaterial)
    this.greenLaserGeo = createLaserBoltGeometry(10.2, 0.42);
    this.greenLaserMat = createLaserBoltMaterial(0x2bff4f, this.greenLaserGeo.userData.halfLength);


    this.enemyMissileGeo = new THREE.ConeGeometry(0.45, 2.2, 8);
    this.enemyMissileGeo.rotateX(-Math.PI / 2);
    this.enemyMissileMat = new THREE.MeshBasicMaterial({ color: 0xff6b22 });

    // All enemy laser bolts share one InstancedMesh (1 draw call); torpedo/missile meshes are recycled
    this.enemyLaserMesh = new THREE.InstancedMesh(this.greenLaserGeo, this.greenLaserMat, ENEMY_LASER_CAPACITY);
    this.enemyLaserMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.enemyLaserMesh.frustumCulled = false;
    this.enemyLaserMesh.count = 0;
    this.scene.add(this.enemyLaserMesh);
    this._laserMatrix = new THREE.Matrix4();
    // Proton torpedo rigs (core, halo, corona, ribbon trail), pooled and created up front so their
    // shaders compile with everything else at load
    this._torpedoStarTex = createStarburstTexture();
    this._torpedoRigs = [];
    for (let i = 0; i < 4; i++) this._torpedoRigs.push(this._createTorpedoRig());
    this._missilePool = [];

    // Continuous 4-cannon laser beam system (stretches from wingtip cannons to target point)
    this.playerBeamsGroup = new THREE.Group();
    this.playerBeamsGroup.visible = false;
    this.playerBeams = [];

    const beamOuterGeo = new THREE.CylinderGeometry(0.15, 0.15, 1, 8);
    beamOuterGeo.rotateX(Math.PI / 2);
    beamOuterGeo.translate(0, 0, -0.5);
    const beamOuterMat = new THREE.MeshBasicMaterial({
      color: 0xff2218,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.beamOuterMat = beamOuterMat;

    const beamCoreGeo = new THREE.CylinderGeometry(0.06, 0.06, 1, 8);
    beamCoreGeo.rotateX(Math.PI / 2);
    beamCoreGeo.translate(0, 0, -0.5);
    const beamCoreMat = new THREE.MeshBasicMaterial({
      color: 0xfff5ec,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.beamCoreMat = beamCoreMat;

    const muzzleFlareGeo = new THREE.SphereGeometry(0.28, 8, 8);
    for (let i = 0; i < 4; i++) {
      const root = new THREE.Group();
      const beamCyl = new THREE.Group();
      beamCyl.add(new THREE.Mesh(beamOuterGeo, beamOuterMat));
      beamCyl.add(new THREE.Mesh(beamCoreGeo, beamCoreMat));
      root.add(beamCyl);

      // Keep muzzle flare outside Z-scaled beamCyl so it never stretches behind the ship/camera
      const flare = new THREE.Mesh(muzzleFlareGeo, beamCoreMat);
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

    this.beamSoundTimer = 0;
    this.beamSparkTimer = 0;
    this.beamOverheated = false;
    this._zNeg = new THREE.Vector3(0, 0, -1);

    // Hyperspace Warp System: GLSL swirling vortex tunnel + 650 dynamic LineSegments starlines
    this.isWarping = false;
    this.warpIgnited = false;
    this.warpAlignElapsed = 0;
    this.warpElapsed = 0;
    this.warpVisualTime = 0;
    this.warpDuration = 4.4;
    this.warpRelocated = false;
    this.warpEnemiesSpawned = false;
    this.warpFlashInDone = false;
    this.warpFlashOutDone = false;
    this.warpTargetYaw = 0;
    this.warpTargetPitch = 0;
    this.awaitingNextWave = false;
    this.postWarpDelay = 0;
    this.currentSectorName = this.env.getCurrentSectorName();
    this.warpTunnel = new THREE.Group();
    this.warpTunnel.visible = false;

    // 1. Swirling Hyperspace Tunnel Shader Mesh
    const vortexGeo = new THREE.CylinderGeometry(24, 78, 520, 48, 1, true);
    vortexGeo.rotateX(Math.PI / 2);
    vortexGeo.translate(0, 0, -210);
    this.warpVortexMat = new THREE.ShaderMaterial({
      defines: { OCTAVES: this.quality.warpOctaves },
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 }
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
        varying vec2 vUv;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < OCTAVES; i++) {
            v += a * noise(p);
            p *= 2.05;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          float angle = vUv.x * 6.2831853;
          vec2 polar = vec2(cos(angle) * 2.2, sin(angle) * 2.2);
          float flow = vUv.y * 5.5 - uTime * 3.8;
          float n1 = fbm(polar * 1.4 + vec2(flow, uTime * 0.4));
          float n2 = fbm(polar * 2.8 - vec2(flow * 1.4, -uTime * 0.7));
          float streak = pow(clamp(n1 * 0.65 + n2 * 0.55, 0.0, 1.0), 1.8);

          vec3 deepBlue = vec3(0.06, 0.22, 0.72);
          vec3 cyan = vec3(0.32, 0.82, 1.0);
          vec3 whiteHot = vec3(0.95, 0.99, 1.0);
          vec3 col = mix(deepBlue, cyan, smoothstep(0.25, 0.7, streak));
          col = mix(col, whiteHot, smoothstep(0.72, 0.98, streak));

          // Fade smoothly at tunnel entrance and exit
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
    this.warpVortexMesh = new THREE.Mesh(vortexGeo, this.warpVortexMat);
    this.warpTunnel.add(this.warpVortexMesh);

    // 2. 650 Crisp Vector Starlines (single draw call LineSegments that stretch & contract cleanly)
    const starlineCount = 650;
    const linePositions = new Float32Array(starlineCount * 6);
    this.warpStarData = [];
    for (let i = 0; i < starlineCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 9 + Math.random() * 88;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      const z = -380 + Math.random() * 405;
      this.warpStarData.push({ x, y, z, speed: 240 + Math.random() * 320 });

      const idx = i * 6;
      linePositions[idx] = x;
      linePositions[idx + 1] = y;
      linePositions[idx + 2] = z;
      linePositions[idx + 3] = x;
      linePositions[idx + 4] = y;
      linePositions[idx + 5] = z - 1;
    }
    this.warpLinesGeo = new THREE.BufferGeometry();
    this.warpLinesGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    this.warpLinesMat = new THREE.LineBasicMaterial({
      color: 0xd8f4ff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false
    });
    this.warpLines = new THREE.LineSegments(this.warpLinesGeo, this.warpLinesMat);
    this.warpTunnel.add(this.warpLines);
    this.scene.add(this.warpTunnel);

    // Input state
    this.keys = new Set();
    this.lastMousePos = null;
    this.mouseDelta = { x: 0, y: 0 };
    let lockPref = null;
    try {
      lockPref = localStorage.getItem(MOUSE_LOCK_KEY);
    } catch {
      /* storage unavailable */
    }
    this._mouseLockPref = lockPref !== '0'; // on unless the pilot turned it off
    this.mouseDownLeft = false;
    this.mouseDownRight = false;

    // Reusable math vectors
    this._tmpVec = new THREE.Vector3();
    this._tmpVec2 = new THREE.Vector3();
    this._tmpVec3 = new THREE.Vector3();
    this._sndVec = new THREE.Vector3();
    this._screenVec = new THREE.Vector3();
    this._sndRight = new THREE.Vector3();
    this._tmpVec4 = new THREE.Vector3();
    this._tmpVec5 = new THREE.Vector3();
    this._tmpVec6 = new THREE.Vector3();
    this._forward = new THREE.Vector3();
    this._camTargetPos = new THREE.Vector3();
    this._camLookTarget = new THREE.Vector3();
    this._camOffset = new THREE.Vector3();
    this._camOffsetValid = false;
    this._up = new THREE.Vector3(0, 1, 0);
    this._eRight = new THREE.Vector3();
    this._eForward = new THREE.Vector3();
    this._ePlayerFwd = new THREE.Vector3();
    this._tacticTarget = new THREE.Vector3();
    this._tacticUp = new THREE.Vector3();
    this._eToPlayer = new THREE.Vector3();
    this._eAvoid = new THREE.Vector3();
    this._eTargetQuat = new THREE.Quaternion();
    this._eRollQuat = new THREE.Quaternion();
    this._hudState = {};

    this._lastTime = performance.now();
    this._lastRawTime = 0;
    this._menuAngle = 0;
    this._menuAccum = 0;
    this._staticRendered = false;
    this._perfOverlay = null;
    this._perfAccum = 0;
    this._perfFrames = 0;
    this._perfMs = 0;

    this._buildJediRig();
    this._prewarmShaders();
    // Opening the audio device can take 100 ms - 1.5 s on Windows. Do it while the menu is idle
    // (the context starts suspended and is resumed by the LAUNCH click) instead of on the click.
    setTimeout(() => {
      this.sound.prepare();
      this.sound.loadTieSounds();
    }, 600);
    // Lay out, raster and GPU-compile the HUD under the menu, so the LAUNCH click doesn't pay for it.
    // Started now, it overlaps the start-up shader compiles instead of adding a stall to the menu.
    this.hud.prewarm();
    // ...including both galaxy-map views: the first jump of a session otherwise paid for decoding, laying
    // out and uploading the galaxy picture (measured: one 100-500 ms frame on the first jump only)
    this.galaxyMap.prewarm(this.env.getThemes());
    // the music switch is remembered between visits
    this.setMusicMuted(musicMuted);

    this._bindEvents();
    if (new URLSearchParams(window.location.search).has('perf')) this.togglePerfOverlay();
    this._animate = this._animate.bind(this);
    requestAnimationFrame(this._animate);
  }

  /**
   * Compiles the shader programs of the menu scene and the effects, so the first explosion / powerup / Jedi Blast never
   * stalls the frame with a shader compile. The menu's picture waits for it (_shadersReady): drawing sooner would freeze the
   * page until the graphics driver is done. The other ships follow one by one (_prepareShips).
   */
  _prewarmShaders() {
    const warm = new THREE.Group();
    warm.position.set(0, -5000, 0);
    for (const t of ['shield', 'torpedo', 'laser']) warm.add(createPowerupMesh(t));
    warm.add(new THREE.Mesh(this.enemyMissileGeo, this.enemyMissileMat));
    warm.add(new THREE.Mesh(this.shieldFx.mesh.geometry, this.shieldFx.material));
    // EMP malfunction arc + spark sprite materials
    const arcGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]);
    const arcMat = new THREE.LineBasicMaterial({ color: 0xd8fbff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    warm.add(new THREE.Line(arcGeo, arcMat));
    const spriteMat = new THREE.SpriteMaterial({ map: this.empSparkTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    warm.add(new THREE.Sprite(spriteMat));
    this.scene.add(warm);
    setTimeout(() => (this._shadersReady = true), 12000); // never wait forever

    const done = () => {
      this.scene.remove(warm);
      arcGeo.dispose();
      arcMat.dispose();
      spriteMat.dispose();
      this._gpuIdle().then(() => {
        this._shadersReady = true;
        setTimeout(() => this._prepareShips(), 100);
      });
    };
    try {
      if (typeof this.renderer.compileAsync === 'function') {
        this.renderer.compileAsync(this.scene, this.camera).then(done, done);
      } else {
        this.renderer.compile(this.scene, this.camera);
        done();
      }
    } catch {
      done();
    }
  }

  /** Resolves when the graphics card has finished the work queued so far, without freezing the page (5 s at most). */
  async _gpuIdle() {
    const gl = this.renderer.getContext();
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!fence) return; // context lost
    gl.flush();
    for (let i = 0; i < 300 && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED; i++) await new Promise((r) => setTimeout(r, 16));
    gl.deleteSync(fence);
  }

  /**
   * Builds the enemy and Rebel ships one at a time while the menu shows, uploads their textures and compiles their
   * shaders, so no wave stalls on its first ship. Pauses during a fight; a ship needed sooner is built on the spot.
   */
  async _prepareShips() {
    const jobs = [
      ...['fighter', 'interceptor', 'bomber', 'vader'].map((v) => () => createTieShip(v)),
      ...['fighter', 'interceptor', 'bomber'].map((v) => () => createTieShip(v, { elite: true })),
      ...Object.keys(GUNBOAT_DESIGNS).map((id) => () => createGunboat(id)),
      createGunboatTurret,
      createRebelTransport,
      ...Object.keys(CRUISER_DESIGNS).map((id) => () => createRebelCruiser(id))
    ];
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    let uploaded = 0;
    for (const job of jobs) {
      while (this.mode === 'playing' && !this.isWarping) await pause(500);
      if (uploaded > 0 && !this.cockpit.scene) { // after the first enemy ship, the cockpit
        await this.cockpit.compile(this.renderer).catch(() => {});
        await this._gpuIdle();
        this._warmCockpit = !this.cockpit.visible;
        await pause(50);
      }
      const ship = job();
      await pause(16);
      for (const textures = getShipTextures(); uploaded < textures.length; uploaded++) {
        this.renderer.initTexture(textures[uploaded]);
        await pause(16);
      }
      await this.renderer.compileAsync(ship, this.camera, this.scene).catch(() => {});
      await this._gpuIdle();
    }
    this.shipsReady = true;
  }

  togglePerfOverlay() {
    if (this._perfOverlay) {
      this._perfOverlay.remove();
      this._perfOverlay = null;
      return;
    }
    const el = document.createElement('div');
    el.id = 'perf-overlay';
    el.style.cssText =
      'position:fixed;left:8px;bottom:8px;z-index:60;padding:6px 9px;font:11px/1.35 Consolas,monospace;' +
      'color:#9effc8;background:rgba(0,10,20,0.78);border:1px solid rgba(80,255,170,0.35);pointer-events:none;white-space:pre';
    (document.getElementById('game-container') || document.body).appendChild(el); // the element that goes fullscreen
    this._perfOverlay = el;
  }

  _updatePerfOverlay(dtRaw) {
    if (!this._perfOverlay) return;
    this._perfFrames++;
    this._perfMs += dtRaw;
    this._perfAccum += dtRaw;
    if (this._perfAccum < 250) return;
    const info = this.renderer.info;
    const fps = (1000 * this._perfFrames) / this._perfMs;
    const particles = this.vfx.particleCount;
    this._perfOverlay.textContent =
      `FPS ${fps.toFixed(0)}  (${(this._perfMs / this._perfFrames).toFixed(1)} ms)\n` +
      `draws ${info.render.calls}  tris ${info.render.triangles}\n` +
      `geo ${info.memory.geometries}  tex ${info.memory.textures}  prog ${info.programs ? info.programs.length : '?'}\n` +
      `particles ${particles}  debris ${this.vfx.debris.count}\n` +
      `quality ${this.quality.tier.toUpperCase()}${this.quality.preference === 'auto' ? ' (auto)' : ''}  dpr ${this.renderer.getPixelRatio().toFixed(2)}`;
    this._perfAccum = 0;
    this._perfFrames = 0;
    this._perfMs = 0;
  }

  _bindEvents() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this._staticRendered = false;
    });
    // When the window loses focus (Alt+Tab, another window, a browser dialog) the keyup/mouseup events
    // never arrive, so held keys would stay "down" and the ship would keep turning, boosting or firing.
    const releaseAllInput = () => {
      this.keys.clear();
      if (this.leaderboard) this.leaderboard.hidePanel();
      this._releaseWarpMap();
      this.mouseDownLeft = false;
      this.mouseDownRight = false;
      this.mouseDelta.x = 0;
      this.mouseDelta.y = 0;
      this.lastMousePos = null;
    };
    window.addEventListener('blur', releaseAllInput);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        releaseAllInput();
      } else {
        this._lastTime = performance.now();
      }
    });

    window.addEventListener('keydown', (e) => {
      // typing in a text field (the pilot name) must not fly the ship or flip settings (M mutes, G fullscreen...)
      if (isTypingTarget(e.target)) return;
      this.sound.init();
      const code = e.code;
      this.keys.add(code);

      if (this.mode === 'playing') {
        // Space would scroll the page and Tab would move focus (also on auto-repeat)
        if (code === 'Space' || code === 'Tab') e.preventDefault();
        // Ctrl is the "focus target" key: while it is held, W/R/S/D would close, reload, save or bookmark
        // the page mid-fight. Block browser shortcuts during play (Ctrl+W/T/N are only catchable in
        // fullscreen with the keyboard lock taken in enterFullscreen()).
        if (e.ctrlKey) e.preventDefault();
      }
      // Holding a key auto-repeats keydown: the held-keys Set above already covers continuous actions,
      // so one-shot actions (toggles, torpedo, Jedi blast, pause) fire once per press only.
      if (e.repeat) return;

      // Hold L: the leaderboard, on any screen (a running fight keeps going underneath)
      if (code === 'KeyL') this.leaderboard.showPanel();

      // During a jump, a fresh SPACE press opens the galaxy hologram until it is released. (A SPACE already
      // held from firing when the jump began sends no new keydown, so it does not open the map.)
      if (code === 'Space' && this.mode === 'playing' && this.isWarping && this.galaxyMap.visible) {
        this._warpMapHeld = true;
        this.galaxyMap.setExpanded(true);
        this._extendWarpForMap();
      }

      if (this.mode === 'playing') {
        // evasive manoeuvres (1-6, numpad too) and decoy flares (H): see maneuvers.js
        const maneuver = MANEUVER_KEYS[code];
        if (maneuver) this.maneuvers.trigger(maneuver);
        if (code === FLARE_KEY) this.maneuvers.fireFlares();
      }
      if (code === 'KeyC' && this.mode === 'playing') {
        this.toggleCamera();
      }
      if (code === 'KeyM') {
        this.toggleMute();
      }
      if (code === 'KeyN') {
        this.toggleMusic();
      }
      if ((code === 'KeyP' || code === 'Escape') && (this.mode === 'playing' || this.mode === 'paused')) {
        if (this.mode === 'playing') this.pause();
        else {
          this.resume();
          this.autoLockMouse();
        }
      }
      if ((code === 'KeyX' || code === 'KeyR') && this.mode === 'playing') {
        this.fireTorpedo();
      }
      if (code === 'KeyJ' && this.mode === 'playing') {
        this.activateJediBlast();
      }
      if (code === 'KeyF' && this.mode === 'playing') {
        this.togglePointerLock();
      }
      if (code === 'KeyG') {
        this.toggleFullscreen();
      }
      if (code === 'KeyT' && this.mode === 'playing') {
        this.toggleAutoAim();
      }
      if (code === 'KeyB' && this.mode === 'playing') {
        this.toggleAutoStab();
      }
      if (code === 'Tab' && this.mode === 'playing') {
        this._cycleTarget();
      }
      if (code === 'Backquote') {
        this.togglePerfOverlay();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'KeyL') this.leaderboard.hidePanel();
      if (e.code === 'Space') this._releaseWarpMap();
    });

    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement) {
        if (navigator.keyboard && navigator.keyboard.unlock) navigator.keyboard.unlock();
        // Leaving fullscreen with Esc never reaches our keydown handler (the browser takes the key), so
        // treat an exit we didn't ask for as the pause the player wanted.
        if (!this._fullscreenExitRequested && this.mode === 'playing') this.pause();
        this._fullscreenExitRequested = false;
      }
      const btn = document.getElementById('btn-fullscreen');
      if (btn) {
        btn.textContent = document.fullscreenElement ? 'EXIT FULL' : 'FULLSCREEN';
      }
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      // Esc releases the mouse lock and is swallowed by the browser, so an unlock we didn't request
      // (Esc, Alt+Tab) pauses the game, as pressing Esc normally would.
      if (!locked && this._pointerWasLocked && !this._pointerUnlockRequested && this.mode === 'playing') {
        this.pause();
      }
      this._pointerWasLocked = locked;
      this._pointerUnlockRequested = false;
      const btn = document.getElementById('btn-mouselock');
      if (btn) {
        btn.textContent = locked ? 'MOUSE: LOCKED' : 'MOUSE LOCK';
        btn.classList.toggle('active', locked);
      }
    });

    window.addEventListener('mousemove', (e) => {
      // Not steering (menus, pause, death, hyperspace): track the cursor but don't store up turning.
      // During a jump _updatePlayer doesn't run, so stored deltas used to snap the heading afterwards.
      if (this.mode !== 'playing' || this.isWarping) {
        this.lastMousePos = { x: e.clientX, y: e.clientY };
        this.mouseDelta.x = 0;
        this.mouseDelta.y = 0;
        return;
      }
      if (document.pointerLockElement === this.canvas) {
        this.mouseDelta.x += e.movementX * 0.0028;
        this.mouseDelta.y += e.movementY * 0.0028;
      } else {
        if (this.lastMousePos !== null) {
          const dx = e.clientX - this.lastMousePos.x;
          const dy = e.clientY - this.lastMousePos.y;
          if (Math.abs(dx) < 120 && Math.abs(dy) < 120) {
            this.mouseDelta.x += dx * 0.0038;
            this.mouseDelta.y += dy * 0.0038;
          }
        }
        this.lastMousePos = { x: e.clientX, y: e.clientY };
      }
    });

    document.addEventListener('mouseleave', () => {
      this.lastMousePos = null;
      this.mouseDelta.x = 0;
      this.mouseDelta.y = 0;
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (this.mode !== 'playing') return;
      this.sound.init();
      if (e.button === 0) this.mouseDownLeft = true;
      if (e.button === 2) {
        this.mouseDownRight = true;
        this.fireTorpedo();
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseDownLeft = false;
      if (e.button === 2) this.mouseDownRight = false;
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  enterFullscreen() {
    const target = document.getElementById('game-container') || document.documentElement;
    if (!document.fullscreenElement && target.requestFullscreen) {
      target
        .requestFullscreen()
        .then(() => {
          // Chrome/Edge: in fullscreen, the Keyboard Lock API lets the game receive Esc (pause) and
          // Ctrl+W/T/N instead of the browser acting on them. Holding Esc still exits fullscreen.
          if (navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock().catch(() => {});
        })
        .catch(() => {});
    }
  }

  toggleFullscreen() {
    if (document.fullscreenElement) {
      this._fullscreenExitRequested = true;
      document.exitFullscreen().catch(() => {});
    } else {
      this.enterFullscreen();
    }
  }

  toggleAutoAim() {
    this.autoAim = !this.autoAim;
    const btn = document.getElementById('btn-autoaim');
    if (btn) {
      btn.textContent = `AUTO-TARGET: ${this.autoAim ? 'ON' : 'OFF'}`;
      btn.classList.toggle('active', this.autoAim);
    }
  }

  toggleAutoStab() {
    this.autoStab = !this.autoStab;
    const btn = document.getElementById('btn-autostab');
    if (btn) {
      btn.textContent = `AUTO-STAB: ${this.autoStab ? 'ON' : 'OFF'}`;
      btn.classList.toggle('active', this.autoStab);
    }
  }

  togglePointerLock() {
    if (document.pointerLockElement === this.canvas) {
      this._pointerUnlockRequested = true;
      document.exitPointerLock();
      this._setMouseLockPref(false);
    } else {
      this._setMouseLockPref(true);
      this._requestMouseLock();
    }
  }

  /**
   * Called from LAUNCH / RESUME / CONTINUE (a click or key press, which browsers require). Without the lock the
   * mouse steers by cursor movement, so turning stopped dead whenever the cursor reached the edge of the
   * screen. A pilot who turns the lock off (F or the MOUSE LOCK button) keeps it off; Esc only pauses.
   */
  autoLockMouse() {
    if (this._mouseLockPref === false || document.pointerLockElement === this.canvas) return;
    if (!window.matchMedia || !window.matchMedia('(pointer: fine)').matches) return; // touch screens: nothing to lock
    this._requestMouseLock();
  }

  _requestMouseLock() {
    if (!this.canvas.requestPointerLock) return;
    try {
      // a promise in current browsers; it rejects if the page isn't allowed to lock right now (e.g. straight after Esc)
      const p = this.canvas.requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      /* not allowed outside a user gesture */
    }
  }

  _setMouseLockPref(on) {
    this._mouseLockPref = on;
    try {
      localStorage.setItem(MOUSE_LOCK_KEY, on ? '1' : '0');
    } catch {
      /* storage unavailable: the choice lasts for this visit */
    }
  }

  toggleCamera() {
    this.cameraMode = this.cameraMode === 'chase' ? 'cockpit' : 'chase';
    this.playerModel.visible = this.cameraMode === 'chase';
    this.cockpit.setVisible(this.cameraMode === 'cockpit');
    const btn = document.getElementById('btn-camera');
    if (btn) btn.textContent = `CAM: ${this.cameraMode.toUpperCase()}`;
  }

  toggleMute() {
    this.sound.init();
    this.sound.setMuted(!this.sound.muted);
    const btn = document.getElementById('btn-mute');
    if (btn) btn.textContent = `AUDIO: ${this.sound.muted ? 'OFF' : 'ON'}`;
  }

  toggleMusic() {
    this.sound.init();
    this.setMusicMuted(!this.sound.musicMuted);
  }

  /**
   * Music on/off from any of its switches (N, the HUD button, the main-menu and pause-menu buttons), remembered
   * on this device, with every switch's label kept in step.
   */
  setMusicMuted(muted) {
    this.sound.setMusicMuted(muted);
    try {
      localStorage.setItem(MUSIC_MUTED_KEY, muted ? '1' : '0');
    } catch {
      /* storage blocked: the choice lasts for this visit */
    }
    const hudBtn = document.getElementById('btn-music');
    if (hudBtn) {
      hudBtn.textContent = `MUSIC: ${muted ? 'OFF' : 'ON'}`;
      hudBtn.classList.toggle('active', !muted);
    }
    for (const btn of document.querySelectorAll('[data-music-toggle]')) {
      btn.textContent = muted ? 'MUSIC: OFF' : 'MUSIC: ON';
      btn.setAttribute('aria-pressed', String(!muted));
      btn.classList.toggle('off', muted);
    }
  }

  startNewGame() {
    this.sound.init();
    this.sound.startMusic(1);
    this.sound.setMusicIntensity(1.0);
    this._clearDynamicObjects();

    this.diff = DIFFICULTIES[this.difficultyId];
    this.continuesLeft = this.diff.continues;
    this.highScore = readHighScore(this.difficultyId);
    this._tactics = { timer: 6 };
    this.streak = 0;
    this.bestStreak = 0;
    const diffTag = document.getElementById('hud-difficulty');
    if (diffTag) diffTag.textContent = this.diff.short;
    this.score = 0;
    this.kills = 0;
    this.wave = 1;
    this.shield = this.maxShield;
    this.hull = this.maxHull;
    this.laserEnergy = 100;
    this.laserBoostTimer = 0;
    this.laserBoostMax = 5.0;
    this.boostEnergy = 100;
    this.torpedoes = this.maxTorpedoes;
    this.torpedoRegenTimer = 0;
    this.jediBlasts = 0;
    this.jediBlastPendingWarp = false;
    this.jediPostBlastDelay = 0;
    this._lastJediGrantWave = 0;
    this.continueGraceTimer = 0;
    this.speed = this.cruiseSpeed;
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.yawVel = 0;
    this.pitchVel = 0;
    this.noPitchTimer = 0;
    this.lockedTarget = null;
    this.lockProgress = 0;
    this.beamOverheated = false;
    this.playerBeamsGroup.visible = false;
    this.beamHitFlare.visible = false;
    this.isWarping = false;
    this.warpIgnited = false;
    this.warpAlignElapsed = 0;
    this.warpElapsed = 0;
    this.warpVisualTime = 0;
    this.warpRelocated = false;
    this.warpEnemiesSpawned = false;
    this.awaitingNextWave = false;
    this.postWarpDelay = 0;
    this.warpTunnel.visible = false;
    this.hud.setWarpFx(false);
    this._resetWorldWarpScale();
    this.mouseDelta.x = 0;
    this.mouseDelta.y = 0;
    this.lastMousePos = null;

    this.playerRoot.position.set(0, 0, 120);
    this.playerRoot.rotation.set(0, 0, 0);
    this._camOffsetValid = false;
    this.playerModel.rotation.set(0, 0, 0);
    this.playerModel.visible = this.cameraMode === 'chase';
    this.cockpit.setVisible(this.cameraMode === 'cockpit');
    this.playerModel.userData.setLaserBoostGlow(false);
    if (this.playerModel.userData.setMuzzleGlow) this.playerModel.userData.setMuzzleGlow(0, false);
    this.currentSectorName = this.env.setSector(1, 0);
    this.env.recordVisit();
    this.visitedSectors = [this.env.getCurrentTheme().id];
    this.galaxyMap.hide();
    this._warpMapHeld = false;

    this.mode = 'playing';
    this.hud.setVisible(true);
    this._toggleOverlay('start-screen', false);
    this._toggleOverlay('pause-screen', false);
    this._toggleOverlay('gameover-screen', false);

    this._spawnWave(1);
    this.leaderboard.onRunStart(this.difficultyId);
  }

  continueGame() {
    if (this.mode !== 'gameover' || this.continuesLeft <= 0) return;
    this.continuesLeft -= 1;
    // A continue starts the score again from zero (the run so far was already saved and submitted by _gameOver)
    this.score = 0;
    this.streak = 0;
    this.sound.init();
    this.sound.startMusic(this.wave);
    this.sound.setMusicIntensity(this.isWarping ? 0.45 : 1.0);

    // Restore survivability while keeping wave, sector, kills, and remaining enemies
    this.shield = this.maxShield;
    this.hull = this.maxHull;
    this.laserEnergy = 100;
    this.boostEnergy = 100;
    this.beamOverheated = false;
    this.torpedoes = Math.max(this.torpedoes, 3);
    this.continueGraceTimer = 2.5;
    this.speed = this.cruiseSpeed;
    this.maneuvers.resetForWave();

    // Stabilize ship controls cleanly
    this.roll = 0;
    this.yawVel = 0;
    this.pitchVel = 0;
    this.visualBank = 0;
    this.mouseDelta.x = 0;
    this.mouseDelta.y = 0;
    this.lastMousePos = null;
    this.keys.clear();
    this.mouseDownLeft = false;
    this.mouseDownRight = false;

    // Clear incoming enemy fire and give safe breathing room from nearby enemies/asteroids
    this._clearLasers();
    for (const m of this.enemyMissiles) this._releasePooled(this._missilePool, m.mesh);
    this.enemyMissiles.length = 0;
    for (const e of this.enemies) {
      const dist = e.mesh.position.distanceTo(this.playerRoot.position);
      if (dist < 75) {
        const away = this._tmpVec2.copy(e.mesh.position).sub(this.playerRoot.position);
        if (away.lengthSq() < 0.01) away.set(0, 0, -1);
        away.normalize();
        e.mesh.position.copy(this.playerRoot.position).addScaledVector(away, 85);
      }
    }
    for (const ast of this.env.asteroids) {
      if (ast.destroyed) continue;
      const d = this.playerRoot.position.distanceTo(ast.mesh.position);
      if (d < ast.radius + 14) {
        const pushDir = this._tmpVec.copy(this.playerRoot.position).sub(ast.mesh.position);
        if (pushDir.lengthSq() < 0.01) pushDir.set(0, 1, 0);
        pushDir.normalize();
        this.playerRoot.position.copy(ast.mesh.position).addScaledVector(pushDir, ast.radius + 16);
      }
    }

    this.mode = 'playing';
    this._lastTime = performance.now();
    this._postDeathFx = 0;
    this.playerModel.visible = this.cameraMode === 'chase';
    this.hud.setVisible(true);
    this.cockpit.setVisible(this.cameraMode === 'cockpit');
    this._toggleOverlay('gameover-screen', false);
    const left = Number.isFinite(this.continuesLeft) ? ` — ${this.continuesLeft} CONTINUE${this.continuesLeft === 1 ? '' : 'S'} LEFT` : '';
    this.hud.showWaveBanner(`RESUMING WAVE ${this.wave}`, `SHIELDS RESTORED — SCORE RESET${left}`);
  }

  pause() {
    if (this.mode !== 'playing') return;
    this.mode = 'paused';
    this._releaseWarpMap();
    this.adaptiveRes.applyPending();
    this._staticRendered = false;
    this.playerBeamsGroup.visible = false;
    this.beamHitFlare.visible = false;
    this.sound.updateEngine(0, false, false);
    this.sound.setMusicIntensity(0.25);
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
    }
    this._toggleOverlay('pause-screen', true);
  }

  resume() {
    if (this.mode !== 'paused') return;
    this.mode = 'playing';
    this.sound.setMusicIntensity(this.isWarping ? 0.45 : 1.0);
    this._toggleOverlay('pause-screen', false);
    this._lastTime = performance.now();
  }

  _gameOver() {
    this.mode = 'gameover';
    this._staticRendered = false;
    this.isWarping = false;
    this.warpTunnel.visible = false;
    this.hud.setWarpFx(false);
    this._resetWorldWarpScale();
    this.playerBeamsGroup.visible = false;
    this.beamHitFlare.visible = false;
    this.playerModel.userData.setLaserBoostGlow(false);
    if (this.playerModel.userData.setMuzzleGlow) this.playerModel.userData.setMuzzleGlow(0, false);
    this._postDeathFx = 2.6;
    this.sound.updateEngine(0, false, false);
    this.sound.setMusicIntensity(0.32);
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
    }
    if (this.score > this.highScore) {
      this.highScore = Math.floor(this.score);
      writeHighScore(this.difficultyId, this.highScore);
    }

    document.getElementById('final-score').textContent = String(Math.floor(this.score));
    document.getElementById('final-wave').textContent = String(this.wave);
    document.getElementById('final-kills').textContent = String(this.kills);
    this._renderContinueState();
    this.leaderboard.onGameOver({ score: this.score, kills: this.kills, wave: this.wave, difficulty: this.difficultyId });

    this.hud.setVisible(false);
    this._toggleOverlay('gameover-screen', true);
  }

  /**
   * EXIT GAME (launch and pause screens): back to the game's website. Leaving a paused mission ends it officially,
   * like a game over: the local high score for its level is saved, and a flight not yet on the leaderboard is
   * submitted first. The page waits for the server's answer (at most EXIT_SUBMIT_WAIT_MS) and shows it for a moment;
   * the request is sent with keepalive, so even a slow answer still reaches the server after the page has gone.
   */
  async exitToWebsite() {
    if (this._exiting) return;
    this._exiting = true;
    // Back to a normal window straight away, before the score is sent: leave fullscreen (the flag stops the
    // fullscreenchange handler from treating this as a pause) and give the mouse back.
    if (document.fullscreenElement) {
      this._fullscreenExitRequested = true;
      if (navigator.keyboard && navigator.keyboard.unlock) navigator.keyboard.unlock();
      document.exitFullscreen().catch(() => {});
    }
    if (document.pointerLockElement) document.exitPointerLock();
    const status = document.getElementById('exit-status');
    const say = (text, tone = '') => {
      if (!status) return;
      status.textContent = text;
      status.className = `exit-status ${tone}`;
    };
    const midMission = this.mode === 'paused' || this.mode === 'playing';
    if (midMission) {
      document.querySelectorAll('#pause-screen button').forEach((b) => (b.disabled = true));
      if (this.score > this.highScore) {
        this.highScore = Math.floor(this.score);
        writeHighScore(this.difficultyId, this.highScore);
      }
      if (this.leaderboard.willSubmitOnExit(this.score)) say(`Transmitting your flight log to Rebel command, ${this.leaderboard.pilotLabel}…`, 'note');
      const stats = { score: this.score, kills: this.kills, wave: this.wave, difficulty: this.difficultyId };
      const timeout = new Promise((resolve) => setTimeout(() => resolve('timeout'), EXIT_SUBMIT_WAIT_MS));
      const outcome = await Promise.race([this.leaderboard.onExit(stats).catch(() => null), timeout]);
      if (outcome && outcome !== 'timeout' && outcome.text) {
        say(outcome.text, outcome.tone);
        await new Promise((resolve) => setTimeout(resolve, EXIT_MESSAGE_MS));
      }
    }
    window.location.href = './';
  }

  /** Back to the launch screen from the game-over screen (to pick another difficulty). */
  returnToMenu() {
    if (this.mode !== 'gameover') return;
    this._clearDynamicObjects();
    this._postDeathFx = 0;
    this.mode = 'menu';
    this._menuAngle = 0;
    this._menuAccum = 0;
    this.hud.setVisible(false);
    this.cockpit.setVisible(false);
    this.playerModel.visible = true;
    this.playerModel.rotation.set(0, 0, 0);
    this.sound.setMusicIntensity(0.32);
    this._toggleOverlay('gameover-screen', false);
    this._toggleOverlay('start-screen', true);
    this.leaderboard.onMenu();
    this._lastTime = performance.now();
  }

  /** Picks the difficulty for the next mission (launch screen only; a running mission keeps its level). */
  setDifficulty(id) {
    if (!DIFFICULTIES[id]) return;
    setDifficultyId(id);
    this.difficultyId = id;
    if (this.mode === 'menu') {
      this.diff = DIFFICULTIES[id];
      this.highScore = readHighScore(id);
    }
  }

  /** Kill-streak multiplier: +0.5 for every 3 kills without hull damage, up to x4. */
  _streakMultiplier() {
    return Math.min(4, 1 + Math.floor(this.streak / 3) * 0.5);
  }

  /** Score multiplier for kills: difficulty x streak x 1.25 when flying without auto-target. */
  _killMultiplier() {
    return this.diff.scoreMult * this._streakMultiplier() * (this.autoAim ? 1 : 1.25);
  }

  /** A kill: extends the streak (calling out each new multiplier tier) and scores with the kill multiplier. */
  _scoreKill(points) {
    const before = this._streakMultiplier();
    this.streak += 1;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    const after = this._streakMultiplier();
    if (after > before) this.hud.showCallout(`KILL STREAK x${after.toFixed(1)}`, 'good');
    this._awardScore(points * this._streakMultiplier() * (this.autoAim ? 1 : 1.25));
  }

  /** Hull damage ends a streak (shield hits do not). */
  _breakStreak() {
    if (this._streakMultiplier() > 1) this.hud.showCallout('HULL HIT — STREAK LOST', 'danger');
    this.streak = 0;
  }

  /** Wave cleared: a speed bonus against a par time, and a flawless bonus if the hull was never hit. */
  _awardWaveBonus() {
    const par = 22 + 4 * (this._waveSize || 5);
    const timed = !(this.objective && this.objective.type === 'survive');
    const speed = timed ? Math.round(Math.max(0, par - this._waveClock) * 30 * this.wave) : 0;
    const flawless = this._waveHullHit ? 0 : 400 * this.wave;
    const parts = [];
    if (speed > 0) parts.push(`SPEED +${Math.round(speed * this.diff.scoreMult)}`);
    if (flawless > 0) parts.push(`FLAWLESS +${Math.round(flawless * this.diff.scoreMult)}`);
    if (speed + flawless > 0) this._awardScore(speed + flawless);
    // a callout, not the banner: the hyperspace jump that follows takes the banner over at once
    const clear = `WAVE ${this.wave} CLEAR${parts.length ? ` • ${parts.join(' • ')}` : ''}`;
    // a mission won just now (often by the same kill) keeps its message, with the wave bonus on a second line
    const obj = this.objective;
    const mission = obj && obj.success && obj.t - obj.resolvedAt < 3 ? `${obj.successText}\n` : '';
    this.hud.showCallout(mission + clear, 'good', 4);
  }

  /** Adds points for a kill or bonus, scaled by the difficulty level; keeps the level's high score. */
  _awardScore(points) {
    this.score += points * this.diff.scoreMult;
    this.leaderboard.onScore(this.score);
    if (this.score > this.highScore) {
      this.highScore = Math.floor(this.score);
      writeHighScore(this.difficultyId, this.highScore);
    }
  }

  /** Game-over screen: the difficulty, and whether (and how often) the pilot may continue. */
  _renderContinueState() {
    const btn = document.getElementById('btn-continue');
    const note = document.getElementById('gameover-note');
    const left = this.continuesLeft;
    const canContinue = left > 0;
    if (btn) {
      btn.classList.toggle('hidden', !canContinue);
      btn.textContent = Number.isFinite(left) ? `CONTINUE (${left} LEFT)` : 'CONTINUE';
    }
    if (note) {
      let text = `DIFFICULTY: ${this.diff.label} • BEST STREAK ${this.bestStreak}`;
      if (!canContinue) {
        text += this.diff.continues === 0 ? ' — NO SECOND CHANCES' : ' — NO CONTINUES LEFT';
      } else {
        text += ' — CONTINUING RESETS YOUR SCORE TO 0';
      }
      note.textContent = text;
    }
  }

  _toggleOverlay(id, show) {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('hidden', !show);
  }

  _clearDynamicObjects() {
    for (const e of this.enemies) {
      this._disposeEnemyEmp(e);
      this.scene.remove(e.mesh);
    }
    this._clearLasers();
    for (const t of this.torpedoesList) this._releaseTorpedoRig(t.rig);
    for (const m of this.enemyMissiles) this._releasePooled(this._missilePool, m.mesh);
    for (const pw of this.powerups) this.scene.remove(pw.mesh);
    this._endJediWaves();
    this.vfx.clear();
    this.shieldFx.clear();
    this.jediInvulnerable = false;
    this.lightPool.releaseAll();

    this.enemies.length = 0;
    this._clearFriendlies();
    this.objective = null;
    for (const ast of this.env.asteroids) ast.storm = false;
    this.torpedoesList.length = 0;
    this.enemyMissiles.length = 0;
    this.powerups.length = 0;
  }

  _endJediWaves() {
    if (this._jediRig) this._jediRig.group.visible = false;
    this.jediBlastWaves.length = 0;
    this.jediLight.intensity = 0;
  }

  // ---- Pooled projectile helpers ----

  _acquirePooled(pool, geo, mat) {
    let mesh = pool.pop();
    if (!mesh) {
      mesh = new THREE.Mesh(geo, mat);
      this.scene.add(mesh);
    }
    mesh.visible = true;
    mesh.quaternion.identity();
    return mesh;
  }

  _releasePooled(pool, mesh) {
    mesh.visible = false;
    pool.push(mesh);
  }

  /** True when a world position is in front of the camera and inside the visible frame. */
  _isOnScreen(pos) {
    const p = this._screenVec.copy(pos).project(this.camera);
    return p.z < 1 && Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1;
  }

  /** Jedi wave: every enemy bolt and missile in flight fizzles out in a burst of Force-blue sparks. */
  _dissolveEnemyProjectiles() {
    let shown = 0;
    for (const l of this.lasers) {
      if (shown++ < 48) this._spawnImpactSparks(l.pos, 0xa8f4ff, 3, 0.35, 16);
    }
    this._clearLasers();
    for (const m of this.enemyMissiles) {
      this._spawnImpactSparks(m.mesh.position, 0xa8f4ff, 8, 0.45, 28);
      this._releasePooled(this._missilePool, m.mesh);
    }
    this.enemyMissiles.length = 0;
  }

  /** A bolt object from the free list (or a new one); every field is set by the caller. */
  _newLaser() {
    return this._laserFree.pop() || { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), vel: new THREE.Vector3(), isPlayer: false, harmless: false, friendlyTarget: null, damage: 0, life: 0 };
  }

  _clearLasers() {
    for (const l of this.lasers) this._laserFree.push(l);
    this.lasers.length = 0;
    this.enemyLaserMesh.count = 0;
  }

  _syncLaserInstances() {
    const n = Math.min(this.lasers.length, ENEMY_LASER_CAPACITY);
    for (let i = 0; i < n; i++) {
      const l = this.lasers[i];
      this._laserMatrix.compose(l.pos, l.quat, _ONE);
      this.enemyLaserMesh.setMatrixAt(i, this._laserMatrix);
    }
    this.enemyLaserMesh.count = n;
    if (n > 0) this.enemyLaserMesh.instanceMatrix.needsUpdate = true;
  }

  /** Which ships a wave fields, and its name. Waves 1-4 are scripted; 5+ are generated and keep scaling. */
  _planWave(waveNum) {
    const plan = [];
    let label;
    let boss = false;
    if (waveNum === 1) {
      label = 'TIE PATROL';
      for (let i = 0; i < 5; i++) plan.push('fighter');
    } else if (waveNum === 2) {
      label = 'INTERCEPTOR SQUADRON';
      for (let i = 0; i < 4; i++) plan.push('fighter');
      for (let i = 0; i < 3; i++) plan.push('interceptor');
    } else if (waveNum === 3) {
      label = 'IMPERIAL BOMBER WING';
      for (let i = 0; i < 4; i++) plan.push('fighter');
      for (let i = 0; i < 3; i++) plan.push('interceptor');
      for (let i = 0; i < 2; i++) plan.push('bomber');
    } else if (waveNum === 4) {
      label = "VADER'S BLACK SQUADRON";
      plan.push('vader');
      for (let i = 0; i < 4; i++) plan.push('interceptor');
      for (let i = 0; i < 3; i++) plan.push('fighter');
    } else {
      // Every 5th wave brings a gunboat (spawned separately) with a lighter escort
      boss = waveNum % 5 === 0;
      // Vader flies every other wave until wave 10, then every wave, and with a wingman from wave 18
      const vaders = waveNum >= 18 ? 2 : waveNum >= 10 || waveNum % 2 === 0 ? 1 : 0;
      // The armada stopped growing at 15 ships by wave 9; it now keeps growing slowly, up to 19
      let total = waveNum <= 9 ? Math.min(15, 6 + waveNum) : Math.min(19, 15 + Math.floor((waveNum - 9) / 3));
      if (boss) total = Math.min(10, 3 + Math.floor(waveNum / 5) * 2);
      label = boss ? 'IMPERIAL GUNBOAT' : waveNum >= 10 ? 'IMPERIAL VANGUARD' : 'IMPERIAL ARMADA';
      for (let v = 0; v < vaders; v++) plan.push('vader');
      for (let i = 0; i < total; i++) {
        const r = Math.random();
        if (r < 0.45) plan.push('fighter');
        else if (r < 0.8) plan.push('interceptor');
        else plan.push('bomber');
      }
    }
    // Difficulty: harder levels field extra ships (CADET one fewer, never below 3)
    const extra = this.diff.extraEnemies;
    for (let k = 0; k < extra; k++) plan.push(waveNum === 1 || k % 2 === 0 ? 'fighter' : 'interceptor');
    for (let k = 0; k < -extra && plan.length > 3; k++) {
      const idx = plan.lastIndexOf('fighter');
      plan.splice(idx >= 0 ? idx : plan.length - 1, 1);
    }
    if (plan.length > 21) plan.length = 21; // frame-time budget on low-end machines
    return { plan, label, boss };
  }

  /**
   * Per-wave enemy scaling, on an "effective wave" rw that climbs faster on harder levels. Through wave 9
   * this is the original curve; it used to stop there (every later wave played the same), so past it
   * each stat keeps creeping up toward a higher ceiling.
   */
  _waveScaling(rw, variant) {
    const over = Math.max(0, rw - 9);
    return {
      hpAdd:
        variant === 'vader'
          ? Math.min(350, Math.max(0, rw - 4) * 35) + Math.min(250, Math.max(0, rw - 14) * 20)
          : Math.min(84, Math.max(0, rw - 1) * 6) + Math.min(80, Math.max(0, rw - 15) * 4),
      speedMult: Math.min(1.38, 1 + (rw - 1) * 0.05) + Math.min(0.22, over * 0.015),
      turnMult: Math.min(1.4, 1 + (rw - 1) * 0.05) + Math.min(0.25, over * 0.015),
      fireDiv: Math.min(1.55, 1 + (rw - 1) * 0.07) + Math.min(0.45, over * 0.03),
      dmgMult: Math.min(1.45, 1 + (rw - 1) * 0.055) + Math.min(0.45, over * 0.025),
      spread: Math.max(2.6 - Math.min(0.5, over * 0.04), (variant === 'vader' ? 4.5 : 8.5) - (rw - 1) * 0.65),
      laserSpeed: 235 + Math.min(95, (rw - 1) * 14) + Math.min(45, over * 3)
    };
  }

  _clearFriendlies() {
    for (const f of this.friendlies) this.scene.remove(f.mesh);
    for (const d of this.departures) this.scene.remove(d.mesh);
    this.friendlies.length = 0;
    this.departures.length = 0;
  }

  _spawnWave(waveNum) {
    this.wave = waveNum;
    this.jediInvulnerable = false;
    this.maneuvers.resetForWave();
    const { plan, label, boss } = this._planWave(waveNum);
    const objectiveType = this._objectiveForWave(waveNum);
    this.waveLabel = objectiveType ? OBJECTIVE_LABELS[objectiveType] : label;
    this._clearFriendlies();
    this.objective = null;
    this._waveRw = 1 + (waveNum - 1) * this.diff.ramp;

    plan.forEach((variant, idx) => {
      // On warp drop-out, place the enemy wing in front-and-flank ambush formation along arrival corridor
      const droppingIn = this.isWarping;
      const tSpread = plan.length > 1 ? idx / (plan.length - 1) - 0.5 : 0;
      const angle = droppingIn
        ? tSpread * Math.PI * 1.15 + (Math.random() - 0.5) * 0.18
        : (idx / plan.length) * Math.PI * 1.6 - Math.PI * 0.8;
      const dist = droppingIn ? 225 + Math.random() * 115 : 230 + Math.random() * 140;
      const forwardLead = droppingIn ? 115 : 0;
      const spawnOffset = new THREE.Vector3(
        Math.sin(angle) * dist,
        (Math.random() - 0.5) * 110,
        -Math.cos(angle) * dist - forwardLead
      );
      spawnOffset.applyQuaternion(this.playerRoot.quaternion);
      this._addEnemy(variant, spawnOffset.add(this.playerRoot.position), idx);
    });
    if (boss) this._spawnGunboat();
    if (objectiveType) this._setupObjective(objectiveType);

    this._waveClock = 0;
    this._waveHullHit = false;
    this._waveBonusGiven = false;
    this._waveSize = this.enemies.length;
    // first coordinated manoeuvre a little after the squadron arrives
    this._tactics.timer = Math.min(this._tactics.timer, this.diff.tacticInterval * 0.6 + 2);
    this.sound.setMusicTrackForWave(waveNum);
    this.sound.setMusicIntensity(1.0);
    const elites = this.enemies.filter((e) => e.elite).length;
    this.hud.showWaveBanner(`WAVE ${waveNum}: ${this.waveLabel}`, elites > 0 ? `${this.currentSectorName} — ${elites} ELITE PILOT${elites > 1 ? 'S' : ''}` : this.currentSectorName);
    // shown once the banner clears: the shield is the first thing a new pilot misses
    if (boss) this.hud.showCallout('GUNBOAT SHIELDED — DESTROY ITS 4 TURRETS FIRST', 'warn', 4);
  }

  /** Creates one TIE (fighter / interceptor / bomber / vader) at a world position, scaled for this wave. */
  _addEnemy(variant, position, idx = this.enemies.length) {
    const spec = ENEMY_SPECS[variant];
    const rw = this._waveRw ?? 1;
    // Elite pilots (red-trimmed): from the level's eliteStart wave, a growing share of each squadron
    const eliteChance = variant === 'vader' || this.wave < this.diff.eliteStart ? 0 : Math.min(0.35, 0.08 + (this.wave - this.diff.eliteStart) * 0.035);
    const elite = Math.random() < eliteChance;
    const mesh = createTieShip(variant, { elite });
    mesh.position.copy(position);
    mesh.lookAt(this.playerRoot.position);
    if (this.isWarping) mesh.scale.setScalar(0.35);
    this.scene.add(mesh);

    const sc = this._waveScaling(rw, variant);
    const eliteHp = elite ? 1.6 : 1;
    const hp = Math.round((spec.hp + sc.hpAdd) * this.diff.enemyHp * eliteHp);
    const enemy = {
      variant,
      elite,
      label: elite ? `ELITE ${spec.label}` : spec.label,
      mesh,
      hp,
      maxHp: hp,
      speed: spec.speed * sc.speedMult * this.diff.enemySpeed * (elite ? 1.12 : 1),
      turnRate: spec.turnRate * sc.turnMult * (elite ? 1.15 : 1),
      fireRate: (spec.fireRate / sc.fireDiv) * this.diff.enemyFireInterval / (elite ? 1.2 : 1),
      fireTimer: 0.6 + Math.random() * 1.2,
      laserSpeed: sc.laserSpeed,
      spread: sc.spread * (elite ? 0.8 : 1),
      score: spec.score * (elite ? 2 : 1),
      hitRadius: spec.hitRadius,
      damage: Math.round(spec.damage * sc.dmgMult * (elite ? 1.2 : 1)),
      aiMode: 'attack', // 'attack' | 'evade'
      evadeTimer: 0,
      evadeTriggered: false,
      flankSign: idx % 2 === 0 ? 1 : -1,
      vertSign: idx % 3 === 0 ? 1 : idx % 3 === 1 ? -1 : 0.4,
      evadeDir: new THREE.Vector3(),
      torpEvadeCooldown: 0,
      focusTime: 0,
      burstLeft: 0,
      burstCooldown: 0,
      missileTimer: 6.5 + Math.random() * 4.5,
      weaveSeed: Math.random() * Math.PI * 2
    };
    this.enemies.push(enemy);
    return enemy;
  }

  /**
   * Boss of every 5th wave: an Imperial gunboat that circles the fight, launches TIE fighters and is
   * shielded until its four point-defence turrets are destroyed. Turrets are ordinary entries in
   * this.enemies (targetable, on radar, counted as hostiles) whose positions follow the hull.
   */
  _spawnGunboat() {
    const bossNum = Math.max(1, Math.floor(this.wave / 5));
    const fwd = this._tmpVec2.set(0, 0, -1).applyQuaternion(this.playerRoot.quaternion);
    const side = this._tmpVec3.set(1, 0, 0).applyQuaternion(this.playerRoot.quaternion);
    const mesh = createGunboat();
    mesh.position.copy(this.playerRoot.position).addScaledVector(fwd, 300).addScaledVector(side, 60).add(this._tmpVec.set(0, 25, 0));
    // broadside to the player: nose along the player's right
    mesh.quaternion.setFromUnitVectors(this._zNeg, this._tmpVec.copy(side).negate());
    if (this.isWarping) mesh.scale.setScalar(0.35);
    this.scene.add(mesh);
    const hp = Math.round((1300 + (bossNum - 1) * 350) * this.diff.enemyHp);
    const boat = {
      variant: 'gunboat',
      kind: 'gunboat',
      isLarge: true,
      label: `IMPERIAL GUNBOAT [SHIELDED · ${GUNBOAT_TURRET_MOUNTS.length} TURRETS LEFT]`,
      mesh,
      hp,
      maxHp: hp,
      shielded: true,
      speed: 9 * this.diff.enemySpeed,
      turnRate: 0.32,
      score: 5000,
      hitRadius: 13 * GUNBOAT_SCALE,
      turrets: [],
      launchTimer: 6,
      launched: [],
      orbitSign: Math.random() < 0.5 ? 1 : -1,
      shieldSparkTimer: 0,
      fireTimer: 0,
      aiMode: 'attack'
    };
    this.enemies.push(boat);
    const turretHp = Math.round((150 + (bossNum - 1) * 40) * this.diff.enemyHp);
    const sc = this._waveScaling(this._waveRw ?? 1, 'interceptor');
    GUNBOAT_TURRET_MOUNTS.forEach((mount, k) => {
      const tm = createGunboatTurret();
      tm.position.copy(mesh.position);
      if (this.isWarping) tm.scale.setScalar(0.35);
      this.scene.add(tm);
      const turret = {
        variant: 'turret',
        kind: 'turret',
        label: 'GUNBOAT TURRET',
        mesh: tm,
        parent: boat,
        mount: new THREE.Vector3(...mount),
        speed: 0,
        hp: turretHp,
        maxHp: turretHp,
        hitRadius: 3.2,
        score: 450,
        fireRate: 1.5 * this.diff.enemyFireInterval / Math.min(1.6, sc.fireDiv),
        fireTimer: 1.5 + k * 0.6,
        burstLeft: 0,
        burstCooldown: 0,
        laserSpeed: sc.laserSpeed,
        spread: 6,
        damage: Math.round(12 * sc.dmgMult),
        aiMode: 'attack'
      };
      boat.turrets.push(turret);
      this.enemies.push(turret);
    });
    this._placeTurrets(boat);
  }

  // ---- Objective waves -------------------------------------------------------------------------
  //   escort  (waves 7, 13, 19...)  a Rebel transport crosses the sector; a third of the TIEs hunt it.
  //           It jumps to safety after 60 s or as soon as the squadron is destroyed.
  //   defend  (waves 8, 14, 26...)  bombers make for a Rebel cruiser; every bomb that lands costs it
  //           hull. Stop the bombers before they sink it.
  //   survive (waves 11, 17, 23...) 60 s of endless reinforcements (and, in space, an asteroid storm);
  //           when the clock runs out the Imperials retreat.
  // Success pays a mission bonus and refills the shields; failure costs the bonus and the kill streak.
  // Boss waves (every 5th) never carry an objective.

  _objectiveForWave(w) {
    if (w < 7 || w % 5 === 0) return null;
    if ((w - 7) % 6 === 0) return 'escort';
    if ((w - 8) % 6 === 0) return 'defend';
    if ((w - 11) % 6 === 0) return 'survive';
    return null;
  }

  _setupObjective(type) {
    const P = this.playerRoot.position;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerRoot.quaternion);
    fwd.y = 0;
    if (fwd.lengthSq() < 0.01) fwd.set(0, 0, -1);
    fwd.normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const obj = { type, t: 0, resolved: false, success: false };
    this.objective = obj;

    if (type === 'escort') {
      const mesh = createRebelTransport();
      mesh.position.copy(P).addScaledVector(fwd, 190).addScaledVector(right, -170).add(new THREE.Vector3(0, 12, 0));
      mesh.quaternion.setFromUnitVectors(this._zNeg, right);
      this.scene.add(mesh);
      const hp = Math.round(320 * this.diff.friendlyHp);
      const f = { kind: 'transport', label: 'REBEL TRANSPORT', mesh, hp, maxHp: hp, hitRadius: 10, speed: 15, dir: right.clone() };
      this.friendlies.push(f);
      obj.friendly = f;
      obj.duration = 60;
      obj.attackers = Math.min(4, Math.max(2, Math.ceil(this.enemies.length / 3)));
      obj.assignTimer = 0;
      this._assignTransportAttackers(obj);
    } else if (type === 'defend') {
      const mesh = createRebelCruiser();
      mesh.position.copy(P).addScaledVector(fwd, 280).addScaledVector(right, 150).add(new THREE.Vector3(0, -25, 0));
      mesh.quaternion.setFromUnitVectors(this._zNeg, fwd);
      this.scene.add(mesh);
      const hp = Math.round(100 * this.diff.friendlyHp);
      const f = { kind: 'cruiser', label: 'REBEL CRUISER', mesh, hp, maxHp: hp, hitRadius: 32, speed: 2, dir: fwd.clone() };
      this.friendlies.push(f);
      obj.friendly = f;
      // The bomber wing comes in from the far side of the cruiser
      const away = this._tmpVec.copy(f.mesh.position).sub(P).setY(0).normalize();
      const across = new THREE.Vector3(-away.z, 0, away.x);
      const n = 3 + Math.floor(this.wave / 6) + Math.max(0, this.diff.extraEnemies);
      // a bomb takes a fixed share of a standard hull: a few bombers getting through sinks it
      // (CADET's tougher cruiser survives one more; JEDI MASTER's one fewer)
      obj.bombDamage = 100 / Math.max(2, n - 1);
      obj.bombsHit = 0;
      for (let k = 0; k < n; k++) {
        const pos = f.mesh.position.clone()
          .addScaledVector(away, 480 + Math.random() * 80)
          .addScaledVector(across, (k - (n - 1) / 2) * 45)
          .add(new THREE.Vector3(0, (Math.random() - 0.5) * 70, 0));
        const b = this._addEnemy('bomber', pos, k);
        b.bombRun = f;
        b.runner = true;
        b.mesh.quaternion.setFromUnitVectors(this._zNeg, this._tmpVec2.copy(f.mesh.position).sub(pos).normalize());
      }
      this._waveSize = this.enemies.length;
      this.hud.showCallout(`${n} BOMBERS INBOUND ON THE CRUISER`, 'danger', 3.5);
    } else {
      obj.duration = 60;
      obj.reinforceTarget = Math.max(5, Math.min(12, Math.round(this.enemies.length * 0.7)));
      obj.reinforceTimer = 3;
      obj.stormTimer = 2;
      obj.storm = !this.env.isAtmosphere();
    }
  }

  /** Escort: keeps a few TIEs on the transport (replacing the ones shot down, after a short lull). */
  _assignTransportAttackers(obj) {
    const f = obj.friendly;
    if (!f || f.dead || f.gone) return;
    const current = this.enemies.filter((e) => e.attackFriendly === f).length;
    const free = this.enemies.filter((e) => !e.kind && !e.attackFriendly && !e.tactic && e.variant !== 'vader' && !e.empTriggered);
    free.sort((a, b) => a.mesh.position.distanceToSquared(f.mesh.position) - b.mesh.position.distanceToSquared(f.mesh.position));
    for (let k = 0; k < obj.attackers - current && k < free.length; k++) free[k].attackFriendly = f;
  }

  _updateObjective(dt) {
    const obj = this.objective;
    if (this.isWarping) return;
    obj.t += dt;
    const f = obj.friendly;

    // friendly ships cruise on, and push the X-Wing aside rather than letting it fly through them
    for (const fr of this.friendlies) {
      if (fr.dead || fr.gone) continue;
      fr.mesh.position.addScaledVector(fr.dir, fr.speed * dt);
      const d = this.playerRoot.position.distanceTo(fr.mesh.position);
      if (d < fr.hitRadius + 3) {
        const push = this._tmpVec.copy(this.playerRoot.position).sub(fr.mesh.position).normalize();
        this.playerRoot.position.copy(fr.mesh.position).addScaledVector(push, fr.hitRadius + 3.5);
      }
    }
    if (obj.resolved) return;

    if (obj.type === 'escort') {
      obj.assignTimer -= dt;
      if (obj.assignTimer <= 0) {
        obj.assignTimer = 4;
        this._assignTransportAttackers(obj);
      }
      if (obj.t >= obj.duration) this._resolveObjective(true);
    } else if (obj.type === 'defend') {
      if (!this.enemies.some((e) => e.runner)) this._resolveObjective(true);
    } else if (obj.type === 'survive') {
      if (obj.t >= obj.duration) {
        // the Imperials break off and jump out
        for (const e of this.enemies) {
          this.vfx.spawnFlash(e.mesh.position, 0xffffff, 6, 0.25);
          this._disposeEnemyEmp(e);
          this.scene.remove(e.mesh);
        }
        this.enemies.length = 0;
        this.lockedTarget = null;
        this._resolveObjective(true);
        return;
      }
      obj.reinforceTimer -= this.enemies.length === 0 ? 1 : dt; // an empty sky refills fast
      if (obj.reinforceTimer <= 0 && !this.jediInvulnerable) {
        obj.reinforceTimer = 1.6;
        if (this.enemies.length < obj.reinforceTarget) {
          const a = Math.random() * Math.PI * 2;
          const pos = this._tmpVec.set(Math.cos(a) * 300, (Math.random() - 0.5) * 120, Math.sin(a) * 300).add(this.playerRoot.position);
          const r = Math.random();
          const e = this._addEnemy(r < 0.5 ? 'fighter' : r < 0.85 ? 'interceptor' : 'bomber', pos);
          this.vfx.spawnFlash(e.mesh.position, 0xffffff, 7, 0.3);
        }
      }
      if (obj.storm) {
        obj.stormTimer -= dt;
        if (obj.stormTimer <= 0) {
          obj.stormTimer = 1.8 + Math.random() * 1.2;
          this._hurlAsteroid();
        }
      }
    }
  }

  /** Asteroid storm: flings a rock at the X-Wing's flight path from ahead (always visible coming in). */
  _hurlAsteroid() {
    const rocks = this.env.asteroids.filter((a) => !a.destroyed);
    if (!rocks.length) return;
    const ast = rocks[Math.floor(Math.random() * rocks.length)];
    const fwd = this._tmpVec2.set(0, 0, -1).applyQuaternion(this.playerRoot.quaternion);
    const P = this.playerRoot.position;
    ast.mesh.position.copy(P).addScaledVector(fwd, 320 + Math.random() * 120)
      .add(this._tmpVec3.set((Math.random() - 0.5) * 300, (Math.random() - 0.5) * 160, (Math.random() - 0.5) * 300));
    // aim at where the X-Wing will be, give or take
    const aim = this._tmpVec3.copy(P).addScaledVector(fwd, this.speed * 3).add(this._tmpVec.set((Math.random() - 0.5) * 60, (Math.random() - 0.5) * 40, (Math.random() - 0.5) * 60));
    ast.vel.copy(aim).sub(ast.mesh.position).normalize().multiplyScalar(60 + Math.random() * 35);
    ast.storm = true;
  }

  /** Steering for TIEs hunting a friendly ship (escort attackers, defend bombers). Fills `desired`. */
  _steerAtFriendly(e, desired, dt) {
    const f = e.attackFriendly || e.bombRun;
    if (!f || f.dead || f.gone) {
      e.attackFriendly = null;
      e.bombRun = null;
      e.runner = false;
      return false;
    }
    const toF = desired.copy(f.mesh.position).sub(e.mesh.position);
    const dist = toF.length();
    toF.divideScalar(Math.max(0.001, dist));

    if (e.bombRun) {
      if (dist < f.hitRadius + 16) {
        if (this.jediInvulnerable) return true; // no bombs once the Jedi wave is out: it is about to reach this bomber
        // bombs away: the cruiser takes the hit, the bomber pulls up and joins the dogfight
        const hitPos = this._tmpVec3.copy(e.mesh.position).addScaledVector(toF, dist - f.hitRadius * 0.6);
        this._spawnExplosion(hitPos, 2.2);
        this._playExplosionAt(hitPos, 1.6);
        this._damageFriendly(f, this.objective?.bombDamage ?? 25, hitPos);
        if (this.objective) this.objective.bombsHit++;
        if (!f.dead) this.hud.showCallout(`CRUISER HIT — HULL ${Math.round((Math.max(0, f.hp) / f.maxHp) * 100)}%`, 'danger');
        e.bombRun = null;
        e.runner = false;
        e.aiMode = 'evade';
        e.evadeTimer = 2.2;
        e.evadeDir.copy(toF).negate().add(this._up).normalize();
        return false;
      }
      e.tacticSpeed = 1.15;
      return true;
    }

    // escort attacker: strafing runs on the transport
    e.fPeel = Math.max(0, (e.fPeel || 0) - dt);
    if (e.fPeel > 0) {
      desired.copy(toF).negate().addScaledVector(this._up, 0.6);
      return true;
    }
    if (dist < f.hitRadius + 35) {
      e.fPeel = 1.8 + Math.random();
      return true;
    }
    const fwd = this._eForward.set(0, 0, -1).applyQuaternion(e.mesh.quaternion);
    if (dist < 320 && e.fireTimer <= 0 && fwd.dot(toF) > 0.9) {
      this._fireEnemyLaserAt(e, f);
      e.fireTimer = e.fireRate * 1.5 + Math.random() * 0.5;
    }
    return true;
  }

  /** An enemy bolt aimed at a friendly ship (it can only hurt that ship, never the X-Wing). */
  _fireEnemyLaserAt(enemy, f) {
    if (this.jediInvulnerable || this.lasers.length >= ENEMY_LASER_CAPACITY) return;
    const muzzles = enemy.mesh.userData.muzzleOffsets;
    const startPos = this._laserStart;
    muzzles[Math.floor(Math.random() * muzzles.length)].getWorldPosition(startPos);
    const aim = this._tmpVec.copy(f.mesh.position).add(this._tmpVec2.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(f.hitRadius * 1.4));
    const dir = aim.sub(startPos).normalize();
    const lSpeed = enemy.laserSpeed || 235;
    this.vfx.spawnFlash(startPos, 0x5cff7a, 4.2, 0.09);
    const l = this._newLaser();
    l.pos.copy(startPos);
    l.quat.setFromUnitVectors(this._zNeg, dir);
    l.vel.copy(dir).multiplyScalar(lSpeed);
    l.isPlayer = false;
    l.harmless = true;
    l.friendlyTarget = f;
    l.damage = enemy.damage * this.diff.enemyLaserDamage;
    l.life = 2.2;
    this.lasers.push(l);
    if (startPos.distanceTo(this.playerRoot.position) < 260) this.sound.playTieLaser(enemy.variant);
  }

  _damageFriendly(f, amount, pos) {
    if (f.dead || f.gone || this.jediInvulnerable) return; // the Jedi wave shields Rebel ships like the X-Wing
    f.hp -= amount;
    this._spawnImpactSparks(pos, 0xffc070, 5, 0.3, 26);
    if (f.hp <= 0) {
      f.hp = 0;
      f.dead = true;
      const P = f.mesh.position.clone();
      const scale = f.kind === 'cruiser' ? 5 : 3;
      this._spawnExplosion(P, scale);
      const ax = this._tmpVec2.set(0, 0, -1).applyQuaternion(f.mesh.quaternion);
      for (const k of [-0.6, -0.2, 0.3, 0.7]) {
        this._spawnExplosion(this._tmpVec.copy(P).addScaledVector(ax, k * f.hitRadius * 2), scale * 0.55);
      }
      this._playExplosionAt(P, 2.5);
      this.cameraShake = Math.max(this.cameraShake, 0.8);
      this.scene.remove(f.mesh);
      this.friendlies = this.friendlies.filter((x) => x !== f);
      for (const e of this.enemies) {
        if (e.attackFriendly === f) e.attackFriendly = null;
        if (e.bombRun === f) {
          e.bombRun = null;
          e.runner = false;
        }
      }
      if (this.objective && this.objective.friendly === f) this._resolveObjective(false);
    }
  }

  /** Mission outcome: bonus + shield refill, or the bonus and the streak are lost. Friendly ships jump out. */
  _resolveObjective(success) {
    const obj = this.objective;
    if (!obj || obj.resolved) return;
    obj.resolved = true;
    obj.success = success;
    const f = obj.friendly;
    if (success) {
      const bonus = 1500 * this.wave;
      this._awardScore(bonus);
      this.shield = this.maxShield;
      const what = obj.type === 'escort' ? 'TRANSPORT SAFE' : obj.type === 'defend' ? (obj.bombsHit ? 'CRUISER SAVED' : 'BOMBER RUN STOPPED') : 'LINE HELD';
      obj.resolvedAt = obj.t;
      obj.successText = `MISSION SUCCESS — ${what} +${Math.round(bonus * this.diff.scoreMult)}`;
      this.hud.showCallout(obj.successText, 'good', 4);
      this.sound.playPowerup();
      if (f && !f.dead) {
        // the Rebel ship jumps to hyperspace
        f.gone = true;
        this.departures.push({ mesh: f.mesh, dir: f.dir, speed: f.speed, length: f.hitRadius * 2, from: f.mesh.position.clone(), t: 0 });
        this.friendlies = this.friendlies.filter((x) => x !== f);
      }
      for (const e of this.enemies) e.attackFriendly = null;
    } else {
      this.streak = 0;
      const what = obj.type === 'escort' ? 'TRANSPORT DESTROYED' : 'CRUISER LOST';
      this.hud.showCallout(`MISSION FAILED — ${what}`, 'danger', 4);
    }
    if (obj.type === 'survive') {
      for (const ast of this.env.asteroids) {
        if (ast.storm) {
          ast.storm = false;
          ast.vel.multiplyScalar(0.1);
        }
      }
    }
  }

  /** A saved Rebel ship leaves: it surges ahead, then stretches into a streak and is gone with a flash. */
  _updateDepartures(dt) {
    const SURGE = 0.6, STREAK = 0.35;
    for (let i = this.departures.length - 1; i >= 0; i--) {
      const d = this.departures[i];
      const before = d.t;
      d.t += dt;
      const surge = Math.min(d.t, SURGE);
      const u = Math.max(0, Math.min(1, (d.t - SURGE) / STREAK));
      const stretch = 1 + 9 * u * u;
      // the stern stays put while the bow stretches ahead, then the whole streak shoots off
      const ahead = d.speed * d.t + d.length * 1.5 * (surge / SURGE) ** 2 + (d.length * (stretch - 1)) / 2 + 900 * u ** 3;
      d.mesh.position.copy(d.from).addScaledVector(d.dir, ahead);
      d.mesh.scale.z = d.mesh.scale.x * stretch;
      if (before < SURGE && d.t >= SURGE) {
        this.vfx.spawnFlash(this._tmpVec.copy(d.mesh.position).addScaledVector(d.dir, -d.length * 0.5), 0xbfe6ff, d.length * 0.7, 0.3);
      }
      if (u >= 1) {
        this.vfx.spawnFlash(d.mesh.position, 0xbfe6ff, d.length * 1.5, 0.35);
        this.scene.remove(d.mesh);
        this.departures.splice(i, 1);
      }
    }
  }

  _objectiveHudText() {
    const obj = this.objective;
    const f = obj.friendly;
    if (obj.resolved) return obj.success ? 'OBJECTIVE COMPLETE' : 'OBJECTIVE FAILED';
    const pct = f ? Math.round((Math.max(0, f.hp) / f.maxHp) * 100) : 0;
    const left = Math.max(0, Math.ceil((obj.duration || 0) - obj.t));
    if (obj.type === 'escort') return `TRANSPORT ${pct}% • JUMP IN ${left}s`;
    if (obj.type === 'defend') return `CRUISER ${pct}% • BOMBERS ${this.enemies.filter((e) => e.runner).length}`;
    return `SURVIVE ${left}s`;
  }

  /** Keeps a gunboat's turrets on their mounts (world positions, so every hit test just works). */
  _placeTurrets(boat) {
    boat.mesh.updateMatrixWorld(true);
    for (const t of boat.turrets) {
      t.mesh.position.copy(t.mount).applyMatrix4(boat.mesh.matrixWorld);
    }
  }

  _updateGunboat(boat, dt) {
    const toPlayer = this._tmpVec.copy(this.playerRoot.position).sub(boat.mesh.position);
    const dist = toPlayer.length();
    toPlayer.divideScalar(Math.max(0.001, dist));
    // Slow orbit at 200-280 m, keeping roughly level with the player
    const desired = this._tmpVec2.set(-toPlayer.z * boat.orbitSign, 0, toPlayer.x * boat.orbitSign);
    if (dist > 280) desired.addScaledVector(toPlayer, 0.8);
    else if (dist < 190) desired.addScaledVector(toPlayer, -0.8);
    desired.y += THREE.MathUtils.clamp((this.playerRoot.position.y + 20 - boat.mesh.position.y) * 0.01, -0.3, 0.3);
    desired.normalize();
    this._eTargetQuat.setFromUnitVectors(this._zNeg, desired);
    boat.mesh.quaternion.slerp(this._eTargetQuat, Math.min(1, dt * boat.turnRate));
    const fwd = this._eForward.set(0, 0, -1).applyQuaternion(boat.mesh.quaternion);
    boat.mesh.position.addScaledVector(fwd, boat.speed * dt);
    this._placeTurrets(boat);

    // Hangar: launches a TIE fighter now and then (at most 3 of its own alive at once)
    boat.launched = boat.launched.filter((e) => this.enemies.includes(e));
    boat.launchTimer -= dt;
    if (boat.launchTimer <= 0 && !this.jediInvulnerable) {
      boat.launchTimer = Math.max(7, 16 * this.diff.enemyFireInterval);
      if (boat.launched.length < 3) {
        const side = boat.launched.length % 2 === 0 ? 1 : -1;
        const bay = this._tmpVec3.set(side * 8, -0.4, 4.4).multiplyScalar(GUNBOAT_SCALE).applyMatrix4(boat.mesh.matrixWorld);
        const tie = this._addEnemy('fighter', bay);
        tie.mesh.quaternion.copy(boat.mesh.quaternion);
        boat.launched.push(tie);
      }
    }

    this._gunboatContact(boat, dt);
  }

  /**
   * Hull contact. The hull is a long, slim ship, so contact is tested against a capsule along its
   * length (not the weapon-hit sphere, which reaches well past the plating). Touching it pushes
   * the X-Wing back out and turns its heading to glance along the hull, and it does damage at most
   * once per second. The old test used the sphere and pushed the X-Wing out only 1.5 m past the
   * contact line: flying at the hull re-triggered it every two or three frames, 30 damage each time,
   * so one approach killed the player in well under a second.
   */
  _gunboatContact(boat, dt) {
    boat.ramCooldown = Math.max(0, (boat.ramCooldown || 0) - dt);
    const s = boat.mesh.scale.x;
    const rel = _gbRel.copy(this.playerRoot.position).sub(boat.mesh.position);
    rel.applyQuaternion(_gbInvQ.copy(boat.mesh.quaternion).invert()).divideScalar(s);
    rel.z -= THREE.MathUtils.clamp(rel.z, -12 * GUNBOAT_SCALE, 13 * GUNBOAT_SCALE); // offset from the nearest point on the keel line
    const reach = GUNBOAT_HULL_RADIUS + 3; // hull half-width (sponsons included) + X-Wing clearance
    const r = rel.length();
    if (r >= reach) return;
    const n = r > 1e-4 ? rel.divideScalar(r) : rel.set(0, 1, 0);
    n.applyQuaternion(boat.mesh.quaternion);
    this.playerRoot.position.addScaledVector(n, (reach + 2 - r) * s);
    // glance off: drop the part of the heading that points into the hull
    const fwd = _gbFwd.set(0, 0, -1).applyQuaternion(this.playerRoot.quaternion);
    const into = fwd.dot(n);
    if (into < 0) {
      fwd.addScaledVector(n, -into * 1.35).normalize();
      let dyaw = Math.atan2(-fwd.x, -fwd.z) - this.yaw;
      dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
      this.yaw += dyaw;
      this.pitch = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(fwd.y, -1, 1)), -1.32, 1.32);
      this.yawVel = 0;
      this.pitchVel = 0;
      this.playerRoot.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
    }
    if (boat.ramCooldown <= 0) {
      boat.ramCooldown = 1;
      const contact = _gbFwd.copy(this.playerRoot.position).addScaledVector(n, -3 * s);
      this._spawnImpactSparks(contact, 0xffc070, 14, 0.5, 40);
      this._damagePlayer(20, contact);
    }
  }

  _updateTurret(t, dt) {
    const toPlayer = this._tmpVec.copy(this.playerRoot.position).sub(t.mesh.position);
    const dist = toPlayer.length();
    toPlayer.divideScalar(Math.max(0.001, dist));
    t.mesh.quaternion.setFromUnitVectors(this._zNeg, toPlayer);
    t.fireTimer -= dt;
    if (t.burstLeft > 0) {
      t.burstCooldown -= dt;
      if (t.burstCooldown <= 0) {
        this._fireEnemyLaser(t);
        t.burstLeft--;
        t.burstCooldown = 0.13;
      }
    } else if (t.fireTimer <= 0 && dist < 430 && this._hasClearLineOfSight(t.mesh.position, toPlayer, dist)) {
      this._fireEnemyLaser(t);
      t.burstLeft = 2;
      t.burstCooldown = 0.13;
      t.fireTimer = t.fireRate + Math.random() * 0.6;
    }
  }

  /**
   * Applies weapon damage to an enemy; returns true if it was destroyed. A shielded gunboat shrugs hits
   * off (with a shimmer) until its turrets are gone.
   */
  _damageEnemy(e, amount, hitPos = null, blueBlast = false) {
    if (e.shielded) {
      if (hitPos && e.shieldSparkTimer <= 0) {
        e.shieldSparkTimer = 0.08;
        this._spawnImpactSparks(hitPos, 0x7fe8ff, 5, 0.3, 30);
      }
      return false;
    }
    e.hp -= amount;
    if (e.hp <= 0) {
      const idx = this.enemies.indexOf(e);
      if (idx >= 0) this._destroyEnemy(idx, blueBlast);
      return true;
    }
    return false;
  }

  /** The frame's picture: space, then the cockpit over it when that view is open. */
  _render() {
    if (this._warmCockpit) { // once, before the real picture covers it: uploads the cockpit, so opening the view never stalls
      this._warmCockpit = false;
      this.cockpit.warm(this.renderer);
    }
    this.renderer.render(this.scene, this.camera);
    if (this.cockpit.visible) this.cockpit.render(this.renderer);
  }

  _animate(now) {
    requestAnimationFrame(this._animate);
    if (document.hidden) {
      this._lastTime = now;
      this._lastRawTime = 0;
      return;
    }
    if (!this._shadersReady) { // drawing now would freeze the page; an early launch simply starts when they are
      this._lastTime = now;
      return;
    }
    const rawMs = this._lastRawTime ? now - this._lastRawTime : 16.7;
    this._lastRawTime = now;
    this._updatePerfOverlay(rawMs);
    if (this.mode === 'gameover' && this._postDeathFx > 0) {
      // Let the X-Wing's explosion and smoke finish behind the game-over screen
      const fxDt = Math.min(0.05, (now - this._lastTime) / 1000);
      this._lastTime = now;
      this._postDeathFx -= fxDt;
      this._updateParticles(fxDt);
      this._render();
      return;
    }
    if (this.mode === 'paused' || this.mode === 'gameover') {
      if (!this._staticRendered) {
        this._staticRendered = true;
        this._render();
      }
      return;
    }
    const dt = Math.min(0.05, (now - this._lastTime) / 1000);
    this._lastTime = now;

    // Slowly rotate active planetary/station body and asteroids
    const activeBody = this.env.getActiveBody();
    if (activeBody) activeBody.rotation.y += dt * 0.006;
    for (const ast of this.env.asteroids) {
      if (ast.destroyed) continue;
      ast.mesh.rotation.x += ast.rotSpeed.x * dt;
      ast.mesh.rotation.y += ast.rotSpeed.y * dt;
      if (this.mode === 'playing' && !this.isWarping && ast.vel && ast.vel.lengthSq() > 0.001) {
        ast.mesh.position.addScaledVector(ast.vel, dt);
        if (!ast.storm && ast.mesh.position.length() > 780) {
          ast.vel.negate();
        }
      }
    }

    if (this.mode === 'menu') {
      // Low tier: the slowly bobbing menu ship does not need 60 fps behind the overlay
      if (this.quality.menuFps < 60) {
        this._menuAccum += dt;
        if (this._menuAccum < 1 / this.quality.menuFps - 0.002) return;
        this._menuAccum = 0;
      }
      this._menuAngle += dt * 0.5;
      this.playerRoot.position.set(0, Math.sin(this._menuAngle) * 1.2, 100);
      this.playerRoot.rotation.set(0.04, 0.25, Math.sin(this._menuAngle) * 0.06, 'YXZ');
      this.camera.position.set(10, 4.5, 118);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(0, 0, 80);
      this.env.stars.position.copy(this.camera.position);
      this.env.deepSpaceGroup.position.copy(this.camera.position);
      this._render();
      return;
    }

    // Active Playing Loop
    this.adaptiveRes.sample(rawMs);
    if (this.isWarping) {
      this._updateHyperspace(dt);
      this._updateParticles(dt);
      this._updateCamera(dt);
    } else {
      if (this.mode === 'playing') {
        this._updatePlayer(dt);
        this._updateTargeting(dt);
        if (this.enemies.length > 0) this._waveClock += dt;
      }
      this._updateEnemies(dt);
      if (this.objective) this._updateObjective(dt);
      if (this.departures.length) this._updateDepartures(dt);
      this._updateLasers(dt);
      this._updateTorpedoes(dt);
      this._updateEnemyMissiles(dt);
      this._updatePowerups(dt);
      this._updateJediBlasts(dt);
      this._updateParticles(dt);
      this._updateCamera(dt);

      if (this.mode === 'dying') {
        this._deathTimer -= dt;
        if (this._deathTimer <= 0) this._gameOver();
      } else if (this.awaitingNextWave) {
        // Post-warp settle pause so new enemies clearly appear after warp is finished
        this.postWarpDelay -= dt;
        if (this.postWarpDelay <= 0) {
          this.awaitingNextWave = false;
          this._spawnWave(this.wave + 1);
        }
      } else if (this.enemies.length === 0 && !(this.objective && this.objective.type === 'survive' && !this.objective.resolved)) {
        if (this.objective && !this.objective.resolved) this._resolveObjective(true);
        if (!this._waveBonusGiven) {
          this._waveBonusGiven = true;
          this._awardWaveBonus();
        }
        // Grant +1 Jedi Blast shot on every 5th stage completed (accumulates up to 3)
        if (this.wave > 0 && this.wave % 5 === 0 && this._lastJediGrantWave !== this.wave) {
          this._lastJediGrantWave = this.wave;
          if (this.jediBlasts < MAX_JEDI_BLASTS) {
            this.jediBlasts += 1;
            this.sound.playLaserDropChime();
          }
        }

        if (this.jediBlastPendingWarp) {
          // Wait 1 full second after the wave finishes sweeping & destroying all enemies before warping
          if (this.jediBlastWaves.length === 0) {
            this.jediPostBlastDelay -= dt;
            if (this.jediPostBlastDelay <= 0 && this.departures.length === 0) {
              this.jediBlastPendingWarp = false;
              this.waveClearTimer = 0;
              this._startHyperspaceJump();
            }
          }
        } else {
          // Wave progression check -> wait briefly for nearby inbound power-ups, then trigger 4.2s hyperspace jump
          this.waveClearTimer += dt;
          const hasInboundPowerup = this.powerups.some(
            (p) => p.pulled || p.mesh.position.distanceTo(this.playerRoot.position) <= POWERUP_PULL_RANGE
          );
          const waitForPowerups = hasInboundPowerup && this.waveClearTimer < 2.2;
          if (this.waveClearTimer > 0.55 && !waitForPowerups && this.departures.length === 0) {
            this.waveClearTimer = 0;
            this._startHyperspaceJump();
          }
        }
      }
    }

    // Reuse one state object instead of allocating a 30-property literal every frame
    const hs = this._hudState;
    hs.score = this.score;
    hs.friendlies = this.friendlies;
    hs.objectiveText = this.objective ? this._objectiveHudText() : '';
    hs.streakMult = this._streakMultiplier();
    hs.manualBonus = !this.autoAim;
    hs.highScore = Math.max(this.highScore, this.score);
    hs.kills = this.kills;
    hs.wave = this.wave;
    hs.waveLabel = this.waveLabel;
    hs.enemies = this.enemies;
    hs.powerups = this.powerups;
    hs.shield = this.shield;
    hs.maxShield = this.maxShield;
    hs.hull = this.hull;
    hs.maxHull = this.maxHull;
    hs.laserEnergy = this.laserEnergy;
    hs.laserBoostTimer = this.laserBoostTimer;
    hs.laserBoostMax = this.laserBoostMax;
    hs.boostEnergy = this.boostEnergy;
    hs.speed = this.speed;
    hs.torpedoes = this.torpedoes;
    hs.maxTorpedoes = this.maxTorpedoes;
    hs.jediBlasts = this.jediBlasts;
    hs.maxJediBlasts = MAX_JEDI_BLASTS;
    hs.jediBlastTestMode = JEDI_BLAST_TEST_UNLIMITED;
    hs.jediBlastWaves = this.jediBlastWaves;
    hs.lockedTarget = this.lockedTarget;
    hs.lockProgress = this.lockProgress;
    hs.leadWorldPos = this.lockedTarget ? this.leadWorldPos : null;
    hs.incomingMissile = this.enemyMissiles.length > 0;
    hs.maneuvers = this.maneuvers;
    hs.galaxyMapActive = this.galaxyMap.visible;
    hs.yaw = this.yaw;
    hs.pitch = this.pitch;
    hs.camera = this.camera;
    hs.playerMesh = this.playerRoot;
    hs.inCockpit = this.cockpit.visible;
    hs.cockpit = this.cockpit.visible ? this.cockpit : null;
    this.hud.update(dt, hs);
    if (this.cockpit.visible) this.cockpit.update(dt);

    // Keep skybox (stars, galaxies, nebulae, distant suns) centered on camera
    this.env.stars.position.copy(this.camera.position);
    this.env.deepSpaceGroup.position.copy(this.camera.position);

    this._render();
  }

  _pickOpenSpaceWarpYaw() {
    // Evaluate 16 directions around 360 deg and pick clear open starry space
    // away from the painted planet/vista cone (backdropYaw +- 71 deg) and asteroids
    const activeBody = this.env.getActiveBody();
    const obstacles = [];
    if (activeBody) {
      obstacles.push({ pos: activeBody.position, radius: 620, weight: 8 });
    }
    if (this.env.deathStarGroup.visible) {
      for (const isd of this.env.starDestroyers) {
        obstacles.push({ pos: isd.position, radius: 210, weight: 6 });
      }
    }
    for (const ast of this.env.asteroids) {
      if (ast.destroyed) continue;
      obstacles.push({ pos: ast.mesh.position, radius: ast.radius + 32, weight: 4 });
    }

    const hasBackdrop = typeof this.env.getBackdropYaw === 'function';
    const backdropYaw = hasBackdrop ? this.env.getBackdropYaw() : 0;

    let bestYaw = this.yaw;
    let bestScore = -Infinity;

    for (let i = 0; i < 16; i++) {
      const offset = i === 0 ? 0 : ((i % 2 === 1 ? 1 : -1) * Math.ceil(i / 2) * Math.PI) / 8;
      const candYaw = this.yaw + offset;
      const fx = -Math.sin(candYaw);
      const fz = -Math.cos(candYaw);

      let score = -Math.abs(offset) * 0.25;

      // Strongly avoid warping into the solid painted planetary vista (~+-71 deg + camera FOV margin)
      if (hasBackdrop) {
        let ang = candYaw - backdropYaw;
        while (ang > Math.PI) ang -= Math.PI * 2;
        while (ang < -Math.PI) ang += Math.PI * 2;
        const absAng = Math.abs(ang);
        if (absAng >= 2.15) {
          score += 20;
        } else if (absAng >= 1.8) {
          score += 8 * ((absAng - 1.8) / 0.35);
        } else {
          score -= (2.05 - absAng) * 26;
        }
      }

      for (const obs of obstacles) {
        const dx = obs.pos.x - this.playerRoot.position.x;
        const dz = obs.pos.z - this.playerRoot.position.z;
        const dist = Math.hypot(dx, dz) || 1;
        if (dist > 2200) continue;
        const dot = (dx * fx + dz * fz) / dist;
        if (dot > 0.25) {
          const cross = Math.abs(dx * fz - dz * fx);
          if (cross < obs.radius || dot > 0.72) {
            score -= obs.weight * dot * (1 + obs.radius / Math.max(80, dist));
          }
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestYaw = candYaw;
      }
    }

    return bestYaw;
  }

  _startHyperspaceJump() {
    this.maneuvers.cancel();
    this.isWarping = true;
    this.warpIgnited = false;
    this.warpAlignElapsed = 0;
    this.warpElapsed = 0;
    this.warpVisualTime = 0;
    this.warpRelocated = false;
    this.warpEnemiesSpawned = false;
    this.warpFlashInDone = false;
    this.warpFlashOutDone = false;
    const inAtmo = typeof this.env.isAtmosphere === 'function' && this.env.isAtmosphere();
    this.warpTargetYaw = inAtmo ? this.yaw : this._pickOpenSpaceWarpYaw();
    this.warpTargetPitch = inAtmo ? 0.54 : 0;
    this.lockedTarget = null;
    this.lockProgress = 0;

    this.playerBeamsGroup.visible = false;
    this.beamHitFlare.visible = false;
    this.hud.setBoostFx(false);
    this.hud.setWarpFx(false);
    this.warpTunnel.visible = false;
    this.warpVortexMat.uniforms.uOpacity.value = 0;
    this.warpLinesMat.opacity = 0;

    // Clear lingering projectiles so breather is safe
    this._clearLasers();
    for (const t of this.torpedoesList) this._releaseTorpedoRig(t.rig);
    for (const m of this.enemyMissiles) this._releasePooled(this._missilePool, m.mesh);
    this.torpedoesList.length = 0;
    this.enemyMissiles.length = 0;

    // Galaxy map: the real jump, from the sector being left to the one the environment has already queued.
    // Built now, while the ship turns to open space; shown at ignition.
    const themes = this.env.getThemes();
    this._warpRoute = { from: themes[this.env.getCurrentThemeIndex()].id, to: themes[this.env.getQueuedThemeIndex()].id };
    this.warpExtraHold = 0;
    this._warpMapExtended = false;
    this._warpMapHeld = false;
    this._buildWarpMap();

    // Upload the next sector's backdrop now (no combat) so the mid-warp sector swap never stalls
    if (this.env.prepareQueuedBackdrop) this.env.prepareQueuedBackdrop();
    // ...and apply any queued dynamic-resolution change while the player is not in control
    this.adaptiveRes.applyPending();

    this.sound.setMusicIntensity(0.42);
    if (inAtmo) {
      this.hud.showWaveBanner('BREAKING ATMOSPHERE', 'CLIMBING TO UPPER SKY — PREPARING HYPERSPACE');
    } else {
      this.hud.showWaveBanner('ALIGNING JUMP VECTOR', 'CLEARING PLANETARY MASS — TURNING TO OPEN STARS');
    }
  }

  _igniteHyperspace() {
    this.warpIgnited = true;
    this.warpElapsed = 0;
    this.warpVisualTime = 0;
    this.hud.setWarpFx(true);
    this.warpTunnel.visible = true;
    this.sound.playHyperspaceJump(this.warpDuration);
    this.hud.showWaveBanner('ENTERING HYPERSPACE', 'VECTOR LOCKED — JUMPING TO NEXT SYSTEM');

    this.galaxyMap.reveal();
  }

  _buildWarpMap() {
    if (this.visitedSectors.length === 0) this.visitedSectors.push(this._warpRoute.from);
    this.galaxyMap.build(this.env.getThemes(), this._warpRoute.from, this._warpRoute.to, this.visitedSectors);
  }

  /** SPACE released (or input lost): back from the hologram to the scanner view. */
  _releaseWarpMap() {
    if (!this._warpMapHeld) return;
    this._warpMapHeld = false;
    this.galaxyMap.setExpanded(false);
  }

  /**
   * The first time the hologram opens in a jump, the jump gets one more second of deep-hyperspace cruise so
   * the player has time to look (and the jump sound is stretched to match). Too late once the cruise is over.
   */
  _extendWarpForMap() {
    if (this._warpMapExtended || !this.warpIgnited) return;
    this._warpMapExtended = true;
    if (this.warpElapsed < this.warpDuration * 0.7) {
      this.warpExtraHold = 1;
      this.sound.extendHyperspaceJump(1);
    }
  }

  _resetWorldWarpScale() {
    this.env.deathStarGroup.scale.set(1, 1, 1);
    Object.values(this.env.planets).forEach((p) => p.scale.set(1, 1, 1));
    this.env.deepSpaceGroup.scale.set(1, 1, 1);
    this.env.deepSpaceGroup.visible = true;
    if (this.env.setWarpFade) this.env.setWarpFade(1.0);
    const starBaseOpacity = typeof this.env.getStarBaseOpacity === 'function' ? this.env.getStarBaseOpacity() : 0.92;
    this.env.stars.scale.set(1, 1, 1);
    this.env.stars.material.opacity = starBaseOpacity;
    this.env.stars.visible = starBaseOpacity > 0.01;
    for (const ast of this.env.asteroids) {
      ast.mesh.scale.set(1, 1, 1);
      ast.mesh.visible = !ast.destroyed;
    }
  }

  _applyWorldWarpScale(scale) {
    const visible = scale > 0.02;
    const clamped = Math.max(0.001, scale);
    const activeBody = this.env.getActiveBody();
    if (this.env.deathStarGroup.visible) {
      this.env.deathStarGroup.scale.setScalar(clamped);
    }
    if (activeBody && activeBody !== this.env.deathStar) {
      activeBody.scale.setScalar(clamped);
    }

    // Keep distant starfield & galaxies at skybox distance (never scale Points close to camera!)
    // Camera FOV widening/narrowing naturally creates the squeeze-out & squeeze-in perspective
    const starBaseOpacity = typeof this.env.getStarBaseOpacity === 'function' ? this.env.getStarBaseOpacity() : 0.92;
    this.env.stars.scale.set(1, 1, 1);
    this.env.stars.material.opacity = starBaseOpacity * Math.min(1, scale * 1.4);
    this.env.stars.visible = visible && starBaseOpacity > 0.01;
    this.env.deepSpaceGroup.scale.set(1, 1, 1);
    this.env.deepSpaceGroup.visible = visible;
    if (this.env.setWarpFade) this.env.setWarpFade(Math.min(1, scale * 1.35));

    for (const ast of this.env.asteroids) {
      ast.mesh.visible = visible && !ast.destroyed;
      ast.mesh.scale.setScalar(clamped);
    }
  }

  _relocateSector() {
    // Move player ship to a new sector & heading
    this.yaw = (Math.random() - 0.5) * Math.PI * 2;
    this.warpTargetYaw = this.yaw;
    this.pitch = 0;
    this.roll = 0;
    this.yawVel = 0;
    this.pitchVel = 0;
    this.playerRoot.position.set(0, 0, 120);
    this.playerRoot.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
    this._camOffsetValid = false;

    // Switch scenery to a brand-new planetary system with open forward corridor
    this.currentSectorName = this.env.setSector(this.wave + 1, this.yaw, this.playerRoot.position);
    const arrivedId = this.env.getCurrentTheme().id;
    if (this._warpRoute && arrivedId !== this._warpRoute.to) {
      // Never expected (the destination is drawn a jump ahead), but if the sector changed under us, show where we really went
      this._warpRoute.to = arrivedId;
      this._buildWarpMap();
      this.galaxyMap.reveal();
      if (this._warpMapHeld) this.galaxyMap.setExpanded(true);
    }
    this.env.recordVisit();
    this.visitedSectors.push(arrivedId);
    // Start newly arrived world squeezed tiny so it expands into frame on warp exit
    this._applyWorldWarpScale(0.001);

    // Clear old powerups & any trailing Jedi Blast waves, replenish X-Wing systems
    for (const pw of this.powerups) this.scene.remove(pw.mesh);
    this.powerups.length = 0;
    this._endJediWaves();
    this.jediBlastPendingWarp = false;

    this.shield = Math.min(this.maxShield, this.shield + 35);
    this.hull = Math.min(this.maxHull, this.hull + 12);
    this.laserEnergy = 100;
    this.boostEnergy = 100;
    this.torpedoes = this.maxTorpedoes;
    this.torpedoRegenTimer = 0;
  }

  _updateHyperspace(dt) {
    // Smoothly steer toward clear open starry space & fold S-foils before hyperdrive ignition
    let yawDiff = this.warpTargetYaw - this.yaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

    if (!this.warpIgnited) {
      this.warpAlignElapsed += dt;
      const maxStep = 4.6 * dt;
      const step = Math.abs(yawDiff) <= maxStep ? yawDiff : Math.sign(yawDiff) * maxStep;
      this.yaw += step;
      this.pitch = THREE.MathUtils.lerp(this.pitch, this.warpTargetPitch, Math.min(1, dt * 5.2));
      this.roll = THREE.MathUtils.lerp(this.roll, 0, Math.min(1, dt * 7));
      this.visualBank = THREE.MathUtils.lerp(
        this.visualBank,
        THREE.MathUtils.clamp(yawDiff * 0.6, -0.55, 0.55),
        Math.min(1, dt * 8)
      );
      this.playerRoot.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
      this.playerModel.rotation.z = this.visualBank;

      const wings = this.playerModel.userData.wings;
      for (let i = 0; i < wings.length; i++) {
        wings[i].rotation.z = THREE.MathUtils.lerp(wings[i].rotation.z, CRUISE_WING_ANGLES[i], dt * 7);
      }

      this.speed = THREE.MathUtils.lerp(this.speed, this.cruiseSpeed * 1.25, Math.min(1, dt * 5));
      this._forward.set(0, 0, -1).applyQuaternion(this.playerRoot.quaternion);
      this.playerRoot.position.addScaledVector(this._forward, this.speed * dt);

      for (const flame of this.playerModel.userData.engineFlames) {
        flame.scale.set(1.05, 1.05, 1.25);
      }
      this.sound.updateEngine(0.8, false, true);

      if ((Math.abs(yawDiff) < 0.12 && Math.abs(this.pitch - this.warpTargetPitch) < 0.09) || this.warpAlignElapsed >= 1.2) {
        this._igniteHyperspace();
      }
      return;
    }

    this.warpVisualTime += dt;
    this.warpElapsed += dt;

    // Hold inside deep hyperspace cruise until the arriving sector's backdrop texture is ready
    // (backdrops now stream one sector ahead instead of all 18 being required up-front)
    // ...and for the extra second a player who opened the galaxy map was given (_extendWarpForMap)
    const holdElapsed = this.warpDuration * 0.70;
    if (this.warpElapsed >= holdElapsed && !this.env.isCurrentBackdropReady()) {
      this.warpElapsed = holdElapsed;
    } else if (this.warpElapsed >= holdElapsed && this.warpExtraHold > 0) {
      this.warpExtraHold -= this.warpElapsed - holdElapsed;
      this.warpElapsed = holdElapsed;
    }

    const progress = Math.min(1, this.warpElapsed / this.warpDuration);
    const warpCurve = Math.sin(progress * Math.PI);

    this.yaw += yawDiff * Math.min(1, dt * 5.5);
    if (!this.warpRelocated) {
      this.pitch = THREE.MathUtils.lerp(this.pitch, this.warpTargetPitch, Math.min(1, dt * 5));
    } else {
      this.pitch = THREE.MathUtils.lerp(this.pitch, 0, Math.min(1, dt * 5));
    }
    this.roll = THREE.MathUtils.lerp(this.roll, 0, Math.min(1, dt * 5));
    this.visualBank = THREE.MathUtils.lerp(this.visualBank, THREE.MathUtils.clamp(yawDiff * 0.25, -0.25, 0.25), Math.min(1, dt * 6));
    this.playerRoot.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
    this.playerModel.rotation.z = this.visualBank;

    const wings = this.playerModel.userData.wings;
    for (let i = 0; i < wings.length; i++) {
      wings[i].rotation.z = THREE.MathUtils.lerp(wings[i].rotation.z, CRUISE_WING_ANGLES[i], dt * 7);
    }

    this.speed = this.cruiseSpeed + warpCurve * 420;
    this._forward.set(0, 0, -1).applyQuaternion(this.playerRoot.quaternion);
    this.playerRoot.position.addScaledVector(this._forward, this.speed * dt);

    for (const flame of this.playerModel.userData.engineFlames) {
      flame.scale.set(1.2, 1.2, 1.5 + warpCurve * 2.4);
    }

    this.sound.updateEngine(1.3, true, true);

    // Keep hyperspace tunnel aligned with ship
    this.warpTunnel.position.copy(this.playerRoot.position);
    this.warpTunnel.quaternion.copy(this.playerRoot.quaternion);

    // Phase 2 Ignition Flash (0.14) & Phase 5 Realspace Exit Flash (0.86)
    if (progress >= 0.14 && !this.warpFlashInDone) {
      this.warpFlashInDone = true;
      this.hud.flashWarpBurst();
    }
    if (progress >= 0.86 && !this.warpFlashOutDone) {
      this.warpFlashOutDone = true;
      // back to realspace: the scanner is needed again for the fight
      this._warpMapHeld = false;
      this.galaxyMap.hide();
      this.hud.flashWarpBurst();
    }

    // Starlines stretch from pinpricks -> long lines -> contract back to pinpricks
    let starStretch = 0;
    let vortexOpacity = 0;
    if (progress < 0.14) {
      // Phase 1: spool-up, tiny star stretch
      starStretch = (progress / 0.14) * 0.12;
    } else if (progress < 0.30) {
      // Phase 2: violent starline stretch & tunnel formation
      const t = (progress - 0.14) / 0.16;
      starStretch = 0.12 + t * 0.88;
      vortexOpacity = t;
    } else if (progress < 0.74) {
      // Phase 3: deep hyperspace vortex transit
      starStretch = 1.0;
      vortexOpacity = 1.0;
    } else {
      // Phase 4 & 5: tunnel collapses & starlines snap back into stationary stars
      const t = (progress - 0.74) / 0.26;
      starStretch = Math.max(0.02, 1 - Math.pow(t, 0.85));
      vortexOpacity = Math.max(0, 1 - t * 1.35);
    }

    this.warpVortexMat.uniforms.uTime.value = this.warpVisualTime;
    this.warpVortexMat.uniforms.uOpacity.value = vortexOpacity;

    const lineLen = 0.6 + starStretch * 78;
    const speedFactor = 0.15 + starStretch * 1.85;
    this.warpLinesMat.opacity = Math.min(0.95, 0.25 + starStretch * 0.75) * (progress > 0.94 ? (1 - progress) / 0.06 : 1);

    const posAttr = this.warpLinesGeo.attributes.position;
    const arr = posAttr.array;
    for (let i = 0; i < this.warpStarData.length; i++) {
      const s = this.warpStarData[i];
      s.z += s.speed * speedFactor * dt;
      if (s.z > 28) {
        s.z = -380 - Math.random() * 40;
      }
      const idx = i * 6;
      arr[idx] = s.x;
      arr[idx + 1] = s.y;
      arr[idx + 2] = s.z;
      arr[idx + 3] = s.x;
      arr[idx + 4] = s.y;
      arr[idx + 5] = s.z - lineLen;
    }
    posAttr.needsUpdate = true;

    // At midpoint of hyperspace vortex, swap silently to the new planetary sector
    if (progress >= 0.5 && !this.warpRelocated) {
      this.warpRelocated = true;
      this._relocateSector();
    }

    // Realspace world squeeze-out on entry (0.12..0.34) and snap-back emerge on exit (0.74..1.0)
    if (progress < 0.12) {
      this._applyWorldWarpScale(1.0);
    } else if (progress < 0.34) {
      const tOut = (progress - 0.12) / 0.22;
      this._applyWorldWarpScale(Math.pow(1 - tOut, 1.8));
    } else if (progress < 0.74) {
      this._applyWorldWarpScale(0.001);
    } else {
      const tIn = (progress - 0.74) / 0.26;
      const easeIn = 0.05 + 0.95 * (1 - Math.pow(1 - tIn, 1.7));
      this._applyWorldWarpScale(easeIn);
    }

    // Spawn the next Imperial squadron right on realspace exit flash so we drop straight into the fight
    if (progress >= 0.86 && !this.warpEnemiesSpawned) {
      this.warpEnemiesSpawned = true;
      this._spawnWave(this.wave + 1);
    }
    if (this.warpEnemiesSpawned) {
      const enemyEase = 0.35 + 0.65 * Math.min(1, Math.max(0, (progress - 0.86) / 0.14));
      for (let eIdx = 0; eIdx < this.enemies.length; eIdx++) {
        const e = this.enemies[eIdx];
        e.mesh.scale.setScalar(enemyEase);
      }
    }

    // Exit hyperspace straight into active dogfight (enemies already deployed in sector)
    if (progress >= 1) {
      this.isWarping = false;
      this.warpIgnited = false;
      this.warpTunnel.visible = false;
      this.hud.setWarpFx(false);
      this._resetWorldWarpScale();
      this.speed = this.cruiseSpeed;
      this.awaitingNextWave = false;
      this.postWarpDelay = 0;
      if (!this.warpEnemiesSpawned) {
        this.warpEnemiesSpawned = true;
        this._spawnWave(this.wave + 1);
      }
      for (let eIdx = 0; eIdx < this.enemies.length; eIdx++) {
        const e = this.enemies[eIdx];
        e.mesh.scale.set(1, 1, 1);
      }
    }
  }

  /**
   * Digital steering axis from the held keys: +1, -1 or 0. With both directions held the one pressed last wins
   * (this.keys is a Set, which keeps press order), so rolling from A to D never stalls the turn in between.
   */
  _heldAxis(plusA, plusB, minusA, minusB) {
    let dir = 0;
    for (const code of this.keys) {
      if (code === plusA || code === plusB) dir = 1;
      else if (code === minusA || code === minusB) dir = -1;
    }
    return dir;
  }

  /** Edge of the sector: a warning first, then (still flying outward) an automatic U-turn towards the centre. */
  _updateArenaEdge(dt) {
    this._zoneWarnTimer = Math.max(0, this._zoneWarnTimer - dt);
    const pos = this.playerRoot.position;
    const dist = pos.length();
    if (dist <= ARENA_RADIUS) {
      this._zoneTurnAt = ARENA_TURN_RADIUS;
      return;
    }
    const fwd = this._tmpVec.set(0, 0, -1).applyQuaternion(this.playerRoot.quaternion);
    if (fwd.dot(pos) <= 0) return; // already on the way back in
    if (dist > this._zoneTurnAt) {
      if (this.maneuvers.startReturn()) {
        // Until the ship has been back inside, the next turn comes only 200 further out: circling at the edge
        // (a turn key held) would otherwise lose the controls again every few seconds.
        this._zoneTurnAt = dist + 200;
        this._zoneWarnTimer = 3;
        this.hud.showCallout('RETURNING TO COMBAT ZONE', 'warn', 2);
      }
    } else if (this._zoneWarnTimer <= 0 && !this.maneuvers.active) {
      this._zoneWarnTimer = 3;
      this.hud.showCallout('LEAVING COMBAT ZONE — TURN BACK', 'danger', 2.2);
    }
  }

  _updatePlayer(dt) {
    // 1) Pure delta-based mouse steering (zero world rotation when mouse stops) + keyboard steering
    const yawFromMouse = -this.mouseDelta.x;
    const pitchFromMouse = -this.mouseDelta.y;
    this.mouseDelta.x = 0;
    this.mouseDelta.y = 0;

    let targetYawRate = 0;
    let targetPitchRate = 0;

    // A/D and Arrow keys turn cleanly and stop immediately on keyup
    const yawKey = this._heldAxis('KeyA', 'ArrowLeft', 'KeyD', 'ArrowRight');
    const pitchKey = this._heldAxis('ArrowUp', null, 'ArrowDown', null);
    targetYawRate += yawKey * 1.65;
    targetPitchRate += pitchKey * 1.35;

    // Target Focus Assist: hold Z or Control to smoothly track the auto-targeted enemy. A steering key always
    // wins: the assist lets go while one is held, and picks the same target up again on release.
    let focusSpeedCap = Infinity;
    if (yawKey === 0 && pitchKey === 0 && (this.keys.has('KeyZ') || this.keys.has('ControlLeft') || this.keys.has('ControlRight')) && this.lockedTarget) {
      const aimDir = this._tmpVec.copy(this.leadWorldPos).sub(this.playerRoot.position).normalize();
      // Against a gunboat (the target itself or one of its turrets) the assist flies attack runs. Aiming
      // straight at the hull flew the X-Wing into it (the contact then shoved the nose away and cost hull),
      // and turning back at point-blank range only circled the hull with the guns never on target.
      //  - it eases the throttle off as the hull gets close, for a long steady shot (Shift overrides this);
      //  - on a course that would hit the hull within ~1 s, it bends just enough to skim the edge;
      //  - once it has overshot (close, target well off the nose) it extends away, then turns in again.
      const hull = this.lockedTarget.kind === 'gunboat' ? this.lockedTarget : this.lockedTarget.kind === 'turret' ? this.lockedTarget.parent : null;
      if (hull) {
        const fwd = this._tmpVec2.set(0, 0, -1).applyQuaternion(this.playerRoot.quaternion);
        const rel = this._tmpVec3.copy(hull.mesh.position).sub(this.playerRoot.position);
        const clear = rel.length() - hull.hitRadius;
        if (this._focusExtend ? clear > 80 : clear < 45 && fwd.dot(aimDir) < 0.6) this._focusExtend = !this._focusExtend;
        if (this._focusExtend) {
          aimDir.copy(rel).normalize().negate().addScaledVector(fwd, 0.6).normalize();
        } else {
          focusSpeedCap = Math.max(this.minSpeed, clear * 0.35);
          const along = rel.dot(fwd); // distance ahead to the point of closest approach
          if (along > 0 && along < Math.max(34, this.speed * 1.05)) {
            const miss = rel.addScaledVector(fwd, -along).negate(); // hull centre -> closest point of the path
            const missDist = miss.length();
            const safe = hull.hitRadius + 10;
            if (missDist < safe) {
              // the smallest turn that clears it: aim at the hull's edge on the side the path already leans to
              if (missDist < 1e-3) miss.set(0, 1, 0);
              aimDir.copy(hull.mesh.position).addScaledVector(miss.normalize(), safe).sub(this.playerRoot.position).normalize();
            }
          }
        }
      } else {
        this._focusExtend = false;
      }
      const desiredYaw = Math.atan2(-aimDir.x, -aimDir.z);
      const desiredPitch = Math.asin(THREE.MathUtils.clamp(aimDir.y, -0.96, 0.96));

      let yawDiff = desiredYaw - this.yaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

      targetYawRate = THREE.MathUtils.clamp(yawDiff * 3.4, -2.1, 2.1);
      targetPitchRate = THREE.MathUtils.clamp((desiredPitch - this.pitch) * 3.4, -1.6, 1.6);
    }

    // Smoothly damp keyboard/focus angular velocity (stops fast with auto-stabilization)
    const dampSpeed = this.autoStab ? 12 : 7;
    this.yawVel = THREE.MathUtils.lerp(this.yawVel, targetYawRate, Math.min(1, dt * dampSpeed));
    this.pitchVel = THREE.MathUtils.lerp(this.pitchVel, targetPitchRate, Math.min(1, dt * dampSpeed));

    this.yaw += yawFromMouse + this.yawVel * dt;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch + pitchFromMouse + this.pitchVel * dt,
      -1.32,
      1.32
    );

    // Optional manual roll with Q / E; Auto-Stabilization levels roll cleanly to 0
    let rollInput = 0;
    if (this.keys.has('KeyQ')) rollInput += 1;
    if (this.keys.has('KeyE')) rollInput -= 1;

    if (rollInput !== 0) {
      this.roll += rollInput * 2.0 * dt;
    } else if (this.autoStab) {
      this.roll = THREE.MathUtils.lerp(this.roll, 0, Math.min(1, dt * 6.5));
    }

    // Auto-stabilize extreme pitch gently when idle
    // (mouse pitch counts as input too: it used to be ignored, so a nose held up with the mouse sank back level)
    if (this.autoStab && Math.abs(targetPitchRate) < 0.05 && pitchFromMouse === 0) {
      this.noPitchTimer += dt;
      if (this.noPitchTimer > 1.5) {
        this.pitch = THREE.MathUtils.lerp(this.pitch, this.pitch * 0.85, Math.min(1, dt * 0.6));
      }
    } else {
      this.noPitchTimer = 0;
    }

    // Edge of the combat zone: warning, then an automatic U-turn (flown by the manoeuvre system below)
    this._updateArenaEdge(dt);

    // Evasive manoeuvres: a loop or Split-S owns the orientation while it runs; the others nudge yaw/position
    const mv = this.maneuvers;
    mv.update(dt);
    if (mv.attitude) this.playerRoot.quaternion.copy(mv.q);
    else this.playerRoot.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');

    // Subtle, smooth banking of the X-Wing model (capped at ~15 deg so it never spins), plus a manoeuvre's roll
    const targetBank = THREE.MathUtils.clamp(this.yawVel * 0.16, -0.26, 0.26);
    this.visualBank = THREE.MathUtils.lerp(this.visualBank, targetBank, Math.min(1, dt * 7));
    this.playerModel.rotation.z = this.visualBank + mv.modelRoll;

    // Throttle & Afterburner Boost (a manoeuvre sets its own speed; its boost cost was paid up front)
    const overridden = mv.speedTarget !== null;
    const isBoosting = overridden ? mv.boosting : (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && this.boostEnergy > 4;
    let targetSpeed = this.cruiseSpeed;
    if (this.keys.has('KeyW')) targetSpeed = this.maxSpeed;
    if (this.keys.has('KeyS')) targetSpeed = this.minSpeed;
    targetSpeed = Math.min(targetSpeed, focusSpeedCap);

    if (overridden) {
      targetSpeed = mv.speedTarget;
    } else if (isBoosting) {
      targetSpeed = this.boostSpeed;
      this.boostEnergy = Math.max(0, this.boostEnergy - 32 * dt);
    } else if (!mv.active) {
      this.boostEnergy = Math.min(100, this.boostEnergy + 18 * dt);
    }

    this.speed = THREE.MathUtils.lerp(this.speed, targetSpeed, Math.min(1, dt * (overridden ? 6 : 4.5)));
    this.hud.setBoostFx(isBoosting);

    // Move ship forward (-Z)
    this._forward.set(0, 0, -1).applyQuaternion(this.playerRoot.quaternion);
    this.playerRoot.position.addScaledVector(this._forward, this.speed * dt);

    // Engine flame flicker + S-foil slight tuck when boosting
    const flameScale = 0.75 + (this.speed / this.boostSpeed) * 1.2 + Math.random() * 0.05; // the gas itself animates (exhaust.js)
    for (const flame of this.playerModel.userData.engineFlames) {
      flame.scale.set(1, 1, flameScale);
    }
    const wingAngles = isBoosting ? BOOST_WING_ANGLES : ATTACK_WING_ANGLES;
    const wings = this.playerModel.userData.wings;
    for (let i = 0; i < wings.length; i++) {
      wings[i].rotation.z = THREE.MathUtils.lerp(wings[i].rotation.z, wingAngles[i], dt * 8);
    }

    // Sound engine hum
    this.sound.updateEngine(Math.max(0, (this.speed - this.minSpeed) / (this.maxSpeed - this.minSpeed)), isBoosting, true);

    // Shield & Laser energy recharge
    if (this.shieldRegenDelay > 0) {
      this.shieldRegenDelay -= dt;
    } else if (this.shield < this.maxShield) {
      this.shield = Math.min(this.maxShield, this.shield + this.diff.shieldRegenRate * dt);
    }

    // Continuous Quad Laser Beam firing & automatic proton torpedo recharge
    if (this.continueGraceTimer > 0) {
      this.continueGraceTimer = Math.max(0, this.continueGraceTimer - dt);
    }
    if (this.laserBoostTimer > 0) {
      this.laserBoostTimer = Math.max(0, this.laserBoostTimer - dt);
      if (this.laserBoostTimer === 0) {
        this.laserBoostMax = 5.0;
      }
    }
    this.playerModel.userData.setLaserBoostGlow(this.laserBoostTimer > 0, performance.now() * 0.001);
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.torpedoCooldown = Math.max(0, this.torpedoCooldown - dt);
    if (this.torpedoes < this.maxTorpedoes) {
      this.torpedoRegenTimer += dt;
      if (this.torpedoRegenTimer >= this.diff.torpedoRegen) {
        this.torpedoRegenTimer -= this.diff.torpedoRegen;
        this.torpedoes++;
      }
    } else {
      this.torpedoRegenTimer = 0;
    }
    this._updatePlayerBeams(dt);

    // Asteroid collision check
    for (let astIdx = 0; astIdx < this.env.asteroids.length; astIdx++) {
      const ast = this.env.asteroids[astIdx];
      if (ast.destroyed) continue;
      const d = this.playerRoot.position.distanceTo(ast.mesh.position);
      if (d < ast.radius + 3.2) {
        const pushDir = this._tmpVec.copy(this.playerRoot.position).sub(ast.mesh.position).normalize();
        this.playerRoot.position.copy(ast.mesh.position).addScaledVector(pushDir, ast.radius + 3.8);
        this._damagePlayer(18, ast.mesh.position);
      }
    }
  }

  /**
   * Applies linear deflection velocity and tumble to a meteoroid on weapon impact.
   */
  _deflectAsteroid(ast, dir, impulse, impactPos = null) {
    if (!ast.vel) ast.vel = new THREE.Vector3();
    const massScale = 10 / Math.max(4, ast.radius);
    const pushDir = this._tmpVec3.copy(dir);
    if (impactPos) {
      const offset = this._tmpVec2.copy(ast.mesh.position).sub(impactPos);
      if (offset.lengthSq() > 0.01) {
        offset.normalize();
        pushDir.addScaledVector(offset, 0.35);
      }
    }
    if (pushDir.lengthSq() > 1e-6) {
      pushDir.normalize();
      ast.vel.addScaledVector(pushDir, impulse * massScale);
      const maxSpeed = 75;
      if (ast.vel.lengthSq() > maxSpeed * maxSpeed) {
        ast.vel.setLength(maxSpeed);
      }
    }
    if (ast.rotSpeed) {
      ast.rotSpeed.x = THREE.MathUtils.clamp(ast.rotSpeed.x + (Math.random() - 0.5) * 0.45, -1.4, 1.4);
      ast.rotSpeed.y = THREE.MathUtils.clamp(ast.rotSpeed.y + (Math.random() - 0.5) * 0.45, -1.4, 1.4);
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

  _updatePlayerBeams(dt) {
    const boosted = this.laserBoostTimer > 0;
    if (boosted) {
      this.laserEnergy = 100;
      this.beamOverheated = false;
      this.beamOuterMat.color.setHex(0x38c8ff);
      this.beamCoreMat.color.setHex(0xf4fcff);
      this.beamHitFlare.material.color.setHex(0x77ebff);
    } else {
      this.beamOuterMat.color.setHex(0xff2218);
      this.beamCoreMat.color.setHex(0xfff5ec);
      this.beamHitFlare.material.color.setHex(0xff8844);
    }

    const wantsFire = this.mouseDownLeft || this.keys.has('Space');
    if (this.beamOverheated && this.laserEnergy >= 18) {
      this.beamOverheated = false;
    }

    if (!wantsFire || this.beamOverheated || this.laserEnergy <= 0.5) {
      this.playerBeamsGroup.visible = false;
      this.beamHitFlare.visible = false;
      if (this.playerModel.userData.setMuzzleGlow) this.playerModel.userData.setMuzzleGlow(0, boosted);
      this.laserEnergy = Math.min(100, this.laserEnergy + 34 * dt);
      if (this.laserEnergy <= 0.5) this.beamOverheated = true;
      return;
    }

    if (!boosted) {
      this.laserEnergy = Math.max(0, this.laserEnergy - 18 * dt);
      if (this.laserEnergy <= 0.5) {
        this.beamOverheated = true;
      }
    }

    this.playerBeamsGroup.visible = true;
    if (this.playerModel.userData.setMuzzleGlow) {
      this.playerModel.userData.setMuzzleGlow(0.75 + Math.random() * 0.25, boosted);
      this.cockpit.flash(1, boosted);
    }
    this.playerRoot.updateMatrixWorld(true);
    this._forward.set(0, 0, -1).applyQuaternion(this.playerRoot.quaternion);

    // Determine exact beam direction (straight forward, or auto-targeted onto enemy inside reticle cone)
    const rayOrigin = this.playerRoot.position;
    const rayDir = this._tmpVec.copy(this._forward);

    const aimDotMin = boosted ? 0.94 : 0.965;
    if (this.autoAim && this.lockedTarget) {
      const toEnemy = this._tmpVec2.copy(this.lockedTarget.mesh.position).sub(rayOrigin);
      const dist = toEnemy.length();
      if (dist > 5 && dist < 750) {
        toEnemy.divideScalar(dist);
        if (this._forward.dot(toEnemy) > aimDotMin) {
          rayDir.copy(toEnemy);
        }
      }
    }

    // Find closest enemy or asteroid along the continuous ray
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
    // A gunboat's turrets sit on its hull, inside the hull's (much bigger) hit sphere, so the sphere is always
    // the nearer hit. If the beam also passes through one of the boat's turrets, the turret takes the hit.
    const hitBoat = hitEnemyIdx >= 0 ? this.enemies[hitEnemyIdx] : null;
    if (hitBoat && hitBoat.kind === 'gunboat') {
      let bestT = Infinity;
      for (const tur of hitBoat.turrets) {
        const t = this._raySphereIntersect(rayOrigin, rayDir, tur.mesh.position, tur.hitRadius + enemyHitPad);
        if (t >= 0 && t < bestT) {
          bestT = t;
          hitEnemyIdx = this.enemies.indexOf(tur);
          closestDist = t;
        }
      }
    }

    for (let astIdx = 0; astIdx < this.env.asteroids.length; astIdx++) {
      const ast = this.env.asteroids[astIdx];
      if (ast.destroyed) continue;
      const t = this._raySphereIntersect(rayOrigin, rayDir, ast.mesh.position, ast.radius + (boosted ? 1.2 : 0));
      if (t >= 0 && t < closestDist) {
        // Overcharged lasers punch straight through small asteroids, vaporizing them on contact
        if (boosted && ast.radius <= SMALL_ASTEROID_MAX_RADIUS) {
          ast.destroyed = true;
          ast.mesh.visible = false;
          this._spawnExplosion(ast.mesh.position, Math.max(0.7, ast.radius * 0.12), true);
          this._spawnImpactSparks(ast.mesh.position, 0x80ecff, 12, 0.5, 48);
          this._playExplosionAt(ast.mesh.position, 0.65);
          this.cameraShake = Math.max(this.cameraShake, 0.22);
          continue;
        }
        closestDist = t;
        hitEnemyIdx = -1;
        hitAsteroid = ast;
      }
    }

    const beamEnd = this._tmpVec4.copy(rayOrigin).addScaledVector(rayDir, closestDist);

    // Position and stretch all 4 X-Wing wingtip cannon beams directly from muzzles to beamEnd
    const muzzles = this.playerModel.userData.muzzleOffsets;
    const startPos = this._tmpVec5;
    const beamVec = this._tmpVec6;
    const pulse = (0.85 + Math.random() * 0.35) * (boosted ? 1.85 : 1.0);

    for (let i = 0; i < 4; i++) {
      const muzzle = muzzles[i];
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

    // Impact flare, sparks, and continuous DPS damage at beamEnd
    this.beamSparkTimer -= dt;
    if (hitEnemyIdx !== -1) {
      const enemy = this.enemies[hitEnemyIdx];
      this.beamHitFlare.visible = true;
      this.beamHitFlare.position.copy(beamEnd);
      this.beamHitFlare.scale.setScalar((0.9 + Math.random() * 0.6) * (boosted ? 1.7 : 1.0));

      if (this.beamSparkTimer <= 0) {
        this.beamSparkTimer = boosted ? 0.035 : 0.05;
        this._spawnImpactSparks(beamEnd, boosted ? 0x80ecff : 0xff5533, boosted ? 6 : 3, boosted ? 0.35 : 0.25, boosted ? 38 : 28);
      }

      const weaponScale = this._getWeaponDamageScale();
      const dps = (boosted ? 315 : 105) * weaponScale; // Scales gradually with waves; 3x during Laser Boost
      this._damageEnemy(enemy, dps * dt, beamEnd, boosted);
    } else if (hitAsteroid) {
      this._deflectAsteroid(hitAsteroid, rayDir, (boosted ? 88 : 44) * dt, beamEnd);
      this.beamHitFlare.visible = true;
      this.beamHitFlare.position.copy(beamEnd);
      this.beamHitFlare.scale.setScalar((0.6 + Math.random() * 0.4) * (boosted ? 1.5 : 1.0));
      if (this.beamSparkTimer <= 0) {
        this.beamSparkTimer = boosted ? 0.04 : 0.06;
        this._spawnImpactSparks(beamEnd, boosted ? 0x77ebff : 0xffaa44, boosted ? 4 : 2, 0.26, 28);
      }
    } else {
      this.beamHitFlare.visible = false;
    }

    // Pulsed blaster audio synced with continuous beam
    this.beamSoundTimer -= dt;
    if (this.beamSoundTimer <= 0) {
      this.beamSoundTimer = boosted ? 0.075 : 0.11;
      this.sound.playXWingLaser(boosted);
    }
  }

  _cycleTarget() {
    if (this.enemies.length === 0) {
      this.lockedTarget = null;
      this.lockProgress = 0;
      return;
    }
    const idx = this.enemies.indexOf(this.lockedTarget);
    this.lockedTarget = this.enemies[(idx + 1) % this.enemies.length];
    this.manualTargetTimer = 5.0;
    this.lockProgress = 0.25;
    this.sound.playLockBeep(false);
  }

  _updateTargeting(dt) {
    if (this.enemies.length === 0) {
      this.lockedTarget = null;
      this.lockProgress = 0;
      this.manualTargetTimer = 0;
      return;
    }

    this._forward.set(0, 0, -1).applyQuaternion(this.playerRoot.quaternion);
    if (this.manualTargetTimer > 0) this.manualTargetTimer -= dt;

    const current = this.enemies.includes(this.lockedTarget) && !this.lockedTarget.empTriggered ? this.lockedTarget : null;
    let best = current;
    // While focus (Z) is held the lock stays on the ship being tracked: re-picking every frame let any TIE
    // that crossed the nose steal the lock and swing the X-Wing away from what the pilot was chasing.
    const focusing = this.keys.has('KeyZ') || this.keys.has('ControlLeft') || this.keys.has('ControlRight');
    if (!current || (this.manualTargetTimer <= 0 && !focusing)) {
      let bestScore = -Infinity;
      let currentScore = -Infinity;
      for (let enemyIdx = 0; enemyIdx < this.enemies.length; enemyIdx++) {
        const enemy = this.enemies[enemyIdx];
        if (enemy.empTriggered) continue;
        const toEnemy = this._tmpVec.copy(enemy.mesh.position).sub(this.playerRoot.position);
        const dist = toEnemy.length();
        if (dist < 1) continue;
        toEnemy.divideScalar(dist);
        const dot = this._forward.dot(toEnemy);
        // a shielded gunboat cannot be hurt yet: steer the auto-target to its turrets instead; once its
        // shield is down the boss is the target worth having
        const score = dot * 2.2 - dist * 0.0012 + (enemy.kind === 'gunboat' ? (enemy.shielded ? -1.5 : 0.35) : 0);
        if (enemy === current) currentScore = score;
        if (score > bestScore) {
          bestScore = score;
          best = enemy;
        }
      }
      // a little stickiness, so two ships at similar angles don't flip the lock back and forth
      if (current && best !== current && bestScore < currentScore + 0.25) best = current;
    }

    // Update target lock & predictive lead world position
    if (best) {
      if (best !== this.lockedTarget) {
        this.lockedTarget = best;
        this.lockProgress = 0.15;
        this.lockBeepTimer = 0.2;
      }

      const dist = this.playerRoot.position.distanceTo(best.mesh.position);
      // Continuous beam hits instantaneously, so lead position tracks target center directly
      this.leadWorldPos.copy(best.mesh.position);

      const dirToTarget = this._tmpVec.copy(best.mesh.position).sub(this.playerRoot.position).normalize();
      const inLockCone = this._forward.dot(dirToTarget) > 0.90 && dist < 580;

      if (inLockCone) {
        const prevLocked = this.lockProgress >= 1;
        this.lockProgress = Math.min(1, this.lockProgress + dt * 2.1);
        this.lockBeepTimer -= dt;
        if (this.lockProgress >= 1 && !prevLocked) {
          this.sound.playLockBeep(true);
        } else if (this.lockProgress < 1 && this.lockBeepTimer <= 0) {
          this.lockBeepTimer = 0.26;
          this.sound.playLockBeep(false);
        }
      } else {
        this.lockProgress = Math.max(0.1, this.lockProgress - dt * 0.9);
      }
    } else {
      this.lockedTarget = null;
      this.lockProgress = 0;
    }
  }

  _getWeaponDamageScale() {
    const tier = Math.floor((Math.max(1, this.wave) - 1) / 5);
    return Math.min(1.64, 1 + tier * 0.08);
  }

  _createTorpedoRig() {
    return createTorpedoRig(this.scene, { glowTex: this.vfx.glowTex, starTex: this._torpedoStarTex });
  }

  _releaseTorpedoRig(rig) {
    rig.stop();
    this._torpedoRigs.push(rig);
  }

  fireTorpedo() {
    if (this.torpedoes <= 0 || this.torpedoCooldown > 0) return;
    this.torpedoes--;
    this.torpedoCooldown = 0.65;

    const startPos = new THREE.Vector3(0, -0.4, -3.5)
      .applyQuaternion(this.playerRoot.quaternion)
      .add(this.playerRoot.position);

    const rig = this._torpedoRigs.pop() || this._createTorpedoRig();
    rig.start(startPos);
    const mesh = rig.group;
    this.vfx.spawnFlash(startPos, 0xff6bff, 7, 0.14);

    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerRoot.quaternion);
    const target = this.lockProgress >= 0.6 ? this.lockedTarget : null;

    this.torpedoesList.push({
      mesh,
      rig,
      vel: dir.multiplyScalar(175),
      target,
      life: 4.5,
      trailAcc: 0,
      damage: Math.round(140 * this._getWeaponDamageScale())
    });

    this.sound.playTorpedoLaunch();
  }

  _createJediWaveMaterial(colorOuterHex, colorCoreHex, baseOpacity) {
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
          // Render ONLY the forward hemisphere (vLocalPos.z <= 0) ahead of the X-wing so no rear wall hits the camera
          float frontMask = smoothstep(0.04, -0.14, vLocalPos.z);
          if (frontMask < 0.01) discard;

          vec3 N = normalize(vViewNormal);
          vec3 V = normalize(-vViewPos);
          float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);

          // Strong luminous Fresnel shell so the front dome silhouette glows intensely as it emerges from the ship
          float fresnel = pow(1.0 - ndotv, 1.9);
          float mist = patronusMist(vLocalPos, uTime);
          float mistRibbons = smoothstep(0.28, 0.85, mist);

          // Concentric wave arcs sweeping forward across the front dome
          float waveBands = pow(0.5 + 0.5 * sin(vLocalPos.z * 16.0 - uTime * 9.0 + mist * 2.5), 4.0);
          float intensity = (fresnel * (1.55 + 0.9 * mistRibbons) + (0.14 + 0.34 * mistRibbons + 0.38 * waveBands) * (0.45 + 0.55 * (1.0 - ndotv))) * uOpacity;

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

  _createJediRingMaterial(colorOuterHex, colorCoreHex, clipFrontHalf = false) {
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
   * Launches a bright Patronus sky-blue front-hemisphere Jedi Blast Wave from the player's ship.
   * Paralyzes enemies with 1s of visible electrical malfunction before blasting them.
   */
  activateJediBlast() {
    if (this.mode !== 'playing' || this.isWarping || this.awaitingNextWave) return;
    if (this.jediBlastPendingWarp || this.jediBlastWaves.length > 0) return;

    if (!JEDI_BLAST_TEST_UNLIMITED) {
      if (this.jediBlasts <= 0) return;
      this.jediBlasts--;
    }

    const origin = this.playerRoot.position.clone();
    const rig = this._jediRig;
    rig.group.position.copy(origin);
    rig.group.quaternion.copy(this.playerRoot.quaternion);
    rig.group.scale.setScalar(1.2);
    rig.group.visible = true;
    rig.outerMat.uniforms.uTime.value = 0;
    rig.outerMat.uniforms.uOpacity.value = 1.0;
    rig.innerMat.uniforms.uTime.value = 0.35;
    rig.innerMat.uniforms.uOpacity.value = 0.85;
    rig.ringFrontMat.uniforms.uOpacity.value = 0.95;
    rig.ringArcMat.uniforms.uOpacity.value = 0.95;
    rig.mistMat.size = 0.48;
    rig.mistMat.opacity = 0.48;

    this.jediLight.position.copy(origin);
    this.jediLight.intensity = 52;

    this.jediBlastWaves.push({
      group: rig.group,
      origin,
      elapsed: 0,
      duration: 2.35,
      radius: 1.2,
      maxRadius: 1250,
      outerMat: rig.outerMat,
      innerMat: rig.innerMat,
      ringFrontMat: rig.ringFrontMat,
      ringArcMat: rig.ringArcMat,
      mistMat: rig.mistMat
    });

    this.jediBlastPendingWarp = true;
    this.jediPostBlastDelay = 1.0;
    this.jediInvulnerable = true;
    this._dissolveEnemyProjectiles();
    this.hud.flashJediBlast();
    this.sound.playJediBlast();
    this.cameraShake = Math.max(this.cameraShake, 0.48);
    this._spawnImpactSparks(origin, 0xa8f4ff, 16, 0.65, 58);
  }

  /**
   * Builds the Jedi Blast Wave meshes/materials once (hidden). Every blast reuses them, so there are
   * no per-blast allocations and the shaders are compiled during the startup prewarm.
   */
  _buildJediRig() {
    const group = new THREE.Group();
    group.visible = false;
    const [ws, hs] = this.quality.jediSphereSegments;
    const sphereGeo = new THREE.SphereGeometry(1, ws, hs);

    const outerMat = this._createJediWaveMaterial(0x38ccff, 0xf2fdff, 1.0);
    const outerSphere = new THREE.Mesh(sphereGeo, outerMat);
    outerSphere.frustumCulled = false;
    group.add(outerSphere);

    const innerMat = this._createJediWaveMaterial(0x7ae8ff, 0xffffff, 0.85);
    const innerSphere = new THREE.Mesh(sphereGeo, innerMat);
    innerSphere.scale.setScalar(0.84);
    innerSphere.frustumCulled = false;
    group.add(innerSphere);

    // Forward-only radial shockwave halo + clipped front-half equatorial arc (never crosses behind the camera)
    const ringGeo = new THREE.PlaneGeometry(2.4, 2.4);
    const ringFrontMat = this._createJediRingMaterial(0x4dd2ff, 0xf4fdff, false);
    const ringFront = new THREE.Mesh(ringGeo, ringFrontMat);
    ringFront.position.z = -0.35;
    ringFront.scale.setScalar(0.92);
    ringFront.frustumCulled = false;
    group.add(ringFront);

    const ringArcMat = this._createJediRingMaterial(0x4dd2ff, 0xf4fdff, true);
    const ringArc = new THREE.Mesh(ringGeo, ringArcMat);
    ringArc.rotation.x = -Math.PI * 0.34;
    ringArc.frustumCulled = false;
    group.add(ringArc);

    // Fine sparkling Patronus Force dust confined strictly to the front hemisphere (z <= 0)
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
      map: this.blueSparkTex,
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

    this.scene.add(group);
    this._jediRig = { group, outerMat, innerMat, ringFrontMat, ringArcMat, mistMat };
  }

  _buildEnemyArcPoints(e, zone) {
    const pts = [];
    const segs = 6;
    const isBomber = e.variant === 'bomber';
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
      const f = i / segs;
      const pt = new THREE.Vector3().lerpVectors(p0, p1, f);
      if (i > 0 && i < segs) {
        pt.x += (Math.random() - 0.5) * 0.22;
        pt.y += (Math.random() - 0.5) * 0.22;
        pt.z += (Math.random() - 0.5) * 0.22;
      }
      pts.push(pt);
    }
    return pts;
  }

  _triggerEnemyMalfunction(e) {
    if (e.empTriggered) return;
    e.empTriggered = true;
    e.empTimer = 1.0;
    e.empSparkTimer = 0.06;
    e.empArcFlickerTimer = 0.07;
    // Snapshot instantaneous velocity vector so the powerless ship coasts tangentially
    e.empVel = new THREE.Vector3(0, 0, -1).applyQuaternion(e.mesh.quaternion).multiplyScalar(e.speed);
    if (this.lockedTarget === e) {
      this.lockedTarget = null;
      this.lockProgress = 0;
    }

    // Attach 1-2 localized electric arcs + bright spark sprites strictly bounded to wings, hull, or surface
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
      const pts = this._buildEnemyArcPoints(e, zone);
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(lineGeo, arcMat);
      empGroup.add(line);

      const sparkMat = new THREE.SpriteMaterial({
        map: this.empSparkTex,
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

  _updateJediBlasts(dt) {
    for (let i = this.jediBlastWaves.length - 1; i >= 0; i--) {
      const w = this.jediBlastWaves[i];
      w.elapsed += dt;
      const t = Math.min(1, w.elapsed / w.duration);

      // Anchor forward-hemisphere origin to the ship so the orb stays ahead of the chase camera as it swells
      w.origin.copy(this.playerRoot.position);
      w.group.position.copy(w.origin);
      w.group.quaternion.copy(this.playerRoot.quaternion);
      this.jediLight.position.copy(w.origin);

      // Phase 1 (0..0.75s): emerge cleanly & visibly as a forward orb (1.2m -> 16m); Phase 2: race across sector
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
          if (e.kind === 'gunboat') {
            // Too big to short out: the wave tears 40% off its hull once, shields or not (never the killing blow)
            if (e.jediWave !== w) {
              e.jediWave = w;
              e.hp = Math.max(1, e.hp - e.maxHp * 0.4);
              this._spawnImpactSparks(e.mesh.position, 0xa8f4ff, 24, 0.6, 60);
            }
            continue;
          }
          this._triggerEnemyMalfunction(e);
        }
      }

      for (let mIdx = this.enemyMissiles.length - 1; mIdx >= 0; mIdx--) {
        const m = this.enemyMissiles[mIdx];
        if (m.mesh.position.distanceTo(w.origin) <= w.radius + 2.0) {
          this._spawnImpactSparks(m.mesh.position, 0x99eeff, 8, 0.35, 36);
          this._releasePooled(this._missilePool, m.mesh);
          this.enemyMissiles.splice(mIdx, 1);
        }
      }

      for (let astIdx = 0; astIdx < this.env.asteroids.length; astIdx++) {
        const ast = this.env.asteroids[astIdx];
        if (ast.destroyed || ast.radius > SMALL_ASTEROID_MAX_RADIUS) continue;
        if (ast.mesh.position.distanceTo(w.origin) <= w.radius + ast.radius) {
          ast.destroyed = true;
          ast.mesh.visible = false;
          this._spawnImpactSparks(ast.mesh.position, 0xa8f4ff, 12, 0.55, 52);
        }
      }

      if (t >= 1) {
        w.group.visible = false;
        this.jediLight.intensity = 0;
        this.jediBlastWaves.splice(i, 1);
      }
    }
  }

  _hasClearLineOfSight(origin, dirToPlayer, maxDist) {
    for (let astIdx = 0; astIdx < this.env.asteroids.length; astIdx++) {
      const ast = this.env.asteroids[astIdx];
      if (ast.destroyed) continue;
      const t = this._raySphereIntersect(origin, dirToPlayer, ast.mesh.position, ast.radius + 1.5);
      if (t >= 0 && t < maxDist) return false;
    }
    return true;
  }

  /**
   * Squadron tactics: every few seconds (diff.tacticInterval) the Imperials coordinate one manoeuvre
   *   pincer   two fighters swing out ahead-left and ahead-right, then turn in and fire together
   *   tail     an agile TIE closes on your six (its shots there are harmless misses), then overshoots
   *            into view and turns on you: shake it or be ready
   *   bombing  a bomber climbs ahead, dives at you, releases a missile pair (or a laser burst) and breaks
   *   headon   Vader or an elite lines up dead ahead and charges, firing all the way
   * The fair-fight rule still holds: only ships on your screen can land hits.
   */
  _updateSquadTactics(dt) {
    const T = this._tactics;
    if (this.mode !== 'playing' || this.isWarping || this.jediInvulnerable || this.wave < 2) return;
    T.timer -= dt;
    if (T.timer > 0) return;
    T.timer = this.diff.tacticInterval * (0.75 + Math.random() * 0.5);
    const free = this.enemies.filter((e) => !e.kind && !e.empTriggered && !e.tactic && !e.attackFriendly && !e.bombRun && e.aiMode === 'attack');
    if (free.length === 0) return;
    const byDist = (a, b) => a.mesh.position.distanceToSquared(this.playerRoot.position) - b.mesh.position.distanceToSquared(this.playerRoot.position);
    // Manoeuvres that set up ahead of the X-Wing go to ships already in front of it; the tail chase to one behind
    const fwd = this._tmpVec3.set(0, 0, -1).applyQuaternion(this.playerRoot.quaternion);
    const ahead = (e) => this._tmpVec.copy(e.mesh.position).sub(this.playerRoot.position).normalize().dot(fwd) > 0.1;
    const options = [];
    const gunners = free.filter((e) => e.variant !== 'bomber' && ahead(e)).sort(byDist);
    const agile = free.filter((e) => (e.variant === 'interceptor' || e.variant === 'vader' || e.elite) && !ahead(e)).sort(byDist);
    const bombers = free.filter((e) => e.variant === 'bomber' && ahead(e)).sort(byDist);
    const aces = free.filter((e) => (e.variant === 'vader' || e.elite) && ahead(e)).sort(byDist);
    if (gunners.length >= 2) options.push('pincer');
    if (agile.length) options.push('tail');
    if (bombers.length) options.push('bombing');
    if (aces.length) options.push('headon');
    if (!options.length) return;
    const type = options[Math.floor(Math.random() * options.length)];
    const group = { type, phase: 'setup', t: 0, members: [] };
    const assign = (e, side) => {
      e.tactic = { type, phase: 'setup', t: 0, side, group };
      group.members.push(e);
    };
    if (type === 'pincer') {
      assign(gunners[0], 1);
      assign(gunners[1], -1);
      this.hud.showCallout('PINCER ATTACK — TWO BOGEYS SPLITTING', 'warn');
    } else if (type === 'tail') {
      assign(agile[0], Math.random() < 0.5 ? 1 : -1);
    } else if (type === 'bombing') {
      assign(bombers[0], 1);
      this.hud.showCallout('BOMBER ATTACK RUN INBOUND', 'warn');
    } else {
      assign(aces[0], 1);
      this.hud.showCallout(`${aces[0].label}: HEAD-ON PASS`, 'danger');
    }
  }

  _endTactic(e) {
    if (!e.tactic) return;
    const g = e.tactic.group;
    g.members = g.members.filter((m) => m !== e);
    e.tactic = null;
  }

  /** Steers an enemy flying a squadron tactic (fills `desired`); returns false when the tactic is over. */
  _tacticSteer(e, toPlayerNorm, dist, desired, dt) {
    const tc = e.tactic;
    const g = tc.group;
    tc.t += dt;
    if (g.members[0] === e) g.t += dt; // the group clock advances once per frame
    const P = this.playerRoot.position;
    const fwd = this._ePlayerFwd; // set at the top of _updateEnemies
    const right = this._eRight;
    const up = this._tacticUp.set(0, 1, 0).applyQuaternion(this.playerRoot.quaternion);
    const target = this._tacticTarget;
    // Getting into position may need a sprint: TIEs cruise slower than the X-Wing, so a setup point that
    // moves with the player is only reachable at up to ~1.2x the player's speed (capped at 2.4x the TIE's)
    const catchUp = Math.min(2.4, (this.speed * 1.2) / Math.max(1, e.speed));
    const steerTo = (speed) => {
      desired.copy(target).sub(e.mesh.position);
      const d = desired.length();
      desired.divideScalar(Math.max(0.001, d));
      e.tacticSpeed = Math.max(speed, d > 60 ? catchUp : 1);
      return d;
    };
    const toEnemyDot = -fwd.dot(toPlayerNorm); // > 0 when the enemy is ahead of the X-Wing

    if (tc.type === 'pincer') {
      if (g.phase === 'setup') {
        target.copy(P).addScaledVector(fwd, 150).addScaledVector(right, tc.side * 80).addScaledVector(up, 14);
        if (steerTo(1.4) < 45) tc.ready = true;
        if (g.members.every((m) => m.tactic && m.tactic.ready) || g.t > 4.5) {
          g.phase = 'strike';
          for (const m of g.members) m.fireTimer = Math.min(m.fireTimer, 0.15);
        }
        return true;
      }
      if (dist < 90 || g.t > 11) {
        this._endTactic(e);
        return false;
      }
      desired.copy(toPlayerNorm).addScaledVector(right, -tc.side * 0.15);
      e.tacticSpeed = 1.1;
      return true;
    }

    if (tc.type === 'tail') {
      if (tc.phase === 'setup') {
        // close on the X-Wing's six
        target.copy(P).addScaledVector(fwd, -55).addScaledVector(up, 6).addScaledVector(right, tc.side * 8);
        const d = steerTo(dist > 120 ? 1.75 : 1.12);
        if (d < 40 && toEnemyDot < -0.5) {
          if (!tc.warned) {
            tc.warned = true;
            this.hud.showCallout('BOGEY ON YOUR SIX — LOOP [4] • CUT [5]', 'danger');
            this.maneuvers.hintCooldown.six = 10;
          }
          tc.behind = (tc.behind || 0) + dt;
        }
        // pilot shook it off (it fell far behind), or it has sat there long enough: overshoot
        if (tc.behind > 4.5 || tc.t > 10) tc.phase = 'overshoot';
        if (tc.t > 4 && dist > 190) {
          this._endTactic(e);
          return false;
        }
        return true;
      }
      // overshoot past the X-Wing into its view, then turn and fight like everyone else
      target.copy(P).addScaledVector(fwd, 120).addScaledVector(right, tc.side * 28);
      steerTo(1.9);
      if ((toEnemyDot > 0.55 && dist > 70) || tc.t > 16) {
        e.fireTimer = Math.min(e.fireTimer, 0.3);
        this._endTactic(e);
      }
      return true;
    }

    if (tc.type === 'bombing') {
      if (tc.phase === 'setup') {
        target.copy(P).addScaledVector(fwd, 240).addScaledVector(up, 45);
        if (steerTo(1.35) < 60 || tc.t > 6) tc.phase = 'dive';
        return true;
      }
      if (tc.phase === 'dive') {
        desired.copy(toPlayerNorm);
        e.tacticSpeed = Math.max(1.6, catchUp);
        if (tc.t > 14) {
          this._endTactic(e);
          return false;
        }
        if (dist < 190) {
          if (this.wave >= this.diff.missileWave) {
            this._fireEnemyMissile(e);
            tc.salvo = 0.45;
          } else {
            e.burstLeft = 4;
            e.burstCooldown = 0;
          }
          tc.phase = 'break';
          tc.t = 0;
        }
        return true;
      }
      // break away climbing (second missile of the pair on the way out)
      if (tc.salvo !== undefined) {
        tc.salvo -= dt;
        if (tc.salvo <= 0) {
          this._fireEnemyMissile(e);
          tc.salvo = undefined;
        }
      }
      desired.copy(toPlayerNorm).negate().addScaledVector(up, 0.9);
      e.tacticSpeed = 1.4;
      if (tc.t > 2.6) this._endTactic(e);
      return true;
    }

    // headon
    if (tc.phase === 'setup') {
      target.copy(P).addScaledVector(fwd, 280);
      if (steerTo(1.4) < 70 || tc.t > 6) tc.phase = 'charge';
      return true;
    }
    desired.copy(toPlayerNorm);
    e.tacticSpeed = 1.3;
    if (e.burstLeft === 0) e.fireTimer = Math.min(e.fireTimer, 0.28);
    if (dist < 75 || tc.t > 12) {
      this._endTactic(e);
      return false;
    }
    return true;
  }

  /** Starts a TIE's howl shortly before it passes close by, and keeps it on the side where the ship is. */
  _updateFlybySound(e, enemyForward, playerForward, dt) {
    const rel = this._sndVec.copy(e.mesh.position).sub(this.playerRoot.position);
    const side = () => (rel.dot(this._eRight) / Math.max(8, rel.length())) * 0.85;
    if (e.flyby?.playing) return e.flyby.pan(side());
    e.flybyCooldown = (e.flybyCooldown || 0) - dt;
    if (e.flybyCooldown > 0 || this.isWarping || rel.lengthSq() > 260 * 260) return;
    // closest approach if both keep their course
    const vel = this._sndRight.copy(enemyForward).multiplyScalar(e.speed * e.tacticSpeed).addScaledVector(playerForward, -this.speed);
    const closing = -rel.dot(vel), v2 = vel.lengthSq(), time = closing / v2;
    if (v2 < 20 * 20 || time < 0.15 || time > 0.7) return; // any earlier and it may still turn away
    const miss = Math.sqrt(Math.max(0, rel.lengthSq() - closing * time));
    if (miss > 75) return;
    e.flyby = this.sound.playTieFlyby(e.variant, { timeToPass: time, level: 1 / (1 + (miss / 45) ** 2), pan: side() });
    if (e.flyby) e.flybyCooldown = 4;
  }

  _updateEnemies(dt) {
    this._updateSquadTactics(dt);
    const playerFwdNow = this._ePlayerFwd.set(0, 0, -1).applyQuaternion(this.playerRoot.quaternion);
    const playerRight = this._eRight.set(1, 0, 0).applyQuaternion(this.playerRoot.quaternion);
    const enemyForward = this._eForward;
    const toPlayerNorm = this._eToPlayer;
    const avoidVec = this._eAvoid;
    const targetQuat = this._eTargetQuat;
    const rollQuat = this._eRollQuat;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.empTriggered) {
        e.empTimer -= dt;
        e.empSparkTimer -= dt;
        e.empArcFlickerTimer -= dt;

        // Free-float tangentially along pre-impact trajectory with zero steering, wobble, or spin
        if (e.empVel) {
          e.mesh.position.addScaledVector(e.empVel, dt);
        }

        // Randomly re-shape/relocate the localized wing/hull/surface spark & lightning pattern
        if (e.empArcFlickerTimer <= 0 && e.empArcLines) {
          e.empArcFlickerTimer = 0.075 + Math.random() * 0.065;
          for (const item of e.empArcLines) {
            if (Math.random() < 0.55) {
              item.zone = EMP_ZONES[Math.floor(Math.random() * EMP_ZONES.length)];
            }
            const pts = this._buildEnemyArcPoints(e, item.zone);
            const anchor = pts[Math.floor(pts.length / 2)];
            item.anchorLocal.copy(anchor);
            item.geo.setFromPoints(pts);
            if (item.sparkSprite && item.sparkMat) {
              item.sparkSprite.position.copy(anchor);
              const sSize = 2.8 + Math.random() * 1.5;
              item.sparkSprite.scale.set(sSize, sSize, 1);
              item.sparkMat.opacity = Math.random() > 0.15 ? 1.0 : 0.35;
            }
          }
          if (e.empArcMat) {
            e.empArcMat.opacity = Math.random() > 0.2 ? 0.98 : 0.25;
          }
        }
        if (e.empSparkTimer <= 0) {
          e.empSparkTimer = 0.22;
          const sparkOrigin = this._tmpVec3.copy(e.mesh.position);
          if (e.empArcLines && e.empArcLines.length > 0) {
            const pick = e.empArcLines[Math.floor(Math.random() * e.empArcLines.length)];
            sparkOrigin.copy(pick.anchorLocal).applyQuaternion(e.mesh.quaternion).add(e.mesh.position);
          }
          this._spawnImpactSparks(sparkOrigin, Math.random() < 0.5 ? 0x99f2ff : 0xffffff, 2, 0.26, 24, 0.85);
        }
        if (e.empTimer <= 0) {
          this._destroyEnemy(i, true);
        }
        continue;
      }
      if (e.kind === 'gunboat') {
        e.shieldSparkTimer -= dt;
        this._updateGunboat(e, dt);
        continue;
      }
      if (e.kind === 'turret') {
        this._updateTurret(e, dt);
        continue;
      }

      const toPlayer = this._tmpVec.copy(this.playerRoot.position).sub(e.mesh.position);
      const dist = toPlayer.length();
      if (dist > 0.001) {
        toPlayerNorm.copy(toPlayer).divideScalar(dist);
      } else {
        toPlayerNorm.set(0, 0, -1);
      }

      e.torpEvadeCooldown = Math.max(0, (e.torpEvadeCooldown || 0) - dt);

      // 1. Torpedo & sustained target-lock evasion on agile Interceptors & Vader
      const canDodge = e.variant === 'interceptor' || e.variant === 'vader' || (this.diff.dodgers === 'all' && e.variant === 'fighter');
      if (this.wave >= this.diff.dodgeFromWave && canDodge && e.torpEvadeCooldown <= 0) {
        let threatTorp = null;
        for (let tpIdx = 0; tpIdx < this.torpedoesList.length; tpIdx++) {
          const tp = this.torpedoesList[tpIdx];
          if (tp.target === e || tp.mesh.position.distanceTo(e.mesh.position) < 85) {
            if (tp.mesh.position.distanceTo(e.mesh.position) < 95) {
              threatTorp = tp;
              break;
            }
          }
        }

        if (this.lockedTarget === e && this.lockProgress >= 0.85) {
          e.focusTime = (e.focusTime || 0) + dt;
        } else {
          e.focusTime = Math.max(0, (e.focusTime || 0) - dt * 0.5);
        }

        if (threatTorp || e.focusTime > this.diff.lockReaction) {
          e.focusTime = 0;
          e.torpEvadeCooldown = 3.1;
          e.aiMode = 'evade';
          e.evadeTimer = 1.1;
          const refDir = threatTorp ? this._tmpVec3.copy(threatTorp.vel).normalize() : toPlayerNorm;
          e.evadeDir.crossVectors(refDir, this._up);
          if (e.evadeDir.lengthSq() < 0.05) e.evadeDir.set(1, 0, 0);
          e.evadeDir.normalize().multiplyScalar(e.flankSign);
          e.evadeDir.y += 0.42 * e.vertSign;
          e.evadeDir.normalize();
        }
      }

      // Hit-triggered evasion from Wave 3+ when an enemy drops below 55% HP
      if (this.wave >= 3 && !e.evadeTriggered && e.hp < e.maxHp * 0.55) {
        e.evadeTriggered = true;
        e.aiMode = 'evade';
        e.evadeTimer = 1.25;
        if (e.evadeDir) e.evadeDir.set(0, 0, 0);
      }

      // Switch between approach, role-based attack, and peel-away (a tail chaser sits close on purpose)
      if (dist < 82 && e.aiMode === 'attack' && !(e.tactic && e.tactic.type === 'tail')) {
        e.aiMode = 'evade';
        e.evadeTimer = 2.6 + Math.random() * 1.1;
        if (e.evadeDir) e.evadeDir.set(0, 0, 0);
      } else if (e.aiMode === 'evade') {
        e.evadeTimer -= dt;
        if (e.evadeTimer <= 0 || dist > 235) {
          e.aiMode = 'attack';
          if (e.evadeDir) e.evadeDir.set(0, 0, 0);
        }
      }

      if (e.aiMode === 'evade' && e.tactic) this._endTactic(e);

      // 2. Role-based Pincer Flanking & 3. 3D Vertical Maneuvering (or a coordinated squadron tactic)
      const desired = this._tmpVec2;
      const t = performance.now() * 0.00055 + e.weaveSeed;
      e.tacticSpeed = 1;
      if ((e.attackFriendly || e.bombRun) && e.aiMode === 'attack' && this._steerAtFriendly(e, desired, dt)) {
        desired.normalize();
      } else if (e.tactic && e.aiMode === 'attack' && this._tacticSteer(e, toPlayerNorm, dist, desired, dt)) {
        desired.normalize();
      } else if (e.aiMode === 'attack') {
        if (e.variant === 'bomber') {
          // Standoff missile carrier: holds 175-280m orbit
          if (dist > 280) {
            desired.copy(toPlayerNorm);
            desired.y += 0.18 * e.vertSign;
          } else if (dist < 170) {
            desired.set(-toPlayerNorm.z * e.flankSign, 0.35 * e.vertSign, toPlayerNorm.x * e.flankSign);
            desired.addScaledVector(toPlayerNorm, -0.45);
          } else {
            desired.set(-toPlayerNorm.z * e.flankSign, 0.34 * e.vertSign + Math.sin(t) * 0.12, toPlayerNorm.x * e.flankSign);
            desired.addScaledVector(toPlayerNorm, 0.18);
          }
        } else if (e.variant === 'interceptor' || e.variant === 'vader') {
          // Wide pincer flankers: sweep off player's nose before slashing across 3D lanes
          if (dist > 135) {
            const flankSpread = e.variant === 'vader' ? 95 : 85;
            desired
              .copy(this.playerRoot.position)
              .addScaledVector(playerRight, e.flankSign * flankSpread)
              .addScaledVector(this._up, e.vertSign * 38)
              .sub(e.mesh.position);
          } else {
            desired.set(-toPlayerNorm.z * e.flankSign, 0.42 * e.vertSign + Math.sin(t * 1.4) * 0.16, toPlayerNorm.x * e.flankSign);
            desired.addScaledVector(toPlayerNorm, 0.24);
          }
        } else {
          // TIE Fighter: staggered pincer approach + 3D angled broadside
          if (dist > 145) {
            desired
              .copy(this.playerRoot.position)
              .addScaledVector(playerRight, e.flankSign * 42)
              .addScaledVector(this._up, e.vertSign * 22)
              .sub(e.mesh.position);
          } else {
            desired.set(-toPlayerNorm.z * e.flankSign, 0.32 * e.vertSign + Math.sin(t) * 0.14, toPlayerNorm.x * e.flankSign);
            desired.addScaledVector(toPlayerNorm, 0.26);
          }
        }
        desired.normalize();
      } else {
        // Evasive break-turn (perpendicular jink if triggered by torpedo/lock, else angled peel-away)
        if (e.evadeDir && e.evadeDir.lengthSq() > 0.01) {
          desired.copy(e.evadeDir).addScaledVector(toPlayerNorm, -0.25);
        } else {
          desired.copy(toPlayerNorm).negate();
          desired.y += 0.32 * e.vertSign;
          desired.x += Math.sin(e.weaveSeed * 3 + t) * 0.4 * e.flankSign;
        }
        desired.normalize();
      }

      // Overshoot: a TIE that was on your tail when you broke, looped or cut throttle flies straight on past you
      if (e.overshootTimer > 0) {
        e.overshootTimer -= dt;
        // straight on along the exit heading it was given (your heading, angled ~12 degrees off to one side so
        // it clears the vertical plane of a loop instead of flying into you as you come down)
        desired.copy(e.overshootDir);
        // it was matching your speed to sit on your tail, so it carries that speed on past you
        e.tacticSpeed = Math.min(2.4, Math.max(1.25, (this.cruiseSpeed * 1.1) / e.speed));
      }

      // Defensive jink: a TIE that finds itself in the X-Wing's sights now and then snaps out of the line of fire
      e.jinkTimer = Math.max(0, (e.jinkTimer || 0) - dt);
      if (e.jinkTimer <= 0 && this.wave >= 2 && dist < 280 && -playerFwdNow.dot(toPlayerNorm) > 0.985) {
        if (Math.random() < this.diff.jinkRate * (e.elite ? 1.5 : 1) * dt) {
          e.jinkTimer = 0.45 + Math.random() * 0.3;
          if (!e.jinkDir) e.jinkDir = new THREE.Vector3();
          e.jinkDir.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).cross(toPlayerNorm).normalize();
        }
      }
      if (e.jinkTimer > 0 && e.jinkDir) desired.addScaledVector(e.jinkDir, 1.3).normalize();

      // 4. Obstacle (asteroid) & Wingman separation steering
      avoidVec.set(0, 0, 0);
      for (let astIdx = 0; astIdx < this.env.asteroids.length; astIdx++) {
        const ast = this.env.asteroids[astIdx];
        if (ast.destroyed) continue;
        const safeR = ast.radius + 30;
        const adx = e.mesh.position.x - ast.mesh.position.x;
        const ady = e.mesh.position.y - ast.mesh.position.y;
        const adz = e.mesh.position.z - ast.mesh.position.z;
        const adSq = adx * adx + ady * ady + adz * adz;
        if (adSq > 0.01 && adSq < safeR * safeR) {
          const ad = Math.sqrt(adSq);
          const weight = ((safeR - ad) / safeR) * 2.2;
          avoidVec.x += (adx / ad) * weight;
          avoidVec.y += (ady / ad) * weight;
          avoidVec.z += (adz / ad) * weight;
        }
      }
      for (let j = 0; j < this.enemies.length; j++) {
        if (j === i || this.enemies[j].empTriggered) continue;
        const otherE = this.enemies[j];
        if (otherE.kind === 'turret') continue;
        const other = otherE.mesh.position;
        const sepR = otherE.isLarge ? otherE.hitRadius + 22 : 24;
        const sdx = e.mesh.position.x - other.x;
        const sdy = e.mesh.position.y - other.y;
        const sdz = e.mesh.position.z - other.z;
        const sdSq = sdx * sdx + sdy * sdy + sdz * sdz;
        if (sdSq > 0.01 && sdSq < sepR * sepR) {
          const sd = Math.sqrt(sdSq);
          const weight = ((sepR - sd) / sepR) * (otherE.isLarge ? 3 : 1.4);
          avoidVec.x += (sdx / sd) * weight;
          avoidVec.y += (sdy / sd) * weight;
          avoidVec.z += (sdz / sd) * weight;
        }
      }
      if (avoidVec.lengthSq() > 0.001) {
        desired.add(avoidVec).normalize();
      }

      // Smoothly steer enemy orientation toward desired direction + natural wing banking into turns
      enemyForward.set(0, 0, -1).applyQuaternion(e.mesh.quaternion);
      const turnCrossY = enemyForward.x * desired.z - enemyForward.z * desired.x;
      const bankAngle = THREE.MathUtils.clamp(turnCrossY * 0.95, -0.58, 0.58);

      targetQuat.setFromUnitVectors(this._zNeg, desired);
      rollQuat.setFromAxisAngle(this._zNeg, bankAngle);
      targetQuat.multiply(rollQuat);
      e.mesh.quaternion.slerp(targetQuat, Math.min(1, dt * e.turnRate));

      enemyForward.set(0, 0, -1).applyQuaternion(e.mesh.quaternion);
      e.mesh.position.addScaledVector(enemyForward, e.speed * e.tacticSpeed * dt);
      this._updateFlybySound(e, enemyForward, playerFwdNow, dt);

      // Fire green TIE lasers (holding fire if an asteroid blocks line of sight)
      e.fireTimer -= dt;
      if (e.burstLeft > 0) {
        e.burstCooldown -= dt;
        if (e.burstCooldown <= 0) {
          if (this._hasClearLineOfSight(e.mesh.position, toPlayerNorm, dist)) {
            this._fireEnemyLaser(e);
          }
          e.burstLeft--;
          e.burstCooldown = 0.14;
        }
      } else if (e.aiMode === 'attack' && !e.attackFriendly && !e.bombRun && dist < 360 && e.fireTimer <= 0) {
        const aimDot = enemyForward.dot(toPlayerNorm);
        if (aimDot > 0.86 && this._hasClearLineOfSight(e.mesh.position, toPlayerNorm, dist)) {
          this._fireEnemyLaser(e);
          if ((e.variant === 'interceptor' && this.wave >= 3) || (e.variant === 'vader' && this.wave >= 4)) {
            e.burstLeft = e.variant === 'vader' && this.wave >= 6 ? 2 : 1;
            e.burstCooldown = 0.14;
          }
          e.fireTimer = e.fireRate + Math.random() * 0.55;
        }
      }

      // Enemy Homing Missiles (Wave 4+ Bombers & Vader) with clear line-of-sight check
      if (this.wave >= this.diff.missileWave && (e.variant === 'bomber' || e.variant === 'vader')) {
        e.missileTimer -= dt;
        if (e.missileTimer <= 0 && e.aiMode === 'attack' && dist > 110 && dist < 390) {
          if (this._hasClearLineOfSight(e.mesh.position, toPlayerNorm, dist)) {
            this._fireEnemyMissile(e);
            e.missileTimer = Math.max(5.5, 9.5 - Math.max(0, this.wave - 4) * 0.5) + Math.random() * 2.5;
          } else {
            e.missileTimer = 0.6;
          }
        }
      }

      // Check collision with player ship
      if (dist < e.hitRadius + 3.0) {
        this._damagePlayer(25, e.mesh.position);
        this._damageEnemy(e, 50);
      }
    }
  }

  _fireEnemyLaser(enemy) {
    if (this.jediInvulnerable) return; // the Jedi wave owns the sky until the next wave
    // Fair fights: only TIEs on the player's screen can land hits. Ships out of view still fire now and
    // then, but those bolts are deliberate near misses that cannot do damage: you hear and see fire
    // streaking past from behind, yet every hit comes from a ship you could see.
    const onScreen = this._isOnScreen(enemy.mesh.position);
    if (!onScreen && Math.random() < 0.5) return;
    const muzzles = enemy.mesh.userData.muzzleOffsets;
    const muzzle = muzzles[Math.floor(Math.random() * muzzles.length)];
    const startPos = this._laserStart;
    muzzle.getWorldPosition(startPos);

    // Lead player velocity slightly on Wave 2+ while keeping bolts dodgeable
    const dist = startPos.distanceTo(this.playerRoot.position);
    const lSpeed = enemy.laserSpeed || 235;
    const leadScale = Math.min(0.85, (this.wave - 1) * 0.14);
    const playerFwd = this._tmpVec2.set(0, 0, -1).applyQuaternion(this.playerRoot.quaternion);
    const leadPos = this._tmpVec
      .copy(this.playerRoot.position)
      .addScaledVector(playerFwd, this.speed * (dist / lSpeed) * leadScale);

    const spread = (enemy.spread ?? (enemy.variant === 'vader' ? 4.5 : 8.5)) * this.diff.enemyAimSpread;
    leadPos.x += (Math.random() - 0.5) * spread;
    leadPos.y += (Math.random() - 0.5) * spread;
    leadPos.z += (Math.random() - 0.5) * spread;

    // ...and while you fly an evasive manoeuvre, many on-screen bolts become near misses too
    const nearMiss = !onScreen || Math.random() < this.maneuvers.evadeChance;
    if (nearMiss) {
      // Aim 9-16 units wide of the ship (its hit radius is 3.6)
      leadPos.add(this._tmpVec2.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(9 + Math.random() * 7));
    }

    if (this.lasers.length >= ENEMY_LASER_CAPACITY) return;
    const dir = leadPos.sub(startPos).normalize();

    this.vfx.spawnFlash(startPos, 0x5cff7a, 4.2, 0.09);
    const l = this._newLaser();
    l.pos.copy(startPos);
    l.quat.setFromUnitVectors(this._zNeg, dir);
    l.vel.copy(dir).multiplyScalar(lSpeed);
    l.isPlayer = false;
    l.harmless = nearMiss;
    l.friendlyTarget = null;
    l.damage = enemy.damage * this.diff.enemyLaserDamage;
    l.life = 2.2;
    this.lasers.push(l);

    this.sound.playTieLaser(enemy.variant);
  }

  _fireEnemyMissile(enemy) {
    if (this.jediInvulnerable) return; // the Jedi wave owns the sky until the next wave
    const startPos = enemy.mesh.position;
    const mesh = this._acquirePooled(this._missilePool, this.enemyMissileGeo, this.enemyMissileMat);
    mesh.position.copy(startPos);

    const dir = this._tmpVec.copy(this.playerRoot.position).sub(startPos).normalize();
    mesh.quaternion.setFromUnitVectors(this._zNeg, dir);

    this.enemyMissiles.push({
      mesh,
      vel: dir.clone().multiplyScalar(86 + Math.min(22, Math.max(0, this.wave - 4) * 4)),
      speed: 86 + Math.min(22, Math.max(0, this.wave - 4) * 4),
      life: 4.5,
      trailAcc: 0,
      damage: 20,
      lost: false, // lock broken by a manoeuvre: flies straight on
      decoy: this.maneuvers.liveDecoy() // chasing a flare instead of you
    });
    this.sound.playLockBeep(true);
  }

  _updateEnemyMissiles(dt) {
    for (let i = this.enemyMissiles.length - 1; i >= 0; i--) {
      const m = this.enemyMissiles[i];
      m.life -= dt;

      // Gentle homing steering (easily dodgeable with Boost or banking). A flare pulls the missile onto
      // its decoy (harder, so it cannot swing back to you); a broken lock leaves it flying straight.
      if (m.decoy && m.decoy.life <= 0) {
        m.decoy = null;
        m.lost = true;
        m.life = Math.min(m.life, 1.2);
      }
      if (!m.lost) {
        const target = m.decoy ? m.decoy.pos : this.playerRoot.position;
        const desired = this._tmpVec.copy(target).sub(m.mesh.position).normalize();
        const curDir = this._tmpVec2.copy(m.vel).normalize();
        curDir.lerp(desired, Math.min(1, dt * (m.decoy ? 4 : 1.35))).normalize();
        m.vel.copy(curDir).multiplyScalar(m.speed);
        m.mesh.quaternion.setFromUnitVectors(this._zNeg, curDir);
      }
      m.mesh.position.addScaledVector(m.vel, dt);

      // Exhaust trail emitted at a fixed rate (was "70% of frames": 2.4x more particles at 144 Hz)
      m.trailAcc += dt * 42 * this.quality.fxScale;
      while (m.trailAcc >= 1) {
        m.trailAcc -= 1;
        this._spawnImpactSparks(m.mesh.position, 0xff7722, 1, 0.25, 12);
      }

      let remove = m.life <= 0;
      if (!remove && m.decoy && m.mesh.position.distanceToSquared(m.decoy.pos) < 4 * 4) {
        this._spawnImpactSparks(m.mesh.position, 0xffb055, 12, 0.45, 34);
        this.vfx.spawnFlash(m.mesh.position, 0xffc070, 7, 0.16);
        remove = true;
      } else if (!remove && !m.decoy && m.mesh.position.distanceTo(this.playerRoot.position) < 4.5) {
        this._damagePlayer(m.damage, m.mesh.position);
        this._spawnImpactSparks(m.mesh.position, 0xff5522, 10, 0.4, 38);
        remove = true;
      }

      if (!remove) {
        for (let astIdx = 0; astIdx < this.env.asteroids.length; astIdx++) {
          const ast = this.env.asteroids[astIdx];
          if (ast.destroyed) continue;
          if (m.mesh.position.distanceTo(ast.mesh.position) < ast.radius + 1.2) {
            this._spawnImpactSparks(m.mesh.position, 0xffaa44, 6, 0.3, 25);
            remove = true;
            break;
          }
        }
      }

      if (remove) {
        this._releasePooled(this._missilePool, m.mesh);
        this.enemyMissiles.splice(i, 1);
      }
    }
  }

  _distSqPointToSegment(p, a, b) {
    const ab = this._tmpVec2.copy(b).sub(a);
    const ap = this._tmpVec3.copy(p).sub(a);
    const abLenSq = ab.lengthSq();
    if (abLenSq < 1e-6) return ap.lengthSq();
    const t = THREE.MathUtils.clamp(ap.dot(ab) / abLenSq, 0, 1);
    const closest = ab.multiplyScalar(t).add(a);
    return p.distanceToSquared(closest);
  }

  _updateLasers(dt) {
    const prevPos = this._tmpVec;
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      l.life -= dt;
      prevPos.copy(l.pos);
      l.pos.addScaledVector(l.vel, dt);

      let remove = l.life <= 0;

      if (!remove && l.isPlayer) {
        // Swept segment-vs-sphere check prevents fast laser tunneling
        for (let j = this.enemies.length - 1; j >= 0; j--) {
          const e = this.enemies[j];
          const hitR = e.hitRadius + 1.8;
          if (this._distSqPointToSegment(e.mesh.position, prevPos, l.pos) <= hitR * hitR) {
            if (!e.shielded) this._spawnImpactSparks(l.pos, 0xff5533, 6);
            remove = true;
            this._damageEnemy(e, l.damage, l.pos);
            break;
          }
        }
      } else if (!remove && l.friendlyTarget) {
        const f = l.friendlyTarget;
        if (!f.dead && !f.gone && this._distSqPointToSegment(f.mesh.position, prevPos, l.pos) <= f.hitRadius * f.hitRadius) {
          this._damageFriendly(f, l.damage, l.pos);
          remove = true;
        }
      } else if (!remove && !l.isPlayer && !l.harmless) {
        // Check hit against player
        if (this._distSqPointToSegment(this.playerRoot.position, prevPos, l.pos) <= 3.6 * 3.6) {
          this._damagePlayer(l.damage, l.pos);
          this._spawnImpactSparks(l.pos, 0x33ff66, 6);
          remove = true;
        }
      }

      // Check hit against asteroids
      if (!remove) {
        for (let astIdx = 0; astIdx < this.env.asteroids.length; astIdx++) {
          const ast = this.env.asteroids[astIdx];
          if (ast.destroyed) continue;
          if (this._distSqPointToSegment(ast.mesh.position, prevPos, l.pos) <= ast.radius * ast.radius) {
            this._spawnImpactSparks(l.pos, 0xffaa44, 4);
            remove = true;
            break;
          }
        }
      }

      if (remove) {
        this.lasers.splice(i, 1);
        this._laserFree.push(l);
      }
    }
    this._syncLaserInstances();
  }

  _updateTorpedoes(dt) {
    const prevPos = this._tmpVec;
    for (let i = this.torpedoesList.length - 1; i >= 0; i--) {
      const t = this.torpedoesList[i];
      t.life -= dt;

      // Homing steering
      if (t.target && this.enemies.includes(t.target)) {
        const desired = this._tmpVec2.copy(t.target.mesh.position).sub(t.mesh.position).normalize();
        const curDir = this._tmpVec3.copy(t.vel).normalize();
        curDir.lerp(desired, Math.min(1, dt * 5.2)).normalize();
        t.vel.copy(curDir).multiplyScalar(195);
      }

      prevPos.copy(t.mesh.position);
      t.mesh.position.addScaledVector(t.vel, dt);

      t.rig.update(dt, this.camera.position);
      // A few crackling sparks shed from the corona (fixed rate, frame-rate independent)
      t.trailAcc += dt * 16 * this.quality.fxScale;
      while (t.trailAcc >= 1) {
        t.trailAcc -= 1;
        this._spawnImpactSparks(t.mesh.position, 0xff8cff, 1, 0.3, 14, 0.35);
      }

      let hit = t.life <= 0;
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        // a torpedo homing on a turret flies through its own gunboat's hull sphere to reach it
        if (e.kind === 'gunboat' && t.target && t.target.parent === e && this.enemies.includes(t.target)) continue;
        if (t.mesh.position.distanceTo(e.mesh.position) < e.hitRadius + 4.0) {
          hit = true;
          this._spawnExplosion(t.mesh.position, e.shielded ? 0.8 : 1.3, e.shielded);
          this._playExplosionAt(t.mesh.position, 1.1);
          this._damageEnemy(e, t.damage, t.mesh.position);
          break;
        }
      }

      // Meteoroid collision: destroy small ones, deflect large ones
      if (!hit) {
        for (let astIdx = 0; astIdx < this.env.asteroids.length; astIdx++) {
          const ast = this.env.asteroids[astIdx];
          if (ast.destroyed) continue;
          const hitR = ast.radius + 2.4;
          if (this._distSqPointToSegment(ast.mesh.position, prevPos, t.mesh.position) <= hitR * hitR) {
            hit = true;
            if (ast.radius <= SMALL_ASTEROID_MAX_RADIUS) {
              ast.destroyed = true;
              ast.mesh.visible = false;
              this._spawnExplosion(ast.mesh.position, Math.max(0.75, ast.radius * 0.12));
              this._spawnImpactSparks(ast.mesh.position, 0xffaa66, 16, 0.65, 58);
              this._playExplosionAt(ast.mesh.position, 1.0);
              this.cameraShake = Math.max(this.cameraShake, 0.38);
            } else {
              const torpDir = this._tmpVec.copy(t.vel).normalize();
              this._deflectAsteroid(ast, torpDir, 44, t.mesh.position);
              this._spawnExplosion(t.mesh.position, 1.0);
              this._spawnImpactSparks(t.mesh.position, 0xffaa66, 10, 0.45, 42);
              this._playExplosionAt(t.mesh.position, 0.85);
              this.cameraShake = Math.max(this.cameraShake, 0.3);
            }
            break;
          }
        }
      }

      if (hit) {
        this._releaseTorpedoRig(t.rig);
        this.torpedoesList.splice(i, 1);
      }
    }
  }

  _destroyEnemy(index, blueBlast = false) {
    const e = this.enemies[index];
    const pos = e.mesh.position.clone();
    if (e.flyby?.playing) e.flyby.stop();

    this._scoreKill(e.score);
    this.kills += 1;

    const scale = e.kind === 'gunboat' ? 3.0 : e.variant === 'vader' ? 2.2 : e.variant === 'bomber' ? 1.5 : 1.0;
    this._spawnExplosion(pos, scale, blueBlast);
    this._playExplosionAt(pos, scale);
    this.cameraShake = Math.max(this.cameraShake, Math.min(1.2, 0.55 * scale));

    if (e.kind === 'turret' && e.parent) {
      const boat = e.parent;
      boat.turrets = boat.turrets.filter((t) => t !== e);
      const left = boat.turrets.length;
      if (left > 0) boat.label = `IMPERIAL GUNBOAT [SHIELDED · ${left} TURRET${left > 1 ? 'S' : ''} LEFT]`;
      if (left === 0 && this.enemies.includes(boat)) {
        boat.shielded = false;
        boat.label = 'IMPERIAL GUNBOAT';
        this.hud.showWaveBanner('GUNBOAT SHIELDS DOWN', 'ALL TURRETS DESTROYED — HIT THE HULL');
        this.sound.playLockBeep(true);
      }
    }
    if (e.kind === 'gunboat') {
      // Secondary detonations along the hull, and the hangar's last fighters lose their carrier
      const fwd = this._tmpVec2.set(0, 0, -1).applyQuaternion(e.mesh.quaternion);
      for (const k of [-11, -4, 5, 12]) {
        this._spawnExplosion(this._tmpVec.copy(pos).addScaledVector(fwd, k * GUNBOAT_SCALE).add(this._tmpVec3.set((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 3, 0)), 1.5 + Math.random() * 0.7);
      }
      for (const t of e.turrets) {
        const ti = this.enemies.indexOf(t);
        if (ti >= 0) {
          this.scene.remove(t.mesh);
          this.enemies.splice(ti, 1);
          if (ti < index) index--;
        }
      }
      e.turrets.length = 0;
      this.hud.showWaveBanner('GUNBOAT DESTROYED', `+${Math.round(e.score * this._killMultiplier())} POINTS`);
    }

    // Drop random powerups ('shield', 'torpedo', or 'laser') with lower laser-boost odds; a gunboat drops one of each
    const drops = e.kind === 'gunboat' ? ['shield', 'torpedo', 'laser'] : [];
    if (!drops.length && (e.variant === 'bomber' || e.variant === 'vader' || Math.random() < this.diff.dropChance)) {
      const roll = Math.random();
      drops.push(roll < 0.45 ? 'shield' : roll < 0.80 ? 'torpedo' : 'laser');
    }
    drops.forEach((type, k) => {
      const mesh = createPowerupMesh(type);
      mesh.position.copy(pos);
      if (drops.length > 1) mesh.position.x += (k - 1) * 9;
      this.scene.add(mesh);
      this.powerups.push({ mesh, type, life: 28, age: 0, pulled: false });
      if (type === 'laser') {
        this.sound.playLaserDropChime();
      }
    });

    if (this.lockedTarget === e) {
      this.lockedTarget = null;
      this.lockProgress = 0;
    }

    this._disposeEnemyEmp(e);
    // TIE geometry/materials are shared per variant: just detach the ship (nothing to dispose)
    this.scene.remove(e.mesh);
    const at = this.enemies.indexOf(e);
    if (at >= 0) this.enemies.splice(at, 1);
  }

  _disposeEnemyEmp(e) {
    if (!e.empGroup) return;
    if (e.empArcLines) {
      for (const item of e.empArcLines) {
        item.geo.dispose();
        if (item.sparkMat) item.sparkMat.dispose();
      }
    }
    if (e.empArcMat) e.empArcMat.dispose();
    e.empGroup = null;
  }

  /** @param {THREE.Vector3} [hitPos] where the hit came from (drives the shield impact glow) */
  _damagePlayer(amount, hitPos = null) {
    if (this.mode !== 'playing' || this.continueGraceTimer > 0) return;
    if (this.jediInvulnerable) {
      // Jedi wave launched: the shield absorbs everything until the next wave begins
      this.shieldFx.hit(hitPos, 1.25);
      return;
    }
    this.shieldRegenDelay = this.diff.shieldRegenDelay;

    const hadShield = this.shield > 0;
    if (hadShield) this.shieldFx.hit(hitPos, Math.min(1.3, 0.55 + amount / 25));
    let hullDamage = amount;
    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, amount);
      this.shield -= absorbed;
      hullDamage = amount - absorbed;
    }
    if (hullDamage > 0) {
      this.hull -= hullDamage;
      this._waveHullHit = true;
      this._breakStreak();
    }

    this.cameraShake = Math.max(this.cameraShake, hadShield ? 0.5 : 0.9);
    this.hud.flashHit(hadShield);
    this.sound.playPlayerHit(hadShield);

    if (this.hull <= 0) {
      this.hull = 0;
      this._beginPlayerDeath();
    }
  }

  /**
   * The X-Wing explodes: a big blast with secondary detonations and a hard shake, the ship disappears,
   * controls stop while the world keeps running, and the game-over screen follows half a second later
   * (the blast keeps playing behind it). Cockpit view pulls back to the chase camera to show the blast.
   */
  _beginPlayerDeath() {
    if (this.mode !== 'playing') return;
    this.mode = 'dying';
    this.maneuvers.cancel();
    this._deathTimer = 0.5;
    const pos = this.playerRoot.position;
    this._spawnExplosion(pos, 2.4);
    this._spawnImpactSparks(pos, 0xffc070, 26, 0.8, 70);
    this.sound.playExplosion(2.0);
    this.sound.updateEngine(0, false, false);
    this.cameraShake = Math.max(this.cameraShake, 1.3);
    this.playerModel.visible = false;
    this.playerBeamsGroup.visible = false;
    this.beamHitFlare.visible = false;
    this.shieldFx.clear();
    this.cockpit.setVisible(false);
    if (this.cameraMode === 'cockpit') this._camOffsetValid = false; // jump straight to the chase view
    this.keys.clear();
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
  }

  _updatePowerups(dt) {
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const p = this.powerups[i];
      p.life -= dt;
      p.age = (p.age || 0) + dt;
      p.mesh.rotation.y += dt * (p.type === 'laser' ? 3.8 : 2.2);
      p.mesh.rotation.x += dt * 1.1;
      if (p.mesh.userData.isLaserBoost) {
        const { gyro1, gyro2 } = p.mesh.userData;
        gyro1.rotation.z += dt * 4.5;
        gyro2.rotation.x -= dt * 5.2;
        const pulse = 1 + Math.sin(performance.now() * 0.008) * 0.14;
        p.mesh.scale.setScalar(pulse);
      }

      // Tractor-beam pull engages only once the player flies within POWERUP_PULL_RANGE
      const toPlayer = this._tmpVec.copy(this.playerRoot.position).sub(p.mesh.position);
      const distToPlayer = toPlayer.length();
      if (distToPlayer <= POWERUP_PULL_RANGE) {
        p.pulled = true;
      }
      if (p.pulled && distToPlayer > 0.001 && p.age > 0.15) {
        const ramp = Math.min(1, (p.age - 0.15) / 0.4);
        const pullSpeed = (115 + Math.min(85, distToPlayer * 0.35)) * ramp;
        const step = Math.min(distToPlayer, pullSpeed * dt);
        p.mesh.position.addScaledVector(toPlayer.normalize(), step);
      }

      const d = p.mesh.position.distanceTo(this.playerRoot.position);
      if (d < 22) {
        if (p.type === 'shield') {
          this.shield = Math.min(this.maxShield, this.shield + this.diff.shieldPickup);
          this.hull = Math.min(this.maxHull, this.hull + 15);
        } else if (p.type === 'laser') {
          const added = this.laserBoostTimer > 0 ? 3.0 : 5.0;
          this.laserBoostTimer = Math.min(MAX_LASER_BOOST_TIME, this.laserBoostTimer + added);
          this.laserBoostMax = Math.max(5.0, this.laserBoostMax, this.laserBoostTimer);
          this.laserEnergy = 100;
          this.beamOverheated = false;
        } else {
          this.torpedoes = Math.min(this.maxTorpedoes, this.torpedoes + 2);
        }
        this.sound.playPowerup();
        this.scene.remove(p.mesh);
        this.powerups.splice(i, 1);
        continue;
      }

      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.powerups.splice(i, 1);
      }
    }
  }

  _createRadialTexture(stops) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    stops.forEach(([offset, color]) => grad.addColorStop(offset, color));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
  }

  /** Explosion sound placed where it happened: panned by side relative to the camera, muffled by distance. */
  _playExplosionAt(pos, scale) {
    const cam = this.camera;
    const toPos = this._sndVec.copy(pos).sub(cam.position);
    const distance = toPos.length();
    const right = this._sndRight.set(1, 0, 0).applyQuaternion(cam.quaternion);
    const pan = distance > 1e-3 ? (toPos.dot(right) / distance) * 0.85 : 0;
    this.sound.playExplosion(scale, { pan, distance });
  }

  _spawnExplosion(pos, scale = 1, blueWhite = false) {
    this.vfx.spawnExplosion(pos, scale, blueWhite);
  }

  _spawnImpactSparks(pos, color, count, duration = 0.4, speed = 35, size = 0.45) {
    this.vfx.spawnImpactSparks(pos, color, count, duration, speed, size);
  }

  _updateParticles(dt) {
    this.vfx.update(dt);
    // The camera sits inside the bubble in cockpit view: rely on the screen flash there instead
    this.shieldFx.enabled = this.cameraMode !== 'cockpit';
    this.shieldFx.update(dt);
  }

  _updateCamera(dt) {
    // Dynamic FOV with speed + dramatic dolly-zoom squeeze during hyperspace warp
    const prevFov = this.camera.fov;
    let targetFov;
    let chaseBack = 13.0;
    if (this.isWarping) {
      const progress = Math.min(1, this.warpElapsed / this.warpDuration);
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
      targetFov = 68 + fovKick * 38; // Authentic 68 -> 106 deg Star Wars FOV kick
      chaseBack = 13.0 + fovKick * 3.0;
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 16));
    } else {
      const speedRatio = (this.speed - this.minSpeed) / (this.boostSpeed - this.minSpeed);
      targetFov = 66 + speedRatio * 18;
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 10));
    }
    if (Math.abs(this.camera.fov - prevFov) > 1e-4) {
      this.camera.updateProjectionMatrix();
    }

    if (this.cameraMode === 'cockpit' && this.mode !== 'dying') {
      const cockpitPos = this._camTargetPos
        .copy(COCKPIT_EYE)
        .applyQuaternion(this.playerRoot.quaternion)
        .add(this.playerRoot.position);
      this.camera.position.copy(cockpitPos);
      this.camera.quaternion.copy(this.playerRoot.quaternion);
    } else {
      // Tight, level 3rd-person chase cam parallel to ship forward axis so lasers align straight with reticle.
      // The camera offset is smoothed RELATIVE to the ship (frame-rate independent) instead of lerping the
      // world position: the old `position.lerp(target, dt * 24)` made the camera's lag behind the ship
      // depend on each frame's dt, so any frame-time variation made the X-Wing visibly shake on screen.
      // The speed-based term reproduces the old "ship pulls ahead when boosting" feel deterministically.
      // While the X-Wing explodes the camera pulls back to frame the blast
      const back = chaseBack + this.speed * 0.025 + (this.mode === 'dying' ? 22 : 0);
      const desiredOffset = this._camTargetPos.set(0, 2.7, back).applyQuaternion(this.playerRoot.quaternion);
      if (!this._camOffsetValid) {
        this._camOffset.copy(desiredOffset);
        this._camOffsetValid = true;
      } else {
        this._camOffset.lerp(desiredOffset, 1 - Math.exp(-30 * dt));
      }
      this.camera.position.copy(this.playerRoot.position).add(this._camOffset);

      const lookAhead = this._camLookTarget
        .set(0, 2.7, -220)
        .applyQuaternion(this.playerRoot.quaternion)
        .add(this.playerRoot.position);

      this.camera.up.copy(this._up).applyQuaternion(this.playerRoot.quaternion);
      this.camera.lookAt(lookAhead);
    }

    // Apply camera shake; never during a hyperspace jump, which is perfectly smooth
    if (this.isWarping) this.cameraShake = 0;
    if (this.cameraShake > 0.01) {
      this.camera.position.x += (Math.random() - 0.5) * this.cameraShake;
      this.camera.position.y += (Math.random() - 0.5) * this.cameraShake;
      this.cameraShake *= Math.pow(0.04, dt);
    } else {
      this.cameraShake = 0;
    }
  }
}
