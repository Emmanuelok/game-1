// ============================================================================
// VOIDSTORM — waves.js
// The Director: escalating budget-based spawning, breathers between waves,
// boss waves every 5th, endless STORM SURGE scaling past wave 20.
// ============================================================================

const SPAWN_COST = { mote: 1, dart: 1.5, splitter: 2.5, stinger: 3, brute: 5, wisp: 2.5, weaver: 4 };

const WAVE_FLAVOR = [
  'THE STORM STIRS', 'THEY SMELL THE LIGHT', 'HOLD THE LINE', 'THE SWARM THICKENS',
  'NO QUARTER', 'THE VOID LEANS IN', 'STATIC ON ALL CHANNELS', 'THEY REMEMBER YOU NOW',
  'THE GATE FLICKERS', 'DEEPER CURRENTS WAKE', 'EVERYTHING HUNGERS', 'LIGHT THE BEACONS',
];

class Director {
  constructor(game) {
    this.game = game;
    this.wave = 0;
    this.state = 'rest';        // 'rest' | 'active' | 'boss'
    this.stateT = 2.2;          // initial calm before wave 1
    this.budget = 0;
    this.spawnT = 0;
    this.bossesKilled = 0;
    this.boss = null;
  }

  isBossWave(w) { return w % CONFIG.WAVES.bossEvery === 0; }

  update(dt) {
    const g = this.game;
    this.stateT -= dt;

    if (this.state === 'rest') {
      if (this.stateT <= 0) this.startWave(this.wave + 1);
      return;
    }

    if (this.state === 'boss') {
      // trickle adds during boss fights to keep XP flowing
      this.spawnT -= dt;
      if (this.spawnT <= 0 && g.enemies.length < 26) {
        this.spawnT = 4.5;
        this.spawnRandom(['mote', 'dart']);
      }
      if (this.boss && this.boss.hp <= 0) this.boss = null; // safety; main clears via onBossKilled
      return;
    }

    // ---- active wave ----
    this.spawnT -= dt;
    const W = CONFIG.WAVES;
    const progress = 1 - Math.max(0, this.stateT) / W.duration;
    const interval = Util.lerp(W.intervalStart, W.intervalMin, Math.min(1, (this.wave - 1) / 14)) *
      (0.75 + 0.5 * Math.abs(0.5 - progress)); // mid-wave intensity peak
    if (this.spawnT <= 0 && this.budget > 0 && g.enemies.length < 130) {
      this.spawnT = interval;
      this.spendBudget();
    }

    if (this.stateT <= 0 && (this.budget <= 0 || g.enemies.length <= 4)) {
      this.state = 'rest';
      this.stateT = CONFIG.WAVES.rest;
      g.onWaveCleared(this.wave);
    }
  }

  startWave(w) {
    const g = this.game;
    this.wave = w;
    g.run.wave = w;
    Meta.checkWaveAchievements(g, w);

    if (this.isBossWave(w)) {
      this.state = 'boss';
      this.spawnT = 6;
      const idx = (w / CONFIG.WAVES.bossEvery - 1) % CONFIG.BOSSES.length;
      const cycle = Math.floor((w / CONFIG.WAVES.bossEvery - 1) / CONFIG.BOSSES.length);
      this.boss = new Boss(idx, w, cycle);
      g.enemies.push(this.boss);
      g.onBossSpawned(this.boss);
      return;
    }

    this.state = 'active';
    this.stateT = CONFIG.WAVES.duration;
    let budget = CONFIG.WAVES.budgetBase * Math.pow(CONFIG.WAVES.budgetGrowth, w - 1);
    if (w > 20) budget *= 1 + (w - 20) * CONFIG.WAVES.surgeHpPerWave; // STORM SURGE
    this.budget = budget;
    this.spawnT = 0.6;

    const flavor = w > 20 ? 'STORM SURGE — THREAT RISING' : WAVE_FLAVOR[(w - 1) % WAVE_FLAVOR.length];
    g.banner('WAVE ' + w, flavor);
    Sound.sfx('engage');
  }

  unlockedTypes() {
    const out = [];
    for (const key in CONFIG.ENEMIES) {
      if (CONFIG.ENEMIES[key].minWave <= this.wave) out.push(key);
    }
    return out;
  }

  spendBudget() {
    const types = this.unlockedTypes();
    const weighted = types.map((t) => ({ t, weight: CONFIG.ENEMIES[t].weight }));
    // group spawns: sometimes a cluster of the same type
    const cluster = Util.chance(0.3) ? Util.randInt(2, 4) : 1;
    const pick = Util.weightedPick(weighted).t;
    for (let i = 0; i < cluster && this.budget > 0; i++) {
      this.budget -= SPAWN_COST[pick] || 2;
      this.spawnAtEdge(pick);
    }
  }

  spawnRandom(types) {
    this.spawnAtEdge(Util.choice(types));
  }

  // spawn just outside the player's view so arrivals are readable, never cheap
  spawnAtEdge(type) {
    const g = this.game;
    const pl = g.player;
    if (!pl) return;
    const a = Util.rand(0, Util.TAU);
    const r = Util.rand(620, 860);
    let x = pl.x + Math.cos(a) * r;
    let y = pl.y + Math.sin(a) * r;
    x = Util.clamp(x, 40, CONFIG.WORLD.W - 40);
    y = Util.clamp(y, 40, CONFIG.WORLD.H - 40);

    const E = CONFIG.ELITE;
    const elite = this.wave >= E.minWave &&
      Util.chance(Math.min(0.22, E.baseChance + (this.wave - E.minWave) * E.chancePerWave));
    g.spawnEnemy(type, x, y, elite);
  }

  // danger heuristic drives the adaptive soundtrack
  intensity() {
    const g = this.game;
    if (this.state === 'boss') return 1;
    const enemies = Math.min(1, g.enemies.length / 60);
    const waveHeat = Math.min(1, this.wave / 16);
    const hpFear = g.player ? (1 - g.player.hp / g.player.maxHp) * 0.4 : 0;
    return Util.clamp(0.25 + enemies * 0.45 + waveHeat * 0.25 + hpFear, 0, 1);
  }
}
