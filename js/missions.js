// ============================================================================
// HOTWIRE — missions.js
// Job markers scattered through the city: street races, hot deliveries,
// insurance rampages. Walk or drive into a marker to take the contract.
// ============================================================================

const Missions = {
  markers: [],         // {x, z, type}
  active: null,        // running mission state
  cooldown: 0,

  reset() {
    this.active = null;
    this.markers = [];
    // scatter one marker of each type around the city, far apart
    const types = ['race', 'delivery', 'rampage'];
    for (const type of types) this.placeMarker(type);
  },

  placeMarker(type) {
    const lane = City.randomLanePoint();
    this.markers.push({ x: lane.x, z: lane.z, type, pulse: Util.rand(0, Util.TAU) });
  },

  update(dt, game) {
    if (this.cooldown > 0) this.cooldown -= dt;

    if (!this.active) {
      // marker pickup
      for (let i = 0; i < this.markers.length; i++) {
        const m = this.markers[i];
        m.pulse += dt * 3;
        if (this.cooldown <= 0 && Util.dist2(game.px(), game.pz(), m.x, m.z) < 5 * 5) {
          this.start(m.type, game);
          this.markers.splice(i, 1);
          break;
        }
      }
      return;
    }

    const A = this.active;
    A.t -= dt;
    if (A.t <= 0) { this.fail(game, 'TIME EXPIRED'); return; }

    if (A.type === 'race') {
      const cp = A.checkpoints[A.idx];
      if (Util.dist2(game.px(), game.pz(), cp.x, cp.z) < 7 * 7) {
        A.idx++;
        Sound.sfx('checkpoint');
        E3D.burst(cp.x, 2, cp.z, [0.3, 1, 1], 16, 8, 0.8, 0.3, -4);
        if (A.idx >= A.checkpoints.length) this.complete(game);
        else game.hud.objective('CHECKPOINT ' + (A.idx + 1) + ' / ' + A.checkpoints.length);
      }
    } else if (A.type === 'delivery') {
      if (!A.holding) {
        if (Util.dist2(game.px(), game.pz(), A.pickup.x, A.pickup.z) < 6 * 6) {
          A.holding = true;
          Sound.sfx('checkpoint');
          game.hud.objective('DELIVER IT — the drop is marked');
        }
      } else if (Util.dist2(game.px(), game.pz(), A.drop.x, A.drop.z) < 6 * 6) {
        this.complete(game);
      }
    } else if (A.type === 'rampage') {
      if (A.wrecked >= A.targets) this.complete(game);
    }
  },

  start(type, game) {
    const def = CONFIG.MISSIONS[type];
    const A = { type, def, t: def.time, reward: def.reward };
    if (type === 'race') {
      A.checkpoints = [];
      A.idx = 0;
      let last = { x: game.px(), z: game.pz() };
      for (let i = 0; i < def.checkpoints; i++) {
        let lane = null;
        for (let tries = 0; tries < 12; tries++) {
          lane = City.randomLanePoint();
          const d = Util.dist(lane.x, lane.z, last.x, last.z);
          if (d > 140 && d < 380) break;
        }
        A.checkpoints.push({ x: lane.x, z: lane.z });
        last = lane;
      }
      game.hud.objective('CHECKPOINT 1 / ' + def.checkpoints);
    } else if (type === 'delivery') {
      A.pickup = City.randomLanePoint();
      A.drop = City.randomLanePoint();
      A.holding = false;
      game.hud.objective('GRAB THE PACKAGE — marked on your map');
    } else if (type === 'rampage') {
      A.wrecked = 0;
      A.targets = def.targets;
      game.hud.objective('WRECK ' + def.targets + ' CARS');
      Police.addHeat(40);
    }
    this.active = A;
    Sound.sfx('missionStart');
    game.hud.banner(def.name, def.desc);
  },

  onCarWrecked(byPlayer) {
    if (this.active && this.active.type === 'rampage' && byPlayer) {
      this.active.wrecked++;
      Sound.sfx('checkpoint');
      if (Game.hud) Game.hud.objective('WRECKED ' + this.active.wrecked + ' / ' + this.active.targets);
    }
  },

  complete(game) {
    const A = this.active;
    game.addMoney(A.reward);
    game.stats.missionsDone++;
    Sound.sfx('missionDone');
    game.hud.banner('JOB DONE', '+' + Util.formatMoney(A.reward));
    if (A.type === 'race') {
      const elapsed = A.def.time - A.t;
      if (!game.save.bestRace || elapsed < game.save.bestRace) {
        game.save.bestRace = Math.round(elapsed * 10) / 10;
        game.hud.banner('NEW RACE RECORD', game.save.bestRace.toFixed(1) + 's');
      }
    }
    this.finish(A.type);
  },

  fail(game, why) {
    Sound.sfx('missionFail');
    game.hud.banner('JOB FAILED', why);
    this.finish(this.active.type);
  },

  finish(type) {
    this.active = null;
    this.cooldown = 4;
    Game.hud.objective(null);
    this.placeMarker(type); // a new contract appears elsewhere
  },

  // current nav target for the minimap/world marker
  navTarget() {
    const A = this.active;
    if (!A) return null;
    if (A.type === 'race') return A.checkpoints[A.idx];
    if (A.type === 'delivery') return A.holding ? A.drop : A.pickup;
    return null;
  },

  // world-space marker rendering (additive pillars of light)
  drawMarkers(game) {
    for (const m of this.markers) {
      const col = m.type === 'race' ? [0.2, 0.9, 1] : m.type === 'delivery' ? [1, 0.8, 0.2] : [1, 0.25, 0.3];
      const s = 1 + Math.sin(m.pulse) * 0.15;
      M4.trs(E3D.model, m.x, 0, m.z, m.pulse * 0.4, s, 1, s);
      E3D.draw(Missions.tplMarker, E3D.model, col);
    }
    const nav = this.navTarget();
    if (nav) {
      const t = performance.now() / 300;
      M4.trs(E3D.model, nav.x, 0, nav.z, t, 1.4 + Math.sin(t * 2) * 0.2, 1.6, 1.4 + Math.sin(t * 2) * 0.2);
      E3D.draw(Missions.tplMarker, E3D.model, [0.3, 1, 0.5]);
    }
  },

  init(gl) {
    const m = new MeshBuilder();
    // hollow beacon: 4 thin pillars + ring base
    for (const [sx, sz] of [[-1.6, 0], [1.6, 0], [0, -1.6], [0, 1.6]]) {
      m.box(sx, 0, sz, 0.3, 14, 0.3, [1, 1, 1], 0.9);
    }
    m.box(0, 0.05, 0, 4.2, 0.25, 4.2, [1, 1, 1], 0.7);
    this.tplMarker = m.build(gl);
  },
};
