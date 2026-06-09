// ============================================================================
// VOIDSTORM — util.js
// Math, randomness, easing, pooling, text helpers.
// ============================================================================

const Util = {
  TAU: Math.PI * 2,

  rand(a, b) { return a + Math.random() * (b - a); },
  randInt(a, b) { return Math.floor(a + Math.random() * (b - a + 1)); },
  choice(arr) { return arr[Math.floor(Math.random() * arr.length)]; },
  chance(p) { return Math.random() < p; },

  clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); },
  lerp(a, b, t) { return a + (b - a) * t; },
  // frame-rate independent smoothing: returns interpolant for this frame
  damp(rate, dt) { return 1 - Math.exp(-rate * dt); },

  dist2(ax, ay, bx, by) { const dx = bx - ax, dy = by - ay; return dx * dx + dy * dy; },
  dist(ax, ay, bx, by) { return Math.sqrt(Util.dist2(ax, ay, bx, by)); },
  angleTo(ax, ay, bx, by) { return Math.atan2(by - ay, bx - ax); },
  angleLerp(a, b, t) {
    let d = (b - a) % Util.TAU;
    if (d > Math.PI) d -= Util.TAU;
    if (d < -Math.PI) d += Util.TAU;
    return a + d * t;
  },

  // squared distance from point P to segment AB (for beam collisions)
  segDist2(px, py, ax, ay, bx, by) {
    const abx = bx - ax, aby = by - ay;
    const apx = px - ax, apy = py - ay;
    const len2 = abx * abx + aby * aby;
    let t = len2 > 0 ? (apx * abx + apy * aby) / len2 : 0;
    t = Util.clamp(t, 0, 1);
    const cx = ax + abx * t, cy = ay + aby * t;
    return Util.dist2(px, py, cx, cy);
  },

  easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); },
  easeOutBack(t) { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
  easeInQuad(t) { return t * t; },

  formatTime(s) {
    s = Math.max(0, Math.floor(s));
    const m = Math.floor(s / 60), ss = s % 60;
    return m + ':' + (ss < 10 ? '0' : '') + ss;
  },
  formatNum(n) {
    n = Math.floor(n);
    if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e4) return (n / 1e3).toFixed(1) + 'K';
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  },

  // weighted pick from [{...item, weight}] — returns item
  weightedPick(items) {
    let total = 0;
    for (let i = 0; i < items.length; i++) total += items[i].weight;
    let r = Math.random() * total;
    for (let i = 0; i < items.length; i++) {
      r -= items[i].weight;
      if (r <= 0) return items[i];
    }
    return items[items.length - 1];
  },

  // simple word-wrap for canvas text; returns array of lines
  wrapText(ctx, text, maxWidth) {
    const words = String(text).split(' ');
    const lines = [];
    let line = '';
    for (let i = 0; i < words.length; i++) {
      const test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = words[i];
      } else line = test;
    }
    if (line) lines.push(line);
    return lines;
  },
};

// Generic object pool. factory() creates, reset(obj, ...args) re-initializes.
class Pool {
  constructor(factory, reset, initial = 64) {
    this.factory = factory;
    this.reset = reset;
    this.free = [];
    this.active = [];
    for (let i = 0; i < initial; i++) this.free.push(factory());
  }
  spawn(...args) {
    const obj = this.free.length ? this.free.pop() : this.factory();
    this.reset(obj, ...args);
    obj._dead = false;
    this.active.push(obj);
    return obj;
  }
  // call fn(obj, dt) for each; fn or obj sets obj._dead=true to recycle
  update(dt, fn) {
    const a = this.active;
    for (let i = a.length - 1; i >= 0; i--) {
      const o = a[i];
      fn(o, dt);
      if (o._dead) {
        a[i] = a[a.length - 1];
        a.pop();
        this.free.push(o);
      }
    }
  }
  clear() {
    while (this.active.length) this.free.push(this.active.pop());
  }
  get count() { return this.active.length; }
}
