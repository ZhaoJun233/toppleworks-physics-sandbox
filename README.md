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

- **Drag / Throw** — grab any object, move it around, flick and release
  to throw it. Click a bomb to set it off.
- **Crate, Plank, Steel Beam, Ball** — click anywhere to drop that piece
  into the world. Crates stack, planks bridge, beams crush, balls bounce.
- **Car** — spawns a car body with a cab and two wheels attached by real
  physics joints. Drag it to the top of the ramp and let it jump.
- **Bomb** — place a bomb, then click it (or press the Detonate button in
  the top bar) for a shockwave with particles and a screen flash.
- **Eraser** — click or drag over objects to remove them.
- **Gravity** — switch between Earth, Moon and zero gravity from the top
  bar. The object counter, Pause and Reset live there too.

Things to try: swing the crane's wrecking ball into the tower, topple the
dominoes into the pyramid, or build the tallest tower you can before the
golden ball rolls off.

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
- `game/src/game.js` — materials and colours, the builders for every
  tool and preset scene piece (crane, tower, pyramid, ramp, dominoes,
  flagpole), explosion particles, and all Canvas rendering: sky gradient,
  sun and clouds, hills, soft shadows, crate hatching, wheel spokes.
- `game/src/main.js` — toolbar and pointer wiring, the frame loop,
  gravity modes, and the four deterministic shot scenes.
- `game/index.html` — page layout: left toolbar, top bar, canvas and
  the hint bar.
- `main.ts` — the make.fun entry point that packages `game/` and
  `screenshots/` into `dossier.json`.

Written from scratch for the make.fun physics sandbox bounty — engine,
game and art are all hand-rolled in this repository, no physics library.
