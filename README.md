# ⚡ VOIDSTORM
### *Last Light of the Warden*

A neon arena survival roguelite for PC — built from a deep study of fifty
years of game design ([read the research](docs/RESEARCH.md)), fusing the DNA
of the most awarded and most addictive games ever made: Geometry Wars'
readable chaos, Vampire Survivors' build cadence, Balatro's synergy chase,
Hades' juice and death-that-pays-out, and bullet-hell grazing — wrapped in a
fully **procedural soundtrack that reacts to danger in real time**.

**Zero dependencies. Zero installs. Zero asset files.** Every pixel and every
sound is synthesized by code, live.

---

## ▶ Play It Now

**Option 1 — double-click:** open `index.html` in Chrome, Edge, or Firefox.

**Option 2 — local server (recommended for best save persistence):**
```bash
cd game-1
python3 -m http.server 8000
# then open http://localhost:8000
```

Click once to initialize the audio core, take the helm, and hold the line.

## 🎮 Controls

| Input | Action |
|---|---|
| **WASD / Arrows** | Move |
| **Mouse** | Aim |
| **LMB** | Fire (auto-fire is ON by default — toggle with **T**) |
| **SPACE / SHIFT** | Dash (invulnerability frames) |
| **Q / RMB** | Nova Bomb — clears bullets, devastates the arena |
| **ESC / P** | Pause |
| **F** | Fullscreen |
| **M** | Mute |

## ✨ What's Inside

- **The run:** escalating waves from a budget-based AI director, 7 enemy
  archetypes with readable behaviors, gold-auraed elites, and **named
  multi-phase bosses every 5 waves** — THE HERALD, VOIDMAW, SERAPH OMEGA —
  with fully telegraphed beam sweeps, charges, and bullet spirals. Survive
  past wave 20 and the endless **STORM SURGE** begins.
- **The build:** level up and draft from **33 upgrades** across 4 rarities —
  multishot, ricochet, chain lightning, orbital blades, homing seekers,
  sentry drones, vampiric rounds, time dilation, and 4 run-warping
  **legendaries**. Cards show live synergy hints. Chase broken combos.
- **The skill ceiling:** a ×10 combo multiplier that decays if you stop
  killing, **bullet grazing** for the brave, dash i-frames, and a Nova Bomb
  you'll learn to spend like a heartbeat.
- **The senses:** hit-stop, screen shake, shockwaves, debris, damage
  floaters, a starfield that pulses with your explosions — and a
  **generative D-minor soundtrack** that adds drums as danger rises, ducks
  when you bleed, and goes full siren for bosses. XP pickups climb a musical
  scale as you chain them.
- **The long game:** 4 unlockable ships with distinct playstyles, 14
  achievements, lifetime records, and a **threat codex** whose lore unlocks
  as you destroy each enemy of the storm. Progress persists between sessions.

## 🌐 Deploying (play it live)

VOIDSTORM is a pure static site — no build step, no server code — so any
static host serves it as-is:

- **GitHub Pages** *(zero config — included)*: this repo ships a workflow
  (`.github/workflows/deploy-pages.yml`) that smoke-tests and deploys on
  every push. If the first run can't auto-enable Pages, flip it on once in
  **Settings → Pages → Source: GitHub Actions**. Requires a public repo (or
  a paid GitHub plan for private ones).
- **Vercel**: [vercel.com/new](https://vercel.com/new) → import this repo →
  Framework Preset **Other** → leave build command and output directory
  empty → Deploy.
- **Netlify / Cloudflare Pages**: connect the repo (no build command), or
  drag-and-drop the folder.
- **itch.io** *(best for reaching players)*: zip the project, upload, set
  *"This file will be played in the browser"*.

## 🧪 Tests

The game is verified by a headless simulation that stubs the browser, then
actually *plays* — random-input runs, every upgrade maxed simultaneously,
boss fights, death, revive, all four ships, save/load round-trips:

```bash
node tests/smoke.js     # 365 assertions
```

## 📚 Documentation

- [`docs/RESEARCH.md`](docs/RESEARCH.md) — the study of gaming history this design is built on
- [`docs/GAME_DESIGN.md`](docs/GAME_DESIGN.md) — full GDD: systems, balance math, roadmap

## 🛣 Roadmap

Gamepad support → daily seeded runs → Steam packaging (Tauri/Electron) →
mutator waves & new bosses → online leaderboards. See the
[GDD roadmap](docs/GAME_DESIGN.md#7-roadmap-post-10).

---

*The Ember Gate has fallen. The storm is patient. Be brighter.*
