// ============================================================================
// HOTWIRE — police.js
// Heat & wanted stars, interceptor spawning, sirens, the bust.
// ============================================================================

const Police = {
  heat: 0,
  calmT: 0,            // seconds since last crime
  bustT: 0,            // how long a cop has been on top of the player
  sirenT: 0,

  reset() { this.heat = 0; this.calmT = 0; this.bustT = 0; },

  stars() {
    return Math.min(CONFIG.WANTED.MAX_STARS, Math.floor(this.heat / CONFIG.WANTED.STAR_HEAT));
  },
  activeChase() { return this.stars() > 0; },

  addHeat(amount) {
    const before = this.stars();
    this.heat = Math.min(CONFIG.WANTED.MAX_STARS * CONFIG.WANTED.STAR_HEAT + 99, this.heat + amount);
    this.calmT = 0;
    if (this.stars() > before) {
      Sound.sfx('wantedUp');
      Game.hud.flashStars();
    }
  },

  cops() {
    return Vehicles.list.filter((c) => c.kind === 'police' && !c.dead && !c.smoking);
  },

  update(dt, game) {
    const stars = this.stars();

    // decay while laying low
    this.calmT += dt;
    if (this.calmT > 5 && this.heat > 0) {
      this.heat = Math.max(0, this.heat - CONFIG.WANTED.DECAY * dt * (stars >= 3 ? 0.6 : 1));
    }

    if (stars === 0) {
      // stand down: cruisers melt back into traffic, then despawn far away
      for (const c of Vehicles.list) if (c.kind === 'police') c.kind = 'traffic';
      this.bustT = 0;
      return;
    }

    // maintain pressure
    const want = Math.ceil(stars * CONFIG.WANTED.COPS_PER_STAR);
    const active = this.cops();
    if (active.length < want) this.spawnCop(game);

    // siren audio from nearest cop
    if (active.length) {
      let nearest = Infinity;
      for (const c of active) nearest = Math.min(nearest, Util.dist(c.x, c.z, game.px(), game.pz()));
      this.sirenT -= dt;
      if (this.sirenT <= 0) { this.sirenT = 1.4; Sound.sfx('siren', { dist: nearest }); }
    }

    // THE BUST: cop adjacent + player slow/on-foot
    let copClose = false;
    for (const c of active) {
      if (Util.dist2(c.x, c.z, game.px(), game.pz()) < 6.5 * 6.5) { copClose = true; break; }
    }
    const playerSlow = game.player.car ? game.player.car.speed() < 3 : true;
    if (copClose && playerSlow) {
      this.bustT += dt;
      if (this.bustT > 1.6) game.busted();
    } else {
      this.bustT = Math.max(0, this.bustT - dt * 2);
    }
  },

  spawnCop(game) {
    const lane = City.randomLanePoint();
    const d = Util.dist(lane.x, lane.z, game.px(), game.pz());
    if (d < 70 || d > 320) return;
    const cop = new Car('police', lane.x, lane.z, lane.heading, 'police');
    cop.from = lane.from; cop.to = lane.to;
    Vehicles.list.push(cop);
  },

  // crime hooks
  onPedKilled(byPlayer) { if (byPlayer) this.addHeat(CONFIG.WANTED.PED_KILLED); },
  onPedHit(byPlayer) { if (byPlayer) this.addHeat(CONFIG.WANTED.PED_HIT); },
  onShot() { this.addHeat(CONFIG.WANTED.SHOT_FIRED); },
  onRam(byPlayer) { if (byPlayer) this.addHeat(CONFIG.WANTED.CAR_RAM); },
  onCopDisabled() { this.addHeat(CONFIG.WANTED.COP_DISABLED); },
};
