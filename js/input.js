// ============================================================================
// VOIDSTORM — input.js
// Keyboard + mouse with edge detection. World-space mouse derived from camera.
// ============================================================================

const Input = {
  keys: {},        // currently held, by e.code
  pressed: {},     // pressed this frame (edge), cleared in endFrame()
  mouse: {
    x: 0, y: 0,           // screen px (canvas space)
    wx: 0, wy: 0,         // world space
    lmb: false, rmb: false,
    lmbPressed: false, rmbPressed: false,
  },
  anyKeyPressed: false,

  init(canvas) {
    this.canvas = canvas;

    window.addEventListener('keydown', (e) => {
      if (!this.keys[e.code]) this.pressed[e.code] = true;
      this.keys[e.code] = true;
      this.anyKeyPressed = true;
      // keep the page from scrolling / triggering browser shortcuts mid-fight
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) {
        e.preventDefault();
      }
      Sound.unlock();
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    window.addEventListener('blur', () => { this.keys = {}; this.mouse.lmb = false; this.mouse.rmb = false; });

    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) * (canvas.width / r.width) / (window.devicePixelRatio_capped || 1);
      this.mouse.y = (e.clientY - r.top) * (canvas.height / r.height) / (window.devicePixelRatio_capped || 1);
    });
    canvas.addEventListener('mousedown', (e) => {
      Sound.unlock();
      if (e.button === 0) { this.mouse.lmb = true; this.mouse.lmbPressed = true; }
      if (e.button === 2) { this.mouse.rmb = true; this.mouse.rmbPressed = true; }
      this.anyKeyPressed = true;
      e.preventDefault();
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.lmb = false;
      if (e.button === 2) this.mouse.rmb = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  },

  // movement axis from WASD/arrows, normalized
  axis() {
    let x = 0, y = 0;
    if (this.keys['KeyW'] || this.keys['ArrowUp']) y -= 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) y += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) x -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) x += 1;
    if (x !== 0 && y !== 0) { const inv = 1 / Math.sqrt(2); x *= inv; y *= inv; }
    return { x, y };
  },

  wasPressed(code) { return !!this.pressed[code]; },

  updateWorldMouse(cam) {
    this.mouse.wx = this.mouse.x + cam.x;
    this.mouse.wy = this.mouse.y + cam.y;
  },

  endFrame() {
    this.pressed = {};
    this.mouse.lmbPressed = false;
    this.mouse.rmbPressed = false;
    this.anyKeyPressed = false;
  },
};
