/**
 * Quality tiers & low-end device detection.
 *
 * The tier is decided once at startup (before the WebGL context is created, because
 * MSAA cannot be toggled later). Override with `?quality=low|medium|high` or the
 * QUALITY button on the launch screen (persisted in localStorage).
 */

const STORAGE_KEY = 'sw_rogue_starfighter_quality';
export const QUALITY_OPTIONS = ['auto', 'high', 'medium', 'low'];

const TIERS = {
  high: {
    tier: 'high',
    shipDetail: { textures: 1, greebles: 1, bump: true, farTies: 90 }, // see ship-kit.js
    antialias: true,
    maxPixelRatio: 1.5,
    minPixelRatio: 0.85,
    // Fixed point-light budget: lights are created once and never added/removed,
    // so lit shaders are compiled exactly once.
    explosionLights: 2,
    jediLight: true,
    boostLight: true,
    starCount: 4200,
    sparkCapacity: 1400,
    puffCapacity: 420,
    emberCapacity: 2600,
    debrisCapacity: 900,
    explosionRigs: 10,
    fxScale: 1.0,
    warpOctaves: 4,
    jediSphereSegments: [64, 40],
    hudDpr: 2,
    hudFps: 60,
    menuFps: 60,
    lowFxCss: false,
    halfPanoramas: false
  },
  medium: {
    tier: 'medium',
    shipDetail: { textures: 1, greebles: 0.75, bump: true, farTies: 70 }, // see ship-kit.js
    antialias: true,
    maxPixelRatio: 1.25,
    minPixelRatio: 0.75,
    explosionLights: 1,
    jediLight: true,
    boostLight: false,
    starCount: 3200,
    sparkCapacity: 900,
    puffCapacity: 300,
    emberCapacity: 1600,
    debrisCapacity: 600,
    explosionRigs: 8,
    fxScale: 0.75,
    warpOctaves: 3,
    jediSphereSegments: [48, 32],
    hudDpr: 1.5,
    hudFps: 60,
    menuFps: 60,
    lowFxCss: false,
    halfPanoramas: false
  },
  low: {
    tier: 'low',
    shipDetail: { textures: 0.5, greebles: 0.4, bump: false, farTies: 45 }, // see ship-kit.js
    antialias: false,
    maxPixelRatio: 1.0,
    minPixelRatio: 0.6,
    explosionLights: 0,
    jediLight: false,
    boostLight: false,
    starCount: 2200,
    sparkCapacity: 500,
    puffCapacity: 160,
    emberCapacity: 700,
    debrisCapacity: 260,
    explosionRigs: 6,
    fxScale: 0.5,
    warpOctaves: 2,
    jediSphereSegments: [36, 24],
    hudDpr: 1,
    hudFps: 30,
    menuFps: 30,
    lowFxCss: true,
    // 360° sectors use their 1946×512 copies: 5 MB of graphics memory each instead of 21 MB
    halfPanoramas: true
  }
};

export function getQualityPreference() {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('quality');
    if (fromUrl && QUALITY_OPTIONS.includes(fromUrl)) return fromUrl;
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored && QUALITY_OPTIONS.includes(stored)) return stored;
  } catch {
    // localStorage may be unavailable (privacy mode)
  }
  return 'auto';
}

export function setQualityPreference(pref) {
  try {
    if (pref === 'auto') localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    // ignore
  }
}

const GPU_INFO_KEY = 'sw_rogue_starfighter_gpu';

function readGpuInfo(gl) {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
  const maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 0;
  const webgl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
  return { renderer, maxTexture, webgl2 };
}

/**
 * Stores the GPU details read from the game's own WebGL context, so later visits can pick the tier
 * without opening a throwaway context first (measured at several hundred ms during start-up).
 * Re-read on every visit, so a changed GPU or browser setting corrects itself on the next load.
 */
export function rememberGpuInfo(gl) {
  try {
    if (gl) localStorage.setItem(GPU_INFO_KEY, JSON.stringify(readGpuInfo(gl)));
  } catch {
    // storage unavailable: the probe simply runs again next time
  }
}

function readGpuRenderer() {
  try {
    const cached = JSON.parse(localStorage.getItem(GPU_INFO_KEY) || 'null');
    if (cached && typeof cached.renderer === 'string') return cached;
  } catch {
    // ignore and probe
  }
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return { renderer: '', maxTexture: 0, webgl2: false };
    const info = readGpuInfo(gl);
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return info;
  } catch {
    return { renderer: '', maxTexture: 0, webgl2: false };
  }
}

/** Heuristic auto-detection. Errs on the side of "medium" for unknown hardware. */
export function detectAutoTier() {
  const { renderer, maxTexture, webgl2 } = readGpuRenderer();
  const r = renderer.toLowerCase();
  const ua = (navigator.userAgent || '').toLowerCase();
  const mobile = /android|iphone|ipad|ipod|mobile|silk|kindle/.test(ua) || (navigator.maxTouchPoints > 1 && /macintosh/.test(ua));
  const cores = navigator.hardwareConcurrency || 4;
  const memory = navigator.deviceMemory || 8;

  const softwareGpu = /swiftshader|llvmpipe|softpipe|basic render|microsoft basic|software/.test(r);
  const weakGpu =
    /mali-[gt]?[0-9]{1,2}\b|mali-4|adreno \(tm\) [1-5][0-9]{2}\b|powervr|sgx|intel\(r\) (hd|uhd) graphics( [1-6][0-9]{2})?\b|intel hd|gma|videocore/.test(r);
  const discrete = /nvidia|geforce|rtx|gtx|quadro|radeon rx|radeon pro|arc a[0-9]/.test(r);

  if (!webgl2 || softwareGpu || memory <= 2 || cores <= 2 || (maxTexture && maxTexture < 4096)) return 'low';
  if (mobile) return weakGpu || memory <= 4 ? 'low' : 'medium';
  if (weakGpu) return 'low';
  if (discrete) return 'high';
  // Modern integrated GPUs (Iris Xe, Radeon iGPU, Apple M) and unknown hardware
  return 'medium';
}

export function resolveQuality() {
  const preference = getQualityPreference();
  const tierName = preference === 'auto' ? detectAutoTier() : preference;
  const settings = { ...(TIERS[tierName] || TIERS.medium), preference };
  return settings;
}

/**
 * Adaptive resolution: lowers the canvas pixel ratio when frames are consistently slow.
 *
 * Resizing the drawing buffer reallocates GPU memory and can itself stall for 100+ ms
 * (measured ~135 ms on Iris Xe/D3D11 with MSAA), so changes are *queued* and applied at a
 * calm moment (hyperspace jump, pause, menu) via applyPending(). Only when the game is
 * badly struggling (sustained < ~33 fps) is a downgrade applied immediately.
 * Upgrades happen only with clear headroom (e.g. high-refresh displays).
 */
export class AdaptiveResolution {
  constructor(renderer, quality, onChange = null) {
    this.renderer = renderer;
    this.max = Math.min(window.devicePixelRatio || 1, quality.maxPixelRatio);
    this.min = Math.min(this.max, quality.minPixelRatio);
    this.current = this.max;
    this.pending = null;
    this.onChange = onChange;
    this.enabled = true;
    this._avg = 16.7;
    this._slowTime = 0;
    this._severeTime = 0;
    this._fastTime = 0;
    this._cooldown = 4;
    this._downgrades = 0;
    renderer.setPixelRatio(this.current);
  }

  /** @param frameMs raw time between frames (ms) */
  sample(frameMs) {
    if (!this.enabled || !(frameMs > 0) || frameMs > 250) return;
    this._avg += (frameMs - this._avg) * 0.05;
    const dt = frameMs / 1000;
    if (this._cooldown > 0) {
      this._cooldown -= dt;
      return;
    }
    this._slowTime = this._avg > 22 ? this._slowTime + dt : Math.max(0, this._slowTime - dt * 0.5);
    this._severeTime = this._avg > 30 ? this._severeTime + dt : 0;
    this._fastTime = this._avg < 12.5 ? this._fastTime + dt : 0;

    const target = this.pending ?? this.current;
    if (this._slowTime > 3 && target > this.min + 0.001) {
      this.pending = Math.max(this.min, target - 0.15);
      this._slowTime = 0;
    } else if (this._fastTime > 8 && target < this.max - 0.001 && this._downgrades < 3) {
      this.pending = Math.min(this.max, target + 0.1);
      this._fastTime = 0;
    }
    if (this._severeTime > 3 && this.pending !== null && this.pending < this.current) {
      this.applyPending();
    }
  }

  /** Apply a queued resolution change now (call at calm moments). */
  applyPending() {
    if (this.pending === null || Math.abs(this.pending - this.current) < 0.001) {
      this.pending = null;
      return false;
    }
    if (this.pending < this.current) this._downgrades++;
    this.current = Math.round(this.pending * 100) / 100;
    this.pending = null;
    this.renderer.setPixelRatio(this.current);
    this._slowTime = 0;
    this._severeTime = 0;
    this._fastTime = 0;
    this._cooldown = 4;
    if (this.onChange) this.onChange(this.current);
    return true;
  }
}
