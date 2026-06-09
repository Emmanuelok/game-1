// ============================================================================
// VOIDSTORM — particles.js
// Pooled particle system: additive glow sparks, debris shards, shockwave
// rings, floating combat text. Pre-rendered glow sprites keep it fast.
// ============================================================================

const Particles = {
  quality: 1.0,          // 0.5 = reduced particle counts (settings)
  _glowCache: {},

  init() {
    this.sparks = new Pool(
      () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 0, size: 0, color: '', drag: 0 }),
      (p, x, y, vx, vy, life, size, color, drag) => {
        p.x = x; p.y = y; p.vx = vx; p.vy = vy;
        p.life = life; p.maxLife = life; p.size = size; p.color = color; p.drag = drag;
      }, 256);

    this.shardsPool = new Pool(
      () => ({ x: 0, y: 0, vx: 0, vy: 0, rot: 0, vrot: 0, life: 0, maxLife: 0, size: 0, color: '' }),
      (p, x, y, vx, vy, size, color, life) => {
        p.x = x; p.y = y; p.vx = vx; p.vy = vy;
        p.rot = Util.rand(0, Util.TAU); p.vrot = Util.rand(-8, 8);
        p.life = life; p.maxLife = life; p.size = size; p.color = color;
      }, 64);

    this.rings = new Pool(
      () => ({ x: 0, y: 0, r: 0, maxR: 0, life: 0, maxLife: 0, width: 0, color: '' }),
      (p, x, y, maxR, color, life, width) => {
        p.x = x; p.y = y; p.r = 0; p.maxR = maxR;
        p.life = life; p.maxLife = life; p.width = width; p.color = color;
      }, 32);

    this.floaters = new Pool(
      () => ({ x: 0, y: 0, vy: 0, text: '', color: '', size: 0, life: 0, maxLife: 0 }),
      (p, x, y, text, color, size) => {
        p.x = x + Util.rand(-8, 8); p.y = y; p.vy = -55;
        p.text = text; p.color = color; p.size = size;
        p.life = 0.85; p.maxLife = 0.85;
      }, 48);
  },

  // cached additive glow sprite for a color
  glow(color) {
    let c = this._glowCache[color];
    if (c) return c;
    c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.25, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    this._glowCache[color] = c;
    return c;
  },

  burst(x, y, color, n, opts = {}) {
    n = Math.max(1, Math.round(n * this.quality));
    const speed = opts.speed || 220;
    for (let i = 0; i < n; i++) {
      const a = Util.rand(0, Util.TAU);
      const s = speed * Util.rand(0.25, 1);
      this.sparks.spawn(x, y, Math.cos(a) * s, Math.sin(a) * s,
        (opts.life || 0.55) * Util.rand(0.6, 1.3),
        (opts.size || 7) * Util.rand(0.6, 1.4), color, opts.drag || 3.2);
    }
  },

  // directional spray (e.g. muzzle, impacts)
  spray(x, y, angle, spread, color, n, opts = {}) {
    n = Math.max(1, Math.round(n * this.quality));
    const speed = opts.speed || 260;
    for (let i = 0; i < n; i++) {
      const a = angle + Util.rand(-spread, spread);
      const s = speed * Util.rand(0.4, 1);
      this.sparks.spawn(x, y, Math.cos(a) * s, Math.sin(a) * s,
        (opts.life || 0.35) * Util.rand(0.6, 1.3),
        (opts.size || 5) * Util.rand(0.6, 1.4), color, opts.drag || 4);
    }
  },

  trail(x, y, color, size, life = 0.3) {
    if (this.quality < 1 && Math.random() > 0.6) return;
    this.sparks.spawn(x, y, Util.rand(-12, 12), Util.rand(-12, 12), life, size, color, 2);
  },

  shards(x, y, color, n, size = 8) {
    n = Math.max(1, Math.round(n * this.quality));
    for (let i = 0; i < n; i++) {
      const a = Util.rand(0, Util.TAU);
      const s = Util.rand(60, 320);
      this.shardsPool.spawn(x, y, Math.cos(a) * s, Math.sin(a) * s,
        size * Util.rand(0.5, 1.3), color, Util.rand(0.4, 0.9));
    }
  },

  ring(x, y, color, maxR, opts = {}) {
    this.rings.spawn(x, y, maxR, color, opts.life || 0.5, opts.width || 4);
  },

  floater(x, y, text, color, size = 16) {
    this.floaters.spawn(x, y, text, color, size);
  },

  update(dt) {
    this.sparks.update(dt, (p) => {
      p.life -= dt;
      if (p.life <= 0) { p._dead = true; return; }
      const d = 1 - Math.min(1, p.drag * dt);
      p.vx *= d; p.vy *= d;
      p.x += p.vx * dt; p.y += p.vy * dt;
    });
    this.shardsPool.update(dt, (p) => {
      p.life -= dt;
      if (p.life <= 0) { p._dead = true; return; }
      p.vx *= (1 - 2.2 * dt); p.vy *= (1 - 2.2 * dt);
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.vrot * dt;
    });
    this.rings.update(dt, (p) => {
      p.life -= dt;
      if (p.life <= 0) { p._dead = true; return; }
      const t = 1 - p.life / p.maxLife;
      p.r = p.maxR * Util.easeOutCubic(t);
    });
    this.floaters.update(dt, (p) => {
      p.life -= dt;
      if (p.life <= 0) { p._dead = true; return; }
      p.y += p.vy * dt;
      p.vy *= (1 - 1.5 * dt);
    });
  },

  draw(ctx, cam) {
    // additive glow pass
    ctx.globalCompositeOperation = 'lighter';
    const sparks = this.sparks.active;
    for (let i = 0; i < sparks.length; i++) {
      const p = sparks[i];
      const a = p.life / p.maxLife;
      const s = p.size * (0.4 + a * 0.6) * 2.2;
      ctx.globalAlpha = a;
      ctx.drawImage(this.glow(p.color), p.x - cam.x - s / 2, p.y - cam.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;

    const rings = this.rings.active;
    for (let i = 0; i < rings.length; i++) {
      const p = rings[i];
      const a = p.life / p.maxLife;
      ctx.globalAlpha = a * 0.9;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.width * a + 1;
      ctx.beginPath();
      ctx.arc(p.x - cam.x, p.y - cam.y, p.r, 0, Util.TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    // debris shards
    const shards = this.shardsPool.active;
    for (let i = 0; i < shards.length; i++) {
      const p = shards[i];
      const a = p.life / p.maxLife;
      ctx.save();
      ctx.translate(p.x - cam.x, p.y - cam.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(p.size, 0);
      ctx.lineTo(-p.size * 0.6, p.size * 0.5);
      ctx.lineTo(-p.size * 0.6, -p.size * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // combat text
    const fl = this.floaters.active;
    for (let i = 0; i < fl.length; i++) {
      const p = fl[i];
      const a = p.life / p.maxLife;
      ctx.globalAlpha = Math.min(1, a * 1.6);
      ctx.font = '700 ' + p.size + 'px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x - cam.x, p.y - cam.y);
    }
    ctx.globalAlpha = 1;
  },

  clear() {
    this.sparks.clear();
    this.shardsPool.clear();
    this.rings.clear();
    this.floaters.clear();
  },
};
