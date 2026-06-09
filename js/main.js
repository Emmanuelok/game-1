// ============================================================================
// HOTWIRE — main.js
// Game state machine, on-foot + driving controller, chase camera with
// building avoidance, hitscan shooting, busted/wasted flow, world glue.
// ============================================================================

const Game = {
  state: 'title',      // title | play | pause | settings | garage | dead
  gl3d: null, hud: null,
  save: null,
  stats: null,

  player: { x: 0, z: 0, heading: 0, hp: 100, car: null, fireT: 0, tint: [0.2, 0.5, 0.9] },
  cam: { yaw: 0, pitch: -0.06, mouseYawOff: 0, x: 0, y: 10, z: 0, tx: 0, ty: 0, tz: 0 },
  prompt: null,
  deadT: 0, deadKind: 'wasted', deadLine: '',
  titleT: 0,
  everLocked: false, lockGrace: 0,
  tracers: [],
  saveTick: 0,
  _lastT: 0,

  // -------------------------------------------------------------------------
  init() {
    const glCanvas = document.getElementById('game');
    const hudCanvas = document.getElementById('hud');
    E3D.init(glCanvas);
    Meta.load();
    this.save = Meta.data;
    this.stats = Meta.data.stats;

    City.generate(E3D.gl);
    Vehicles.init(E3D.gl);
    Peds.init(E3D.gl);
    Missions.init(E3D.gl);
    HUD.init(hudCanvas);
    this.hud = HUD;
    Input.init(hudCanvas);   // HUD canvas is on top — it gets the events

    // tracer + muzzle templates
    const m = new MeshBuilder();
    m.box(0, -0.03, 0, 0.06, 0.06, 1, [1, 1, 1], 1);
    this.tplTracer = m.build(E3D.gl);

    this.resize();
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'play') this.pause();
    });
  },

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    E3D.canvas.width = Math.floor(w * dpr);
    E3D.canvas.height = Math.floor(h * dpr);
    E3D.canvas.style.width = w + 'px';
    E3D.canvas.style.height = h + 'px';
    E3D.resize(w, h);
    HUD.resize(w, h);
  },

  start() {
    this._lastT = performance.now();
    const loop = (t) => {
      const dt = Math.min(0.05, (t - this._lastT) / 1000) || 0.016;
      this._lastT = t;
      this.frame(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  },

  frame(dt) {
    HUD.beginFrame();
    this.update(dt);
    this.render();
    HUD.endFrame();
    Input.endFrame();
  },

  // -------------------------------------------------------------------------
  // helpers used across systems
  px() { return this.player.car ? this.player.car.x : this.player.x; },
  pz() { return this.player.car ? this.player.car.z : this.player.z; },
  pvx() { return this.player.car ? this.player.car.vx : 0; },
  pvz() { return this.player.car ? this.player.car.vz : 0; },
  get police() { return Police; },
  cameraYaw() { return this.cam.yaw; },
  shakeHud(a) { HUD.shake(a); },
  addMoney(amt) {
    this.save.money = Math.max(0, this.save.money + amt);
    HUD.popMoney(amt);
    if (amt > 0) Sound.sfx('money');
    Meta.save();
  },

  somethingNear(x, z, r, exclude) {
    const r2 = r * r;
    for (const c of Vehicles.list) {
      if (c === exclude || c.dead) continue;
      if (Util.dist2(x, z, c.x, c.z) < r2) return c;
    }
    if (!this.player.car && Util.dist2(x, z, this.player.x, this.player.z) < r2) return this.player;
    for (const p of Peds.list) {
      if (p.state !== 'dead' && Util.dist2(x, z, p.x, p.z) < r2) return p;
    }
    return null;
  },

  // -------------------------------------------------------------------------
  // UPDATE
  // -------------------------------------------------------------------------
  update(dt) {
    HUD.update(dt);

    switch (this.state) {
      case 'title': {
        this.titleT += dt;
        E3D.updateParticles(dt);
        break;
      }
      case 'play': this.updatePlay(dt); break;
      case 'garage': {
        if (Input.wasPressed('KeyG') || Input.wasPressed('Escape')) this.resume();
        break;
      }
      case 'pause': {
        if (Input.wasPressed('Escape') || Input.wasPressed('KeyP')) this.resume();
        break;
      }
      case 'settings': {
        if (Input.wasPressed('Escape')) {
          this.state = this.settingsFrom || 'title';
          if (this.state === 'play') this.resume();
        }
        break;
      }
      case 'dead': {
        this.deadT += dt;
        E3D.updateParticles(dt);
        Vehicles.update(dt, this);
        if (this.deadT > 3.4) this.respawn();
        break;
      }
    }
  },

  updatePlay(dt) {
    const pl = this.player;
    this.stats.timePlayed += dt;
    this.saveTick += dt;
    if (this.saveTick > 12) { this.saveTick = 0; Meta.save(); }

    // pause triggers
    if (Input.wasPressed('Escape') || Input.wasPressed('KeyP')) { this.pause(); return; }
    this.lockGrace = Math.max(0, this.lockGrace - dt);
    if (this.everLocked && !Input.locked && this.lockGrace <= 0) { this.pause(); return; }
    if (Input.locked) this.everLocked = true;

    if (Input.wasPressed('KeyM')) Sound.toggleMute();
    if (Input.wasPressed('KeyR')) {
      const st = Sound.nextStation();
      HUD.showStation(st.name);
    }
    if (Input.wasPressed('KeyG') && !Police.activeChase()) {
      this.state = 'garage';
      Input.exitLock();
      return;
    }

    // camera look
    const mouseK = 0.0026;
    if (pl.car) {
      this.cam.mouseYawOff += Input.mouse.dx * mouseK;
      this.cam.mouseYawOff *= Math.exp(-2.2 * dt);
      this.cam.mouseYawOff = Util.clamp(this.cam.mouseYawOff, -2.4, 2.4);
    } else {
      this.cam.yaw += Input.mouse.dx * mouseK;
      this.cam.pitch = Util.clamp(this.cam.pitch - Input.mouse.dy * 0.002, -0.62, 0.55);
    }

    if (pl.car) this.updateDriving(dt);
    else this.updateOnFoot(dt);

    // world systems
    Vehicles.update(dt, this);
    Peds.update(dt, this);
    Police.update(dt, this);
    Missions.update(dt, this);
    E3D.updateParticles(dt);

    // tracers fade
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      this.tracers[i].t -= dt;
      if (this.tracers[i].t <= 0) this.tracers.splice(i, 1);
    }

    this.updateCamera(dt);

    // audio context follows ride state
    if (pl.car) {
      Sound.engineStart();
      Sound.engineUpdate(Util.clamp(pl.car.speed() / pl.car.def.top, 0, 1), Input.throttleAxis());
      Sound.setRadioAudible(true);
    } else {
      Sound.engineStop();
      Sound.setRadioAudible(false);
    }
  },

  updateDriving(dt) {
    const car = this.player.car;
    car.drive(dt, {
      throttle: Input.throttleAxis(),
      steer: Input.steerAxis(),
      hand: !!Input.keys['Space'],
    });
    car.collideCity(this);
    this.stats.distanceDriven += car.speed() * dt;

    // exit car
    this.prompt = 'F — EXIT VEHICLE';
    if (Input.wasPressed('KeyF') && car.speed() < 8) {
      Sound.sfx('doorClose');
      car.occupiedByPlayer = false;
      const side = car.heading + Math.PI / 2;
      this.player.x = car.x + Math.sin(side) * 2.4;
      this.player.z = car.z + Math.cos(side) * 2.4;
      [this.player.x, this.player.z] = City.collide(this.player.x, this.player.z, CONFIG.PLAYER.radius);
      this.player.heading = car.heading;
      this.cam.yaw = car.heading + this.cam.mouseYawOff;
      this.cam.mouseYawOff = 0;
      this.player.car = null;
      return;
    }

    // wrecked while inside
    if (car.dead) this.wasted();
  },

  updateOnFoot(dt) {
    const pl = this.player;
    // camera-relative movement
    const t = Input.throttleAxis(), s = Input.steerAxis();
    const sprint = !!Input.keys['Space'];
    if (t !== 0 || s !== 0) {
      const fx = Math.sin(this.cam.yaw), fz = Math.cos(this.cam.yaw);
      const rx = Math.cos(this.cam.yaw), rz = -Math.sin(this.cam.yaw);
      let mx = fx * t + rx * s, mz = fz * t + rz * s;
      const len = Math.hypot(mx, mz) || 1;
      mx /= len; mz /= len;
      const speed = sprint ? CONFIG.PLAYER.runSpeed : CONFIG.PLAYER.walkSpeed;
      pl.x += mx * speed * dt;
      pl.z += mz * speed * dt;
      pl.heading = Math.atan2(mx, mz);
    }
    [pl.x, pl.z] = City.collide(pl.x, pl.z, CONFIG.PLAYER.radius);

    // push out of cars
    for (const c of Vehicles.list) {
      const min = c.radius + CONFIG.PLAYER.radius;
      const d2 = Util.dist2(pl.x, pl.z, c.x, c.z);
      if (d2 < min * min && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        pl.x = c.x + ((pl.x - c.x) / d) * min;
        pl.z = c.z + ((pl.z - c.z) / d) * min;
        // fast car hits you → wasted-grade damage
        if (c.speed() > 14) this.hurtPlayer(40 + c.speed());
        else if (c.speed() > 7) this.hurtPlayer(12);
      }
    }

    // enter car
    this.prompt = null;
    let best = null, bestD = CONFIG.PLAYER.enterRadius * CONFIG.PLAYER.enterRadius;
    for (const c of Vehicles.list) {
      if (c.dead) continue;
      const d2 = Util.dist2(pl.x, pl.z, c.x, c.z);
      if (d2 < bestD) { best = c; bestD = d2; }
    }
    if (best) {
      const jack = best.kind !== 'parked' ? 'HIJACK' : 'ENTER';
      this.prompt = 'F — ' + jack + ' ' + best.def.name;
      if (Input.wasPressed('KeyF')) {
        Sound.sfx('doorOpen');
        if (best.kind === 'police') Police.addHeat(90);
        else if (best.kind === 'traffic') { Police.addHeat(14); Peds.panicNear(best.x, best.z, 16); }
        best.kind = 'parked';
        best.occupiedByPlayer = true;
        best.from = best.to = null;
        pl.car = best;
        this.cam.mouseYawOff = Util.angleDiff(best.heading, this.cam.yaw);
        return;
      }
    }

    // shooting
    pl.fireT -= dt;
    if (Input.mouse.lmb && pl.fireT <= 0 && Input.locked) {
      pl.fireT = 1 / CONFIG.PLAYER.fireRate;
      this.shoot();
    }
  },

  shoot() {
    const pl = this.player;
    const yaw = this.cam.yaw, pitch = this.cam.pitch;
    const cp = Math.cos(pitch);
    const dx = Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = Math.cos(yaw) * cp;
    const ox = pl.x, oy = 1.5, oz = pl.z;
    const range = CONFIG.PLAYER.gunRange;

    Sound.sfx('gunshot');
    Police.onShot();
    Peds.panicNear(pl.x, pl.z, 30);
    HUD.shake(2.5);
    this.cam.pitch += 0.012;

    // nearest hit among buildings, cars, peds
    let bestT = City.rayHit(ox, oy, oz, dx, dy, dz, range);
    let hitCar = null, hitPed = null;
    for (const c of Vehicles.list) {
      if (c.dead) continue;
      const t = this._raySphere(ox, oy, oz, dx, dy, dz, c.x, 0.8, c.z, 1.7);
      if (t < bestT) { bestT = t; hitCar = c; hitPed = null; }
    }
    for (const p of Peds.list) {
      if (p.state === 'dead') continue;
      const t = this._raySphere(ox, oy, oz, dx, dy, dz, p.x, 1.0, p.z, 0.65);
      if (t < bestT) { bestT = t; hitPed = p; hitCar = null; }
    }

    const tEnd = Math.min(bestT, range);
    this.tracers.push({ x: ox + dx * 1.2, y: oy + dy * 1.2 - 0.15, z: oz + dz * 1.2, yaw, pitch, len: Math.max(1, tEnd - 1.2), t: 0.06 });

    const hx = ox + dx * tEnd, hy = oy + dy * tEnd, hz = oz + dz * tEnd;
    if (hitPed) {
      hitPed.kill(this, dx * 7, dz * 7, 'player');
    } else if (hitCar) {
      hitCar.lastHitByPlayer = 5;
      hitCar.damage(CONFIG.PLAYER.gunDamage * 0.5, this, 'shot');
      if (hitCar.kind === 'traffic') hitCar.panicT = 6;
      Sound.sfx('ricochet');
      E3D.burst(hx, hy, hz, [1, 0.85, 0.4], 5, 5, 0.3, 0.1, -8);
    } else if (bestT < range) {
      Sound.sfx('ricochet', { dist: bestT });
      E3D.burst(hx, hy, hz, [0.9, 0.85, 0.7], 4, 4, 0.3, 0.09, -8);
    }
  },

  _raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
    const lx = cx - ox, ly = cy - oy, lz = cz - oz;
    const tca = lx * dx + ly * dy + lz * dz;
    if (tca < 0) return Infinity;
    const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
    if (d2 > r * r) return Infinity;
    return tca - Math.sqrt(Math.max(0, r * r - d2));
  },

  hurtPlayer(dmg) {
    if (this.state !== 'play') return;
    this.player.hp -= dmg;
    HUD.flashDamage();
    HUD.shake(6);
    Sound.sfx('thud');
    if (this.player.hp <= 0) this.wasted();
  },

  updateCamera(dt) {
    const pl = this.player;
    let yaw, dist, height, ty;
    if (pl.car) {
      this.cam.yaw = Util.angleLerp(this.cam.yaw, pl.car.heading + this.cam.mouseYawOff, Util.damp(4.5, dt));
      yaw = this.cam.yaw;
      const spd = pl.car.speed() / pl.car.def.top;
      dist = 8.6 + spd * 2.6;
      height = 3.1 + spd * 0.7;
      ty = 1.6;
    } else {
      yaw = this.cam.yaw;
      dist = 5.2;
      height = 2.0 + Math.sin(this.cam.pitch) * -3.5;
      ty = 1.55;
    }
    const tx = this.px(), tz = this.pz();
    let cx = tx - Math.sin(yaw) * dist;
    let cz = tz - Math.cos(yaw) * dist;
    let cy = height;

    // keep camera out of buildings: ray from target head to camera
    const rdx = cx - tx, rdy = cy - (ty + 0.4), rdz = cz - tz;
    const rlen = Math.hypot(rdx, rdy, rdz) || 1;
    const hit = City.rayHit(tx, ty + 0.4, tz, rdx / rlen, rdy / rlen, rdz / rlen, rlen);
    if (hit < rlen) {
      const k = Math.max(0.18, (hit - 0.4) / rlen);
      cx = tx + rdx * k; cy = (ty + 0.4) + rdy * k; cz = tz + rdz * k;
    }

    this.cam.x = cx; this.cam.y = cy; this.cam.z = cz;
    this.cam.tx = tx; this.cam.ty = ty; this.cam.tz = tz;
  },

  // -------------------------------------------------------------------------
  // WORLD EVENT HOOKS
  // -------------------------------------------------------------------------
  onPedKilled(ped, cause) {
    if (cause === 'player') {
      this.stats.pedsHit++;
      Police.onPedKilled(true);
    }
  },

  onCarRammed(a, b, force) {
    const mine = a.occupiedByPlayer || b.occupiedByPlayer;
    if (mine) {
      Police.onRam(true);
      const other = a.occupiedByPlayer ? b : a;
      other.lastHitByPlayer = 5;
      HUD.shake(Math.min(12, force * 0.4));
      Sound.rumble && Sound.sfx('rumble');
    }
  },

  onCarExploded(car, cause) {
    const byPlayer = car.lastHitByPlayer > 0 || car.occupiedByPlayer;
    this.stats.carsWrecked++;
    if (byPlayer) {
      Missions.onCarWrecked(true);
      Police.addHeat(30);
      this.addMoney(25); // scrap value, criminal economics
    }
    if (car.kind === 'police' && byPlayer) Police.onCopDisabled();
    Peds.panicNear(car.x, car.z, 40);
    HUD.shake(8);
    // blast wave hurts the player if close
    const d = Util.dist(car.x, car.z, this.px(), this.pz());
    if (d < 9 && !this.player.car) this.hurtPlayer(60 - d * 5);
  },

  // -------------------------------------------------------------------------
  // STATE TRANSITIONS
  // -------------------------------------------------------------------------
  beginPlay() {
    Vehicles.reset();
    Peds.reset();
    Police.reset();
    Missions.reset();
    this.tracers = [];

    // drop the player downtown with a starter ride
    const mid = Math.floor(City.N / 2);
    const n = City.node(mid, mid);
    this.player.x = n.x + 6;
    this.player.z = n.z + 6;
    this.player.hp = CONFIG.PLAYER.hp;
    this.player.car = null;
    this.player.heading = 0;
    this.cam.yaw = Util.rand(0, Util.TAU);
    const starter = new Car('junker', n.x + 3.2, n.z - 6, 0, 'parked');
    Vehicles.list.push(starter);

    this.state = 'play';
    this.lockGrace = 1.2;
    Input.requestLock();
    HUD.banner('WELCOME TO THE SPRAWL', 'find a marker — or make trouble');
  },

  pause() {
    this.state = 'pause';
    Input.exitLock();
    Sound.engineStop();
    Sound.setRadioAudible(false);
  },

  resume() {
    this.state = 'play';
    this.lockGrace = 1.2;
    Input.requestLock();
  },

  toTitle() {
    this.state = 'title';
    Input.exitLock();
    Sound.engineStop();
    Sound.setRadioAudible(false);
    Meta.save();
  },

  busted() {
    if (this.state !== 'play') return;
    this.deadKind = 'busted';
    this.deadLine = Util.choice(CONFIG.BUSTED_LINES);
    this.deadT = 0;
    this.state = 'dead';
    this.stats.timesBusted++;
    this.addMoney(-CONFIG.ECONOMY.BUSTED_FEE);
    Police.reset();
    Sound.sfx('busted');
    Sound.engineStop();
    Sound.setRadioAudible(false);
    if (Missions.active) Missions.fail(this, 'THE LAW INTERVENED');
    Meta.save();
  },

  wasted() {
    if (this.state !== 'play') return;
    this.deadKind = 'wasted';
    this.deadLine = Util.choice(CONFIG.WASTED_LINES);
    this.deadT = 0;
    this.state = 'dead';
    this.stats.timesWasted++;
    this.addMoney(-CONFIG.ECONOMY.WASTED_FEE);
    Police.reset();
    Sound.sfx('wasted');
    Sound.engineStop();
    Sound.setRadioAudible(false);
    if (Missions.active) Missions.fail(this, 'YOU DIDN\'T MAKE IT');
    Meta.save();
  },

  respawn() {
    const [ix, iz] = City.randomNode();
    const n = City.node(ix, iz);
    this.player.x = n.x + 4;
    this.player.z = n.z + 4;
    this.player.hp = CONFIG.PLAYER.hp;
    this.player.car = null;
    this.state = 'play';
    this.lockGrace = 1.2;
    Input.requestLock();
  },

  deliverCar(tier) {
    const pl = this.player;
    const fx = Math.sin(this.cam.yaw), fz = Math.cos(this.cam.yaw);
    let x = this.px() + fx * 7, z = this.pz() + fz * 7;
    [x, z] = City.collide(x, z, 1.6);
    const car = new Car(tier, x, z, this.cam.yaw + Math.PI / 2, 'parked');
    Vehicles.list.push(car);
    HUD.banner('DELIVERED', CONFIG.CARS[tier].name + ' is outside');
    this.resume();
  },

  // -------------------------------------------------------------------------
  // RENDER
  // -------------------------------------------------------------------------
  render() {
    // camera for non-play states
    if (this.state === 'title') {
      const S = CONFIG.CITY.SIZE / 2;
      const a = this.titleT * 0.06;
      this.cam.x = S + Math.sin(a) * 260;
      this.cam.z = S + Math.cos(a) * 260;
      this.cam.y = 110;
      this.cam.tx = S; this.cam.ty = 20; this.cam.tz = S;
      this.cam.yaw = Math.atan2(S - this.cam.x, S - this.cam.z);
    }

    const drawScale = (this.save && this.save.settings.draw) || 1;
    E3D.begin(this.cam, drawScale);
    E3D.drawStatic(City.meshOpaque);

    Vehicles.draw(this);
    Peds.draw();

    // player on foot
    if (!this.player.car && this.state !== 'title') {
      M4.trs(E3D.model, this.player.x, 0, this.player.z, this.player.heading);
      E3D.draw(Peds.tpl, E3D.model, this.player.tint);
    }

    // additive pass: glow pools, neon halos, headlights, markers, tracers, particles
    E3D.beginAdditive();
    E3D.drawStatic(City.meshGlow);
    Vehicles.drawLights(this);
    if (this.state === 'play' || this.state === 'pause' || this.state === 'garage' || this.state === 'dead') {
      Missions.drawMarkers(this);
    }
    for (const tr of this.tracers) {
      M4.trs(E3D.model, tr.x, tr.y, tr.z, tr.yaw, 1, 1, tr.len);
      E3D.draw(this.tplTracer, E3D.model, [1, 0.9, 0.5]);
    }
    E3D.drawParticles();
    E3D.endAdditive();

    // overlay
    switch (this.state) {
      case 'title': HUD.drawTitle(this); break;
      case 'play': HUD.drawHUD(this); break;
      case 'pause': HUD.drawPause(this); break;
      case 'settings': HUD.drawSettings(this); break;
      case 'garage': HUD.drawGarage(this); break;
      case 'dead': HUD.drawDead(this); break;
    }
  },
};

// boot
if (typeof window !== 'undefined' && typeof document !== 'undefined' && !window.__HOTWIRE_TEST__) {
  window.addEventListener('DOMContentLoaded', () => {
    Game.init();
    Game.start();
  });
}
