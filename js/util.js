// ============================================================================
// HOTWIRE — util.js
// Scalar math, randomness, easing, formatting, object pool.
// ============================================================================

const Util = {
  TAU: Math.PI * 2,

  rand(a, b) { return a + Math.random() * (b - a); },
  randInt(a, b) { return Math.floor(a + Math.random() * (b - a + 1)); },
  choice(arr) { return arr[Math.floor(Math.random() * arr.length)]; },
  chance(p) { return Math.random() < p; },

  clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); },
  lerp(a, b, t) { return a + (b - a) * t; },
  damp(rate, dt) { return 1 - Math.exp(-rate * dt); },

  dist2(ax, az, bx, bz) { const dx = bx - ax, dz = bz - az; return dx * dx + dz * dz; },
  dist(ax, az, bx, bz) { return Math.sqrt(Util.dist2(ax, az, bx, bz)); },

  angleLerp(a, b, t) {
    let d = (b - a) % Util.TAU;
    if (d > Math.PI) d -= Util.TAU;
    if (d < -Math.PI) d += Util.TAU;
    return a + d * t;
  },
  angleDiff(a, b) {
    let d = (b - a) % Util.TAU;
    if (d > Math.PI) d -= Util.TAU;
    if (d < -Math.PI) d += Util.TAU;
    return d;
  },

  easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); },

  formatMoney(n) { return '$' + String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); },
  formatTime(s) {
    s = Math.max(0, s);
    const m = Math.floor(s / 60), ss = Math.floor(s % 60);
    return m + ':' + (ss < 10 ? '0' : '') + ss;
  },

  // point-in-AABB (xz plane) with padding
  inBox(px, pz, box, pad = 0) {
    return px > box.x0 - pad && px < box.x1 + pad && pz > box.z0 - pad && pz < box.z1 + pad;
  },

  // push a circle (px,pz,r) out of an AABB; returns corrected [x, z] or null
  circleVsBox(px, pz, r, box) {
    const cx = Util.clamp(px, box.x0, box.x1);
    const cz = Util.clamp(pz, box.z0, box.z1);
    const dx = px - cx, dz = pz - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) return null;
    if (d2 > 1e-6) {
      const d = Math.sqrt(d2);
      return [cx + (dx / d) * r, cz + (dz / d) * r];
    }
    // center inside the box: push out along smallest axis
    const left = px - box.x0, right = box.x1 - px;
    const near = pz - box.z0, far = box.z1 - pz;
    const m = Math.min(left, right, near, far);
    if (m === left) return [box.x0 - r, pz];
    if (m === right) return [box.x1 + r, pz];
    if (m === near) return [px, box.z0 - r];
    return [px, box.z1 + r];
  },

  // ray vs AABB (3D, slab method); returns t or Infinity
  rayVsBox(ox, oy, oz, dx, dy, dz, box) {
    let tmin = 0, tmax = 1e9;
    const axes = [
      [ox, dx, box.x0, box.x1],
      [oy, dy, box.y0 !== undefined ? box.y0 : 0, box.y1 !== undefined ? box.y1 : 50],
      [oz, dz, box.z0, box.z1],
    ];
    for (const [o, d, lo, hi] of axes) {
      if (Math.abs(d) < 1e-8) {
        if (o < lo || o > hi) return Infinity;
      } else {
        let t1 = (lo - o) / d, t2 = (hi - o) / d;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) return Infinity;
      }
    }
    return tmin;
  },
};

class Pool {
  constructor(factory, reset, initial = 32) {
    this.factory = factory;
    this.reset = reset;
    this.free = [];
    this.active = [];
    for (let i = 0; i < initial; i++) this.free.push(factory());
  }
  spawn(...args) {
    const o = this.free.length ? this.free.pop() : this.factory();
    this.reset(o, ...args);
    o._dead = false;
    this.active.push(o);
    return o;
  }
  update(dt, fn) {
    const a = this.active;
    for (let i = a.length - 1; i >= 0; i--) {
      const o = a[i];
      fn(o, dt);
      if (o._dead) { a[i] = a[a.length - 1]; a.pop(); this.free.push(o); }
    }
  }
  clear() { while (this.active.length) this.free.push(this.active.pop()); }
}
