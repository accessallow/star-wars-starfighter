import * as THREE from 'three';

/**
 * Evasive manoeuvres: six scripted flight patterns on the number keys, plus decoy flares on H.
 *
 * Each manoeuvre runs for a fixed time and drives one part of the flight model:
 *   ROLL     (1) barrel roll: the X-Wing model corkscrews while the ship slides ~16 m sideways; you keep steering
 *   BREAK    (2) a hard 90-degree afterburner turn (left or right)
 *   SPLIT-S  (3) half roll, then a half loop "down": reverses your heading and drops below the fight
 *   LOOP     (4) a tight vertical loop that ends where it started, after any chaser has flown past
 *   CUT      (5) throttle cut: near stop for a moment, then afterburner; chasers overshoot
 *   WEAVE    (6, hold) a sine-wave jink while held, paid for with boost energy
 * The loop and the Split-S rotate the whole ship (and the chase camera with it); they own the ship's orientation
 * as a quaternion while they run and hand it back to the game's yaw/pitch/roll angles when they finish. The roll
 * and the break turn's bank only spin the X-Wing model, so the camera stays level.
 *
 * RETURN is not on a key: the game starts it when you fly out of the combat zone (startReturn). It is a banked
 * U-turn that ends with the nose on the sector's centre, then hands control straight back.
 *
 * What makes them defensive (all tuned per difficulty in difficulty.js: maneuverCooldown, evadeMult, flares):
 *   - while one runs, enemy bolts fired at you are likely to be near misses (evade x evadeMult), and when it
 *     starts, bolts already in flight close to you can be dodged the same way
 *   - BREAK, SPLIT-S and LOOP break every missile lock; ROLL breaks the lock of missiles that are already close
 *   - BREAK, SPLIT-S, LOOP and CUT make TIEs sitting behind you overshoot: they fly straight on for a moment
 *   - flares pull every incoming missile (and any launched while they burn) onto decoys
 */
export const MANEUVERS = [
  { id: 'roll', key: '1', label: 'ROLL', dur: 0.8, cooldown: 4, boost: 0, evade: 0.8, missiles: 'near', overshoot: 0 },
  { id: 'break', key: '2', label: 'BREAK', dur: 0.95, cooldown: 6, boost: 20, evade: 0.65, missiles: 'all', overshoot: 1.0 },
  { id: 'splits', key: '3', label: 'SPLIT-S', dur: 1.4, cooldown: 8, boost: 20, evade: 0.6, missiles: 'all', overshoot: 1.4 },
  { id: 'loop', key: '4', label: 'LOOP', dur: 2.3, cooldown: 10, boost: 30, evade: 0.55, missiles: 'all', overshoot: 2.4 },
  { id: 'cut', key: '5', label: 'CUT', dur: 1.7, cooldown: 7, boost: 15, evade: 0.35, missiles: 'none', overshoot: 2.0 },
  { id: 'weave', key: '6', label: 'WEAVE', hold: true, dur: Infinity, cooldown: 1.5, boost: 10, drain: 14, evade: 0.5, missiles: 'none', overshoot: 0 }
];
/** The automatic U-turn at the edge of the combat zone: no key, no cost, no cooldown (so not in the list above). */
const RETURN = { id: 'return', dur: 1.5, evade: 0.6, missiles: 'near', overshoot: 0 };
const BY_ID = Object.fromEntries(MANEUVERS.map((m) => [m.id, m]));
/** KeyboardEvent.code -> manoeuvre id (top row and numpad). */
export const MANEUVER_KEYS = Object.fromEntries(
  MANEUVERS.flatMap((m) => [
    [`Digit${m.key}`, m.id],
    [`Numpad${m.key}`, m.id]
  ])
);
export const FLARE_KEY = 'KeyH';
const FLARE_COOLDOWN = 1.2;
const FLARE_LIFE = 2.6;
// A flare's forward speed fades slowly and its sideways push quickly (per second): see fireFlares
const FLARE_FWD_DRAG = 0.15;
const FLARE_SIDE_DRAG = 1.5;
const DECOYS_PER_FLARE = 3;

const TWO_PI = Math.PI * 2;
/** 0..1 -> 0..1 with zero rate at both ends (the ship eases into and out of every manoeuvre). */
const ease = (t) => t - Math.sin(TWO_PI * t) / TWO_PI;

const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _to = new THREE.Vector3();

export class ManeuverSystem {
  constructor(game) {
    this.game = game;
    this.cooldown = Object.fromEntries(MANEUVERS.map((m) => [m.id, 0]));
    /** The running manoeuvre: { def, t, prevE, side, right (world, at start) } or null */
    this.active = null;
    // Read by the game each frame (set by update)
    this.attitude = false; // true while this.q, not yaw/pitch/roll, is the ship's orientation
    this.q = new THREE.Quaternion();
    this._q0 = new THREE.Quaternion();
    this.modelRoll = 0; // extra roll of the X-Wing model only (camera stays level)
    this.speedTarget = null; // throttle override, or null
    this.boosting = false; // drives the afterburner look
    // Flares
    this.flares = 0;
    this.flareCooldown = 0;
    this.decoys = [];
    this._decoyPool = [];
    // HUD feedback
    this.denied = null; // { id, t }
    this._nextSide = 1;
    // Threat hints
    this._hintTimer = 0;
    this.hintCooldown = { missile: 0, six: 0 };
    this._sixTime = 0;
  }

  /** New mission or new wave: full flare rack, every manoeuvre ready. */
  resetForWave() {
    this.cancel();
    for (const id in this.cooldown) this.cooldown[id] = 0;
    this.flares = this.game.diff.flares;
    this.flareCooldown = 0;
    this._clearDecoys();
    this._sixTime = 0;
  }

  /** Drops any running manoeuvre (hyperspace jump, death), handing the orientation back cleanly. */
  cancel() {
    if (this.active) this._finish(false);
    this.modelRoll = 0;
    this.speedTarget = null;
    this.boosting = false;
  }

  /** Chance that an enemy bolt fired now is a near miss. */
  get evadeChance() {
    if (!this.active) return 0;
    return Math.min(0.95, this.active.def.evade * this.game.diff.evadeMult);
  }

  /** A burning decoy for a newly launched missile to chase, if flares are still bright. */
  liveDecoy() {
    for (const d of this.decoys) if (d.life > FLARE_LIFE * 0.45) return d;
    return null;
  }

  isReady(id) {
    const def = BY_ID[id];
    return this.cooldown[id] <= 0 && this.game.boostEnergy >= def.boost && (!this.active || this.active.def.hold);
  }

  /** Key press: start a manoeuvre (hold manoeuvres start from update() while their key is held). */
  trigger(id) {
    const g = this.game;
    const def = BY_ID[id];
    if (!def || def.hold || g.mode !== 'playing' || g.isWarping) return false;
    if (this.active && !this.active.def.hold) return false; // one at a time (a weave can be interrupted)
    if (this.cooldown[id] > 0 || g.boostEnergy < def.boost) {
      this._deny(id);
      return false;
    }
    if (this.active) this._finish(true);
    g.boostEnergy -= def.boost;
    this._start(def);
    return true;
  }

  /** Leaving the combat zone: turn back to the centre. False if a manoeuvre is running (it finishes first). */
  startReturn() {
    const g = this.game;
    if (this.active && !this.active.def.hold) return false;
    if (this.active) this._finish(true);
    this._start(RETURN);
    const a = this.active;
    _to.copy(g.playerRoot.position).negate().normalize();
    const yaw = Math.atan2(-_to.x, -_to.z) - g.yaw;
    a.dyaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    // the short way round; when it is close to a full U-turn either way will do, so go the way you are steering
    if (Math.abs(a.dyaw) > 2.6 && Math.sign(a.dyaw) !== a.side) a.dyaw += a.side * TWO_PI;
    a.side = Math.sign(a.dyaw) || 1;
    a.yaw0 = g.yaw;
    a.pitch0 = g.pitch;
    a.pitch1 = Math.asin(THREE.MathUtils.clamp(_to.y, -0.96, 0.96));
    return true;
  }

  fireFlares() {
    const g = this.game;
    if (g.mode !== 'playing' || g.isWarping || this.flareCooldown > 0) return;
    if (this.flares <= 0) {
      this._deny('flare');
      return;
    }
    this.flares--;
    this.flareCooldown = FLARE_COOLDOWN;
    const p = g.playerRoot.position;
    const q = g.playerRoot.quaternion;
    _fwd.set(0, 0, -1).applyQuaternion(q);
    _right.set(1, 0, 0).applyQuaternion(q);
    _up.set(0, 1, 0).applyQuaternion(q);
    for (let k = 0; k < DECOYS_PER_FLARE; k++) {
      const d = this._decoyPool.pop() || { pos: new THREE.Vector3(), dir: new THREE.Vector3(), side: new THREE.Vector3(), fwdSpeed: 0, life: 0, emit: 0, smoke: 0, flash: 0 };
      // Fired out left-up, right-up and down at the ship's own speed. The sideways push settles quickly (they hang
      // about 8 units beside you) while the forward speed fades slowly, so in the chase view they stay in frame
      // and stay on screen for about 1.5 s at cruise (1 s at full boost). They used to leave at 85% of your speed
      // and brake hard, which put them behind the camera within half a second: easy to miss entirely.
      const lateral = k === 1 ? 0 : (k - 1) * 12;
      const vertical = k === 1 ? -5 : 5;
      d.pos.copy(p).addScaledVector(_fwd, -2);
      d.dir.copy(_fwd);
      d.fwdSpeed = g.speed;
      d.side
        .set(0, 0, 0)
        .addScaledVector(_right, lateral + (Math.random() - 0.5) * 3)
        .addScaledVector(_up, vertical + (Math.random() - 0.5) * 2.5);
      d.life = FLARE_LIFE;
      d.emit = 0;
      d.smoke = 0;
      d.flash = 0;
      this.decoys.push(d);
    }
    let decoyed = 0;
    for (const m of g.enemyMissiles) {
      m.decoy = this.decoys[this.decoys.length - 1 - (decoyed % DECOYS_PER_FLARE)];
      m.lost = false;
      decoyed++;
    }
    g.sound.playFlare();
    g.hud.showCallout(decoyed ? `FLARES — ${decoyed} MISSILE${decoyed > 1 ? 'S' : ''} DECOYED` : 'FLARES AWAY', 'good', 1.6);
  }

  update(dt) {
    const g = this.game;
    for (let k = 0; k < MANEUVERS.length; k++) {
      const id = MANEUVERS[k].id;
      if (this.cooldown[id] > 0) this.cooldown[id] = Math.max(0, this.cooldown[id] - dt);
    }
    if (this.flareCooldown > 0) this.flareCooldown = Math.max(0, this.flareCooldown - dt);
    if (this.denied && (this.denied.t -= dt) <= 0) this.denied = null;
    this.modelRoll = 0;
    this.speedTarget = null;
    this.boosting = false;

    // WEAVE runs while its key is held
    const weave = BY_ID.weave;
    const weaveHeld = g.keys.has('Digit6') || g.keys.has('Numpad6');
    if (weaveHeld && !this.active && this.cooldown.weave <= 0 && g.boostEnergy >= weave.boost) this._start(weave);

    const a = this.active;
    if (a) {
      a.t += dt;
      const def = a.def;
      const u = Math.min(1, a.t / def.dur);
      const e = ease(u);
      const pos = g.playerRoot.position;
      switch (def.id) {
        case 'roll':
          // the model spins a full turn; the ship slides sideways along its starting right vector
          this.modelRoll = a.side * TWO_PI * e;
          pos.addScaledVector(a.right, -a.side * 16 * (e - a.prevE));
          break;
        case 'break':
          g.yaw += a.side * (Math.PI / 2) * (e - a.prevE);
          this.modelRoll = a.side * 1.15 * Math.sin(Math.PI * u);
          this.speedTarget = g.boostSpeed;
          this.boosting = true;
          break;
        case 'return':
          // absolute angles, so held keys and the mouse cannot fight the turn or leave a kick behind
          g.yaw = a.yaw0 + a.dyaw * e;
          g.pitch = THREE.MathUtils.lerp(a.pitch0, a.pitch1, e);
          g.yawVel = 0;
          g.pitchVel = 0;
          this.modelRoll = a.side * 1.1 * Math.sin(Math.PI * u);
          this.speedTarget = g.cruiseSpeed;
          break;
        case 'splits': {
          // first a third of the time rolling inverted, then pulling "up" (towards the ground) through a half loop
          const e1 = ease(Math.min(1, u / 0.32));
          const e2 = ease(THREE.MathUtils.clamp((u - 0.32) / 0.68, 0, 1));
          _qa.setFromAxisAngle(_axisZ, a.side * Math.PI * e1);
          _qb.setFromAxisAngle(_axisX, Math.PI * e2);
          this.q.copy(this._q0).multiply(_qa).multiply(_qb);
          this.attitude = true;
          this.speedTarget = g.cruiseSpeed;
          break;
        }
        case 'loop':
          _qa.setFromAxisAngle(_axisX, TWO_PI * e);
          this.q.copy(this._q0).multiply(_qa);
          this.attitude = true;
          this.speedTarget = g.cruiseSpeed * 1.05;
          break;
        case 'cut':
          this.speedTarget = u < 0.4 ? 4 : g.boostSpeed;
          this.boosting = u >= 0.4;
          break;
        case 'weave': {
          if (!weaveHeld || g.boostEnergy <= 0) {
            this._finish(true);
            break;
          }
          g.boostEnergy = Math.max(0, g.boostEnergy - def.drain * dt);
          // sideways figure-of-eight slide around your heading (aiming is untouched)
          const w = 3.2;
          const q = g.playerRoot.quaternion;
          _right.set(1, 0, 0).applyQuaternion(q);
          _up.set(0, 1, 0).applyQuaternion(q);
          pos.addScaledVector(_right, 4.5 * w * Math.cos(w * a.t) * dt).addScaledVector(_up, 2.2 * 2 * w * Math.cos(2 * w * a.t) * dt);
          this.modelRoll = -0.55 * Math.cos(w * a.t);
          this.speedTarget = g.cruiseSpeed;
          break;
        }
      }
      a.prevE = e;
      if (this.active === a && u >= 1) this._finish(def !== RETURN);
    }

    this._updateDecoys(dt);
    this._updateHints(dt);
  }

  _start(def) {
    const g = this.game;
    const q = g.playerRoot.quaternion;
    this.active = { def, t: 0, prevE: 0, side: this._pickSide(), right: new THREE.Vector3(1, 0, 0).applyQuaternion(q) };
    this._q0.copy(q);
    this.q.copy(q);

    // Bolts already in flight close to you can be dodged too
    const p = g.playerRoot.position;
    const ev = this.evadeChance;
    for (const l of g.lasers) {
      if (!l.isPlayer && !l.harmless && l.pos.distanceToSquared(p) < 250 * 250 && Math.random() < ev) l.harmless = true;
    }
    // Missile locks
    let shaken = 0;
    if (def.missiles !== 'none') {
      for (const m of g.enemyMissiles) {
        if (m.lost || m.decoy) continue;
        if (def.missiles === 'all' || m.mesh.position.distanceToSquared(p) < 70 * 70) {
          m.lost = true;
          m.life = Math.min(m.life, 1.6);
          shaken++;
        }
      }
    }
    // TIEs on your tail overshoot
    let overshot = 0;
    if (def.overshoot > 0) {
      _fwd.set(0, 0, -1).applyQuaternion(q);
      for (const e of g.enemies) {
        if (e.kind || e.isLarge || e.empTriggered) continue;
        _to.copy(e.mesh.position).sub(p);
        const d = _to.length();
        if (d < 170 && _fwd.dot(_to) < -0.3 * d) {
          e.overshootTimer = def.overshoot;
          // exit heading: your heading, angled off towards the side of you it is already on
          _right.set(1, 0, 0).applyQuaternion(q);
          const side = _right.dot(_to) >= 0 ? 1 : -1;
          (e.overshootDir || (e.overshootDir = new THREE.Vector3())).copy(_fwd).addScaledVector(_right, 0.22 * side).normalize();
          if (e.tactic && e.tactic.type === 'tail') g._endTactic(e);
          overshot++;
        }
      }
    }
    g.sound.playManeuver(def.id);
    if (shaken) g.hud.showCallout(`${shaken > 1 ? `${shaken} MISSILES` : 'MISSILE'} SHAKEN`, 'good', 1.6);
    else if (overshot) g.hud.showCallout(overshot > 1 ? `${overshot} BANDITS OVERSHOOTING` : 'BANDIT OVERSHOOTING', 'good', 1.6);
  }

  /** Left (+1) or right (-1): the way you are steering, else away from the nearest threat, else alternating. */
  _pickSide() {
    const g = this.game;
    const steering = g._heldAxis('KeyA', 'ArrowLeft', 'KeyD', 'ArrowRight');
    if (steering) return steering;
    const p = g.playerRoot.position;
    let best = null;
    let bestD = 300 * 300;
    for (const m of g.enemyMissiles) {
      const d = m.mesh.position.distanceToSquared(p);
      if (d < bestD) (bestD = d), (best = m.mesh.position);
    }
    if (!best) {
      for (const e of g.enemies) {
        if (e.kind === 'turret') continue;
        const d = e.mesh.position.distanceToSquared(p);
        if (d < bestD) (bestD = d), (best = e.mesh.position);
      }
    }
    if (best) {
      _right.set(1, 0, 0).applyQuaternion(g.playerRoot.quaternion);
      return _to.copy(best).sub(p).dot(_right) > 0 ? 1 : -1; // threat on the right: go left
    }
    this._nextSide = -this._nextSide;
    return this._nextSide;
  }

  _finish(startCooldown) {
    const g = this.game;
    const a = this.active;
    this.active = null;
    if (this.attitude) {
      // hand the final orientation back to the game's yaw/pitch/roll angles
      _euler.setFromQuaternion(this.q, 'YXZ');
      const dyaw = Math.atan2(Math.sin(_euler.y - g.yaw), Math.cos(_euler.y - g.yaw));
      g.yaw += dyaw;
      g.pitch = THREE.MathUtils.clamp(_euler.x, -1.32, 1.32);
      g.roll = _euler.z;
      g.yawVel = 0;
      g.pitchVel = 0;
      this.attitude = false;
    }
    if (startCooldown && a) this.cooldown[a.def.id] = a.def.cooldown * g.diff.maneuverCooldown;
  }

  _deny(id) {
    this.denied = { id, t: 0.45 };
    this.game.sound.playManeuver('deny');
  }

  _updateDecoys(dt) {
    if (this.decoys.length === 0) return;
    const g = this.game;
    const fwdDrag = Math.exp(-FLARE_FWD_DRAG * dt);
    const sideDrag = Math.exp(-FLARE_SIDE_DRAG * dt);
    const rate = 34 * g.quality.fxScale;
    const smokeRate = 14 * g.quality.fxScale;
    for (let i = this.decoys.length - 1; i >= 0; i--) {
      const d = this.decoys[i];
      d.life -= dt;
      if (d.life <= 0) {
        this.decoys.splice(i, 1);
        this._decoyPool.push(d);
        continue;
      }
      d.pos.addScaledVector(d.dir, d.fwdSpeed * dt).addScaledVector(d.side, dt);
      d.fwdSpeed *= fwdDrag;
      d.side.multiplyScalar(sideDrag);
      d.emit += dt * rate;
      while (d.emit >= 1) {
        d.emit -= 1;
        g._spawnImpactSparks(d.pos, Math.random() < 0.5 ? 0xfff4d0 : 0xff9a3a, 1, 0.5, 7, 0.9);
      }
      d.smoke += dt * smokeRate;
      while (d.smoke >= 1) {
        d.smoke -= 1;
        g.vfx.spawnFlareSmoke(d.pos);
      }
      d.flash -= dt;
      if (d.flash <= 0) {
        d.flash = 0.12;
        // a hot core that pulses: bigger and more saturated than before, so it reads over bright skies too
        g.vfx.spawnFlash(d.pos, 0xffb24a, 2.6 * Math.min(1, d.life), 0.13);
      }
    }
  }

  _clearDecoys() {
    for (const d of this.decoys) this._decoyPool.push(d);
    this.decoys.length = 0;
  }

  /** Every quarter second: suggest the manoeuvre that answers the current threat (each hint at most every 8-10 s). */
  _updateHints(dt) {
    const g = this.game;
    this.hintCooldown.missile -= dt;
    this.hintCooldown.six -= dt;
    this._hintTimer -= dt;
    if (this._hintTimer > 0) return;
    this._hintTimer = 0.25;
    const p = g.playerRoot.position;

    if (this.hintCooldown.missile <= 0) {
      for (const m of g.enemyMissiles) {
        if (m.lost || m.decoy || m.mesh.position.distanceToSquared(p) > 160 * 160) continue;
        const opts = [];
        if (this.isReady('break')) opts.push('BREAK [2]');
        if (this.flares > 0) opts.push('FLARE [H]');
        if (opts.length < 2 && this.isReady('roll')) opts.push('ROLL [1]');
        if (opts.length) g.hud.showCallout(`MISSILE LOCK — ${opts.join(' • ')}`, 'danger', 2);
        this.hintCooldown.missile = 8;
        break;
      }
    }

    // a TIE sitting behind you, nose on you, for a second and a half
    _fwd.set(0, 0, -1).applyQuaternion(g.playerRoot.quaternion);
    let onSix = false;
    for (const e of g.enemies) {
      if (e.kind || e.isLarge || e.empTriggered || e.overshootTimer > 0) continue;
      _to.copy(e.mesh.position).sub(p);
      const d = _to.length();
      if (d < 140 && _fwd.dot(_to) < -0.6 * d) {
        onSix = true;
        break;
      }
    }
    this._sixTime = onSix ? this._sixTime + 0.25 : 0;
    if (this._sixTime >= 1.5 && this.hintCooldown.six <= 0) {
      const opts = [];
      if (this.isReady('loop')) opts.push('LOOP [4]');
      if (this.isReady('cut')) opts.push('CUT [5]');
      if (opts.length < 2 && this.isReady('break')) opts.push('BREAK [2]');
      if (opts.length) g.hud.showCallout(`BANDIT ON YOUR SIX — ${opts.join(' • ')}`, 'danger', 2);
      this.hintCooldown.six = 10;
    }
  }
}
