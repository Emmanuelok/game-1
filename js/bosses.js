// ============================================================================
// VOIDSTORM — bosses.js
// Multi-phase pattern bosses. Lives inside game.enemies so every damage
// system works on it, but runs its own pattern state machine.
// ============================================================================

class Boss {
  constructor(defIdx, wave, cycle) {
    const def = CONFIG.BOSSES[defIdx % CONFIG.BOSSES.length];
    this.def = def;
    this.id = def.id;
    this.name = def.name;
    this.isBoss = true;
    this.elite = false;
    this.type = 'boss_' + def.id;

    this.x = CONFIG.WORLD.W / 2;
    this.y = CONFIG.WORLD.H / 2;
    this.vx = 0; this.vy = 0;
    this.radius = def.radius;
    this.color = def.color;
    this.angle = 0;
    this.spin = 0;

    const scale = (1 + Math.max(0, wave - 5) * 0.10) * (1 + cycle * 0.9);
    this.maxHp = def.hp * scale;
    this.hp = this.maxHp;
    this.dmg = def.dmg * (1 + cycle * 0.25);
    this.speed = def.speed;
    this.score = def.score * (1 + cycle);
    this.xp = def.xp;

    this.spawnT = 1.4;          // dramatic warp-in
    this.hitFlash = 0;
    this.touchCd = 0;
    this.kbx = 0; this.kby = 0; // bosses ignore knockback but field must exist

    // pattern machine
    this.patterns = def.patterns.slice();
    this.patternIdx = Util.randInt(0, this.patterns.length - 1);
    this.state = 'idle';
    this.stateT = 2.0;
    this.fireT = 0;
    this.spiralA = 0;
    this.phase = 0;             // 0,1,2 — speeds up at 66%/33%
    this.beams = [];            // active beams: {angle, warn} — collision in main
    this.chargeDir = 0;
    this.fightDamageTaken = 0;  // for UNTOUCHABLE achievement (player-side check)
  }

  phaseMul() { return [1, 1.18, 1.38][this.phase]; }

  update(dt, game) {
    if (this.spawnT > 0) {
      this.spawnT -= dt;
      if (Math.random() < 0.6) {
        const a = Util.rand(0, Util.TAU);
        const r = Util.rand(80, 200);
        Particles.sparks.spawn(this.x + Math.cos(a) * r, this.y + Math.sin(a) * r,
          -Math.cos(a) * 240, -Math.sin(a) * 240, 0.4, 8, this.color, 0.5);
      }
      return;
    }
    const pl = game.player;
    if (!pl) return;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.touchCd > 0) this.touchCd -= dt;
    this.spin += dt * 0.8 * this.phaseMul();

    // phase transitions — brief stagger + roar
    const frac = this.hp / this.maxHp;
    if ((this.phase === 0 && frac < 0.66) || (this.phase === 1 && frac < 0.33)) {
      this.phase++;
      this.state = 'stagger';
      this.stateT = 1.1;
      this.beams = [];
      Sound.sfx('alarm');
      Particles.ring(this.x, this.y, this.color, 240, { life: 0.7, width: 8 });
      game.shake(8);
      BG.boom(0.8);
    }

    const toPlayer = Util.angleTo(this.x, this.y, pl.x, pl.y);
    this.stateT -= dt;

    switch (this.state) {
      case 'idle': {
        // drift toward player, then pick next pattern
        this.vx = Math.cos(toPlayer) * this.speed;
        this.vy = Math.sin(toPlayer) * this.speed;
        this.angle = toPlayer;
        if (this.stateT <= 0) {
          this.patternIdx = (this.patternIdx + 1) % this.patterns.length;
          this.state = this.patterns[this.patternIdx];
          this.stateT = { spiral: 2.8, summon: 1.2, charge: 0.7, beams: 3.4, pull: 2.6, scatter: 2.2 }[this.state] || 2;
          this.fireT = 0;
          this.spiralA = Util.rand(0, Util.TAU);
          if (this.state === 'charge') {
            this.chargeDir = toPlayer;
            this.vx = this.vy = 0;
          }
          if (this.state === 'beams') {
            this.beams = [
              { angle: Util.rand(0, Util.TAU), warn: 0.9 },
              { angle: Util.rand(0, Util.TAU) + Math.PI, warn: 0.9 },
            ];
            this.vx = this.vy = 0;
            Sound.sfx('laser');
          }
        }
        break;
      }
      case 'stagger': {
        this.vx *= (1 - 4 * dt); this.vy *= (1 - 4 * dt);
        if (this.stateT <= 0) { this.state = 'idle'; this.stateT = 1.2; }
        break;
      }
      case 'spiral': {
        this.vx *= (1 - 2 * dt); this.vy *= (1 - 2 * dt);
        this.fireT -= dt;
        if (this.fireT <= 0) {
          this.fireT = 0.085 / this.phaseMul();
          this.spiralA += 0.42;
          for (let k = 0; k < 2; k++) {
            EnemyBullets.fire(this.x, this.y, this.spiralA + k * Math.PI, 190, this.dmg * 0.7);
          }
        }
        if (this.stateT <= 0) { this.state = 'idle'; this.stateT = Util.rand(1.4, 2.2) / this.phaseMul(); }
        break;
      }
      case 'summon': {
        if (this.stateT <= 0) {
          const n = 3 + this.phase + Math.floor(game.director.wave / 8);
          for (let i = 0; i < n; i++) {
            const a = (Util.TAU * i) / n;
            const types = ['mote', 'mote', 'dart', 'wisp'];
            game.spawnEnemy(Util.choice(types),
              this.x + Math.cos(a) * (this.radius + 70),
              this.y + Math.sin(a) * (this.radius + 70), false);
          }
          Sound.sfx('zap');
          Particles.ring(this.x, this.y, this.color, 160, { life: 0.5 });
          this.state = 'idle';
          this.stateT = Util.rand(1.6, 2.4) / this.phaseMul();
        }
        break;
      }
      case 'charge': {
        // brief telegraph, then a violent lunge
        if (this.stateT > 0) {
          this.chargeDir = Util.angleLerp(this.chargeDir, toPlayer, Util.damp(3, dt));
          this.angle = this.chargeDir;
        } else if (this.stateT > -0.85) {
          this.vx = Math.cos(this.chargeDir) * this.speed * 6.5;
          this.vy = Math.sin(this.chargeDir) * this.speed * 6.5;
          Particles.trail(this.x, this.y, this.color, 14, 0.3);
        } else {
          this.state = 'idle';
          this.stateT = Util.rand(1.2, 2.0) / this.phaseMul();
        }
        break;
      }
      case 'beams': {
        const sweep = 0.5 * this.phaseMul();
        for (const b of this.beams) {
          if (b.warn > 0) b.warn -= dt;
          else b.angle += sweep * dt * (this.def.id === 'seraph' ? 1.4 : 1);
        }
        if (this.stateT <= 0) {
          this.beams = [];
          this.state = 'idle';
          this.stateT = Util.rand(1.4, 2.2) / this.phaseMul();
        }
        break;
      }
      case 'pull': {
        // drag the player toward the maw while spitting occasional shots
        const pullStr = 360 * this.phaseMul();
        const d = Util.dist(this.x, this.y, pl.x, pl.y);
        if (d > this.radius) {
          const a = Util.angleTo(pl.x, pl.y, this.x, this.y);
          pl.x += Math.cos(a) * pullStr * dt;
          pl.y += Math.sin(a) * pullStr * dt;
        }
        if (Math.random() < 0.4) {
          const a = Util.rand(0, Util.TAU);
          const r = Util.rand(150, 380);
          Particles.sparks.spawn(this.x + Math.cos(a) * r, this.y + Math.sin(a) * r,
            -Math.cos(a) * 300, -Math.sin(a) * 300, 0.4, 6, this.color, 0.4);
        }
        this.fireT -= dt;
        if (this.fireT <= 0) {
          this.fireT = 0.5;
          for (let i = 0; i < 6; i++) EnemyBullets.fire(this.x, this.y, Util.rand(0, Util.TAU), 150, this.dmg * 0.6);
        }
        if (this.stateT <= 0) { this.state = 'idle'; this.stateT = Util.rand(1.5, 2.2) / this.phaseMul(); }
        break;
      }
      case 'scatter': {
        this.vx = Math.cos(toPlayer + Math.PI / 2) * this.speed * 1.4;
        this.vy = Math.sin(toPlayer + Math.PI / 2) * this.speed * 1.4;
        this.fireT -= dt;
        if (this.fireT <= 0) {
          this.fireT = 0.55 / this.phaseMul();
          const fan = 5 + this.phase * 2;
          for (let i = 0; i < fan; i++) {
            const a = toPlayer + (i - (fan - 1) / 2) * 0.13;
            EnemyBullets.fire(this.x, this.y, a, 240, this.dmg * 0.7);
          }
          Sound.sfx('zap');
        }
        if (this.stateT <= 0) { this.state = 'idle'; this.stateT = Util.rand(1.2, 2.0) / this.phaseMul(); }
        break;
      }
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.x = Util.clamp(this.x, this.radius, CONFIG.WORLD.W - this.radius);
    this.y = Util.clamp(this.y, this.radius, CONFIG.WORLD.H - this.radius);
  }

  beamLength() { return 1500; }

  draw(ctx, cam) {
    const x = this.x - cam.x, y = this.y - cam.y;

    if (this.spawnT > 0) {
      const t = 1 - this.spawnT / 1.4;
      ctx.globalAlpha = t;
      ctx.strokeStyle = this.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, this.radius + (1 - t) * 160, 0, Util.TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
      return;
    }

    // beams (telegraph then live)
    for (const b of this.beams) {
      const len = this.beamLength();
      const x2 = x + Math.cos(b.angle) * len;
      const y2 = y + Math.sin(b.angle) * len;
      if (b.warn > 0) {
        ctx.globalAlpha = 0.25 + 0.2 * Math.sin(performance.now() / 50);
        ctx.strokeStyle = CONFIG.COLORS.danger;
        ctx.lineWidth = 3;
        ctx.setLineDash([14, 10]);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      } else {
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = this.color;
        ctx.lineWidth = 16 + 5 * Math.sin(performance.now() / 60);
        ctx.globalAlpha = 0.55;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 4;
        ctx.globalAlpha = 0.9;
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }
    }

    // charge telegraph
    if (this.state === 'charge' && this.stateT > 0) {
      ctx.globalAlpha = 0.3 + 0.25 * Math.sin(performance.now() / 40);
      ctx.strokeStyle = CONFIG.COLORS.danger;
      ctx.lineWidth = this.radius * 1.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(this.chargeDir) * 900, y + Math.sin(this.chargeDir) * 900);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // aura
    ctx.globalCompositeOperation = 'lighter';
    const gs = this.radius * 4.2;
    ctx.globalAlpha = 0.8;
    ctx.drawImage(Particles.glow(this.color), x - gs / 2, y - gs / 2, gs, gs);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    const flash = this.hitFlash > 0;

    // rotating outer ring of plates
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(this.spin);
    ctx.strokeStyle = flash ? '#ffffff' : this.color;
    ctx.lineWidth = 5;
    const plates = 6;
    for (let i = 0; i < plates; i++) {
      const a0 = (Util.TAU * i) / plates + 0.12;
      const a1 = (Util.TAU * (i + 1)) / plates - 0.12;
      ctx.beginPath();
      ctx.arc(0, 0, this.radius, a0, a1);
      ctx.stroke();
    }
    // inner counter-rotating ring
    ctx.rotate(-this.spin * 2.2);
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const a0 = (Util.TAU * i) / 4 + 0.2;
      const a1 = (Util.TAU * (i + 1)) / 4 - 0.2;
      ctx.beginPath();
      ctx.arc(0, 0, this.radius * 0.66, a0, a1);
      ctx.stroke();
    }
    ctx.restore();

    // core
    ctx.fillStyle = flash ? '#ffffff' : 'rgba(12,6,26,0.92)';
    ctx.beginPath();
    ctx.arc(x, y, this.radius * 0.42, 0, Util.TAU);
    ctx.fill();
    ctx.strokeStyle = flash ? '#ffffff' : this.color;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 140);
    ctx.fillStyle = flash ? '#ffffff' : this.color;
    ctx.globalAlpha = 0.5 + pulse * 0.5;
    ctx.beginPath();
    ctx.arc(x, y, this.radius * 0.18 + pulse * 4, 0, Util.TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}
