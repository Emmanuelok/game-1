// ============================================================================
// HOTWIRE — peds.js
// Sidewalk pedestrians: wander the lattice, flee from gunfire and mayhem,
// get launched by cars (with consequences).
// ============================================================================

class Ped {
  constructor(x, z) {
    this.x = x; this.z = z;
    this.heading = Util.rand(0, Util.TAU);
    this.state = 'walk';        // walk | flee | dead
    this.target = null;
    this.fleeT = 0;
    this.deadT = 0;
    this.bob = Util.rand(0, Util.TAU);
    this.tint = [Util.rand(0.2, 0.9), Util.rand(0.2, 0.8), Util.rand(0.2, 0.9)];
    this.vy = 0; this.y = 0;    // for ragdoll launches
    this.vx = 0; this.vz = 0;
  }

  pickTarget() {
    // a point on a sidewalk near a random neighboring node
    const C = CONFIG.CITY;
    const ix = Util.clamp(Math.round((this.x - C.ROAD / 2) / C.CELL) + Util.randInt(-1, 1), 0, City.N - 1);
    const iz = Util.clamp(Math.round((this.z - C.ROAD / 2) / C.CELL) + Util.randInt(-1, 1), 0, City.N - 1);
    const n = City.node(ix, iz);
    const off = C.ROAD / 2 - C.SIDEWALK / 2;
    const side = Util.choice([[off, 0], [-off, 0], [0, off], [0, -off]]);
    this.target = { x: n.x + side[0] + Util.rand(-2, 2), z: n.z + side[1] + Util.rand(-2, 2) };
  }

  flee(fromX, fromZ) {
    if (this.state === 'dead') return;
    this.state = 'flee';
    this.fleeT = Util.rand(3, 5);
    this.heading = Math.atan2(this.x - fromX, this.z - fromZ) + Util.rand(-0.5, 0.5);
    if (Util.chance(0.4)) Sound.sfx('scream', { dist: Util.dist(this.x, this.z, Game.px(), Game.pz()) });
  }

  kill(game, launchVx, launchVz, cause) {
    if (this.state === 'dead') return;
    this.state = 'dead';
    this.deadT = 9;
    this.vx = launchVx; this.vz = launchVz;
    this.vy = Math.min(9, Math.hypot(launchVx, launchVz) * 0.4 + 2);
    E3D.burst(this.x, 1, this.z, [0.8, 0.1, 0.1], 10, 5, 0.8, 0.16, -9);
    game.onPedKilled(this, cause);
    Peds.panicNear(this.x, this.z, 28);
  }

  update(dt, game) {
    this.bob += dt * 9;

    if (this.state === 'dead') {
      this.deadT -= dt;
      // ragdoll arc then lie still
      if (this.y > 0 || this.vy > 0) {
        this.vy -= 22 * dt;
        this.y = Math.max(0, this.y + this.vy * dt);
        this.x += this.vx * dt; this.z += this.vz * dt;
        if (this.y === 0) { this.vx *= 0.4; this.vz *= 0.4; }
      }
      return;
    }

    const speed = this.state === 'flee' ? CONFIG.PEDS.FLEE : CONFIG.PEDS.WALK;
    if (this.state === 'flee') {
      this.fleeT -= dt;
      if (this.fleeT <= 0) { this.state = 'walk'; this.target = null; }
    } else {
      if (!this.target) this.pickTarget();
      const d2 = Util.dist2(this.x, this.z, this.target.x, this.target.z);
      if (d2 < 4) { this.target = null; return; }
      const want = Math.atan2(this.target.x - this.x, this.target.z - this.z);
      this.heading = Util.angleLerp(this.heading, want, Util.damp(4, dt));
    }

    this.x += Math.sin(this.heading) * speed * dt;
    this.z += Math.cos(this.heading) * speed * dt;
    const fix = City.collide(this.x, this.z, 0.4);
    if (fix[0] !== this.x || fix[1] !== this.z) {
      this.x = fix[0]; this.z = fix[1];
      if (this.state === 'walk') this.target = null;
      else this.heading += Util.rand(1, 2);
    }

    // dodge oncoming fast cars
    for (const c of Vehicles.list) {
      if (c.dead || c.speed() < 6) continue;
      if (Util.dist2(this.x, this.z, c.x, c.z) < 11 * 11) { this.flee(c.x, c.z); break; }
    }
  }

  draw() {
    const walkBob = this.state === 'dead' ? 0 : Math.abs(Math.sin(this.bob)) * 0.1;
    if (this.state === 'dead' && this.y <= 0) {
      // lying down
      M4.trs(E3D.model, this.x, 0.18, this.z, this.heading, 1, 0.25, 1);
      E3D.draw(Peds.tpl, E3D.model, this.tint);
      return;
    }
    M4.trs(E3D.model, this.x, this.y + walkBob, this.z, this.heading);
    E3D.draw(Peds.tpl, E3D.model, this.tint);
  }
}

const Peds = {
  list: [],
  tpl: null,

  init(gl) {
    const m = new MeshBuilder();
    m.box(0, 0, 0, 0.42, 0.8, 0.3, [0.12, 0.12, 0.16]);   // legs
    m.box(0, 0.8, 0, 0.52, 0.62, 0.34, [1, 1, 1]);        // torso (tinted)
    m.box(0, 1.42, 0, 0.3, 0.3, 0.3, [0.85, 0.65, 0.5]);  // head
    this.tpl = m.build(gl);
  },

  spawnNear(game) {
    const C = CONFIG.CITY;
    const a = Util.rand(0, Util.TAU);
    const r = Util.rand(60, 240);
    let x = game.px() + Math.sin(a) * r;
    let z = game.pz() + Math.cos(a) * r;
    x = Util.clamp(x, 4, C.SIZE - 4);
    z = Util.clamp(z, 4, C.SIZE - 4);
    [x, z] = City.collide(x, z, 0.4);
    this.list.push(new Ped(x, z));
  },

  panicNear(x, z, radius) {
    const r2 = radius * radius;
    for (const p of this.list) {
      if (Util.dist2(p.x, p.z, x, z) < r2) p.flee(x, z);
    }
  },

  update(dt, game) {
    let alive = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.update(dt, game);
      const d = Util.dist(p.x, p.z, game.px(), game.pz());
      if ((p.state === 'dead' && p.deadT <= 0) || d > CONFIG.PEDS.DESPAWN) {
        this.list.splice(i, 1);
        continue;
      }
      if (p.state !== 'dead') alive++;
    }
    if (alive < CONFIG.PEDS.COUNT) this.spawnNear(game);

    // run-overs
    for (const c of Vehicles.list) {
      if (c.dead) continue;
      const spd = c.speed();
      if (spd < 4) continue;
      for (const p of this.list) {
        if (p.state === 'dead') continue;
        if (Util.dist2(p.x, p.z, c.x, c.z) < (c.radius + 0.5) * (c.radius + 0.5)) {
          p.kill(game, c.vx * 0.6, c.vz * 0.6, c.occupiedByPlayer ? 'player' : 'traffic');
          Sound.sfx('thud', { dist: Util.dist(p.x, p.z, game.px(), game.pz()) });
        }
      }
    }
  },

  draw() { for (const p of this.list) p.draw(); },
  reset() { this.list = []; },
};
