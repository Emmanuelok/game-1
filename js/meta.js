// ============================================================================
// HOTWIRE — meta.js
// Persistence: cash, stats, settings, garage. localStorage with fallback.
// ============================================================================

const Meta = {
  data: null,
  _mem: null,

  defaults() {
    return {
      version: CONFIG.VERSION,
      money: 150,
      bestRace: 0,
      ownedTiers: { junker: true },
      settings: { master: 0.8, sfx: 0.85, radio: 0.7, draw: 1, quality: 1 },
      stats: {
        missionsDone: 0, carsWrecked: 0, pedsHit: 0, copsEvaded: 0,
        timesBusted: 0, timesWasted: 0, distanceDriven: 0, timePlayed: 0,
      },
    };
  },

  load() {
    let raw = null;
    try { raw = window.localStorage.getItem(CONFIG.SAVE_KEY); }
    catch (e) { raw = this._mem; }
    if (raw) {
      try {
        const p = JSON.parse(raw);
        this.data = Object.assign(this.defaults(), p);
        this.data.settings = Object.assign(this.defaults().settings, p.settings || {});
        this.data.stats = Object.assign(this.defaults().stats, p.stats || {});
        this.data.ownedTiers = Object.assign({ junker: true }, p.ownedTiers || {});
      } catch (e) { this.data = this.defaults(); }
    } else this.data = this.defaults();
    this.apply();
  },

  save() {
    const raw = JSON.stringify(this.data);
    try { window.localStorage.setItem(CONFIG.SAVE_KEY, raw); }
    catch (e) { this._mem = raw; }
  },

  apply() {
    const s = this.data.settings;
    Sound.setVolumes(s.master, s.sfx, s.radio);
  },
};
