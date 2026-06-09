// ============================================================================
// VOIDSTORM — upgrades.js
// The build system. Every level-up offers a rarity-weighted draft of these.
// Synergy tags surface combo hints on cards (Balatro-style build chasing).
// ============================================================================

const UPGRADES = [
  // ---- OFFENSE ----
  { id: 'overcharge', name: 'Overcharge', rarity: 'common', max: 5,
    desc: '+20% damage', flavor: 'The core sings a little louder.',
    synergy: ['split_vector', 'heavy_caliber'],
    apply: (p) => { p.stats.dmgMul += 0.20; } },
  { id: 'rapid_cycler', name: 'Rapid Cycler', rarity: 'common', max: 5,
    desc: '+16% fire rate', flavor: 'Heat is a tomorrow problem.',
    synergy: ['volatile', 'chain_arc'],
    apply: (p) => { p.stats.frMul += 0.16; } },
  { id: 'deadeye', name: 'Deadeye', rarity: 'common', max: 5,
    desc: '+10% critical chance', flavor: 'See the seam. Split it.',
    synergy: ['executioner'],
    apply: (p) => { p.stats.critChance += 0.10; } },
  { id: 'velocity', name: 'Velocity Rounds', rarity: 'common', max: 3,
    desc: '+25% projectile speed, +8% damage', flavor: 'Distance is a rumor.',
    synergy: ['piercing'],
    apply: (p) => { p.stats.bsMul += 0.25; p.stats.dmgMul += 0.08; } },
  { id: 'split_vector', name: 'Split Vector', rarity: 'rare', max: 3,
    desc: '+1 projectile (slight damage split)', flavor: 'Why choose one target?',
    synergy: ['volatile', 'overcharge'],
    apply: (p) => { p.stats.projectiles += 1; } },
  { id: 'piercing', name: 'Lance Rounds', rarity: 'rare', max: 3,
    desc: 'Shots pierce +1 enemy', flavor: 'Through one. Through all.',
    synergy: ['velocity', 'heavy_caliber'],
    apply: (p) => { p.stats.pierce += 1; } },
  { id: 'ricochet', name: 'Ricochet Logic', rarity: 'rare', max: 2,
    desc: 'Shots bounce to a nearby enemy (+1)', flavor: 'The bullet remembers everyone.',
    synergy: ['chain_arc'],
    apply: (p) => { p.stats.ricochet += 1; } },
  { id: 'executioner', name: 'Executioner', rarity: 'rare', max: 3,
    desc: '+50% critical damage', flavor: 'Mercy was never installed.',
    synergy: ['deadeye'],
    apply: (p) => { p.stats.critDmg += 0.5; } },
  { id: 'heavy_caliber', name: 'Heavy Caliber', rarity: 'rare', max: 3,
    desc: '+35% projectile size, +15% damage, −8% fire rate', flavor: 'Subtlety is for survivors.',
    synergy: ['piercing'],
    apply: (p) => { p.stats.sizeMul += 0.35; p.stats.dmgMul += 0.15; p.stats.frMul = Math.max(0.4, p.stats.frMul - 0.08); } },
  { id: 'volatile', name: 'Volatile Payload', rarity: 'epic', max: 2,
    desc: 'Kills explode (40% damage in an area)', flavor: 'Every ending, a beginning. A loud one.',
    synergy: ['split_vector', 'rapid_cycler'],
    apply: (p) => { p.stats.volatileLvl += 1; } },
  { id: 'chain_arc', name: 'Chain Arc', rarity: 'epic', max: 3,
    desc: 'Hits may arc lightning to nearby enemies', flavor: 'The storm fights for you now.',
    synergy: ['rapid_cycler', 'ricochet'],
    apply: (p) => { p.stats.chainLvl += 1; } },
  { id: 'seekers', name: 'Seeker Pods', rarity: 'epic', max: 3,
    desc: 'Launch homing missiles periodically', flavor: 'They want only to belong. To explosions.',
    synergy: ['overcharge'],
    apply: (p) => { p.stats.missileLvl += 1; } },
  { id: 'orbitals', name: 'Orbital Blade', rarity: 'epic', max: 4,
    desc: '+1 blade orbiting your hull', flavor: 'A halo with opinions.',
    synergy: ['static_field'],
    apply: (p) => { p.stats.orbitals += 1; } },
  { id: 'drone', name: 'Sentry Drone', rarity: 'epic', max: 2,
    desc: 'Deploy an autonomous gun drone', flavor: 'It never asks why. Only where.',
    synergy: ['overcharge'],
    apply: (p) => { p.stats.droneLvl += 1; p.recalc(); } },
  { id: 'nova_dash', name: 'Nova Dash', rarity: 'rare', max: 3,
    desc: 'Dashing detonates a damaging nova', flavor: 'Leave nothing behind but light.',
    synergy: ['phase_engine', 'reflex'],
    apply: (p) => { p.stats.dashNovaLvl += 1; } },
  { id: 'static_field', name: 'Static Field', rarity: 'rare', max: 3,
    desc: 'Enemies near you take constant damage', flavor: 'Personal space, enforced.',
    synergy: ['orbitals', 'thorns'],
    apply: (p) => { p.stats.staticLvl += 1; } },
  { id: 'glass_cannon', name: 'Glass Cannon', rarity: 'epic', max: 1,
    desc: '+45% damage, −20% max hull', flavor: 'Brilliance is brittle.',
    synergy: ['adrenal'],
    apply: (p) => { p.stats.dmgMul += 0.45; p.stats.hpBonus -= Math.round(p.baseMaxHp * 0.2); p.recalc(); } },

  // ---- DEFENSE / MOBILITY ----
  { id: 'hull', name: 'Reinforced Hull', rarity: 'common', max: 5,
    desc: '+20 max hull, restore 20', flavor: 'Old scars, new plating.',
    synergy: ['nanobots'],
    apply: (p) => { p.stats.hpBonus += 20; p.recalc(); p.hp = Math.min(p.maxHp, p.hp + 20); } },
  { id: 'nanobots', name: 'Nanobot Swarm', rarity: 'rare', max: 3,
    desc: 'Regenerate 0.6 hull per second', flavor: 'A trillion tiny apologies.',
    synergy: ['hull'],
    apply: (p) => { p.stats.regen += 0.6; } },
  { id: 'aegis', name: 'Aegis Shield', rarity: 'epic', max: 2,
    desc: 'Shield blocks one hit (recharges faster per level)', flavor: 'The Gate protects. The Gate remembers.',
    synergy: ['thorns'],
    apply: (p) => { p.stats.shieldLvl += 1; if (p.stats.shieldLvl === 1) { p.shieldReady = true; } } },
  { id: 'afterburner', name: 'Afterburners', rarity: 'common', max: 4,
    desc: '+12% movement speed', flavor: 'Outrun the consequences.',
    synergy: ['reflex'],
    apply: (p) => { p.stats.moveMul += 0.12; } },
  { id: 'phase_engine', name: 'Phase Engine', rarity: 'epic', max: 2,
    desc: '+1 dash charge', flavor: 'Be in two regrets at once.',
    synergy: ['nova_dash'],
    apply: (p) => { p.stats.dashCharges += 1; } },
  { id: 'reflex', name: 'Reflex Core', rarity: 'rare', max: 3,
    desc: '−25% dash cooldown', flavor: 'Think less. Arrive more.',
    synergy: ['nova_dash', 'afterburner'],
    apply: (p) => { p.stats.dashCdMul *= 0.75; } },
  { id: 'thorns', name: 'Thorn Lattice', rarity: 'rare', max: 3,
    desc: 'Attackers take damage on contact', flavor: 'Touch is a transaction.',
    synergy: ['static_field', 'aegis'],
    apply: (p) => { p.stats.thornsLvl += 1; } },
  { id: 'vampiric', name: 'Vampiric Rounds', rarity: 'epic', max: 2,
    desc: 'Heal for 3% of damage dealt', flavor: 'The void hungers. So do you.',
    synergy: ['overcharge', 'rapid_cycler'],
    apply: (p) => { p.stats.lifesteal += 0.03; } },
  { id: 'adrenal', name: 'Adrenal Matrix', rarity: 'rare', max: 1,
    desc: 'Below 30% hull: +30% damage & speed', flavor: 'Fear, weaponized.',
    synergy: ['glass_cannon'],
    apply: (p) => { p.stats.adrenalLvl += 1; } },

  // ---- UTILITY ----
  { id: 'magnet', name: 'Magnet Array', rarity: 'common', max: 4,
    desc: '+45% pickup radius', flavor: 'Everything falls toward you eventually.',
    synergy: ['uplink'],
    apply: (p) => { p.stats.magnetMul += 0.45; } },
  { id: 'uplink', name: 'Neural Uplink', rarity: 'common', max: 4,
    desc: '+15% experience gained', flavor: 'Learn from every spark.',
    synergy: ['magnet'],
    apply: (p) => { p.stats.xpMul += 0.15; } },
  { id: 'lucky', name: 'Lucky Core', rarity: 'rare', max: 2,
    desc: 'Better upgrade rarity, +1 reroll', flavor: 'The dice were always loaded. Now they’re yours.',
    synergy: [],
    apply: (p, game) => { p.stats.luck += 1; if (game) game.run.rerolls += 1; } },
  { id: 'overclock', name: 'Bomb Overclock', rarity: 'rare', max: 2,
    desc: '−30% Nova Bomb cooldown', flavor: 'The big red button, refurbished.',
    synergy: [],
    apply: (p) => { p.stats.bombCdMul *= 0.7; } },
  { id: 'dilation', name: 'Time Dilation', rarity: 'epic', max: 1,
    desc: 'Taking a hit slows time briefly', flavor: 'Pain stretches the second.',
    synergy: ['adrenal'],
    apply: (p) => { p.stats.dilationLvl += 1; } },

  // ---- LEGENDARY ----
  { id: 'second_wind', name: 'PHOENIX PROTOCOL', rarity: 'legendary', max: 1,
    desc: 'Revive once at 50% hull', flavor: 'Death filed a complaint. It was denied.',
    synergy: [],
    apply: (p) => { p.stats.revives += 1; } },
  { id: 'bullet_storm', name: 'BULLET STORM', rarity: 'legendary', max: 1,
    desc: '+2 projectiles, no penalty', flavor: 'The sky was a suggestion.',
    synergy: ['volatile'],
    apply: (p) => { p.stats.projectiles += 2; } },
  { id: 'lance', name: 'LANCE OF DAWN', rarity: 'legendary', max: 1,
    desc: 'Every 6s: fire a piercing beam of light', flavor: 'A sunrise, aimed.',
    synergy: [],
    apply: (p) => { p.stats.lanceLvl += 1; } },
  { id: 'death_blossom', name: 'DEATH BLOSSOM', rarity: 'legendary', max: 1,
    desc: 'Nova Bomb fires 36 shots & resets dashes', flavor: 'Bloom where you are planted. Violently.',
    synergy: ['overclock'],
    apply: (p, game) => { if (game) game.run.deathBlossom = true; } },
];

const Upgrades = {
  RARITY_WEIGHT: { common: 56, rare: 28, epic: 12, legendary: 4 },
  RARITY_COLOR: {
    common: CONFIG.COLORS.common, rare: CONFIG.COLORS.rare,
    epic: CONFIG.COLORS.epic, legendary: CONFIG.COLORS.legendary,
  },

  byId(id) { return UPGRADES.find((u) => u.id === id); },

  level(game, id) { return game.run.upgrades[id] || 0; },

  // rarity-weighted draft of `count` distinct, non-maxed upgrades
  rollDraft(game, count) {
    const luck = game.player.stats.luck;
    const candidates = UPGRADES.filter((u) => this.level(game, u.id) < u.max);
    const picks = [];
    const pool = candidates.map((u) => {
      let w = this.RARITY_WEIGHT[u.rarity];
      if (u.rarity === 'rare') w *= Math.pow(1.18, luck);
      if (u.rarity === 'epic') w *= Math.pow(1.32, luck);
      if (u.rarity === 'legendary') w *= Math.pow(1.5, luck);
      return { u, weight: w };
    });
    while (picks.length < count && pool.length > 0) {
      const item = Util.weightedPick(pool);
      picks.push(item.u);
      pool.splice(pool.indexOf(item), 1);
    }
    return picks;
  },

  apply(game, def) {
    game.run.upgrades[def.id] = (game.run.upgrades[def.id] || 0) + 1;
    def.apply(game.player, game);
    if (def.rarity === 'legendary') {
      Meta.award(game, 'legend');
      Sound.sfx('legendary');
    }
    if (game.run.upgrades[def.id] >= def.max) Meta.award(game, 'maxed');
    if (Object.keys(game.run.upgrades).length >= 8) Meta.award(game, 'collector');
  },

  // synergy hint: returns name of first owned synergy partner
  synergyHint(game, def) {
    if (!def.synergy) return null;
    for (const id of def.synergy) {
      if (this.level(game, id) > 0) return this.byId(id).name;
    }
    return null;
  },
};
