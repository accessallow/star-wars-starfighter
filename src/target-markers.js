/**
 * The markers over the ships in the 3D view: a thin health bar and a short name on every ship, gold corners on the one
 * in focus, a small ring where to aim, and arrows at the screen edge for ships out of view.
 *
 * Nothing is drawn across a ship itself. Fighters carry their bar below them. Big ships (the Rebel ships and the
 * gunboat) carry it above the hull, clear of the X-Wing, which fills the space below the middle of the screen.
 *
 * They are ordinary page elements, reused from ship to ship, and touched only when something on them changed.
 */
import * as THREE from 'three';

const EDGE = 62; // px; a ship nearer the screen edge than this gets an arrow instead
const TEXT_MS = 100; // how often distances are rewritten, and which names fit is decided
const HIT_MS = 400; // how long a bar stays bright after a hit
const TURRET_HALF = 11; // half the side of the gold corners round a turret
const MAX_LIFT = 75; // how far a big ship's bar may move up to clear other markers
const SHORT = { fighter: 'FTR', interceptor: 'INT', bomber: 'BMR', vader: 'VADER', transport: 'TRANSPORT', cruiser: 'CRUISER', gunboat: 'GUNBOAT', turret: 'TURRET' };
/** Bar width as a share of the hull's width on screen, then the shortest and longest it gets (px). */
const BIG = { transport: [0.62, 56, 150], cruiser: [0.62, 56, 150], gunboat: [0.31, 38, 72] };

const { clamp } = THREE.MathUtils;
const DIRECTIONS = [];
for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) DIRECTIONS.push(new THREE.Vector3(x, y, z).normalize());

/** A few points on the outside of a hull, in the ship's own space: enough to find its outline on screen. */
function hullPoints(root) {
  const best = DIRECTIONS.map(() => ({ d: -Infinity, p: new THREE.Vector3() }));
  const p = new THREE.Vector3(), toShip = new THREE.Matrix4(), local = new THREE.Matrix4();
  root.updateWorldMatrix(true, true);
  toShip.copy(root.matrixWorld).invert();
  root.traverse((o) => {
    if (!o.isMesh || o.material.transparent) return; // engine glows are not part of the hull
    const at = o.geometry.attributes.position, step = Math.max(1, Math.floor(at.count / 1500));
    local.multiplyMatrices(toShip, o.matrixWorld);
    for (let i = 0; i < at.count; i += step) {
      p.fromBufferAttribute(at, i).applyMatrix4(local);
      for (let k = 0; k < best.length; k++) {
        const d = p.dot(DIRECTIONS[k]);
        if (d > best[k].d) {
          best[k].d = d;
          best[k].p.copy(p);
        }
      }
    }
  });
  return best.filter((b) => b.d > -Infinity).map((b) => b.p);
}

const div = (className, parent) => {
  const el = document.createElement('div');
  el.className = className;
  parent.appendChild(el);
  return el;
};

export class TargetMarkers {
  /** @param {HTMLElement} root the layer the markers live in @param {HTMLElement[]} panels HUD panels names must not cover */
  constructor(root, panels) {
    this.root = root;
    this._free = [];
    this._live = [];
    this._arrows = [];
    this._big = [];
    this._names = [];
    this._frame = 0;
    this._turn = 0;
    this._last = 0;
    this._textAt = 0;
    this._v = new THREE.Vector3();
    this._m = new THREE.Matrix4();
    this._pip = div('lead-pip', root);
    this._pip.style.display = 'none';
    this._pipOn = false;
    this._corners = { el: div('target-corners', root), on: true, x: NaN, y: NaN, w: -1, h: -1, size: 0 };
    this._show(this._corners, false);
    // Where the panels are is read only after the browser has laid them out again, never in the middle of a frame
    this._panels = panels.map((el) => ({ el, x0: 0, y0: 0, x1: 0, y1: 0 }));
    const read = () => {
      for (const p of this._panels) {
        const r = p.el.getBoundingClientRect();
        [p.x0, p.y0, p.x1, p.y1] = [r.left, r.top, r.right, r.bottom];
      }
    };
    const size = () => { // asking for the window size in the middle of a frame can force an extra layout
      this.width = window.innerWidth;
      this.height = window.innerHeight;
    };
    size();
    window.addEventListener('resize', size);
    const watch = new ResizeObserver(read);
    for (const p of this._panels) watch.observe(p.el);
    watch.observe(root);
  }

  /**
   * Once per frame. Returns true if the ship in focus has its marker on screen (it then also shows the lock state).
   * @param {object} cockpit the cockpit while its view is open: ships behind its dashboard or nose get no marker
   */
  update(enemies, friendlies, target, lockProgress, leadWorldPos, camera, cockpit) {
    const now = performance.now(), h = this.height;
    const dt = Math.min(0.1, (now - this._last) / 1000), textTurn = now - this._textAt >= TEXT_MS;
    this._last = now;
    if (textTurn) this._textAt = now;
    this._frame++;
    this._big.length = 0;
    // the camera moved this frame, and Three.js would only notice when it draws: markers would trail by a frame
    camera.updateMatrixWorld();
    this._zoom = camera.projectionMatrix.elements[5] * h * 0.5;
    this._view = camera;

    let arrows = 0;
    for (let n = 0; n < enemies.length + friendlies.length; n++) {
      const ship = n < enemies.length ? enemies[n] : friendlies[n - enemies.length];
      if (ship.empTriggered) continue;
      if (!this._place(ship, ship === target, camera, cockpit)) this._arrow(arrows++, ship);
    }
    for (let i = arrows; i < this._arrows.length; i++) this._show(this._arrows[i], false);
    for (let i = this._live.length - 1; i >= 0; i--) {
      const m = this._live[i];
      if (m.frame === this._frame) continue;
      this._show(m, false);
      m.ship._marker = null;
      m.ship = null;
      this._free.push(m);
      this._live[i] = this._live[this._live.length - 1];
      this._live.pop();
    }

    for (const m of this._big) this._lift(m, dt);
    if (textTurn) this._chooseNames();
    let focus = null;
    for (const m of this._live) {
      if (m.focus) focus = m;
      this._draw(m, now, lockProgress);
    }
    this._drawCorners(focus);
    this._drawPip(target && !target.empTriggered ? leadWorldPos : null, camera);
    return focus !== null;
  }

  _show(node, on) {
    if (node.on === on) return;
    node.on = on;
    node.el.style.display = on ? '' : 'none';
  }

  _new() {
    const el = div('target-marker', this.root), bar = div('target-bar', el);
    return { el, bar, name: div('target-name', el), state: div('target-state', el), on: true };
  }

  /** The marker that belongs to this ship. It keeps the same one while on screen, so its fades never jump to another ship. */
  _marker(ship) {
    let m = ship._marker;
    if (!m) {
      m = ship._marker = this._free.pop() || this._new();
      Object.assign(m, { ship, look: -1, tx: NaN, ty: NaN, wide: -1, pct: -1, hp: ship.hp, hitAt: -1e9, named: null, wants: 0, textAt: 0, dist: -1, text: '', stateText: '', lift: 0 });
      this._live.push(m);
    }
    m.frame = this._frame;
    this._show(m, true);
    return m;
  }

  /** Works out where a ship's marker goes; false if the ship is out of view and needs an arrow. */
  _place(ship, focus, camera, cockpit) {
    const v = this._v.copy(ship.mesh.position).project(camera), { width: w, height: h } = this;
    const behind = v.z > 1, nx = v.x, ny = v.y;
    let x = (nx * 0.5 + 0.5) * w, y = (-ny * 0.5 + 0.5) * h;
    if (behind) {
      x = w - x;
      y = h - y;
    }
    this._sx = x;
    this._sy = y;
    const spec = BIG[ship.kind];
    if (spec) {
      if (!this._outline(ship)) return false;
    } else if (behind || x < EDGE || x > w - EDGE || y < EDGE || y > h - EDGE) return false;
    if (cockpit?.hides(nx, ny)) return true; // the ship itself cannot be seen, and the cockpit's scanner shows it

    const m = this._marker(ship), dist = camera.position.distanceTo(ship.mesh.position);
    m.focus = focus;
    m.big = Boolean(spec);
    m.dot = ship.kind === 'turret' && !focus;
    m.now = Math.round(dist);
    m.x = x;
    m.y = y;
    if (spec) {
      const o = this._out;
      [m.x0, m.y0, m.x1, m.y1] = [o.x0, o.y0, o.x1, o.y1];
      m.width = clamp((o.x1 - o.x0) * spec[0], spec[1], spec[2]);
      m.cx = clamp((Math.max(20, o.x0) + Math.min(w - 20, o.x1)) / 2, 90, w - 90);
      m.top = Math.max(26, o.y0 - (focus ? 15 : 11));
      this._big.push(m);
      return true;
    }
    const half = ship.kind === 'turret' ? TURRET_HALF : clamp(((ship.hitRadius * this._zoom) / dist) * (ship.variant === 'vader' ? 0.74 : 0.84), 11, 90) + 3;
    m.half = half;
    m.x0 = x - half;
    m.x1 = x + half;
    m.y0 = y - half;
    m.y1 = y + half;
    m.width = ship.kind === 'turret' ? 34 : clamp(half * 1.5, focus ? 34 : 22, 56);
    m.cx = x;
    m.top = m.dot ? y : y + half * (focus ? 1 : 0.86) + 3;
    return true;
  }

  /** A big ship's outline on screen, into this._out; false if none of it is in view. */
  _outline(ship) {
    const o = (this._out ||= { x0: 0, y0: 0, x1: 0, y1: 0 }), v = this._v, { width: w, height: h, _view: camera } = this;
    const points = (ship._hull ||= hullPoints(ship.mesh));
    ship.mesh.updateMatrix(); // it stands directly in the scene, so this is also its place in the world
    this._m.multiplyMatrices(camera.matrixWorldInverse, ship.mesh.matrix);
    o.x0 = o.y0 = Infinity;
    o.x1 = o.y1 = -Infinity;
    for (const p of points) {
      v.copy(p).applyMatrix4(this._m);
      if (v.z > -0.5) continue; // beside or behind the camera
      v.applyMatrix4(camera.projectionMatrix);
      const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
      if (x < o.x0) o.x0 = x;
      if (x > o.x1) o.x1 = x;
      if (y < o.y0) o.y0 = y;
      if (y > o.y1) o.y1 = y;
    }
    return o.x1 > EDGE && o.x0 < w - EDGE && o.y1 > EDGE && o.y0 < h - EDGE;
  }

  /** Slides a big ship's bar up while another ship's marker would sit on it, and back down afterwards. */
  _lift(m, dt) {
    let top = m.top;
    for (let again = true; again;) {
      again = false;
      for (const o of this._live) {
        if (o.big) continue;
        const reach = (o.focus ? 48 : 24) + Math.max(m.width / 2, 40), above = o.y0 - (o.focus ? 6 : 0) - 12;
        if (Math.abs(o.cx - m.cx) < reach && above < top && top - 16 < o.top + (o.focus ? 32 : 17) && top + 8 > above + 12 && m.top - above < MAX_LIFT) {
          top = above;
          again = true;
        }
      }
    }
    m.lift += (m.top - top - m.lift) * (1 - Math.exp(-10 * dt));
    m.top = Math.max(26, m.top - m.lift);
  }

  /** Names give way to nearer ships, to other names and to the HUD's own text; the bars always stay. */
  _chooseNames() {
    const list = this._names, taken = (this._taken ||= []);
    list.length = taken.length = 0;
    for (const m of this._live) {
      if (m.dot) continue;
      if (m.big) taken.push(m.cx - m.width / 2, m.top - 2, m.cx + m.width / 2, m.top + 7);
      else if (m.ship.kind !== 'turret') taken.push(m.x - m.half * 0.8, m.y - m.half * 0.8, m.x + m.half * 0.8, m.y + m.half * 0.8);
      m.rank = m.focus ? -2e6 : m.big ? -1e6 : m.now - (m.named ? 25 : 0);
      list.push(m);
    }
    for (const p of this._panels) if (p.x1 > p.x0) taken.push(p.x0, p.y0, p.x1, p.y1);
    list.sort((a, b) => a.rank - b.rank);
    for (const m of list) {
      const always = m.focus || m.big, half = always ? 66 : 27 + (m.ship.elite ? 18 : 0);
      const y0 = m.big ? m.top - (m.focus ? 28 : 16) : m.top + 5, y1 = m.big ? m.top - 3 : m.top + (m.focus ? 32 : 17);
      let fits = true;
      for (let i = 0; fits && !always && i < taken.length; i += 4) fits = !(m.cx - half < taken[i + 2] && taken[i] < m.cx + half && y0 < taken[i + 3] && taken[i + 1] < y1);
      // a name must fit (or not) twice in a row before it changes, so names never flicker
      m.wants = fits === m.named ? 0 : m.wants + 1;
      if (always || m.wants >= 2 || m.named === null) {
        if (m.named !== fits) m.name.style.opacity = fits ? '' : '0';
        m.named = fits;
        m.wants = 0;
      }
      if (m.named) taken.push(m.cx - half, y0, m.cx + half, y1);
    }
  }

  /** Writes a marker's changes to the page. */
  _draw(m, now, lockProgress) {
    const { ship } = m, bright = !m.dot && now - (ship.hp < m.hp ? (m.hitAt = now) : m.hitAt) < HIT_MS;
    m.hp = ship.hp;
    const wording = (m.dot ? 1 : 0) | (m.focus ? 2 : 0) | (ship.shielded ? 4 : 0), look = wording | (bright ? 8 : 0);
    if (look !== m.look) {
      if (m.look < 0 || (m.look & 7) !== wording) m.dist = -1; // the name reads differently now
      m.look = look;
      const kind = m.big ? (ship.kind === 'gunboat' ? ' big boss' : ' big friendly') : ship.variant === 'vader' ? ' boss' : '';
      m.el.className = `target-marker${kind}${m.dot ? ' dot' : ''}${m.focus ? ' focus' : ''}${ship.shielded ? ' shielded' : ''}${bright ? ' hit' : ''}`;
    }
    const tx = Math.round(m.cx * 10), ty = Math.round(m.top * 10);
    if (tx !== m.tx || ty !== m.ty) {
      m.tx = tx;
      m.ty = ty;
      m.el.style.transform = `translate3d(${tx / 10}px, ${ty / 10}px, 0)`;
    }
    if (m.dot) return;
    const wide = Math.round(m.width / 2) * 2;
    if (Math.abs(wide - m.wide) >= 4) { // in steps: a new width means a new layout
      m.wide = wide;
      m.bar.style.width = `${wide}px`;
      m.bar.style.marginLeft = `${-wide / 2}px`;
    }
    const pct = Math.round(clamp(ship.hp / ship.maxHp, 0, 1) * 100);
    if (pct !== m.pct) {
      m.pct = pct;
      m.bar.style.backgroundSize = `${pct}% 100%, 100% 100%`;
    }
    if (m.dist < 0 || (now - m.textAt >= TEXT_MS && (m.dist !== m.now || ship.shielded))) {
      m.textAt = m.dist < 0 ? now - (this._turn = (this._turn + 17) % TEXT_MS) : now; // each ship has its own turn, so the work is spread out
      m.dist = m.now;
      let text = `${m.focus && !m.big && ship.kind !== 'turret' ? ship.label : (ship.elite ? 'ELITE ' : '') + SHORT[ship.kind || ship.variant]} ${m.now}${m.focus || m.big ? 'm' : ''}`;
      if (ship.shielded) text += `  SHIELD: ${ship.turrets.length} TURRET${ship.turrets.length === 1 ? '' : 'S'}`;
      if (text !== m.text) m.name.textContent = m.text = text;
    }
    if (m.focus) {
      const text = lockProgress >= 1 ? 'LOCKED' : lockProgress > 0.15 ? `ACQUIRING ${Math.round(lockProgress * 100)}%` : 'HOLD Z TO FOCUS';
      if (text !== m.stateText) m.state.textContent = m.stateText = text;
    }
  }

  /** The gold corners: one element round the ship in focus, with a picture of corners as its border. */
  _drawCorners(m) {
    const c = this._corners;
    this._show(c, m !== null);
    if (!m) return;
    const x = Math.round(m.x0 * 10), y = Math.round(m.y0 * 10), w = Math.round((m.x1 - m.x0) / 2) * 2, h = Math.round((m.y1 - m.y0) / 2) * 2;
    if (c.x !== x || c.y !== y) {
      c.x = x;
      c.y = y;
      c.el.style.transform = `translate3d(${x / 10}px, ${y / 10}px, 0)`;
    }
    if (c.w === w && c.h === h) return;
    c.w = w;
    c.h = h;
    c.el.style.width = `${w}px`;
    c.el.style.height = `${h}px`;
    const size = Math.round(clamp(Math.min(w, h) * 0.3, 7, 14)); // small ships get small corners, so the sides stay open
    if (c.size !== size) c.el.style.borderImageWidth = `${(c.size = size)}px`;
  }

  /** The ring to aim at. */
  _drawPip(at, camera) {
    let on = false;
    if (at) {
      const v = this._v.copy(at).project(camera), x = (v.x * 0.5 + 0.5) * this.width, y = (-v.y * 0.5 + 0.5) * this.height;
      on = v.z <= 1 && x >= EDGE && x <= this.width - EDGE && y >= EDGE && y <= this.height - EDGE;
      if (on) this._pip.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
    }
    if (on === this._pipOn) return;
    this._pipOn = on;
    this._pip.style.display = on ? '' : 'none';
  }

  /** An arrow at the screen edge towards the ship last looked at by _place. */
  _arrow(i, ship) {
    const a = (this._arrows[i] ||= { el: div('offscreen-arrow', this.root), on: true, friend: false, x: NaN, y: NaN, turn: NaN });
    this._show(a, true);
    const friend = ship.kind === 'transport' || ship.kind === 'cruiser';
    if (a.friend !== friend) {
      a.friend = friend;
      a.el.classList.toggle('friendly', friend);
    }
    const cx = this.width / 2, cy = this.height / 2, angle = Math.atan2(this._sy - cy, this._sx - cx);
    const x = Math.round((cx + Math.cos(angle) * (cx - EDGE) - 8) * 10), y = Math.round((cy + Math.sin(angle) * (cy - EDGE) - 7) * 10);
    const turn = Math.round((angle + Math.PI / 2) * 1000);
    if (a.x === x && a.y === y && a.turn === turn) return;
    a.x = x;
    a.y = y;
    a.turn = turn;
    a.el.style.transform = `translate3d(${x / 10}px, ${y / 10}px, 0) rotate(${turn / 1000}rad)`;
  }
}
