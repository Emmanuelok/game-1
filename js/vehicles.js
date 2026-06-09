// ============================================================================
// HOTWIRE — vehicles.js
// Arcade car physics (grip/drift model), traffic AI on the road lattice,
// police interceptors, car meshes per tier, damage and explosions.
// Heading convention: forward = (sin h, 0, cos h).
// ============================================================================

class Car {
  constructor(tier, x, z, heading, kind) {
    this.tier = tier;
    this.def = CONFIG.CARS[tier];
    this.kind = kind;                 // 'traffic' | 'police' | 'parked'
    this.x = x; this.z = z;
    this.heading = heading;
    this.vx = 0; this.vz = 0;
    this.steer = 0;
    this.hp = this.def.hp;
    this.radius = 1.45;
    this.dead = false;
    this.smoking = false;
    this.burnT = 0;
    this.tint = Util.choice(this.def.colors);
    this.flash = 0;                   // police light phase
    this.panicT = 0;
    this.honkT = 0;
    this.lastHitByPlayer = 0;         // crime attribution window (s)
    this.driver = kind !== 'parked';  // peds can be carjacked out
    this.occupiedByPlayer = false;

    // traffic route
    this.from = null; this.to = null;
    this.stuckT = 0;
  }

  speed() { return Math.hypot(this.vx, this.vz); }
  forwardSpeed() {
    return this.vx * Math.sin(this.heading) + this.vz * Math.cos(this.heading);
  }

  // core arcade physics — controls: {throttle: -1..1, steer: -1..1, hand: bool}
  drive(dt, controls) {
    const d = this.def;
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const fwd = this.forwardSpeed();

    // throttle / brake
    let acc = 0;
    if (controls.throttle > 0) acc = d.accel * controls.throttle * (1 - Math.max(0, fwd) / d.top);
    else if (controls.throttle < 0) {
      acc = fwd > 0.5 ? -d.brake : d.accel * 0.5 * controls.throttle; // brake then reverse
    }
    this.vx += fx * acc * dt;
    this.vz += fz * acc * dt;

    // steering scales with speed, flips in reverse
    const spd = this.speed();
    const steerPower = d.turn * Util.clamp(spd / 12, 0, 1) * (fwd < -0.5 ? -1 : 1);
    this.heading += controls.steer * steerPower * dt;

    // grip: bleed lateral velocity (less grip on handbrake = drift)
    const lat = this.vx * fz - this.vz * fx; // lateral component (right+)
    const grip = controls.hand ? 0.25 : d.grip;
    const keep = Math.exp(-grip * 8 * dt);
    const fwdComp = this.vx * fx + this.vz * fz;
    const latComp = lat * keep;
    this.vx = fx * fwdComp + fz * latComp;
    this.vz = fz * fwdComp - fx * latComp;

    // rolling drag
    const drag = Math.exp(-0.35 * dt);
    this.vx *= drag; this.vz *= drag;
    if (controls.hand && Math.abs(latComp) > 4 && spd > 8) {
      if (Math.random() < 0.5) E3D.burst(this.x - fx * 1.6, 0.1, this.z - fz * 1.6, [0.5, 0.5, 0.55], 1, 2, 0.4, 0.16, -2);
    }

    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.steer = Util.lerp(this.steer, controls.steer, Util.damp(8, dt));
  }

  // building collisions: slide + damage on hard impact
  collideCity(game) {
    const before = this.speed();
    const [nx, nz] = City.collide(this.x, this.z, this.radius);
    if (nx !== this.x || nz !== this.z) {
      const pushX = nx - this.x, pushZ = nz - this.z;
      const len = Math.hypot(pushX, pushZ) || 1;
      const nX = pushX / len, nZ = pushZ / len;
      const into = this.vx * -nX + this.vz * -nZ; // speed into wall
      if (into > 0) {
        this.vx += nX * into; this.vz += nZ * into; // remove normal component
        if (into > 7) {
          this.damage(into * 1.6, game, 'wall');
          E3D.burst(this.x, 0.6, this.z, [1, 0.8, 0.3], 8, 6, 0.4, 0.14, -6);
          Sound.sfx('crash', { mag: into / 30 });
          if (this.occupiedByPlayer) { game.shakeHud(Math.min(14, into * 0.5)); Sound.sfx('rumble'); }
        }
      }
      this.x = nx; this.z = nz;
    }
    return before;
  }

  damage(amount, game, cause) {
    if (this.dead) return;
    this.hp -= amount;
    if (this.hp < 35 && !this.smoking) this.smoking = true;
    if (this.hp <= 0) {
      this.dead = true;
      this.explode(game, cause);
    }
  }

  explode(game, cause) {
    Sound.sfx('explosion');
    E3D.burst(this.x, 1, this.z, [1, 0.6, 0.15], 36, 14, 1.1, 0.4, -7);
    E3D.burst(this.x, 1, this.z, [1, 0.2, 0.05], 20, 9, 1.4, 0.55, -4);
    E3D.burst(this.x, 1.5, this.z, [0.2, 0.2, 0.2], 14, 5, 2.2, 0.6, 2);
    this.burnT = 4;
    this.tint = [0.06, 0.06, 0.06];
    game.onCarExploded(this, cause);
  }

  // ---- AI ----
  aiUpdate(dt, game) {
    if (this.dead) { this.vx *= 0.9; this.vz *= 0.9; return; }
    if (this.kind === 'parked' && !this.panicT) return;

    if (this.kind === 'police' && game.police.activeChase()) {
      this.aiChase(dt, game);
      this.flash += dt * 9;
      return;
    }
    this.aiCruise(dt, game);
  }

  aiCruise(dt, game) {
    // follow the lattice with a right-lane offset
    if (!this.to) {
      const lane = City.randomLanePoint();
      this.from = lane.from; this.to = lane.to;
    }
    const a = City.node(this.from[0], this.from[1]);
    const b = City.node(this.to[0], this.to[1]);
    const segH = Math.atan2(b.x - a.x, b.z - a.z);
    const rx = Math.cos(segH), rz = -Math.sin(segH);
    const tx = b.x + rx * City.laneOffset, tz = b.z + rz * City.laneOffset;

    // arrived at node → choose continuation (prefer straight)
    if (Util.dist2(this.x, this.z, tx, tz) < 22) {
      const dirX = this.to[0] - this.from[0], dirZ = this.to[1] - this.from[1];
      const opts = [];
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (dx === -dirX && dz === -dirZ) continue; // no U-turns
        const nx = this.to[0] + dx, nz = this.to[1] + dz;
        if (nx < 0 || nz < 0 || nx >= City.N || nz >= City.N) continue;
        opts.push([dx, dz, dx === dirX && dz === dirZ ? 3 : 1]); // straight weighted x3
      }
      if (opts.length) {
        const total = opts.reduce((s, o) => s + o[2], 0);
        let r = Math.random() * total;
        let pick = opts[0];
        for (const o of opts) { r -= o[2]; if (r <= 0) { pick = o; break; } }
        this.from = this.to;
        this.to = [this.from[0] + pick[0], this.from[1] + pick[1]];
      } else { this.to = null; return; }
    }

    // obstacle ahead? (cars, player, peds)
    const want = Math.atan2(tx - this.x, tz - this.z);
    let cruise = CONFIG.TRAFFIC.SPEED * (this.panicT > 0 ? 1.9 : 1);
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const aheadX = this.x + fx * 7, aheadZ = this.z + fz * 7;
    if (game.somethingNear(aheadX, aheadZ, 3.4, this)) {
      cruise = 0;
      this.honkT -= dt;
      if (this.honkT <= 0 && Util.chance(0.3)) { this.honkT = Util.rand(2, 5); Sound.sfx('horn', { dist: Util.dist(this.x, this.z, game.px(), game.pz()) }); }
    }
    if (this.panicT > 0) this.panicT -= dt;

    const steer = Util.clamp(Util.angleDiff(this.heading, want) * 1.6, -1, 1);
    const throttle = this.forwardSpeed() < cruise ? 0.8 : (cruise === 0 ? -1 : 0);
    this.drive(dt, { throttle, steer, hand: false });
    this.collideCity(game);

    // unstick
    if (this.speed() < 0.5 && cruise > 0) {
      this.stuckT += dt;
      if (this.stuckT > 4) { this.to = null; this.stuckT = 0; this.heading += Math.PI / 2; }
    } else this.stuckT = 0;
  }

  aiChase(dt, game) {
    // police pursuit: aim at player's predicted position, ram
    const tx = game.px() + game.pvx() * 0.5;
    const tz = game.pz() + game.pvz() * 0.5;
    const want = Math.atan2(tx - this.x, tz - this.z);
    const diff = Util.angleDiff(this.heading, want);
    const steer = Util.clamp(diff * 2.2, -1, 1);
    const d = Util.dist(this.x, this.z, game.px(), game.pz());
    const throttle = Math.abs(diff) > 2.2 ? -0.6 : (d < 7 ? 0.55 : 1);
    this.drive(dt, { throttle, steer, hand: Math.abs(diff) > 1.8 && this.speed() > 12 });
    this.collideCity(game);
    // getting stuck → respawn handled by police manager via distance checks
  }

  draw(game) {
    const tplKey = this.kind === 'police' ? 'police' : this.tier;
    M4.trs(E3D.model, this.x, 0, this.z, this.heading);
    E3D.draw(Vehicles.tpl[tplKey], E3D.model, this.dead ? [0.08, 0.08, 0.08] : this.tint);

    if (this.smoking && Math.random() < 0.35) {
      E3D.burst(this.x, 1.2, this.z, this.dead ? [0.15, 0.15, 0.15] : [0.35, 0.35, 0.35], 1, 1.5, 1.4, 0.4, 1.5);
    }
    if (this.burnT > 0 && Math.random() < 0.6) {
      E3D.burst(this.x, 0.8, this.z, [1, Util.rand(0.3, 0.6), 0.1], 2, 3, 0.5, 0.3, 2);
    }
  }

  // additive pass extras: headlight cones, brake glow, police strobes
  drawLights(game) {
    if (this.dead) return;
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    M4.trs(E3D.model, this.x + fx * 2.2, 0, this.z + fz * 2.2, this.heading);
    E3D.draw(Vehicles.tpl.cone, E3D.model, [0.5, 0.48, 0.38]);
    if (this.kind === 'police' && game.police.activeChase()) {
      const phase = Math.floor(this.flash) % 2 === 0;
      M4.trs(E3D.model, this.x, 1.62, this.z, this.heading, 1.6, 1.6, 1.6);
      E3D.draw(Vehicles.tpl.strobe, E3D.model, phase ? [1.2, 0.1, 0.1] : [0.1, 0.3, 1.4]);
    }
  }
}

const Vehicles = {
  list: [],
  tpl: {},

  init(gl) {
    // car body templates per tier (local space, +Z forward)
    const make = (opts) => {
      const m = new MeshBuilder();
      const L = opts.len, W = opts.w;
      m.box(0, 0.32, 0, W, opts.bodyH, L, [1, 1, 1]);                       // body (tinted)
      m.box(0, 0.32 + opts.bodyH, -opts.cabOff, W * 0.82, opts.cabH, L * 0.45, opts.cab || [0.12, 0.13, 0.16]); // cabin
      for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
        m.box(sx * (W / 2 - 0.12), 0.0, sz * (L / 2 - 0.75), 0.32, 0.62, 0.66, [0.05, 0.05, 0.06]);
      }
      m.box(-W / 4, 0.55, L / 2 + 0.02, 0.42, 0.2, 0.06, [1, 0.95, 0.8], 2.0); // headlights
      m.box(W / 4, 0.55, L / 2 + 0.02, 0.42, 0.2, 0.06, [1, 0.95, 0.8], 2.0);
      m.box(-W / 4, 0.55, -L / 2 - 0.02, 0.42, 0.18, 0.06, [1, 0.1, 0.1], 1.6); // taillights
      m.box(W / 4, 0.55, -L / 2 - 0.02, 0.42, 0.18, 0.06, [1, 0.1, 0.1], 1.6);
      if (opts.bar) m.box(0, 0.32 + opts.bodyH + opts.cabH, -opts.cabOff, W * 0.5, 0.16, 0.3, [0.9, 0.9, 1], 0.8);
      if (opts.spoiler) m.box(0, 0.32 + opts.bodyH + 0.25, -L / 2 + 0.3, W * 0.9, 0.08, 0.4, [0.1, 0.1, 0.12]);
      return m.build(gl);
    };
    this.tpl.junker = make({ len: 4.1, w: 1.95, bodyH: 0.6, cabH: 0.52, cabOff: 0.3 });
    this.tpl.sedan = make({ len: 4.4, w: 1.9, bodyH: 0.55, cabH: 0.5, cabOff: 0.2 });
    this.tpl.sport = make({ len: 4.3, w: 2.05, bodyH: 0.45, cabH: 0.42, cabOff: 0.55, spoiler: true });
    this.tpl.police = make({ len: 4.5, w: 1.95, bodyH: 0.55, cabH: 0.5, cabOff: 0.2, bar: true, cab: [0.9, 0.9, 0.95] });

    // headlight cone (flat additive wedge pointing +Z)
    let m = new MeshBuilder();
    m.quad([-0.7, 0.5, 0], [0.7, 0.5, 0], [2.6, 0.15, 9], [-2.6, 0.15, 9], [0, 1, 0], [1, 1, 1], 0.35);
    this.tpl.cone = m.build(gl);
    // police strobe cube
    m = new MeshBuilder();
    m.box(0, -0.1, 0, 0.5, 0.2, 0.3, [1, 1, 1], 1);
    this.tpl.strobe = m.build(gl);
  },

  spawnTraffic(game) {
    const lane = City.randomLanePoint();
    const d = Util.dist(lane.x, lane.z, game.px(), game.pz());
    if (d < 60 || d > CONFIG.TRAFFIC.DESPAWN * 0.9) return null;
    const tier = Util.choice(['junker', 'junker', 'sedan', 'sedan', 'sport']);
    const car = new Car(tier, lane.x, lane.z, lane.heading, 'traffic');
    car.from = lane.from; car.to = lane.to;
    this.list.push(car);
    return car;
  },

  update(dt, game) {
    // population control
    let traffic = 0;
    for (const c of this.list) if (c.kind === 'traffic' && !c.dead) traffic++;
    if (traffic < CONFIG.TRAFFIC.COUNT) this.spawnTraffic(game);

    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i];
      if (c.burnT > 0) c.burnT -= dt;
      if (c.lastHitByPlayer > 0) c.lastHitByPlayer -= dt;
      if (c !== game.player.car) c.aiUpdate(dt, game);

      // recycle far-away or long-dead cars (never the player's ride)
      const d = Util.dist(c.x, c.z, game.px(), game.pz());
      if (c !== game.player.car &&
        (d > CONFIG.TRAFFIC.DESPAWN || (c.dead && c.burnT <= 0 && d > 90))) {
        this.list.splice(i, 1);
      }
    }

    // car-vs-car collisions (cheap O(n²) on <40 cars)
    for (let i = 0; i < this.list.length; i++) {
      for (let j = i + 1; j < this.list.length; j++) {
        const a = this.list[i], b = this.list[j];
        const min = a.radius + b.radius;
        const d2 = Util.dist2(a.x, a.z, b.x, b.z);
        if (d2 < min * min && d2 > 0.001) {
          const d = Math.sqrt(d2);
          const nx = (b.x - a.x) / d, nz = (b.z - a.z) / d;
          const overlap = (min - d) / 2;
          a.x -= nx * overlap; a.z -= nz * overlap;
          b.x += nx * overlap; b.z += nz * overlap;
          // momentum exchange + damage on hard hits
          const relV = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
          if (relV > 1) {
            a.vx -= nx * relV * 0.6; a.vz -= nz * relV * 0.6;
            b.vx += nx * relV * 0.6; b.vz += nz * relV * 0.6;
            if (relV > 6) {
              a.damage(relV * 1.2, game, 'ram'); b.damage(relV * 1.2, game, 'ram');
              Sound.sfx('crash', { mag: relV / 25 });
              E3D.burst((a.x + b.x) / 2, 0.7, (a.z + b.z) / 2, [1, 0.85, 0.4], 6, 5, 0.35, 0.13, -6);
              game.onCarRammed(a, b, relV);
            }
            if (b.kind === 'traffic') b.panicT = 6;
            if (a.kind === 'traffic') a.panicT = 6;
          }
        }
      }
    }
  },

  draw(game) {
    for (const c of this.list) c.draw(game);
  },
  drawLights(game) {
    for (const c of this.list) c.drawLights(game);
  },

  reset() { this.list = []; },
};
