// ============================================================================
// VOIDSTORM — audio.js
// Fully procedural audio: every sound effect is synthesized live, and the
// soundtrack is a generative sequencer whose layers react to danger level.
// No audio files. No dependencies. Pure WebAudio.
// ============================================================================

const Sound = {
  ctx: null,
  master: null,
  musicBus: null,
  sfxBus: null,
  noiseBuf: null,
  enabled: true,

  vols: { master: 0.8, music: 0.7, sfx: 0.8 },

  // music state
  mode: null,          // 'menu' | 'game' | 'boss' | null
  intensity: 0.2,      // 0..1 danger level, gates instrument layers
  bpm: 112,
  step: 0,
  nextNoteTime: 0,
  timer: null,
  ladder: 0,           // pickup pitch ladder
  ladderTime: 0,
  muted: false,

  // D minor progression: Dm — Bb — F — C
  BASS_ROOTS: [38, 34, 41, 36],
  CHORDS: [
    [62, 65, 69, 74],   // D F A D
    [58, 62, 65, 70],   // Bb D F Bb
    [57, 60, 65, 69],   // A C F A  (F inversion, keeps voicing tight)
    [60, 64, 67, 72],   // C E G C
  ],

  unlock() {
    if (this.ctx) { try { this.ctx.resume(); } catch (e) {} return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { this.enabled = false; return; }
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.musicBus = this.ctx.createGain();
      this.musicBus.connect(this.master);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.connect(this.master);
      this.applyVolumes();

      // shared noise buffer (1s white noise)
      const len = Math.floor(this.ctx.sampleRate * 1);
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      this.nextNoteTime = this.ctx.currentTime + 0.1;
      this.timer = setInterval(() => this.musicTick(), 30);
    } catch (e) { this.enabled = false; }
  },

  setVolumes(m, mu, s) {
    this.vols.master = m; this.vols.music = mu; this.vols.sfx = s;
    this.applyVolumes();
  },
  applyVolumes() {
    if (!this.ctx) return;
    this.master.gain.value = this.muted ? 0 : this.vols.master;
    this.musicBus.gain.value = this.vols.music * 0.55;
    this.sfxBus.gain.value = this.vols.sfx;
  },
  toggleMute() { this.muted = !this.muted; this.applyVolumes(); return this.muted; },

  setMode(mode) {
    this.mode = mode;
    this.bpm = mode === 'boss' ? 126 : (mode === 'menu' ? 96 : 112);
  },
  setIntensity(x) { this.intensity = Util.clamp(x, 0, 1); },

  // briefly duck music (on player hit) for impact
  duck() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const g = this.musicBus.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(this.vols.music * 0.1, t);
    g.linearRampToValueAtTime(this.vols.music * 0.55, t + 1.1);
  },

  // ---------- synth primitives ----------

  tone(opts) {
    if (!this.ctx || !this.enabled) return;
    const t0 = (opts.at !== undefined) ? opts.at : this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = opts.type || 'sine';
    o.frequency.setValueAtTime(opts.freq, t0);
    if (opts.slide !== undefined) {
      o.frequency.exponentialRampToValueAtTime(Math.max(1, opts.slide), t0 + (opts.dur || 0.2));
    }
    const peak = opts.vol !== undefined ? opts.vol : 0.2;
    const a = opts.attack || 0.004;
    const dur = opts.dur || 0.2;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = o;
    if (opts.filter) {
      const f = this.ctx.createBiquadFilter();
      f.type = opts.filter.type || 'lowpass';
      f.frequency.setValueAtTime(opts.filter.freq || 1200, t0);
      if (opts.filter.slide !== undefined) {
        f.frequency.exponentialRampToValueAtTime(Math.max(10, opts.filter.slide), t0 + dur);
      }
      o.connect(f); node = f;
    }
    node.connect(g);
    g.connect(opts.bus || this.sfxBus);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  },

  noise(opts) {
    if (!this.ctx || !this.enabled || !this.noiseBuf) return;
    const t0 = (opts.at !== undefined) ? opts.at : this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const g = this.ctx.createGain();
    const peak = opts.vol !== undefined ? opts.vol : 0.2;
    const dur = opts.dur || 0.2;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + (opts.attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const f = this.ctx.createBiquadFilter();
    f.type = opts.type || 'lowpass';
    f.frequency.setValueAtTime(opts.freq || 1000, t0);
    if (opts.slide !== undefined) {
      f.frequency.exponentialRampToValueAtTime(Math.max(10, opts.slide), t0 + dur);
    }
    f.Q.value = opts.q || 0.8;
    src.connect(f); f.connect(g); g.connect(opts.bus || this.sfxBus);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  },

  midi(m) { return 440 * Math.pow(2, (m - 69) / 12); },

  // ---------- sound effects ----------

  sfx(name, opt) {
    if (!this.ctx || !this.enabled) return;
    const fn = this.FX[name];
    if (fn) fn.call(this, opt || {});
  },

  // pickup pitch ladder — consecutive pickups climb a scale (pure dopamine)
  pickup() {
    if (!this.ctx) return;
    const now = performance.now() / 1000;
    if (now - this.ladderTime > 1.4) this.ladder = 0;
    this.ladderTime = now;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31, 33, 36];
    const idx = Math.min(this.ladder, scale.length - 1);
    this.ladder++;
    const f = this.midi(74 + scale[idx]);
    this.tone({ freq: f, type: 'sine', dur: 0.13, vol: 0.16 });
    this.tone({ freq: f * 2, type: 'sine', dur: 0.08, vol: 0.05 });
  },

  // ---------- generative soundtrack ----------

  musicTick() {
    if (!this.ctx || !this.mode || this.muted) {
      if (this.ctx) this.nextNoteTime = this.ctx.currentTime + 0.05;
      return;
    }
    const ahead = 0.14;
    const stepDur = 60 / this.bpm / 4; // 16th notes
    while (this.nextNoteTime < this.ctx.currentTime + ahead) {
      this.scheduleStep(this.step, this.nextNoteTime, stepDur);
      this.nextNoteTime += stepDur;
      this.step++;
    }
  },

  scheduleStep(step, t, stepDur) {
    const s16 = step % 16;
    const bar = Math.floor(step / 16) % 4;
    const chord = this.CHORDS[bar];
    const root = this.BASS_ROOTS[bar];
    const inten = this.mode === 'menu' ? 0.15 : (this.mode === 'boss' ? Math.max(0.85, this.intensity) : this.intensity);
    const mb = this.musicBus;

    // PAD — always on; two detuned triangles, swells each bar
    if (s16 === 0) {
      const barDur = stepDur * 16;
      for (let i = 0; i < 3; i++) {
        const f = this.midi(chord[i] - 12);
        this.tone({ at: t, freq: f, type: 'triangle', dur: barDur * 0.95, attack: barDur * 0.3, vol: 0.05, bus: mb, filter: { type: 'lowpass', freq: 900 + inten * 1400 } });
        this.tone({ at: t, freq: f * 1.005, type: 'triangle', dur: barDur * 0.95, attack: barDur * 0.3, vol: 0.04, bus: mb });
      }
    }
    // ARP — plucky 16ths cycling chord tones
    const arpGate = this.mode === 'menu' ? (s16 % 4 === 0) : (inten >= 0.8 ? true : s16 % 2 === 0);
    if (inten >= 0.1 && arpGate) {
      const tones = chord;
      const note = tones[(Math.floor(step / (inten >= 0.8 ? 1 : 2))) % tones.length];
      this.tone({ at: t, freq: this.midi(note), type: 'square', dur: 0.12, vol: 0.035 + inten * 0.03, bus: mb, filter: { type: 'lowpass', freq: 1200 + inten * 2600, slide: 300 } });
    }
    // BASS — syncopated saw through lowpass
    if (inten >= 0.3 && (s16 === 0 || s16 === 6 || s16 === 8 || s16 === 14)) {
      const m = s16 === 14 ? root + 7 : root;
      this.tone({ at: t, freq: this.midi(m), type: 'sawtooth', dur: stepDur * 1.8, vol: 0.11, bus: mb, filter: { type: 'lowpass', freq: 300 + inten * 500 } });
    }
    // KICK — four on the floor
    if (inten >= 0.48 && s16 % 4 === 0) {
      this.tone({ at: t, freq: 140, slide: 38, type: 'sine', dur: 0.13, vol: 0.32, bus: mb });
    }
    // HAT — offbeat shimmer
    if (inten >= 0.6 && (this.mode === 'boss' ? s16 % 2 === 1 : s16 % 4 === 2)) {
      this.noise({ at: t, type: 'highpass', freq: 6500, dur: 0.035, vol: 0.05, bus: mb });
    }
    // BOSS SIREN — slow dissonant wail on top
    if (this.mode === 'boss' && s16 === 8) {
      this.tone({ at: t, freq: this.midi(root + 36), slide: this.midi(root + 35), type: 'sawtooth', dur: stepDur * 8, attack: 0.2, vol: 0.025, bus: mb, filter: { type: 'lowpass', freq: 2000 } });
    }
  },
};

// SFX recipe book — each entry synthesizes one effect.
Sound.FX = {
  shoot(o) {
    const f = Util.rand(820, 920) * (o.pitch || 1);
    this.tone({ freq: f, slide: f * 0.4, type: 'square', dur: 0.09, vol: 0.07, filter: { type: 'lowpass', freq: 2600 } });
  },
  missile() {
    this.noise({ type: 'bandpass', freq: 900, slide: 2400, dur: 0.3, vol: 0.1, q: 2 });
  },
  laser() {
    this.tone({ freq: 1800, slide: 220, type: 'sawtooth', dur: 0.35, vol: 0.16, filter: { type: 'lowpass', freq: 3200, slide: 500 } });
    this.noise({ type: 'highpass', freq: 3000, dur: 0.2, vol: 0.06 });
  },
  zap() {
    this.tone({ freq: Util.rand(1300, 1600), slide: 300, type: 'sawtooth', dur: 0.08, vol: 0.06 });
  },
  hit() {
    this.tone({ freq: Util.rand(380, 460), slide: 120, type: 'triangle', dur: 0.06, vol: 0.09 });
  },
  die() {
    this.noise({ type: 'lowpass', freq: 2200, slide: 300, dur: 0.18, vol: 0.16 });
    this.tone({ freq: Util.rand(300, 380), slide: 60, type: 'square', dur: 0.15, vol: 0.08 });
  },
  bigdie() {
    this.noise({ type: 'lowpass', freq: 1600, slide: 120, dur: 0.5, vol: 0.3 });
    this.tone({ freq: 160, slide: 36, type: 'sine', dur: 0.4, vol: 0.3 });
  },
  explode() {
    this.noise({ type: 'lowpass', freq: 1200, slide: 80, dur: 0.45, vol: 0.26 });
    this.tone({ freq: 110, slide: 30, type: 'sine', dur: 0.35, vol: 0.26 });
  },
  playerHit() {
    this.noise({ type: 'lowpass', freq: 900, slide: 100, dur: 0.4, vol: 0.34 });
    this.tone({ freq: 220, slide: 50, type: 'sawtooth', dur: 0.3, vol: 0.2 });
    this.duck();
  },
  shieldBreak() {
    this.tone({ freq: 900, slide: 200, type: 'triangle', dur: 0.25, vol: 0.2 });
    this.noise({ type: 'highpass', freq: 2000, dur: 0.25, vol: 0.12 });
  },
  dash() {
    this.noise({ type: 'bandpass', freq: 600, slide: 2600, dur: 0.18, vol: 0.13, q: 1.5 });
  },
  graze() {
    this.tone({ freq: Util.rand(2300, 2600), type: 'sine', dur: 0.05, vol: 0.05 });
  },
  heal() {
    this.tone({ freq: 520, slide: 780, type: 'sine', dur: 0.2, vol: 0.12 });
  },
  levelup() {
    const seq = [62, 66, 69, 74, 78];
    for (let i = 0; i < seq.length; i++) {
      this.tone({ at: this.ctx.currentTime + i * 0.07, freq: this.midi(seq[i]), type: 'square', dur: 0.16, vol: 0.1, filter: { type: 'lowpass', freq: 2800 } });
    }
  },
  card() {
    this.tone({ freq: 740, slide: 1100, type: 'triangle', dur: 0.14, vol: 0.14 });
    this.tone({ at: this.ctx.currentTime + 0.07, freq: 1480, type: 'sine', dur: 0.12, vol: 0.08 });
  },
  legendary() {
    const seq = [50, 57, 62, 66, 74, 86];
    for (let i = 0; i < seq.length; i++) {
      this.tone({ at: this.ctx.currentTime + i * 0.09, freq: this.midi(seq[i]), type: 'sawtooth', dur: 0.3, vol: 0.09, filter: { type: 'lowpass', freq: 2200 } });
    }
  },
  hover() { this.tone({ freq: 1900, type: 'sine', dur: 0.03, vol: 0.025 }); },
  click() { this.tone({ freq: 1200, slide: 700, type: 'triangle', dur: 0.07, vol: 0.09 }); },
  denied() { this.tone({ freq: 180, slide: 120, type: 'square', dur: 0.16, vol: 0.1 }); },
  bomb() {
    this.tone({ freq: 60, slide: 28, type: 'sine', dur: 1.0, vol: 0.5 });
    this.noise({ type: 'lowpass', freq: 2400, slide: 60, dur: 0.9, vol: 0.34 });
    this.tone({ freq: 1200, slide: 80, type: 'sawtooth', dur: 0.5, vol: 0.1 });
  },
  alarm() {
    for (let i = 0; i < 3; i++) {
      this.tone({ at: this.ctx.currentTime + i * 0.35, freq: 520, slide: 380, type: 'sawtooth', dur: 0.3, vol: 0.12, filter: { type: 'lowpass', freq: 1600 } });
    }
  },
  bossDie() {
    this.tone({ freq: 90, slide: 20, type: 'sine', dur: 1.4, vol: 0.5 });
    this.noise({ type: 'lowpass', freq: 3000, slide: 50, dur: 1.4, vol: 0.3 });
    const seq = [74, 69, 66, 62, 50];
    for (let i = 0; i < seq.length; i++) {
      this.tone({ at: this.ctx.currentTime + 0.3 + i * 0.12, freq: this.midi(seq[i]), type: 'triangle', dur: 0.3, vol: 0.08 });
    }
  },
  achievement() {
    const seq = [69, 74, 81];
    for (let i = 0; i < seq.length; i++) {
      this.tone({ at: this.ctx.currentTime + i * 0.1, freq: this.midi(seq[i]), type: 'sine', dur: 0.25, vol: 0.1 });
    }
  },
  countdown() { this.tone({ freq: 660, type: 'sine', dur: 0.1, vol: 0.1 }); },
  engage() { this.tone({ freq: 990, slide: 1320, type: 'square', dur: 0.25, vol: 0.12, filter: { type: 'lowpass', freq: 2400 } }); },
  revive() {
    const seq = [50, 62, 69, 74, 81, 86];
    for (let i = 0; i < seq.length; i++) {
      this.tone({ at: this.ctx.currentTime + i * 0.06, freq: this.midi(seq[i]), type: 'sine', dur: 0.3, vol: 0.1 });
    }
  },
  gameover() {
    const seq = [62, 58, 53, 50];
    for (let i = 0; i < seq.length; i++) {
      this.tone({ at: this.ctx.currentTime + i * 0.3, freq: this.midi(seq[i]), type: 'triangle', dur: 0.5, vol: 0.12 });
    }
    this.noise({ type: 'lowpass', freq: 500, slide: 60, dur: 1.6, vol: 0.14 });
  },
};
