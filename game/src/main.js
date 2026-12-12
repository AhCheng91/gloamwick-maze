// Boot and the one loop. Input is read every frame; the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one); the renderer paints what is there through the
// camera. The run moves between the title, playing, paused, level-clear card and the run
// summary. `?seed=N` fixes the world; `?shot=cover|hunt|keys|clear` stages that scene
// deterministically and holds it, exposing window.__shotInfo for the capture script.
import { STEP, TILE, VIEW } from './config.js';
import { createWorld, EV, setHint, stepWorld } from './world.js';
import { ACT, createInput } from './input.js';
import { applyCamera, createCamera, screenToWorld, snapCamera, updateCamera } from './camera.js';
import { paintScene } from './render/scene.js';
import { paintDarkness, paintGlow, paintGrain, paintVignette } from './render/lighting.js';
import { paintHud } from './render/hud.js';
import { paintLevelClear, paintPaused, paintRunSummary, paintTitle } from './render/screens.js';
import { stageShot } from './shots.js';

const SCREEN = { TITLE: 'title', PLAY: 'play', PAUSED: 'paused', CLEAR: 'clear', OVER: 'over', SHOT: 'shot' };

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;
const CLEAR_FLOOD_MS = 2600;
const OVER_FADE_MS = 600;
const BEST_KEY = 'gloamwickBest';

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function createRenderer() {
  const canvas = document.getElementById('game');
  const status = document.getElementById('status');
  const context = canvas.getContext('2d');
  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    canvas.style.width = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight}px`;
  }
  resize();
  window.addEventListener('resize', resize);
  return { canvas, context, status };
}

function main() {
  const { canvas, context: ctx, status } = createRenderer();
  const params = new URLSearchParams(window.location.search);
  const shotName = params.get('shot');
  const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
  const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

  const world = createWorld(seed);
  const cam = createCamera();
  const input = createInput(canvas);

  let screen = SCREEN.TITLE;
  let best = readBest();
  let runScore = 0;
  let accumulator = 0;
  let last = performance.now();
  let screenStart = 0;
  let shotZoom = 1;
  let shotCx = 0;
  let shotCy = 0;
  let pendingThrows = [];

  function announce(message) {
    status.textContent = message;
  }

  function viewScale() {
    const s = Math.min(canvas.width / VIEW.W, canvas.height / VIEW.H);
    return { s, ox: (canvas.width - VIEW.W * s) / 2, oy: (canvas.height - VIEW.H * s) / 2 };
  }

  function startNewRun() {
    world.reset();
    screen = SCREEN.PLAY;
    accumulator = 0;
    screenStart = performance.now();
    snapCamera(cam, world.player.x, world.player.y);
    announce('Level 1. Keep the flame alive.');
  }

  function startNextLevel() {
    world.startLevel(world.level + 1);
    screen = SCREEN.PLAY;
    accumulator = 0;
    snapCamera(cam, world.player.x, world.player.y);
    announce(`Level ${world.level}. Find the rune keys.`);
  }

  function endRun() {
    screen = SCREEN.OVER;
    screenStart = performance.now();
    runScore = world.score;
    if (runScore > best) {
      best = runScore;
      saveBest(best);
    }
    announce(`The dark found you. Score ${runScore}. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    pendingThrows.push(...input.takeClicks());
    if (actions & ACT.CONFIRM) {
      if (screen === SCREEN.TITLE) startNewRun();
      else if (screen === SCREEN.CLEAR) startNextLevel();
      else if (screen === SCREEN.OVER) startNewRun();
    } else if (actions & ACT.PAUSE) {
      if (screen === SCREEN.PLAY) {
        screen = SCREEN.PAUSED;
        announce('Paused. The dark waits.');
      } else if (screen === SCREEN.PAUSED) {
        screen = SCREEN.PLAY;
        announce('Playing.');
      }
    }
  }

  function ctlThisStep() {
    const a = input.axes();
    const c = pendingThrows.shift();
    return {
      mx: a.x,
      my: a.y,
      sprint: input.sprint(),
      throwTarget: c ? screenToWorld(cam, c.x, c.y) : null,
    };
  }

  function step(delta) {
    const ctl = ctlThisStep();
    const events = stepWorld(world, delta, ctl);
    if (events & EV.DEAD) endRun();
    else if (events & EV.CLEAR) {
      screen = SCREEN.CLEAR;
      screenStart = performance.now();
      announce(`Level ${world.level} clear.`);
    } else if (events & EV.STRIKE) {
      announce('A shade drinks your oil.');
      setHint(world, 'A shade drinks your oil');
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN.PLAY || screen === SCREEN.TITLE) {
      while (accumulator >= STEP) {
        step(STEP);
        accumulator -= STEP;
        if (screen !== SCREEN.PLAY && screen !== SCREEN.TITLE) {
          accumulator = 0;
          break;
        }
      }
    } else {
      accumulator = 0;
    }
    draw(now);
  }

  function applyCameraTo(ctx, now) {
    if (screen === SCREEN.SHOT) {
      cam.x = shotCx;
      cam.y = shotCy;
      cam.zoom = shotZoom;
      cam.shake = world.shake;
    } else {
      const maze = world.maze;
      const lw = maze.w * TILE;
      const lh = maze.h * TILE;
      updateCamera(cam, STEP, world.player.x, world.player.y, world.player.vx, world.player.vy,
        lw, lh, screen === SCREEN.CLEAR ? 1.14 : 1, world.shake);
    }
    applyCamera(ctx, cam);
  }

  function draw(now) {
    const { s, ox, oy } = viewScale();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#08070f';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(s, 0, 0, s, ox, oy);

    // The world, lit by scene-level light; the darkness veil then cuts it.
    ctx.save();
    applyCameraTo(ctx, now);
    paintScene(ctx, world, cam);
    ctx.restore();

    ctx.save();
    applyCameraTo(ctx, now);
    paintGlow(ctx, world, cam);
    paintDarkness(ctx, world, cam, screen === SCREEN.CLEAR);
    ctx.restore();

    // Screen-space overlays.
    ctx.setTransform(s, 0, 0, s, ox, oy);
    if (screen === SCREEN.TITLE) {
      paintTitle(ctx, (performance.now() - screenStart) / 1000, true);
    } else if (screen === SCREEN.PAUSED) {
      paintPaused(ctx, world);
    } else if (screen === SCREEN.CLEAR) {
      const t = (performance.now() - screenStart) / 1000;
      const flood = Math.max(0, 1 - t * 1000 / CLEAR_FLOOD_MS);
      ctx.fillStyle = `rgba(255,255,255,${0.5 * flood})`;
      ctx.fillRect(0, 0, VIEW.W, VIEW.H);
      if (t * 1000 > CLEAR_FLOOD_MS * 0.25) paintLevelClear(ctx, world, world.levelStats);
    } else if (screen === SCREEN.OVER) {
      const t = (performance.now() - screenStart) / 1000;
      ctx.fillStyle = `rgba(8,7,15,${Math.min(1, t * 1000 / OVER_FADE_MS) * 0.6})`;
      ctx.fillRect(0, 0, VIEW.W, VIEW.H);
      if (t * 1000 > OVER_FADE_MS * 0.4) paintRunSummary(ctx, world, runScore, best);
    }

    if (screen === SCREEN.PLAY || screen === SCREEN.SHOT) paintHud(ctx, world);

    paintGrain(ctx, performance.now());
    paintVignette(ctx);
  }

  function runShot(name) {
    const view = stageShot(name, world);
    screen = SCREEN.SHOT;
    shotZoom = view.zoom;
    shotCx = view.cx;
    shotCy = view.cy;
    window.__shotInfo = () => ({
      level: world.level,
      time: Number(world.time.toFixed(2)),
      steps: world.steps,
      keys: `${world.keysHeld}/${world.keysTotal}`,
      oil: Math.round(world.oil),
    });
    let painted = 0;
    function paint() {
      painted += 1;
      draw(performance.now());
      if (painted < 2) requestAnimationFrame(paint);
      else {
        window.__shotReady = true;
      }
    }
    requestAnimationFrame(paint);
  }

  if (shotName) {
    runShot(shotName);
    return;
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN.PLAY) {
      screen = SCREEN.PAUSED;
      announce('Paused.');
    }
  });

  announce('GLOAMWICK. Press any key or click to light the lantern.');
  requestAnimationFrame(frame);
}

main();