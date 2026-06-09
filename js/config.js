// ============================================================================
// HOTWIRE — config.js
// Every tunable number in the city: dimensions, cars, cops, missions, lore.
// ============================================================================

const CONFIG = {
  VERSION: '1.0.0',
  SAVE_KEY: 'hotwire_save_v1',

  CITY: {
    BLOCKS: 11,          // city is BLOCKS x BLOCKS
    BLOCK: 84,           // building block size (m)
    ROAD: 26,            // road corridor width incl. sidewalks (m)
    SIDEWALK: 5,         // sidewalk width each side
    PARK_CHANCE: 0.10,
    PLAZA_CHANCE: 0.06,
  },

  GFX: {
    FOG_NEAR: 120,
    FOG_FAR: 520,        // draw distance (settings scale this)
    SKY: [0.012, 0.008, 0.045],
    AMBIENT: 0.34,
    MOON_DIR: [0.35, 0.8, 0.45],
  },

  PLAYER: {
    walkSpeed: 7.5,
    runSpeed: 13,
    radius: 0.55,
    height: 1.85,
    hp: 100,
    fireRate: 3.5,       // pistol shots/s
    gunDamage: 34,
    gunRange: 90,
    enterRadius: 4.2,    // distance to hijack/enter a car
  },

  // arcade handling per tier
  CARS: {
    junker:  { name: 'RUSTBACK',  accel: 16, top: 32, brake: 34, grip: 0.86, turn: 1.9, hp: 90,  mass: 1.0, price: 0,    colors: [[0.55,0.45,0.35],[0.45,0.5,0.55],[0.5,0.35,0.3]] },
    sedan:   { name: 'COMET GT',  accel: 22, top: 44, brake: 42, grip: 0.90, turn: 2.2, hp: 120, mass: 1.1, price: 800,  colors: [[0.7,0.12,0.15],[0.12,0.3,0.7],[0.85,0.8,0.75],[0.15,0.6,0.5]] },
    sport:   { name: 'VIPERA SS', accel: 30, top: 58, brake: 52, grip: 0.94, turn: 2.5, hp: 100, mass: 0.9, price: 2600, colors: [[0.95,0.55,0.05],[0.8,0.05,0.4],[0.05,0.85,0.7]] },
    police:  { name: 'INTERCEPTOR', accel: 26, top: 52, brake: 48, grip: 0.93, turn: 2.4, hp: 140, mass: 1.2, price: -1, colors: [[0.08,0.09,0.14]] },
  },

  TRAFFIC: {
    COUNT: 26,           // ambient cars
    SPEED: 12,           // cruise m/s
    DESPAWN: 420,        // beyond this from player, recycle
  },
  PEDS: {
    COUNT: 42,
    WALK: 1.8,
    FLEE: 7,
    DESPAWN: 300,
  },

  WANTED: {
    PED_HIT: 35,         // heat points
    CAR_RAM: 6,
    SHOT_FIRED: 3,
    PED_KILLED: 60,
    COP_DISABLED: 80,
    STAR_HEAT: 100,      // heat per star
    MAX_STARS: 5,
    DECAY: 9,            // heat/s while laying low
    COPS_PER_STAR: 1.2,
    COP_RESPAWN: 6,
  },

  MISSIONS: {
    race: {
      name: 'STREET RACE', icon: 'R',
      desc: 'Hit every checkpoint before the clock dies.',
      checkpoints: 7, time: 95, reward: 450,
    },
    delivery: {
      name: 'HOT PACKAGE', icon: 'D',
      desc: 'Grab the package. Cross the city. No questions.',
      time: 80, reward: 380,
    },
    rampage: {
      name: 'INSURANCE JOB', icon: '!',
      desc: 'Total 6 parked-or-moving cars in 60 seconds. It pays.',
      targets: 6, time: 60, reward: 600, heat: 120,
    },
  },

  ECONOMY: {
    WASTED_FEE: 200,
    BUSTED_FEE: 300,
  },

  RADIO: [
    { id: 'off',   name: 'RADIO OFF' },
    { id: 'storm', name: '99.5 STORM FM',  bpm: 118, mood: 'drive' },
    { id: 'velvet', name: 'VELVET NIGHT',  bpm: 84,  mood: 'chill' },
    { id: 'pulse', name: 'PULSE RADIO',    bpm: 132, mood: 'rave' },
  ],

  DISTRICTS: ['DOCKSIDE', 'OLD QUARTER', 'NEON STRIP', 'CIVIC CENTER', 'THE HEIGHTS', 'IRONWORKS'],

  WASTED_LINES: [
    'The city keeps the change.',
    'Gravity: undefeated.',
    'Should have taken the bus.',
    'The pavement sends its regards.',
  ],
  BUSTED_LINES: [
    'The Interceptors always get their cut.',
    'Next time, check the mirrors.',
    'Jail food builds character.',
  ],
};

// world-space helpers derived from city config
CONFIG.CITY.CELL = CONFIG.CITY.BLOCK + CONFIG.CITY.ROAD;                  // repeating unit
CONFIG.CITY.SIZE = CONFIG.CITY.BLOCKS * CONFIG.CITY.CELL + CONFIG.CITY.ROAD; // total width incl. outer ring road
