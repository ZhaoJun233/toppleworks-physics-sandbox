[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/ZhaoJun233/toppleworks-physics-sandbox/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/ZhaoJun233/toppleworks-physics-sandbox/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

# Toppleworks — Build & Demolish Physics Sandbox

Toppleworks is a 2D physics playground that runs entirely in the browser.
You get a sunny hillside, a crane swinging a wrecking ball, a five-storey
crate tower crowned with a golden ball, a crate pyramid, a ramp with a
little car, a row of dominoes and a flagpole — and a toolbox for building
your own structures and then knocking them down in the most satisfying
way you can invent.

## How to play

**Goal:** a mission card on start (click to dismiss) asks you to knock
the golden ball off the tower. Once it falls 200px below where it
started you get a **+500 bonus**, a banner and confetti.

**Destruction Score** (top bar + top-right panel): every crate, plank,
beam, domino, ball or car you topple scores points (dominoes 25, wood 50,
steel 60, car 80…). Each explosion scores +100. Pieces you spawn or throw
only start counting once they settle. Stars unlock at **500 / 1,500 /
3,000**. A **combo** builds when topples follow each other within 1.5s:
each step adds +10% to the points (up to 2x), and the HUD shows
`COMBO xN`.

- **Drag / Throw** — grab any object, flick and release to throw it.
  Click a bomb or TNT crate to set it off.
- **Crate, Plank, Steel Beam, Ball** — click to drop that piece.
- **Car** — a body, cab and two wheels attached by physics joints.
  Drag it up the ramp and let it jump.
- **Bomb** — place it, then click it (or press Detonate) to blow it up.
- **TNT** — a bigger blast than a bomb. Explosions light nearby TNT and
  bombs in a chain reaction, and a fast hit from another object (a
  thrown crate, the wrecking ball) sets TNT off too. Dropping the TNT
  itself does not.
- **Wrecker** — a heavy iron ball. Drag it high and drop it, or fling
  it at a tower.
- **Eraser** — click or drag over objects to remove them.
- **Top bar** — score and stars, object counter, Earth/Moon/zero
  gravity, **Slow-Mo** (0.35x speed, blue tint), Pause, Reset and
  **Detonate** (sets off every bomb and TNT in turn, left to right).

Juice: hard impacts and explosions shake the screen. Blasts add
fireballs, shockwave rings, smoke, sparks, debris and scorch marks.
Stars and the golden ball pop confetti, banners and floating score text.

**Keyboard:** `Space` pause · `S` slow-mo · `D` detonate · `R` reset ·
`1`–`9`, `0` select tools (Drag … Wrecker, Eraser).

Things to try: swing the crane's wrecking ball into the tower, topple the
dominoes into the pyramid, or throw a crate at the TNT beside the tower.

## Running it

```
node serve.ts --port 8124
```

then open http://localhost:8124 — no build step, no dependencies, the
game is plain static files under `game/`.

Deterministic screenshot scenes are available for the contest entry:
`?shot=cover`, `?shot=collapse`, `?shot=vehicle` and `?shot=result`
(each with `&seed=1`). A shot scene advances the simulation a fixed
number of steps, renders one frame and sets `window.__shotReady`.

## Structure

- `game/src/engine.js` — a small original rigid-body engine written for
  this game: box and circle bodies, impulse collisions with friction,
  distance joints (chains, wheel axles, the mouse spring), rest damping
  so towers can actually stand, and a fixed-step solver.
- `game/src/game.js` — materials, the builders for every tool and preset
  (crane, tower, pyramid, ramp, dominoes, flagpole, TNT, wrecker), the
  scoring system (topple detection, combos, star targets, golden-ball
  goal), explosions with chain reactions and impact-triggered TNT, juice
  (screen shake, particles, confetti, banners) and all Canvas rendering
  including the HUD and mission overlay.
- `game/src/main.js` — toolbar and pointer wiring, the frame loop with
  Slow-Mo, gravity modes, top-bar score/star sync, keyboard shortcuts,
  and the four deterministic shot scenes.
- `game/index.html` — page layout: left toolbar (with key hints), top bar
  (score, gravity, Slow-Mo, Pause, Reset, Detonate), canvas and the hint
  bar.
- `main.ts` — the make.fun entry point that packages `game/` and
  `screenshots/` into `dossier.json`.

Written from scratch for the make.fun physics sandbox bounty — engine,
game and art are all hand-rolled in this repository, no physics library.
