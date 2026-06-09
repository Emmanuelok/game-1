// ============================================================================
// HOTWIRE — input.js
// Keyboard with edge detection, pointer-lock mouse look, menu cursor.
// ============================================================================

const Input = {
  keys: {},
  pressed: {},
  mouse: { x: 0, y: 0, dx: 0, dy: 0, lmb: false, lmbPressed: false },
  locked: false,

  init(canvas) {
    this.canvas = canvas;

    window.addEventListener('keydown', (e) => {
      if (!this.keys[e.code]) this.pressed[e.code] = true;
      this.keys[e.code] = true;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      Sound.unlock();
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    window.addEventListener('blur', () => { this.keys = {}; this.mouse.lmb = false; });

    canvas.addEventListener('mousemove', (e) => {
      if (this.locked) {
        this.mouse.dx += e.movementX || 0;
        this.mouse.dy += e.movementY || 0;
      }
      const r = canvas.getBoundingClientRect();
      this.mouse.x = ((e.clientX - r.left) / Math.max(1, r.width)) * window.innerWidth;
      this.mouse.y = ((e.clientY - r.top) / Math.max(1, r.height)) * window.innerHeight;
    });
    canvas.addEventListener('mousedown', (e) => {
      Sound.unlock();
      if (e.button === 0) { this.mouse.lmb = true; this.mouse.lmbPressed = true; }
      e.preventDefault();
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 0) this.mouse.lmb = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
    });
  },

  requestLock() {
    try {
      const p = this.canvas.requestPointerLock && this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch (e) {}
  },
  exitLock() {
    try { if (document.exitPointerLock) document.exitPointerLock(); } catch (e) {}
  },

  wasPressed(code) { return !!this.pressed[code]; },

  // driving / walking axes
  throttleAxis() {
    let t = 0;
    if (this.keys['KeyW'] || this.keys['ArrowUp']) t += 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) t -= 1;
    return t;
  },
  steerAxis() {
    let s = 0;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) s -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) s += 1;
    return s;
  },

  endFrame() {
    this.pressed = {};
    this.mouse.lmbPressed = false;
    this.mouse.dx = 0;
    this.mouse.dy = 0;
  },
};
