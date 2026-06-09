// ============================================================================
// VOIDSTORM — background.js
// Three-layer parallax starfield, drifting nebulae, arena boundary field,
// and a subtle grid that pulses with nearby explosions.
// ============================================================================

const BG = {
  stars: [],
  nebulae: [],
  pulse: 0,            // global energy pulse 0..1 (explosions feed it)

  init() {
    this.stars = [];
    const W = CONFIG.WORLD.W, H = CONFIG.WORLD.H;
    // layer: depth 0.25 (far) .. 0.85 (near)
    const layers = [
      { n: 220, depth: 0.25, size: [0.6, 1.4] },
      { n: 140, depth: 0.5, size: [0.9, 1.9] },
      { n: 80, depth: 0.85, size: [1.2, 2.6] },
    ];
    for (const L of layers) {
      for (let i = 0; i < L.n; i++) {
        this.stars.push({
          x: Util.rand(0, W), y: Util.rand(0, H),
          depth: L.depth,
          size: Util.rand(L.size[0], L.size[1]),
          tw: Util.rand(0, Util.TAU),          // twinkle phase
          tws: Util.rand(1.5, 4),              // twinkle speed
        });
      }
    }
    this.nebulae = [];
    const tints = ['rgba(80,40,160,', 'rgba(20,80,160,', 'rgba(160,40,120,', 'rgba(30,120,140,'];
    for (let i = 0; i < 7; i++) {
      this.nebulae.push({
        x: Util.rand(0, W), y: Util.rand(0, H),
        r: Util.rand(380, 760),
        tint: Util.choice(tints),
        drift: Util.rand(0, Util.TAU),
        speed: Util.rand(4, 11),
        alpha: Util.rand(0.05, 0.11),
      });
    }
    this.t = 0;
  },

  boom(strength) { this.pulse = Math.min(1, this.pulse + strength); },

  update(dt) {
    this.t += dt;
    this.pulse = Math.max(0, this.pulse - dt * 1.4);
    for (const n of this.nebulae) {
      n.x += Math.cos(n.drift) * n.speed * dt;
      n.y += Math.sin(n.drift) * n.speed * dt;
    }
  },

  draw(ctx, cam, vw, vh) {
    // deep space base
    ctx.fillStyle = CONFIG.COLORS.bg;
    ctx.fillRect(0, 0, vw, vh);

    // nebulae (parallax 0.35)
    ctx.globalCompositeOperation = 'lighter';
    for (const n of this.nebulae) {
      const sx = n.x - cam.x * 0.35, sy = n.y - cam.y * 0.35;
      if (sx < -n.r || sx > vw + n.r || sy < -n.r || sy > vh + n.r) continue;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, n.r);
      const a = n.alpha + this.pulse * 0.05;
      g.addColorStop(0, n.tint + a + ')');
      g.addColorStop(1, n.tint + '0)');
      ctx.fillStyle = g;
      ctx.fillRect(sx - n.r, sy - n.r, n.r * 2, n.r * 2);
    }
    ctx.globalCompositeOperation = 'source-over';

    // stars with parallax + twinkle
    for (const s of this.stars) {
      const sx = s.x - cam.x * s.depth, sy = s.y - cam.y * s.depth;
      // wrap into view using world dims so the field feels infinite
      const W = CONFIG.WORLD.W, H = CONFIG.WORLD.H;
      const wx = ((sx % W) + W) % W;
      const wy = ((sy % H) + H) % H;
      if (wx < -4 || wx > vw + 4 || wy < -4 || wy > vh + 4) continue;
      const tw = 0.55 + 0.45 * Math.sin(s.tw + this.t * s.tws);
      ctx.globalAlpha = tw * (0.35 + s.depth * 0.6) + this.pulse * 0.2;
      ctx.fillStyle = '#cfe9ff';
      ctx.fillRect(wx, wy, s.size, s.size);
    }
    ctx.globalAlpha = 1;

    // faint grid that brightens when the world shakes (parallax 1 = world space)
    const grid = 130;
    const ga = 0.030 + this.pulse * 0.10;
    ctx.strokeStyle = 'rgba(80,180,255,' + ga + ')';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const ox = -((cam.x % grid) + grid) % grid;
    const oy = -((cam.y % grid) + grid) % grid;
    for (let x = ox; x <= vw; x += grid) { ctx.moveTo(x, 0); ctx.lineTo(x, vh); }
    for (let y = oy; y <= vh; y += grid) { ctx.moveTo(0, y); ctx.lineTo(vw, y); }
    ctx.stroke();
  },

  // glowing arena boundary
  drawBounds(ctx, cam, vw, vh) {
    const W = CONFIG.WORLD.W, H = CONFIG.WORLD.H;
    const x = -cam.x, y = -cam.y;
    if (x > vw || y > vh || x + W < 0 || y + H < 0) return;
    const pulse = 0.45 + 0.25 * Math.sin(this.t * 2.2) + this.pulse * 0.3;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(90,210,255,' + (0.35 * pulse) + ')';
    ctx.lineWidth = 14;
    ctx.strokeRect(x, y, W, H);
    ctx.strokeStyle = 'rgba(200,245,255,' + (0.8 * pulse) + ')';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x, y, W, H);
    ctx.restore();
  },
};
