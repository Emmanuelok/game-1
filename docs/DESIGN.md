# HOTWIRE — Design & Systems Reference

**Genre:** Open-world crime sandbox (the GTA formula, browser-native)
**Tech:** Hand-written WebGL renderer + Canvas2D HUD + WebAudio synthesis.
Zero dependencies, zero assets — ~3,500 lines of vanilla JavaScript.

## 1. The honest GTA comparison

GTA V is ~1,000 developer-years and $265M of content. HOTWIRE is the
*skeleton* of that formula — every load-bearing system, none of the mass:

| System | GTA | HOTWIRE |
|---|---|---|
| Open city | hand-built, 49 mi² | procedural, 11×11 blocks (~1.3 km²) |
| Driving | full physics sim | arcade grip/drift model (it slides, it counts) |
| On foot + weapons | full combat suite | third-person pistol hitscan |
| Traffic / peds | full schedules | lattice AI + flee behavior |
| Wanted system | 5 stars, full dispatch | 5 stars, heat/decay, ramming Interceptors, busts |
| Missions | 70+ scripted | 3 repeatable contract types |
| Radio | licensed stations | 3 *generative* stations (arguably a flex GTA can't do) |
| Economy | full | cash, fees, 3-tier garage |

The point of v1.0 is that **the loop is real**: steal → drive → job → heat
→ escape-or-consequence → spend → repeat.

## 2. The custom 3D engine (`engine3d.js`)
- One shader pair: vertex color + per-face normals, directional moonlight +
  ambient, per-vertex **emissive** channel (windows, neon, lights), squared
  distance fog into the sky color.
- Geometry is interleaved `pos|normal|color|emissive` (10 floats). The whole
  static city — roads, dashes, sidewalks, ~290 buildings, thousands of lit
  window quads, streetlights, neon — compiles into **one VBO drawn in one
  call**. Dynamic objects (cars, peds, markers) are small templates drawn
  with a `translate·rotateY·scale` matrix + tint uniform.
- Second **additive pass** (blend ONE,ONE, no depth writes): streetlight
  pools, neon halos, headlight cones, police strobes, tracers, particles.
- Rendering is double-sided (explicit normals make culling unnecessary and
  glow/beacon quads want both faces).
- 3D particles: pooled emissive cubes with gravity and ground bounce —
  explosions, sparks, smoke, blood, muzzle impacts.
- Camera: chase rig with speed-based distance, mouse-look offset that
  re-centers while driving, and a building-avoidance ray that pulls the
  camera in (`City.rayHit`).

## 3. The city (`city.js`)
- Lattice of N×N road corridors (asphalt + sidewalks + dashed centerlines);
  blocks subdivide into 1/2/4 building footprints; height scales toward
  downtown (tallness ∝ distance from center) with setback crowns and
  aviation beacons on towers; ~10% parks (trees collide), ~6% neon plazas.
- Windows: random ~32%-lit emissive quads floated 6cm off each face.
- Nav: the same lattice doubles as the **traffic graph** (right-hand lane
  offsets, weighted-straight continuation at intersections, no U-turns) and
  the **pedestrian sidewalk graph**.
- Physics queries: per-block AABB lists → circle-vs-box resolution for
  walking/driving, slab-method raycasts for bullets and the camera.

## 4. Driving model (`vehicles.js`)
Velocity is decomposed into forward and lateral components each frame;
lateral velocity decays by a grip factor (`exp(-grip·8·dt)`), throttle
accelerates along heading with top-speed falloff, steering authority scales
with speed and inverts in reverse. **Handbrake drops grip to 0.25 → drift.**
Wall impacts kill the normal velocity component, deal `impact×1.6` damage
above a threshold, spark, shake, and rumble. Car-vs-car uses momentum
exchange with mutual damage and panic propagation. Burning wrecks linger.

## 5. Crime & police (`police.js`)
Heat points: shot fired +3 · ram +6 · ped struck +35 · ped killed +60 ·
cop-jack +90 · cop wrecked +80. Stars = heat/100 (max 5). Heat decays after
5 quiet seconds. Cops spawn ~1.2× stars, drive predictive-intercept rams
with handbrake corrections, and **bust** you if they hold within 6.5m for
1.6s while you're slow or on foot. Busted/Wasted: fee, heat reset, respawn.
Crime attribution uses a 5-second `lastHitByPlayer` window so chain-reaction
wrecks credit (and incriminate) you correctly.

## 6. Missions (`missions.js`)
World markers (additive beacon pillars, minimap blips). RACE: 7 chained
checkpoints 140–380m apart, persistent best time. DELIVERY: pickup→drop
across town. RAMPAGE: 6 wrecks/60s, pre-heats the police. Completion →
cash, fanfare, new contract elsewhere; failure by timer, bust, or death.

## 7. Audio (`audio.js`)
All synthesized: engine = saw+square through a lowpass tracking RPM and
throttle; two-tone siren, doppler-ish distance attenuation on world sounds;
crash/gunshot/scream/horn/explosion recipes. Radio = lookahead step
sequencer with three station personalities (synthwave 118 BPM, jazz-chill
84, acid-rave 132), routed through a bus that only opens inside a car.

## 8. Verification
`tests/smoke.js` stubs the browser (Proxy WebGL/2D contexts, fake
AudioContext, in-memory storage) and plays the game end-to-end: 97
assertions across boot, world population, hijack/drive/drift, shooting,
heat, pursuit, bust, wasted, run-overs, all 3 missions, garage purchases,
blast damage, every screen, save round-trips, and a 60-second random-input
soak. What it cannot verify: visual output and feel — that needs human
eyes.

## 9. Roadmap
1. Wheel meshes + suspension lean; skid-mark decals.
2. Cops on foot + busted-on-foot chases; SWAT vans at 4–5 stars.
3. Mission chains with characters and a payphone story arc.
4. Day/night cycle + rain (shader fog/wet-road tint already supports it).
5. Gamepad, photo mode, Steam packaging via Tauri.
6. Multiplayer free-roam (WebRTC) — the real moonshot.
