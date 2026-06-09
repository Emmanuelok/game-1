// ============================================================================
// HOTWIRE — audio.js
// Procedural city audio: engine loop that follows your RPM, sirens, crashes,
// gunshots — and three fully generative in-car RADIO STATIONS. No files.
// ============================================================================

const Sound = {
  ctx: null,
  master: null, sfxBus: null, radioBus: null,
  noiseBuf: null,
  enabled: true,
  muted: false,
  vols: { master: 0.8, sfx: 0.85, radio: 0.7 },

  // radio
  station: 1,                 // index into CONFIG.RADIO
  step: 0,
  nextNoteTime: 0,
  radioAudible: false,

  // engine loop nodes
  eng: null,

  unlock() {
    if (this.ctx) { try { this.ctx.resume(); } catch (e) {} return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { this.enabled = false; return; }
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.connect(this.master);
      this.radioBus = this.ctx.createGain();
      this.radioBus.connect(this.master);
      this.applyVolumes();

      const len = Math.floor(this.ctx.sampleRate);
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      this.nextNoteTime = this.ctx.currentTime + 0.1;
      setInterval(() => this.radioTick(), 30);
    } catch (e) { this.enabled = false; }
  },

  applyVolumes() {
    if (!this.ctx) return;
    this.master.gain.value = this.muted ? 0 : this.vols.master;
    this.sfxBus.gain.value = this.vols.sfx;
    this.radioBus.gain.value = this.radioAudible ? this.vols.radio * 0.5 : 0;
  },
  setVolumes(m, s, r) { this.vols = { master: m, sfx: s, radio: r }; this.applyVolumes(); },
  toggleMute() { this.muted = !this.muted; this.applyVolumes(); return this.muted; },
  setRadioAudible(on) { this.radioAudible = on; this.applyVolumes(); },

  nextStation() {
    this.station = (this.station + 1) % CONFIG.RADIO.length;
    this.sfx('click');
    return CONFIG.RADIO[this.station];
  },

  // ---------- primitives (distance-aware) ----------
  _vol(base, opt) {
    let v = base;
    if (opt && opt.dist !== undefined) v *= Util.clamp(1 - opt.dist / 140, 0, 1);
    if (opt && opt.mag !== undefined) v *= Util.clamp(opt.mag, 0.2, 1.4);
    return v;
  },

  tone(o) {
    if (!this.ctx || !this.enabled) return;
    const t0 = o.at !== undefined ? o.at : this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.freq, t0);
    if (o.slide !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.slide), t0 + (o.dur || 0.2));
    const dur = o.dur || 0.2;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(o.vol !== undefined ? o.vol : 0.2, t0 + (o.attack || 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = osc;
    if (o.filter) {
      const f = this.ctx.createBiquadFilter();
      f.type = o.filter.type || 'lowpass';
      f.frequency.setValueAtTime(o.filter.freq || 1200, t0);
      if (o.filter.slide !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.filter.slide), t0 + dur);
      f.Q.value = o.filter.q || 0.8;
      osc.connect(f); node = f;
    }
    node.connect(g);
    g.connect(o.bus || this.sfxBus);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  },

  noise(o) {
    if (!this.ctx || !this.enabled || !this.noiseBuf) return;
    const t0 = o.at !== undefined ? o.at : this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const g = this.ctx.createGain();
    const dur = o.dur || 0.2;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(o.vol !== undefined ? o.vol : 0.2, t0 + (o.attack || 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const f = this.ctx.createBiquadFilter();
    f.type = o.type || 'lowpass';
    f.frequency.setValueAtTime(o.freq || 1000, t0);
    if (o.slide !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.slide), t0 + dur);
    f.Q.value = o.q || 0.8;
    src.connect(f); f.connect(g); g.connect(o.bus || this.sfxBus);
    src.start(t0); src.stop(t0 + dur + 0.05);
  },

  midi(m) { return 440 * Math.pow(2, (m - 69) / 12); },

  sfx(name, opt) {
    if (!this.ctx || !this.enabled) return;
    const fn = this.FX[name];
    if (fn) fn.call(this, opt || {});
  },

  // ---------- engine loop ----------
  engineStart() {
    if (!this.ctx || this.eng) return;
    try {
      const osc = this.ctx.createOscillator();
      const sub = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const f = this.ctx.createBiquadFilter();
      osc.type = 'sawtooth'; sub.type = 'square';
      osc.frequency.value = 55; sub.frequency.value = 27;
      f.type = 'lowpass'; f.frequency.value = 320; f.Q.value = 1.5;
      g.gain.value = 0;
      osc.connect(f); sub.connect(f); f.connect(g); g.connect(this.sfxBus);
      osc.start(); sub.start();
      this.eng = { osc, sub, g, f };
    } catch (e) {}
  },
  engineUpdate(speedNorm, throttle) {
    if (!this.eng) return;
    const rpm = 0.15 + speedNorm * 0.85;
    this.eng.osc.frequency.value = 45 + rpm * 160 + Math.sin(performance.now() / 60) * 3;
    this.eng.sub.frequency.value = 22 + rpm * 70;
    this.eng.f.frequency.value = 250 + rpm * 900 + (throttle > 0 ? 250 : 0);
    this.eng.g.gain.value = 0.05 + rpm * 0.10 + (throttle > 0 ? 0.05 : 0);
  },
  engineStop() {
    if (!this.eng) return;
    try { this.eng.osc.stop(); this.eng.sub.stop(); } catch (e) {}
    this.eng = null;
  },

  // ---------- generative radio ----------
  radioTick() {
    const st = CONFIG.RADIO[this.station];
    if (!this.ctx || !st || st.id === 'off') {
      if (this.ctx) this.nextNoteTime = this.ctx.currentTime + 0.05;
      return;
    }
    const stepDur = 60 / st.bpm / 4;
    while (this.nextNoteTime < this.ctx.currentTime + 0.14) {
      this.scheduleStep(st, this.step, this.nextNoteTime, stepDur);
      this.nextNoteTime += stepDur;
      this.step++;
    }
  },

  scheduleStep(st, step, t, stepDur) {
    const s16 = step % 16;
    const bar = Math.floor(step / 16) % 4;
    const rb = this.radioBus;

    if (st.mood === 'drive') {
      // synthwave: Dm — Bb — F — C
      const roots = [38, 34, 41, 36];
      const chords = [[62, 65, 69], [58, 62, 65], [57, 60, 65], [60, 64, 67]];
      if (s16 === 0) {
        for (const n of chords[bar]) {
          this.tone({ at: t, freq: this.midi(n - 12), type: 'triangle', dur: stepDur * 15, attack: stepDur * 4, vol: 0.05, bus: rb, filter: { freq: 1400 } });
        }
      }
      if (s16 % 2 === 0) {
        const n = chords[bar][(step / 2) % 3];
        this.tone({ at: t, freq: this.midi(n + 12), type: 'square', dur: 0.11, vol: 0.04, bus: rb, filter: { freq: 2400, slide: 400 } });
      }
      if (s16 === 0 || s16 === 6 || s16 === 8 || s16 === 14) {
        this.tone({ at: t, freq: this.midi(roots[bar]), type: 'sawtooth', dur: stepDur * 1.8, vol: 0.10, bus: rb, filter: { freq: 600 } });
      }
      if (s16 % 4 === 0) this.tone({ at: t, freq: 130, slide: 40, type: 'sine', dur: 0.12, vol: 0.26, bus: rb });
      if (s16 % 4 === 2) this.noise({ at: t, type: 'highpass', freq: 7000, dur: 0.03, vol: 0.04, bus: rb });
    } else if (st.mood === 'chill') {
      // late-night jazz-ish: m7 voicings, brushed, sparse
      const chords = [[57, 60, 64, 67], [55, 58, 62, 65], [53, 57, 60, 64], [55, 59, 62, 65]];
      if (s16 === 0) {
        for (const n of chords[bar]) {
          this.tone({ at: t + Util.rand(0, 0.04), freq: this.midi(n), type: 'sine', dur: stepDur * 14, attack: stepDur * 3, vol: 0.045, bus: rb });
        }
        this.tone({ at: t, freq: this.midi(chords[bar][0] - 24), type: 'sine', dur: stepDur * 7, vol: 0.11, bus: rb });
      }
      if (s16 === 8) this.tone({ at: t, freq: this.midi(chords[bar][1] - 24), type: 'sine', dur: stepDur * 6, vol: 0.09, bus: rb });
      if (s16 % 8 === 4) this.noise({ at: t, type: 'bandpass', freq: 5000, dur: 0.09, vol: 0.025, bus: rb, q: 0.5 });
      if (Util.chance(0.12) && s16 % 2 === 0) {
        const n = Util.choice(chords[bar]);
        this.tone({ at: t, freq: this.midi(n + 12), type: 'triangle', dur: 0.3, vol: 0.035, bus: rb });
      }
    } else { // rave
      const root = [33, 33, 31, 36][bar];
      if (s16 % 4 === 0) this.tone({ at: t, freq: 150, slide: 42, type: 'sine', dur: 0.14, vol: 0.3, bus: rb });
      if (s16 % 4 === 2) this.noise({ at: t, type: 'highpass', freq: 6000, dur: 0.06, vol: 0.06, bus: rb });
      if (s16 === 4 || s16 === 12) this.noise({ at: t, type: 'bandpass', freq: 1800, dur: 0.12, vol: 0.08, bus: rb, q: 1.2 });
      // acid line
      const acid = [0, 12, 3, 0, 7, 12, 10, 3];
      const n = root + acid[(step % 8)];
      this.tone({ at: t, freq: this.midi(n + 12), type: 'sawtooth', dur: stepDur * 0.9, vol: 0.06, bus: rb, filter: { freq: 300 + (step % 16) * 160, slide: 250, q: 6 } });
    }
  },
};

// ---------- SFX recipes ----------
Sound.FX = {
  gunshot(o) {
    this.noise({ type: 'lowpass', freq: 3200, slide: 300, dur: 0.13, vol: this._vol(0.3, o) });
    this.tone({ freq: 220, slide: 60, type: 'square', dur: 0.08, vol: this._vol(0.12, o) });
  },
  ricochet(o) { this.tone({ freq: Util.rand(1800, 2400), slide: 500, type: 'sine', dur: 0.1, vol: this._vol(0.05, o) }); },
  crash(o) {
    this.noise({ type: 'lowpass', freq: 1400, slide: 150, dur: 0.3, vol: this._vol(0.3, o) });
    this.tone({ freq: 90, slide: 35, type: 'sine', dur: 0.22, vol: this._vol(0.2, o) });
  },
  thud(o) {
    this.tone({ freq: 120, slide: 45, type: 'sine', dur: 0.15, vol: this._vol(0.25, o) });
    this.noise({ type: 'lowpass', freq: 600, dur: 0.12, vol: this._vol(0.12, o) });
  },
  explosion(o) {
    this.tone({ freq: 70, slide: 24, type: 'sine', dur: 1.0, vol: this._vol(0.5, o) });
    this.noise({ type: 'lowpass', freq: 2600, slide: 70, dur: 0.9, vol: this._vol(0.36, o) });
  },
  horn(o) {
    const f = Util.choice([392, 440, 466]);
    this.tone({ freq: f, type: 'square', dur: 0.35, vol: this._vol(0.07, o), filter: { freq: 1200 } });
    this.tone({ freq: f * 1.26, type: 'square', dur: 0.35, vol: this._vol(0.05, o), filter: { freq: 1200 } });
  },
  siren(o) {
    this.tone({ freq: 660, slide: 880, type: 'sawtooth', dur: 0.6, vol: this._vol(0.09, o), filter: { freq: 1800 } });
    this.tone({ at: this.ctx.currentTime + 0.62, freq: 880, slide: 660, type: 'sawtooth', dur: 0.6, vol: this._vol(0.09, o), filter: { freq: 1800 } });
  },
  scream(o) { this.tone({ freq: Util.rand(700, 950), slide: 420, type: 'sawtooth', dur: 0.28, vol: this._vol(0.07, o), filter: { freq: 2200 } }); },
  skid(o) { this.noise({ type: 'bandpass', freq: 1100, dur: 0.25, vol: this._vol(0.08, o), q: 2 }); },
  doorOpen() { this.tone({ freq: 300, slide: 480, type: 'triangle', dur: 0.12, vol: 0.12 }); },
  doorClose() { this.tone({ freq: 480, slide: 240, type: 'triangle', dur: 0.1, vol: 0.14 }); this.noise({ type: 'lowpass', freq: 800, dur: 0.07, vol: 0.1 }); },
  money() {
    this.tone({ freq: 1320, type: 'sine', dur: 0.09, vol: 0.12 });
    this.tone({ at: this.ctx.currentTime + 0.08, freq: 1760, type: 'sine', dur: 0.14, vol: 0.12 });
  },
  checkpoint() { this.tone({ freq: 880, slide: 1320, type: 'square', dur: 0.15, vol: 0.12, filter: { freq: 2600 } }); },
  countdown() { this.tone({ freq: 660, type: 'sine', dur: 0.12, vol: 0.14 }); },
  go() { this.tone({ freq: 990, slide: 1320, type: 'square', dur: 0.3, vol: 0.15, filter: { freq: 2800 } }); },
  missionStart() {
    const seq = [62, 66, 69, 74];
    for (let i = 0; i < seq.length; i++) this.tone({ at: this.ctx.currentTime + i * 0.08, freq: this.midi(seq[i]), type: 'square', dur: 0.18, vol: 0.09, filter: { freq: 2400 } });
  },
  missionDone() {
    const seq = [69, 74, 78, 81, 86];
    for (let i = 0; i < seq.length; i++) this.tone({ at: this.ctx.currentTime + i * 0.09, freq: this.midi(seq[i]), type: 'triangle', dur: 0.25, vol: 0.11 });
  },
  missionFail() {
    const seq = [62, 58, 55, 50];
    for (let i = 0; i < seq.length; i++) this.tone({ at: this.ctx.currentTime + i * 0.16, freq: this.midi(seq[i]), type: 'triangle', dur: 0.3, vol: 0.1 });
  },
  wantedUp() {
    this.tone({ freq: 440, slide: 880, type: 'sawtooth', dur: 0.25, vol: 0.12, filter: { freq: 1600 } });
    this.tone({ at: this.ctx.currentTime + 0.1, freq: 587, slide: 1174, type: 'sawtooth', dur: 0.25, vol: 0.1, filter: { freq: 1600 } });
  },
  busted() {
    const seq = [50, 50, 49, 45];
    for (let i = 0; i < seq.length; i++) this.tone({ at: this.ctx.currentTime + i * 0.22, freq: this.midi(seq[i]), type: 'sawtooth', dur: 0.35, vol: 0.13, filter: { freq: 900 } });
  },
  wasted() {
    this.tone({ freq: 140, slide: 35, type: 'sawtooth', dur: 1.6, vol: 0.2, filter: { freq: 600, slide: 80 } });
    this.noise({ type: 'lowpass', freq: 400, slide: 60, dur: 1.4, vol: 0.12 });
  },
  rumble() { this.tone({ freq: 50, slide: 30, type: 'sine', dur: 0.25, vol: 0.3 }); },
  click() { this.tone({ freq: 1200, slide: 700, type: 'triangle', dur: 0.06, vol: 0.09 }); },
  hover() { this.tone({ freq: 1900, type: 'sine', dur: 0.03, vol: 0.02 }); },
};
