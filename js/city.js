// ============================================================================
// HOTWIRE — city.js
// Procedural night city: road lattice, sidewalks, hundreds of buildings with
// lit windows, neon signs, streetlights, parks and plazas. Produces one
// static opaque mesh + one additive glow mesh + nav graphs + colliders.
// ============================================================================

const City = {
  N: 0,                 // lattice nodes per side (BLOCKS+1)
  nodes: [],            // nodes[ix][iz] = {x, z}
  blocks: [],           // blocks[bx][bz] = { type, boxes: [aabb] }
  meshOpaque: null,
  meshGlow: null,
  laneOffset: 3.0,
  roadCenters: [],      // coordinates of road centerlines (same for x & z axes)

  generate(gl) {
    const C = CONFIG.CITY;
    this.N = C.BLOCKS + 1;
    const mb = new MeshBuilder();
    const glow = new MeshBuilder();

    // --- road lattice nodes ---
    this.nodes = [];
    this.roadCenters = [];
    for (let i = 0; i < this.N; i++) this.roadCenters.push(i * C.CELL + C.ROAD / 2);
    for (let ix = 0; ix < this.N; ix++) {
      this.nodes.push([]);
      for (let iz = 0; iz < this.N; iz++) {
        this.nodes[ix].push({ x: this.roadCenters[ix], z: this.roadCenters[iz] });
      }
    }

    // --- ground: one huge dark slab under everything ---
    const S = C.SIZE;
    mb.ground(-60, -60, S + 60, S + 60, -0.02, [0.05, 0.05, 0.07]);

    // --- roads (slightly raised dark strips with emissive lane dashes) ---
    const asphalt = [0.075, 0.08, 0.10];
    const walk = [0.16, 0.16, 0.19];
    const carriage = C.ROAD - C.SIDEWALK * 2;
    for (let i = 0; i < this.N; i++) {
      const c = this.roadCenters[i];
      // vertical road
      mb.ground(c - C.ROAD / 2, 0, c + C.ROAD / 2, S, 0.0, asphalt);
      mb.ground(c - C.ROAD / 2, 0, c - C.ROAD / 2 + C.SIDEWALK, S, 0.05, walk);
      mb.ground(c + C.ROAD / 2 - C.SIDEWALK, 0, c + C.ROAD / 2, S, 0.05, walk);
      // horizontal road
      mb.ground(0, c - C.ROAD / 2, S, c + C.ROAD / 2, 0.01, asphalt);
      mb.ground(0, c - C.ROAD / 2, S, c - C.ROAD / 2 + C.SIDEWALK, 0.06, walk);
      mb.ground(0, c + C.ROAD / 2 - C.SIDEWALK, S, c + C.ROAD / 2, 0.06, walk);
      // center line dashes (raised enough to never z-fight the crossing road)
      for (let d = 8; d < S - 8; d += 14) {
        mb.ground(c - 0.18, d, c + 0.18, d + 5, 0.1, [0.9, 0.75, 0.2], 0.5);
        mb.ground(d, c - 0.18, d + 5, c + 0.18, 0.11, [0.9, 0.75, 0.2], 0.5);
      }
    }

    // --- blocks ---
    const palette = [
      [0.10, 0.11, 0.16], [0.13, 0.10, 0.16], [0.09, 0.13, 0.15],
      [0.14, 0.12, 0.11], [0.11, 0.11, 0.13], [0.16, 0.13, 0.17],
    ];
    const windowColors = [
      [1.0, 0.85, 0.5], [0.6, 0.9, 1.0], [1.0, 0.6, 0.8], [0.7, 1.0, 0.8],
    ];
    const neonColors = [
      [1.0, 0.2, 0.55], [0.2, 0.9, 1.0], [1.0, 0.6, 0.1], [0.55, 0.3, 1.0], [0.2, 1.0, 0.5],
    ];
    const center = (C.BLOCKS - 1) / 2;

    this.blocks = [];
    for (let bx = 0; bx < C.BLOCKS; bx++) {
      this.blocks.push([]);
      for (let bz = 0; bz < C.BLOCKS; bz++) {
        const x0 = bx * C.CELL + C.ROAD;
        const z0 = bz * C.CELL + C.ROAD;
        const block = { type: 'build', boxes: [] };
        this.blocks[bx].push(block);

        const roll = Math.random();
        if (roll < C.PARK_CHANCE) {
          block.type = 'park';
          this._park(mb, block, x0, z0, C.BLOCK);
          continue;
        }
        if (roll < C.PARK_CHANCE + C.PLAZA_CHANCE) {
          block.type = 'plaza';
          this._plaza(mb, glow, block, x0, z0, C.BLOCK, Util.choice(neonColors));
          continue;
        }

        // downtown is tall, edges are low
        const distFromCenter = Math.hypot(bx - center, bz - center) / center;
        const tallness = Util.clamp(1.15 - distFromCenter, 0.12, 1);

        // subdivide block into 1, 2 or 4 footprints
        const m = 5; // inner margin from sidewalk
        const w = C.BLOCK - m * 2;
        const splits = Util.choice([1, 2, 2, 4]);
        const rects = [];
        if (splits === 1) rects.push([x0 + m, z0 + m, w, w]);
        else if (splits === 2) {
          if (Util.chance(0.5)) {
            rects.push([x0 + m, z0 + m, w / 2 - 2, w], [x0 + m + w / 2 + 2, z0 + m, w / 2 - 2, w]);
          } else {
            rects.push([x0 + m, z0 + m, w, w / 2 - 2], [x0 + m, z0 + m + w / 2 + 2, w, w / 2 - 2]);
          }
        } else {
          const hw = w / 2 - 2;
          rects.push([x0 + m, z0 + m, hw, hw], [x0 + m + w / 2 + 2, z0 + m, hw, hw],
            [x0 + m, z0 + m + w / 2 + 2, hw, hw], [x0 + m + w / 2 + 2, z0 + m + w / 2 + 2, hw, hw]);
        }

        for (const [rx, rz, rw, rd] of rects) {
          const h = Util.rand(8, 16) + tallness * Util.rand(14, 64);
          const col = Util.choice(palette);
          const cx = rx + rw / 2, cz = rz + rd / 2;
          mb.box(cx, 0, cz, rw, h, rd, col);
          // setback crown on tall towers
          if (h > 45) {
            mb.box(cx, h, cz, rw * 0.62, h * 0.22, rd * 0.62, col);
            mb.box(cx, h * 1.22, cz, 0.8, 6, 0.8, [0.2, 0.2, 0.24]);
            mb.box(cx, h * 1.22 + 6, cz, 0.5, 0.5, 0.5, [1, 0.2, 0.2], 1.4); // aviation beacon
          }
          block.boxes.push({ x0: rx, z0: rz, x1: rx + rw, z1: rz + rd, y1: h });

          // lit windows — small emissive quads floating just off each face
          const wc = Util.choice(windowColors);
          this._windows(mb, cx, cz, rw, rd, h, wc);

          // neon sign on some street-facing buildings downtown
          if (tallness > 0.45 && Util.chance(0.4)) {
            this._neon(mb, glow, cx, cz, rw, rd, Math.min(h - 2, Util.rand(8, 22)), Util.choice(neonColors));
          }
        }
      }
    }

    // --- streetlights at intersections (pole in opaque, pool of light in glow) ---
    for (let ix = 0; ix < this.N; ix++) {
      for (let iz = 0; iz < this.N; iz++) {
        const n = this.nodes[ix][iz];
        const off = C.ROAD / 2 - 1.4;
        for (const [sx, sz] of [[-off, -off], [off, off]]) {
          const lx = n.x + sx, lz = n.z + sz;
          mb.box(lx, 0, lz, 0.28, 6.4, 0.28, [0.18, 0.19, 0.22]);
          mb.box(lx, 6.4, lz, 1.1, 0.3, 0.5, [1.0, 0.85, 0.55], 1.6);
          glow.ground(lx - 6, lz - 6, lx + 6, lz + 6, 0.08, [0.35, 0.28, 0.12], 0.6);
        }
      }
    }

    this.meshOpaque = mb.build(gl);
    this.meshGlow = glow.build(gl);
  },

  _windows(mb, cx, cz, w, d, h, color) {
    const rows = Math.floor((h - 4) / 3.4);
    const colsW = Math.floor(w / 3.6), colsD = Math.floor(d / 3.6);
    const lit = 0.32;
    for (let r = 0; r < rows; r++) {
      const y = 2.5 + r * 3.4;
      for (let c = 0; c < colsW; c++) {
        const x = cx - w / 2 + 2 + c * 3.6;
        if (Math.random() < lit) mb.quad([x, y, cz - d / 2 - 0.06], [x + 1.6, y, cz - d / 2 - 0.06], [x + 1.6, y + 2, cz - d / 2 - 0.06], [x, y + 2, cz - d / 2 - 0.06], [0, 0, -1], color, 1.1);
        if (Math.random() < lit) mb.quad([x + 1.6, y, cz + d / 2 + 0.06], [x, y, cz + d / 2 + 0.06], [x, y + 2, cz + d / 2 + 0.06], [x + 1.6, y + 2, cz + d / 2 + 0.06], [0, 0, 1], color, 1.1);
      }
      for (let c = 0; c < colsD; c++) {
        const z = cz - d / 2 + 2 + c * 3.6;
        if (Math.random() < lit) mb.quad([cx + w / 2 + 0.06, y, z], [cx + w / 2 + 0.06, y, z + 1.6], [cx + w / 2 + 0.06, y + 2, z + 1.6], [cx + w / 2 + 0.06, y + 2, z], [1, 0, 0], color, 1.1);
        if (Math.random() < lit) mb.quad([cx - w / 2 - 0.06, y, z + 1.6], [cx - w / 2 - 0.06, y, z], [cx - w / 2 - 0.06, y + 2, z], [cx - w / 2 - 0.06, y + 2, z + 1.6], [-1, 0, 0], color, 1.1);
      }
    }
  },

  _neon(mb, glow, cx, cz, w, d, y, color) {
    // vertical stacked neon bars on a random face
    const face = Util.randInt(0, 3);
    const bars = Util.randInt(3, 6);
    for (let i = 0; i < bars; i++) {
      const by = y + i * 2.2;
      if (face === 0) mb.box(cx - w / 2 - 0.3, by, cz, 0.3, 1.6, 1.8, color, 1.8);
      if (face === 1) mb.box(cx + w / 2 + 0.3, by, cz, 0.3, 1.6, 1.8, color, 1.8);
      if (face === 2) mb.box(cx, by, cz - d / 2 - 0.3, 1.8, 1.6, 0.3, color, 1.8);
      if (face === 3) mb.box(cx, by, cz + d / 2 + 0.3, 1.8, 1.6, 0.3, color, 1.8);
    }
    glow.ground(cx - w / 2 - 4, cz - d / 2 - 4, cx + w / 2 + 4, cz + d / 2 + 4, 0.1,
      [color[0] * 0.22, color[1] * 0.22, color[2] * 0.22], 0.5);
  },

  _park(mb, block, x0, z0, B) {
    mb.ground(x0 + 2, z0 + 2, x0 + B - 2, z0 + B - 2, 0.04, [0.05, 0.11, 0.06]);
    const trees = Util.randInt(7, 12);
    for (let i = 0; i < trees; i++) {
      const tx = x0 + Util.rand(8, B - 8), tz = z0 + Util.rand(8, B - 8);
      mb.box(tx, 0, tz, 0.6, 2.6, 0.6, [0.14, 0.10, 0.07]);
      mb.box(tx, 2.6, tz, 3.4, 3.2, 3.4, [0.04, 0.16, 0.08]);
      mb.box(tx, 5.8, tz, 2.2, 2.0, 2.2, [0.05, 0.19, 0.09]);
      block.boxes.push({ x0: tx - 0.5, z0: tz - 0.5, x1: tx + 0.5, z1: tz + 0.5, y1: 3 });
    }
  },

  _plaza(mb, glow, block, x0, z0, B, neon) {
    mb.ground(x0 + 2, z0 + 2, x0 + B - 2, z0 + B - 2, 0.04, [0.17, 0.16, 0.18]);
    const cx = x0 + B / 2, cz = z0 + B / 2;
    mb.box(cx, 0, cz, 6, 2, 6, [0.2, 0.2, 0.24]);
    mb.box(cx, 2, cz, 2.2, 11, 2.2, [0.22, 0.22, 0.27]);
    mb.box(cx, 13, cz, 3.2, 0.9, 3.2, neon, 1.7);
    glow.ground(cx - 9, cz - 9, cx + 9, cz + 9, 0.1, [neon[0] * 0.25, neon[1] * 0.25, neon[2] * 0.25], 0.5);
    block.boxes.push({ x0: cx - 3, z0: cz - 3, x1: cx + 3, z1: cz + 3, y1: 13 });
  },

  // ---- queries ----

  blockAt(px, pz) {
    const C = CONFIG.CITY;
    const bx = Math.floor((px - C.ROAD) / C.CELL);
    const bz = Math.floor((pz - C.ROAD) / C.CELL);
    if (bx < 0 || bz < 0 || bx >= C.BLOCKS || bz >= C.BLOCKS) return null;
    return this.blocks[bx][bz];
  },

  // building/tree AABBs near a point (checks the 4 candidate blocks around it)
  collidersNear(px, pz) {
    const out = [];
    const C = CONFIG.CITY;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const bx = Math.floor((px + dx * 20 - C.ROAD) / C.CELL);
        const bz = Math.floor((pz + dz * 20 - C.ROAD) / C.CELL);
        if (bx < 0 || bz < 0 || bx >= C.BLOCKS || bz >= C.BLOCKS) continue;
        const b = this.blocks[bx][bz];
        for (const box of b.boxes) if (out.indexOf(box) === -1) out.push(box);
      }
    }
    return out;
  },

  // resolve a circle against buildings + city bounds; returns corrected [x, z]
  collide(px, pz, r) {
    const C = CONFIG.CITY;
    px = Util.clamp(px, r + 1, C.SIZE - r - 1);
    pz = Util.clamp(pz, r + 1, C.SIZE - r - 1);
    const boxes = this.collidersNear(px, pz);
    for (let k = 0; k < 2; k++) {
      let moved = false;
      for (const box of boxes) {
        const fix = Util.circleVsBox(px, pz, r, box);
        if (fix) { px = fix[0]; pz = fix[1]; moved = true; }
      }
      if (!moved) break;
    }
    return [px, pz];
  },

  // first building hit along a ray (for bullets); returns t or Infinity
  rayHit(ox, oy, oz, dx, dy, dz, maxT) {
    let best = Infinity;
    const steps = 3;
    const seen = new Set();
    for (let s = 0; s <= steps; s++) {
      const t = (maxT * s) / steps;
      const boxes = this.collidersNear(ox + dx * t, oz + dz * t);
      for (const box of boxes) {
        if (seen.has(box)) continue;
        seen.add(box);
        const hit = Util.rayVsBox(ox, oy, oz, dx, dy, dz, box);
        if (hit < best && hit <= maxT) best = hit;
      }
    }
    return best;
  },

  node(ix, iz) { return this.nodes[ix][iz]; },

  randomNode() {
    return [Util.randInt(0, this.N - 1), Util.randInt(0, this.N - 1)];
  },

  // a random point on a road lane with its travel heading and edge info
  randomLanePoint() {
    const ix = Util.randInt(0, this.N - 1);
    const iz = Util.randInt(0, this.N - 1);
    const dirs = [];
    if (ix > 0) dirs.push([-1, 0]);
    if (ix < this.N - 1) dirs.push([1, 0]);
    if (iz > 0) dirs.push([0, -1]);
    if (iz < this.N - 1) dirs.push([0, 1]);
    const [dx, dz] = Util.choice(dirs);
    const from = [ix, iz], to = [ix + dx, iz + dz];
    const a = this.node(from[0], from[1]), b = this.node(to[0], to[1]);
    const t = Util.rand(0.15, 0.85);
    const heading = Math.atan2(b.x - a.x, b.z - a.z);
    // right-hand lane offset
    const rx = Math.cos(heading), rz = -Math.sin(heading);
    return {
      x: Util.lerp(a.x, b.x, t) + rx * this.laneOffset,
      z: Util.lerp(a.z, b.z, t) + rz * this.laneOffset,
      heading, from, to, t,
    };
  },

  districtAt(px, pz) {
    const S = CONFIG.CITY.SIZE;
    const gx = Math.floor((px / S) * 2.999), gz = Math.floor((pz / S) * 1.999);
    const idx = Util.clamp(gz * 3 + gx, 0, CONFIG.DISTRICTS.length - 1);
    return CONFIG.DISTRICTS[idx];
  },
};
