// ============================================================================
// VOIDSTORM — tests/smoke.js
// Headless smoke test: stubs the browser (canvas/audio/storage), loads the
// game, and simulates real play — runs, drafts, bosses, bombs, death, restart.
// Run with: node tests/smoke.js
// ============================================================================

'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// ---------------------------------------------------------------------------
// Browser stubs
// ---------------------------------------------------------------------------
function makeCtx() {
  const gradient = { addColorStop() {} };
  return new Proxy({}, {
    get(target, prop) {
      if (prop === 'measureText') return (t) => ({ width: String(t).length * 7 });
      if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return () => gradient;
      if (prop === 'canvas') return fakeCanvas;
      if (prop in target) return target[prop];
      return () => {};
    },
    set(target, prop, value) { target[prop] = value; return true; },
  });
}

const fakeCanvas = {
  width: 1280, height: 720, style: {},
  getContext: () => sharedCtx,
  addEventListener() {}, removeEventListener() {},
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
  requestFullscreen() {},
};
const sharedCtx = makeCtx();

const audioParam = () => ({
  value: 0,
  setValueAtTime() {}, linearRampToValueAtTime() {},
  exponentialRampToValueAtTime() {}, cancelScheduledValues() {},
});
class FakeAudioContext {
  constructor() { this.currentTime = 0; this.sampleRate = 44100; this.destination = {}; }
  resume() {}
  createGain() { return { gain: audioParam(), connect() {} }; }
  createOscillator() { return { type: '', frequency: audioParam(), connect() {}, start() {}, stop() {} }; }
  createBiquadFilter() { return { type: '', frequency: audioParam(), Q: { value: 0 }, connect() {} }; }
  createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
  createBufferSource() { return { buffer: null, loop: false, connect() {}, start() {}, stop() {} }; }
}

const storage = new Map();
const sandbox = {
  console, Math, JSON, Date, Set, Map, Object, Array, String, Number, Boolean,
  Float32Array, isFinite, isNaN, parseInt, parseFloat,
  performance: { now: () => Date.now() },
  requestAnimationFrame: () => 0,
  setInterval: () => 0, clearInterval: () => {},
  setTimeout: () => 0, clearTimeout: () => {},
  document: {
    getElementById: () => fakeCanvas,
    createElement: () => ({ ...fakeCanvas, getContext: () => makeCtx() }),
    addEventListener() {},
    hidden: false,
    fullscreenElement: null,
    exitFullscreen() {},
  },
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.window.__VOIDSTORM_TEST__ = true;
sandbox.window.innerWidth = 1280;
sandbox.window.innerHeight = 720;
sandbox.window.devicePixelRatio = 1;
sandbox.window.AudioContext = FakeAudioContext;
sandbox.window.addEventListener = () => {};
sandbox.window.localStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
};

// ---------------------------------------------------------------------------
// Load the game (one shared scope, same order as index.html)
// ---------------------------------------------------------------------------
const FILES = ['config', 'util', 'audio', 'input', 'particles', 'background',
  'entities', 'upgrades', 'bosses', 'waves', 'meta', 'ui', 'main'];
let source = FILES.map((f) =>
  fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8')).join('\n;\n');
source += '\n;globalThis.__G = { Game, CONFIG, Util, Upgrades, UPGRADES, Meta, Sound, Input, ' +
  'Bullets, EnemyBullets, Missiles, Pickups, Particles, Effects, Enemy, Boss, Director, Player, UI, BG };';

vm.createContext(sandbox);
vm.runInContext(source, sandbox, { filename: 'voidstorm-bundle.js' });
const G = sandbox.__G;
const { Game, CONFIG, Upgrades, UPGRADES, Meta, Sound, Input } = G;

// ---------------------------------------------------------------------------
// Test driver
// ---------------------------------------------------------------------------
let failures = 0;
let checks = 0;
function assert(cond, msg) {
  checks++;
  if (!cond) { failures++; console.error('  ✗ FAIL: ' + msg); }
}
function section(name) { console.log('\n▶ ' + name); }

function frames(n, dt = 1 / 60, withInput = false) {
  for (let i = 0; i < n; i++) {
    if (withInput && Game.state === 'run') {
      // wander + aim randomly like a chaotic human
      Input.keys['KeyW'] = Math.random() < 0.5;
      Input.keys['KeyA'] = Math.random() < 0.4;
      Input.keys['KeyS'] = Math.random() < 0.3;
      Input.keys['KeyD'] = Math.random() < 0.5;
      Input.mouse.x = Math.random() * 1280;
      Input.mouse.y = Math.random() * 720;
      if (Math.random() < 0.01) Input.pressed['Space'] = true;
    }
    Game.frame(dt);
    if (Game.state === 'levelup' && Game.draftCards.length) {
      const pick = Game.draftCards[Math.floor(Math.random() * Game.draftCards.length)];
      Game.pickUpgrade(pick);
    }
  }
}

// the random-input "pilot" can't dodge, so give it test-only survivability
// when a section needs to exercise long timelines rather than honest death
function buffPilot() {
  Game.player.stats.regen = 500;
  Game.player.stats.hpBonus += 50000;
  Game.player.recalc();
  Game.player.hp = Game.player.maxHp;
}
function ensureRun(ship) {
  if (Game.state !== 'run' || !Game.player || Game.player.hp <= 0) {
    Game.startRun(ship || 'warden');
    frames(200);
  }
}

function checkInvariants(label) {
  const pl = Game.player;
  if (pl) {
    assert(Number.isFinite(pl.x) && Number.isFinite(pl.y), label + ': player position finite');
    assert(Number.isFinite(pl.hp), label + ': player hp finite');
    assert(pl.x >= 0 && pl.x <= CONFIG.WORLD.W && pl.y >= 0 && pl.y <= CONFIG.WORLD.H, label + ': player in bounds');
  }
  if (Game.run) {
    assert(Number.isFinite(Game.run.score) && Game.run.score >= 0, label + ': score sane');
    assert(Number.isFinite(Game.run.xp), label + ': xp finite');
  }
  for (let i = 0; i < Math.min(5, Game.enemies.length); i++) {
    const e = Game.enemies[i];
    assert(Number.isFinite(e.x) && Number.isFinite(e.y), label + ': enemy position finite');
    assert(Number.isFinite(e.hp), label + ': enemy hp finite');
  }
}

try {
  // ---- boot ----
  section('Boot + title screen');
  Game.init();
  Sound.unlock();
  assert(Sound.ctx, 'audio context created');
  frames(30);
  assert(Game.state === 'title', 'boots to title');
  Meta.data.seenIntro = true;

  // ---- menu screens render without crashing ----
  section('Menu screens render');
  for (const s of ['select', 'codex', 'settings', 'title']) {
    Game.state = s;
    frames(5);
  }
  assert(true, 'all menu screens rendered');

  // ---- full run simulation ----
  section('Run simulation (3 sim-minutes, random input)');
  Game.startRun('warden');
  assert(Game.state === 'countdown', 'countdown starts');
  frames(200); // ~3.3s -> run
  assert(Game.state === 'run', 'run begins after countdown');
  buffPilot();
  for (let block = 0; block < 18; block++) {
    frames(600, 1 / 60, true); // 10s blocks
    checkInvariants('t+' + ((block + 1) * 10) + 's');
    if (Game.state === 'over') break;
  }
  console.log('  state=' + Game.state + ' wave=' + (Game.run && Game.run.wave) +
    ' lvl=' + (Game.run && Game.run.level) + ' kills=' + (Game.run && Game.run.kills) +
    ' enemies=' + Game.enemies.length + ' score=' + (Game.run && Math.round(Game.run.score)));
  assert(Game.run.kills > 0, 'enemies were killed during sim');
  assert(Game.run.wave >= 2, 'waves progressed (reached wave ' + Game.run.wave + ')');

  // ---- pause / resume ----
  section('Pause / resume');
  if (Game.state === 'over') { Game.startRun('warden'); frames(200); }
  Game.state = 'pause';
  frames(5);
  Game.state = 'run';
  frames(5);
  assert(Game.state === 'run', 'pause/resume ok');

  // ---- every upgrade applied to max ----
  section('Apply ALL upgrades to max level');
  Game.startRun('warden');
  frames(200);
  buffPilot();
  for (const def of UPGRADES) {
    for (let i = Upgrades.level(Game, def.id); i < def.max; i++) Upgrades.apply(Game, def);
  }
  assert(Object.keys(Game.run.upgrades).length === UPGRADES.length, 'all ' + UPGRADES.length + ' upgrades applied');
  frames(900, 1 / 60, true); // 15s with every system live (orbitals, drones, missiles, lance, static, chain, volatile)
  checkInvariants('all-upgrades');
  assert(Game.player.stats.orbitals >= 4, 'orbitals active');
  assert(Game.player.drones.length > 0, 'drones deployed');

  // ---- nova bomb + pickups + graze ----
  section('Nova bomb, pickups, graze');
  Game.run.bombCd = 0;
  Game.novaBomb();
  frames(30);
  Game.collectPickup({ x: Game.player.x, y: Game.player.y, type: 'heal' });
  Game.collectPickup({ x: Game.player.x, y: Game.player.y, type: 'magnet' });
  Game.collectPickup({ x: Game.player.x, y: Game.player.y, type: 'xp', value: 3 });
  Game.onGraze({ x: Game.player.x + 30, y: Game.player.y });
  frames(10);
  checkInvariants('bomb+pickups');
  assert(Game.run.grazes >= 1, 'graze counted');

  // ---- boss fight: spawn, fight, force kill ----
  section('Boss fight (spawn → patterns → kill)');
  ensureRun('warden');
  buffPilot();
  Game.enemies = [];
  Game.director.startWave(5);
  assert(Game.director.state === 'boss', 'boss wave starts');
  assert(Game.director.boss, 'boss exists');
  frames(1200, 1 / 60, true); // 20s of boss patterns (spiral/summon/charge/beams)
  checkInvariants('boss-fight');
  if (Game.director.boss && Game.director.boss.hp > 0) {
    Game.director.boss.spawnT = 0;
    Game.hitEnemy(Game.director.boss, 1e9); // execute
  }
  frames(60);
  assert(!Game.director.boss, 'boss defeated and cleared');
  assert((Meta.data.stats.bossKills.herald || 0) >= 1, 'boss kill recorded');

  // ---- later boss (beams/pull) ----
  section('Boss 2 — VOIDMAW (beams + gravity pull)');
  ensureRun('warden');
  buffPilot();
  Game.director.startWave(10);
  frames(1000, 1 / 60, true);
  checkInvariants('voidmaw');
  if (Game.director.boss) {
    Game.director.boss.spawnT = 0;
    Game.hitEnemy(Game.director.boss, 1e9);
  }
  frames(30);

  // ---- death + game over + restart ----
  section('Death → game over → restart');
  ensureRun('warden');
  Game.player.stats.regen = 0;
  Game.player.stats.hpBonus = 0;
  Game.player.recalc();
  Game.player.hp = Math.min(Game.player.hp, Game.player.maxHp);
  Game.player.stats.revives = 0;
  Game.player.shieldReady = false;
  let guard = 0;
  while (Game.state !== 'over' && guard++ < 200) {
    Game.player.invuln = 0;
    Game.player.takeDamage(Game, 50, 0, 0);
    Game.frame(1 / 60);
  }
  assert(Game.state === 'over', 'death leads to game over');
  frames(120); // let the report animate, render buttons
  assert(Meta.data.stats.runs > 0, 'run recorded in lifetime stats');

  // ---- restart with every ship ----
  section('All ships fly');
  for (const ship of Object.keys(CONFIG.SHIPS)) {
    Game.startRun(ship);
    frames(200);          // countdown
    frames(420, 1 / 60, true); // 7s
    checkInvariants('ship:' + ship);
    assert(Game.state === 'run' || Game.state === 'over', 'ship ' + ship + ' plays');
  }

  // ---- revive path ----
  section('Phoenix Protocol (revive)');
  Game.startRun('warden');
  frames(200);
  Game.player.stats.revives = 1;
  Game.player.invuln = 0;
  Game.player.shieldReady = false;
  Game.player.takeDamage(Game, 1e9, 0, 0);
  assert(Game.player.hp > 0 && Game.state === 'run', 'revive saves the run');

  // ---- persistence round-trip ----
  section('Save / load round-trip');
  Meta.save();
  const before = JSON.stringify(Meta.data.stats);
  Meta.load();
  assert(JSON.stringify(Meta.data.stats) === before, 'meta persists through reload');

  // ---- back to title ----
  Game.toTitle();
  frames(10);
  assert(Game.state === 'title', 'returns to title');

} catch (err) {
  failures++;
  console.error('\n💥 UNCAUGHT EXCEPTION:\n', err);
}

console.log('\n' + '═'.repeat(60));
if (failures === 0) {
  console.log('✅ ALL SMOKE TESTS PASSED — ' + checks + ' checks, 0 failures');
  process.exit(0);
} else {
  console.log('❌ ' + failures + ' FAILURE(S) out of ' + checks + ' checks');
  process.exit(1);
}
