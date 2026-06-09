// ============================================================================
// HOTWIRE — engine3d.js
// A from-scratch WebGL renderer: one lit-fog shader, interleaved box/quad
// geometry, static city mesh in a single draw call, transformed templates
// for dynamic objects, an additive pass for neon/headlights, 3D particles.
// Vertex layout: pos(3) normal(3) color(3) emissive(1) — stride 10 floats.
// ============================================================================

const VSH = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec3 aColor;
attribute float aEmissive;
uniform mat4 uProj, uView, uModel;
varying vec3 vColor;
varying vec3 vNormal;
varying float vEmissive;
varying float vDepth;
void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  vec4 view = uView * world;
  gl_Position = uProj * view;
  vColor = aColor;
  vNormal = mat3(uModel) * aNormal;
  vEmissive = aEmissive;
  vDepth = -view.z;
}`;

const FSH = `
precision mediump float;
varying vec3 vColor;
varying vec3 vNormal;
varying float vEmissive;
varying float vDepth;
uniform vec3 uTint;
uniform vec3 uFogColor;
uniform vec2 uFog;        // near, far
uniform vec3 uLightDir;
uniform float uAmbient;
uniform float uAdditive;  // 1.0 in additive pass: skip lighting & fog-to-sky
void main() {
  vec3 base = vColor * uTint;
  vec3 n = normalize(vNormal);
  float diff = max(dot(n, uLightDir), 0.0) * 0.6;
  vec3 lit = base * (uAmbient + diff) + base * vEmissive * 1.6;
  float fog = clamp((vDepth - uFog.x) / (uFog.y - uFog.x), 0.0, 1.0);
  fog = fog * fog;
  vec3 color = mix(lit, uFogColor, fog);
  if (uAdditive > 0.5) {
    color = base * (0.4 + vEmissive) * (1.0 - fog);
    gl_FragColor = vec4(color, 1.0);
  } else {
    gl_FragColor = vec4(color, 1.0);
  }
}`;

// Builds interleaved geometry. Everything is boxes and quads.
class MeshBuilder {
  constructor() { this.data = []; }

  // axis-aligned box centered at (cx, cy+h/2 ... actually cy = base) — base-anchored
  box(cx, baseY, cz, w, h, d, color, emissive = 0, ry = 0) {
    const hw = w / 2, hd = d / 2;
    const y0 = baseY, y1 = baseY + h;
    const cos = Math.cos(ry), sin = Math.sin(ry);
    const rot = (x, z) => [cx + x * cos + z * sin, cz - x * sin + z * cos];
    const rotN = (x, z) => [x * cos + z * sin, -x * sin + z * cos];
    // 8 corners
    const c = [
      rot(-hw, -hd), rot(hw, -hd), rot(hw, hd), rot(-hw, hd),
    ];
    const P = (i, y) => [c[i][0], y, c[i][1]];
    const faces = [
      [P(0,y0),P(1,y0),P(1,y1),P(0,y1), rotN(0,-1)],   // -z face
      [P(2,y0),P(3,y0),P(3,y1),P(2,y1), rotN(0,1)],    // +z
      [P(1,y0),P(2,y0),P(2,y1),P(1,y1), rotN(1,0)],    // +x
      [P(3,y0),P(0,y0),P(0,y1),P(3,y1), rotN(-1,0)],   // -x
      [P(0,y1),P(1,y1),P(2,y1),P(3,y1), [0,0,0]],      // top (+y)
      [P(3,y0),P(2,y0),P(1,y0),P(0,y0), [0,0,0]],      // bottom
    ];
    for (let f = 0; f < faces.length; f++) {
      const [a, b, cc, d2, nxz] = faces[f];
      const n = f === 4 ? [0, 1, 0] : f === 5 ? [0, -1, 0] : [nxz[0], 0, nxz[1]];
      this._quad(a, b, cc, d2, n, color, emissive);
    }
  }

  // free quad from 4 points (counter-clockwise), explicit normal
  quad(a, b, c, d, n, color, emissive = 0) { this._quad(a, b, c, d, n, color, emissive); }

  _quad(a, b, c, d, n, col, em) {
    const v = (p) => { this.data.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], em); };
    v(a); v(b); v(c);
    v(a); v(c); v(d);
  }

  // horizontal ground quad (y up) at height y
  ground(x0, z0, x1, z1, y, color, emissive = 0) {
    this._quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, 1, 0], color, emissive);
  }

  build(gl) {
    const arr = new Float32Array(this.data);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    const mesh = { vbo, count: this.data.length / 10 };
    this.data = [];
    return mesh;
  }
}

const E3D = {
  gl: null,
  prog: null,
  uni: {},
  proj: M4.create(),
  view: M4.create(),
  pv: M4.create(),
  model: M4.create(),
  width: 1, height: 1,
  fogFar: CONFIG.GFX.FOG_FAR,

  init(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', { antialias: true }) || canvas.getContext('experimental-webgl');
    if (!gl) throw new Error('WebGL unavailable');
    this.gl = gl;

    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (gl.getShaderParameter && !gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        throw new Error('Shader: ' + gl.getShaderInfoLog(sh));
      }
      return sh;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VSH));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FSH));
    gl.bindAttribLocation(prog, 0, 'aPos');
    gl.bindAttribLocation(prog, 1, 'aNormal');
    gl.bindAttribLocation(prog, 2, 'aColor');
    gl.bindAttribLocation(prog, 3, 'aEmissive');
    gl.linkProgram(prog);
    if (gl.getProgramParameter && !gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error('Link: ' + gl.getProgramInfoLog(prog));
    }
    this.prog = prog;
    gl.useProgram(prog);
    for (const name of ['uProj', 'uView', 'uModel', 'uTint', 'uFogColor', 'uFog', 'uLightDir', 'uAmbient', 'uAdditive']) {
      this.uni[name] = gl.getUniformLocation(prog, name);
    }
    gl.enable(gl.DEPTH_TEST);
    // double-sided: normals are explicit per-face, and several effects
    // (glow quads, beacons, light cones) want both sides visible
    gl.disable(gl.CULL_FACE);

    // particles: pooled emissive cubes
    const pb = new MeshBuilder();
    pb.box(0, -0.5, 0, 1, 1, 1, [1, 1, 1], 1);
    this.cube = pb.build(gl);
    this.particles = new Pool(
      () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0, size: 0, color: [1, 1, 1], grav: 0 }),
      (p, x, y, z, vx, vy, vz, life, size, color, grav) => {
        p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
        p.life = life; p.maxLife = life; p.size = size; p.color = color; p.grav = grav;
      }, 128);

    this.identity = M4.create();
  },

  resize(w, h) {
    this.width = w; this.height = h;
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  },

  burst(x, y, z, color, n, speed = 7, life = 0.7, size = 0.22, grav = -9) {
    for (let i = 0; i < n; i++) {
      const a = Util.rand(0, Util.TAU), b = Util.rand(-0.4, 1);
      const s = speed * Util.rand(0.3, 1);
      this.particles.spawn(x, y, z,
        Math.cos(a) * s, b * s, Math.sin(a) * s,
        life * Util.rand(0.5, 1.3), size * Util.rand(0.6, 1.5), color, grav);
    }
  },

  updateParticles(dt) {
    this.particles.update(dt, (p) => {
      p.life -= dt;
      if (p.life <= 0 || p.y < -1) { p._dead = true; return; }
      p.vy += p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.05 && p.vy < 0) { p.y = 0.05; p.vy *= -0.35; p.vx *= 0.7; p.vz *= 0.7; }
    });
  },

  // camera = { x, y, z, tx, ty, tz, fov }
  begin(cam, fogScale = 1) {
    const gl = this.gl;
    const sky = CONFIG.GFX.SKY;
    gl.clearColor(sky[0], sky[1], sky[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog);

    this.fogFar = CONFIG.GFX.FOG_FAR * fogScale;
    M4.perspective(this.proj, 1.05, this.width / Math.max(1, this.height), 0.3, this.fogFar + 80);
    M4.lookAt(this.view, cam.x, cam.y, cam.z, cam.tx, cam.ty, cam.tz, 0, 1, 0);
    M4.multiply(this.pv, this.proj, this.view);

    gl.uniformMatrix4fv(this.uni.uProj, false, this.proj);
    gl.uniformMatrix4fv(this.uni.uView, false, this.view);
    gl.uniform3f(this.uni.uFogColor, sky[0], sky[1], sky[2]);
    gl.uniform2f(this.uni.uFog, CONFIG.GFX.FOG_NEAR * fogScale, this.fogFar);
    const L = CONFIG.GFX.MOON_DIR;
    const ll = Math.hypot(L[0], L[1], L[2]);
    gl.uniform3f(this.uni.uLightDir, L[0] / ll, L[1] / ll, L[2] / ll);
    gl.uniform1f(this.uni.uAmbient, CONFIG.GFX.AMBIENT);
    gl.uniform1f(this.uni.uAdditive, 0);
  },

  _bind(mesh) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
    const S = 40; // 10 floats
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.enableVertexAttribArray(2);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, S, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, S, 12);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, S, 24);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, S, 36);
  },

  drawStatic(mesh) {
    if (!mesh || !mesh.count) return;
    const gl = this.gl;
    this._bind(mesh);
    gl.uniformMatrix4fv(this.uni.uModel, false, this.identity);
    gl.uniform3f(this.uni.uTint, 1, 1, 1);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  },

  draw(mesh, modelMat, tint) {
    if (!mesh || !mesh.count) return;
    const gl = this.gl;
    this._bind(mesh);
    gl.uniformMatrix4fv(this.uni.uModel, false, modelMat);
    const t = tint || [1, 1, 1];
    gl.uniform3f(this.uni.uTint, t[0], t[1], t[2]);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  },

  beginAdditive() {
    const gl = this.gl;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    gl.uniform1f(this.uni.uAdditive, 1);
  },
  endAdditive() {
    const gl = this.gl;
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.uniform1f(this.uni.uAdditive, 0);
  },

  drawParticles(mat) {
    const a = this.particles.active;
    for (let i = 0; i < a.length; i++) {
      const p = a[i];
      const s = p.size * (0.4 + 0.6 * (p.life / p.maxLife));
      M4.trs(this.model, p.x, p.y, p.z, 0, s, s, s);
      this.draw(this.cube, this.model, p.color);
    }
  },

  // world → screen. returns [x, y, true] or [0,0,false] if behind camera
  project(x, y, z) {
    const m = this.pv;
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cw <= 0.01) return [0, 0, false];
    const cx = (m[0] * x + m[4] * y + m[8] * z + m[12]) / cw;
    const cy = (m[1] * x + m[5] * y + m[9] * z + m[13]) / cw;
    return [(cx * 0.5 + 0.5) * this.width, (1 - (cy * 0.5 + 0.5)) * this.height, true];
  },
};
