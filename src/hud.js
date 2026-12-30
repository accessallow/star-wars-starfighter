import * as THREE from 'three';
import { MANEUVERS } from './maneuvers.js';

/**
 * Manages the Rebel Alliance HUD:
 * - Score, Kills, Highscore, Wave status
 * - Shields, Hull, Laser Heat/Energy, Boost & Proton Torpedo pips
 * - 3D-to-2D projected enemy targeting brackets & offscreen indicators
 * - Top-down tactical radar scanner
 */
export class HudManager {
  /**
   * @param {object} [options]
   * @param {number} [options.dpr=2] max device-pixel-ratio for HUD canvases
   * @param {number} [options.fps=60] max redraw rate for the radar scanner
   */
  constructor(options = {}) {
    this._maxDpr = options.dpr ?? 2;
    this._radarInterval = options.fps && options.fps < 60 ? 1 / options.fps : 0;
    this._radarAccum = 0;
    this.hudEl = document.getElementById('hud');
    this.scoreEl = document.getElementById('hud-score');
    this.killsEl = document.getElementById('hud-kills');
    this.highscoreEl = document.getElementById('hud-highscore');
    this.multEl = document.getElementById('hud-mult');
    this.waveEl = document.getElementById('hud-wave');
    this.enemiesEl = document.getElementById('hud-enemies');
    this.objectiveEl = document.getElementById('hud-objective');

    this.barShield = document.getElementById('bar-shield');
    this.barHull = document.getElementById('bar-hull');
    this.barLaser = document.getElementById('bar-laser');
    this.barBoost = document.getElementById('bar-boost');

    this.valShield = document.getElementById('val-shield');
    this.valHull = document.getElementById('val-hull');
    this.valLaser = document.getElementById('val-laser');
    this.valSpeed = document.getElementById('val-speed');

    this.torpedoPipsEl = document.getElementById('torpedo-pips');
    this.jediPipsEl = document.getElementById('jedi-pips');
    this.jediKeyHintEl = document.getElementById('jedi-key-hint');
    this.mvChipsEl = document.getElementById('mv-chips');
    this._mvChips = null; // [{ el, fill, id, def, key }] built on first update
    this.torpedoLockBox = document.getElementById('torpedo-lock-box');
    this.torpedoLockText = document.getElementById('torpedo-lock-text');
    this.missileWarningEl = document.getElementById('missile-warning');
    this.laserBatteryWrap = document.getElementById('laser-battery-wrap');
    this.laserBatteryFill = document.getElementById('laser-battery-fill');

    this.waveBannerEl = document.getElementById('wave-banner');
    this.calloutEl = document.getElementById('hud-callout');
    this._calloutTimer = 0;
    this.waveBannerTitle = document.getElementById('wave-banner-title');

    this.targetIndicatorsEl = document.getElementById('target-indicators');
    this.screenFxEl = document.getElementById('screen-fx');
    // One pre-painted layer per vignette; the state classes on #screen-fx only fade them (see styles.css)
    if (this.screenFxEl && !this.screenFxEl.firstElementChild) {
      for (const k of ['shield', 'hull', 'boost', 'warp', 'jedi', 'flash']) {
        const layer = document.createElement('div');
        layer.className = `sfx sfx-${k}`;
        this.screenFxEl.appendChild(layer);
      }
    }

    this.radarCanvas = document.getElementById('radar-canvas');
    this.radarCtx = this.radarCanvas.getContext('2d');

    // Coordinate tapes: instead of one full-viewport transparent canvas (a full-screen layer that had to
    // be composited every frame), draw into 4 small edge strips that only repaint when their value changes.
    this.coordCanvas = document.getElementById('coord-canvas');
    this._coordStrips = null;
    if (this.coordCanvas) {
      this.coordCanvas.style.display = 'none';
      const parent = this.coordCanvas.parentNode;
      // Each tape is a small DOM stack (see _renderCoordinateTapes): a clip box holding a long pre-drawn ruler
      // that slides by CSS transform, a static frame canvas (rail, pointer, readout box) and a text readout.
      this._coordStrips = ['left', 'right', 'bottom', 'top'].map((side) => {
        const root = document.createElement('div');
        root.className = 'coord-strip';
        root.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:9;contain:layout style size;';
        const clip = document.createElement('div');
        clip.style.cssText = 'position:absolute;overflow:hidden;';
        const ruler = document.createElement('canvas');
        ruler.style.cssText = 'position:absolute;left:0;top:0;will-change:transform;';
        clip.appendChild(ruler);
        const frame = document.createElement('canvas');
        frame.style.cssText = 'position:absolute;left:0;top:0;';
        const readout = document.createElement('div');
        readout.style.cssText = 'position:absolute;text-align:center;white-space:pre;font:700 10px Consolas, monospace;contain:strict;';
        root.append(clip, frame, readout);
        parent.insertBefore(root, this.coordCanvas);
        return { side, root, clip, ruler, rctx: ruler.getContext('2d'), frame, readout, text: '', base: NaN, offset: NaN, layoutKey: '' };
      });
    }
    this.coordCtx = null;

    this._projVec = new THREE.Vector3();
    this._localVec = new THREE.Vector3();
    this._invQuat = new THREE.Quaternion();
    this._bannerTimer = 0;

    // Dirty-checking caches & pooled DOM nodes to avoid per-frame DOM thrashing
    this._hudCache = {};
    this._leadPipEl = null;
    this._bracketPool = [];
    this._metaAt = 0;
    this._readoutAt = 0;
    this._arrowPool = [];
  }

  setVisible(visible) {
    this.endPrewarm();
    this.hudEl.classList.remove('hud-standby');
    this.hudEl.inert = false;
    this.hudEl.classList.toggle('hidden', !visible);
  }

  /**
   * Warm the HUD while the menu is idle. Its first appearance used to stall the start click by
   * ~0.5 s: first layout, first raster, and the browser compiling GPU shaders for the HUD's CSS
   * effects. Briefly show the whole HUD (its hidden parts too) at ~zero opacity under the menu,
   * then keep it there, painted but invisible and inert, so revealing it is a compositor-only
   * opacity change.
   */
  prewarm(durationMs = 600) {
    if (this._prewarm || !this.hudEl.classList.contains('hidden')) return;
    const hiddenParts = Array.from(this.hudEl.querySelectorAll('.hidden'));
    for (const el of hiddenParts) el.classList.remove('hidden');
    this.hudEl.inert = true;
    this.hudEl.classList.add('hud-standby');
    this.hudEl.classList.remove('hidden');
    // First draws into the coordinate-tape canvases are slow (canvas allocation, glyph raster).
    this._renderCoordinateTapes({ position: { x: 0, y: 0, z: 0 } }, 0);
    this._prewarm = { hiddenParts, timer: setTimeout(() => this.endPrewarm(true), durationMs) };
  }

  endPrewarm(standby = false) {
    const pw = this._prewarm;
    if (!pw) return;
    this._prewarm = null;
    clearTimeout(pw.timer);
    for (const el of pw.hiddenParts) el.classList.add('hidden');
    if (!standby) {
      this.hudEl.classList.remove('hud-standby');
      this.hudEl.classList.add('hidden');
    }
  }

  showWaveBanner(title, subtitle = 'INCOMING IMPERIAL SQUADRON') {
    // a callout on screen moves out of the banner's way and comes back after it
    if (this._calloutTimer > 0 && this.calloutEl) {
      this._pendingCallout = { text: this.calloutEl.textContent, tone: this.calloutEl.className.replace('hud-callout', '').trim() || 'warn', seconds: Math.min(2.5, this._calloutTimer) };
      this._calloutTimer = 0;
      this.calloutEl.classList.add('hidden');
    }
    const subEl = this.waveBannerEl.querySelector('.wave-banner-sub');
    if (subEl) subEl.textContent = subtitle;
    this.waveBannerTitle.textContent = title;
    this.waveBannerEl.classList.remove('hidden');
    this._bannerTimer = 3.2;
  }

  /** Short tactical warning under the reticle (enemy manoeuvres, streaks, objectives). tone: warn | danger | good */
  showCallout(text, tone = 'warn', seconds = 2.4) {
    if (!this.calloutEl) return;
    // the wave banner sits where the callout would: hold the newest callout until the banner is gone
    if (this._bannerTimer > 0) {
      this._pendingCallout = { text, tone, seconds };
      return;
    }
    this.calloutEl.textContent = text;
    this.calloutEl.className = `hud-callout ${tone}`;
    this._calloutTimer = seconds;
  }

  flashHit(shielded) {
    // Restart the flash without forcing a synchronous layout (no offsetWidth read)
    const cls = shielded ? 'hit-shield' : 'hit-hull';
    if (!this.screenFxEl.classList.contains(cls)) {
      this.screenFxEl.classList.remove('hit-shield', 'hit-hull');
      this.screenFxEl.classList.add(cls);
    }
    clearTimeout(this._hitTimeout);
    this._hitTimeout = setTimeout(() => {
      this.screenFxEl.classList.remove('hit-shield', 'hit-hull');
    }, 180);
  }

  setBoostFx(active) {
    this.screenFxEl.classList.toggle('boost-active', active);
  }

  setWarpFx(active) {
    this.screenFxEl.classList.toggle('warp-active', active);
  }

  flashWarpBurst() {
    this.screenFxEl.classList.add('warp-flash');
    clearTimeout(this._warpFlashTimeout);
    this._warpFlashTimeout = setTimeout(() => {
      this.screenFxEl.classList.remove('warp-flash');
    }, 220);
  }

  flashJediBlast() {
    this.screenFxEl.classList.add('jedi-flash');
    clearTimeout(this._jediFlashTimeout);
    this._jediFlashTimeout = setTimeout(() => {
      this.screenFxEl.classList.remove('jedi-flash');
    }, 320);
  }

  _setTextCached(key, el, text) {
    if (el && this._hudCache[key] !== text) {
      this._hudCache[key] = text;
      el.textContent = text;
    }
  }

  /** Status-bar fill as a compositor-only transform (see .bar-fill in styles.css). */
  _setFillCached(key, el, pctNum) {
    const rounded = Math.round(pctNum * 10) / 10;
    if (el && this._hudCache[key] !== rounded) {
      this._hudCache[key] = rounded;
      el.style.transform = `scaleX(${rounded / 100})`;
    }
  }

  update(dt, state) {
    if (this._calloutTimer > 0) {
      this._calloutTimer -= dt;
      if (this._calloutTimer <= 0) this.calloutEl.classList.add('hidden');
    }
    if (this._bannerTimer > 0) {
      this._bannerTimer -= dt;
      if (this._bannerTimer <= 0) {
        this.waveBannerEl.classList.add('hidden');
        if (this._pendingCallout) {
          const c = this._pendingCallout;
          this._pendingCallout = null;
          this.showCallout(c.text, c.tone, c.seconds);
        }
      }
    }

    // Score & Mission Info (dirty-checked)
    this._setTextCached('score', this.scoreEl, String(Math.floor(state.score)).padStart(6, '0'));
    this._setTextCached('kills', this.killsEl, String(state.kills));
    this._setTextCached('high', this.highscoreEl, String(Math.floor(state.highScore)));
    if (this.multEl) {
      const m = state.streakMult || 1;
      const txt = `${m > 1 ? `x${m.toFixed(1)} STREAK` : ''}${state.manualBonus ? `${m > 1 ? ' • ' : ''}MANUAL +25%` : ''}`;
      if (this._hudCache.mult !== txt) {
        this._hudCache.mult = txt;
        this.multEl.textContent = txt;
        this.multEl.classList.toggle('hidden', txt === '');
        this.multEl.classList.toggle('hot', m >= 2.5);
      }
    }
    this._setTextCached('wave', this.waveEl, `WAVE ${state.wave} — ${state.waveLabel}`);
    this._setTextCached('enemies', this.enemiesEl, String(state.enemies.length));
    if (this.objectiveEl) {
      const txt = state.objectiveText || '';
      if (this._hudCache.objective !== txt) {
        this._hudCache.objective = txt;
        this.objectiveEl.textContent = txt;
        this.objectiveEl.classList.toggle('hidden', txt === '');
        this.objectiveEl.classList.toggle('failed', txt === 'OBJECTIVE FAILED');
      }
    }

    // Bars (dirty-checked)
    const shieldPct = Math.max(0, Math.min(100, (state.shield / state.maxShield) * 100));
    const hullPct = Math.max(0, Math.min(100, (state.hull / state.maxHull) * 100));
    const laserPct = Math.max(0, Math.min(100, state.laserEnergy));
    const boostPct = Math.max(0, Math.min(100, state.boostEnergy));

    this._setFillCached('barShield', this.barShield, shieldPct);
    this._setFillCached('barHull', this.barHull, hullPct);
    this._setFillCached('barLaser', this.barLaser, laserPct);
    const overcharged = state.laserBoostTimer > 0;
    if (this._hudCache.overcharged !== overcharged) {
      this._hudCache.overcharged = overcharged;
      this.barLaser.classList.toggle('overcharged', overcharged);
    }
    this._setFillCached('barBoost', this.barBoost, boostPct);

    if (this.laserBatteryWrap && this.laserBatteryFill) {
      if (overcharged) {
        if (this._hudCache.batVis !== true) {
          this._hudCache.batVis = true;
          this.laserBatteryWrap.classList.remove('hidden');
        }
        const maxBoost = Math.max(5.0, state.laserBoostMax || 5.0);
        const pct = Math.max(0, Math.min(100, (state.laserBoostTimer / maxBoost) * 100));
        this._setFillCached('batFill', this.laserBatteryFill, pct);
      } else if (this._hudCache.batVis !== false) {
        this._hudCache.batVis = false;
        this.laserBatteryWrap.classList.add('hidden');
      }
    }

    this._setTextCached('valShield', this.valShield, `${Math.round(shieldPct)}%`);
    this._setTextCached('valHull', this.valHull, `${Math.round(hullPct)}%`);
    this._setTextCached('valLaser', this.valLaser, `${Math.round(laserPct)}%`);
    this._setTextCached('valSpeed', this.valSpeed, `${Math.round(state.speed * 1.8)} KT`);

    if (this.missileWarningEl) {
      const inc = Boolean(state.incomingMissile);
      if (this._hudCache.missile !== inc) {
        this._hudCache.missile = inc;
        this.missileWarningEl.classList.toggle('hidden', !inc);
      }
    }

    // Torpedo & Jedi Blast Wave pips (dirty-checked)
    this._renderTorpedoPips(state.torpedoes, state.maxTorpedoes);
    this._renderJediPips(state.jediBlasts || 0, state.maxJediBlasts || 3, Boolean(state.jediBlastTestMode));
    if (state.maneuvers) this._renderManeuvers(state.maneuvers, state.boostEnergy);

    // Torpedo & auto-target lock indicator (hide while target is experiencing electrical malfunction)
    const activeTarget = state.lockedTarget && !state.lockedTarget.empTriggered ? state.lockedTarget : null;
    if (activeTarget && state.lockProgress > 0.15) {
      if (this._hudCache.lockVis !== true) {
        this._hudCache.lockVis = true;
        this.torpedoLockBox.classList.remove('hidden');
      }
      const locked = state.lockProgress >= 1;
      if (this._hudCache.lockReady !== locked) {
        this._hudCache.lockReady = locked;
        this.torpedoLockBox.classList.toggle('locked', locked);
      }
      const txt = locked ? `LOCKED [${activeTarget.label}]` : `ACQUIRING ${Math.round(state.lockProgress * 100)}%`;
      this._setTextCached('lockTxt', this.torpedoLockText, txt);
    } else if (activeTarget) {
      if (this._hudCache.lockVis !== true) {
        this._hudCache.lockVis = true;
        this.torpedoLockBox.classList.remove('hidden');
      }
      if (this._hudCache.lockReady !== false) {
        this._hudCache.lockReady = false;
        this.torpedoLockBox.classList.remove('locked');
      }
      this._setTextCached('lockTxt', this.torpedoLockText, `TARGET: ${activeTarget.label} (HOLD Z TO FOCUS)`);
    } else if (this._hudCache.lockVis !== false) {
      this._hudCache.lockVis = false;
      this._hudCache.lockReady = false;
      this.torpedoLockBox.classList.add('hidden');
    }

    // Target brackets + offscreen arrows + lead prediction pip
    this._renderTargetIndicators(state.enemies, state.lockedTarget, state.leadWorldPos, state.camera, state.friendlies || []);

    // Tactical Radar (throttled on low-end tiers; skipped while the galaxy map covers it during a jump,
    // and in cockpit view, which has its own scanner and hides the edge rulers)
    this._radarAccum += dt;
    if (this._radarAccum >= this._radarInterval && !state.galaxyMapActive && !state.inCockpit) {
      this._radarAccum = 0;
      this._renderRadar(state.playerMesh, state.enemies, state.powerups, state.jediBlastWaves || [], state.friendlies || []);
    }

    // Real-time Display-Port Edge Coordinate & Heading Ticks
    if (!state.inCockpit) this._renderCoordinateTapes(state.playerMesh, state.yaw || 0, state.pitch || 0);
  }

  _renderTorpedoPips(count, max) {
    if (this._hudCache.torpCount === count && this._hudCache.torpMax === max) return;
    this._hudCache.torpCount = count;
    this._hudCache.torpMax = max;
    if (this.torpedoPipsEl.childElementCount !== max) {
      this.torpedoPipsEl.innerHTML = '';
      for (let i = 0; i < max; i++) {
        const pip = document.createElement('div');
        pip.className = 'torpedo-pip';
        this.torpedoPipsEl.appendChild(pip);
      }
    }
    const children = this.torpedoPipsEl.children;
    for (let i = 0; i < max; i++) {
      children[i].classList.toggle('empty', i >= count);
    }
  }

  /**
   * One chip per evasive manoeuvre plus the flare rack. Each chip is ready (green), cooling down (grey, with
   * a bar refilling along its bottom edge), short of boost (orange), running (gold) or just refused (red).
   * Only chips whose state or (16-step) cooldown bar changed are touched, and nothing is allocated otherwise.
   */
  _renderManeuvers(mv, boostEnergy) {
    if (!this.mvChipsEl) return;
    if (!this._mvChips) {
      this._mvChips = [];
      const defs = [...MANEUVERS, { id: 'flare', key: 'H', label: 'FLARE' }];
      for (const def of defs) {
        const el = document.createElement('div');
        el.className = 'mv-chip';
        el.innerHTML = `<b>${def.key}</b><small>${def.label}</small><i></i>`;
        el.title = def.id === 'flare' ? 'H: decoy flares' : `${def.key}: ${def.label}${def.hold ? ' (hold)' : ''}`;
        this.mvChipsEl.appendChild(el);
        this._mvChips.push({ el, fill: el.querySelector('i'), label: el.querySelector('small'), def, state: '', fillNow: -1, flares: -1 });
      }
    }
    const denied = mv.denied ? mv.denied.id : null;
    const chips = this._mvChips;
    for (let k = 0; k < chips.length; k++) {
      const chip = chips[k];
      const def = chip.def;
      let state;
      let fill = 0;
      if (def.id === 'flare') {
        if (chip.flares !== mv.flares) {
          chip.flares = mv.flares;
          chip.label.textContent = `FLARE ${mv.flares}`;
        }
        state = denied === 'flare' ? 'denied' : mv.flares <= 0 ? 'empty' : mv.flareCooldown > 0 ? 'cool' : 'ready';
      } else {
        const cd = mv.cooldown[def.id];
        if (mv.active && mv.active.def === def) state = 'active';
        else if (denied === def.id) state = 'denied';
        else if (cd > 0) {
          state = 'cool';
          fill = Math.round((1 - cd / (def.cooldown * mv.game.diff.maneuverCooldown)) * 16) / 16;
        } else state = boostEnergy < def.boost ? 'low' : 'ready';
      }
      if (chip.state !== state) {
        chip.state = state;
        chip.el.className = state === 'ready' ? 'mv-chip' : `mv-chip ${state}`;
      }
      if (chip.fillNow !== fill) {
        chip.fillNow = fill;
        chip.fill.style.transform = `scaleX(${fill})`;
      }
    }
  }

  _renderJediPips(count, max, testUnlimited) {
    if (!this.jediPipsEl) return;
    if (
      this._hudCache.jediCount === count &&
      this._hudCache.jediMax === max &&
      this._hudCache.jediTest === testUnlimited
    ) {
      return;
    }
    this._hudCache.jediCount = count;
    this._hudCache.jediMax = max;
    this._hudCache.jediTest = testUnlimited;
    if (this.jediPipsEl.childElementCount !== max) {
      this.jediPipsEl.innerHTML = '';
      for (let i = 0; i < max; i++) {
        const pip = document.createElement('div');
        pip.className = 'jedi-pip';
        this.jediPipsEl.appendChild(pip);
      }
    }
    const activeCount = testUnlimited ? max : count;
    const children = this.jediPipsEl.children;
    for (let i = 0; i < max; i++) {
      children[i].classList.toggle('empty', i >= activeCount);
    }
    if (this.jediKeyHintEl) {
      const ready = testUnlimited || count > 0;
      this.jediKeyHintEl.classList.toggle('ready', ready);
      this.jediKeyHintEl.textContent = testUnlimited ? '[J] READY' : `[J] ${count}/${max}`;
    }
  }

  _getBracketNode(idx) {
    if (idx < this._bracketPool.length) return this._bracketPool[idx];
    const bracket = document.createElement('div');
    bracket.className = 'target-bracket';
    bracket.style.left = '0';
    bracket.style.top = '0';
    const hpBar = document.createElement('div');
    hpBar.className = 'target-hp-bar';
    const hpFill = document.createElement('div');
    hpFill.className = 'target-hp-fill';
    hpBar.appendChild(hpFill);
    bracket.appendChild(hpBar);
    const meta = document.createElement('div');
    meta.className = 'target-meta';
    bracket.appendChild(meta);
    this.targetIndicatorsEl.appendChild(bracket);
    const item = { el: bracket, hpFill, meta, shown: null, tx: NaN, ty: NaN, prevLocked: null, prevBoss: null, prevFriendly: null, prevHp: -1, prevDist: -1, prevLabel: '', prevTurret: false };
    this._bracketPool.push(item);
    return item;
  }

  _getArrowNode(idx) {
    if (idx < this._arrowPool.length) return this._arrowPool[idx];
    const arrow = document.createElement('div');
    arrow.className = 'offscreen-arrow';
    arrow.style.left = '0';
    arrow.style.top = '0';
    this.targetIndicatorsEl.appendChild(arrow);
    this._arrowPool.push(arrow);
    return arrow;
  }

  _renderTargetIndicators(enemies, lockedTarget, leadWorldPos, camera, friendlies = []) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pad = 62;

    // Predictive lead pip (pooled single node)
    let showLead = false;
    if (lockedTarget && !lockedTarget.empTriggered && leadWorldPos) {
      this._projVec.copy(leadWorldPos);
      this._projVec.project(camera);
      if (this._projVec.z <= 1) {
        const lx = (this._projVec.x * 0.5 + 0.5) * w;
        const ly = (-this._projVec.y * 0.5 + 0.5) * h;
        if (lx >= pad && lx <= w - pad && ly >= pad && ly <= h - pad) {
          if (!this._leadPipEl) {
            this._leadPipEl = document.createElement('div');
            this._leadPipEl.className = 'lead-pip';
            this._leadPipEl.style.left = '0';
            this._leadPipEl.style.top = '0';
            this.targetIndicatorsEl.appendChild(this._leadPipEl);
          }
          if (this._leadPipHidden !== false) {
            this._leadPipHidden = false;
            this._leadPipEl.style.display = '';
          }
          this._leadPipEl.style.transform = `translate3d(${lx.toFixed(1)}px, ${ly.toFixed(1)}px, 0) translate(-50%, -50%)`;
          showLead = true;
        }
      }
    }
    if (!showLead && this._leadPipEl && !this._leadPipHidden) {
      this._leadPipHidden = true;
      this._leadPipEl.style.display = 'none';
    }

    let bUsed = 0;
    let aUsed = 0;
    const now = performance.now();
    const metaTick = now - this._metaAt >= 100;
    if (metaTick) this._metaAt = now;

    // Friendly ships (objective waves) get green brackets and arrows, drawn through the same pools
    // (Per-frame work here only touches the DOM for values that changed: positions are compared at the
    // 0.1 px they are written with, and the label/range text only when the label or whole metres change.)
    const all = friendlies.length ? enemies.concat(friendlies) : enemies;
    for (let n = 0; n < all.length; n++) {
      const enemy = all[n];
      if (enemy.empTriggered) continue;
      const friendly = enemy.kind === 'transport' || enemy.kind === 'cruiser';
      this._projVec.copy(enemy.mesh.position);
      this._projVec.project(camera);

      const isBehind = this._projVec.z > 1;
      let sx = (this._projVec.x * 0.5 + 0.5) * w;
      let sy = (-this._projVec.y * 0.5 + 0.5) * h;

      if (isBehind) {
        sx = w - sx;
        sy = h - sy;
      }

      const dist = Math.round(camera.position.distanceTo(enemy.mesh.position));
      const inScreen = !isBehind && sx >= pad && sx <= w - pad && sy >= pad && sy <= h - pad;

      if (inScreen) {
        const item = this._getBracketNode(bUsed++);
        if (!item.shown) {
          item.shown = true;
          item.el.style.display = '';
        }
        const tx = Math.round(sx * 10);
        const ty = Math.round(sy * 10);
        if (item.tx !== tx || item.ty !== ty) {
          item.tx = tx;
          item.ty = ty;
          item.el.style.transform = `translate3d(${tx / 10}px, ${ty / 10}px, 0) translate(-50%, -50%)`;
        }
        const isLocked = lockedTarget === enemy;
        if (item.prevLocked !== isLocked) {
          item.prevLocked = isLocked;
          item.el.classList.toggle('locked', isLocked);
        }
        const isBoss = enemy.variant === 'vader' || enemy.kind === 'gunboat';
        if (item.prevBoss !== isBoss) {
          item.prevBoss = isBoss;
          item.el.classList.toggle('boss', isBoss);
        }
        if (item.prevFriendly !== friendly) {
          item.prevFriendly = friendly;
          item.el.classList.toggle('friendly', friendly);
        }
        // A gunboat's turrets get small markers on the hull (label and HP bar only on the locked one), so the
        // boat reads as one ship rather than five overlapping brackets and labels; see .target-bracket.turret
        const turret = enemy.kind === 'turret';
        if (item.prevTurret !== turret) {
          item.prevTurret = turret;
          item.el.classList.toggle('turret', turret);
        }
        const hpPct = Math.round(Math.max(0, (enemy.hp / enemy.maxHp) * 100));
        if (item.prevHp !== hpPct) {
          item.prevHp = hpPct;
          item.hpFill.style.transform = `scaleX(${hpPct / 100})`;
        }
        // The range readout changes by a metre or more on nearly every frame for every bracket; rewriting
        // ~18 labels each frame meant text layout and a repaint of every bracket, every frame. 10 Hz reads the same.
        if (item.prevLabel !== enemy.label || (metaTick && item.prevDist !== dist)) {
          item.prevDist = dist;
          item.prevLabel = enemy.label;
          item.meta.textContent = `${enemy.label} • ${dist}M`;
        }
      } else {
        const cx = w / 2;
        const cy = h / 2;
        const dx = sx - cx;
        const dy = sy - cy;
        const angle = Math.atan2(dy, dx);

        const edgeX = cx + Math.cos(angle) * (cx - pad);
        const edgeY = cy + Math.sin(angle) * (cy - pad);

        const arrow = this._getArrowNode(aUsed++);
        if (!arrow._shown) {
          arrow._shown = true;
          arrow.style.display = '';
        }
        if (arrow._friendly !== friendly) {
          arrow._friendly = friendly;
          arrow.classList.toggle('friendly', friendly);
        }
        const ax = Math.round((Math.max(pad, Math.min(w - pad, edgeX)) - 8) * 10);
        const ay = Math.round((Math.max(pad, Math.min(h - pad, edgeY)) - 7) * 10);
        const rot = Math.round((angle + Math.PI / 2) * 1000);
        if (arrow._ax !== ax || arrow._ay !== ay || arrow._rot !== rot) {
          arrow._ax = ax;
          arrow._ay = ay;
          arrow._rot = rot;
          arrow.style.transform = `translate3d(${ax / 10}px, ${ay / 10}px, 0) rotate(${rot / 1000}rad)`;
        }
      }
    }

    for (let i = bUsed; i < this._bracketPool.length; i++) {
      const item = this._bracketPool[i];
      if (item.shown !== false) {
        item.shown = false;
        item.el.style.display = 'none';
      }
    }
    for (let i = aUsed; i < this._arrowPool.length; i++) {
      const arrow = this._arrowPool[i];
      if (arrow._shown !== false) {
        arrow._shown = false;
        arrow.style.display = 'none';
      }
    }
  }

  _renderRadar(playerMesh, enemies, powerups, jediBlastWaves = [], friendlies = []) {
    const ctx = this.radarCtx;
    const size = this.radarCanvas.width;
    const r = size / 2;
    const range = 520;

    ctx.clearRect(0, 0, size, size);

    // Concentric rings & crosshairs
    ctx.strokeStyle = 'rgba(62, 230, 255, 0.25)';
    ctx.lineWidth = 1;
    [0.33, 0.66, 0.96].forEach((scale) => {
      ctx.beginPath();
      ctx.arc(r, r, r * scale, 0, Math.PI * 2);
      ctx.stroke();
    });

    ctx.beginPath();
    ctx.moveTo(r, 4);
    ctx.lineTo(r, size - 4);
    ctx.moveTo(4, r);
    ctx.lineTo(size - 4, r);
    ctx.stroke();

    // Forward field-of-view cone
    ctx.fillStyle = 'rgba(62, 230, 255, 0.08)';
    ctx.beginPath();
    ctx.moveTo(r, r);
    ctx.arc(r, r, r * 0.95, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45);
    ctx.closePath();
    ctx.fill();

    this._invQuat.copy(playerMesh.quaternion).invert();

    // Powerups
    for (const p of powerups) {
      this._localVec.copy(p.mesh.position).sub(playerMesh.position).applyQuaternion(this._invQuat);
      const px = r + THREE.MathUtils.clamp(this._localVec.x / range, -0.92, 0.92) * r;
      const py = r + THREE.MathUtils.clamp(this._localVec.z / range, -0.92, 0.92) * r;
      if (p.type === 'laser') {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#e6fbff';
        ctx.fillRect(-3.5, -3.5, 7, 7);
        ctx.restore();
      } else {
        ctx.fillStyle = p.type === 'shield' ? '#3ee6ff' : '#ff4dff';
        ctx.fillRect(px - 2.5, py - 2.5, 5, 5);
      }
    }

    // Enemy blips
    for (const e of enemies) {
      this._localVec.copy(e.mesh.position).sub(playerMesh.position).applyQuaternion(this._invQuat);
      let nx = this._localVec.x / range;
      let nz = this._localVec.z / range;
      const mag = Math.hypot(nx, nz);
      if (mag > 0.9) {
        nx = (nx / mag) * 0.9;
        nz = (nz / mag) * 0.9;
      }
      const ex = r + nx * r;
      const ey = r + nz * r;

      const big = e.kind === 'gunboat';
      ctx.fillStyle = e.empTriggered ? '#9beeff' : big || e.variant === 'vader' ? '#ff4dff' : e.kind === 'turret' ? '#ffa040' : e.elite ? '#ff2a5a' : '#ff4747';
      ctx.beginPath();
      ctx.arc(ex, ey, big ? 6 : e.variant === 'vader' ? 4.5 : e.kind === 'turret' ? 2.4 : 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Friendly ships (objective waves): green squares
    for (const f of friendlies) {
      this._localVec.copy(f.mesh.position).sub(playerMesh.position).applyQuaternion(this._invQuat);
      let nx = this._localVec.x / range;
      let nz = this._localVec.z / range;
      const mag = Math.hypot(nx, nz);
      if (mag > 0.9) {
        nx = (nx / mag) * 0.9;
        nz = (nz / mag) * 0.9;
      }
      ctx.fillStyle = '#44ff77';
      ctx.fillRect(r + nx * r - 4, r + nz * r - 4, 8, 8);
    }

    // Expanding Jedi Blast Wave circle on Tactical Scanner
    if (jediBlastWaves.length > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(r, r, r * 0.96, 0, Math.PI * 2);
      ctx.clip();

      for (const w of jediBlastWaves) {
        const radarR = (w.radius / range) * (r * 0.96);
        const progress = Math.min(1, w.elapsed / w.duration);
        const alpha = progress < 0.7 ? 1 : Math.max(0, 1 - (progress - 0.7) / 0.3);
        if (radarR <= 0.5 || alpha <= 0.01) continue;

        const innerR = Math.max(0, radarR * 0.45);
        const grad = ctx.createRadialGradient(r, r, innerR, r, r, radarR);
        grad.addColorStop(0, 'rgba(80, 215, 255, 0)');
        grad.addColorStop(0.75, `rgba(95, 225, 255, ${(0.18 * alpha).toFixed(3)})`);
        grad.addColorStop(1, `rgba(215, 252, 255, ${(0.42 * alpha).toFixed(3)})`);

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(r, r, radarR, 0, Math.PI * 2);
        ctx.fill();

        ctx.shadowBlur = 10;
        ctx.shadowColor = '#7ce8ff';
        ctx.strokeStyle = `rgba(124, 232, 255, ${(0.95 * alpha).toFixed(3)})`;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(r, r, radarR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.strokeStyle = `rgba(240, 253, 255, ${(0.92 * alpha).toFixed(3)})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(r, r, Math.max(0.5, radarR - 0.8), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Player chevron at center
    ctx.fillStyle = '#ffe81f';
    ctx.beginPath();
    ctx.moveTo(r, r - 5);
    ctx.lineTo(r + 4, r + 4);
    ctx.lineTo(r - 4, r + 4);
    ctx.closePath();
    ctx.fill();
  }

  /**
   * The X / Y / Z position tapes (left, right, bottom) and the heading tape (top).
   *
   * Redrawing four 2D canvases every frame cost ~0.4-0.6 ms of main-thread time in flight (2D canvas calls are
   * several times slower while the GPU is busy with the 3D scene). Now each tape's ticks and labels are drawn
   * once onto a long "ruler" canvas covering a window of values around the current one, and each frame only
   * moves it with a CSS transform (a compositor-only change, no repaint). The rail, pointer and readout box are
   * drawn once per layout; the live number is a text node updated when its string changes. A ruler is redrawn
   * only when the value nears the end of its window (or the window is resized).
   */
  _renderCoordinateTapes(playerMesh, yawRad) {
    if (!this._coordStrips) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, this._maxDpr);
    const pos = playerMesh.position;
    // continuous (unwrapped) heading so crossing north does not force a ruler redraw; labels wrap themselves
    const headingCont = (-yawRad * 180) / Math.PI;
    const headingDeg = ((headingCont % 360) + 360) % 360;
    const layoutKey = `${w}x${h}@${dpr}`;
    // The live numbers change on every frame in flight; each change re-lays-out and re-rasterises its readout
    // box. At 20 Hz they still read as live.
    const now = performance.now();
    const readoutTick = now - this._readoutAt >= 50;
    if (readoutTick) this._readoutAt = now;

    for (const strip of this._coordStrips) {
      const side = strip.side;
      const value = side === 'left' ? pos.x : side === 'right' ? pos.y : side === 'bottom' ? pos.z : headingCont;
      if (strip.layoutKey !== layoutKey) this._layoutCoordStrip(strip, w, h, dpr, layoutKey);
      const g = strip.geom;
      if (!(Math.abs(value - strip.base) <= g.rebaseLimit)) this._drawCoordRuler(strip, value, dpr);

      // slide the ruler so `value` sits under the centre pointer (snapped to device pixels to stay crisp)
      const off = Math.round((value - strip.base) * g.ppu * dpr) / dpr;
      if (off !== strip.offset) {
        strip.offset = off;
        strip.ruler.style.transform = g.vertical ? `translate3d(0,${g.rulerShift + off}px,0)` : `translate3d(${g.rulerShift - off}px,0,0)`;
      }

      if (!readoutTick && strip.layoutKey === strip.textLayoutKey) continue;
      strip.textLayoutKey = strip.layoutKey;
      let text;
      if (side === 'top') text = `HDG ${headingDeg.toFixed(1).padStart(5, '0')}°`;
      else {
        const label = side === 'left' ? 'X' : side === 'right' ? 'Y' : 'Z';
        text = `${label}${side === 'bottom' ? ' ' : ''}${value >= 0 ? '+' : ''}${value.toFixed(1)}`;
      }
      if (text !== strip.text) {
        strip.text = text;
        strip.readout.textContent = text;
      }
    }
  }

  /** Places one tape for the current window size and draws its static frame (rail, pointer, readout box). */
  _layoutCoordStrip(strip, w, h, dpr, layoutKey) {
    strip.layoutKey = layoutKey;
    strip.base = NaN;
    strip.offset = NaN;
    const side = strip.side;
    const vSpan = Math.min(340, h * 0.44);
    const hSpan = Math.min(440, w * 0.42);
    const vertical = side === 'left' || side === 'right';
    const g = { vertical, side };
    if (vertical) {
      Object.assign(g, { w: 92, h: vSpan + 28, x: side === 'left' ? 0 : w - 92, y: h * 0.5 - vSpan * 0.5 - 14, span: vSpan, ppu: 2.8, range: 220 });
      g.clip = { x: side === 'left' ? 0 : 26, y: 14, w: 66, h: vSpan };
      g.accent = side === 'left' ? '#3ee6ff' : '#ffaa2b';
    } else {
      const top = side === 'top';
      Object.assign(g, { w: hSpan + 48, h: top ? 40 : 42, x: w * 0.5 - hSpan * 0.5 - 24, y: top ? 0 : h - 42, span: hSpan });
      g.clip = top ? { x: 24, y: 0, w: hSpan, h: 34 } : { x: 24, y: 6, w: hSpan, h: 36 };
      g.ppu = top ? 5 : 2.8;
      g.range = top ? 150 : 220;
      g.accent = top ? '#ffe81f' : '#44ff77';
    }
    // redraw the ruler before the visible span runs off either end of its pre-drawn window
    g.rebaseLimit = g.range - (g.span * 0.5) / g.ppu - 4;
    g.rulerLen = g.span + 2 * g.range * g.ppu; // along the tape
    g.rulerShift = -(g.rulerLen - g.span) * 0.5; // places the ruler's centre (the base value) at the pointer
    strip.geom = g;

    const root = strip.root;
    root.style.width = `${g.w}px`;
    root.style.height = `${g.h}px`;
    root.style.transform = `translate(${g.x}px, ${g.y}px)`;
    Object.assign(strip.clip.style, { left: `${g.clip.x}px`, top: `${g.clip.y}px`, width: `${g.clip.w}px`, height: `${g.clip.h}px` });

    const rw = vertical ? g.clip.w : g.rulerLen;
    const rh = vertical ? g.rulerLen : g.clip.h;
    strip.ruler.width = Math.ceil(rw * dpr);
    strip.ruler.height = Math.ceil(rh * dpr);
    strip.ruler.style.width = `${rw}px`;
    strip.ruler.style.height = `${rh}px`;

    // Static frame, drawn in the strip's own coordinates (same geometry as the old full-viewport drawing)
    const f = strip.frame;
    f.width = Math.ceil(g.w * dpr);
    f.height = Math.ceil(g.h * dpr);
    f.style.width = `${g.w}px`;
    f.style.height = `${g.h}px`;
    const ctx = f.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, g.w, g.h);
    let box;
    if (vertical) {
      const isLeft = side === 'left';
      const xEdge = isLeft ? 0 : g.w; // the screen edge, in strip coordinates
      const dir = isLeft ? 1 : -1;
      const cy = g.h * 0.5;
      ctx.strokeStyle = 'rgba(62, 230, 255, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(xEdge + dir * 2, g.clip.y);
      ctx.lineTo(xEdge + dir * 2, g.clip.y + g.clip.h);
      ctx.stroke();
      ctx.fillStyle = g.accent;
      ctx.beginPath();
      ctx.moveTo(xEdge + dir * 13, cy);
      ctx.lineTo(xEdge + dir * 18, cy - 4);
      ctx.lineTo(xEdge + dir * 18, cy + 4);
      ctx.closePath();
      ctx.fill();
      box = { x: isLeft ? 19 : xEdge - 58 - 19, y: cy - 9, w: 58, h: 18 };
    } else if (side === 'bottom') {
      const yEdge = g.h;
      ctx.strokeStyle = 'rgba(68, 255, 119, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(g.clip.x, yEdge - 2);
      ctx.lineTo(g.clip.x + g.clip.w, yEdge - 2);
      ctx.stroke();
      box = { x: g.w * 0.5 - 37, y: yEdge - 18 - 4, w: 74, h: 18 };
    } else {
      ctx.strokeStyle = 'rgba(255, 232, 31, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(g.clip.x, 2);
      ctx.lineTo(g.clip.x + g.clip.w, 2);
      ctx.stroke();
      box = { x: g.w * 0.5 - 39, y: 4, w: 78, h: 18 };
    }
    ctx.fillStyle = 'rgba(4, 14, 28, 0.92)';
    ctx.strokeStyle = g.accent;
    ctx.lineWidth = 1;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    ctx.strokeRect(box.x, box.y, box.w, box.h);
    Object.assign(strip.readout.style, {
      left: `${box.x}px`,
      top: `${box.y}px`,
      width: `${box.w}px`,
      height: `${box.h}px`,
      lineHeight: `${box.h + 1}px`,
      color: side === 'top' ? '#ffe81f' : '#ffffff'
    });
    strip.text = '';
  }

  /** Draws a tape's ticks and labels for values base +- range onto its ruler canvas. */
  _drawCoordRuler(strip, value, dpr) {
    const g = strip.geom;
    // snap the window's centre to the tick step so redraws never shift the tick pattern
    const step = g.side === 'top' ? 2.5 : 5;
    const base = Math.round(value / step) * step;
    strip.base = base;
    strip.offset = NaN;
    const ctx = strip.rctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const len = g.rulerLen;
    const half = len * 0.5;
    if (g.vertical) {
      ctx.clearRect(0, 0, g.clip.w, len);
      const isLeft = g.side === 'left';
      this._drawVerticalTicks(ctx, isLeft ? 0 : g.clip.w, isLeft ? 1 : -1, half, half, base, g.ppu, g.accent, isLeft);
    } else if (g.side === 'bottom') {
      ctx.clearRect(0, 0, len, g.clip.h);
      this._drawHorizontalTicks(ctx, g.clip.h, half, half, base, g.ppu, g.accent);
    } else {
      ctx.clearRect(0, 0, len, g.clip.h);
      this._drawHeadingTicks(ctx, half, half, base, g.ppu);
    }
  }

  _drawVerticalTicks(ctx, xEdge, dir, cy, half, value, pxPerUnit, accent, isLeft) {
    const step = 5;
    const minVal = Math.floor((value - half / pxPerUnit) / step) * step;
    const maxVal = Math.ceil((value + half / pxPerUnit) / step) * step;
    ctx.font = '600 10px Consolas, monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = isLeft ? 'left' : 'right';
    // all minor ticks in one path, all major ticks in another
    ctx.strokeStyle = 'rgba(180, 225, 255, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let v = minVal; v <= maxVal; v += step) {
      if (Math.abs(v % 50) < 0.01) continue;
      const y = cy - (v - value) * pxPerUnit; // higher values sit above the centre
      const tickLen = Math.abs(v % 25) < 0.01 ? 9 : 5;
      ctx.moveTo(xEdge, y);
      ctx.lineTo(xEdge + dir * tickLen, y);
    }
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    ctx.fillStyle = 'rgba(218, 242, 255, 0.9)';
    ctx.beginPath();
    for (let v = Math.ceil(minVal / 50) * 50; v <= maxVal; v += 50) {
      const y = cy - (v - value) * pxPerUnit;
      ctx.moveTo(xEdge, y);
      ctx.lineTo(xEdge + dir * 14, y);
      ctx.fillText(v > 0 ? `+${v}` : `${v}`, xEdge + dir * 17, y);
    }
    ctx.stroke();
  }

  _drawHorizontalTicks(ctx, yEdge, cx, half, value, pxPerUnit, accent) {
    const step = 5;
    const minVal = Math.floor((value - half / pxPerUnit) / step) * step;
    const maxVal = Math.ceil((value + half / pxPerUnit) / step) * step;
    ctx.font = '600 10px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.strokeStyle = 'rgba(180, 245, 200, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let v = minVal; v <= maxVal; v += step) {
      if (Math.abs(v % 50) < 0.01) continue;
      const x = cx + (v - value) * pxPerUnit;
      const tickLen = Math.abs(v % 25) < 0.01 ? 8 : 5;
      ctx.moveTo(x, yEdge);
      ctx.lineTo(x, yEdge - tickLen);
    }
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    ctx.fillStyle = 'rgba(220, 255, 232, 0.9)';
    ctx.beginPath();
    for (let v = Math.ceil(minVal / 50) * 50; v <= maxVal; v += 50) {
      const x = cx + (v - value) * pxPerUnit;
      ctx.moveTo(x, yEdge);
      ctx.lineTo(x, yEdge - 13);
      ctx.fillText(v > 0 ? `+${v}` : `${v}`, x, yEdge - 15);
    }
    ctx.stroke();
  }

  _drawHeadingTicks(ctx, cx, half, headingDeg, pxPerDeg) {
    const cardinals = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
    const step = 2.5;
    const minDeg = Math.floor((headingDeg - half / pxPerDeg) / step) * step;
    const maxDeg = Math.ceil((headingDeg + half / pxPerDeg) / step) * step;
    ctx.font = '600 10px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.strokeStyle = 'rgba(255, 240, 160, 0.42)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let d = minDeg; d <= maxDeg; d += step) {
      const wrapped = (((Math.round(d * 10) / 10) % 360) + 360) % 360;
      if (Math.abs(wrapped % 15) < 0.01) continue;
      const x = cx + (d - headingDeg) * pxPerDeg;
      const tickLen = Math.abs(wrapped % 5) < 0.01 ? 8 : 4;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, tickLen);
    }
    ctx.stroke();
    ctx.strokeStyle = '#ffe81f';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let d = Math.ceil(minDeg / 15) * 15; d <= maxDeg; d += 15) {
      const x = cx + (d - headingDeg) * pxPerDeg;
      const wrapped = (((Math.round(d * 10) / 10) % 360) + 360) % 360;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 12);
      const degInt = Math.round(wrapped) % 360;
      ctx.fillStyle = cardinals[degInt] ? '#ffe81f' : 'rgba(240, 246, 255, 0.9)';
      ctx.fillText(cardinals[degInt] || String(degInt).padStart(3, '0'), x, 14);
    }
    ctx.stroke();
  }
}
