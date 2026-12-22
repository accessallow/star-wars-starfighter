/**
 * Procedural Web Audio synthesizer for Star Wars starfighter sound effects.
 * Works completely offline with zero external audio assets.
 */
const MAX_EXPLOSION_VOICES = 6;
const MAX_TIE_LASER_VOICES = 8;

let _explosionCurve = null;
function getExplosionCurve() {
  if (!_explosionCurve) {
    _explosionCurve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i * 2) / 256 - 1;
      _explosionCurve[i] = Math.tanh(x * 1.8);
    }
  }
  return _explosionCurve;
}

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

    this.ctx = new AudioCtx();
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

  playTieLaser() {
    if (!this._ensureReady()) return;
    const now = this.ctx.currentTime;
    // Cap overlapping TIE blaster voices (a full armada firing bursts can stack dozens)
    this._tieLaserEnds = (this._tieLaserEnds || []).filter((t) => t > now);
    if (this._tieLaserEnds.length >= MAX_TIE_LASER_VOICES) return;
    this._tieLaserEnds.push(now + 0.27);

    // Classic TIE Fighter twin-ion laser: nasal high-Q bandpass sweep + detuned sawtooth pair
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(920, now);
    osc1.frequency.exponentialRampToValueAtTime(110, now + 0.25);
    osc2.frequency.setValueAtTime(965, now);
    osc2.frequency.exponentialRampToValueAtTime(124, now + 0.25);

    filter.type = 'bandpass';
    filter.Q.value = 5.4;
    filter.frequency.setValueAtTime(1450, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.25);

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    if (this.springBus) gain.connect(this.springBus);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.27);
    osc2.stop(now + 0.27);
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

  /** Deep "brown" noise (integrated white noise) for explosion rumble; built once. */
  _getRumbleBuffer() {
    if (!this._rumbleBuffer) {
      const length = Math.floor(this.ctx.sampleRate * 3);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < length; i++) {
        last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
        data[i] = last * 3.5;
      }
      this._rumbleBuffer = buffer;
    }
    return this._rumbleBuffer;
  }

  /** Burning-debris crackle: sparse, decaying noise grains, denser at the start; built once. */
  _getCrackleBuffer() {
    if (!this._crackleBuffer) {
      const sr = this.ctx.sampleRate;
      const length = Math.floor(sr * 1.4);
      const buffer = this.ctx.createBuffer(1, length, sr);
      const data = buffer.getChannelData(0);
      for (let g = 0; g < 70; g++) {
        const start = Math.floor(Math.pow(Math.random(), 1.8) * (length - sr * 0.05));
        const len = Math.floor(sr * (0.003 + Math.random() * 0.022));
        const amp = (0.25 + Math.random() * 0.75) * (1 - start / length);
        for (let i = 0; i < len && start + i < length; i++) {
          data[start + i] += (Math.random() * 2 - 1) * amp * Math.exp((-6 * i) / len);
        }
      }
      this._crackleBuffer = buffer;
    }
    return this._crackleBuffer;
  }

  /**
   * Layered explosion: a sharp crack, a noise boom that darkens as it expands, a low pitch-dropping
   * kick for punch, a long brown-noise rumble, and burning-debris crackle. Panned and muffled by where
   * it happened when `opts` gives pan (-1 left .. 1 right) and distance (world units).
   */
  playExplosion(scale = 1, opts = {}) {
    if (!this._ensureReady() || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const s = Math.max(0.4, scale);
    const duration = Math.min(1.65, 0.95 + s * 0.35);
    const tail = duration * (1.25 + Math.min(0.6, s * 0.3));

    // Voice cap: a Jedi Blast can detonate a whole squadron in one frame. Beyond a few simultaneous
    // explosions extra voices are inaudible in the mix but still cost a dozen audio nodes each.
    this._explosionEnds = (this._explosionEnds || []).filter((t) => t > now);
    if (this._explosionEnds.length >= MAX_EXPLOSION_VOICES) return;
    this._explosionEnds.push(now + tail);
    const crowded = this._explosionEnds.length > 3;

    const distance = Math.max(0, opts.distance || 0);
    const vol = (crowded ? 0.75 : 1) / (1 + distance / 320);
    const rand = (a, b) => a + Math.random() * (b - a);

    // Output: soft saturation -> distance muffling -> stereo position -> master
    const bus = ctx.createGain();
    bus.gain.value = vol;
    const muffle = ctx.createBiquadFilter();
    muffle.type = 'lowpass';
    muffle.frequency.value = Math.max(900, 16000 / (1 + distance / 140));
    bus.connect(muffle);
    let tailNode = muffle;
    if (typeof ctx.createStereoPanner === 'function' && opts.pan) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, opts.pan));
      muffle.connect(panner);
      tailNode = panner;
    }
    tailNode.connect(this.masterGain);
    const shaper = ctx.createWaveShaper();
    shaper.curve = getExplosionCurve();
    shaper.connect(bus);

    const noise = (buffer, rate = 1) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = rate;
      src.loop = true; // random start offsets + long tails can run past the end of the buffer
      return src;
    };
    const envelope = (gainNode, peak, attack, decayTo, start = now) => {
      gainNode.gain.setValueAtTime(0.0001, start);
      gainNode.gain.exponentialRampToValueAtTime(peak, start + attack);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, start + decayTo);
    };

    // 1. Crack: bright broadband transient, the first few milliseconds of the blast
    const crack = noise(this.noiseBuffer, rand(0.9, 1.1));
    const crackHp = ctx.createBiquadFilter();
    crackHp.type = 'highpass';
    crackHp.frequency.value = 1100;
    const crackGain = ctx.createGain();
    envelope(crackGain, Math.min(0.6, 0.42 * Math.sqrt(s)), 0.002, 0.09);
    crack.connect(crackHp).connect(crackGain).connect(bus);
    crack.start(now, rand(0, 1));
    crack.stop(now + 0.12);

    // 2. Boom: noise through a lowpass that sweeps down as the fireball expands
    const boom = noise(this.noiseBuffer, rand(0.85, 1.05));
    const boomLp = ctx.createBiquadFilter();
    boomLp.type = 'lowpass';
    boomLp.Q.value = 0.8;
    boomLp.frequency.setValueAtTime(rand(1500, 2100), now);
    boomLp.frequency.exponentialRampToValueAtTime(110, now + duration * 0.8);
    const boomGain = ctx.createGain();
    envelope(boomGain, Math.min(0.85, 0.62 * s), 0.006, duration);
    boom.connect(boomLp).connect(boomGain).connect(shaper);
    boom.start(now, rand(0, 0.4));
    boom.stop(now + duration + 0.05);

    // 3. Kick: low sine with a falling pitch, felt more than heard
    const kick = ctx.createOscillator();
    kick.type = 'sine';
    kick.frequency.setValueAtTime(s > 1.4 ? 62 : 78, now);
    kick.frequency.exponentialRampToValueAtTime(30, now + 0.42);
    const kickGain = ctx.createGain();
    envelope(kickGain, Math.min(0.95, 0.7 * s) * (crowded ? 0.6 : 1), 0.004, 0.55);
    kick.connect(kickGain).connect(shaper);
    kick.start(now);
    kick.stop(now + 0.6);

    // 4. Rumble: deep brown noise rolling on after the boom (longer for bigger blasts)
    const rumble = noise(this._getRumbleBuffer(), rand(0.85, 1.1));
    const rumbleLp = ctx.createBiquadFilter();
    rumbleLp.type = 'lowpass';
    rumbleLp.frequency.setValueAtTime(320, now);
    rumbleLp.frequency.exponentialRampToValueAtTime(90, now + tail);
    const rumbleGain = ctx.createGain();
    envelope(rumbleGain, Math.min(0.7, 0.5 * s), 0.06, tail);
    rumble.connect(rumbleLp).connect(rumbleGain).connect(bus);
    rumble.start(now, rand(0, 1.2));
    rumble.stop(now + tail + 0.05);

    // 5. Burning-debris crackle (skipped when many explosions overlap)
    if (!crowded) {
      const crackle = noise(this._getCrackleBuffer(), rand(0.85, 1.2));
      const crackleHp = ctx.createBiquadFilter();
      crackleHp.type = 'highpass';
      crackleHp.frequency.value = rand(1400, 2400);
      const crackleGain = ctx.createGain();
      crackleGain.gain.setValueAtTime(Math.min(0.5, 0.32 * s), now + 0.04);
      crackleGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);
      crackle.connect(crackleHp).connect(crackleGain).connect(bus);
      crackle.start(now + 0.04);
      crackle.stop(now + 1.4);
    }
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

  playHyperspaceJump(duration = 4.2) {
    if (!this._ensureReady()) return;
    const now = this.ctx.currentTime;

    // 1. Hyperdrive turbine spool-up (dual detuned oscillators through sweeping filter)
    const spool1 = this.ctx.createOscillator();
    const spool2 = this.ctx.createOscillator();
    const spoolFilter = this.ctx.createBiquadFilter();
    const spoolGain = this.ctx.createGain();

    spool1.type = 'sawtooth';
    spool2.type = 'triangle';
    spool1.frequency.setValueAtTime(75, now);
    spool1.frequency.exponentialRampToValueAtTime(520, now + 0.85);
    spool1.frequency.linearRampToValueAtTime(480, now + duration - 0.8);
    spool1.frequency.exponentialRampToValueAtTime(62, now + duration);

    spool2.frequency.setValueAtTime(112, now);
    spool2.frequency.exponentialRampToValueAtTime(784, now + 0.85);
    spool2.frequency.linearRampToValueAtTime(720, now + duration - 0.8);
    spool2.frequency.exponentialRampToValueAtTime(92, now + duration);

    spoolFilter.type = 'lowpass';
    spoolFilter.Q.value = 3.2;
    spoolFilter.frequency.setValueAtTime(180, now);
    spoolFilter.frequency.exponentialRampToValueAtTime(1900, now + 0.85);
    spoolFilter.frequency.exponentialRampToValueAtTime(420, now + 1.4);
    spoolFilter.frequency.setValueAtTime(420, now + duration - 0.85);
    spoolFilter.frequency.exponentialRampToValueAtTime(120, now + duration);

    spoolGain.gain.setValueAtTime(0.001, now);
    spoolGain.gain.linearRampToValueAtTime(0.16, now + 0.7);
    spoolGain.gain.exponentialRampToValueAtTime(0.06, now + 1.3);
    spoolGain.gain.setValueAtTime(0.06, now + duration - 0.85);
    spoolGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    spool1.connect(spoolFilter);
    spool2.connect(spoolFilter);
    spoolFilter.connect(spoolGain);
    spoolGain.connect(this.masterGain);
    spool1.start(now);
    spool2.start(now);
    spool1.stop(now + duration + 0.05);
    spool2.stop(now + duration + 0.05);

    // 2. Deep lightspeed sub-bass rumble during warp transit
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(58, now + 0.4);
    sub.frequency.linearRampToValueAtTime(44, now + duration - 0.5);
    sub.frequency.exponentialRampToValueAtTime(28, now + duration);

    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.24, now + 0.9);
    subGain.gain.setValueAtTime(0.2, now + duration - 0.7);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + duration + 0.05);

    // 3. Shimmering star-rush wind (filtered white noise) + exit deceleration thump
    if (this.noiseBuffer) {
      const wind = this.ctx.createBufferSource();
      wind.buffer = this.noiseBuffer;
      wind.loop = true;

      const windFilter = this.ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.Q.value = 1.4;
      windFilter.frequency.setValueAtTime(260, now);
      windFilter.frequency.exponentialRampToValueAtTime(1600, now + 0.85);
      windFilter.frequency.linearRampToValueAtTime(750, now + 1.5);
      windFilter.frequency.setValueAtTime(750, now + duration - 0.8);
      windFilter.frequency.exponentialRampToValueAtTime(160, now + duration);

      const windGain = this.ctx.createGain();
      windGain.gain.setValueAtTime(0.001, now);
      windGain.gain.linearRampToValueAtTime(0.18, now + 0.85);
      windGain.gain.setValueAtTime(0.11, now + 1.4);
      windGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      wind.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(this.masterGain);
      wind.start(now);
      wind.stop(now + duration + 0.05);
    }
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
