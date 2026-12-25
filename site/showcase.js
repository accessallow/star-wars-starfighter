// Rogue Starfighter showcase: starfield, hyperspace jump into the game, reels, atlas, gallery, lightbox.
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- starfield with a hyperspace "punch it" mode ---------- */
const canvas = document.getElementById('stars');
const ctx = canvas.getContext('2d');
let W = 0, H = 0, DPR = 1;
let stars = [];
let warp = 0, warpTarget = 0;
let scrollV = 0, lastScroll = scrollY;

function resize() {
  DPR = Math.min(devicePixelRatio || 1, 1.5);
  W = canvas.width = innerWidth * DPR;
  H = canvas.height = innerHeight * DPR;
  const count = Math.round(Math.min(420, (innerWidth * innerHeight) / 4200));
  stars = Array.from({ length: count }, () => newStar(true));
}
function newStar(anyDepth) {
  return { x: (Math.random() - 0.5) * 2, y: (Math.random() - 0.5) * 2, z: anyDepth ? Math.random() : 1, pz: 0, hue: Math.random() < 0.15 ? 40 : 205 };
}
function frame() {
  const dt = 1 / 60;
  warp += (warpTarget - warp) * 0.06;
  scrollV *= 0.9;
  const speed = 0.02 + warp * 0.9 + Math.min(0.25, Math.abs(scrollV) * 0.0006);
  ctx.fillStyle = `rgba(3,5,11,${0.55 - warp * 0.4})`;
  ctx.fillRect(0, 0, W, H);
  const cx = W / 2, cy = H / 2, f = Math.max(W, H) * 0.5;
  for (const s of stars) {
    s.pz = s.z;
    s.z -= speed * dt * (0.4 + (1 - s.z));
    if (s.z <= 0.02) { Object.assign(s, newStar(false)); s.pz = s.z; continue; }
    const x = cx + (s.x / s.z) * f * 0.5, y = cy + (s.y / s.z) * f * 0.5;
    const px = cx + (s.x / s.pz) * f * 0.5, py = cy + (s.y / s.pz) * f * 0.5;
    if (x < 0 || x > W || y < 0 || y > H) { Object.assign(s, newStar(false)); continue; }
    const a = Math.min(1, (1 - s.z) * 1.4);
    ctx.strokeStyle = `hsla(${s.hue}, 90%, ${75 + warp * 20}%, ${a})`;
    ctx.lineWidth = Math.max(0.6, (1 - s.z) * 2.2) * DPR;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x + 0.1, y + 0.1); ctx.stroke();
  }
  requestAnimationFrame(frame);
}
addEventListener('resize', resize);
addEventListener('scroll', () => { scrollV += scrollY - lastScroll; lastScroll = scrollY; }, { passive: true });
resize();
if (!reduceMotion) requestAnimationFrame(frame);
else { ctx.fillStyle = '#03050b'; ctx.fillRect(0, 0, W, H); }

/* ---------- "Launch" links: jump to hyperspace, then load the game ---------- */
const flash = document.createElement('div');
flash.className = 'jump-flash';
document.body.appendChild(flash);
for (const a of document.querySelectorAll('a[data-launch]')) {
  a.addEventListener('mouseenter', () => { warpTarget = 0.12; });
  a.addEventListener('mouseleave', () => { warpTarget = 0; });
  a.addEventListener('click', (e) => {
    if (reduceMotion || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    warpTarget = 1.6;
    document.body.classList.add('jumping');
    setTimeout(() => { location.href = a.href; }, 1250);
  });
}
// Coming back with the Back button restores this page from the cache: undo the jump.
addEventListener('pageshow', () => { document.body.classList.remove('jumping'); warpTarget = 0; });

/* ---------- nav background once scrolled ---------- */
const nav = document.querySelector('.nav');
const onScroll = () => nav.classList.toggle('scrolled', scrollY > 40);
addEventListener('scroll', onScroll, { passive: true });
onScroll();

/* ---------- hero slideshow ---------- */
const slides = [...document.querySelectorAll('.hero-slides img')];
let slide = 0;
if (slides.length) {
  slides[0].classList.add('on');
  if (!reduceMotion) setInterval(() => {
    slides[slide].classList.remove('on');
    slide = (slide + 1) % slides.length;
    slides[slide].classList.add('on');
  }, 6000);
}

/* ---------- reveal on scroll + stat counters ---------- */
const revealer = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    e.target.classList.add('in');
    revealer.unobserve(e.target);
    for (const b of e.target.querySelectorAll('[data-count]')) countUp(b);
  }
}, { threshold: 0, rootMargin: '0px 0px -12% 0px' });
document.querySelectorAll('.reveal').forEach((el) => revealer.observe(el));
function countUp(el) {
  const end = +el.dataset.count, suffix = el.dataset.suffix || '';
  if (reduceMotion) { el.textContent = end + suffix; return; }
  const t0 = performance.now();
  const tick = (t) => {
    const k = Math.min(1, (t - t0) / 1400);
    el.textContent = Math.round(end * (1 - Math.pow(1 - k, 3))) + suffix;
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* ---------- gameplay reels: animate only while on screen ---------- */
const reelObs = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const img = e.target;
    const want = e.isIntersecting ? img.dataset.anim : img.dataset.poster;
    if (!img.src.endsWith(want)) img.src = want;
  }
}, { rootMargin: '200px 0px' });
document.querySelectorAll('img[data-anim]').forEach((img) => { if (!reduceMotion) reelObs.observe(img); });

/* ---------- opening crawl, driven by scroll ---------- */
const crawlSec = document.querySelector('.crawl-sec');
const crawl = document.querySelector('.crawl');
function updateCrawl() {
  if (!crawlSec || reduceMotion) return;
  const r = crawlSec.getBoundingClientRect();
  const p = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)));
  crawl.style.setProperty('--crawl', `${-p * (crawl.offsetHeight + innerHeight * 0.5)}px`);
}
addEventListener('scroll', updateCrawl, { passive: true });
updateCrawl();

/* ---------- star destroyer fleet drifting with scroll ---------- */
const fleet = document.querySelector('.fleet');
if (fleet && !reduceMotion) addEventListener('scroll', () => {
  const r = fleet.parentElement.getBoundingClientRect();
  fleet.style.setProperty('--fleet', `${(r.top / innerHeight) * 120}px`);
}, { passive: true });

/* ---------- sector atlas (the game's own backdrops) ---------- */
// [id, name, kind]: kind 1 = atmospheric sky, 'pano' = full-360° painting (card: a crop of its hero view made by
// tools/publish/pano-thumbs.mjs; lightbox: the whole panorama strip)
const SECTORS = [
  ['kessel_maelstrom', 'Kessel Maelstrom'], ['endor_binary_orbit', 'Endor Binary Orbit'],
  ['geonosis_ringed_sector', 'Geonosis Ringed Sector'], ['exegol_storm_nebula', 'Exegol Storm Nebula'],
  ['kuat_shipyard_eclipse', 'Kuat Orbital Shipyard'], ['twin_tatoo_suns', 'Tatooine Binary Suns'],
  ['kamino_tempest', 'Kamino Tempest Orbit'], ['coruscant_city_lights', 'Coruscant Core Orbit'],
  ['dathomir_blood_nebula', 'Dathomir Blood Nebula'], ['unknown_regions_ice', 'Unknown Regions Ice Belt'],
  ['shattered_planet_debris', 'Peridia Shattered World'], ['mon_cala_reef', 'Mon Cala Reef Orbit'],
  ['umbara_shadow_world', 'Umbara Shadow Sector'],
  ['bespin_cloud_city_sky', 'Bespin — Cloud City Sunset', 1], ['coruscant_upper_sky', 'Coruscant — Upper Skyways Dusk', 1],
  ['scarif_shield_atoll_sky', 'Scarif — Shield Gate Sky', 1], ['hoth_aurora_twilight_sky', 'Hoth — Polar Aurora Sky', 1],
  ['mustafar_volcanic_sky', 'Mustafar — Volcanic Spire Sky', 1],
  ['naboo_lake_country', 'Naboo — Theed above Lake Country', 'pano'], ['felucia_spore_skies', 'Felucia — Spore Skies', 'pano'],
  ['kashyyyk_crown_of_giants', 'Kashyyyk — Crown of the Giants', 'pano'], ['dagobah_over_the_mist', 'Dagobah — Over the Mist', 'pano'],
  ['mandalore_storm_front', 'Mandalore — Above the Storm Front', 'pano'], ['crait_red_dust', 'Crait — Red Dust Stratosphere', 'pano'],
  ['vandor_snow_peaks', 'Vandor — Above the Snow Peaks', 'pano'], ['corellia_smog_ceiling', 'Corellia — Above the Smog Ceiling', 'pano'],
  ['corellia_hidden_base', 'Corellia — Hidden Base', 'pano'], ['jedha_orbital_cataclysm', 'Jedha — Orbital Cataclysm', 'pano'],
  ['starkiller_draining_sun', 'Starkiller Base — Draining the Sun', 'pano']
];
const KIND_LABEL = { space: 'Deep space', atmo: 'Atmospheric sky', pano: 'Full 360° world' };
const atlas = document.getElementById('atlas');
const lightboxItems = { atlas: [], gallery: [] };
SECTORS.forEach(([id, name, k], i) => {
  const kind = k === 'pano' ? 'pano' : k ? 'atmo' : 'space';
  const pano = kind === 'pano';
  const thumb = pano ? `site/media/pano-${id}.webp` : `assets/backgrounds/${id}.jpg`;
  const b = document.createElement('button');
  b.className = `sector ${kind}`;
  b.dataset.kind = kind;
  b.type = 'button';
  b.innerHTML = `<img src="${thumb}" alt="${name} backdrop" loading="lazy" decoding="async" width="${pano ? 640 : 1344}" height="${pano ? 360 : 756}">
    <span class="cap"><i>${KIND_LABEL[kind]}</i><b>${name}</b></span>`;
  b.addEventListener('click', () => openLightbox('atlas', i));
  atlas.appendChild(b);
  lightboxItems.atlas.push({ src: pano ? `assets/panoramas/${id}.jpg` : `assets/backgrounds/${id}.jpg`, cap: pano ? `${name} · the whole 360° panorama` : name });
});
document.querySelectorAll('.atlas-filter button').forEach((btn) => btn.addEventListener('click', () => {
  document.querySelectorAll('.atlas-filter button').forEach((o) => o.setAttribute('aria-pressed', String(o === btn)));
  const f = btn.dataset.filter;
  atlas.querySelectorAll('.sector').forEach((s) => s.classList.toggle('hide', f !== 'all' && s.dataset.kind !== f));
}));

/* ---------- flight-log gallery ---------- */
document.querySelectorAll('.gallery button').forEach((b, i) => {
  const img = b.querySelector('img');
  lightboxItems.gallery.push({ src: img.currentSrc || img.src, cap: img.alt });
  b.addEventListener('click', () => openLightbox('gallery', i));
});

/* ---------- lightbox ---------- */
const lb = document.querySelector('.lightbox');
const lbImg = lb.querySelector('img'), lbCap = lb.querySelector('figcaption');
let lbSet = 'gallery', lbIdx = 0, lbReturn = null;
function showLightbox() {
  const it = lightboxItems[lbSet][lbIdx];
  lbImg.src = it.src; lbImg.alt = it.cap; lbCap.textContent = it.cap;
}
function openLightbox(set, i) {
  lbSet = set; lbIdx = i; lbReturn = document.activeElement;
  showLightbox();
  lb.classList.add('open'); lb.setAttribute('aria-hidden', 'false');
  lb.querySelector('.close').focus();
}
function closeLightbox() {
  lb.classList.remove('open'); lb.setAttribute('aria-hidden', 'true');
  if (lbReturn) lbReturn.focus();
}
const stepLightbox = (d) => { const n = lightboxItems[lbSet].length; lbIdx = (lbIdx + d + n) % n; showLightbox(); };
lb.querySelector('.close').addEventListener('click', closeLightbox);
lb.querySelector('.prev').addEventListener('click', () => stepLightbox(-1));
lb.querySelector('.next').addEventListener('click', () => stepLightbox(1));
lb.addEventListener('click', (e) => { if (e.target === lb) closeLightbox(); });
addEventListener('keydown', (e) => {
  if (!lb.classList.contains('open')) return;
  if (e.key === 'Escape') closeLightbox();
  if (e.key === 'ArrowLeft') stepLightbox(-1);
  if (e.key === 'ArrowRight') stepLightbox(1);
});
