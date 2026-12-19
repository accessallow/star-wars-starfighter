import * as THREE from 'three';

/**
 * Manages the Rebel Alliance HUD:
 * - Score, Kills, Highscore, Wave status
 * - Shields, Hull, Laser Heat/Energy, Boost & Proton Torpedo pips
 * - 3D-to-2D projected enemy targeting brackets & offscreen indicators
 * - Top-down tactical radar scanner
 */
export class HudManager {
  constructor() {
    this.hudEl = document.getElementById('hud');
    this.scoreEl = document.getElementById('hud-score');
    this.killsEl = document.getElementById('hud-kills');
    this.highscoreEl = document.getElementById('hud-highscore');
    this.waveEl = document.getElementById('hud-wave');
    this.enemiesEl = document.getElementById('hud-enemies');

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
    this.waveBannerTitle = document.getElementById('wave-banner-title');

    this.targetIndicatorsEl = document.getElementById('target-indicators');
    this.screenFxEl = document.getElementById('screen-fx');

    this.radarCanvas = document.getElementById('radar-canvas');
    this.radarCtx = this.radarCanvas.getContext('2d');

    this.coordCanvas = document.getElementById('coord-canvas');
    this.coordCtx = this.coordCanvas ? this.coordCanvas.getContext('2d') : null;
    this._coordW = 0;
    this._coordH = 0;

    this._projVec = new THREE.Vector3();
    this._localVec = new THREE.Vector3();
    this._invQuat = new THREE.Quaternion();
    this._bannerTimer = 0;
  }

  setVisible(visible) {
    this.hudEl.classList.toggle('hidden', !visible);
  }

  showWaveBanner(title, subtitle = 'INCOMING IMPERIAL SQUADRON') {
    const subEl = this.waveBannerEl.querySelector('.wave-banner-sub');
    if (subEl) subEl.textContent = subtitle;
    this.waveBannerTitle.textContent = title;
    this.waveBannerEl.classList.remove('hidden');
    this._bannerTimer = 3.2;
  }

  flashHit(shielded) {
    this.screenFxEl.classList.remove('hit-shield', 'hit-hull');
    // Trigger reflow for repeated flashes
    void this.screenFxEl.offsetWidth;
    this.screenFxEl.classList.add(shielded ? 'hit-shield' : 'hit-hull');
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

  update(dt, state) {
    if (this._bannerTimer > 0) {
      this._bannerTimer -= dt;
      if (this._bannerTimer <= 0) {
        this.waveBannerEl.classList.add('hidden');
      }
    }

    // Score & Mission Info
    this.scoreEl.textContent = String(Math.floor(state.score)).padStart(6, '0');
    this.killsEl.textContent = String(state.kills);
    this.highscoreEl.textContent = String(Math.floor(state.highScore));
    this.waveEl.textContent = `WAVE ${state.wave} — ${state.waveLabel}`;
    this.enemiesEl.textContent = String(state.enemies.length);

    // Bars
    const shieldPct = Math.max(0, Math.min(100, (state.shield / state.maxShield) * 100));
    const hullPct = Math.max(0, Math.min(100, (state.hull / state.maxHull) * 100));
    const laserPct = Math.max(0, Math.min(100, state.laserEnergy));
    const boostPct = Math.max(0, Math.min(100, state.boostEnergy));

    this.barShield.style.width = `${shieldPct}%`;
    this.barHull.style.width = `${hullPct}%`;
    this.barLaser.style.width = `${laserPct}%`;
    this.barLaser.classList.toggle('overcharged', state.laserBoostTimer > 0);
    this.barBoost.style.width = `${boostPct}%`;

    if (this.laserBatteryWrap && this.laserBatteryFill) {
      if (state.laserBoostTimer > 0) {
        this.laserBatteryWrap.classList.remove('hidden');
        const maxBoost = Math.max(5.0, state.laserBoostMax || 5.0);
        const pct = Math.max(0, Math.min(100, (state.laserBoostTimer / maxBoost) * 100));
        this.laserBatteryFill.style.width = `${pct}%`;
      } else {
        this.laserBatteryWrap.classList.add('hidden');
      }
    }

    this.valShield.textContent = `${Math.round(shieldPct)}%`;
    this.valHull.textContent = `${Math.round(hullPct)}%`;
    this.valLaser.textContent = `${Math.round(laserPct)}%`;
    this.valSpeed.textContent = `${Math.round(state.speed * 1.8)} KT`;

    if (this.missileWarningEl) {
      this.missileWarningEl.classList.toggle('hidden', !state.incomingMissile);
    }

    // Torpedo & Jedi Blast Wave pips
    this._renderTorpedoPips(state.torpedoes, state.maxTorpedoes);
    this._renderJediPips(state.jediBlasts || 0, state.maxJediBlasts || 3, Boolean(state.jediBlastTestMode));

    // Torpedo & auto-target lock indicator (hide while target is experiencing electrical malfunction)
    const activeTarget = state.lockedTarget && !state.lockedTarget.empTriggered ? state.lockedTarget : null;
    if (activeTarget && state.lockProgress > 0.15) {
      this.torpedoLockBox.classList.remove('hidden');
      if (state.lockProgress >= 1) {
        this.torpedoLockBox.classList.add('locked');
        this.torpedoLockText.textContent = `LOCKED [${activeTarget.label}]`;
      } else {
        this.torpedoLockBox.classList.remove('locked');
        this.torpedoLockText.textContent = `ACQUIRING ${Math.round(state.lockProgress * 100)}%`;
      }
    } else if (activeTarget) {
      this.torpedoLockBox.classList.remove('hidden', 'locked');
      this.torpedoLockText.textContent = `TARGET: ${activeTarget.label} (HOLD Z TO FOCUS)`;
    } else {
      this.torpedoLockBox.classList.add('hidden');
    }

    // Target brackets + offscreen arrows + lead prediction pip
    this._renderTargetIndicators(state.enemies, state.lockedTarget, state.leadWorldPos, state.camera);

    // Tactical Radar
    this._renderRadar(state.playerMesh, state.enemies, state.powerups, state.jediBlastWaves || []);

    // Real-time Display-Port Edge Coordinate & Heading Ticks
    this._renderCoordinateTapes(state.playerMesh, state.yaw || 0, state.pitch || 0);
  }

  _renderTorpedoPips(count, max) {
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

  _renderTargetIndicators(enemies, lockedTarget, leadWorldPos, camera) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pad = 62;

    // Clear and rebuild lightweight indicator nodes (typically <= 16 enemies)
    const frag = document.createDocumentFragment();

    // Predictive lead pip for auto-targeted enemy
    if (lockedTarget && !lockedTarget.empTriggered && leadWorldPos) {
      this._projVec.copy(leadWorldPos);
      this._projVec.project(camera);
      if (this._projVec.z <= 1) {
        const lx = (this._projVec.x * 0.5 + 0.5) * w;
        const ly = (-this._projVec.y * 0.5 + 0.5) * h;
        if (lx >= pad && lx <= w - pad && ly >= pad && ly <= h - pad) {
          const pip = document.createElement('div');
          pip.className = 'lead-pip';
          pip.style.left = `${lx}px`;
          pip.style.top = `${ly}px`;
          frag.appendChild(pip);
        }
      }
    }

    for (const enemy of enemies) {
      if (enemy.empTriggered) continue;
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
        const bracket = document.createElement('div');
        bracket.className = 'target-bracket';
        if (lockedTarget === enemy) bracket.classList.add('locked');
        if (enemy.variant === 'vader') bracket.classList.add('boss');
        bracket.style.left = `${sx}px`;
        bracket.style.top = `${sy}px`;

        const hpBar = document.createElement('div');
        hpBar.className = 'target-hp-bar';
        const hpFill = document.createElement('div');
        hpFill.className = 'target-hp-fill';
        hpFill.style.width = `${Math.max(0, (enemy.hp / enemy.maxHp) * 100)}%`;
        hpBar.appendChild(hpFill);
        bracket.appendChild(hpBar);

        const meta = document.createElement('div');
        meta.className = 'target-meta';
        meta.textContent = `${enemy.label} • ${dist}M`;
        bracket.appendChild(meta);

        frag.appendChild(bracket);
      } else {
        // Clamp to screen edge with directional arrow
        const cx = w / 2;
        const cy = h / 2;
        const dx = sx - cx;
        const dy = sy - cy;
        const angle = Math.atan2(dy, dx);

        const edgeX = cx + Math.cos(angle) * (cx - pad);
        const edgeY = cy + Math.sin(angle) * (cy - pad);

        const arrow = document.createElement('div');
        arrow.className = 'offscreen-arrow';
        arrow.style.left = `${Math.max(pad, Math.min(w - pad, edgeX)) - 8}px`;
        arrow.style.top = `${Math.max(pad, Math.min(h - pad, edgeY)) - 7}px`;
        arrow.style.transform = `rotate(${angle + Math.PI / 2}rad)`;
        frag.appendChild(arrow);
      }
    }

    this.targetIndicatorsEl.replaceChildren(frag);
  }

  _renderRadar(playerMesh, enemies, powerups, jediBlastWaves = []) {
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

      ctx.fillStyle = e.empTriggered ? '#9beeff' : e.variant === 'vader' ? '#ff4dff' : '#ff4747';
      ctx.beginPath();
      ctx.arc(ex, ey, e.variant === 'vader' ? 4.5 : 3.2, 0, Math.PI * 2);
      ctx.fill();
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
    if (!this.coordCanvas || !this.coordCtx) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.floor(w * dpr);
    const targetH = Math.floor(h * dpr);

    if (this.coordCanvas.width !== targetW || this.coordCanvas.height !== targetH) {
      this.coordCanvas.width = targetW;
      this.coordCanvas.height = targetH;
    }

    const ctx = this.coordCtx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const pos = playerMesh.position;
    const pxPerUnit = 2.8;

    // Left Edge: X Coordinate (East/West)
    this._drawVerticalCoordTape(ctx, {
      side: 'left',
      xEdge: 0,
      cy: h * 0.5,
      span: Math.min(340, h * 0.44),
      value: pos.x,
      pxPerUnit,
      label: 'X',
      accent: '#3ee6ff'
    });

    // Right Edge: Y Coordinate (Altitude)
    this._drawVerticalCoordTape(ctx, {
      side: 'right',
      xEdge: w,
      cy: h * 0.5,
      span: Math.min(340, h * 0.44),
      value: pos.y,
      pxPerUnit,
      label: 'Y',
      accent: '#ffaa2b'
    });

    // Bottom Edge: Z Coordinate (North/South)
    this._drawHorizontalCoordTape(ctx, {
      side: 'bottom',
      yEdge: h,
      cx: w * 0.5,
      span: Math.min(440, w * 0.42),
      value: pos.z,
      pxPerUnit,
      label: 'Z',
      accent: '#44ff77'
    });

    // Top Edge: Compass Heading (HDG 000°–359°)
    const headingDeg = ((-yawRad * 180) / Math.PI % 360 + 360) % 360;
    this._drawHeadingTape(ctx, {
      cx: w * 0.5,
      span: Math.min(440, w * 0.42),
      headingDeg
    });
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

    for (let v = minVal; v <= maxVal; v += step) {
      // Higher coordinate sits above center
      const y = cy - (v - value) * pxPerUnit;
      const isMajor = Math.abs(v % 50) < 0.01;
      const isMed = !isMajor && Math.abs(v % 25) < 0.01;
      const tickLen = isMajor ? 14 : isMed ? 9 : 5;

      ctx.strokeStyle = isMajor ? accent : 'rgba(180, 225, 255, 0.45)';
      ctx.lineWidth = isMajor ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(xEdge, y);
      ctx.lineTo(xEdge + dir * tickLen, y);
      ctx.stroke();

      if (isMajor) {
        ctx.fillStyle = 'rgba(218, 242, 255, 0.9)';
        const txt = v > 0 ? `+${v}` : `${v}`;
        ctx.fillText(txt, xEdge + dir * 17, y);
      }
    }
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

    for (let v = minVal; v <= maxVal; v += step) {
      const x = cx + (v - value) * pxPerUnit;
      const isMajor = Math.abs(v % 50) < 0.01;
      const isMed = !isMajor && Math.abs(v % 25) < 0.01;
      const tickLen = isMajor ? 13 : isMed ? 8 : 5;

      ctx.strokeStyle = isMajor ? accent : 'rgba(180, 245, 200, 0.45)';
      ctx.lineWidth = isMajor ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(x, yEdge);
      ctx.lineTo(x, yEdge - tickLen);
      ctx.stroke();

      if (isMajor) {
        ctx.fillStyle = 'rgba(220, 255, 232, 0.9)';
        const txt = v > 0 ? `+${v}` : `${v}`;
        ctx.fillText(txt, x, yEdge - 15);
      }
    }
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

    for (let d = minDeg; d <= maxDeg; d += step) {
      const x = cx + (d - headingDeg) * pxPerDeg;
      const wrapped = ((Math.round(d * 10) / 10) % 360 + 360) % 360;
      const isMajor = Math.abs(wrapped % 15) < 0.01;
      const isMed = !isMajor && Math.abs(wrapped % 5) < 0.01;
      const tickLen = isMajor ? 12 : isMed ? 8 : 4;

      ctx.strokeStyle = isMajor ? '#ffe81f' : 'rgba(255, 240, 160, 0.42)';
      ctx.lineWidth = isMajor ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, tickLen);
      ctx.stroke();

      if (isMajor) {
        const degInt = Math.round(wrapped) % 360;
        const lbl = cardinals[degInt] || String(degInt).padStart(3, '0');
        ctx.fillStyle = cardinals[degInt] ? '#ffe81f' : 'rgba(240, 246, 255, 0.9)';
        ctx.fillText(lbl, x, 14);
      }
    }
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
