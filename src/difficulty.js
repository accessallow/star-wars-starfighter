// Difficulty levels. Every combat knob that used to be a fixed constant in game.js reads its value from
// the active level, so "PILOT" is the game's original balance and the others scale around it.
//
// enemy*         what the TIE squadrons bring (aim scatter, damage per bolt, hull, fire interval, speed)
// ramp           how quickly the per-wave scaling climbs (1 = original curve)
// extraEnemies   ships added to (or removed from) every wave
// shield*        how forgiving the X-Wing's own recovery is
// dropChance     chance that a TIE fighter/interceptor drops a power-up (bombers, Vader, bosses always do)
// continues      continues per mission; continuePenalty is the share of the score a continue costs
// scoreMult      every point is worth more on a harder level
// lockReaction   seconds of your target lock before an agile TIE breaks away (lower = twitchier)
// dodgers        which ships dodge a lock: 'agile' (interceptors, Vader) or 'all' (fighters too)
// tacticInterval seconds between coordinated squadron manoeuvres (pincers, tail chases, bombing runs)
// jinkRate       chance per second that a TIE in your crosshairs jinks out of the line of fire
// friendlyHp     hull of the Rebel ships you protect in objective waves
// eliteStart     first wave that can field elite (red-trimmed) TIEs
// maneuverCooldown  multiplier on the evasive manoeuvres' cooldowns (see maneuvers.js)
// evadeMult      multiplier on how many enemy bolts a manoeuvre turns into near misses
// flares         decoy flares carried into every wave
export const DIFFICULTIES = {
  cadet: {
    id: 'cadet',
    label: 'CADET',
    short: 'CADET',
    blurb: 'Forgiving: weaker TIE fire, faster shields, unlimited continues',
    enemyAimSpread: 2.6,
    enemyLaserDamage: 0.45,
    enemyHp: 0.85,
    enemyFireInterval: 1.2,
    enemySpeed: 0.95,
    ramp: 0.8,
    extraEnemies: -1,
    shieldRegenRate: 9,
    shieldRegenDelay: 3.0,
    shieldPickup: 55,
    dropChance: 0.4,
    torpedoRegen: 3.0,
    continues: Infinity,
    continuePenalty: 0,
    scoreMult: 0.75,
    missileWave: 5,
    lockReaction: 1.2,
    dodgers: 'agile',
    dodgeFromWave: 3,
    tacticInterval: 16,
    jinkRate: 0.12,
    friendlyHp: 1.4,
    eliteStart: 10,
    maneuverCooldown: 0.8,
    evadeMult: 1.1,
    flares: 4
  },
  pilot: {
    id: 'pilot',
    label: 'PILOT',
    short: 'PILOT',
    blurb: 'The classic balance: unlimited continues',
    enemyAimSpread: 2.0,
    enemyLaserDamage: 0.6,
    enemyHp: 1,
    enemyFireInterval: 1,
    enemySpeed: 1,
    ramp: 1,
    extraEnemies: 0,
    shieldRegenRate: 7.5,
    shieldRegenDelay: 3.6,
    shieldPickup: 45,
    dropChance: 0.32,
    torpedoRegen: 3.5,
    continues: Infinity,
    continuePenalty: 0,
    scoreMult: 1,
    missileWave: 4,
    lockReaction: 0.78,
    dodgers: 'agile',
    dodgeFromWave: 2,
    tacticInterval: 12,
    jinkRate: 0.3,
    friendlyHp: 1.15,
    eliteStart: 8,
    maneuverCooldown: 1,
    evadeMult: 1,
    flares: 3
  },
  ace: {
    id: 'ace',
    label: 'ACE',
    short: 'ACE',
    blurb: 'Sharper TIE pilots, slower shields, 2 continues that cost score',
    enemyAimSpread: 1.55,
    enemyLaserDamage: 0.78,
    enemyHp: 1.15,
    enemyFireInterval: 0.88,
    enemySpeed: 1.06,
    ramp: 1.2,
    extraEnemies: 1,
    shieldRegenRate: 5.5,
    shieldRegenDelay: 4.5,
    shieldPickup: 38,
    dropChance: 0.25,
    torpedoRegen: 5.0,
    continues: 2,
    continuePenalty: 0.25,
    scoreMult: 1.5,
    missileWave: 4,
    lockReaction: 0.6,
    dodgers: 'all',
    dodgeFromWave: 2,
    tacticInterval: 9,
    jinkRate: 0.55,
    friendlyHp: 1.0,
    eliteStart: 6,
    maneuverCooldown: 1.15,
    evadeMult: 0.85,
    flares: 2
  },
  master: {
    id: 'master',
    label: 'JEDI MASTER',
    short: 'MASTER',
    blurb: 'Lethal: deadly aim, slow shields, no continues',
    enemyAimSpread: 1.2,
    enemyLaserDamage: 0.95,
    enemyHp: 1.3,
    enemyFireInterval: 0.78,
    enemySpeed: 1.12,
    ramp: 1.4,
    extraEnemies: 2,
    shieldRegenRate: 4.2,
    shieldRegenDelay: 5.5,
    shieldPickup: 32,
    dropChance: 0.18,
    torpedoRegen: 6.5,
    continues: 0,
    continuePenalty: 0,
    scoreMult: 2.2,
    missileWave: 3,
    lockReaction: 0.45,
    dodgers: 'all',
    dodgeFromWave: 1,
    tacticInterval: 7,
    jinkRate: 0.8,
    friendlyHp: 0.85,
    eliteStart: 5,
    maneuverCooldown: 1.3,
    evadeMult: 0.7,
    flares: 2
  }
};

export const DIFFICULTY_ORDER = ['cadet', 'pilot', 'ace', 'master'];
const DIFFICULTY_KEY = 'sw_rogue_difficulty';
const BASE_HIGHSCORE_KEY = 'sw_rogue_starfighter_highscore';

export function getDifficultyId() {
  try {
    const id = localStorage.getItem(DIFFICULTY_KEY);
    if (id && DIFFICULTIES[id]) return id;
  } catch {
    // storage unavailable (private mode): fall through to the default
  }
  return 'pilot';
}

export function setDifficultyId(id) {
  if (!DIFFICULTIES[id]) return;
  try {
    localStorage.setItem(DIFFICULTY_KEY, id);
  } catch {
    // ignore
  }
}

/** Each level keeps its own high score. PILOT keeps the original key, so existing records carry over. */
export function highScoreKey(id) {
  return id === 'pilot' ? BASE_HIGHSCORE_KEY : `${BASE_HIGHSCORE_KEY}_${id}`;
}

export function readHighScore(id) {
  try {
    return Number(localStorage.getItem(highScoreKey(id)) || 0);
  } catch {
    return 0;
  }
}

export function writeHighScore(id, value) {
  try {
    localStorage.setItem(highScoreKey(id), String(Math.floor(value)));
  } catch {
    // ignore
  }
}
