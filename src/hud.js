import * as THREE from 'three';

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

    this.radarCanvas = document.getElementById('radar-canvas');
    this.radarCtx = this.radarCanvas.getContext('2d');

    // Coordinate tapes: instead of one full-viewport transparent canvas (a full-screen layer that had to
    // be composited every frame), draw into 4 small edge strips that only repaint when their value changes.
    this.coordCanvas = document.getElementById('coord-canvas');
    this._coordStrips = null;
    if (this.coordCanvas) {
      this.coordCanvas.style.display = 'none';
      const parent = this.coordCanvas.parentNode;
      this._coordStrips = ['left', 'right', 'bottom', 'top'].map((side) => {
        const c = document.createElement('canvas');
        c.className = 'coord-strip';
        c.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:9;';
        parent.insertBefore(c, this.coordCanvas);
        return { side, canvas: c, ctx: c.getContext('2d'), x: 0, y: 0, w: 0, h: 0, value: NaN, layoutKey: '' };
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

  _setWidthCached(key, el, pctNum) {
    const rounded = Math.round(pctNum * 10) / 10;
    if (el && this._hudCache[key] !== rounded) {
      this._hudCache[key] = rounded;
      el.style.width = `${rounded}%`;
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
        this._setWidthCached('batFill', this.laserBatteryFill, pct);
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

    // Tactical Radar (throttled on low-end tiers)
    this._radarAccum += dt;
    if (this._radarAccum >= this._radarInterval) {
      this._radarAccum = 0;
      this._renderRadar(state.playerMesh, state.enemies, state.powerups, state.jediBlastWaves || [], state.friendlies || []);
    }

    // Real-time Display-Port Edge Coordinate & Heading Ticks
    this._renderCoordinateTapes(state.playerMesh, state.yaw || 0, state.pitch || 0);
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
    const item = { el: bracket, hpFill, meta, prevLocked: null, prevBoss: null, prevHp: -1, prevText: '' };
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
          this._leadPipEl.style.display = '';
          this._leadPipEl.style.transform = `translate3d(${lx.toFixed(1)}px, ${ly.toFixed(1)}px, 0) translate(-50%, -50%)`;
          showLead = true;
        }
      }
    }
    if (!showLead && this._leadPipEl) {
      this._leadPipEl.style.display = 'none';
    }

    let bUsed = 0;
    let aUsed = 0;

    // Friendly ships (objective waves) get green brackets and arrows, drawn through the same pools
    const all = friendlies.length ? enemies.concat(friendlies) : enemies;
    for (const enemy of all) {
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
        item.el.style.display = '';
        item.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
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
        const hpPct = Math.round(Math.max(0, (enemy.hp / enemy.maxHp) * 100));
        if (item.prevHp !== hpPct) {
          item.prevHp = hpPct;
          item.hpFill.style.width = `${hpPct}%`;
        }
        const txt = `${enemy.label} • ${dist}M`;
        if (item.prevText !== txt) {
          item.prevText = txt;
          item.meta.textContent = txt;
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
        arrow.style.display = '';
        if (arrow._friendly !== friendly) {
          arrow._friendly = friendly;
          arrow.classList.toggle('friendly', friendly);
        }
        const ax = Math.max(pad, Math.min(w - pad, edgeX)) - 8;
        const ay = Math.max(pad, Math.min(h - pad, edgeY)) - 7;
        arrow.style.transform = `translate3d(${ax.toFixed(1)}px, ${ay.toFixed(1)}px, 0) rotate(${(angle + Math.PI / 2).toFixed(3)}rad)`;
      }
    }

    for (let i = bUsed; i < this._bracketPool.length; i++) {
      this._bracketPool[i].el.style.display = 'none';
    }
    for (let i = aUsed; i < this._arrowPool.length; i++) {
      this._arrowPool[i].style.display = 'none';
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

  _renderCoordinateTapes(playerMesh, yawRad) {
    if (!this._coordStrips) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, this._maxDpr);
    const pos = playerMesh.position;
    const headingDeg = ((-yawRad * 180) / Math.PI % 360 + 360) % 360;
    const vSpan = Math.min(340, h * 0.44);
    const hSpan = Math.min(440, w * 0.42);
    const pxPerUnit = 2.8;
    const layoutKey = `${w}x${h}@${dpr}`;

    for (const strip of this._coordStrips) {
      let value;
      if (strip.side === 'left') value = pos.x;
      else if (strip.side === 'right') value = pos.y;
      else if (strip.side === 'bottom') value = pos.z;
      else value = headingDeg;

      const relayout = strip.layoutKey !== layoutKey;
      if (!relayout && Math.abs(value - strip.value) < 0.02) continue;
      strip.value = value;

      if (relayout) {
        strip.layoutKey = layoutKey;
        if (strip.side === 'left' || strip.side === 'right') {
          strip.w = 92;
          strip.h = vSpan + 28;
          strip.x = strip.side === 'left' ? 0 : w - 92;
          strip.y = h * 0.5 - vSpan * 0.5 - 14;
        } else {
          strip.w = hSpan + 48;
          strip.h = strip.side === 'bottom' ? 42 : 40;
          strip.x = w * 0.5 - hSpan * 0.5 - 24;
          strip.y = strip.side === 'bottom' ? h - 42 : 0;
        }
        strip.canvas.width = Math.ceil(strip.w * dpr);
        strip.canvas.height = Math.ceil(strip.h * dpr);
        strip.canvas.style.width = `${strip.w}px`;
        strip.canvas.style.height = `${strip.h}px`;
        strip.canvas.style.transform = `translate(${strip.x}px, ${strip.y}px)`;
      }

      // Draw in full-viewport coordinates, offset into this strip
      const ctx = strip.ctx;
      ctx.setTransform(dpr, 0, 0, dpr, -strip.x * dpr, -strip.y * dpr);
      ctx.clearRect(strip.x, strip.y, strip.w, strip.h);

      if (strip.side === 'left') {
        this._drawVerticalCoordTape(ctx, { side: 'left', xEdge: 0, cy: h * 0.5, span: vSpan, value, pxPerUnit, label: 'X', accent: '#3ee6ff' });
      } else if (strip.side === 'right') {
        this._drawVerticalCoordTape(ctx, { side: 'right', xEdge: w, cy: h * 0.5, span: vSpan, value, pxPerUnit, label: 'Y', accent: '#ffaa2b' });
      } else if (strip.side === 'bottom') {
        this._drawHorizontalCoordTape(ctx, { side: 'bottom', yEdge: h, cx: w * 0.5, span: hSpan, value, pxPerUnit, label: 'Z', accent: '#44ff77' });
      } else {
        this._drawHeadingTape(ctx, { cx: w * 0.5, span: hSpan, headingDeg: value });
      }
    }
  }

  _drawVerticalCoordTape(ctx, { side, xEdge, cy, span, value, pxPerUnit, label, accent }) {
    const half = span * 0.5;
    const isLeft = side === 'left';
    const dir = isLeft ? 1 : -1;

    ctx.save();
    ctx.beginPath();
    ctx.rect(isLeft ? 0 : xEdge - 66, cy - half, 66, span);
    ctx.clip();

    // Subtle edge rail line
    ctx.strokeStyle = 'rgba(62, 230, 255, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(xEdge + dir * 2, cy - half);
    ctx.lineTo(xEdge + dir * 2, cy + half);
    ctx.stroke();

    const step = 5;
    const minVal = Math.floor((value - half / pxPerUnit) / step) * step;
    const maxVal = Math.ceil((value + half / pxPerUnit) / step) * step;

    ctx.font = '600 10px Consolas, monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = isLeft ? 'left' : 'right';

    // Batch all minor ticks into one path and all major ticks into another (2 strokes instead of ~70)
    ctx.strokeStyle = 'rgba(180, 225, 255, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let v = minVal; v <= maxVal; v += step) {
      if (Math.abs(v % 50) < 0.01) continue;
      const y = cy - (v - value) * pxPerUnit;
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
      // Higher coordinate sits above center
      const y = cy - (v - value) * pxPerUnit;
      ctx.moveTo(xEdge, y);
      ctx.lineTo(xEdge + dir * 14, y);
      ctx.fillText(v > 0 ? `+${v}` : `${v}`, xEdge + dir * 17, y);
    }
    ctx.stroke();
    ctx.restore();

    // Center pointer & live numeric readout (beside ticks so ticks remain visible)
    ctx.save();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(xEdge + dir * 13, cy);
    ctx.lineTo(xEdge + dir * 18, cy - 4);
    ctx.lineTo(xEdge + dir * 18, cy + 4);
    ctx.closePath();
    ctx.fill();

    const boxW = 58;
    const boxH = 18;
    const boxX = isLeft ? 19 : xEdge - boxW - 19;
    const boxY = cy - boxH * 0.5;
    ctx.fillStyle = 'rgba(4, 14, 28, 0.92)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1;
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.strokeRect(boxX, boxY, boxW, boxH);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 10px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const sign = value >= 0 ? '+' : '';
    ctx.fillText(`${label}${sign}${value.toFixed(1)}`, boxX + boxW * 0.5, cy + 0.5);
    ctx.restore();
  }

  _drawHorizontalCoordTape(ctx, { yEdge, cx, span, value, pxPerUnit, label, accent }) {
    const half = span * 0.5;

    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - half, yEdge - 36, span, 36);
    ctx.clip();

    ctx.strokeStyle = 'rgba(68, 255, 119, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - half, yEdge - 2);
    ctx.lineTo(cx + half, yEdge - 2);
    ctx.stroke();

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
    ctx.restore();

    // Center pointer & exact Z readout
    ctx.save();
    const boxW = 74;
    const boxH = 18;
    const boxX = cx - boxW * 0.5;
    const boxY = yEdge - boxH - 4;
    ctx.fillStyle = 'rgba(4, 14, 28, 0.92)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1;
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.strokeRect(boxX, boxY, boxW, boxH);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 10px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const sign = value >= 0 ? '+' : '';
    ctx.fillText(`${label} ${sign}${value.toFixed(1)}`, cx, boxY + boxH * 0.5 + 0.5);
    ctx.restore();
  }

  _drawHeadingTape(ctx, { cx, span, headingDeg }) {
    const half = span * 0.5;
    const pxPerDeg = 5.0;
    const cardinals = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };

    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - half, 0, span, 34);
    ctx.clip();

    ctx.strokeStyle = 'rgba(255, 232, 31, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - half, 2);
    ctx.lineTo(cx + half, 2);
    ctx.stroke();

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
      const wrapped = ((Math.round(d * 10) / 10) % 360 + 360) % 360;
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
      const wrapped = ((Math.round(d * 10) / 10) % 360 + 360) % 360;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 12);
      const degInt = Math.round(wrapped) % 360;
      const lbl = cardinals[degInt] || String(degInt).padStart(3, '0');
      ctx.fillStyle = cardinals[degInt] ? '#ffe81f' : 'rgba(240, 246, 255, 0.9)';
      ctx.fillText(lbl, x, 14);
    }
    ctx.stroke();
    ctx.restore();

    // Center lubber & live heading readout
    ctx.save();
    const boxW = 78;
    const boxH = 18;
    const boxX = cx - boxW * 0.5;
    const boxY = 4;
    ctx.fillStyle = 'rgba(4, 14, 28, 0.92)';
    ctx.strokeStyle = '#ffe81f';
    ctx.lineWidth = 1;
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.strokeRect(boxX, boxY, boxW, boxH);

    ctx.fillStyle = '#ffe81f';
    ctx.font = '700 10px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`HDG ${headingDeg.toFixed(1).padStart(5, '0')}°`, cx, boxY + boxH * 0.5 + 0.5);
    ctx.restore();
  }
}
