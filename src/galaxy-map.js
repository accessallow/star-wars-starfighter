/**
 * Galaxy map shown during a hyperspace jump.
 *
 * Two views of the same map, both built once when the jump ignites:
 *   - the SCANNER view: the tactical scanner (radar) turns into a small round galaxy map, with
 *     "FROM -> TO" and a "hold SPACE" hint underneath
 *   - the HOLOGRAM view: a large map with every sector named, which grows out of the scanner while the
 *     player holds SPACE (the rest of the HUD dims behind it) and shrinks back when SPACE is released
 * Every sector is a dot: grey not visited yet, cyan visited earlier this run, green the sector being left,
 * red (pulsing) the destination, with a flashing line for the jump and a dotted line for the earlier route.
 *
 * The from/to pair is not guessed: the environment draws the next sector one jump ahead (so its backdrop
 * can preload), and the game reads both at ignition (see StarfighterGame._igniteHyperspace).
 * All motion is CSS (opacity/transform transitions, keyframe flashes), so the map costs no per-frame work.
 * The galaxy picture is assets/galaxy-map.webp, rendered by tools/galaxy-map.html.
 */

/** Where each sector sits on the map, in % of the map's width/height, keyed by sector theme id. */
export const SECTOR_POSITIONS = {
  coruscant_city_lights: { x: 50, y: 44, short: 'CORUSCANT' },
  coruscant_upper_sky: { x: 55, y: 51, short: 'CORUSCANT SKYWAYS' },
  kuat_shipyard_eclipse: { x: 60, y: 36, short: 'KUAT' },
  kessel_maelstrom: { x: 74, y: 26, short: 'KESSEL' },
  endor_binary_orbit: { x: 86, y: 38, short: 'ENDOR' },
  dathomir_blood_nebula: { x: 60, y: 14, short: 'DATHOMIR' },
  shattered_planet_debris: { x: 37, y: 15, short: 'PERIDIA' },
  exegol_storm_nebula: { x: 10, y: 25, short: 'EXEGOL' },
  unknown_regions_ice: { x: 15, y: 43, short: 'UNKNOWN REGIONS' },
  mon_cala_reef: { x: 23, y: 59, short: 'MON CALA' },
  geonosis_ringed_sector: { x: 31, y: 71, short: 'GEONOSIS' },
  twin_tatoo_suns: { x: 40, y: 81, short: 'TATOOINE' },
  mustafar_volcanic_sky: { x: 54, y: 90, short: 'MUSTAFAR' },
  umbara_shadow_world: { x: 64, y: 67, short: 'UMBARA' },
  bespin_cloud_city_sky: { x: 75, y: 80, short: 'BESPIN' },
  kamino_tempest: { x: 84, y: 61, short: 'KAMINO' },
  scarif_shield_atoll_sky: { x: 92, y: 49, short: 'SCARIF' },
  hoth_aurora_twilight_sky: { x: 88, y: 88, short: 'HOTH' },
  // 360° panorama sectors (panorama-sectors.js)
  corellia_smog_ceiling: { x: 42, y: 36, short: 'CORELLIA' },
  corellia_hidden_base: { x: 35, y: 48, short: 'CORELLIA HIDEOUT' },
  jedha_orbital_cataclysm: { x: 47, y: 24, short: 'JEDHA' },
  kashyyyk_crown_of_giants: { x: 26, y: 32, short: 'KASHYYYK' },
  vandor_snow_peaks: { x: 82, y: 15, short: 'VANDOR' },
  mandalore_storm_front: { x: 70, y: 47, short: 'MANDALORE' },
  crait_red_dust: { x: 88, y: 72, short: 'CRAIT' },
  dagobah_over_the_mist: { x: 63, y: 78, short: 'DAGOBAH' },
  naboo_lake_country: { x: 47, y: 75, short: 'NABOO' },
  felucia_spore_skies: { x: 29, y: 87, short: 'FELUCIA' },
  starkiller_draining_sun: { x: 6, y: 70, short: 'STARKILLER' }
};

const IMAGE_URL = './assets/galaxy-map.webp';
const HOLO_ASPECT = 430 / 900; // height / width of the hologram

/** A sector's position, with a stable fallback for a theme that has none (e.g. one added later). */
function positionOf(theme) {
  const p = SECTOR_POSITIONS[theme.id];
  if (p) return p;
  let h = 0;
  for (const ch of theme.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { x: 12 + (h % 76), y: 12 + ((h >>> 8) % 76), short: theme.name.split(/\s+[—-]\s+|\s/)[0] };
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export class GalaxyMap {
  /** @param {HTMLElement} hudEl the #hud element (the hologram and its dimmer go inside it) */
  constructor(hudEl) {
    this.hudEl = hudEl;
    this.visible = false;
    this.expanded = false;
    const radarWrap = document.querySelector('.hud-radar-wrap');
    this.radarLabel = radarWrap ? radarWrap.querySelector('.radar-label') : null;

    // The galaxy pictures, frames and titles live in the page permanently, so the picture is decoded and laid
    // out once; a jump only swaps in the small dots, lines and labels (this.miniLayer / this.holoLayer), and
    // does it while the ship aligns, before ignition. (Measured: building everything at ignition dropped 2-3
    // frames; forcing the views onto their own layers with will-change made the first hologram cost 100-200 ms
    // of GPU raster, so neither is done.)
    const galaxyImg = () => `<img class="gmap-galaxy" src="${IMAGE_URL}" alt="" draggable="false">`;
    this.miniEl = document.createElement('div');
    this.miniEl.className = 'gmap-mini';
    this.miniEl.setAttribute('aria-hidden', 'true');
    this.miniEl.innerHTML = `${galaxyImg()}<div class="gmap-layer"></div><div class="gmap-mini-title">GALAXY MAP</div><div class="gmap-hint">HOLD <kbd>SPACE</kbd></div>`;
    this.miniLayer = this.miniEl.querySelector('.gmap-layer');
    this.captionEl = document.createElement('div');
    this.captionEl.className = 'gmap-caption';
    this.captionEl.setAttribute('aria-live', 'polite');
    if (radarWrap) radarWrap.append(this.miniEl, this.captionEl);

    this.dimEl = document.createElement('div');
    this.dimEl.className = 'gmap-dim';
    this.holoEl = document.createElement('div');
    this.holoEl.className = 'gmap-holo';
    this.holoEl.setAttribute('aria-hidden', 'true');
    this.holoEl.innerHTML =
      '<div class="gmap-holo-title"></div><div class="gmap-holo-frame">' +
      galaxyImg() +
      '<div class="gmap-layer"></div><i class="gmap-corner tl"></i><i class="gmap-corner tr"></i><i class="gmap-corner bl"></i><i class="gmap-corner br"></i></div>';
    this.holoTitle = this.holoEl.querySelector('.gmap-holo-title');
    this.holoLayer = this.holoEl.querySelector('.gmap-layer');
    hudEl.append(this.dimEl, this.holoEl);

    // Fetch and decode the galaxy picture now, so the first jump never waits for it
    const img = new Image();
    img.src = IMAGE_URL;
    if (img.decode) img.decode().catch(() => {});
  }

  /**
   * Builds both views for a jump (not shown yet: see reveal). Called while the ship aligns for the jump, so
   * the work is done before the jump's busiest moment.
   * @param {{id:string,name:string}[]} themes every sector
   * @param {string} fromId sector being left
   * @param {string} toId destination sector
   * @param {string[]} visitedIds sectors visited earlier this run, in order (the route)
   */
  build(themes, fromId, toId, visitedIds) {
    const byId = new Map(themes.map((t) => [t.id, t]));
    const from = byId.get(fromId);
    const to = byId.get(toId);
    if (!from || !to) return;
    // earlier route: visited sectors in order, ending where this jump starts
    const route = visitedIds.filter((id) => id !== toId && byId.has(id));
    if (route[route.length - 1] !== fromId) route.push(fromId);
    const charted = new Set(route).add(toId).size;

    this.miniLayer.innerHTML = this._mapHtml(themes, byId, from, to, route, { aspect: 1, pad: 0.17, dot: 0.72, labels: false });
    const fromShort = positionOf(from).short;
    const toShort = positionOf(to).short;
    this.captionEl.innerHTML =
      `<span class="gmap-route"><i class="gmap-pip from"></i>${esc(fromShort)}<b>&#8594;</b><i class="gmap-pip to"></i>${esc(toShort)}</span>`;
    this.captionEl.setAttribute('aria-label', `Hyperspace jump from ${from.name} to ${to.name}`);

    this.holoTitle.textContent = `GALAXY MAP · ${charted} / ${themes.length} SECTORS CHARTED`;
    this.holoLayer.innerHTML = this._mapHtml(themes, byId, from, to, route, { aspect: HOLO_ASPECT, pad: 0.05, dot: 1.05, labels: true });
    this.ready = true;
  }

  /** Shows the scanner view of the map built by show(). */
  reveal() {
    if (!this.ready) return;
    this.visible = true;
    this.setExpanded(false);
    this.hudEl.classList.add('gmap-on');
    if (this.radarLabel) this.radarLabel.style.visibility = 'hidden';
  }

  /** Hologram (true) or scanner view (false). */
  setExpanded(on) {
    on = Boolean(on) && this.visible;
    if (on === this.expanded) return;
    this.expanded = on;
    this.hudEl.classList.toggle('gmap-expanded', on);
  }

  hide() {
    clearTimeout(this._prewarmTimer);
    this.ready = false;
    this.visible = false;
    this.expanded = false;
    this.hudEl.classList.remove('gmap-on', 'gmap-expanded');
    if (this.radarLabel) this.radarLabel.style.visibility = '';
  }

  /**
   * Paints both views once while the menu is up (the HUD is then held at ~zero opacity under the menu, see
   * HudManager.prewarm), so the first jump doesn't pay for the first decode, layout and GPU upload.
   */
  prewarm(themes, ms = 900) {
    if (themes.length < 2) return;
    this.build(themes, themes[0].id, themes[1].id, [themes[0].id]);
    this.hudEl.classList.add('gmap-on', 'gmap-expanded');
    this._prewarmTimer = setTimeout(() => this.hide(), ms);
  }

  /**
   * One map: the galaxy picture, the earlier route, the flashing jump line, a dot per sector and (in the
   * hologram) names. Positions are % of the box; line lengths are % of its width, with the box's aspect
   * ratio folded into the angle, so the same markup works at any size.
   */
  _mapHtml(themes, byId, from, to, route, o) {
    const P = (t) => {
      const p = positionOf(t);
      return { x: (o.pad + (p.x / 100) * (1 - 2 * o.pad)) * 100, y: (o.pad + (p.y / 100) * (1 - 2 * o.pad)) * 100, short: p.short };
    };
    const line = (a, b, cls) => {
      const pa = P(a), pb = P(b);
      const dx = pb.x - pa.x;
      const dy = (pb.y - pa.y) * o.aspect; // in % of the width
      const len = Math.hypot(dx, dy);
      const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
      return `<i class="${cls}" style="left:${pa.x.toFixed(2)}%;top:${pa.y.toFixed(2)}%;width:${len.toFixed(2)}%;transform:rotate(${deg.toFixed(2)}deg)"></i>`;
    };
    let html = '';
    for (let i = 0; i + 1 < route.length; i++) {
      const a = byId.get(route[i]), b = byId.get(route[i + 1]);
      if (a && b && a !== b) html += line(a, b, 'gmap-trail');
    }
    if (from !== to) html += line(from, to, 'gmap-jump');
    const visited = new Set(route);
    const labels = [];
    for (const t of themes) {
      const p = P(t);
      const kind = t === from ? 'from' : t === to ? 'to' : visited.has(t.id) ? 'seen' : 'new';
      const size = (kind === 'from' || kind === 'to' ? 11 : kind === 'seen' ? 7 : 5) * o.dot;
      html += `<i class="gmap-dot ${kind}" style="left:${p.x.toFixed(2)}%;top:${p.y.toFixed(2)}%;width:${size.toFixed(1)}px;height:${size.toFixed(1)}px"></i>`;
      if (o.labels) {
        const ep = kind === 'from' || kind === 'to';
        labels.push({ p, kind, ep, text: ep ? `${kind === 'from' ? 'FROM' : 'TO'}  ${t.name}` : p.short });
      }
    }
    if (o.labels) html += this._placeLabels(labels, o.aspect);
    return html;
  }

  /**
   * Names for the hologram, placed so they don't overlap: the jump's two ends first, then the rest, each trying
   * right, left, above and below its dot (sizes estimated at the hologram's full 900 px width). A minor name
   * with no free spot is left out; its dot stays.
   */
  _placeLabels(labels, aspect) {
    const W = 900, H = W * aspect, placed = [];
    labels.sort((a, b) => Number(b.ep) - Number(a.ep));
    let html = '';
    for (const l of labels) {
      const fs = l.ep ? 11 : 10;
      const w = l.text.length * fs * 0.74 + 4, h = fs * 1.35;
      const x = (l.p.x / 100) * W, y = (l.p.y / 100) * H;
      const spots = [
        ['', x + 9, y - h / 2],
        ['left', x - 9 - w, y - h / 2],
        ['above', x - w / 2, y - 7 - h],
        ['below', x - w / 2, y + 7]
      ];
      const fit = spots.find(([, lx, ly]) => lx >= 2 && lx + w <= W - 2 && ly >= 2 && ly + h <= H - 2 &&
        !placed.some((r) => lx < r.x + r.w && lx + w > r.x && ly < r.y + r.h && ly + h > r.y));
      if (!fit) continue;
      placed.push({ x: fit[1], y: fit[2], w, h });
      html += `<span class="gmap-label ${l.kind}${fit[0] ? ' ' + fit[0] : ''}" style="left:${l.p.x.toFixed(2)}%;top:${l.p.y.toFixed(2)}%">${esc(l.text)}</span>`;
    }
    return html;
  }
}
