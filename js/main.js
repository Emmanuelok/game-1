// ============================================================================
// VOIDSTORM — main.js
// The Game object: state machine, fixed loop with time-scale juice (hit-stop,
// slow-mo), spatial-grid collisions, scoring/combo, camera, and all glue.
// ============================================================================

const Game = {
  state: 'title',     // title | select | countdown | run | levelup | pause | settings | codex | over
  canvas: null, ctx: null,
  vw: 1280, vh: 720,
  cam: { x: 0, y: 0 },
  player: null,
  director: null,
  enemies: [],
  run: null,

  // juice
  shakeAmp: 0,
  hitStopT: 0, hitStopScale: 1,
  dilationT: 0,
  crosshairKick: 0,
  comboPulse: 0,

  banners: [],
  toasts: [],
  autofire: true,
  settingsReturn: 'title',
  introT: 0,
  draftT: 0, draftCards: [],
  countT: 0,
  overT: 0, overLine: '',
  titleDrift: 0,
  _grid: new Map(),
  _lastT: 0,

  // -------------------------------------------------------------------------
  init() {
    this.canvas = document.getElementById('game');
    this.ctx = this.canvas.getContext('2d');
    Meta.load();
    Particles.init();
    Bullets.init();
    EnemyBullets.init();
    Missiles.init();
    Pickups.init();
    BG.init();
    Input.init(this.canvas);
    this.autofire = !!Meta.data.settings.autofire;
    this.resize();
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && (this.state === 'run' || this.state === 'countdown')) this.state = 'pause';
    });
    this.cam.x = CONFIG.WORLD.W / 2 - this.vw / 2;
    this.cam.y = CONFIG.WORLD.H / 2 - this.vh / 2;
  },

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    window.devicePixelRatio_capped = dpr;
    this.vw = window.innerWidth;
    this.vh = window.innerHeight;
    this.canvas.width = Math.floor(this.vw * dpr);
    this.canvas.height = Math.floor(this.vh * dpr);
    this.canvas.style.width = this.vw + 'px';
    this.canvas.style.height = this.vh + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  },

  start() {
    this._lastT = performance.now();
    const loop = (t) => {
      const rawDt = Math.min(0.05, (t - this._lastT) / 1000) || 0.016;
      this._lastT = t;
      this.frame(rawDt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  },

  // one full frame: update + render (rawDt = real seconds)
  frame(rawDt) {
    UI.beginFrame();
    this.update(rawDt);
    this.render();
    UI.endFrame();
    Input.endFrame();
  },

  // -------------------------------------------------------------------------
  // UPDATE
  // -------------------------------------------------------------------------
  update(rawDt) {
    // global hotkeys
    if (Input.wasPressed('KeyM')) Sound.toggleMute();
    if (Input.wasPressed('KeyF')) {
      try {
        if (document.fullscreenElement) document.exitFullscreen();
        else {
          const p = this.canvas.requestFullscreen();
          if (p && p.catch) p.catch(() => {});
        }
      } catch (e) {}
    }

    // ui-side timers always run on real time
    for (const b of this.banners) b.t -= rawDt;
    while (this.banners.length && this.banners[0].t <= 0) this.banners.shift();
    for (const t of this.toasts) t.t -= rawDt;
    this.toasts = this.toasts.filter((t) => t.t > 0);
    this.comboPulse = Math.max(0, this.comboPulse - rawDt * 4);
    this.crosshairKick = Math.max(0, this.crosshairKick - rawDt * 7);

    switch (this.state) {
      case 'title': {
        this.titleDrift += rawDt;
        if (!Meta.data.seenIntro && Sound.ctx) this.introT += rawDt;
        this.driftCamera(rawDt);
        BG.update(rawDt);
        Particles.update(rawDt);
        if (Sound.ctx && Sound.mode !== 'menu') Sound.setMode('menu');
        break;
      }
      case 'select': case 'codex': case 'settings': {
        this.driftCamera(rawDt);
        BG.update(rawDt);
        Particles.update(rawDt);
        if (this.state !== 'settings' && Input.wasPressed('Escape')) this.state = 'title';
        if (this.state === 'settings' && Input.wasPressed('Escape')) this.state = this.settingsReturn || 'title';
        break;
      }
      case 'countdown': {
        const prev = Math.ceil(this.countT);
        this.countT -= rawDt;
        if (Math.ceil(this.countT) < prev && this.countT > 0) Sound.sfx('countdown');
        BG.update(rawDt);
        Particles.update(rawDt);
        this.updateCamera(rawDt);
        if (this.countT <= 0) {
          this.state = 'run';
          Sound.sfx('engage');
        }
        break;
      }
      case 'run': {
        if (Input.wasPressed('Escape') || Input.wasPressed('KeyP')) { this.state = 'pause'; break; }
        if (Input.wasPressed('KeyT')) {
          this.autofire = !this.autofire;
          Meta.data.settings.autofire = this.autofire ? 1 : 0;
          Meta.save();
          this.toast('AUTO-FIRE ' + (this.autofire ? 'ENGAGED' : 'OFF'), this.autofire ? 'Hold position. The guns know.' : 'Hold LMB to fire.');
        }
        this.updateWorld(rawDt);
        break;
      }
      case 'levelup': {
        this.draftT += rawDt;
        Particles.update(rawDt);
        break;
      }
      case 'pause': {
        if (Input.wasPressed('Escape') || Input.wasPressed('KeyP')) this.state = 'run';
        break;
      }
      case 'over': {
        this.overT += rawDt;
        // let the world burn quietly behind the report
        Particles.update(rawDt);
        BG.update(rawDt);
        EnemyBullets.update(rawDt * 0.2);
        Effects.update(rawDt);
        break;
      }
    }
  },

  // active gameplay tick
  updateWorld(rawDt) {
    // time scale: hit-stop > dilation > normal
    let scale = 1;
    if (this.hitStopT > 0) { this.hitStopT -= rawDt; scale = this.hitStopScale; }
    else if (this.dilationT > 0) { this.dilationT -= rawDt; scale = 0.4; }
    const dt = rawDt * scale;

    const r = this.run;
    r.time += dt;

    Input.updateWorldMouse(this.cam);
    this.player.update(dt, this);
    this.director.update(dt);

    this.rebuildGrid();
    for (let i = 0; i < this.enemies.length; i++) this.enemies[i].update(dt, this);
    this.separateEnemies(dt);

    Bullets.update(dt);
    EnemyBullets.update(dt);
    Missiles.update(dt, this);
    Pickups.update(dt, this);
    Particles.update(dt);
    Effects.update(dt);
    BG.update(dt);

    this.collidePlayerBullets();
    this.collideEnemyBullets(dt);
    this.collideContacts(dt);
    this.collideBeams(dt);

    // sweep dead enemies
    if (this._needSweep) {
      this.enemies = this.enemies.filter((e) => !e.deadFlag);
      this._needSweep = false;
    }

    // combo decay
    if (r.comboT > 0) r.comboT -= dt;
    else if (r.combo > 1) r.combo = Math.max(1, r.combo - CONFIG.COMBO.decayRate * dt);

    // bomb
    if (r.bombCd > 0) r.bombCd -= dt;
    if ((Input.wasPressed('KeyQ') || Input.mouse.rmbPressed) && this.state === 'run') {
      if (r.bombCd <= 0) this.novaBomb();
      else Sound.sfx('denied');
    }

    this.updateCamera(rawDt);
    this.shakeAmp = Math.max(0, this.shakeAmp - rawDt * 26);
    Sound.setIntensity(this.director.intensity());
  },

  driftCamera(rawDt) {
    const cx = CONFIG.WORLD.W / 2 + Math.cos(this.titleDrift * 0.07) * 320 - this.vw / 2;
    const cy = CONFIG.WORLD.H / 2 + Math.sin(this.titleDrift * 0.09) * 260 - this.vh / 2;
    this.cam.x = Util.lerp(this.cam.x, cx, Util.damp(1.2, rawDt));
    this.cam.y = Util.lerp(this.cam.y, cy, Util.damp(1.2, rawDt));
  },

  updateCamera(rawDt) {
    const pl = this.player;
    if (!pl) return;
    // lead slightly toward the cursor for aim awareness
    const mx = (Input.mouse.x - this.vw / 2) * 0.14;
    const my = (Input.mouse.y - this.vh / 2) * 0.14;
    let tx = pl.x + mx - this.vw / 2;
    let ty = pl.y + my - this.vh / 2;
    tx = Util.clamp(tx, -120, CONFIG.WORLD.W - this.vw + 120);
    ty = Util.clamp(ty, -120, CONFIG.WORLD.H - this.vh + 120);
    const t = Util.damp(7, rawDt);
    this.cam.x = Util.lerp(this.cam.x, tx, t);
    this.cam.y = Util.lerp(this.cam.y, ty, t);
    if (this.shakeAmp > 0 && Meta.data.settings.shake) {
      this.cam.x += Util.rand(-this.shakeAmp, this.shakeAmp);
      this.cam.y += Util.rand(-this.shakeAmp, this.shakeAmp);
    }
  },

  // -------------------------------------------------------------------------
  // SPATIAL GRID + COLLISIONS
  // -------------------------------------------------------------------------
  rebuildGrid() {
    this._grid.clear();
    const cell = 130;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      const key = Math.floor(e.x / cell) + ',' + Math.floor(e.y / cell);
      let arr = this._grid.get(key);
      if (!arr) { arr = []; this._grid.set(key, arr); }
      arr.push(e);
    }
  },

  // iterate enemies near (x,y) within rough radius r
  nearEnemies(x, y, r, fn) {
    const cell = 130;
    const x0 = Math.floor((x - r) / cell), x1 = Math.floor((x + r) / cell);
    const y0 = Math.floor((y - r) / cell), y1 = Math.floor((y + r) / cell);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const arr = this._grid.get(cx + ',' + cy);
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          if (fn(arr[i]) === true) return;
        }
      }
    }
  },

  findEnemyNear(x, y, pad) {
    let found = null;
    this.nearEnemies(x, y, 80 + pad, (e) => {
      if (e.hp <= 0 || e.spawnT > 0) return;
      const rr = e.radius + pad;
      if (Util.dist2(x, y, e.x, e.y) < rr * rr) { found = e; return true; }
    });
    return found;
  },

  findNearestEnemy(x, y, maxR, exclude) {
    let best = null, bestD = maxR * maxR;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.hp <= 0 || e.spawnT > 0 || (exclude && exclude.has(e))) continue;
      const d = Util.dist2(x, y, e.x, e.y);
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  },

  separateEnemies(dt) {
    // light pairwise push within cells so swarms don't stack into one pixel
    for (const arr of this._grid.values()) {
      for (let i = 0; i < arr.length; i++) {
        const a = arr[i];
        if (a.isBoss) continue;
        for (let j = i + 1; j < arr.length && j < i + 4; j++) {
          const b = arr[j];
          if (b.isBoss) continue;
          const min = a.radius + b.radius;
          const d2 = Util.dist2(a.x, a.y, b.x, b.y);
          if (d2 > 0 && d2 < min * min) {
            const d = Math.sqrt(d2);
            const push = (min - d) / d * 26 * dt;
            const dx = (b.x - a.x) * push, dy = (b.y - a.y) * push;
            a.x -= dx; a.y -= dy;
            b.x += dx; b.y += dy;
          }
        }
      }
    }
  },

  collidePlayerBullets() {
    const bullets = Bullets.pool.active;
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      if (b._dead) continue;
      this.nearEnemies(b.x, b.y, 60, (e) => {
        if (e.hp <= 0 || e.spawnT > 0 || b.hitSet.has(e)) return;
        const rr = e.radius + b.r;
        if (Util.dist2(b.x, b.y, e.x, e.y) >= rr * rr) return;
        b.hitSet.add(e);
        this.hitEnemy(e, b.dmg, { crit: b.crit, srcX: b.x, srcY: b.y, kbAngle: Math.atan2(b.vy, b.vx) });
        if (b.pierce > 0) { b.pierce--; return; }
        if (b.ricochet > 0) {
          b.ricochet--;
          const next = this.findNearestEnemy(b.x, b.y, 430, b.hitSet);
          if (next) {
            const a = Util.angleTo(b.x, b.y, next.x, next.y);
            const sp = Math.hypot(b.vx, b.vy);
            b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp;
            return true; // bullet redirected; stop scanning this frame
          }
        }
        b._dead = true;
        return true;
      });
    }
  },

  collideEnemyBullets(dt) {
    const pl = this.player;
    if (!pl) return;
    const bullets = EnemyBullets.pool.active;
    const grazeR = pl.radius + 26;
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      const d2 = Util.dist2(b.x, b.y, pl.x, pl.y);
      const hitR = pl.radius + b.r * 0.6;
      if (d2 < hitR * hitR) {
        b._dead = true;
        pl.takeDamage(this, b.dmg, b.x, b.y);
      } else if (!b.grazed && d2 < grazeR * grazeR) {
        b.grazed = true;
        this.onGraze(b);
      }
    }
  },

  collideContacts(dt) {
    const pl = this.player;
    if (!pl) return;
    this.nearEnemies(pl.x, pl.y, 90, (e) => {
      if (e.hp <= 0 || e.spawnT > 0 || e.touchCd > 0) return;
      const rr = e.radius + pl.radius;
      if (Util.dist2(e.x, e.y, pl.x, pl.y) >= rr * rr) return;
      e.touchCd = 0.75;
      const hurt = pl.takeDamage(this, e.dmg, e.x, e.y);
      if (pl.stats.thornsLvl > 0) {
        this.hitEnemy(e, 16 * pl.stats.thornsLvl + e.maxHp * 0.02, { srcX: pl.x, srcY: pl.y, quiet: !hurt });
      }
      // shove the attacker back so it can't grind against the hull
      const a = Util.angleTo(pl.x, pl.y, e.x, e.y);
      e.kbx += Math.cos(a) * 220;
      e.kby += Math.sin(a) * 220;
    });
  },

  collideBeams(dt) {
    const pl = this.player;
    const boss = this.director.boss;
    if (!pl || !boss || boss.hp <= 0 || !boss.beams || !boss.beams.length) return;
    for (const beam of boss.beams) {
      if (beam.warn > 0) continue;
      const len = boss.beamLength();
      const x2 = boss.x + Math.cos(beam.angle) * len;
      const y2 = boss.y + Math.sin(beam.angle) * len;
      const rr = pl.radius + 9;
      if (Util.segDist2(pl.x, pl.y, boss.x, boss.y, x2, y2) < rr * rr) {
        pl.takeDamage(this, boss.dmg * 0.8, boss.x, boss.y);
      }
    }
  },

  // -------------------------------------------------------------------------
  // DAMAGE PIPELINE
  // -------------------------------------------------------------------------
  hitEnemy(e, dmg, opts = {}) {
    if (!e || e.hp <= 0 || e.spawnT > 0) return 0;
    e.hp -= dmg;
    e.hitFlash = 0.08;
    this.run.damageDealt += dmg;

    if (!opts.quiet) {
      Particles.floater(e.x, e.y - e.radius - 6, String(Math.round(dmg)),
        opts.crit ? CONFIG.COLORS.crit : '#cfe9ff', opts.crit ? 20 : 14);
      Sound.sfx('hit');
      Particles.spray(opts.srcX !== undefined ? opts.srcX : e.x, opts.srcY !== undefined ? opts.srcY : e.y,
        opts.kbAngle !== undefined ? opts.kbAngle : Util.rand(0, Util.TAU), 0.6, e.color, 3,
        { speed: 160, life: 0.25, size: 4 });
    }
    if (opts.kbAngle !== undefined && !e.isBoss) {
      e.kbx += Math.cos(opts.kbAngle) * 90;
      e.kby += Math.sin(opts.kbAngle) * 90;
    }

    // lifesteal
    const pl = this.player;
    if (pl && pl.stats.lifesteal > 0 && pl.hp < pl.maxHp) {
      pl.hp = Math.min(pl.maxHp, pl.hp + dmg * pl.stats.lifesteal);
    }

    // chain lightning proc
    if (pl && pl.stats.chainLvl > 0 && !opts.noChain && Util.chance(0.16 + pl.stats.chainLvl * 0.06)) {
      this.chainLightning(e, dmg * 0.6, 1 + pl.stats.chainLvl);
    }

    if (e.hp <= 0) this.killEnemy(e, opts);
    return dmg;
  },

  chainLightning(from, dmg, jumps) {
    const visited = new Set([from]);
    const points = [{ x: from.x, y: from.y }];
    let cur = from;
    for (let i = 0; i < jumps; i++) {
      const next = this.findNearestEnemy(cur.x, cur.y, 270, visited);
      if (!next) break;
      visited.add(next);
      points.push({ x: next.x, y: next.y });
      this.hitEnemy(next, dmg, { noChain: true, quiet: false, srcX: cur.x, srcY: cur.y });
      cur = next;
    }
    if (points.length > 1) {
      Effects.arc(points, '#9be8ff');
      Sound.sfx('zap');
    }
  },

  areaDamage(x, y, radius, dmg, opts = {}) {
    let kills = 0;
    const depth = opts.depth || 0;
    const r2 = radius * radius;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.hp <= 0 || e.spawnT > 0) continue;
      if (Util.dist2(x, y, e.x, e.y) < r2 + e.radius * e.radius) {
        const wasAlive = e.hp > 0;
        this.hitEnemy(e, dmg, { srcX: x, srcY: y, quiet: depth > 0, noChain: depth > 0, depth: depth + 1 });
        if (wasAlive && e.hp <= 0) kills++;
      }
    }
    return kills;
  },

  killEnemy(e, opts = {}) {
    if (e.deadFlag) return;
    e.deadFlag = true;
    e.hp = 0;
    this._needSweep = true;

    const r = this.run;
    const isBig = e.isBoss || e.elite || e.maxHp > 90;

    // score & combo
    r.combo = Math.min(CONFIG.COMBO.max, r.combo + CONFIG.COMBO.perKill);
    r.comboT = CONFIG.COMBO.grace;
    r.maxCombo = Math.max(r.maxCombo, r.combo);
    this.comboPulse = 1;
    if (r.combo >= 8) Meta.award(this, 'combo_x8');
    r.score += Math.round(e.score * r.combo);
    r.kills++;
    Meta.recordKill(this, e.type);

    // gibs + sound
    Particles.burst(e.x, e.y, e.color, isBig ? 26 : 10, { speed: isBig ? 340 : 230, size: isBig ? 10 : 7 });
    Particles.shards(e.x, e.y, e.color, isBig ? 8 : 4, e.radius * 0.5);
    Particles.ring(e.x, e.y, e.color, e.radius * (isBig ? 3.2 : 2.2), { life: isBig ? 0.5 : 0.3 });
    Sound.sfx(isBig ? 'bigdie' : 'die');
    if (isBig) { this.shake(e.isBoss ? 12 : 5); this.hitStop(0.05, 0.1); BG.boom(e.isBoss ? 1 : 0.4); }

    // loot
    if (!opts.noLoot) {
      const pl = this.player;
      const xpVal = Math.round(e.xp * (pl ? pl.stats.xpMul : 1));
      const gems = e.isBoss ? 10 : (e.elite ? 4 : (xpVal > 2 ? 2 : 1));
      for (let i = 0; i < gems; i++) {
        Pickups.spawn(e.x + Util.rand(-12, 12), e.y + Util.rand(-12, 12), 'xp', Math.max(1, Math.round(xpVal / gems)));
      }
      if (e.elite) Pickups.spawn(e.x, e.y, Util.chance(0.5) ? 'heal' : 'magnet', 0);
      if (e.isBoss) { Pickups.spawn(e.x - 30, e.y, 'heal', 0); Pickups.spawn(e.x + 30, e.y, 'magnet', 0); }
    }

    // splitters birth their children
    if (e.def && e.def.splitsInto && !opts.noSplit) {
      for (let i = 0; i < e.def.splitCount; i++) {
        const a = (Util.TAU * i) / e.def.splitCount;
        const child = this.spawnEnemy(e.def.splitsInto, e.x + Math.cos(a) * 18, e.y + Math.sin(a) * 18, false);
        if (child) child.spawnT = 0.2;
      }
    }

    // volatile payload chain reactions (capped depth)
    const pl = this.player;
    if (pl && pl.stats.volatileLvl > 0 && (opts.depth || 0) < 2 && !e.isBoss) {
      const R = 65 + pl.stats.volatileLvl * 20;
      Particles.ring(e.x, e.y, '#ffb14d', R, { life: 0.3 });
      this.areaDamage(e.x, e.y, R, pl.damage() * 0.4 * pl.stats.volatileLvl, { depth: (opts.depth || 0) + 1 });
    }

    if (e.isBoss) this.onBossKilled(e);
  },

  // entities call this (e.g. kamikaze self-detonation)
  removeEnemy(e, opts = {}) { this.killEnemy(e, opts); },

  spawnEnemy(type, x, y, elite) {
    if (this.enemies.length > 160) return null;
    const e = new Enemy(type, x, y, this.director ? Math.max(1, this.director.wave) : 1, elite);
    this.enemies.push(e);
    return e;
  },

  // -------------------------------------------------------------------------
  // PLAYER EVENTS
  // -------------------------------------------------------------------------
  onPlayerHurt(dmg, srcX, srcY) {
    this.shake(9);
    this.hitStop(0.07, 0.05);
    BG.boom(0.3);
    Particles.burst(this.player.x, this.player.y, '#ff6b8a', 14, { speed: 300, size: 8 });
    if (this.player.stats.dilationLvl > 0) this.dilationT = 1.3;
    if (this.director && this.director.state === 'boss') this._bossFightHurt = true;
  },

  onRevive() {
    const pl = this.player;
    EnemyBullets.clearAll(this);
    this.areaDamage(pl.x, pl.y, 320, 200);
    Particles.ring(pl.x, pl.y, CONFIG.COLORS.gold, 360, { life: 0.8, width: 8 });
    this.banner('PHOENIX PROTOCOL', 'Death filed a complaint. It was denied.', CONFIG.COLORS.legendary);
    this.shake(10);
  },

  onGraze(b) {
    const r = this.run;
    r.grazes++;
    r.score += 25;
    r.combo = Math.min(CONFIG.COMBO.max, r.combo + 0.04);
    r.comboT = Math.max(r.comboT, 1.2);
    Sound.sfx('graze');
    Particles.burst(b.x, b.y, CONFIG.COLORS.graze, 3, { speed: 80, size: 4, life: 0.3 });
    if (r.grazes === 50) Meta.award(this, 'graze_50');
  },

  // -------------------------------------------------------------------------
  // WEAPON SYSTEMS (player-triggered)
  // -------------------------------------------------------------------------
  novaBomb() {
    const pl = this.player;
    const r = this.run;
    r.bombCd = pl.bombCooldown();
    r.bombsUsed = (r.bombsUsed || 0) + 1;
    Meta.data.stats.bombsUsed++;
    Sound.sfx('bomb');
    EnemyBullets.clearAll(this);
    const kills = this.areaDamage(pl.x, pl.y, CONFIG.PLAYER.bombRadius, CONFIG.PLAYER.bombDamage + pl.damage() * 3);
    Particles.ring(pl.x, pl.y, '#ffffff', CONFIG.PLAYER.bombRadius, { life: 0.7, width: 12 });
    Particles.ring(pl.x, pl.y, CONFIG.COLORS.gold, CONFIG.PLAYER.bombRadius * 0.7, { life: 0.5, width: 8 });
    Particles.burst(pl.x, pl.y, '#ffd34d', 40, { speed: 520, size: 10, life: 0.8 });
    this.shake(16);
    this.hitStop(0.09, 0.02);
    BG.boom(1);
    if (kills >= 20) Meta.award(this, 'bomber');
    if (r.deathBlossom) {
      for (let i = 0; i < 36; i++) {
        Bullets.fire(pl.x, pl.y, (Util.TAU * i) / 36, pl.bulletSpeed() * 0.9, pl.damage() * 1.2, pl.bulletRadius(), 1, 0, false);
      }
      pl.chargesUsed = 0;
    }
  },

  dashNova(pl) {
    const lvl = pl.stats.dashNovaLvl;
    const R = 120 + lvl * 28;
    Particles.ring(pl.x, pl.y, CONFIG.COLORS.player, R, { life: 0.4, width: 6 });
    this.areaDamage(pl.x, pl.y, R, pl.damage() * (0.7 + lvl * 0.45));
  },

  staticPulse(pl) {
    const lvl = pl.stats.staticLvl;
    const R = 130 + lvl * 26;
    this.areaDamage(pl.x, pl.y, R, 3 + lvl * 3.4, { depth: 1 }); // quiet ticks
  },

  fireLance(pl) {
    const len = 1150;
    Effects.beam(pl.x, pl.y, pl.aim, len, 26, '#fff3c8', 0.3);
    Sound.sfx('laser');
    this.shake(5);
    const x2 = pl.x + Math.cos(pl.aim) * len;
    const y2 = pl.y + Math.sin(pl.aim) * len;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.hp <= 0 || e.spawnT > 0) continue;
      const rr = e.radius + 20;
      if (Util.segDist2(e.x, e.y, pl.x, pl.y, x2, y2) < rr * rr) {
        this.hitEnemy(e, pl.damage() * 3.2, { crit: true, srcX: pl.x, srcY: pl.y });
      }
    }
  },

  // -------------------------------------------------------------------------
  // XP / LEVELING / DRAFTS
  // -------------------------------------------------------------------------
  collectPickup(p) {
    const pl = this.player;
    if (p.type === 'xp') {
      Sound.pickup();
      this.addXP(p.value);
      Particles.burst(p.x, p.y, CONFIG.COLORS.xp, 3, { speed: 70, size: 4, life: 0.25 });
    } else if (p.type === 'heal') {
      const amt = Math.round(20 + pl.maxHp * 0.12);
      pl.hp = Math.min(pl.maxHp, pl.hp + amt);
      Sound.sfx('heal');
      Particles.floater(pl.x, pl.y - 24, '+' + amt, CONFIG.COLORS.heal, 17);
      Particles.ring(pl.x, pl.y, CONFIG.COLORS.heal, 60, { life: 0.4 });
    } else if (p.type === 'magnet') {
      Pickups.magnetizeAll();
      Sound.sfx('heal');
      this.banner('MAGNET SURGE', null, '#6ad9ff');
    }
  },

  addXP(v) {
    const r = this.run;
    r.xp += v;
    const need = CONFIG.XP.toLevel(r.level);
    if (r.xp >= need) {
      r.xp -= need;
      r.level++;
      this.levelUp();
    }
  },

  levelUp() {
    this.state = 'levelup';
    this.draftT = 0;
    this.draftCards = Upgrades.rollDraft(this, 3 + this.player.stats.extraChoice);
    Sound.sfx('levelup');
    Particles.ring(this.player.x, this.player.y, CONFIG.COLORS.xp, 180, { life: 0.7, width: 8 });
  },

  pickUpgrade(def) {
    Upgrades.apply(this, def);
    Sound.sfx('card');
    this.player.invuln = Math.max(this.player.invuln, 0.7);
    this.state = 'run';
    // chained level-ups (banked XP)
    const need = CONFIG.XP.toLevel(this.run.level);
    if (this.run.xp >= need) {
      this.run.xp -= need;
      this.run.level++;
      this.levelUp();
    }
  },

  // -------------------------------------------------------------------------
  // WAVE / BOSS EVENTS
  // -------------------------------------------------------------------------
  onWaveCleared(w) {
    this.run.score += 150 * w;
    this.banner('WAVE ' + w + ' CLEARED', '+' + (150 * w) + ' pts', CONFIG.COLORS.xp);
  },

  onBossSpawned(boss) {
    Sound.setMode('boss');
    Sound.sfx('alarm');
    this.banner('⚠ ' + boss.name + ' ⚠', '"' + boss.def.quote + '"', boss.color);
    this.shake(6);
    this._bossFightHurt = false;
  },

  onBossKilled(boss) {
    Sound.setMode('game');
    Sound.sfx('bossDie');
    this.banner('THREAT NEUTRALIZED', '+' + Util.formatNum(boss.score) + ' pts', CONFIG.COLORS.gold);
    this.shake(18);
    this.hitStop(0.4, 0.05);
    BG.boom(1);
    Particles.burst(boss.x, boss.y, boss.color, 60, { speed: 520, size: 13, life: 1.1 });
    Particles.shards(boss.x, boss.y, boss.color, 18, 14);
    Particles.ring(boss.x, boss.y, '#ffffff', 420, { life: 0.9, width: 12 });
    this.director.bossesKilled++;
    this.director.boss = null;
    this.director.state = 'rest';
    this.director.stateT = CONFIG.WAVES.rest + 2;
    Meta.recordBossKill(this, boss.id);
    if (!this._bossFightHurt) Meta.award(this, 'untouchable');
  },

  // -------------------------------------------------------------------------
  // RUN LIFECYCLE
  // -------------------------------------------------------------------------
  startRun(shipId) {
    this.enemies = [];
    Bullets.clear(); EnemyBullets.clear(); Missiles.clear(); Pickups.clear();
    Particles.clear(); Effects.clear();
    this.banners = [];
    this.player = new Player(shipId);
    this.director = new Director(this);
    this.run = {
      shipId, score: 0, combo: 1, comboT: 0, maxCombo: 1,
      kills: 0, grazes: 0, time: 0, wave: 0, level: 1, xp: 0,
      upgrades: {}, rerolls: 1, bombCd: 0, damageDealt: 0,
      bombsUsed: 0, deathBlossom: false,
    };
    this.player.recalc();
    this.hitStopT = 0; this.dilationT = 0; this.shakeAmp = 0;
    this.cam.x = this.player.x - this.vw / 2;
    this.cam.y = this.player.y - this.vh / 2;
    this.countT = 3;
    this.state = 'countdown';
    Sound.setMode('game');
  },

  playerDied(abandoned) {
    if (this.state === 'over') return;
    const pl = this.player;
    if (pl && !abandoned) {
      // death blossom of light
      Particles.burst(pl.x, pl.y, pl.color, 70, { speed: 480, size: 12, life: 1.2 });
      Particles.shards(pl.x, pl.y, pl.color, 16, 10);
      Particles.ring(pl.x, pl.y, '#ffffff', 380, { life: 1, width: 10 });
      this.shake(20);
      Sound.sfx('gameover');
      BG.boom(1);
    }
    this.overT = 0;
    this.overLine = Util.choice(CONFIG.GAMEOVER_LINES);
    this.state = 'over';
    Sound.setMode('menu');
    Meta.onRunEnd(this);
  },

  toTitle() {
    this.state = 'title';
    Sound.setMode('menu');
  },

  // -------------------------------------------------------------------------
  // FEEDBACK HELPERS
  // -------------------------------------------------------------------------
  shake(amp) { this.shakeAmp = Math.min(26, Math.max(this.shakeAmp, amp)); },
  hitStop(dur, scale) { this.hitStopT = Math.max(this.hitStopT, dur); this.hitStopScale = scale; },

  banner(title, sub, color) {
    this.banners.push({ title, sub, color, t: 2.4, maxT: 2.4 });
    if (this.banners.length > 2) this.banners.shift();
  },

  toast(title, sub) {
    this.toasts.push({ title, sub, t: 3.4, maxT: 3.4 });
    if (this.toasts.length > 3) this.toasts.shift();
  },

  // -------------------------------------------------------------------------
  // RENDER
  // -------------------------------------------------------------------------
  render() {
    const ctx = this.ctx;
    const cam = this.cam;
    ctx.clearRect(0, 0, this.vw, this.vh);

    BG.draw(ctx, cam, this.vw, this.vh);
    BG.drawBounds(ctx, cam, this.vw, this.vh);

    const inWorld = ['run', 'levelup', 'pause', 'countdown', 'over'].includes(this.state);
    if (inWorld && this.player) {
      Pickups.draw(ctx, cam);

      // static field aura
      if (this.player.stats.staticLvl > 0 && this.state !== 'over') {
        const R = 130 + this.player.stats.staticLvl * 26;
        ctx.strokeStyle = 'rgba(155,232,255,' + (0.12 + 0.06 * Math.sin(performance.now() / 200)) + ')';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(this.player.x - cam.x, this.player.y - cam.y, R, 0, Util.TAU);
        ctx.stroke();
      }

      for (let i = 0; i < this.enemies.length; i++) this.enemies[i].draw(ctx, cam);
      if (this.state !== 'over') this.player.draw(ctx, cam);
      Missiles.draw(ctx, cam);
      Bullets.draw(ctx, cam);
      EnemyBullets.draw(ctx, cam);
      Effects.draw(ctx, cam);
    }
    Particles.draw(ctx, cam);

    switch (this.state) {
      case 'title': UI.drawTitle(ctx, this); break;
      case 'select': UI.drawSelect(ctx, this); break;
      case 'codex': UI.drawCodex(ctx, this); break;
      case 'settings': UI.drawSettings(ctx, this); break;
      case 'countdown': UI.drawHUD(ctx, this); UI.drawCountdown(ctx, this); break;
      case 'run': UI.drawHUD(ctx, this); break;
      case 'levelup': UI.drawHUD(ctx, this); UI.drawLevelup(ctx, this); break;
      case 'pause': UI.drawHUD(ctx, this); UI.drawPause(ctx, this); break;
      case 'over': UI.drawGameover(ctx, this); break;
    }

    // menu screens get a soft cursor instead of the crosshair
    if (this.state !== 'run' && this.state !== 'countdown' && this.state !== 'levelup') {
      const m = Input.mouse;
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(Particles.glow('#4df3ff'), m.x - 10, m.y - 10, 20, 20);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#eafdff';
      ctx.beginPath(); ctx.arc(m.x, m.y, 2, 0, Util.TAU); ctx.fill();
    }
  },
};

// boot
if (typeof window !== 'undefined' && typeof document !== 'undefined' && !window.__VOIDSTORM_TEST__) {
  window.addEventListener('DOMContentLoaded', () => {
    Game.init();
    Game.start();
  });
}
