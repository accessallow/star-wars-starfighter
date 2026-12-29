import { TIE_ENGINES } from './tie-sounds.js';

/**
 * Procedural Web Audio synthesizer for Star Wars starfighter sound effects.
 * Works completely offline with zero external audio assets.
 */
const MAX_EXPLOSION_VOICES = 6;
const MAX_TIE_LASER_VOICES = 8;
const MAX_FLYBY_VOICES = 3;
const TIE_LASER_LEVEL = 0.16;
const TIE_FLYBY_LEVEL = 0.36;

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicMuted = false;
    this.masterGain = null;
    this.musicIntensity = 1.0;
    this.currentTrackUrl = null;
    this.customTrackUrl = null;
    this.checkedLocalStarWarsFile = false;
    this.musicAudio = new Audio();
    this.musicAudio.loop = true;
    this.musicAudio.preload = 'auto';
    this.musicAudio.volume = 0.42;
    this.springBus = null;
    this.engineGain = null;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.noiseBuffer = null;
  }

  /**
   * Creates the AudioContext + graph ahead of the first user gesture (it starts suspended and is
   * resumed by init() on the LAUNCH click), so the slow audio-device open happens during the menu.
   */
  prepare() {
    if (this.ctx) return;
    try {
      this._building = true;
      this.init();
    } catch {
      // ignore: init() will retry on the user gesture
    } finally {
      this._building = false;
    }
    // Point the music element at the first track now, so loading the file and setting up the decoder
    // happen during the menu instead of in the first frames after LAUNCH. startMusic() sees the same
    // URL and only has to call play().
    if (!this.currentTrackUrl) {
      this.currentTrackUrl = this._pickTrackForWave(1);
      this.musicAudio.src = this.currentTrackUrl;
    }
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state !== 'running') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    // Opening the sound device freezes the page for 1-2 s on Windows. Browsers that can switch devices start without
    // one and open the default device in the background; others open it here.
    const later = 'setSinkId' in AudioCtx.prototype && !this._openDeviceNow;
    this.ctx = later ? new AudioCtx({ sinkId: { type: 'none' } }) : new AudioCtx();
    if (later) {
      const ctx = this.ctx;
      ctx.setSinkId('').catch(() => {
        // could not switch: start again the ordinary way, or the game would stay silent
        this._openDeviceNow = true;
        const resume = ctx.state === 'running';
        ctx.close().catch(() => {});
        this.ctx = null;
        this._building = !resume;
        this.init();
        this._building = false;
      });
    }
    if (this.ctx.state === 'suspended' && !this._building) {
      this.ctx.resume().catch(() => {});
    }

    const compressor = this.ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.15;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.85;

    this.masterGain.connect(compressor);
    compressor.connect(this.ctx.destination);

    this.noiseBuffer = this._createNoiseBuffer(1.5);
    this._loadExplosionSound();
    this._setupSpringReverb();
    this._setupEngineHum();
    this._checkLocalStarWarsTheme();
  }

  _checkLocalStarWarsTheme() {
    if (this.checkedLocalStarWarsFile) return;
    this.checkedLocalStarWarsFile = true;
    fetch('./assets/star_wars_theme.mp3', { method: 'HEAD' })
      .then((res) => {
        if (res.ok && !this.customTrackUrl) {
          this.customTrackUrl = './assets/star_wars_theme.mp3';
          if (!this.musicAudio.paused) {
            this.startMusic(1);
          }
        }
      })
      .catch(() => {});
  }

  setCustomMusicFile(file) {
    if (!file) return;
    this.init();
    if (this.customTrackUrl && this.customTrackUrl.startsWith('blob:')) {
      URL.revokeObjectURL(this.customTrackUrl);
    }
    this.customTrackUrl = URL.createObjectURL(file);
    this.currentTrackUrl = null;
    this.startMusic(1);
  }

  _pickTrackForWave(wave = 1) {
    if (this.customTrackUrl) return this.customTrackUrl;
    return './assets/star_wars_theme.mp3';
  }

  setMusicMuted(muted) {
    this.musicMuted = muted;
    this.musicAudio.muted = this.muted || this.musicMuted;
  }

  setMusicIntensity(level) {
    this.musicIntensity = Math.max(0.1, Math.min(1.2, level));
    this.musicAudio.volume = Math.min(1, 0.42 * this.musicIntensity);
  }

  startMusic(wave = 1) {
    const targetUrl = this._pickTrackForWave(wave);
    if (this.currentTrackUrl !== targetUrl) {
      this.currentTrackUrl = targetUrl;
      this.musicAudio.src = targetUrl;
      this.musicAudio.currentTime = 0;
    }
    this.musicAudio.muted = this.muted || this.musicMuted;
    this.musicAudio.volume = Math.min(1, 0.42 * this.musicIntensity);
    this.musicAudio.play().catch(() => {});
  }

  setMusicTrackForWave(wave) {
    const targetUrl = this._pickTrackForWave(wave);
    if (this.currentTrackUrl !== targetUrl) {
      this.currentTrackUrl = targetUrl;
      this.musicAudio.src = targetUrl;
      this.musicAudio.currentTime = 0;
      if (!this.muted && !this.musicMuted) {
        this.musicAudio.play().catch(() => {});
      }
    }
  }

  stopMusic() {
    this.musicAudio.pause();
  }

  _setupSpringReverb() {
    // Emulates Ben Burtt's metallic cable / spring-tank resonance on Star Wars blasters
    const input = this.ctx.createGain();
    const delay = this.ctx.createDelay(0.1);
    delay.delayTime.value = 0.024;

    const feedback = this.ctx.createGain();
    feedback.gain.value = 0.36;

    const damp = this.ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2300;

    const wet = this.ctx.createGain();
    wet.gain.value = 0.34;

    input.connect(delay);
    delay.connect(damp);
    damp.connect(feedback);
    feedback.connect(delay);
    damp.connect(wet);
    wet.connect(this.masterGain);

    this.springBus = input;
  }

  _ensureReady() {
    if (this.muted) return false;
    if (!this.ctx) return false;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  setMuted(muted) {
    this.muted = muted;
    this.musicAudio.muted = this.muted || this.musicMuted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.04);
    }
    if (this.engineGain && this.ctx && muted) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    }
  }

  _createNoiseBuffer(seconds) {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  _setupEngineHum() {
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.value = 68;

    osc2.type = 'triangle';
    osc2.frequency.value = 102;

    filter.type = 'lowpass';
    filter.frequency.value = 180;
    filter.Q.value = 0.8;

    gain.gain.value = 0;

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc1.start();
    osc2.start();

    this.engineOsc1 = osc1;
    this.engineOsc2 = osc2;
    this.engineGain = gain;
  }

  updateEngine(speedRatio, isBoosting, active) {
    if (!this.ctx || !this.engineOsc1 || !this.engineGain) return;
    if (this.ctx.state === 'suspended' && active && !this.muted) {
      this.ctx.resume().catch(() => {});
    }
    const now = this.ctx.currentTime;
    if (this.muted || !active) {
      if (this._engineLastGain !== 0) {
        this.engineGain.gain.setTargetAtTime(0, now, 0.08);
        this._engineLastGain = 0;
        this._engineLastFreq = undefined;
      }
      return;
    }
    const clampedRatio = Math.max(0, Math.min(1.5, speedRatio));
    const baseFreq = 64 + clampedRatio * 34 + (isBoosting ? 28 : 0);
    const targetGain = 0.012 + clampedRatio * 0.012 + (isBoosting ? 0.022 : 0);
    // Only schedule new automation when the target actually moved (was 3 events every frame)
    if (
      this._engineLastFreq !== undefined &&
      Math.abs(baseFreq - this._engineLastFreq) < 0.25 &&
      Math.abs(targetGain - this._engineLastGain) < 0.0002 &&
      now - this._engineLastTime < 0.5
    ) {
      return;
    }
    this._engineLastFreq = baseFreq;
    this._engineLastGain = targetGain;
    this._engineLastTime = now;
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.49, now, 0.08);
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.08);
  }

  playLaunchFanfare() {
    if (!this._ensureReady()) return;
    const now = this.ctx.currentTime;
    // Heroic brassy fifths on mission launch
    const notes = [
      { freq: 293.66, start: 0.0, dur: 0.16 },
      { freq: 440.0, start: 0.16, dur: 0.18 },
      { freq: 587.33, start: 0.34, dur: 0.42 }
    ];
    notes.forEach((n) => {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(n.freq, now + n.start);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1600, now + n.start);

      gain.gain.setValueAtTime(0.001, now + n.start);
      gain.gain.linearRampToValueAtTime(0.22, now + n.start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.start + n.dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.02);
    });
  }

  playXWingLaser(boosted = false) {
    if (!this._ensureReady()) return;
    const now = this.ctx.currentTime;

    // 1. Sharp metallic cable-strike attack transient (22ms)
    if (this.noiseBuffer) {
      const click = this.ctx.createBufferSource();
      click.buffer = this.noiseBuffer;
      const clickBp = this.ctx.createBiquadFilter();
      clickBp.type = 'bandpass';
      clickBp.frequency.value = boosted ? 3400 : 2700;
      clickBp.Q.value = boosted ? 3.8 : 3.2;
      const clickGain = this.ctx.createGain();
      clickGain.gain.setValueAtTime(boosted ? 0.38 : 0.32, now);
      clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
      click.connect(clickBp);
      clickBp.connect(clickGain);
      clickGain.connect(this.masterGain);
      click.start(now);
      click.stop(now + 0.03);
    }

    // 2. Ben Burtt dispersive frequency sweep through resonant bandpass + spring reverb
    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(boosted ? 1720 : 1320, now);
    osc.frequency.exponentialRampToValueAtTime(boosted ? 155 : 118, now + (boosted ? 0.16 : 0.19));

    sub.type = 'triangle';
    sub.frequency.setValueAtTime(boosted ? 1080 : 840, now);
    sub.frequency.exponentialRampToValueAtTime(boosted ? 115 : 92, now + (boosted ? 0.15 : 0.17));

    filter.type = 'bandpass';
    filter.Q.value = boosted ? 4.8 : 4.0;
    filter.frequency.setValueAtTime(boosted ? 2450 : 1850, now);
    filter.frequency.exponentialRampToValueAtTime(boosted ? 310 : 240, now + (boosted ? 0.16 : 0.19));

    gain.gain.setValueAtTime(boosted ? 0.5 : 0.45, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (boosted ? 0.17 : 0.2));

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    if (this.springBus) gain.connect(this.springBus);

    osc.start(now);
    sub.start(now);
    osc.stop(now + 0.21);
    sub.stop(now + 0.21);
  }

  /** Starts computing the TIE sounds (tie-sounds.js) in a background worker. Until one is ready it stays silent. */
  loadTieSounds() {
    if (this._tieBank || !this.ctx) return;
    this._tieBank = {};
    const rate = this.ctx.sampleRate;
    const keep = ({ kind, ship, data }) => {
      const buffer = this.ctx.createBuffer(1, data.length, rate);
      buffer.copyToChannel(data, 0);
      ((this._tieBank[kind] ??= {})[ship] ??= []).push(buffer);
    };
    let started = false;
    const onMainThread = async () => { // browsers without module workers: one sound at a time, with pauses
      if (started) return;
      started = true;
      this._tieBank = {};
      const { renderAll } = await import('./tie-sounds.js');
      for (const sound of renderAll(rate)) {
        keep(sound);
        await new Promise((r) => setTimeout(r, 120));
      }
    };
    try {
      const worker = new Worker(new URL('./tie-sounds-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => keep(data);
      worker.onerror = () => { worker.terminate(); onMainThread(); };
      worker.postMessage({ rate });
    } catch {
      onMainThread();
    }
  }

  /** A random take of a TIE sound, or undefined while it is still being computed. */
  _tieTake(kind, ship) {
    const takes = this._tieBank?.[kind]?.[ship];
    return takes && takes[Math.floor(Math.random() * takes.length)];
  }

  /** Cannon of a TIE. Gunboat turrets use the bomber's heavy one. */
  playTieLaser(variant = 'fighter') {
    if (!this._ensureReady()) return;
    const buffer = this._tieTake('cannon', variant === 'turret' ? 'bomber' : variant);
    if (!buffer) return;
    const now = this.ctx.currentTime;
    // Cap overlapping TIE blaster voices (a full armada firing bursts can stack dozens)
    this._tieLaserEnds = (this._tieLaserEnds || []).filter((t) => t > now);
    if (this._tieLaserEnds.length >= MAX_TIE_LASER_VOICES) return;
    this._tieLaserEnds.push(now + 0.27);
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    src.buffer = buffer;
    src.playbackRate.value = 0.96 + Math.random() * 0.08;
    gain.gain.value = TIE_LASER_LEVEL;
    src.connect(gain).connect(this.masterGain);
    if (this.springBus) gain.connect(this.springBus);
    src.start(now);
  }

  /**
   * Howl of a TIE passing the player, started so that it peaks in `timeToPass` seconds. Returns a handle to steer it:
   * pan(-1 left .. 1 right) and stop(); or null if it cannot play now (too many at once, or not computed yet).
   */
  playTieFlyby(variant, { timeToPass, level = 1, pan = 0 }) {
    if (!this._ensureReady()) return null;
    const ctx = this.ctx, now = ctx.currentTime, buffer = this._tieTake('flyby', variant);
    this._flybyEnds = (this._flybyEnds || []).filter((t) => t > now);
    if (!buffer || this._flybyEnds.length >= MAX_FLYBY_VOICES || now < (this._nextFlyby || 0)) return null;
    this._nextFlyby = now + 0.45;
    this._flybyEnds.push(now + buffer.duration * 0.75);
    const src = ctx.createBufferSource(), gain = ctx.createGain(), panner = ctx.createStereoPanner?.();
    src.buffer = buffer;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(TIE_FLYBY_LEVEL * level, now + 0.08);
    src.connect(gain);
    if (panner) { panner.pan.value = pan; gain.connect(panner).connect(this.masterGain); } else gain.connect(this.masterGain);
    src.start(now, Math.max(0, TIE_ENGINES[variant].pass - timeToPass));
    const voice = { playing: true, pan: (v) => panner?.pan.setTargetAtTime(v, ctx.currentTime, 0.05), stop: () => { gain.gain.setTargetAtTime(0, ctx.currentTime, 0.06); src.stop(ctx.currentTime + 0.35); } };
    src.onended = () => (voice.playing = false);
    return voice;
  }

  playTorpedoLaunch() {
    if (!this._ensureReady()) return;
    const now = this.ctx.currentTime;

    // Heavy dual-oscillator proton torpedo launch (triangle + detuned sawtooth + lowpass)
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = 'triangle';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(440, now);
    osc1.frequency.exponentialRampToValueAtTime(52, now + 0.5);
    osc2.frequency.setValueAtTime(444, now);
    osc2.frequency.exponentialRampToValueAtTime(49, now + 0.5);

    filter.type = 'lowpass';
    filter.Q.value = 2.2;
    filter.frequency.setValueAtTime(950, now);
    filter.frequency.exponentialRampToValueAtTime(95, now + 0.5);

    gain.gain.setValueAtTime(0.5, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    if (this.springBus) gain.connect(this.springBus);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.53);
    osc2.stop(now + 0.53);

    // Propellant ignition whoosh
    if (this.noiseBuffer) {
      const whoosh = this.ctx.createBufferSource();
      whoosh.buffer = this.noiseBuffer;
      const wFilter = this.ctx.createBiquadFilter();
      wFilter.type = 'bandpass';
      wFilter.Q.value = 1.6;
      wFilter.frequency.setValueAtTime(1700, now);
      wFilter.frequency.exponentialRampToValueAtTime(260, now + 0.45);
      const wGain = this.ctx.createGain();
      wGain.gain.setValueAtTime(0.28, now);
      wGain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
      whoosh.connect(wFilter);
      wFilter.connect(wGain);
      wGain.connect(this.masterGain);
      whoosh.start(now);
      whoosh.stop(now + 0.47);
    }
  }

  /**
   * Evasive manoeuvre cue: a filtered-noise air rush whose sweep and length depend on the move
   * (short for a roll, long for a loop, a low thud then a surge for a throttle cut). 'deny' is a short
   * low buzz for a move that is still cooling down or short of boost.
   */
  playManeuver(kind) {
    if (!this._ensureReady()) return;
    const now = this.ctx.currentTime;
    if (kind === 'deny') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.setValueAtTime(140, now + 0.06);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.15);
      return;
    }
    if (!this.noiseBuffer) return;
    const shape = {
      roll: [900, 2600, 0.7, 0.22],
      break: [600, 1900, 0.9, 0.26],
      splits: [1800, 420, 1.3, 0.24],
      loop: [500, 1500, 2.0, 0.2],
      cut: [260, 1400, 1.6, 0.24],
      weave: [700, 1300, 0.6, 0.12]
    }[kind] || [800, 1800, 0.8, 0.2];
    const [f0, f1, len, vol] = shape;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.4;
    filter.frequency.setValueAtTime(f0, now);
    filter.frequency.exponentialRampToValueAtTime(f1, now + len * 0.55);
    filter.frequency.exponentialRampToValueAtTime(f0, now + len);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + len * 0.3);
    gain.gain.exponentialRampToValueAtTime(0.001, now + len);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + len + 0.02);
  }

  /** Flare launch: three quick pops, then a fizzing hiss. */
  playFlare() {
    if (!this._ensureReady()) return;
    const now = this.ctx.currentTime;
    for (let k = 0; k < 3; k++) {
      const t = now + k * 0.07;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520 - k * 60, t);
      osc.frequency.exponentialRampToValueAtTime(90, t + 0.09);
      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.11);
    }
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 3200;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.1, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(now + 0.05);
      src.stop(now + 1.12);
    }
  }

  playLockBeep(locked = false) {
    if (!this._ensureReady()) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(locked ? 1380 : 920, now);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (locked ? 0.16 : 0.08));

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + (locked ? 0.17 : 0.09));
  }

  /**
   * Loads the chosen explosion recording (assets/audio/explosion.wav, made with the generator below).
   * Falls back to generating variants if the file cannot be loaded.
   */
  _loadExplosionSound() {
    if (this._explosionLoad) return;
    this._explosionLoad = fetch('./assets/audio/explosion.wav')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((data) => new Promise((resolve, reject) => this.ctx.decodeAudioData(data, resolve, reject)))
      .then((buffer) => {
        this._explosionBank = [buffer];
      })
      .catch(() => this._renderExplosionBank());
  }

  /**
   * Generates explosion sounds (OfflineAudioContext: off the main thread, once).
   * Each variant: a sharp broadband crack, a distorted noise roar whose brightness falls while its
   * loudness churns irregularly (turbulence, not a clean percussive decay), a deep noise rumble (no
   * pitched oscillator, which is what made the old blast sound like a drum), one or two chained
   * secondary bursts, burning-debris crackle, and a reverb tail for size.
   */
  _renderExplosionBank() {
    if (this._explosionBankPromise || typeof OfflineAudioContext === 'undefined') return;
    const sr = this.ctx.sampleRate;
    const renderOne = () => {
      const dur = 3.2;
      const off = new OfflineAudioContext(2, Math.ceil(sr * dur), sr);
      const rand = (lo, hi) => lo + Math.random() * (hi - lo);
      const makeBuffer = (seconds, fill, channels = 1) => {
        const buf = off.createBuffer(channels, Math.ceil(sr * seconds), sr);
        for (let c = 0; c < channels; c++) fill(buf.getChannelData(c), c);
        return buf;
      };
      const white = makeBuffer(dur, (d) => {
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      });
      const brown = makeBuffer(dur, (d) => {
        let last = 0;
        for (let i = 0; i < d.length; i++) {
          last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
          d[i] = last * 3.5;
        }
      });
      const crackle = makeBuffer(1.6, (d) => {
        for (let g = 0; g < 90; g++) {
          const start = Math.floor(Math.pow(Math.random(), 1.7) * (d.length - sr * 0.05));
          const len = Math.floor(sr * (0.002 + Math.random() * 0.02));
          const amp = (0.3 + Math.random() * 0.7) * (1 - start / d.length);
          for (let i = 0; i < len && start + i < d.length; i++) d[start + i] += (Math.random() * 2 - 1) * amp * Math.exp((-6 * i) / len);
        }
      });
      // Reverb impulse: decaying stereo noise, darkening over time
      const ir = makeBuffer(1.9, (d) => {
        let lp = 0;
        for (let i = 0; i < d.length; i++) {
          const t = i / sr;
          const k = Math.min(0.9, 0.2 + t * 0.5);
          lp = lp * k + (Math.random() * 2 - 1) * (1 - k);
          d[i] = (t < 0.012 ? 0 : lp * 2.2) * Math.exp(-t / 0.5);
        }
      }, 2);

      // Amplitude envelope with turbulence: attack, exponential decay, multiplied by a smoothed
      // random walk so the roar churns and surges instead of fading like a struck drum.
      const envCurve = (attack, tau, turbHz, depth, length) => {
        const n = 600;
        const knots = Array.from({ length: Math.ceil(length * turbHz) + 3 }, () => Math.random());
        const c = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          const t = (i / (n - 1)) * length;
          const base = t < attack ? t / attack : Math.exp(-(t - attack) / tau);
          const k = t * turbHz;
          const i0 = Math.floor(k);
          const f = k - i0;
          const turb = knots[i0] * (1 - f) + knots[i0 + 1] * f;
          c[i] = Math.max(0.00001, base * (1 - depth + depth * turb));
        }
        c[n - 1] = 0;
        return c;
      };
      const shaperCurve = (drive) => {
        const c = new Float32Array(1024);
        for (let i = 0; i < c.length; i++) c[i] = Math.tanh(((i / (c.length - 1)) * 2 - 1) * drive);
        return c;
      };

      const dry = off.createGain();
      dry.gain.value = 1;
      const verbSend = off.createGain();
      verbSend.gain.value = 0.38;
      const verb = off.createConvolver();
      verb.buffer = ir;
      dry.connect(off.destination);
      verbSend.connect(verb).connect(off.destination);

      const play = (buffer, offset, start, nodes, gainCurve, curveLen, level, send = true) => {
        const src = off.createBufferSource();
        src.buffer = buffer;
        let tail = src;
        for (const n of nodes) {
          tail.connect(n);
          tail = n;
        }
        const g = off.createGain();
        g.gain.value = 0;
        g.gain.setValueCurveAtTime(gainCurve.map((v) => v * level), start, curveLen);
        tail.connect(g);
        g.connect(dry);
        if (send) g.connect(verbSend);
        src.start(start, offset, curveLen + 0.05);
      };
      const lowpass = (from, to, start, time, q = 0.7) => {
        const f = off.createBiquadFilter();
        f.type = 'lowpass';
        f.Q.value = q;
        f.frequency.setValueAtTime(from, start);
        f.frequency.exponentialRampToValueAtTime(to, start + time);
        return f;
      };
      const highpass = (freq) => {
        const f = off.createBiquadFilter();
        f.type = 'highpass';
        f.frequency.value = freq;
        return f;
      };
      const shaper = (drive) => {
        const w = off.createWaveShaper();
        w.curve = shaperCurve(drive);
        w.oversample = '2x';
        return w;
      };

      // 1. Crack: broadband transient
      play(white, rand(0, 1), 0, [highpass(rand(1200, 2000))], envCurve(0.001, 0.035, 60, 0.3, 0.2), 0.2, 0.75, false);
      // 2. Roar: distorted noise, bright at first, darkening; churning loudness
      play(white, rand(0, 1), 0.004, [lowpass(rand(5000, 7500), 240, 0.004, 1.5), shaper(2.6)], envCurve(0.006, rand(0.32, 0.42), rand(14, 22), 0.55, 2.2), 2.2, 0.85);
      // 3. Rumble: deep noise swell rolling on after the roar
      play(brown, rand(0, 0.6), 0.01, [lowpass(320, 90, 0.01, 2.4), shaper(1.6)], envCurve(0.05, rand(0.8, 1.05), rand(5, 9), 0.45, 3.0), 3.0, 1.25);
      // 4. Chain reaction: one or two smaller bursts a moment later
      const bursts = Math.random() < 0.6 ? 2 : 1;
      for (let k = 0; k < bursts; k++) {
        const t0 = rand(0.14, 0.5);
        play(white, rand(0, 1.5), t0, [lowpass(rand(2500, 4000), 200, t0, 0.8), shaper(2.2)], envCurve(0.004, rand(0.14, 0.22), 20, 0.5, 1.0), 1.0, rand(0.3, 0.45));
      }
      // 5. Burning-debris crackle
      play(crackle, 0, 0.05, [highpass(rand(1600, 2600))], envCurve(0.01, 0.6, 10, 0.3, 1.5), 1.5, 0.3);

      return off.startRendering().then((buf) => {
        // Normalise the peak so every variant sits at the same level
        let peak = 0;
        for (let c = 0; c < buf.numberOfChannels; c++) {
          const d = buf.getChannelData(c);
          for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
        }
        if (peak > 0) {
          const k = 0.9 / peak;
          for (let c = 0; c < buf.numberOfChannels; c++) {
            const d = buf.getChannelData(c);
            for (let i = 0; i < d.length; i++) d[i] *= k;
          }
        }
        return buf;
      });
    };
    this._explosionBank = [];
    // Render the variants one after another so the audio thread is never swamped
    this._explosionBankPromise = [0, 1, 2, 3].reduce(
      (chain) =>
        chain.then(() =>
          renderOne().then((buf) => {
            this._explosionBank.push(buf);
          })
        ),
      Promise.resolve()
    ).catch(() => {});
  }

  /**
   * Plays the explosion sound (see _loadExplosionSound), slightly varied in pitch each time: deeper and
   * slower for bigger blasts, placed by `opts` pan (-1 left .. 1 right) and muffled by distance (world units). Big ships
   * layer a second copy a moment later.
   */
  playExplosion(scale = 1, opts = {}) {
    if (!this._ensureReady()) return;
    this._loadExplosionSound();
    const bank = this._explosionBank;
    if (!bank || bank.length === 0) return; // still loading (only in the first moments after start-up)
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const s = Math.max(0.4, scale);

    // Voice cap: a Jedi Blast can detonate a whole squadron in one frame
    this._explosionEnds = (this._explosionEnds || []).filter((t) => t > now);
    if (this._explosionEnds.length >= MAX_EXPLOSION_VOICES) return;
    this._explosionEnds.push(now + 2.6);
    const crowded = this._explosionEnds.length > 3;

    const distance = Math.max(0, opts.distance || 0);
    const out = ctx.createGain();
    out.gain.value = (crowded ? 0.7 : 1) * Math.min(1.25, 0.6 + 0.35 * s) / (1 + distance / 320);
    const muffle = ctx.createBiquadFilter();
    muffle.type = 'lowpass';
    muffle.frequency.value = Math.max(900, 18000 / (1 + distance / 140));
    out.connect(muffle);
    let tail = muffle;
    if (typeof ctx.createStereoPanner === 'function' && opts.pan) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, opts.pan));
      muffle.connect(panner);
      tail = panner;
    }
    tail.connect(this.masterGain);

    const voice = (when, level) => {
      const src = ctx.createBufferSource();
      src.buffer = bank[Math.floor(Math.random() * bank.length)];
      // Bigger blasts play slower and deeper
      src.playbackRate.value = Math.min(1.18, Math.max(0.78, 1.12 - 0.13 * s)) * (0.96 + Math.random() * 0.08);
      const g = ctx.createGain();
      g.gain.value = level;
      src.connect(g).connect(out);
      src.start(when);
    };
    voice(now, 1);
    if (s >= 1.4 && !crowded) voice(now + 0.09 + Math.random() * 0.12, 0.55);
  }

  playPlayerHit(shielded = true) {
    if (!this._ensureReady()) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = shielded ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(shielded ? 480 : 210, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.22);

    gain.gain.setValueAtTime(0.36, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playPowerup() {
    if (!this._ensureReady()) return;
    const now = this.ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99, 1046.5];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.055;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  playLaserDropChime() {
    if (!this._ensureReady()) return;
    const now = this.ctx.currentTime;
    // Sparkling crystal chime when a Laser Boost bounty drops
    const notes = [1046.5, 1318.51, 1567.98, 2093.0];
    notes.forEach((f, idx) => {
      const t = now + idx * 0.065;
      const bell = this.ctx.createOscillator();
      const shimmer = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      bell.type = 'sine';
      bell.frequency.setValueAtTime(f, t);

      shimmer.type = 'triangle';
      shimmer.frequency.setValueAtTime(f * 2.0, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.22, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);

      bell.connect(gain);
      shimmer.connect(gain);
      gain.connect(this.masterGain);
      if (this.springBus) gain.connect(this.springBus);

      bell.start(t);
      shimmer.start(t);
      bell.stop(t + 0.38);
      shimmer.stop(t + 0.38);
    });
  }

  /**
   * The hyperspace jump: a turbine spool, a sub-bass rumble and a star-rush wind, shaped over the whole jump.
   * Each parameter's automation is a list of events timed either from the start ('s') or back from the end
   * ('e'), so the jump can be lengthened while it plays (extendHyperspaceJump) without the exit wind-down
   * arriving early.
   */
  playHyperspaceJump(duration = 4.2) {
    if (!this._ensureReady()) return;
    const now = this.ctx.currentTime;
    const voice = { start: now, end: now + duration, lanes: [], sources: [] };
    const lane = (param, events) => {
      voice.lanes.push({ param, events });
      this._scheduleLane(param, events, voice.start, voice.end, -Infinity);
    };

    // 1. Hyperdrive turbine spool-up (dual detuned oscillators through sweeping filter)
    const spool1 = this.ctx.createOscillator();
    const spool2 = this.ctx.createOscillator();
    const spoolFilter = this.ctx.createBiquadFilter();
    const spoolGain = this.ctx.createGain();
    spool1.type = 'sawtooth';
    spool2.type = 'triangle';
    spoolFilter.type = 'lowpass';
    spoolFilter.Q.value = 3.2;
    lane(spool1.frequency, [['set', 75, 's', 0], ['exp', 520, 's', 0.85], ['lin', 480, 'e', 0.8], ['exp', 62, 'e', 0]]);
    lane(spool2.frequency, [['set', 112, 's', 0], ['exp', 784, 's', 0.85], ['lin', 720, 'e', 0.8], ['exp', 92, 'e', 0]]);
    lane(spoolFilter.frequency, [['set', 180, 's', 0], ['exp', 1900, 's', 0.85], ['exp', 420, 's', 1.4], ['set', 420, 'e', 0.85], ['exp', 120, 'e', 0]]);
    lane(spoolGain.gain, [['set', 0.001, 's', 0], ['lin', 0.16, 's', 0.7], ['exp', 0.06, 's', 1.3], ['set', 0.06, 'e', 0.85], ['exp', 0.001, 'e', 0]]);
    spool1.connect(spoolFilter);
    spool2.connect(spoolFilter);
    spoolFilter.connect(spoolGain);
    spoolGain.connect(this.masterGain);
    voice.sources.push(spool1, spool2);

    // 2. Deep lightspeed sub-bass rumble during warp transit
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    lane(sub.frequency, [['set', 58, 's', 0], ['lin', 44, 'e', 0.5], ['exp', 28, 'e', 0]]);
    lane(subGain.gain, [['set', 0.001, 's', 0], ['lin', 0.24, 's', 0.9], ['set', 0.2, 'e', 0.7], ['exp', 0.001, 'e', 0]]);
    sub.connect(subGain);
    subGain.connect(this.masterGain);
    voice.sources.push(sub);

    // 3. Shimmering star-rush wind (filtered white noise) + exit deceleration thump
    if (this.noiseBuffer) {
      const wind = this.ctx.createBufferSource();
      wind.buffer = this.noiseBuffer;
      wind.loop = true;
      const windFilter = this.ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.Q.value = 1.4;
      lane(windFilter.frequency, [['set', 260, 's', 0], ['exp', 1600, 's', 0.85], ['lin', 750, 's', 1.5], ['set', 750, 'e', 0.8], ['exp', 160, 'e', 0]]);
      const windGain = this.ctx.createGain();
      lane(windGain.gain, [['set', 0.001, 's', 0], ['lin', 0.18, 's', 0.85], ['set', 0.11, 's', 1.4], ['exp', 0.001, 'e', 0]]);
      wind.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(this.masterGain);
      voice.sources.push(wind);
    }

    for (const src of voice.sources) {
      src.start(now);
      src.stop(voice.end + 0.05);
    }
    this._hyperVoice = voice;
  }

  /**
   * Lengthens the jump sound that is playing by `seconds` (once the exit wind-down has begun it is too late,
   * and nothing changes). Every parameter continues from the exact value it has now, so there is no click.
   * @returns {boolean} whether it was extended
   */
  extendHyperspaceJump(seconds) {
    const v = this._hyperVoice;
    if (!v || !this.ctx) return false;
    const t = this.ctx.currentTime + 0.02;
    if (t >= v.end - 0.9) return false;
    for (const { param, events } of v.lanes) {
      const value = this._laneValueAt(events, v.start, v.end, t);
      param.cancelScheduledValues(t);
      param.setValueAtTime(value, t);
    }
    v.end += seconds;
    for (const { param, events } of v.lanes) this._scheduleLane(param, events, v.start, v.end, t);
    for (const src of v.sources) {
      try {
        src.stop(v.end + 0.05); // a later stop() replaces an earlier one
      } catch (e) {
        /* already stopped */
      }
    }
    return true;
  }

  /** Applies a lane's events that fall after `after` (absolute times from start/end). */
  _scheduleLane(param, events, start, end, after) {
    for (const [kind, value, from, offset] of events) {
      const at = from === 's' ? start + offset : end - offset;
      if (at <= after) continue;
      if (kind === 'set') param.setValueAtTime(value, at);
      else if (kind === 'lin') param.linearRampToValueAtTime(value, at);
      else param.exponentialRampToValueAtTime(value, at);
    }
  }

  /** The value a lane's automation has at time t (set = step, lin/exp = ramp from the previous event). */
  _laneValueAt(events, start, end, t) {
    let prevT = -Infinity;
    let prevV = events[0][1];
    for (const [kind, value, from, offset] of events) {
      const at = from === 's' ? start + offset : end - offset;
      if (at > t) {
        if (kind === 'set' || !Number.isFinite(prevT)) return prevV;
        const f = (t - prevT) / (at - prevT);
        return kind === 'lin' ? prevV + (value - prevV) * f : prevV * Math.pow(value / prevV, f);
      }
      prevT = at;
      prevV = value;
    }
    return prevV;
  }

  /**
   * Plays a luminous Force/Patronus shockwave sound for the Jedi Blast Wave.
   */
  playJediBlast() {
    if (!this._ensureReady()) return;
    const now = this.ctx.currentTime;

    // Deep Force sub-bass pulse
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(120, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + 1.05);
    subGain.gain.setValueAtTime(0.45, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 1.2);

    // Radiant crystalline harmonic chord (Patronus shimmer)
    const chord = [523.25, 659.25, 783.99, 1046.5, 1567.98];
    chord.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      const t = now + idx * 0.03;
      osc.frequency.setValueAtTime(f * 0.96, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.04, t + 0.9);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.15);
      osc.connect(gain);
      gain.connect(this.masterGain);
      if (this.springBus) gain.connect(this.springBus);
      osc.start(t);
      osc.stop(t + 1.2);
    });

    // Expanding energy wave sweep
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 1.8;
      filter.frequency.setValueAtTime(2200, now);
      filter.frequency.exponentialRampToValueAtTime(260, now + 1.0);
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.28, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.masterGain);
      if (this.springBus) nGain.connect(this.springBus);
      noise.start(now);
      noise.stop(now + 1.1);
    }
  }

  /**
   * Realistic electrical spark / short-circuit arc crackle using high-pass snap bursts,
   * resonant bandpass sizzling noise, and subtle 100 Hz fault buzz.
   */
  playEmpZap() {
    if (!this._ensureReady() || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    if (this._lastEmpZapTime && now - this._lastEmpZapTime < 0.14) return;
    this._lastEmpZapTime = now;

    // 1. Chaotic high-pass filtered micro-spark snaps (irregular ionized air crackles)
    const snapCount = 5;
    let offset = 0;
    for (let i = 0; i < snapCount; i++) {
      const t = now + offset;
      const dur = 0.025 + Math.random() * 0.04;
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(1800 + Math.random() * 2600, t);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2800 + Math.random() * 2400, t);
      bp.Q.value = 3.2;

      const gain = this.ctx.createGain();
      const peak = 0.24 * (0.55 + Math.random() * 0.45);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

      noise.connect(hp);
      hp.connect(bp);
      bp.connect(gain);
      gain.connect(this.masterGain);
      if (this.springBus) gain.connect(this.springBus);

      noise.start(t, Math.random() * 0.6, dur + 0.01);
      noise.stop(t + dur + 0.01);
      offset += 0.045 + Math.random() * 0.12;
    }

    // 2. Brief sizzling arc bed (bandpass noise modulated at ~28 Hz) + subtle 100 Hz fault hum
    const arcDur = 0.65;
    const sizzle = this.ctx.createBufferSource();
    sizzle.buffer = this.noiseBuffer;
    sizzle.loop = true;

    const sizzleFilter = this.ctx.createBiquadFilter();
    sizzleFilter.type = 'bandpass';
    sizzleFilter.frequency.setValueAtTime(2600, now);
    sizzleFilter.Q.value = 3.0;

    const sputterLfo = this.ctx.createOscillator();
    sputterLfo.type = 'sawtooth';
    sputterLfo.frequency.setValueAtTime(28, now);
    const lfoDepth = this.ctx.createGain();
    lfoDepth.gain.setValueAtTime(1300, now);
    sputterLfo.connect(lfoDepth);
    lfoDepth.connect(sizzleFilter.frequency);

    const sizzleGain = this.ctx.createGain();
    sizzleGain.gain.setValueAtTime(0.001, now);
    sizzleGain.gain.linearRampToValueAtTime(0.11, now + 0.02);
    sizzleGain.gain.exponentialRampToValueAtTime(0.001, now + arcDur);

    sizzle.connect(sizzleFilter);
    sizzleFilter.connect(sizzleGain);
    sizzleGain.connect(this.masterGain);

    const hum = this.ctx.createOscillator();
    hum.type = 'sawtooth';
    hum.frequency.setValueAtTime(100, now);
    const humFilter = this.ctx.createBiquadFilter();
    humFilter.type = 'lowpass';
    humFilter.frequency.setValueAtTime(340, now);
    const humGain = this.ctx.createGain();
    humGain.gain.setValueAtTime(0.06, now);
    humGain.gain.exponentialRampToValueAtTime(0.001, now + arcDur);

    hum.connect(humFilter);
    humFilter.connect(humGain);
    humGain.connect(this.masterGain);

    sizzle.start(now);
    sputterLfo.start(now);
    hum.start(now);
    sizzle.stop(now + arcDur + 0.02);
    sputterLfo.stop(now + arcDur + 0.02);
    hum.stop(now + arcDur + 0.02);
  }
}
