// Boot and the one loop. Input is read every frame; the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one); the renderer paints what is there through the
// camera. The run moves between the title, playing, paused, level-clear card and the run
// summary. `?seed=N` fixes the world; `?shot=cover|hunt|keys|clear` stages that scene
// deterministically and holds it, exposing window.__shotInfo for the capture script; `?prove=N`
// plays level N through with the real rules and reports how it ended (window.__proveResult).
// Sound is synthesised in audio.js and starts only after the first user gesture.
import { AUDIO, PLAYER, STEP, TILE, TITLE, VIEW } from './config.js';
import { createWorld, EV, setHint, stepWorld } from './world.js';
import { ACT, createInput } from './input.js';
import { applyCamera, createCamera, fitZoom, screenToWorld, snapCamera, updateCamera } from './camera.js';
import { paintScene } from './render/scene.js';
import { paintDarkness, paintGlow, paintGrain, paintVignette } from './render/lighting.js';
import { paintHud } from './render/hud.js';
import { paintLevelClear, paintPaused, paintRunSummary, paintTitle } from './render/screens.js';
import { autopilot, stageShot } from './shots.js';
import {
  caughtTone, flareHiss, flarePop, flaskPickup, footstep, gateOpen, gateShimmer, heartbeat,
  isMuted, keyBell, lanternHum, levelSwell, setMuted, shadeThud, startAudio,
} from './audio.js';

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
  let shotCard = false;
  let pendingThrows = [];
  let gateShimmerGap = 0;
  let stepGap = 0;
  let sprintNow = false;
  let lastHum = -9;
  let fromTitle = false;
  let fadeSince = 0;

  function announce(message) {
    status.textContent = message;
  }

  function handleFirstGesture() {
    startAudio();
  }

  function announceAndPlay(events) {
    if (events & EV.DEAD) {
      announce('The dark found you.');
      caughtTone();
    } else if (events & EV.CLEAR) {
      announce(`Level ${world.level} clear.`);
      levelSwell();
    } else if (events & EV.STRIKE) {
      announce('A shade drinks your oil.');
      setHint(world, 'A shade drinks your oil');
      shadeThud();
    } else if (events & EV.KEY) {
      keyBell();
    } else if (events & EV.FLASK) {
      flaskPickup();
    } else if (events & EV.FLARE_CAST) {
      flareHiss();
    } else if (events & EV.FLARE_LAND) {
      flarePop();
    } else if (events & EV.GATE_OPEN) {
      gateOpen();
    }
  }

  function viewScale() {
    const s = Math.min(canvas.width / VIEW.W, canvas.height / VIEW.H);
    return { s, ox: (canvas.width - VIEW.W * s) / 2, oy: (canvas.height - VIEW.H * s) / 2 };
  }

  function startNewRun() {
    world.reset();
    fromTitle = true; // the title card dissolves into the maze over 0.4 s
    fadeSince = performance.now();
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
    if (actions & ACT.MUTE) {
      setMuted(!isMuted);
      announce(isMuted ? 'Muted.  M to unmute.' : 'Sound on.  M to mute.');
    }
    if (actions & ACT.CONFIRM) {
      handleFirstGesture();
      if (screen === SCREEN.TITLE) startNewRun();
      else if (screen === SCREEN.CLEAR) startNextLevel();
      else if (screen === SCREEN.OVER) startNewRun();
    } else if (actions & ACT.PAUSE) {
      handleFirstGesture();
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
    const p = input.pointer();
    return {
      mx: a.x,
      my: a.y,
      sprint: input.sprint(),
      throwTarget: c ? screenToWorld(cam, c.x, c.y) : null,
      pointer: p.x >= 0 ? screenToWorld(cam, p.x, p.y) : null,
    };
  }

  /** Ambient audio and the footstep ripples, driven per world-step. */
  function audioTick(dt) {
    const sp = Math.hypot(world.player.vx, world.player.vy);
    if (sp > PLAYER.maxSpeed * AUDIO.strideMin) {
      stepGap -= dt;
      if (stepGap <= 0) {
        stepGap = sprintNow ? AUDIO.strideSprint : AUDIO.strideWalk;
        footstep(world, sprintNow);
        // A fading ring of dust at the lamplighter's feet on every step.
        world.ripples.push({ x: world.player.x, y: world.player.y + 8, t: 0, life: 0.42, maxR: 16, alpha: 0.14 });
      }
    } else {
      stepGap = 0;
    }
    // The lantern hum follows the flame at a steady slow cadence.
    if (world.time - lastHum > 0.5) {
      lanternHum(world);
      lastHum = world.time;
    }
    heartbeat(world, dt);
    // The gate's faint pull sounds when the lamplighter nears it.
    if (world.gate && !world.gate.open) {
      const d = Math.hypot(world.gate.x - world.player.x, world.gate.y - world.player.y);
      if (d < 4 * TILE) {
        gateShimmerGap -= dt;
        if (gateShimmerGap <= 0) {
          gateShimmer(Math.max(0, 1 - d / (4 * TILE)));
          gateShimmerGap = 0.5;
        }
      } else {
        gateShimmerGap = 0;
      }
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN.PLAY || screen === SCREEN.TITLE) {
      while (accumulator >= STEP) {
        const ctl = ctlThisStep();
        sprintNow = ctl.sprint && (ctl.mx !== 0 || ctl.my !== 0);
        const events = stepWorld(world, STEP, ctl);
        announceAndPlay(events);
        if (events & EV.DEAD) endRun();
        else if (events & EV.CLEAR) {
          screen = SCREEN.CLEAR;
          screenStart = performance.now();
        }
        audioTick(STEP);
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
      // Fit the level: a small maze is zoomed in so it fills the view, a large one scrolls.
      const base = screen === SCREEN.CLEAR ? 1 : fitZoom(maze);
      updateCamera(cam, STEP, world.player.x, world.player.y, world.player.vx, world.player.vy,
        lw, lh, screen === SCREEN.CLEAR ? base * CAMERA.clearZoom : base, world.shake);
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
    const isClearView = screen === SCREEN.CLEAR || (screen === SCREEN.SHOT && shotCard);
    ctx.save();
    applyCameraTo(ctx, now);
    paintScene(ctx, world, cam);
    ctx.restore();

    ctx.save();
    applyCameraTo(ctx, now);
    paintGlow(ctx, world, cam);
    paintDarkness(ctx, world, cam, isClearView);
    ctx.restore();

    // Screen-space overlays.
    ctx.setTransform(s, 0, 0, s, ox, oy);
    if (screen === SCREEN.TITLE) {
      paintTitle(ctx, (performance.now() - screenStart) / 1000, true);
    } else if (fromTitle && screen === SCREEN.PLAY) {
      // The title's last embers dissolve as the maze appears beneath.
      const t = (performance.now() - fadeSince) / 1000;
      paintTitle(ctx, t, false, Math.max(0, 1 - t / TITLE.fadeInSec));
      if (t * 1000 >= TITLE.fadeInSec * 1000) fromTitle = false;
    } else if (screen === SCREEN.PAUSED) {
      paintPaused(ctx, world);
    } else if (screen === SCREEN.CLEAR) {
      const t = (performance.now() - screenStart) / 1000;
      const flood = Math.max(0, 1 - t * 1000 / CLEAR_FLOOD_MS);
      ctx.fillStyle = `rgba(255,255,255,${0.5 * flood})`;
      ctx.fillRect(0, 0, VIEW.W, VIEW.H);
      if (t * 1000 > CLEAR_FLOOD_MS * 0.25) paintLevelClear(ctx, world, world.levelStats);
    } else if (screen === SCREEN.SHOT && shotCard) {
      paintLevelClear(ctx, world, world.levelStats);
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
    shotCard = view.card === true;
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

  /**
   * `?prove=N` plays level N end to end under the real rules (the same autopilot the shots use)
   * and reports the outcome, so a script can prove every level is completable and the gate opens.
   */
  function runProve(level) {
    world.reset();
    world.startLevel(level);
    const limit = 420000; // up to ~117 real minutes of game time, far beyond any level
    for (let i = 0; i < limit; i += 1) {
      const events = world.step(STEP, autopilot(world));
      if (events & EV.DEAD) break;
      if (events & EV.CLEAR) break;
    }
    window.__proveResult = {
      state: world.clearT >= 0 ? 'clear' : world.dying ? 'dead' : 'stuck',
      level,
      keys: `${world.keysHeld}/${world.keysTotal}`,
      gate: world.gate.open ? 'open' : 'locked',
      oil: Math.round(world.oil),
      time: Number(world.time.toFixed(1)),
    };
    announce(`prove: level ${level} -> ${window.__proveResult.state}`);
  }

  if (shotName) {
    runShot(shotName);
    return;
  }

  const proveLevel = params.get('prove');
  if (proveLevel !== null) {
    runProve(Number.parseInt(proveLevel, 10) || 1);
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