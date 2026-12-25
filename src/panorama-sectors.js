/**
 * 360° panorama stages. Each backdrop is one 4:1 painting (about 4096×1024) wrapped around the player as a
 * cylinder: its width is the full circle of the horizon and its height is 45° above to 45° below eye level.
 * The backdrop shader extends it past those edges itself (src/models.js, createBackdropDome, render mode 1).
 *
 * The game flies these alongside the 16:9 sectors (environment.js appends them to SECTOR_THEMES as
 * GAME_SECTORS); each has a warp-map position in galaxy-map.js (SECTOR_POSITIONS). A new stage needs both,
 * and is worth vetting in the World Simulator first (buildSpaceEnvironment's extraThemes option registers
 * extra stages without adding them to the game).
 *
 * Fields beyond the usual SECTOR_THEMES ones:
 *   panorama   true: wrap the image 360° (render mode 1) instead of the 16:9 feathered backdrop
 *   heroAz     degrees: the azimuth of the painting (0 = its centre, + = to the right) that faces the
 *              player as they arrive, so each stage opens on its best view
 *   sunAz/El   degrees: where the painted sun is, relative to the painting's centre; the key light is
 *              aimed from there, so ships are lit from the same side as the scenery
 *   starOpacity, nebulaIntensity, showSpaceGalaxies
 *              the painted skies already have their own stars; the game's star points, nebula and
 *              galaxy sprites would sit on top of painted planets, so they are off here
 *
 * Gemini delivers these paintings at 2048×512, which wrapped around 360° looks soft (about 6 pixels per degree
 * against ~14 screen pixels per degree at 1080p). Each was upscaled 4x with Real-ESRGAN (realesrgan-x4plus,
 * the ncnn-vulkan build), then scaled to 4096 wide, which keeps graphics memory near 21 MB per stage.
 * Then tools/panorama-prep.html (seam cross-fade, watermark removal, colours; no sharpening on upscales):
 * `bg` is the painting's horizon colour (also the fog colour that distant ships fade into).
 */
const PANO = './assets/panoramas/';

const SKY = { atmosphere: true, panorama: true, starOpacity: 0, nebulaIntensity: 0, showSpaceGalaxies: false };
const ORBIT = { atmosphere: false, panorama: true, starOpacity: 0, nebulaIntensity: 0, showSpaceGalaxies: false };

export const PANORAMA_SECTORS = [
  {
    ...SKY,
    id: 'naboo_lake_country',
    name: 'NABOO — THEED ABOVE LAKE COUNTRY',
    image: `${PANO}naboo_lake_country.jpg`,
    bg: 0xcbb098,
    sunColor: 0xffe4c0,
    rimColor: 0x8fa8d0,
    asteroidColor: 0x6e685a,
    nebulaA: 0x46658a, nebulaB: 0xcbb098, nebulaC: 0x8793a6,
    heroAz: 30, sunAz: -52, sunEl: 11,
    brightness: 0.88
  },
  {
    ...SKY,
    id: 'felucia_spore_skies',
    name: 'FELUCIA — SPORE SKIES',
    image: `${PANO}felucia_spore_skies.jpg`,
    bg: 0xbdaba2,
    sunColor: 0xfff0dc,
    rimColor: 0x6fc4d8,
    asteroidColor: 0x685e50,
    nebulaA: 0x5f97ab, nebulaB: 0xbdaba2, nebulaC: 0x94b2bf,
    heroAz: -47, sunAz: 73, sunEl: 10,
    brightness: 0.88
  },
  {
    ...SKY,
    id: 'kashyyyk_crown_of_giants',
    name: 'KASHYYYK — CROWN OF THE GIANTS',
    image: `${PANO}kashyyyk_crown_of_giants.jpg`,
    bg: 0xb7b4b0,
    sunColor: 0xfff5ec,
    rimColor: 0x6f9fcf,
    asteroidColor: 0x6a6b65,
    nebulaA: 0x4b7ca9, nebulaB: 0xb7b4b0, nebulaC: 0x90aac4,
    heroAz: -40, sunAz: 160, sunEl: 8,
    brightness: 0.88
  },
  {
    ...SKY,
    id: 'dagobah_over_the_mist',
    name: 'DAGOBAH — OVER THE MIST',
    image: `${PANO}dagobah_over_the_mist.jpg`,
    bg: 0x829494,
    sunColor: 0xe4ece4,
    rimColor: 0x6f8f86,
    asteroidColor: 0x44524c,
    nebulaA: 0x7c9396, nebulaB: 0x829494, nebulaC: 0x576661,
    heroAz: -34, sunAz: -49, sunEl: 20,
    brightness: 0.9
  },
  {
    ...SKY,
    id: 'mandalore_storm_front',
    name: 'MANDALORE — ABOVE THE STORM FRONT',
    image: `${PANO}mandalore_storm_front.jpg`,
    bg: 0x7b868c,
    sunColor: 0xdde6ee,
    rimColor: 0x5d7486,
    asteroidColor: 0x474f54,
    nebulaA: 0x394b5a, nebulaB: 0x7b868c, nebulaC: 0x516270,
    heroAz: -39, sunAz: 48, sunEl: 18,
    brightness: 0.95
  },
  {
    ...SKY,
    id: 'crait_red_dust',
    name: 'CRAIT — RED DUST STRATOSPHERE',
    image: `${PANO}crait_red_dust.jpg`,
    bg: 0xafb1b8,
    sunColor: 0xfffaf4,
    rimColor: 0xd0605a,
    asteroidColor: 0xcecccb,
    nebulaA: 0x6684a2, nebulaB: 0xafb1b8, nebulaC: 0x7997b3,
    heroAz: -50, sunAz: 168, sunEl: 43,
    brightness: 0.82
  },
  {
    ...SKY,
    id: 'vandor_snow_peaks',
    name: 'VANDOR — ABOVE THE SNOW PEAKS',
    image: `${PANO}vandor_snow_peaks.jpg`,
    bg: 0xabc0d2,
    sunColor: 0xf4f8ff,
    rimColor: 0x6d9ccc,
    asteroidColor: 0x90a0b2,
    nebulaA: 0x266498, nebulaB: 0xabc0d2, nebulaC: 0x4d84b7,
    heroAz: 20, sunAz: 30, sunEl: 50,
    brightness: 0.84
  },
  {
    ...SKY,
    id: 'corellia_smog_ceiling',
    name: 'CORELLIA — ABOVE THE SMOG CEILING',
    image: `${PANO}corellia_smog_ceiling.jpg`,
    bg: 0x6c6868,
    sunColor: 0xffdcaf,
    rimColor: 0x5f7a98,
    asteroidColor: 0x2e2d2e,
    nebulaA: 0x4e6780, nebulaB: 0x6c6868, nebulaC: 0x5a6a7e,
    heroAz: 55, sunAz: 33, sunEl: 6,
    brightness: 0.95
  },
  {
    ...SKY,
    id: 'corellia_hidden_base',
    name: 'CORELLIA — HIDDEN BASE',
    image: `${PANO}corellia_hidden_base.jpg`,
    bg: 0x4d4645,
    sunColor: 0xffcfa0,
    rimColor: 0x52688a,
    asteroidColor: 0x403630,
    nebulaA: 0x303f51, nebulaB: 0x4d4645, nebulaC: 0x424e5e,
    heroAz: 53, sunAz: 33, sunEl: 4,
    brightness: 1.0
  },
  {
    ...ORBIT,
    id: 'jedha_orbital_cataclysm',
    name: 'JEDHA — ORBITAL CATACLYSM',
    image: `${PANO}jedha_orbital_cataclysm.jpg`,
    bg: 0x030303,
    sunColor: 0xffe2c4,
    rimColor: 0xe0703a,
    asteroidColor: 0x6b5544,
    nebulaA: 0x171411, nebulaB: 0xa38d76, nebulaC: 0x0b0a09,
    heroAz: -55, sunAz: -20, sunEl: 30,
    brightness: 0.92
  },
  {
    ...ORBIT,
    id: 'starkiller_draining_sun',
    name: 'STARKILLER BASE — DRAINING THE SUN',
    image: `${PANO}starkiller_draining_sun.jpg`,
    bg: 0x040403,
    sunColor: 0xffc27a,
    rimColor: 0x5a86c8,
    asteroidColor: 0x4a4f58,
    nebulaA: 0x23110b, nebulaB: 0x302421, nebulaC: 0x3e3b3d,
    heroAz: 0, sunAz: -68, sunEl: 10,
    brightness: 0.95
  }
];
