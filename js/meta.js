// ============================================================================
// VOIDSTORM — meta.js
// Persistence: settings, lifetime stats, achievements, ship unlocks, codex.
// localStorage with in-memory fallback (file:// safety).
// ============================================================================

const Meta = {
  data: null,
  _memFallback: null,

  defaults() {
    return {
      version: CONFIG.VERSION,
      settings: { master: 0.8, music: 0.7, sfx: 0.8, shake: 1, particles: 1, autofire: 1 },
      achievements: {},
      stats: {
        runs: 0, kills: 0, timePlayed: 0, bestScore: 0, bestWave: 0,
        bossKills: {}, killsByType: {}, totalLevels: 0, grazes: 0, bombsUsed: 0,
      },
      seenIntro: false,
    };
  },

  load() {
    let raw = null;
    try { raw = window.localStorage.getItem(CONFIG.SAVE_KEY); }
    catch (e) { raw = this._memFallback; }
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        this.data = Object.assign(this.defaults(), parsed);
        this.data.settings = Object.assign(this.defaults().settings, parsed.settings || {});
        this.data.stats = Object.assign(this.defaults().stats, parsed.stats || {});
      } catch (e) { this.data = this.defaults(); }
    } else {
      this.data = this.defaults();
    }
    this.applySettings();
  },

  save() {
    const raw = JSON.stringify(this.data);
    try { window.localStorage.setItem(CONFIG.SAVE_KEY, raw); }
    catch (e) { this._memFallback = raw; }
  },

  applySettings() {
    const s = this.data.settings;
    Sound.setVolumes(s.master, s.music, s.sfx);
    Particles.quality = s.particles ? 1 : 0.5;
  },

  // ---- achievements ----
  has(id) { return !!this.data.achievements[id]; },

  award(game, id) {
    if (this.has(id)) return false;
    const def = CONFIG.ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return false;
    this.data.achievements[id] = Date.now();
    this.save();
    if (game && game.toast) {
      game.toast('ACHIEVEMENT — ' + def.name, def.desc);
      Sound.sfx('achievement');
    }
    return true;
  },

  checkWaveAchievements(game, w) {
    if (w >= 5) this.award(game, 'wave_5');
    if (w >= 10) this.award(game, 'wave_10');
    if (w >= 15) this.award(game, 'wave_15');
    if (w >= 20) this.award(game, 'wave_20');
  },

  // ---- ships ----
  shipUnlocked(id) {
    const ship = CONFIG.SHIPS[id];
    if (!ship || !ship.unlock) return true;
    const st = this.data.stats;
    if (ship.unlock.type === 'wave') return st.bestWave >= ship.unlock.value;
    if (ship.unlock.type === 'boss') {
      if (id === 'titan') return (st.bossKills.herald || 0) > 0;
      if (id === 'omega') return (st.bossKills.seraph || 0) > 0;
    }
    return false;
  },

  allShipsUnlocked() {
    return Object.keys(CONFIG.SHIPS).every((id) => this.shipUnlocked(id));
  },

  // ---- lifetime tracking ----
  recordKill(game, type) {
    const st = this.data.stats;
    st.kills++;
    st.killsByType[type] = (st.killsByType[type] || 0) + 1;
    if (st.kills === 1) this.award(game, 'first_blood');
    if (st.kills >= 10000) this.award(game, 'kills_10k');
  },

  recordBossKill(game, bossId) {
    const st = this.data.stats;
    st.bossKills[bossId] = (st.bossKills[bossId] || 0) + 1;
    this.save();
    if (this.allShipsUnlocked()) this.award(game, 'roster');
  },

  onRunEnd(game) {
    const st = this.data.stats;
    const run = game.run;
    st.runs++;
    st.timePlayed += run.time;
    st.totalLevels += run.level;
    st.grazes += run.grazes;
    if (run.score > st.bestScore) st.bestScore = run.score;
    if (run.wave > st.bestWave) st.bestWave = run.wave;
    this.save();
    if (this.allShipsUnlocked()) this.award(game, 'roster');
  },
};
