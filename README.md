[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/ZhaoJun233/toppleworks-physics-sandbox/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/ZhaoJun233/toppleworks-physics-sandbox/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

# Toppleworks PRIME

A six-storey tower holds the last gold payload at Sunset Foundry. Grab the crane’s iron ball, draw it back and release. You can take out one support, pitch a rally truck off the ramp, or lay a fuse line through the entire structure.

## Play

Run `python3 -m http.server 8124 --directory game` at the repository root. Open **http://localhost:8124/** in desktop Chrome. The game uses local JavaScript modules and draws the yard, equipment and effects in Canvas.

| Key | Tool | Key | Tool |
| --- | --- | --- | --- |
| 1 | Drag / Throw | 6 | Car |
| 2 | Crate | 7 | Bomb |
| 3 | Plank | 8 | TNT |
| 4 | Steel Beam | 9 | Wrecker |
| 5 | Ball | 0 | Eraser |

Click to place a part. Drag from an edge to twist it and flick to throw. Tap an explosive with Drag to light it. A fast incoming body can ignite a charge. Dropping a charge on the ground leaves it ready to use.

**Space** pauses, **S** toggles 0.35× speed, **D** lights the charges from left to right, and **R** rebuilds the yard. The gravity control cycles through Earth, Moon and Zero.

## The shift

- **Topple the Golden Ball.** Drop it 200 world pixels from its perch to earn 500 points.
- **Chain an ×8 combo.** Each piece scores once. Topples within 1.5 simulation seconds add 10% per step, up to double points. Dominoes pay 25, wood 50, steel 60 and a truck chassis 80. A newly placed piece qualifies after it settles.
- **Blast 3 TNT in one chain.** Place charges within reach of each other and light the first. Each blast adds 100 points. A short fuse flash gives the player time to spot the next ignition.

Stars fill at **500**, **1,500** and **3,000** destruction points. Each mission earns a banner. Complete all three to finish the shift and keep building in the rubble.

## Physics and capture

`game/src/engine.js` resolves oriented boxes and circles at 120 Hz with rotational impulses, contact friction, sleeping bodies and distance joints. `game/src/game.js` builds the yard and handles scoring, material rendering, camera framing and impact effects. `game/src/main.js` connects the tool rack, input, simulation clock and staged captures. `game/index.html` contains the interface.

Append `?shot=cover&seed=1`, `?shot=collapse&seed=1`, `?shot=vehicle&seed=1` or `?shot=result&seed=1` to the game URL. Each capture advances a seeded yard a fixed number of ticks, renders its camera and HUD, and sets `window.__shotReady`. The score and mission readouts in the staged shots illustrate their respective milestones.

With Node 22.18 or newer, run `MAKEFUN_OUTPUT_DIR=/tmp/physics-v3-out node main.ts` to package the static game and the current screenshot set with the competition dossier.
