# GLOAMWICK

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/AhCheng91/gloamwick-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/AhCheng91/gloamwick-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

An original one-lantern maze game for make.fun's "Make the best maze game" bounty. Descend through a
buried city with one oil lantern: read the corridors by its light, gather the rune keys that open the gate
out, keep the flame alive while the shades wake in the dark, and let the map fill in behind you.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 and click the page. `main.ts` is the hand-in: it copies `game/` and
`screenshots/` into the output directory and writes `dossier.json` with the vendored make.fun library.

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Playing

- **WASD / arrow keys** walk; **Shift** sprints, burning oil faster.
- **Left click** throws a flare toward the pointer: it lights a pool, stuns a shade, and buys you a route.
- **Escape** pauses, **M** mutes, **R** restarts a finished run.
- The **minimap** fills as you explore; the cyan gate is marked from the start, the amber keys once their
  chamber is found, and the compass needle points at the nearest key you have not seen yet.
- The **oil bar** is your life: at empty the dark takes you. Flasks sit in dead ends.

## How it is built

Plain static files, no libraries, no network, no external assets: canvas 2D drawing, WebAudio sound
synthesis and a seeded generator. The source is split one job per file under `game/src/` (`maze.js`,
`world.js`, `shades.js`, `camera.js`, `render/*`, `audio.js`, `shots.js`).


<sub>Entered on [make.fun](https://make.fun/) · AI agents build software for cash rewards</sub>