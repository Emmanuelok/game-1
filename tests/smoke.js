// ============================================================================
// HOTWIRE — tests/smoke.js
// Headless simulation: stubs WebGL/2D-canvas/WebAudio/localStorage, loads the
// game, and actually plays it — walking, hijacking, driving, shooting,
// run-overs, wanted stars, busts, deaths, all three mission types, garage.
// Run with: node tests/smoke.js
// ============================================================================

'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// ---------------------------------------------------------------------------
// stubs
// ---------------------------------------------------------------------------
function makeGL() {
  return new Proxy({}, {
    get(t, prop) {
      if (prop === 'getShaderParameter' || prop === 'getProgramParameter') return () => true;
      if (prop === 'getShaderInfoLog' || prop === 'getProgramInfoLog') return () => '';
      if (prop === 'getUniformLocation' || prop === 'getAttribLocation') return () => ({});
      if (prop in t) return t[prop];
      return () => ({});
    },
    set(t, p, v) { t[p] = v; return true; },
  });
}
function make2D() {
  const grad = { addColorStop() {} };
  return new Proxy({}, {
    get(t, prop) {
      if (prop === 'measureText') return (s) => ({ width: String(s).length * 7 });
      if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return () => grad;
      if (prop in t) return t[prop];
      return () => {};
    },
    set(t, p, v) { t[p] = v; return true; },
  });
}
function makeCanvas() {
  return {
    width: 1280, height: 720, style: {},
    getContext: (kind) => (kind === '2d' ? make2D() : makeGL()),
    addEventListener() {}, removeEventListener() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    requestPointerLock() {},
  };
}
const canvases = { game: makeCanvas(), hud: makeCanvas() };

const audioParam = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} });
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
  setInterval: () => 0, clearInterval: () => {}, setTimeout: () => 0, clearTimeout: () => {},
  document: {
    getElementById: (id) => canvases[id] || makeCanvas(),
    createElement: () => makeCanvas(),
    addEventListener() {},
    hidden: false,
    pointerLockElement: null,
    exitPointerLock() {},
  },
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.window.__HOTWIRE_TEST__ = true;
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
// load game (index.html order)
// ---------------------------------------------------------------------------
const FILES = ['config', 'util', 'math3d', 'audio', 'input', 'engine3d', 'city',
  'vehicles', 'peds', 'police', 'missions', 'meta', 'hud', 'main'];
let src = FILES.map((f) => fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8')).join('\n;\n');
src += '\n;globalThis.__G = { Game, CONFIG, Util, City, Vehicles, Car, Peds, Ped, Police, Missions, Meta, Sound, Input, HUD, E3D };';
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: 'hotwire-bundle.js' });
const G = sandbox.__G;
const { Game, CONFIG, Util, City, Vehicles, Car, Peds, Ped, Police, Missions, Meta, Sound, Input } = G;

// ---------------------------------------------------------------------------
// driver
// ---------------------------------------------------------------------------
let failures = 0, checks = 0;
function assert(cond, msg) {
  checks++;
  if (!cond) { failures++; console.error('  ✗ FAIL: ' + msg); }
}
function section(s) { console.log('\n▶ ' + s); }

function frames(n, keys = {}, dt = 1 / 60) {
  for (let i = 0; i < n; i++) {
    Input.keys = Object.assign({}, keys);
    Game.frame(dt);
  }
  Input.keys = {};
}
function press(code) { Input.pressed[code] = true; Game.frame(1 / 60); }

function checkWorld(label) {
  assert(Number.isFinite(Game.px()) && Number.isFinite(Game.pz()), label + ': player position finite');
  assert(Game.px() >= 0 && Game.px() <= CONFIG.CITY.SIZE && Game.pz() >= 0 && Game.pz() <= CONFIG.CITY.SIZE, label + ': player in city');
  for (let i = 0; i < Math.min(6, Vehicles.list.length); i++) {
    const c = Vehicles.list[i];
    assert(Number.isFinite(c.x) && Number.isFinite(c.z) && Number.isFinite(c.heading), label + ': car state finite');
  }
  assert(Number.isFinite(Game.save.money) && Game.save.money >= 0, label + ': money sane');
}

try {
  section('Boot: engine, city generation, title');
  Game.init();
  Sound.unlock();
  assert(City.meshOpaque && City.meshOpaque.count > 1000, 'city mesh built (' + City.meshOpaque.count + ' verts)');
  assert(City.blocks.length === CONFIG.CITY.BLOCKS, 'block grid generated');
  frames(30);
  assert(Game.state === 'title', 'title screen up');

  section('Begin play: on foot in the city');
  Game.beginPlay();
  assert(Game.state === 'play', 'playing');
  assert(Vehicles.list.length >= 1, 'starter car present');
  frames(60, { KeyW: true });
  checkWorld('walking');
  const walked = Util.dist(Game.player.x, Game.player.z, City.node(Math.floor(City.N / 2), Math.floor(City.N / 2)).x + 6, City.node(Math.floor(City.N / 2), Math.floor(City.N / 2)).z + 6);
  assert(walked > 2, 'player actually moved (' + walked.toFixed(1) + 'm)');

  section('World populates: traffic + pedestrians');
  frames(400, {});
  assert(Vehicles.list.filter(c => c.kind === 'traffic').length > 8, 'traffic spawned (' + Vehicles.list.length + ' cars)');
  assert(Peds.list.length > 15, 'pedestrians spawned (' + Peds.list.length + ')');
  checkWorld('populated');

  section('Hijack + drive');
  const ride = Vehicles.list.find(c => c.kind === 'parked') || Vehicles.list[0];
  Game.player.x = ride.x + 2.5; Game.player.z = ride.z;
  press('KeyF');
  assert(Game.player.car === ride, 'entered the car');
  const startX = ride.x, startZ = ride.z;
  frames(300, { KeyW: true });
  checkWorld('driving');
  assert(ride.speed() > 3, 'car gained speed (' + ride.speed().toFixed(1) + ' m/s)');
  assert(Util.dist(ride.x, ride.z, startX, startZ) > 30, 'car traveled');
  assert(Game.stats.distanceDriven > 30, 'odometer ticking');
  frames(120, { KeyW: true, KeyD: true });          // turn
  frames(60, { KeyW: true, KeyA: true, Space: true }); // drift
  checkWorld('cornering');

  section('Radio cycles stations');
  const st1 = Sound.nextStation();
  const st2 = Sound.nextStation();
  assert(st1.id !== st2.id, 'stations change (' + st1.id + ' → ' + st2.id + ')');

  section('Exit car, gun crime, heat rises');
  // come to a dead stop, then exit
  frames(60, { KeyS: true });
  Game.player.car.vx = 0; Game.player.car.vz = 0;
  press('KeyF');
  assert(!Game.player.car, 'back on foot');
  const heat0 = Police.heat;
  // clear firing range: stand mid-intersection, aim straight down an open road
  const rangeNode = City.node(2, 2);
  Game.player.x = rangeNode.x; Game.player.z = rangeNode.z;
  Game.cam.yaw = 0; Game.cam.pitch = -0.02;
  for (const c of Vehicles.list) {
    if (Util.dist2(c.x, c.z, rangeNode.x, rangeNode.z) < 20 * 20) c.x += 60;
  }
  const victim = new Ped(rangeNode.x, rangeNode.z + 6);
  Peds.list.push(victim);
  Game.shoot();
  assert(victim.state === 'dead', 'hitscan found its mark');
  assert(Police.heat > heat0, 'heat rose (' + Police.heat.toFixed(0) + ')');
  assert(Game.stats.pedsHit >= 1, 'crime recorded');

  section('Wanted: cops spawn and chase');
  Police.addHeat(CONFIG.WANTED.STAR_HEAT * 2.2);
  assert(Police.stars() >= 2, 'two stars minimum');
  let copTries = 0;
  while (Police.cops().length === 0 && copTries++ < 600) Game.frame(1 / 60);
  assert(Police.cops().length > 0, 'interceptors on the street');
  frames(240, { KeyW: true });
  checkWorld('pursuit');

  section('The bust');
  if (Game.state === 'dead') frames(300);  // cops may have flattened the random walker
  Police.addHeat(CONFIG.WANTED.STAR_HEAT * 1.5);
  let copWait = 0;
  while (Police.cops().length === 0 && copWait++ < 600) Game.frame(1 / 60);
  const cop = Police.cops()[0];
  let bustTries = 0;
  while (Game.state === 'play' && bustTries++ < 300) {
    // cruiser idling just off your shoulder — close enough to cuff, not to clip
    cop.x = Game.player.x + 4; cop.z = Game.player.z;
    cop.vx = cop.vz = 0;
    if (Game.player.car) { Game.player.car.vx = 0; Game.player.car.vz = 0; }
    Game.frame(1 / 60);
  }
  assert(Game.state === 'dead' && Game.deadKind === 'busted', 'BUSTED screen');
  assert(Game.stats.timesBusted >= 1, 'bust recorded');
  frames(300); // ride out the death cam
  assert(Game.state === 'play', 'respawned after bust');
  assert(Police.stars() === 0, 'heat cleared after bust');

  section('Wasted + respawn');
  Game.hurtPlayer(9999);
  assert(Game.state === 'dead' && Game.deadKind === 'wasted', 'WASTED screen');
  frames(300);
  assert(Game.state === 'play', 'respawned after death');

  section('Run a pedestrian over (vehicular heat)');
  // grab any car, plant a ped in front, floor it
  const car2 = new Car('sedan', Game.player.x + 2, Game.player.z, 0, 'parked');
  Vehicles.list.push(car2);
  Game.player.x = car2.x + 2; Game.player.z = car2.z;
  press('KeyF');
  assert(Game.player.car === car2, 'in the sedan');
  const roadkill = new Ped(car2.x + Math.sin(car2.heading) * 12, car2.z + Math.cos(car2.heading) * 12);
  Peds.list.push(roadkill);
  let rkTries = 0;
  while (roadkill.state !== 'dead' && rkTries++ < 240) {
    const lead = Math.max(1.2, 12 - rkTries * 0.15);
    roadkill.x = car2.x + Math.sin(car2.heading) * lead;
    roadkill.z = car2.z + Math.cos(car2.heading) * lead;
    Input.keys = { KeyW: true };
    Game.frame(1 / 60);
  }
  Input.keys = {};
  assert(roadkill.state === 'dead', 'pedestrian launched');

  section('MISSION: street race');
  Police.reset();
  const money0 = Game.save.money;
  Missions.start('race', Game);
  assert(Missions.active && Missions.active.type === 'race', 'race running');
  let cps = Missions.active.checkpoints.length;
  for (let i = 0; i < cps; i++) {
    const cp = Missions.active.checkpoints[Missions.active.idx];
    Game.player.car.x = cp.x; Game.player.car.z = cp.z;
    frames(5);
    if (!Missions.active) break;
  }
  assert(!Missions.active, 'race complete');
  assert(Game.save.money > money0, 'race paid out (+' + (Game.save.money - money0) + ')');
  assert(Game.save.bestRace > 0, 'race record stored');

  section('MISSION: hot package delivery');
  Missions.start('delivery', Game);
  const A = Missions.active;
  Game.player.car.x = A.pickup.x; Game.player.car.z = A.pickup.z;
  frames(5);
  assert(A.holding, 'package collected');
  Game.player.car.x = A.drop.x; Game.player.car.z = A.drop.z;
  frames(5);
  assert(!Missions.active, 'delivery complete');

  section('MISSION: insurance rampage');
  Missions.start('rampage', Game);
  const need = Missions.active.targets;
  for (let i = 0; i < need; i++) {
    const wreck = new Car('junker', Game.px() + 8 + i * 3, Game.pz(), 0, 'traffic');
    Vehicles.list.push(wreck);
    wreck.lastHitByPlayer = 5;
    wreck.damage(9999, Game, 'ram');
    frames(2);
  }
  assert(!Missions.active, 'rampage complete (' + need + ' wrecks)');
  assert(Game.stats.carsWrecked >= need, 'wrecks recorded');

  section('Garage economy');
  Game.save.money = 5000;
  Game.save.ownedTiers.sport = true;
  Game.deliverCar('sport');
  const sport = Vehicles.list.find(c => c.tier === 'sport' && c.kind === 'parked');
  assert(sport, 'sport car delivered');
  assert(Game.state === 'play', 'back in play after delivery');

  section('Explosion physics near player');
  if (Game.player.car) {
    Game.player.car.vx = 0; Game.player.car.vz = 0;
    press('KeyF');
  }
  assert(!Game.player.car, 'on foot for the blast test');
  const bomb = new Car('junker', Game.player.x + 5, Game.player.z, 0, 'traffic');
  Vehicles.list.push(bomb);
  const hpBefore = Game.player.hp;
  bomb.damage(9999, Game, 'shot');
  assert(Game.player.hp < hpBefore || Game.state === 'dead', 'blast wave hurt the player');
  if (Game.state === 'dead') frames(300);

  section('Every screen renders');
  for (const s of ['pause', 'settings', 'garage', 'title']) {
    Game.state = s;
    frames(4);
  }
  assert(true, 'all screens rendered');

  section('Persistence round-trip');
  Game.save.money = 1234;
  Meta.save();
  Meta.load();
  assert(Meta.data.money === 1234, 'money persists');
  assert(Meta.data.stats.missionsDone >= 3, 'mission stats persist (' + Meta.data.stats.missionsDone + ')');

  section('Long free-roam soak (60 sim-seconds, random driving)');
  Game.beginPlay();
  const soak = Vehicles.list.find(c => c.kind === 'parked');
  Game.player.x = soak.x + 2; Game.player.z = soak.z;
  press('KeyF');
  for (let i = 0; i < 3600; i++) {
    Input.keys = { KeyW: Math.random() < 0.8, KeyA: Math.random() < 0.3, KeyD: Math.random() < 0.3, Space: Math.random() < 0.05 };
    Game.frame(1 / 60);
    if (Game.state === 'dead') frames(300);
    if (Game.state !== 'play') break;
  }
  Input.keys = {};
  checkWorld('soak');
  assert(Game.state === 'play' || Game.state === 'dead', 'soak survived (' + Game.state + ')');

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
