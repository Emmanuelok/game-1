// ============================================================================
// VOIDSTORM — ui.js
// All-canvas UI: immediate-mode buttons, HUD, title, hangar, draft cards,
// codex, settings, pause, game over. Neon glow everywhere.
// ============================================================================

const UI = {
  _hoverId: null,
  _hoverIdLast: null,

  font(size, weight = 700) { return weight + ' ' + size + 'px "Segoe UI", system-ui, sans-serif'; },

  glowText(ctx, text, x, y, size, color, opts = {}) {
    ctx.save();
    ctx.font = this.font(size, opts.weight || 700);
    ctx.textAlign = opts.align || 'center';
    ctx.textBaseline = opts.baseline || 'middle';
    ctx.globalAlpha = opts.alpha !== undefined ? opts.alpha : 1;
    if (opts.blur !== 0) {
      ctx.shadowColor = color;
      ctx.shadowBlur = opts.blur || size * 0.6;
    }
    ctx.fillStyle = opts.fill || color;
    ctx.fillText(text, x, y);
    ctx.restore();
  },

  panel(ctx, x, y, w, h, opts = {}) {
    ctx.save();
    ctx.fillStyle = opts.fill || 'rgba(6,12,26,0.86)';
    ctx.strokeStyle = opts.stroke || 'rgba(90,200,255,0.5)';
    ctx.lineWidth = opts.lineWidth || 1.5;
    ctx.beginPath();
    const r = opts.radius || 10;
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  },

  button(ctx, id, x, y, w, h, label, opts = {}) {
    const m = Input.mouse;
    const hover = m.x >= x && m.x <= x + w && m.y >= y && m.y <= y + h && !opts.disabled;
    if (hover) this._hoverId = id;
    const active = hover;
    const color = opts.color || CONFIG.COLORS.player;

    ctx.save();
    ctx.globalAlpha = opts.disabled ? 0.35 : 1;
    this.panel(ctx, x, y, w, h, {
      fill: active ? 'rgba(30,70,110,0.9)' : 'rgba(8,16,32,0.85)',
      stroke: active ? color : 'rgba(90,200,255,0.35)',
      lineWidth: active ? 2 : 1.5,
    });
    this.glowText(ctx, label, x + w / 2, y + h / 2 + 1, opts.size || 17, active ? '#ffffff' : color, { blur: active ? 14 : 0 });
    ctx.restore();

    return hover && m.lmbPressed && !opts.disabled;
  },

  bar(ctx, x, y, w, h, frac, color, bgColor = 'rgba(0,0,0,0.55)') {
    ctx.fillStyle = bgColor;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w * Util.clamp(frac, 0, 1), h);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h);
  },

  beginFrame() { this._hoverIdLast = this._hoverId; this._hoverId = null; },
  endFrame() {
    if (this._hoverId && this._hoverId !== this._hoverIdLast) Sound.sfx('hover');
  },

  // =========================================================================
  // HUD (during runs)
  // =========================================================================
  drawHUD(ctx, game) {
    const vw = game.vw, vh = game.vh;
    const pl = game.player;
    if (!pl) return;

    // --- HP / shield (top left) ---
    const hpW = 240;
    this.panel(ctx, 14, 14, hpW + 16, 58, {});
    this.bar(ctx, 22, 24, hpW, 14, pl.hp / pl.maxHp,
      pl.hp / pl.maxHp < 0.3 ? CONFIG.COLORS.danger : '#3dff88');
    this.glowText(ctx, Math.ceil(pl.hp) + ' / ' + pl.maxHp, 22 + hpW / 2, 31, 11, '#ffffff', { blur: 0 });
    // dash pips + shield
    let px = 22;
    const charges = pl.stats.dashCharges - pl.chargesUsed;
    for (let i = 0; i < pl.stats.dashCharges; i++) {
      ctx.fillStyle = i < charges ? CONFIG.COLORS.player : 'rgba(80,120,150,0.3)';
      ctx.fillRect(px, 46, 26, 7);
      if (i === charges && pl.chargesUsed > 0) {
        ctx.fillStyle = 'rgba(77,243,255,0.5)';
        ctx.fillRect(px, 46, 26 * (pl.dashCdT / pl.dashCooldown()), 7);
      }
      px += 31;
    }
    if (pl.stats.shieldLvl > 0) {
      this.glowText(ctx, pl.shieldReady ? 'AEGIS ◉' : 'AEGIS ' + Math.ceil(pl.shieldT) + 's', 22 + hpW - 30, 50, 11,
        pl.shieldReady ? '#6ad9ff' : 'rgba(106,217,255,0.45)', { blur: 0, align: 'left' });
    }

    // --- score / wave / time (top right) ---
    this.glowText(ctx, Util.formatNum(game.run.score), vw - 20, 30, 26, '#ffffff', { align: 'right', blur: 8 });
    const mult = game.run.combo;
    if (mult > 1.01) {
      const pulse = 1 + game.comboPulse * 0.5;
      this.glowText(ctx, 'x' + mult.toFixed(1), vw - 20, 62, 19 * pulse,
        mult >= 8 ? CONFIG.COLORS.legendary : mult >= 4 ? CONFIG.COLORS.epic : CONFIG.COLORS.player,
        { align: 'right', blur: 10 });
    }
    this.glowText(ctx, 'WAVE ' + game.run.wave, vw - 20, 92, 15, CONFIG.COLORS.hud, { align: 'right', blur: 0 });
    this.glowText(ctx, Util.formatTime(game.run.time), vw - 20, 114, 13, 'rgba(190,235,255,0.7)', { align: 'right', blur: 0 });

    // --- bomb (bottom right) ---
    const bx = vw - 54, by = vh - 90;
    const bombFrac = Util.clamp(1 - game.run.bombCd / pl.bombCooldown(), 0, 1);
    ctx.save();
    ctx.strokeStyle = 'rgba(120,200,255,0.25)';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(bx, by, 24, 0, Util.TAU); ctx.stroke();
    ctx.strokeStyle = bombFrac >= 1 ? CONFIG.COLORS.gold : 'rgba(255,211,77,0.5)';
    ctx.beginPath(); ctx.arc(bx, by, 24, -Math.PI / 2, -Math.PI / 2 + Util.TAU * bombFrac); ctx.stroke();
    this.glowText(ctx, bombFrac >= 1 ? 'NOVA' : Math.ceil(game.run.bombCd) + 's', bx, by, 11,
      bombFrac >= 1 ? '#ffffff' : 'rgba(255,255,255,0.6)', { blur: bombFrac >= 1 ? 8 : 0 });
    this.glowText(ctx, 'Q / RMB', bx, by + 38, 10, 'rgba(190,235,255,0.5)', { blur: 0 });
    ctx.restore();

    // --- XP bar (bottom) ---
    const xpW = vw - 240;
    const need = CONFIG.XP.toLevel(game.run.level);
    this.bar(ctx, 120, vh - 26, xpW, 10, game.run.xp / need, CONFIG.COLORS.xp);
    this.glowText(ctx, 'LV ' + game.run.level, 100, vh - 21, 14, CONFIG.COLORS.xp, { align: 'right', blur: 6 });

    // --- boss bar ---
    const boss = game.director.boss;
    if (boss && boss.spawnT <= 0 && boss.hp > 0) {
      const bw = Math.min(620, vw - 320);
      const bxx = (vw - bw) / 2;
      this.glowText(ctx, boss.name, vw / 2, 30, 17, boss.color, { blur: 12 });
      this.bar(ctx, bxx, 44, bw, 12, boss.hp / boss.maxHp, boss.color);
      for (let i = 1; i < 3; i++) {
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.fillRect(bxx + bw * (i / 3) - 1, 44, 2, 12);
      }
    }

    // --- offscreen threat indicators ---
    for (const e of game.enemies) {
      if (!e.isBoss && !e.elite) continue;
      const sx = e.x - game.cam.x, sy = e.y - game.cam.y;
      if (sx > -30 && sx < vw + 30 && sy > -30 && sy < vh + 30) continue;
      const cx = vw / 2, cy = vh / 2;
      const a = Math.atan2(sy - cy, sx - cx);
      const ex = cx + Math.cos(a) * (Math.min(vw, vh) / 2 - 44);
      const ey = cy + Math.sin(a) * (Math.min(vh, vw) / 2 - 44);
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(a);
      ctx.fillStyle = e.isBoss ? e.color : CONFIG.COLORS.gold;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(12, 0); ctx.lineTo(-6, 7); ctx.lineTo(-6, -7);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }

    // --- low HP vignette + hurt flash ---
    const lowHp = pl.hp / pl.maxHp;
    if (lowHp < 0.35 || pl.hurtFlash > 0) {
      const a = (lowHp < 0.35 ? (0.35 - lowHp) * 1.2 * (0.6 + 0.4 * Math.sin(performance.now() / 130)) : 0) +
        (pl.hurtFlash > 0 ? pl.hurtFlash * 1.4 : 0);
      const grad = ctx.createRadialGradient(vw / 2, vh / 2, vh * 0.32, vw / 2, vh / 2, vh * 0.75);
      grad.addColorStop(0, 'rgba(255,30,60,0)');
      grad.addColorStop(1, 'rgba(255,30,60,' + Util.clamp(a, 0, 0.55) + ')');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, vw, vh);
    }

    // --- crosshair ---
    const m = Input.mouse;
    const kick = 1 + game.crosshairKick * 0.6;
    ctx.strokeStyle = 'rgba(140,240,255,0.9)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(m.x, m.y, 9 * kick, 0, Util.TAU); ctx.stroke();
    ctx.fillStyle = '#dffaff';
    ctx.beginPath(); ctx.arc(m.x, m.y, 1.6, 0, Util.TAU); ctx.fill();

    this.drawBannersAndToasts(ctx, game);
  },

  drawBannersAndToasts(ctx, game) {
    const vw = game.vw, vh = game.vh;
    // center banners (wave announcements, boss names)
    if (game.banners.length) {
      const b = game.banners[0];
      const t = b.t / b.maxT;
      const ease = t > 0.85 ? (1 - t) / 0.15 : Math.min(1, (1 - t) * 8);
      ctx.globalAlpha = Util.clamp(ease, 0, 1);
      const scale = 1 + (1 - Math.min(1, (1 - t) * 6)) * 0.6;
      this.glowText(ctx, b.title, vw / 2, vh * 0.3, 46 * scale, b.color || '#ffffff', { blur: 24 });
      if (b.sub) this.glowText(ctx, b.sub, vw / 2, vh * 0.3 + 44, 17, CONFIG.COLORS.hud, { blur: 6 });
      ctx.globalAlpha = 1;
    }
    // toasts (achievements) top middle-right
    let ty = 140;
    for (const t of game.toasts) {
      const slide = Math.min(1, (t.maxT - t.t) * 4) * Math.min(1, t.t * 3);
      ctx.globalAlpha = Util.clamp(slide, 0, 1);
      this.panel(ctx, game.vw - 320, ty, 300, 54, { stroke: CONFIG.COLORS.gold });
      this.glowText(ctx, t.title, game.vw - 170, ty + 18, 13, CONFIG.COLORS.gold, { blur: 6 });
      this.glowText(ctx, t.sub, game.vw - 170, ty + 38, 11, 'rgba(255,255,255,0.8)', { blur: 0 });
      ctx.globalAlpha = 1;
      ty += 64;
    }
  },

  // =========================================================================
  // TITLE
  // =========================================================================
  drawTitle(ctx, game) {
    const vw = game.vw, vh = game.vh;
    const t = performance.now() / 1000;

    // logo
    const pulse = 0.85 + 0.15 * Math.sin(t * 1.8);
    this.glowText(ctx, 'V O I D S T O R M', vw / 2, vh * 0.24, Math.min(76, vw / 11), CONFIG.COLORS.player, { blur: 34 * pulse });
    this.glowText(ctx, '— LAST LIGHT OF THE WARDEN —', vw / 2, vh * 0.24 + 56, 15, 'rgba(190,235,255,0.75)', { blur: 4 });

    if (!Sound.ctx) {
      this.glowText(ctx, 'CLICK TO INITIALIZE', vw / 2, vh * 0.58,
        20, '#ffffff', { blur: 12, alpha: 0.6 + 0.4 * Math.sin(t * 4) });
      return;
    }

    // intro typewriter (first boot)
    if (!Meta.data.seenIntro) {
      const full = CONFIG.INTRO.join('\n');
      const chars = Math.floor(game.introT * 34);
      const shown = full.slice(0, chars);
      const lines = shown.split('\n');
      let y = vh * 0.42;
      for (const line of lines) {
        this.glowText(ctx, line, vw / 2, y, 16, 'rgba(220,245,255,0.9)', { blur: 4 });
        y += 26;
      }
      if (chars >= full.length) {
        if (this.button(ctx, 'intro_ok', vw / 2 - 110, vh * 0.62, 220, 46, 'TAKE THE HELM')) {
          Meta.data.seenIntro = true;
          Meta.save();
          Sound.sfx('click');
        }
      }
      return;
    }

    // menu
    const bw = 260, bx = vw / 2 - bw / 2;
    let by = vh * 0.46;
    if (this.button(ctx, 'launch', bx, by, bw, 52, 'L A U N C H', { size: 20 })) {
      Sound.sfx('click'); game.state = 'select';
    }
    by += 66;
    if (this.button(ctx, 'codex', bx, by, bw, 44, 'CODEX & RECORDS')) {
      Sound.sfx('click'); game.state = 'codex';
    }
    by += 58;
    if (this.button(ctx, 'settings', bx, by, bw, 44, 'SETTINGS')) {
      Sound.sfx('click'); game.settingsReturn = 'title'; game.state = 'settings';
    }

    // lifetime strip
    const st = Meta.data.stats;
    this.glowText(ctx,
      'BEST SCORE ' + Util.formatNum(st.bestScore) + '    BEST WAVE ' + st.bestWave +
      '    KILLS ' + Util.formatNum(st.kills) + '    RUNS ' + st.runs,
      vw / 2, vh - 64, 13, 'rgba(190,235,255,0.6)', { blur: 0 });
    this.glowText(ctx, 'WASD move · Mouse aim · SPACE dash · Q nova bomb · ESC pause · F fullscreen · M mute',
      vw / 2, vh - 36, 13, 'rgba(190,235,255,0.45)', { blur: 0 });
    this.glowText(ctx, 'v' + CONFIG.VERSION, vw - 30, vh - 18, 11, 'rgba(190,235,255,0.35)', { blur: 0, align: 'right' });
  },

  // =========================================================================
  // SHIP SELECT
  // =========================================================================
  drawSelect(ctx, game) {
    const vw = game.vw, vh = game.vh;
    this.glowText(ctx, 'SELECT YOUR HULL', vw / 2, vh * 0.13, 32, '#ffffff', { blur: 14 });

    const ids = Object.keys(CONFIG.SHIPS);
    const cw = 230, ch = 300, gap = 24;
    const total = ids.length * cw + (ids.length - 1) * gap;
    let x = vw / 2 - total / 2;
    const y = vh * 0.22;

    for (const id of ids) {
      const ship = CONFIG.SHIPS[id];
      const unlocked = Meta.shipUnlocked(id);
      const m = Input.mouse;
      const hover = unlocked && m.x >= x && m.x <= x + cw && m.y >= y && m.y <= y + ch;
      if (hover) this._hoverId = 'ship_' + id;

      this.panel(ctx, x, y, cw, ch, {
        stroke: hover ? ship.color : unlocked ? 'rgba(120,200,255,0.4)' : 'rgba(120,120,140,0.3)',
        lineWidth: hover ? 2.5 : 1.5,
        fill: hover ? 'rgba(20,40,70,0.92)' : 'rgba(8,14,30,0.88)',
      });

      ctx.save();
      if (!unlocked) ctx.globalAlpha = 0.4;
      // ship glyph
      ctx.translate(x + cw / 2, y + 76);
      ctx.rotate(-Math.PI / 2);
      const r = 26;
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(Particles.glow(ship.color), -34, -34, 68, 68);
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = ship.color;
      ctx.lineWidth = 2.5;
      ctx.fillStyle = 'rgba(8,24,40,0.9)';
      ctx.beginPath();
      ctx.moveTo(r + 5, 0);
      ctx.lineTo(-r * 0.7, r * 0.85);
      ctx.lineTo(-r * 0.35, 0);
      ctx.lineTo(-r * 0.7, -r * 0.85);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();

      ctx.save();
      if (!unlocked) ctx.globalAlpha = 0.45;
      this.glowText(ctx, ship.name, x + cw / 2, y + 140, 22, ship.color, { blur: 10 });
      ctx.font = this.font(12, 400);
      ctx.fillStyle = 'rgba(220,240,255,0.85)';
      ctx.textAlign = 'center';
      const lines = Util.wrapText(ctx, ship.desc, cw - 36);
      let ly = y + 168;
      for (const line of lines) { ctx.fillText(line, x + cw / 2, ly); ly += 17; }

      // stat hints
      const mods = ship.mods || {};
      const hints = [];
      if (mods.hpMul) hints.push('HULL ' + Math.round(mods.hpMul * 100) + '%');
      if (mods.speedMul) hints.push('SPD ' + Math.round(mods.speedMul * 100) + '%');
      if (mods.damageMul) hints.push('DMG ' + Math.round(mods.damageMul * 100) + '%');
      if (mods.dashCharges) hints.push('DASH x' + mods.dashCharges);
      if (mods.projectiles) hints.push('+1 SHOT');
      if (mods.orbitals) hints.push('+1 BLADE');
      if (!hints.length) hints.push('BALANCED');
      this.glowText(ctx, hints.join('  ·  '), x + cw / 2, y + ch - 64, 11, CONFIG.COLORS.hud, { blur: 0 });
      ctx.restore();

      if (!unlocked) {
        this.glowText(ctx, '🔒 ' + ship.unlock.text, x + cw / 2, y + ch - 30, 12, 'rgba(255,200,120,0.9)', { blur: 4 });
      } else {
        this.glowText(ctx, hover ? '▶ ENGAGE ◀' : 'SELECT', x + cw / 2, y + ch - 30, 14,
          hover ? '#ffffff' : 'rgba(150,220,255,0.6)', { blur: hover ? 10 : 0 });
        if (hover && Input.mouse.lmbPressed) {
          Sound.sfx('click');
          game.startRun(id);
        }
      }
      x += cw + gap;
    }

    if (this.button(ctx, 'back_sel', 30, vh - 70, 120, 42, '◀ BACK')) {
      Sound.sfx('click'); game.state = 'title';
    }
  },

  // =========================================================================
  // LEVEL-UP DRAFT
  // =========================================================================
  drawLevelup(ctx, game) {
    const vw = game.vw, vh = game.vh;
    ctx.fillStyle = 'rgba(2,4,12,0.78)';
    ctx.fillRect(0, 0, vw, vh);

    const t = Math.min(1, game.draftT * 3);
    this.glowText(ctx, 'SYSTEM UPGRADE AVAILABLE', vw / 2, vh * 0.14, 30, CONFIG.COLORS.xp, { blur: 18, alpha: t });
    this.glowText(ctx, 'LEVEL ' + game.run.level, vw / 2, vh * 0.14 + 36, 16, 'rgba(220,255,240,0.7)', { blur: 0, alpha: t });

    const cards = game.draftCards;
    const cw = 244, ch = 330, gap = 22;
    const total = cards.length * cw + (cards.length - 1) * gap;
    let x = vw / 2 - total / 2;
    const y = vh * 0.24;

    for (let i = 0; i < cards.length; i++) {
      const def = cards[i];
      const lvl = Upgrades.level(game, def.id);
      const rcolor = Upgrades.RARITY_COLOR[def.rarity];
      const m = Input.mouse;
      const slide = Util.clamp(game.draftT * 3 - i * 0.25, 0, 1);
      const yy = y + (1 - Util.easeOutCubic(slide)) * 60;
      const hover = slide >= 1 && m.x >= x && m.x <= x + cw && m.y >= yy && m.y <= yy + ch;
      if (hover) this._hoverId = 'card_' + i;

      ctx.save();
      ctx.globalAlpha = slide;
      this.panel(ctx, x, yy, cw, ch, {
        stroke: hover ? '#ffffff' : rcolor,
        lineWidth: hover ? 3 : 2,
        fill: hover ? 'rgba(24,40,72,0.96)' : 'rgba(10,14,30,0.94)',
      });
      // rarity ribbon
      ctx.fillStyle = rcolor;
      ctx.globalAlpha = slide * (hover ? 1 : 0.85);
      ctx.fillRect(x + 1, yy + 1, cw - 2, 5);
      ctx.globalAlpha = slide;

      this.glowText(ctx, def.rarity.toUpperCase(), x + cw / 2, yy + 28, 11, rcolor, { blur: 6 });
      this.glowText(ctx, def.name, x + cw / 2, yy + 58, 19, '#ffffff', { blur: hover ? 12 : 4 });

      // level pips
      let pipX = x + cw / 2 - (def.max * 16) / 2 + 8;
      for (let p = 0; p < def.max; p++) {
        ctx.fillStyle = p < lvl ? rcolor : p === lvl ? '#ffffff' : 'rgba(120,140,170,0.3)';
        ctx.beginPath();
        ctx.arc(pipX, yy + 84, p === lvl ? 5 : 3.5, 0, Util.TAU);
        ctx.fill();
        pipX += 16;
      }

      ctx.font = this.font(14, 600);
      ctx.fillStyle = '#d6ecff';
      ctx.textAlign = 'center';
      const descLines = Util.wrapText(ctx, def.desc, cw - 40);
      let ly = yy + 122;
      for (const line of descLines) { ctx.fillText(line, x + cw / 2, ly); ly += 20; }

      ctx.font = 'italic ' + this.font(11.5, 400).slice(4);
      ctx.fillStyle = 'rgba(160,200,235,0.75)';
      const flavLines = Util.wrapText(ctx, def.flavor, cw - 44);
      ly = yy + ch - 78;
      for (const line of flavLines) { ctx.fillText(line, x + cw / 2, ly); ly += 16; }

      const syn = Upgrades.synergyHint(game, def);
      if (syn) {
        this.glowText(ctx, '⚡ SYNERGY: ' + syn, x + cw / 2, yy + ch - 24, 11.5, CONFIG.COLORS.gold, { blur: 6 });
      }
      ctx.restore();

      if (hover && Input.mouse.lmbPressed) {
        game.pickUpgrade(def);
      }
      x += cw + gap;
    }

    // reroll
    if (game.run.rerolls > 0) {
      if (this.button(ctx, 'reroll', vw / 2 - 110, y + ch + 26, 220, 44,
        '↻ REROLL (' + game.run.rerolls + ')', { color: CONFIG.COLORS.gold })) {
        Sound.sfx('click');
        game.run.rerolls--;
        game.draftCards = Upgrades.rollDraft(game, 3 + game.player.stats.extraChoice);
      }
    }

    this.drawOwnedStrip(ctx, game, vh - 46);
  },

  drawOwnedStrip(ctx, game, y) {
    const owned = Object.keys(game.run.upgrades);
    if (!owned.length) return;
    const parts = owned.map((id) => {
      const def = Upgrades.byId(id);
      return def.name + ' ' + game.run.upgrades[id];
    });
    this.glowText(ctx, parts.join('  ·  '), game.vw / 2, y, 11.5, 'rgba(170,220,255,0.65)', { blur: 0 });
  },

  // =========================================================================
  // PAUSE
  // =========================================================================
  drawPause(ctx, game) {
    const vw = game.vw, vh = game.vh;
    ctx.fillStyle = 'rgba(2,4,12,0.7)';
    ctx.fillRect(0, 0, vw, vh);
    this.glowText(ctx, 'PAUSED', vw / 2, vh * 0.2, 42, '#ffffff', { blur: 18 });
    this.glowText(ctx, 'WAVE ' + game.run.wave + '  ·  ' + Util.formatTime(game.run.time) + '  ·  ' +
      Util.formatNum(game.run.score) + ' PTS  ·  ' + game.run.kills + ' KILLS',
      vw / 2, vh * 0.2 + 42, 14, CONFIG.COLORS.hud, { blur: 0 });

    const bw = 260, bx = vw / 2 - bw / 2;
    let by = vh * 0.38;
    if (this.button(ctx, 'resume', bx, by, bw, 50, 'RESUME', { size: 18 })) {
      Sound.sfx('click'); game.state = 'run';
    }
    by += 64;
    if (this.button(ctx, 'p_settings', bx, by, bw, 44, 'SETTINGS')) {
      Sound.sfx('click'); game.settingsReturn = 'pause'; game.state = 'settings';
    }
    by += 58;
    if (this.button(ctx, 'abandon', bx, by, bw, 44, 'ABANDON RUN', { color: CONFIG.COLORS.danger })) {
      Sound.sfx('click'); game.playerDied(true);
    }
    this.drawOwnedStrip(ctx, game, vh - 40);
  },

  // =========================================================================
  // SETTINGS
  // =========================================================================
  drawSettings(ctx, game) {
    const vw = game.vw, vh = game.vh;
    if (game.settingsReturn === 'pause') {
      ctx.fillStyle = 'rgba(2,4,12,0.85)';
      ctx.fillRect(0, 0, vw, vh);
    }
    this.glowText(ctx, 'SETTINGS', vw / 2, vh * 0.14, 36, '#ffffff', { blur: 16 });

    const s = Meta.data.settings;
    const rows = [
      { key: 'master', label: 'MASTER VOLUME', type: 'vol' },
      { key: 'music', label: 'MUSIC', type: 'vol' },
      { key: 'sfx', label: 'EFFECTS', type: 'vol' },
      { key: 'shake', label: 'SCREEN SHAKE', type: 'toggle' },
      { key: 'particles', label: 'PARTICLE DENSITY', type: 'toggle', on: 'FULL', off: 'REDUCED' },
      { key: 'autofire', label: 'AUTO-FIRE', type: 'toggle' },
    ];
    let y = vh * 0.26;
    for (const row of rows) {
      this.glowText(ctx, row.label, vw / 2 - 40, y + 21, 15, CONFIG.COLORS.hud, { align: 'right', blur: 0 });
      if (row.type === 'vol') {
        const val = Math.round(s[row.key] * 100);
        if (this.button(ctx, 'set_' + row.key, vw / 2, y, 170, 42, val + '%')) {
          s[row.key] = ((val + 25) % 125) / 100;
          if (s[row.key] > 1) s[row.key] = 0;
          Meta.applySettings(); Meta.save(); Sound.sfx('click');
        }
      } else {
        const onLabel = row.on || 'ON', offLabel = row.off || 'OFF';
        if (this.button(ctx, 'set_' + row.key, vw / 2, y, 170, 42, s[row.key] ? onLabel : offLabel,
          { color: s[row.key] ? '#3dff88' : 'rgba(160,180,200,0.8)' })) {
          s[row.key] = s[row.key] ? 0 : 1;
          Meta.applySettings(); Meta.save(); Sound.sfx('click');
          if (row.key === 'autofire') game.autofire = !!s.autofire;
        }
      }
      y += 56;
    }

    if (this.button(ctx, 'back_set', vw / 2 - 110, y + 16, 220, 46, '◀ BACK')) {
      Sound.sfx('click');
      game.state = game.settingsReturn || 'title';
    }
  },

  // =========================================================================
  // CODEX — achievements + enemy intel
  // =========================================================================
  drawCodex(ctx, game) {
    const vw = game.vw, vh = game.vh;
    this.glowText(ctx, 'CODEX & RECORDS', vw / 2, 54, 30, '#ffffff', { blur: 14 });

    // achievements (left column)
    const ax = vw * 0.06, aw = vw * 0.42;
    this.glowText(ctx, '— ACHIEVEMENTS —', ax + aw / 2, 100, 15, CONFIG.COLORS.gold, { blur: 6 });
    let y = 126;
    const colH = 30;
    for (const a of CONFIG.ACHIEVEMENTS) {
      const got = Meta.has(a.id);
      ctx.font = this.font(12.5, got ? 700 : 400);
      ctx.textAlign = 'left';
      ctx.fillStyle = got ? CONFIG.COLORS.gold : 'rgba(140,170,200,0.5)';
      ctx.fillText((got ? '★ ' : '○ ') + a.name, ax, y);
      ctx.fillStyle = got ? 'rgba(220,240,255,0.8)' : 'rgba(140,170,200,0.4)';
      ctx.font = this.font(11.5, 400);
      ctx.fillText(a.desc, ax + 150, y);
      y += colH;
    }

    // enemy intel (right column)
    const ex = vw * 0.54, ew = vw * 0.4;
    this.glowText(ctx, '— THREAT INTEL —', ex + ew / 2, 100, 15, CONFIG.COLORS.danger, { blur: 6 });
    y = 130;
    const killsBy = Meta.data.stats.killsByType;
    for (const key in CONFIG.ENEMIES) {
      const def = CONFIG.ENEMIES[key];
      const kills = killsBy[key] || 0;
      const known = kills > 0;
      ctx.textAlign = 'left';
      ctx.font = this.font(13, 700);
      ctx.fillStyle = known ? def.color : 'rgba(140,170,200,0.45)';
      ctx.fillText(known ? def.name.toUpperCase() : '???', ex, y);
      ctx.font = this.font(11, 400);
      ctx.fillStyle = 'rgba(190,225,255,0.55)';
      ctx.textAlign = 'right';
      ctx.fillText(known ? kills + ' destroyed' : 'no data', ex + ew, y);
      if (known) {
        ctx.textAlign = 'left';
        ctx.font = 'italic ' + this.font(11, 400).slice(4);
        ctx.fillStyle = 'rgba(170,205,235,0.7)';
        ctx.fillText(def.lore, ex, y + 17);
      }
      y += known ? 44 : 30;
    }
    // bosses
    for (const b of CONFIG.BOSSES) {
      const kills = Meta.data.stats.bossKills[b.id] || 0;
      const known = kills > 0;
      ctx.textAlign = 'left';
      ctx.font = this.font(13, 700);
      ctx.fillStyle = known ? b.color : 'rgba(140,170,200,0.45)';
      ctx.fillText(known ? '◆ ' + b.name : '◆ ???', ex, y);
      if (known) {
        ctx.font = 'italic ' + this.font(11, 400).slice(4);
        ctx.fillStyle = 'rgba(170,205,235,0.7)';
        ctx.fillText(b.lore, ex, y + 17);
      }
      y += known ? 44 : 30;
    }

    if (this.button(ctx, 'back_codex', 30, vh - 70, 120, 42, '◀ BACK')) {
      Sound.sfx('click'); game.state = 'title';
    }
  },

  // =========================================================================
  // GAME OVER
  // =========================================================================
  drawGameover(ctx, game) {
    const vw = game.vw, vh = game.vh;
    const t = Math.min(1, game.overT / 1.2);
    ctx.fillStyle = 'rgba(2,2,8,' + (0.55 + t * 0.3) + ')';
    ctx.fillRect(0, 0, vw, vh);

    this.glowText(ctx, 'SIGNAL LOST', vw / 2, vh * 0.16, 52, CONFIG.COLORS.danger, { blur: 26, alpha: t });
    this.glowText(ctx, game.overLine, vw / 2, vh * 0.16 + 48, 15, 'rgba(220,235,255,0.75)', { blur: 0, alpha: t });

    if (t >= 1) {
      const r = game.run;
      const st = Meta.data.stats;
      const rows = [
        ['SCORE', Util.formatNum(r.score) + (r.score >= st.bestScore && r.score > 0 ? '  ★ NEW BEST' : '')],
        ['WAVE REACHED', r.wave + (r.wave >= st.bestWave && r.wave > 0 ? '  ★ NEW BEST' : '')],
        ['TIME SURVIVED', Util.formatTime(r.time)],
        ['ENEMIES DESTROYED', Util.formatNum(r.kills)],
        ['HIGHEST COMBO', 'x' + r.maxCombo.toFixed(1)],
        ['BULLETS GRAZED', r.grazes],
        ['LEVEL REACHED', r.level],
        ['DAMAGE DEALT', Util.formatNum(r.damageDealt)],
      ];
      let y = vh * 0.32;
      for (const [label, val] of rows) {
        this.glowText(ctx, label, vw / 2 - 30, y, 14, 'rgba(160,200,235,0.75)', { align: 'right', blur: 0 });
        this.glowText(ctx, String(val), vw / 2 + 10, y, 15, String(val).includes('★') ? CONFIG.COLORS.gold : '#ffffff', { align: 'left', blur: 4 });
        y += 30;
      }

      // build recap
      const owned = Object.keys(game.run.upgrades);
      if (owned.length) {
        this.glowText(ctx, 'FINAL BUILD', vw / 2, y + 16, 13, CONFIG.COLORS.epic, { blur: 6 });
        const parts = owned.map((id) => Upgrades.byId(id).name + ' ' + game.run.upgrades[id]);
        ctx.font = this.font(11.5, 400);
        const lines = Util.wrapText(ctx, parts.join('  ·  '), vw * 0.7);
        let ly = y + 38;
        for (const line of lines) {
          this.glowText(ctx, line, vw / 2, ly, 11.5, 'rgba(190,225,255,0.7)', { blur: 0 });
          ly += 18;
        }
        y = ly;
      }

      const bw = 220;
      if (this.button(ctx, 'retry', vw / 2 - bw - 12, vh - 110, bw, 50, '↻ FLY AGAIN', { size: 18 })) {
        Sound.sfx('click'); game.startRun(game.run.shipId);
      }
      if (this.button(ctx, 'tomenu', vw / 2 + 12, vh - 110, bw, 50, 'COMMAND DECK', { size: 18 })) {
        Sound.sfx('click'); game.toTitle();
      }
    }
  },

  // =========================================================================
  // COUNTDOWN
  // =========================================================================
  drawCountdown(ctx, game) {
    const vw = game.vw, vh = game.vh;
    const n = Math.ceil(game.countT);
    const frac = game.countT - Math.floor(game.countT);
    const scale = 1 + (1 - frac) * 0.8;
    if (n > 0) {
      this.glowText(ctx, String(n), vw / 2, vh * 0.42, 90 * scale, CONFIG.COLORS.player, { blur: 30, alpha: 0.4 + frac * 0.6 });
    } else {
      this.glowText(ctx, 'ENGAGE', vw / 2, vh * 0.42, 70, '#ffffff', { blur: 34 });
    }
  },
};
