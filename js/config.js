// ============================================================================
// VOIDSTORM — config.js
// Every tunable number, color, enemy archetype, ship, boss and lore line.
// Balance lives here so designers can iterate without touching systems code.
// ============================================================================

const CONFIG = {
  VERSION: '1.0.0',
  SAVE_KEY: 'voidstorm_save_v1',

  WORLD: { W: 2600, H: 2600 },

  COLORS: {
    bg: '#04030c',
    player: '#4df3ff',
    playerCore: '#eafdff',
    xp: '#3dffc8',
    heal: '#7dff6a',
    gold: '#ffd34d',
    hud: '#bfeFFF',
    danger: '#ff3b5c',
    warn: '#ffb14d',
    enemyBullet: '#ff5e8a',
    graze: '#9d7bff',
    crit: '#ffe066',
    legendary: '#ff9d2e',
    epic: '#c46bff',
    rare: '#4da6ff',
    common: '#9fb6c9',
  },

  PLAYER: {
    radius: 13,
    hp: 100,
    speed: 285,
    accel: 9,            // approach factor for velocity smoothing
    fireRate: 3.4,       // shots per second
    damage: 12,
    bulletSpeed: 720,
    bulletRadius: 5,
    bulletLife: 1.1,
    critChance: 0.05,
    critMult: 2.0,
    magnet: 95,
    dashSpeed: 950,
    dashDuration: 0.17,
    dashCooldown: 2.4,
    dashCharges: 1,
    hurtInvuln: 0.9,
    bombCooldown: 32,
    bombRadius: 470,
    bombDamage: 160,
  },

  SHIPS: {
    warden: {
      name: 'WARDEN', color: '#4df3ff',
      desc: 'The last sentinel of the Ember Gate. Balanced and dependable.',
      unlock: null,
      mods: {},
    },
    specter: {
      name: 'SPECTER', color: '#9d7bff',
      desc: 'A ghost-hull skirmisher. Fast, fragile, twin phase drives.',
      unlock: { type: 'wave', value: 8, text: 'Reach Wave 8' },
      mods: { speedMul: 1.32, hpMul: 0.7, dashCharges: 2, critChance: 0.10 },
    },
    titan: {
      name: 'TITAN', color: '#ffb14d',
      desc: 'Siege chassis of the old war. Slow, armored, devastating.',
      unlock: { type: 'boss', value: 1, text: 'Defeat THE HERALD' },
      mods: { speedMul: 0.78, hpMul: 1.6, damageMul: 1.5, fireRateMul: 0.78, bulletSizeMul: 1.5 },
    },
    omega: {
      name: 'OMEGA', color: '#ff9d2e',
      desc: 'Forbidden prototype. Born armed. The storm remembers it.',
      unlock: { type: 'boss', value: 3, text: 'Defeat SERAPH OMEGA' },
      mods: { hpMul: 0.9, projectiles: 1, orbitals: 1 },
    },
  },

  // Enemy archetypes. hp/dmg/speed are wave-1 baselines, scaled by Director.
  ENEMIES: {
    mote: {
      name: 'Mote', shape: 'tri', radius: 11, hp: 14, dmg: 8, speed: 130,
      score: 10, xp: 1, color: '#ff4fd8', behavior: 'chase', weight: 10, minWave: 1,
      lore: 'Condensed spite. The storm sheds them like sparks off a blade.',
    },
    dart: {
      name: 'Dart', shape: 'sliver', radius: 9, hp: 10, dmg: 7, speed: 235,
      score: 15, xp: 1, color: '#ff8a3d', behavior: 'lunge', weight: 7, minWave: 2,
      lore: 'It does not think. It only closes distance.',
    },
    splitter: {
      name: 'Splitter', shape: 'hex', radius: 17, hp: 34, dmg: 10, speed: 95,
      score: 30, xp: 2, color: '#b6ff3d', behavior: 'chase', weight: 6, minWave: 3,
      splitsInto: 'mote', splitCount: 3,
      lore: 'Cut it, and you have made three new regrets.',
    },
    stinger: {
      name: 'Stinger', shape: 'diamond', radius: 12, hp: 26, dmg: 9, speed: 120,
      score: 35, xp: 2, color: '#ff5e8a', behavior: 'strafe', weight: 6, minWave: 4,
      fireInterval: 2.6, bulletSpeed: 260, fan: 3,
      lore: 'Keeps its distance. Pays its debts in needles.',
    },
    brute: {
      name: 'Brute', shape: 'penta', radius: 26, hp: 110, dmg: 18, speed: 62,
      score: 60, xp: 4, color: '#ff3b5c', behavior: 'chase', weight: 5, minWave: 5,
      lore: 'Armor grown from everything it has ever crushed.',
    },
    wisp: {
      name: 'Wisp', shape: 'star', radius: 10, hp: 16, dmg: 26, speed: 150,
      score: 40, xp: 2, color: '#ffd34d', behavior: 'kamikaze', weight: 5, minWave: 7,
      fuseDist: 110, fuseTime: 0.55, blastRadius: 95,
      lore: 'A scream that learned to fly. Do not let it finish.',
    },
    weaver: {
      name: 'Weaver', shape: 'tri2', radius: 14, hp: 48, dmg: 11, speed: 105,
      score: 50, xp: 3, color: '#4da6ff', behavior: 'weave', weight: 4, minWave: 9,
      fireInterval: 3.2, bulletSpeed: 200, ring: 8,
      lore: 'It stitches the dark behind it closed.',
    },
  },

  ELITE: {
    minWave: 6,
    baseChance: 0.06,
    chancePerWave: 0.012,
    hpMul: 4.2, dmgMul: 1.5, speedMul: 1.12, radiusMul: 1.45,
    scoreMul: 6, xpMul: 5,
  },

  WAVES: {
    duration: 24,            // seconds of active spawning per wave
    rest: 4.0,               // breather between waves
    bossEvery: 5,
    budgetBase: 26,          // spawn-points for wave 1
    budgetGrowth: 1.16,      // exponential growth per wave
    intervalStart: 1.7,      // seconds between spawn ticks at wave 1
    intervalMin: 0.45,
    // post-wave-20 endless scaling
    surgeHpPerWave: 0.10,
  },

  // Enemy stat scaling per wave (w = wave number, 1-based)
  SCALE: {
    hp: (w) => 1 + (w - 1) * 0.22 + Math.pow(Math.max(0, w - 1), 1.35) * 0.045,
    dmg: (w) => 1 + (w - 1) * 0.06,
    speed: (w) => Math.min(1.45, 1 + (w - 1) * 0.016),
  },

  XP: {
    toLevel: (lvl) => Math.round(6 + lvl * 4 + Math.pow(lvl, 1.62) * 1.25),
    gemLife: 22,
  },

  COMBO: {
    grace: 2.6,        // seconds before decay starts
    decayRate: 1.4,    // multiplier lost per second while decaying
    perKill: 0.12,     // multiplier gained per kill
    max: 10,
  },

  BOSSES: [
    {
      id: 'herald', name: 'THE HERALD', color: '#ff4fd8', radius: 52,
      hp: 950, dmg: 22, speed: 70, score: 2500, xp: 45,
      quote: 'I ANNOUNCE YOUR ENDING.',
      patterns: ['spiral', 'summon', 'charge'],
      lore: 'First voice of the storm. It sings, and fleets go silent.',
    },
    {
      id: 'voidmaw', name: 'VOIDMAW', color: '#c46bff', radius: 62,
      hp: 2100, dmg: 26, speed: 58, score: 6000, xp: 80,
      quote: 'EVERYTHING RETURNS TO HUNGER.',
      patterns: ['beams', 'pull', 'scatter', 'summon'],
      lore: 'A wound in space that learned appetite.',
    },
    {
      id: 'seraph', name: 'SERAPH OMEGA', color: '#ff9d2e', radius: 58,
      hp: 4200, dmg: 30, speed: 86, score: 15000, xp: 140,
      quote: 'I WAS YOUR SHIELD. NOW I AM THE STORM’S.',
      patterns: ['spiral', 'beams', 'charge', 'scatter', 'summon'],
      lore: 'The Wardens built a god to guard the Gate. The storm kept it.',
    },
  ],

  GAMEOVER_LINES: [
    'The storm claims another light.',
    'Your echo joins the chorus.',
    'The Gate dims, but does not close.',
    'Somewhere, a beacon remembers you.',
    'The void is patient. Be more patient.',
  ],

  ACHIEVEMENTS: [
    { id: 'first_blood', name: 'First Light', desc: 'Destroy your first enemy.' },
    { id: 'wave_5', name: 'Stormbreaker', desc: 'Reach Wave 5.' },
    { id: 'wave_10', name: 'Eye of the Storm', desc: 'Reach Wave 10.' },
    { id: 'wave_15', name: 'Beyond the Veil', desc: 'Reach Wave 15.' },
    { id: 'wave_20', name: 'Storm Protocol', desc: 'Reach Wave 20.' },
    { id: 'combo_x8', name: 'Frenzy', desc: 'Reach a x8 score multiplier.' },
    { id: 'graze_50', name: 'Death Dancer', desc: 'Graze 50 bullets in one run.' },
    { id: 'untouchable', name: 'Untouchable', desc: 'Defeat a boss without taking damage during the fight.' },
    { id: 'collector', name: 'Arsenal', desc: 'Hold 8 different upgrades in one run.' },
    { id: 'maxed', name: 'Perfected', desc: 'Max out any upgrade.' },
    { id: 'legend', name: 'Chosen', desc: 'Acquire a Legendary upgrade.' },
    { id: 'bomber', name: 'Supernova', desc: 'Destroy 20+ enemies with a single Nova Bomb.' },
    { id: 'kills_10k', name: 'Tidebreaker', desc: 'Destroy 10,000 enemies (lifetime).' },
    { id: 'roster', name: 'Full Hangar', desc: 'Unlock every ship.' },
  ],
};

// Intro lore shown on first boot (typewriter on title screen).
CONFIG.INTRO = [
  'THE EMBER GATE HAS FALLEN.',
  'THE VOIDSTORM POURS THROUGH — A SEA OF HUNGRY LIGHT.',
  'ONE WARDEN REMAINS. ONE SHIP. ONE LAST STAND.',
  'HOLD THE LINE. BECOME THE STORM THEY FEAR.',
];
