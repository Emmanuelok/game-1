// ============================================================================
// VOIDSTORM — entities.js
// Player ship, enemies, projectiles, pickups, drones, orbitals, effects.
// Damage application is centralized in Game.hitEnemy (main.js).
// ============================================================================

// ---------------------------------------------------------------------------
// PLAYER
// ---------------------------------------------------------------------------
class Player {
  constructor(shipId) {
    const P = CONFIG.PLAYER;
    const ship = CONFIG.SHIPS[shipId] || CONFIG.SHIPS.warden;
    const m = ship.mods || {};
    this.shipId = shipId;
    this.color = ship.color;

    this.x = CONFIG.WORLD.W / 2;
    this.y = CONFIG.WORLD.H / 2;
    this.vx = 0; this.vy = 0;
    this.aim = 0;
    this.radius = P.radius;

    // base values (ship-modified)
    this.baseSpeed = P.speed * (m.speedMul || 1);
    this.baseFireRate = P.fireRate * (m.fireRateMul || 1);
    this.baseDamage = P.damage * (m.damageMul || 1);
    this.baseBulletSpeed = P.bulletSpeed;
    this.baseBulletRadius = P.bulletRadius * (m.bulletSizeMul || 1);
    this.baseMaxHp = Math.round(P.hp * (m.hpMul || 1));

    // upgrade-driven stats
    this.stats = {
      dmgMul: 1, frMul: 1, projectiles: (m.projectiles || 0), pierce: 0, ricochet: 0,
      critChance: P.critChance + (m.critChance || 0), critDmg: P.critMult,
      bsMul: 1, sizeMul: 1, rangeMul: 1,
      volatileLvl: 0, chainLvl: 0, missileLvl: 0, orbitals: (m.orbitals || 0),
      droneLvl: 0, dashNovaLvl: 0, staticLvl: 0, lanceLvl: 0,
      hpBonus: 0, regen: 0, shieldLvl: 0, moveMul: 1,
      dashCharges: (m.dashCharges || P.dashCharges), dashCdMul: 1,
      thornsLvl: 0, lifesteal: 0, adrenalLvl: 0,
      magnetMul: 1, xpMul: 1, luck: 0, extraChoice: 0,
      bombCdMul: 1, dilationLvl: 0, revives: 0,
    };

    this.maxHp = this.baseMaxHp;
    this.hp = this.maxHp;
    this.invuln = 0;
    this.hurtFlash = 0;

    // dash
    this.dashT = 0;             // remaining dash time
    this.dashDirX = 0; this.dashDirY = 0;
    this.dashCdT = 0;           // recharge progress for next charge
    this.chargesUsed = 0;

    // weapons timing
    this.fireT = 0;
    this.missileT = 0;
    this.lanceT = 0;
    this.staticT = 0;
    this.orbitalAngle = 0;
    this.orbitalCds = [];

    // shield
    this.shieldReady = false;
    this.shieldT = 0;

    this.drones = [];
    this.adrenalOn = false;
  }

  recalc() {
    const prevMax = this.maxHp;
    this.maxHp = Math.round(this.baseMaxHp + this.stats.hpBonus);
    if (this.maxHp > prevMax) this.hp += this.maxHp - prevMax;
    this.hp = Math.min(this.hp, this.maxHp);
    while (this.drones.length < this.droneCount()) this.drones.push(new Drone(this.drones.length));
  }

  // --- effective stats ---
  speed() { return this.baseSpeed * this.stats.moveMul * (this.adrenalOn ? 1.3 : 1); }
  fireInterval() { return 1 / (this.baseFireRate * this.stats.frMul); }
  damage() { return this.baseDamage * this.stats.dmgMul * (this.adrenalOn ? 1.3 : 1); }
  bulletSpeed() { return this.baseBulletSpeed * this.stats.bsMul; }
  bulletRadius() { return this.baseBulletRadius * this.stats.sizeMul; }
  magnetRadius() { return CONFIG.PLAYER.magnet * this.stats.magnetMul; }
  dashCooldown() { return CONFIG.PLAYER.dashCooldown * this.stats.dashCdMul; }
  bombCooldown() { return CONFIG.PLAYER.bombCooldown * this.stats.bombCdMul; }
  droneCount() { return this.stats.droneLvl > 0 ? Math.min(2, this.stats.droneLvl) : 0; }
  isDashing() { return this.dashT > 0; }

  update(dt, game) {
    const ax = Input.axis();

    // adrenaline state (low-HP power spike upgrade)
    this.adrenalOn = this.stats.adrenalLvl > 0 && this.hp < this.maxHp * 0.3;

    if (this.dashT > 0) {
      this.dashT -= dt;
      this.x += this.dashDirX * CONFIG.PLAYER.dashSpeed * dt;
      this.y += this.dashDirY * CONFIG.PLAYER.dashSpeed * dt;
      Particles.trail(this.x, this.y, this.color, 10, 0.35);
    } else {
      const sp = this.speed();
      const t = Util.damp(CONFIG.PLAYER.accel, dt);
      this.vx = Util.lerp(this.vx, ax.x * sp, t);
      this.vy = Util.lerp(this.vy, ax.y * sp, t);
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      if ((ax.x || ax.y) && Math.random() < 0.5) {
        Particles.trail(this.x - this.vx * 0.03, this.y - this.vy * 0.03, '#1d6f8a', 5, 0.22);
      }
    }

    // dash charge regen
    if (this.chargesUsed > 0) {
      this.dashCdT += dt;
      if (this.dashCdT >= this.dashCooldown()) {
        this.dashCdT = 0;
        this.chargesUsed--;
      }
    }

    // world bounds
    this.x = Util.clamp(this.x, this.radius, CONFIG.WORLD.W - this.radius);
    this.y = Util.clamp(this.y, this.radius, CONFIG.WORLD.H - this.radius);

    // aim at mouse
    this.aim = Util.angleTo(this.x, this.y, Input.mouse.wx, Input.mouse.wy);

    // dash input
    if ((Input.wasPressed('Space') || Input.wasPressed('ShiftLeft') || Input.wasPressed('ShiftRight')) && this.dashT <= 0) {
      this.tryDash(ax, game);
    }

    // firing
    this.fireT -= dt;
    const wantFire = game.autofire || Input.mouse.lmb;
    if (wantFire && this.fireT <= 0 && this.dashT <= 0) {
      this.fire(game);
      this.fireT = this.fireInterval();
    }

    // timers
    if (this.invuln > 0) this.invuln -= dt;
    if (this.hurtFlash > 0) this.hurtFlash -= dt;
    if (this.stats.regen > 0 && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + this.stats.regen * dt);
    }

    // shield recharge
    if (this.stats.shieldLvl > 0 && !this.shieldReady) {
      this.shieldT -= dt;
      if (this.shieldT <= 0) {
        this.shieldReady = true;
        Particles.ring(this.x, this.y, '#6ad9ff', 50, { life: 0.4 });
      }
    }

    // auto-weapons
    this.updateOrbitals(dt, game);
    if (this.stats.missileLvl > 0) {
      this.missileT -= dt;
      if (this.missileT <= 0) {
        this.missileT = Math.max(0.7, 2.1 - this.stats.missileLvl * 0.45);
        const n = this.stats.missileLvl >= 3 ? 2 : 1;
        for (let i = 0; i < n; i++) Missiles.fire(this, game, i);
        Sound.sfx('missile');
      }
    }
    if (this.stats.lanceLvl > 0) {
      this.lanceT -= dt;
      if (this.lanceT <= 0) {
        this.lanceT = 6;
        game.fireLance(this);
      }
    }
    if (this.stats.staticLvl > 0) {
      this.staticT -= dt;
      if (this.staticT <= 0) {
        this.staticT = 0.5;
        game.staticPulse(this);
      }
    }
    for (const d of this.drones) d.update(dt, game, this);
  }

  tryDash(ax, game) {
    const charges = this.stats.dashCharges - this.chargesUsed;
    if (charges <= 0) { Sound.sfx('denied'); return; }
    this.chargesUsed++;
    let dx = ax.x, dy = ax.y;
    if (!dx && !dy) { dx = Math.cos(this.aim); dy = Math.sin(this.aim); }
    const len = Math.hypot(dx, dy) || 1;
    this.dashDirX = dx / len; this.dashDirY = dy / len;
    this.dashT = CONFIG.PLAYER.dashDuration;
    this.invuln = Math.max(this.invuln, CONFIG.PLAYER.dashDuration + 0.06);
    Sound.sfx('dash');
    Particles.ring(this.x, this.y, this.color, 46, { life: 0.3 });
    if (this.stats.dashNovaLvl > 0) game.dashNova(this);
  }

  fire(game) {
    const n = 1 + this.stats.projectiles;
    const spread = Math.min(0.62, 0.10 * (n - 1));
    for (let i = 0; i < n; i++) {
      const off = n === 1 ? 0 : -spread / 2 + spread * (i / (n - 1));
      const a = this.aim + off + Util.rand(-0.012, 0.012);
      const crit = Util.chance(this.stats.critChance);
      let dmg = this.damage() * (n > 1 ? 1 - Math.min(0.3, (n - 1) * 0.06) : 1);
      if (crit) dmg *= this.stats.critDmg;
      Bullets.fire(
        this.x + Math.cos(this.aim) * (this.radius + 6),
        this.y + Math.sin(this.aim) * (this.radius + 6),
        a, this.bulletSpeed(), dmg, this.bulletRadius(),
        this.stats.pierce, this.stats.ricochet, crit
      );
    }
    Sound.sfx('shoot', { pitch: 1 + (n - 1) * 0.04 });
    Particles.spray(
      this.x + Math.cos(this.aim) * (this.radius + 8),
      this.y + Math.sin(this.aim) * (this.radius + 8),
      this.aim, 0.45, this.color, 3, { speed: 180, life: 0.18, size: 4 }
    );
    game.crosshairKick = 1;
  }

  updateOrbitals(dt, game) {
    const count = this.stats.orbitals;
    if (count <= 0) return;
    this.orbitalAngle += dt * 2.6;
    while (this.orbitalCds.length < count) this.orbitalCds.push(0);
    const R = 64 + count * 7;
    for (let i = 0; i < count; i++) {
      if (this.orbitalCds[i] > 0) this.orbitalCds[i] -= dt;
      const a = this.orbitalAngle + (Util.TAU * i) / count;
      const ox = this.x + Math.cos(a) * R;
      const oy = this.y + Math.sin(a) * R;
      Particles.trail(ox, oy, '#c46bff', 4, 0.15);
      if (this.orbitalCds[i] <= 0) {
        const hit = game.findEnemyNear(ox, oy, 20);
        if (hit) {
          game.hitEnemy(hit, this.damage() * 0.85, { srcX: ox, srcY: oy });
          this.orbitalCds[i] = 0.3;
          Particles.burst(ox, oy, '#c46bff', 4, { speed: 140, size: 5, life: 0.3 });
        }
      }
    }
  }

  orbitalPos(i) {
    const count = this.stats.orbitals;
    const R = 64 + count * 7;
    const a = this.orbitalAngle + (Util.TAU * i) / count;
    return { x: this.x + Math.cos(a) * R, y: this.y + Math.sin(a) * R };
  }

  takeDamage(game, dmg, srcX, srcY) {
    if (this.invuln > 0 || this.isDashing()) return false;
    if (this.shieldReady) {
      this.shieldReady = false;
      this.shieldT = Math.max(4, 13 - this.stats.shieldLvl * 4);
      this.invuln = Math.max(this.invuln, 0.5);
      Sound.sfx('shieldBreak');
      Particles.ring(this.x, this.y, '#6ad9ff', 80, { life: 0.45, width: 6 });
      return false;
    }
    this.hp -= dmg;
    this.invuln = CONFIG.PLAYER.hurtInvuln;
    this.hurtFlash = 0.35;
    Sound.sfx('playerHit');
    game.onPlayerHurt(dmg, srcX, srcY);
    if (this.hp <= 0) {
      if (this.stats.revives > 0) {
        this.stats.revives--;
        this.hp = Math.round(this.maxHp * 0.5);
        this.invuln = 2.2;
        Sound.sfx('revive');
        game.onRevive();
      } else {
        this.hp = 0;
        game.playerDied();
      }
    }
    return true;
  }

  draw(ctx, cam) {
    const x = this.x - cam.x, y = this.y - cam.y;

    // invulnerability flicker
    if (this.invuln > 0 && !this.isDashing() && Math.floor(this.invuln * 18) % 2 === 0) {
      ctx.globalAlpha = 0.4;
    }

    // engine glow
    const g = Particles.glow(this.color);
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(g, x - 30, y - 30, 60, 60);
    ctx.globalCompositeOperation = 'source-over';

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(this.aim);

    // engine flame
    const fl = 10 + Math.random() * 9;
    ctx.fillStyle = 'rgba(120,220,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(-this.radius - 1, 4);
    ctx.lineTo(-this.radius - fl, 0);
    ctx.lineTo(-this.radius - 1, -4);
    ctx.closePath();
    ctx.fill();

    // hull
    ctx.lineWidth = 2;
    ctx.strokeStyle = this.color;
    ctx.fillStyle = 'rgba(8,24,40,0.9)';
    ctx.beginPath();
    ctx.moveTo(this.radius + 5, 0);
    ctx.lineTo(-this.radius * 0.7, this.radius * 0.85);
    ctx.lineTo(-this.radius * 0.35, 0);
    ctx.lineTo(-this.radius * 0.7, -this.radius * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // cockpit core
    ctx.fillStyle = CONFIG.COLORS.playerCore;
    ctx.beginPath();
    ctx.arc(2, 0, 3.2, 0, Util.TAU);
    ctx.fill();
    ctx.restore();

    // shield bubble
    if (this.shieldReady) {
      ctx.strokeStyle = 'rgba(106,217,255,' + (0.5 + 0.25 * Math.sin(performance.now() / 180)) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, this.radius + 9, 0, Util.TAU);
      ctx.stroke();
    }

    // orbitals
    for (let i = 0; i < this.stats.orbitals; i++) {
      const p = this.orbitalPos(i);
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(Particles.glow('#c46bff'), p.x - cam.x - 12, p.y - cam.y - 12, 24, 24);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#e8d4ff';
      ctx.beginPath();
      ctx.arc(p.x - cam.x, p.y - cam.y, 4, 0, Util.TAU);
      ctx.fill();
    }

    for (const d of this.drones) d.draw(ctx, cam);
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------------------
// DRONE — autonomous wingman
// ---------------------------------------------------------------------------
class Drone {
  constructor(idx) {
    this.idx = idx;
    this.x = 0; this.y = 0;
    this.fireT = Util.rand(0, 0.8);
    this.angle = 0;
  }
  update(dt, game, player) {
    const side = this.idx === 0 ? 1 : -1;
    const tx = player.x + Math.cos(player.aim + Math.PI / 2) * 38 * side - Math.cos(player.aim) * 22;
    const ty = player.y + Math.sin(player.aim + Math.PI / 2) * 38 * side - Math.sin(player.aim) * 22;
    const t = Util.damp(7, dt);
    this.x = Util.lerp(this.x || tx, tx, t);
    this.y = Util.lerp(this.y || ty, ty, t);

    this.fireT -= dt;
    if (this.fireT <= 0) {
      const target = game.findNearestEnemy(this.x, this.y, 620);
      if (target) {
        this.fireT = Math.max(0.35, 1.0 - player.stats.droneLvl * 0.18);
        this.angle = Util.angleTo(this.x, this.y, target.x, target.y);
        Bullets.fire(this.x, this.y, this.angle, 640, player.damage() * 0.5, 4, 0, 0, false);
        Sound.sfx('zap');
      }
    }
  }
  draw(ctx, cam) {
    const x = this.x - cam.x, y = this.y - cam.y;
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(Particles.glow('#4df3ff'), x - 12, y - 12, 24, 24);
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = '#9ff3ff';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x - 4, y - 4, 8, 8);
  }
}

// ---------------------------------------------------------------------------
// PLAYER BULLETS (pooled)
// ---------------------------------------------------------------------------
const Bullets = {
  init() {
    this.pool = new Pool(
      () => ({ x: 0, y: 0, vx: 0, vy: 0, r: 4, dmg: 0, life: 0, pierce: 0, ricochet: 0, crit: false, hitSet: null }),
      (b, x, y, angle, speed, dmg, r, pierce, ricochet, crit) => {
        b.x = x; b.y = y;
        b.vx = Math.cos(angle) * speed; b.vy = Math.sin(angle) * speed;
        b.dmg = dmg; b.r = r; b.life = CONFIG.PLAYER.bulletLife;
        b.pierce = pierce; b.ricochet = ricochet; b.crit = crit;
        b.hitSet = b.hitSet || new Set();
        b.hitSet.clear();
      }, 128);
  },
  fire(x, y, angle, speed, dmg, r, pierce, ricochet, crit) {
    return this.pool.spawn(x, y, angle, speed, dmg, r, pierce, ricochet, crit);
  },
  update(dt) {
    this.pool.update(dt, (b) => {
      b.life -= dt;
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.life <= 0 || b.x < -40 || b.y < -40 || b.x > CONFIG.WORLD.W + 40 || b.y > CONFIG.WORLD.H + 40) {
        b._dead = true;
      }
    });
  },
  draw(ctx, cam) {
    ctx.globalCompositeOperation = 'lighter';
    const g = Particles.glow('#5df0ff');
    const gc = Particles.glow(CONFIG.COLORS.crit);
    const a = this.pool.active;
    for (let i = 0; i < a.length; i++) {
      const b = a[i];
      const s = b.r * 5;
      ctx.drawImage(b.crit ? gc : g, b.x - cam.x - s / 2, b.y - cam.y - s / 2, s, s);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#eafdff';
    for (let i = 0; i < a.length; i++) {
      const b = a[i];
      ctx.beginPath();
      ctx.arc(b.x - cam.x, b.y - cam.y, Math.max(1.6, b.r * 0.55), 0, Util.TAU);
      ctx.fill();
    }
  },
  clear() { this.pool.clear(); },
};

// ---------------------------------------------------------------------------
// ENEMY BULLETS (pooled)
// ---------------------------------------------------------------------------
const EnemyBullets = {
  init() {
    this.pool = new Pool(
      () => ({ x: 0, y: 0, vx: 0, vy: 0, r: 6, dmg: 0, life: 0, grazed: false }),
      (b, x, y, angle, speed, dmg) => {
        b.x = x; b.y = y;
        b.vx = Math.cos(angle) * speed; b.vy = Math.sin(angle) * speed;
        b.dmg = dmg; b.r = 6; b.life = 7; b.grazed = false;
      }, 128);
  },
  fire(x, y, angle, speed, dmg) { return this.pool.spawn(x, y, angle, speed, dmg); },
  update(dt) {
    this.pool.update(dt, (b) => {
      b.life -= dt;
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.life <= 0 || b.x < -40 || b.y < -40 || b.x > CONFIG.WORLD.W + 40 || b.y > CONFIG.WORLD.H + 40) {
        b._dead = true;
      }
    });
  },
  clearAll(game) {
    // nova bomb wipes the screen — convert each bullet into score sparkle
    const a = this.pool.active;
    for (let i = 0; i < a.length; i++) {
      Particles.burst(a[i].x, a[i].y, CONFIG.COLORS.enemyBullet, 2, { speed: 90, size: 4, life: 0.3 });
    }
    this.pool.clear();
  },
  draw(ctx, cam) {
    ctx.globalCompositeOperation = 'lighter';
    const g = Particles.glow(CONFIG.COLORS.enemyBullet);
    const a = this.pool.active;
    const pulse = 0.85 + 0.15 * Math.sin(performance.now() / 90);
    for (let i = 0; i < a.length; i++) {
      const b = a[i];
      const s = b.r * 5 * pulse;
      ctx.drawImage(g, b.x - cam.x - s / 2, b.y - cam.y - s / 2, s, s);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#ffe3ec';
    for (let i = 0; i < a.length; i++) {
      const b = a[i];
      ctx.beginPath();
      ctx.arc(b.x - cam.x, b.y - cam.y, 2.4, 0, Util.TAU);
      ctx.fill();
    }
  },
  clear() { this.pool.clear(); },
};

// ---------------------------------------------------------------------------
// HOMING MISSILES (pooled)
// ---------------------------------------------------------------------------
const Missiles = {
  init() {
    this.pool = new Pool(
      () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, dmg: 0, target: null }),
      (m, x, y, angle, dmg) => {
        m.x = x; m.y = y;
        m.vx = Math.cos(angle) * 220; m.vy = Math.sin(angle) * 220;
        m.life = 3.2; m.dmg = dmg; m.target = null;
      }, 24);
  },
  fire(player, game, idx) {
    const a = player.aim + (idx === 0 ? 0.9 : -0.9);
    this.pool.spawn(player.x, player.y, a, player.damage() * 1.6);
  },
  update(dt, game) {
    this.pool.update(dt, (m) => {
      m.life -= dt;
      if (m.life <= 0) { this.detonate(m, game); m._dead = true; return; }
      if (!m.target || m.target.hp <= 0) m.target = game.findNearestEnemy(m.x, m.y, 900);
      if (m.target) {
        const want = Util.angleTo(m.x, m.y, m.target.x, m.target.y);
        const cur = Math.atan2(m.vy, m.vx);
        const turn = Util.angleLerp(cur, want, Util.damp(6, dt));
        const sp = Math.min(720, Math.hypot(m.vx, m.vy) + 640 * dt);
        m.vx = Math.cos(turn) * sp; m.vy = Math.sin(turn) * sp;
      }
      m.x += m.vx * dt; m.y += m.vy * dt;
      Particles.trail(m.x, m.y, '#ffb14d', 5, 0.25);
      const hit = game.findEnemyNear(m.x, m.y, 14);
      if (hit) { this.detonate(m, game); m._dead = true; }
    });
  },
  detonate(m, game) {
    Sound.sfx('explode');
    Particles.burst(m.x, m.y, '#ffb14d', 14, { speed: 260, size: 8 });
    Particles.ring(m.x, m.y, '#ffb14d', 70, { life: 0.35 });
    game.areaDamage(m.x, m.y, 75, m.dmg, { srcX: m.x, srcY: m.y });
    game.shake(3);
  },
  draw(ctx, cam) {
    const a = this.pool.active;
    for (let i = 0; i < a.length; i++) {
      const m = a[i];
      const ang = Math.atan2(m.vy, m.vx);
      ctx.save();
      ctx.translate(m.x - cam.x, m.y - cam.y);
      ctx.rotate(ang);
      ctx.fillStyle = '#ffd9a0';
      ctx.fillRect(-6, -2.5, 12, 5);
      ctx.fillStyle = '#ff7b3d';
      ctx.fillRect(-9, -1.5, 4, 3);
      ctx.restore();
    }
  },
  clear() { this.pool.clear(); },
};

// ---------------------------------------------------------------------------
// PICKUPS — xp gems, heals, magnets (pooled)
// ---------------------------------------------------------------------------
const Pickups = {
  init() {
    this.pool = new Pool(
      () => ({ x: 0, y: 0, vx: 0, vy: 0, type: 'xp', value: 1, life: 0, rot: 0, pull: false }),
      (p, x, y, type, value) => {
        const a = Util.rand(0, Util.TAU);
        p.x = x; p.y = y;
        p.vx = Math.cos(a) * Util.rand(30, 130); p.vy = Math.sin(a) * Util.rand(30, 130);
        p.type = type; p.value = value;
        p.life = CONFIG.XP.gemLife; p.rot = Util.rand(0, Util.TAU); p.pull = false;
      }, 96);
  },
  spawn(x, y, type, value) { return this.pool.spawn(x, y, type, value); },
  update(dt, game) {
    const pl = game.player;
    const magnet2 = pl ? Math.pow(pl.magnetRadius(), 2) : 0;
    this.pool.update(dt, (p) => {
      p.life -= dt;
      if (p.life <= 0) { p._dead = true; return; }
      p.rot += dt * 3;
      if (pl) {
        const d2 = Util.dist2(p.x, p.y, pl.x, pl.y);
        if (p.pull || d2 < magnet2) {
          p.pull = true;
          const a = Util.angleTo(p.x, p.y, pl.x, pl.y);
          const sp = 580;
          p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp;
        } else {
          p.vx *= (1 - 2.5 * dt); p.vy *= (1 - 2.5 * dt);
        }
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (Util.dist2(p.x, p.y, pl.x, pl.y) < Math.pow(pl.radius + 12, 2)) {
          game.collectPickup(p);
          p._dead = true;
        }
      } else {
        p.x += p.vx * dt; p.y += p.vy * dt;
      }
    });
  },
  magnetizeAll() {
    const a = this.pool.active;
    for (let i = 0; i < a.length; i++) a[i].pull = true;
  },
  draw(ctx, cam) {
    const a = this.pool.active;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < a.length; i++) {
      const p = a[i];
      const blink = p.life < 4 ? (Math.floor(p.life * 6) % 2 === 0 ? 0.3 : 1) : 1;
      const color = p.type === 'xp' ? CONFIG.COLORS.xp : p.type === 'heal' ? CONFIG.COLORS.heal : '#6ad9ff';
      const s = (p.type === 'xp' ? 18 : 26) * blink;
      ctx.globalAlpha = blink;
      ctx.drawImage(Particles.glow(color), p.x - cam.x - s / 2, p.y - cam.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < a.length; i++) {
      const p = a[i];
      const x = p.x - cam.x, y = p.y - cam.y;
      if (p.type === 'xp') {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(p.rot);
        const r = 4 + Math.min(3, p.value * 0.4);
        ctx.fillStyle = '#b8ffe9';
        ctx.beginPath();
        ctx.moveTo(0, -r); ctx.lineTo(r * 0.7, 0); ctx.lineTo(0, r); ctx.lineTo(-r * 0.7, 0);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      } else if (p.type === 'heal') {
        ctx.fillStyle = '#d8ffd0';
        ctx.fillRect(x - 2, y - 7, 4, 14);
        ctx.fillRect(x - 7, y - 2, 14, 4);
      } else if (p.type === 'magnet') {
        ctx.strokeStyle = '#bfeaff';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, 5, 0, Util.TAU); ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y, 9, 0, Util.TAU); ctx.stroke();
      }
    }
  },
  clear() { this.pool.clear(); },
};

// ---------------------------------------------------------------------------
// TRANSIENT EFFECTS — beams, lightning arcs
// ---------------------------------------------------------------------------
const Effects = {
  list: [],
  beam(x, y, angle, len, width, color, life = 0.22) {
    this.list.push({ type: 'beam', x, y, angle, len, width, color, life, maxLife: life });
  },
  arc(points, color, life = 0.16) {
    this.list.push({ type: 'arc', points, color, life, maxLife: life });
  },
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      this.list[i].life -= dt;
      if (this.list[i].life <= 0) this.list.splice(i, 1);
    }
  },
  draw(ctx, cam) {
    ctx.globalCompositeOperation = 'lighter';
    for (const e of this.list) {
      const a = e.life / e.maxLife;
      if (e.type === 'beam') {
        const x2 = e.x + Math.cos(e.angle) * e.len;
        const y2 = e.y + Math.sin(e.angle) * e.len;
        ctx.globalAlpha = a;
        ctx.strokeStyle = e.color;
        ctx.lineWidth = e.width * a + 2;
        ctx.beginPath();
        ctx.moveTo(e.x - cam.x, e.y - cam.y);
        ctx.lineTo(x2 - cam.x, y2 - cam.y);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1, e.width * a * 0.3);
        ctx.stroke();
      } else if (e.type === 'arc') {
        ctx.globalAlpha = a;
        ctx.strokeStyle = e.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        for (let i = 0; i < e.points.length; i++) {
          const p = e.points[i];
          const jx = i === 0 || i === e.points.length - 1 ? 0 : Util.rand(-7, 7);
          const jy = i === 0 || i === e.points.length - 1 ? 0 : Util.rand(-7, 7);
          if (i === 0) ctx.moveTo(p.x - cam.x, p.y - cam.y);
          else ctx.lineTo(p.x - cam.x + jx, p.y - cam.y + jy);
        }
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  },
  clear() { this.list = []; },
};

// ---------------------------------------------------------------------------
// ENEMY
// ---------------------------------------------------------------------------
class Enemy {
  constructor(type, x, y, wave, elite) {
    const def = CONFIG.ENEMIES[type];
    this.type = type;
    this.def = def;
    this.x = x; this.y = y;
    this.vx = 0; this.vy = 0;
    this.wave = wave;
    this.elite = !!elite;
    this.isBoss = false;

    const E = CONFIG.ELITE;
    const hpMul = CONFIG.SCALE.hp(wave) * (elite ? E.hpMul : 1);
    this.maxHp = def.hp * hpMul;
    this.hp = this.maxHp;
    this.dmg = def.dmg * CONFIG.SCALE.dmg(wave) * (elite ? E.dmgMul : 1);
    this.speed = def.speed * CONFIG.SCALE.speed(wave) * (elite ? E.speedMul : 1) * Util.rand(0.92, 1.08);
    this.radius = def.radius * (elite ? E.radiusMul : 1);
    this.score = def.score * (elite ? E.scoreMul : 1);
    this.xp = def.xp * (elite ? E.xpMul : 1);
    this.color = elite ? CONFIG.COLORS.gold : def.color;

    this.spawnT = 0.55;          // warp-in: intangible
    this.hitFlash = 0;
    this.angle = 0;
    this.touchCd = 0;            // limits contact-damage rate

    // behavior state
    this.fireT = (def.fireInterval || 2) * Util.rand(0.6, 1.3);
    this.lungeState = 0; this.lungeT = Util.rand(0.4, 1.2);
    this.strafeDir = Util.chance(0.5) ? 1 : -1;
    this.fuse = -1;              // kamikaze
    this.weavePhase = Util.rand(0, Util.TAU);
    this.kbx = 0; this.kby = 0;  // knockback velocity
  }

  update(dt, game) {
    if (this.spawnT > 0) {
      this.spawnT -= dt;
      return;
    }
    const pl = game.player;
    if (!pl) return;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.touchCd > 0) this.touchCd -= dt;

    // knockback decay
    this.kbx *= (1 - 6 * dt); this.kby *= (1 - 6 * dt);

    const toPlayer = Util.angleTo(this.x, this.y, pl.x, pl.y);
    const dist = Util.dist(this.x, this.y, pl.x, pl.y);
    const b = this.def.behavior;

    if (b === 'chase') {
      this.vx = Math.cos(toPlayer) * this.speed;
      this.vy = Math.sin(toPlayer) * this.speed;
      this.angle = toPlayer;
    } else if (b === 'lunge') {
      this.lungeT -= dt;
      if (this.lungeState === 0) {           // stalk
        this.vx = Math.cos(toPlayer) * this.speed * 0.55;
        this.vy = Math.sin(toPlayer) * this.speed * 0.55;
        this.angle = toPlayer;
        if (this.lungeT <= 0 && dist < 480) { this.lungeState = 1; this.lungeT = 0.4; this.vx = this.vy = 0; }
      } else if (this.lungeState === 1) {    // wind up (telegraph)
        this.angle = toPlayer;
        if (this.lungeT <= 0) {
          this.lungeState = 2; this.lungeT = 0.55;
          this.vx = Math.cos(toPlayer) * this.speed * 3.1;
          this.vy = Math.sin(toPlayer) * this.speed * 3.1;
        }
      } else {                                // lunge!
        if (this.lungeT <= 0) { this.lungeState = 0; this.lungeT = Util.rand(0.8, 1.6); }
      }
    } else if (b === 'strafe') {
      const want = 270;
      const radial = dist > want + 40 ? 1 : (dist < want - 40 ? -1 : 0);
      const ta = toPlayer;
      this.vx = (Math.cos(ta) * radial * 0.8 + Math.cos(ta + Math.PI / 2) * this.strafeDir) * this.speed;
      this.vy = (Math.sin(ta) * radial * 0.8 + Math.sin(ta + Math.PI / 2) * this.strafeDir) * this.speed;
      this.angle = toPlayer;
      this.fireT -= dt;
      if (this.fireT <= 0 && dist < 700) {
        this.fireT = this.def.fireInterval * Util.rand(0.85, 1.15);
        const fan = this.def.fan || 3;
        for (let i = 0; i < fan; i++) {
          const a = toPlayer + (i - (fan - 1) / 2) * 0.16;
          EnemyBullets.fire(this.x, this.y, a, this.def.bulletSpeed, this.dmg);
        }
        Sound.sfx('zap');
      }
      if (Util.chance(0.005)) this.strafeDir *= -1;
    } else if (b === 'kamikaze') {
      if (this.fuse < 0) {
        const sp = this.speed * (1 + (1 - Math.min(1, dist / 600)) * 1.6);
        this.vx = Math.cos(toPlayer) * sp;
        this.vy = Math.sin(toPlayer) * sp;
        this.angle = toPlayer;
        if (dist < this.def.fuseDist) { this.fuse = this.def.fuseTime; this.vx *= 0.2; this.vy *= 0.2; }
      } else {
        this.fuse -= dt;
        if (this.fuse <= 0) { this.explode(game); return; }
      }
    } else if (b === 'weave') {
      this.weavePhase += dt * 4;
      const perp = toPlayer + Math.PI / 2;
      const wob = Math.sin(this.weavePhase) * 0.9;
      this.vx = (Math.cos(toPlayer) + Math.cos(perp) * wob) * this.speed * 0.8;
      this.vy = (Math.sin(toPlayer) + Math.sin(perp) * wob) * this.speed * 0.8;
      this.angle = Math.atan2(this.vy, this.vx);
      this.fireT -= dt;
      if (this.fireT <= 0) {
        this.fireT = this.def.fireInterval * Util.rand(0.9, 1.1);
        const ring = this.def.ring || 8;
        for (let i = 0; i < ring; i++) {
          EnemyBullets.fire(this.x, this.y, (Util.TAU * i) / ring + this.weavePhase, this.def.bulletSpeed, this.dmg);
        }
        Sound.sfx('zap');
      }
    }

    this.x += (this.vx + this.kbx) * dt;
    this.y += (this.vy + this.kby) * dt;
    this.x = Util.clamp(this.x, this.radius, CONFIG.WORLD.W - this.radius);
    this.y = Util.clamp(this.y, this.radius, CONFIG.WORLD.H - this.radius);
  }

  explode(game) {
    // kamikaze blast
    this.hp = 0;
    Sound.sfx('explode');
    const R = this.def.blastRadius || 90;
    Particles.burst(this.x, this.y, this.color, 22, { speed: 320, size: 9 });
    Particles.ring(this.x, this.y, this.color, R * 1.3, { life: 0.4, width: 6 });
    game.shake(5);
    BG.boom(0.4);
    const pl = game.player;
    if (pl && Util.dist2(this.x, this.y, pl.x, pl.y) < R * R) {
      pl.takeDamage(game, this.dmg, this.x, this.y);
    }
    game.removeEnemy(this, { silent: true, noLoot: false, killedBy: 'fuse' });
  }

  draw(ctx, cam) {
    const x = this.x - cam.x, y = this.y - cam.y;

    if (this.spawnT > 0) {
      // warp-in telegraph
      const t = 1 - this.spawnT / 0.55;
      ctx.globalAlpha = 0.5 + t * 0.4;
      ctx.strokeStyle = this.color;
      ctx.lineWidth = 1.5;
      const r = this.radius + (1 - t) * 26;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Util.TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
      return;
    }

    // glow
    ctx.globalCompositeOperation = 'lighter';
    const gs = this.radius * 3.4;
    ctx.globalAlpha = this.elite ? 0.9 : 0.55;
    ctx.drawImage(Particles.glow(this.color), x - gs / 2, y - gs / 2, gs, gs);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(this.angle);
    const flash = this.hitFlash > 0;
    ctx.fillStyle = flash ? '#ffffff' : 'rgba(10,8,24,0.85)';
    ctx.strokeStyle = flash ? '#ffffff' : this.color;
    ctx.lineWidth = 2;
    this.tracePath(ctx, this.radius);
    ctx.fill();
    ctx.stroke();

    // kamikaze fuse blink
    if (this.fuse >= 0) {
      ctx.fillStyle = Math.floor(this.fuse * 14) % 2 === 0 ? '#ffffff' : '#ff3b5c';
      ctx.beginPath();
      ctx.arc(0, 0, this.radius * 0.45, 0, Util.TAU);
      ctx.fill();
    }
    ctx.restore();

    // elite aura
    if (this.elite) {
      ctx.strokeStyle = 'rgba(255,211,77,' + (0.5 + 0.3 * Math.sin(performance.now() / 150)) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, this.radius + 7, 0, Util.TAU);
      ctx.stroke();
    }

    // hp bar for damaged tough enemies
    if (this.hp < this.maxHp && this.maxHp > 60) {
      const w = this.radius * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(x - w / 2, y - this.radius - 11, w, 4);
      ctx.fillStyle = this.color;
      ctx.fillRect(x - w / 2, y - this.radius - 11, w * Math.max(0, this.hp / this.maxHp), 4);
    }
  }

  tracePath(ctx, r) {
    const s = this.def.shape;
    ctx.beginPath();
    if (s === 'tri') {
      ctx.moveTo(r, 0); ctx.lineTo(-r * 0.8, r * 0.8); ctx.lineTo(-r * 0.8, -r * 0.8);
    } else if (s === 'sliver') {
      ctx.moveTo(r * 1.6, 0); ctx.lineTo(-r, r * 0.45); ctx.lineTo(-r * 0.5, 0); ctx.lineTo(-r, -r * 0.45);
    } else if (s === 'hex') {
      for (let i = 0; i < 6; i++) {
        const a = (Util.TAU * i) / 6;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
    } else if (s === 'diamond') {
      ctx.moveTo(r * 1.2, 0); ctx.lineTo(0, r * 0.8); ctx.lineTo(-r * 1.2, 0); ctx.lineTo(0, -r * 0.8);
    } else if (s === 'penta') {
      for (let i = 0; i < 5; i++) {
        const a = (Util.TAU * i) / 5 - Math.PI / 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
    } else if (s === 'star') {
      for (let i = 0; i < 8; i++) {
        const a = (Util.TAU * i) / 8;
        const rr = i % 2 === 0 ? r * 1.25 : r * 0.5;
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
    } else { // tri2 — winged dart
      ctx.moveTo(r * 1.1, 0); ctx.lineTo(-r * 0.4, r); ctx.lineTo(-r * 1.1, 0); ctx.lineTo(-r * 0.4, -r);
    }
    ctx.closePath();
  }
}
