// ============================================================================
// HOTWIRE — hud.js
// 2D overlay: rotating minimap, wanted stars, cash, speedo, objectives,
// banners, prompts, and every menu screen. Immediate-mode buttons.
// ============================================================================

const HUD = {
  canvas: null, ctx: null,
  vw: 0, vh: 0,
  banners: [],
  objectiveText: null,
  starFlash: 0,
  moneyPop: 0, moneyPopAmt: 0,
  damageFlash: 0,
  stationT: 0, stationName: '',
  shakeX: 0, shakeY: 0, shakeAmp: 0,
  mapCanvas: null,
  _hoverId: null, _hoverLast: null,

  init(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.buildMinimap();
  },

  resize(w, h) {
    this.vw = w; this.vh = h;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  },

  font(size, weight = 700) { return weight + ' ' + size + 'px "Segoe UI", system-ui, sans-serif'; },

  text(t, x, y, size, color, opts = {}) {
    const c = this.ctx;
    c.save();
    c.font = this.font(size, opts.weight || 700);
    c.textAlign = opts.align || 'left';
    c.textBaseline = opts.baseline || 'alphabetic';
    c.globalAlpha = opts.alpha !== undefined ? opts.alpha : 1;
    if (opts.blur) { c.shadowColor = color; c.shadowBlur = opts.blur; }
    else { c.shadowColor = 'rgba(0,0,0,0.9)'; c.shadowBlur = 4; }
    c.fillStyle = color;
    c.fillText(t, x, y);
    c.restore();
  },

  panel(x, y, w, h, stroke) {
    const c = this.ctx;
    c.fillStyle = 'rgba(5,8,18,0.82)';
    c.strokeStyle = stroke || 'rgba(120,200,255,0.4)';
    c.lineWidth = 1.5;
    c.fillRect(x, y, w, h);
    c.strokeRect(x, y, w, h);
  },

  button(id, x, y, w, h, label, opts = {}) {
    const m = Input.mouse;
    const hover = !Input.locked && m.x >= x && m.x <= x + w && m.y >= y && m.y <= y + h && !opts.disabled;
    if (hover) this._hoverId = id;
    const c = this.ctx;
    c.save();
    c.globalAlpha = opts.disabled ? 0.35 : 1;
    c.fillStyle = hover ? 'rgba(40,80,120,0.92)' : 'rgba(8,14,30,0.88)';
    c.strokeStyle = hover ? '#ffd24d' : 'rgba(120,200,255,0.4)';
    c.lineWidth = hover ? 2 : 1.5;
    c.fillRect(x, y, w, h);
    c.strokeRect(x, y, w, h);
    this.text(label, x + w / 2, y + h / 2 + 6, opts.size || 17,
      hover ? '#ffffff' : (opts.color || '#cfe9ff'), { align: 'center', blur: hover ? 10 : 0 });
    c.restore();
    return hover && m.lmbPressed && !opts.disabled;
  },

  banner(title, sub) {
    this.banners.push({ title, sub, t: 3.0, maxT: 3.0 });
    if (this.banners.length > 2) this.banners.shift();
  },
  objective(t) { this.objectiveText = t; },
  flashStars() { this.starFlash = 1; },
  flashDamage() { this.damageFlash = 0.5; },
  popMoney(amt) { this.moneyPop = 1.4; this.moneyPopAmt = amt; },
  showStation(name) { this.stationName = name; this.stationT = 2.2; },
  shake(amp) { this.shakeAmp = Math.min(18, Math.max(this.shakeAmp, amp)); },

  update(dt) {
    for (const b of this.banners) b.t -= dt;
    while (this.banners.length && this.banners[0].t <= 0) this.banners.shift();
    this.starFlash = Math.max(0, this.starFlash - dt * 2);
    this.moneyPop = Math.max(0, this.moneyPop - dt);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.6);
    this.stationT = Math.max(0, this.stationT - dt);
    this.shakeAmp = Math.max(0, this.shakeAmp - dt * 30);
    this.shakeX = Util.rand(-this.shakeAmp, this.shakeAmp);
    this.shakeY = Util.rand(-this.shakeAmp, this.shakeAmp);
  },

  // pre-render city roads to an offscreen map texture
  buildMinimap() {
    const S = CONFIG.CITY.SIZE;
    const px = 512;
    const mc = document.createElement('canvas');
    mc.width = mc.height = px;
    const c = mc.getContext('2d');
    const k = px / S;
    c.fillStyle = '#0a0d18';
    c.fillRect(0, 0, px, px);
    // blocks tinted by type
    for (let bx = 0; bx < CONFIG.CITY.BLOCKS; bx++) {
      for (let bz = 0; bz < CONFIG.CITY.BLOCKS; bz++) {
        const b = City.blocks[bx][bz];
        const x0 = (bx * CONFIG.CITY.CELL + CONFIG.CITY.ROAD) * k;
        const z0 = (bz * CONFIG.CITY.CELL + CONFIG.CITY.ROAD) * k;
        c.fillStyle = b.type === 'park' ? '#11331c' : b.type === 'plaza' ? '#272736' : '#161a28';
        c.fillRect(x0, z0, CONFIG.CITY.BLOCK * k, CONFIG.CITY.BLOCK * k);
      }
    }
    // roads
    c.strokeStyle = '#3a4258';
    c.lineWidth = Math.max(2, CONFIG.CITY.ROAD * k * 0.8);
    c.beginPath();
    for (const r of City.roadCenters) {
      c.moveTo(r * k, 0); c.lineTo(r * k, px);
      c.moveTo(0, r * k); c.lineTo(px, r * k);
    }
    c.stroke();
    this.mapCanvas = mc;
    this.mapScale = k;
  },

  // =========================================================================
  drawHUD(game) {
    const c = this.ctx;
    c.clearRect(0, 0, this.vw, this.vh);
    c.save();
    c.translate(this.shakeX, this.shakeY);

    // damage vignette
    if (this.damageFlash > 0 || game.player.hp < 35) {
      const a = Math.min(0.5, this.damageFlash + (game.player.hp < 35 ? (35 - game.player.hp) / 35 * 0.3 : 0));
      const g = c.createRadialGradient(this.vw / 2, this.vh / 2, this.vh * 0.35, this.vw / 2, this.vh / 2, this.vh * 0.8);
      g.addColorStop(0, 'rgba(255,20,40,0)');
      g.addColorStop(1, 'rgba(255,20,40,' + a + ')');
      c.fillStyle = g;
      c.fillRect(0, 0, this.vw, this.vh);
    }

    this.drawMinimap(game);

    // cash
    const money = Util.formatMoney(game.save.money);
    this.text(money, this.vw - 24, 46, 30, '#7dff8a', { align: 'right', blur: 10 });
    if (this.moneyPop > 0) {
      this.text((this.moneyPopAmt >= 0 ? '+' : '') + Util.formatMoney(this.moneyPopAmt).replace('$-', '-$'),
        this.vw - 24, 78, 18, this.moneyPopAmt >= 0 ? '#b8ffc2' : '#ff8a8a',
        { align: 'right', alpha: Math.min(1, this.moneyPop) });
    }

    // wanted stars
    const stars = Police.stars();
    let sx = this.vw - 24;
    for (let i = CONFIG.WANTED.MAX_STARS - 1; i >= 0; i--) {
      const on = i < stars;
      const flash = on && this.starFlash > 0 && Math.floor(performance.now() / 120) % 2 === 0;
      this.text('★', sx, 112, 26, flash ? '#ffffff' : on ? '#ffd24d' : 'rgba(120,140,170,0.25)',
        { align: 'right', blur: on ? 10 : 0 });
      sx -= 30;
    }
    if (Police.bustT > 0.2) {
      this.text('THEY\'RE ON YOU', this.vw - 24, 140, 13, '#ff6a6a', { align: 'right', alpha: 0.6 + 0.4 * Math.sin(performance.now() / 90) });
    }

    // health + armor-ish bar (bottom right)
    const hw = 170;
    this.panel(this.vw - hw - 24, this.vh - 56, hw, 14);
    c.fillStyle = game.player.hp < 35 ? '#ff4d5e' : '#5dd96a';
    c.fillRect(this.vw - hw - 22, this.vh - 54, (hw - 4) * Util.clamp(game.player.hp / CONFIG.PLAYER.hp, 0, 1), 10);

    // vehicle info / speed
    if (game.player.car) {
      const car = game.player.car;
      const mph = Math.round(car.speed() * 2.237);
      this.text(mph, this.vw - 60, this.vh - 80, 42, '#ffffff', { align: 'right', blur: 8 });
      this.text('MPH', this.vw - 24, this.vh - 80, 14, 'rgba(200,225,255,0.7)', { align: 'right' });
      this.text(car.def.name, this.vw - 24, this.vh - 128, 13, '#9fd4ff', { align: 'right' });
      // car damage bar
      this.panel(this.vw - hw - 24, this.vh - 36, hw, 10);
      c.fillStyle = car.hp < 35 ? '#ff8a3d' : '#4da6ff';
      c.fillRect(this.vw - hw - 22, this.vh - 34, (hw - 4) * Util.clamp(car.hp / car.def.hp, 0, 1), 6);
    }

    // district + radio
    this.text(City.districtAt(game.px(), game.pz()), 24, this.vh - 26, 15, '#9fd4ff', { blur: 6 });
    if (this.stationT > 0) {
      this.text('♪ ' + this.stationName, this.vw / 2, this.vh - 60, 17, '#ffd24d',
        { align: 'center', alpha: Math.min(1, this.stationT), blur: 8 });
    }

    // mission objective + timer
    if (Missions.active) {
      const A = Missions.active;
      this.text(A.def.name, this.vw / 2, 38, 17, '#ffd24d', { align: 'center', blur: 8 });
      this.text(Util.formatTime(A.t), this.vw / 2, 62, 22, A.t < 12 ? '#ff5d5d' : '#ffffff', { align: 'center', blur: 6 });
      if (this.objectiveText) this.text(this.objectiveText, this.vw / 2, 86, 14, '#cfe9ff', { align: 'center' });
    }

    // interaction prompt
    if (game.prompt) {
      this.text(game.prompt, this.vw / 2, this.vh - 110, 16, '#ffffff',
        { align: 'center', blur: 8, alpha: 0.75 + 0.25 * Math.sin(performance.now() / 240) });
    }

    // crosshair on foot
    if (!game.player.car) {
      c.strokeStyle = 'rgba(255,255,255,0.85)';
      c.lineWidth = 1.5;
      const cx = this.vw / 2, cy = this.vh / 2;
      c.beginPath();
      c.moveTo(cx - 9, cy); c.lineTo(cx - 3, cy);
      c.moveTo(cx + 3, cy); c.lineTo(cx + 9, cy);
      c.moveTo(cx, cy - 9); c.lineTo(cx, cy - 3);
      c.moveTo(cx, cy + 3); c.lineTo(cx, cy + 9);
      c.stroke();
    }

    // banners
    if (this.banners.length) {
      const b = this.banners[0];
      const t = b.t / b.maxT;
      const a = Util.clamp(t > 0.85 ? (1 - t) / 0.15 : Math.min(1, (1 - t) * 7), 0, 1);
      this.text(b.title, this.vw / 2, this.vh * 0.24, 40, '#ffd24d', { align: 'center', blur: 18, alpha: a });
      if (b.sub) this.text(b.sub, this.vw / 2, this.vh * 0.24 + 34, 16, '#ffffff', { align: 'center', alpha: a });
    }

    c.restore();
  },

  drawMinimap(game) {
    const c = this.ctx;
    const R = 92;
    const cx = 24 + R, cy = this.vh - 24 - R;

    c.save();
    c.beginPath();
    c.arc(cx, cy, R, 0, Util.TAU);
    c.clip();
    c.fillStyle = '#06080f';
    c.fillRect(cx - R, cy - R, R * 2, R * 2);

    const zoom = 0.52;            // map px per world px on screen
    const heading = game.cameraYaw();
    c.translate(cx, cy);
    c.rotate(heading + Math.PI);  // map rotates so "up" is where you face
    c.scale(zoom, zoom);
    const k = this.mapScale;
    c.translate(-game.px() * k, -game.pz() * k);
    c.drawImage(this.mapCanvas, 0, 0);

    const blip = (x, z, color, size) => {
      c.fillStyle = color;
      c.beginPath();
      c.arc(x * k, z * k, size / zoom, 0, Util.TAU);
      c.fill();
    };
    for (const m of Missions.markers) {
      blip(m.x, m.z, m.type === 'race' ? '#39d6ff' : m.type === 'delivery' ? '#ffd24d' : '#ff5d68', 4);
    }
    const nav = Missions.navTarget();
    if (nav) blip(nav.x, nav.z, '#54ff7d', 5);
    for (const car of Vehicles.list) {
      if (car.kind === 'police' && !car.dead) blip(car.x, car.z, '#ff3b4d', 3.5);
    }
    c.restore();

    // player arrow (always centered, pointing up = facing direction)
    c.save();
    c.translate(cx, cy);
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.moveTo(0, -7); c.lineTo(5, 6); c.lineTo(-5, 6);
    c.closePath(); c.fill();
    c.restore();

    // ring
    c.strokeStyle = 'rgba(120,200,255,0.5)';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(cx, cy, R, 0, Util.TAU);
    c.stroke();
  },

  // =========================================================================
  // SCREENS
  // =========================================================================
  drawTitle(game) {
    const c = this.ctx;
    c.clearRect(0, 0, this.vw, this.vh);
    const t = performance.now() / 1000;
    this.text('H O T W I R E', this.vw / 2, this.vh * 0.3, Math.min(84, this.vw / 9), '#ffd24d',
      { align: 'center', blur: 30 * (0.8 + 0.2 * Math.sin(t * 2)) });
    this.text('A NEON CITY IS WAITING. EVERYTHING IN IT HAS KEYS.', this.vw / 2, this.vh * 0.3 + 48, 16,
      '#9fd4ff', { align: 'center' });

    if (!Sound.ctx) {
      this.text('CLICK TO START THE ENGINE', this.vw / 2, this.vh * 0.58, 20, '#ffffff',
        { align: 'center', alpha: 0.55 + 0.45 * Math.sin(t * 4), blur: 10 });
      return;
    }
    const bw = 280, bx = this.vw / 2 - bw / 2;
    if (this.button('drive', bx, this.vh * 0.5, bw, 54, 'HIT THE STREETS', { size: 20 })) {
      Sound.sfx('click');
      game.beginPlay();
    }
    if (this.button('settings', bx, this.vh * 0.5 + 70, bw, 46, 'SETTINGS')) {
      Sound.sfx('click');
      game.settingsFrom = 'title';
      game.state = 'settings';
    }
    const st = game.save.stats;
    this.text('JOBS ' + st.missionsDone + '   ·   WRECKED ' + st.carsWrecked + '   ·   BUSTED ' + st.timesBusted +
      '   ·   BEST RACE ' + (game.save.bestRace ? game.save.bestRace + 's' : '—'),
      this.vw / 2, this.vh - 70, 13, 'rgba(180,215,255,0.6)', { align: 'center' });
    this.text('WASD drive/walk · MOUSE look · F enter/exit car · SPACE handbrake/sprint · LMB shoot · R radio · G garage · ESC pause',
      this.vw / 2, this.vh - 42, 13, 'rgba(180,215,255,0.45)', { align: 'center' });
  },

  drawPause(game) {
    const c = this.ctx;
    this.drawHUD(game);
    c.fillStyle = 'rgba(3,5,12,0.78)';
    c.fillRect(0, 0, this.vw, this.vh);
    this.text('PAUSED', this.vw / 2, this.vh * 0.26, 44, '#ffffff', { align: 'center', blur: 16 });
    const bw = 280, bx = this.vw / 2 - bw / 2;
    let by = this.vh * 0.38;
    if (this.button('resume', bx, by, bw, 50, 'BACK TO THE STREET', { size: 18 })) { Sound.sfx('click'); game.resume(); }
    by += 64;
    if (this.button('p_set', bx, by, bw, 46, 'SETTINGS')) { Sound.sfx('click'); game.settingsFrom = 'pause'; game.state = 'settings'; }
    by += 60;
    if (this.button('quit', bx, by, bw, 46, 'QUIT TO TITLE', { color: '#ff8a8a' })) { Sound.sfx('click'); game.toTitle(); }
  },

  drawSettings(game) {
    const c = this.ctx;
    c.clearRect(0, 0, this.vw, this.vh);
    c.fillStyle = 'rgba(3,5,12,0.88)';
    c.fillRect(0, 0, this.vw, this.vh);
    this.text('SETTINGS', this.vw / 2, this.vh * 0.18, 36, '#ffffff', { align: 'center', blur: 14 });
    const s = game.save.settings;
    const rows = [
      { key: 'master', label: 'MASTER VOLUME', type: 'vol' },
      { key: 'sfx', label: 'EFFECTS', type: 'vol' },
      { key: 'radio', label: 'RADIO', type: 'vol' },
      { key: 'draw', label: 'DRAW DISTANCE', type: 'cycle', opts: [['0.7', 'NEAR'], ['1', 'CITY'], ['1.4', 'FAR']] },
    ];
    let y = this.vh * 0.3;
    for (const row of rows) {
      this.text(row.label, this.vw / 2 - 40, y + 28, 15, '#9fd4ff', { align: 'right' });
      if (row.type === 'vol') {
        const val = Math.round(s[row.key] * 100);
        if (this.button('set_' + row.key, this.vw / 2, y, 170, 44, val + '%')) {
          s[row.key] = ((val + 25) % 125) / 100;
          if (s[row.key] > 1) s[row.key] = 0;
          Meta.apply(); Meta.save(); Sound.sfx('click');
        }
      } else {
        const cur = String(s[row.key]);
        const idx = row.opts.findIndex((o) => o[0] === cur);
        const label = idx >= 0 ? row.opts[idx][1] : row.opts[1][1];
        if (this.button('set_' + row.key, this.vw / 2, y, 170, 44, label)) {
          const next = row.opts[(idx + 1) % row.opts.length];
          s[row.key] = parseFloat(next[0]);
          Meta.save(); Sound.sfx('click');
        }
      }
      y += 58;
    }
    if (this.button('back_set', this.vw / 2 - 110, y + 20, 220, 48, '◀ BACK')) {
      Sound.sfx('click');
      game.state = game.settingsFrom || 'title';
      if (game.state === 'pause') {} else if (game.state === 'play') game.resume();
    }
  },

  drawGarage(game) {
    const c = this.ctx;
    this.drawHUD(game);
    c.fillStyle = 'rgba(3,5,12,0.82)';
    c.fillRect(0, 0, this.vw, this.vh);
    this.text('GARAGE', this.vw / 2, this.vh * 0.18, 38, '#ffd24d', { align: 'center', blur: 14 });
    this.text('Your cash: ' + Util.formatMoney(game.save.money), this.vw / 2, this.vh * 0.18 + 34, 16, '#7dff8a', { align: 'center' });

    const tiers = ['junker', 'sedan', 'sport'];
    const cw = 250, gap = 26;
    let x = this.vw / 2 - (tiers.length * cw + (tiers.length - 1) * gap) / 2;
    const y = this.vh * 0.32;
    for (const tier of tiers) {
      const def = CONFIG.CARS[tier];
      const owned = game.save.ownedTiers[tier];
      this.panel(x, y, cw, 180, owned ? 'rgba(125,255,138,0.5)' : undefined);
      this.text(def.name, x + cw / 2, y + 36, 20, '#ffffff', { align: 'center', blur: 6 });
      this.text('TOP ' + Math.round(def.top * 2.237) + ' MPH  ·  GRIP ' + Math.round(def.grip * 100) + '%',
        x + cw / 2, y + 64, 12.5, '#9fd4ff', { align: 'center' });
      if (owned) {
        if (this.button('spawn_' + tier, x + 30, y + 110, cw - 60, 44, 'DELIVER IT', { color: '#7dff8a' })) {
          Sound.sfx('click');
          game.deliverCar(tier);
        }
      } else {
        const afford = game.save.money >= def.price;
        if (this.button('buy_' + tier, x + 30, y + 110, cw - 60, 44, 'BUY ' + Util.formatMoney(def.price),
          { disabled: !afford, color: '#ffd24d' })) {
          Sound.sfx('money');
          game.save.money -= def.price;
          game.save.ownedTiers[tier] = true;
          Meta.save();
        }
      }
      x += cw + gap;
    }
    if (this.button('back_gar', this.vw / 2 - 110, y + 220, 220, 48, '◀ BACK (G)')) {
      Sound.sfx('click'); game.resume();
    }
  },

  drawDead(game) {
    const c = this.ctx;
    this.drawHUD(game);
    const t = Math.min(1, game.deadT / 1.2);
    c.fillStyle = 'rgba(8,2,4,' + (0.6 * t) + ')';
    c.fillRect(0, 0, this.vw, this.vh);
    const title = game.deadKind === 'busted' ? 'BUSTED' : 'WASTED';
    const color = game.deadKind === 'busted' ? '#6aa9ff' : '#ff4d5e';
    this.text(title, this.vw / 2, this.vh * 0.4, 76 * (0.8 + 0.2 * t), color, { align: 'center', blur: 30, alpha: t });
    this.text(game.deadLine, this.vw / 2, this.vh * 0.4 + 52, 16, '#e8f2ff', { align: 'center', alpha: t });
    this.text('-' + Util.formatMoney(game.deadKind === 'busted' ? CONFIG.ECONOMY.BUSTED_FEE : CONFIG.ECONOMY.WASTED_FEE).slice(0),
      this.vw / 2, this.vh * 0.4 + 80, 15, '#ff9a9a', { align: 'center', alpha: t });
    if (game.deadT > 2.2) {
      this.text('rolling out again…', this.vw / 2, this.vh * 0.62, 14, '#9fd4ff',
        { align: 'center', alpha: 0.5 + 0.5 * Math.sin(performance.now() / 200) });
    }
  },

  beginFrame() { this._hoverLast = this._hoverId; this._hoverId = null; },
  endFrame() { if (this._hoverId && this._hoverId !== this._hoverLast) Sound.sfx('hover'); },
};
