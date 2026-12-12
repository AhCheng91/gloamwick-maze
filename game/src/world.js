// The run's rules and state. One world object holds everything: the current maze, the player,
// oil, keys, the gate, flasks, flares, shades, explored tiles for the minimap, timers and score.
// stepWorld advances it by one fixed step from a control intent ({ mx, my, sprint, throwTarget })
// and returns a bitmask of events so main.js can announce and switch screens. No rendering here.
import {
  FLARE, HINT, LIGHT, OIL, PLAYER, SCORE, SHADE, TILE, levelFlasks, levelKeys, levelPar, levelShades,
} from './config.js';
import { generateMaze, isSolid } from './maze.js';
import { createRng } from './rng.js';
import { createShade, stepShade } from './shades.js';

export const EV = {
  NONE: 0,
  KEY: 1,
  FLASK: 2,
  FLARE_CAST: 4,
  FLARE_PICKUP: 8,
  STRIKE: 16,
  GATE_OPEN: 32,
  CLEAR: 64,
  DEAD: 128,
  FLARE_LAND: 256,
};

const DYING_SEC = 1.5; // the dark closing in before the run summary
const STRIKE_FLASH_SEC = 0.6;
const LANTERN_DIM_SEC = 0.6; // the customer-facing dim, per spec

/** Centre of a tile in world pixels. */
export function tileCenter(t) {
  return (t + 0.5) * TILE;
}

/** True when a circle at (x, y) overlaps any solid tile. */
export function circleHitsSolid(maze, x, y, r) {
  const x0 = Math.floor((x - r) / TILE);
  const x1 = Math.floor((x + r) / TILE);
  const y0 = Math.floor((y - r) / TILE);
  const y1 = Math.floor((y + r) / TILE);
  for (let ty = y0; ty <= y1; ty += 1) {
    for (let tx = x0; tx <= x1; tx += 1) {
      if (!isSolid(maze, tx, ty)) continue;
      const cx = Math.max(tx * TILE, Math.min(x, tx * TILE + TILE));
      const cy = Math.max(ty * TILE, Math.min(y, ty * TILE + TILE));
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy < r * r) return true;
    }
  }
  return false;
}

export function createWorld(seed) {
  const world = { seed: seed >>> 0 };
  world.reset = (nextSeed) => resetRun(world, nextSeed ?? world.seed);
  world.startLevel = (level) => startLevel(world, level);
  world.step = (dt, ctl) => stepWorld(world, dt, ctl);
  resetRun(world, world.seed);
  return world;
}

/** Start a fresh run at level 1. */
export function resetRun(world, seed) {
  world.seed = seed >>> 0;
  world.score = 0;
  world.runTime = 0;
  world.runSteps = 0;
  world.levelsCleared = 0;
  world.levelStats = null;
  startLevel(world, 1);
}

/** Build a level: maze, player at the start, keys in chambers, flasks in dead ends, the gate far away. */
export function startLevel(world, level) {
  const maze = generateMaze(world.seed, level);
  const rng = createRng((world.seed ^ Math.imul(level, 0x7f4a7c15) ^ 0x51ed) >>> 0);
  const dist = maze.distFromStart;
  const at = (t) => dist[t.y * maze.w + t.x];

  world.level = level;
  world.maze = maze;
  world.time = 0;
  world.steps = 0;
  world.oil = OIL.max;
  world.flares = FLARE.startCount;
  world.dying = false;
  world.deadT = 0;
  world.invuln = 0;
  world.strikeFlash = 0;
  world.lanternDim = 0;
  world.clearT = -1; // -1 while playing; counts up from the gate moment
  world.allRevealed = false;
  world.shake = 0;
  world.explored = new Uint8Array(maze.w * maze.h);
  world.flying = [];
  world.burning = [];
  world.ripples = [];
  world.hint = { text: '', at: -99 };
  world.hintQueue = [];
  world.titleFade = 0;
  world.pointer = null;
  world.ringAngle = -Math.PI / 2;

  world.player = {
    x: tileCenter(maze.start.x),
    y: tileCenter(maze.start.y),
    vx: 0,
    vy: 0,
    dir: Math.PI / 2,
    radius: PLAYER.radius,
    tileX: maze.start.x,
    tileY: maze.start.y,
  };

  // Rune keys: chamber centres first, far dead ends if chambers run out, spread greedy max-min.
  const keyTotal = levelKeys(level);
  const spots = maze.chambers.map((c) => ({ x: c.x, y: c.y }));
  const farDeadEnds = maze.deadEnds
    .filter((t) => at(t) > 0)
    .sort((a, b) => at(b) - at(a));
  for (const t of farDeadEnds) {
    if (spots.length >= maze.chambers.length + 3) break;
    if (!spots.some((s) => s.x === t.x && s.y === t.y)) spots.push(t);
  }
  const chosen = [];
  const usable = spots.filter((s) => !(s.x === maze.gate.x && s.y === maze.gate.y) && at(s) > 4);
  while (chosen.length < keyTotal && usable.length > 0) {
    let bestI = 0;
    let bestScore = -1;
    for (let i = 0; i < usable.length; i += 1) {
      const s = usable[i];
      let minD = at(s) * 0.5;
      for (const c of chosen) minD = Math.min(minD, Math.abs(s.x - c.x) + Math.abs(s.y - c.y));
      if (minD > bestScore) {
        bestScore = minD;
        bestI = i;
      }
    }
    chosen.push(usable.splice(bestI, 1)[0]);
  }
  world.keysTotal = keyTotal;
  world.keysHeld = 0;
  world.keys = chosen.map((t) => ({
    x: tileCenter(t.x),
    y: tileCenter(t.y),
    tx: t.x,
    ty: t.y,
    taken: false,
    discovered: false,
  }));

  world.gate = {
    x: tileCenter(maze.gate.x),
    y: tileCenter(maze.gate.y),
    tx: maze.gate.x,
    ty: maze.gate.y,
    open: false,
  };

  // Amber flasks wait in dead ends (never the gate's or a key's tile). They nestle in a
  // mid-band of the maze: far enough that grabbing one is a real detour, near enough that it
  // is never an epic quest, so a run can always top up without committing minutes of walking.
  const used = new Set([maze.gate.y * maze.w + maze.gate.x, ...chosen.map((t) => t.y * maze.w + t.x)]);
  const flaskCount = levelFlasks(level);
  const flaskMinCells = 7;
  const flaskMaxCells = Math.min((maze.w + maze.h) * 0.9, 34);
  world.flasks = maze.deadEnds
    .filter((t) => !used.has(t.y * maze.w + t.x)
      && at(t) > flaskMinCells && at(t) < flaskMaxCells)
    // Nearest first: the refill is a short hop, not a cross-maze pilgrimage.
    .sort((a, b) => at(a) - at(b))
    .slice(0, flaskCount)
    .map((t) => ({ x: tileCenter(t.x), y: tileCenter(t.y), taken: false }));

  // A spare flare on about half the levels, in another dead end.
  world.flarePickups = [];
  if (rng.chance(FLARE.pickupChance)) {
    const spare = maze.deadEnds.find((t) => !used.has(t.y * maze.w + t.x)
      && at(t) > 4 && !world.flasks.some((f) => f.x === tileCenter(t.x) && f.y === tileCenter(t.y)));
    if (spare) world.flarePickups.push({ x: tileCenter(spare.x), y: tileCenter(spare.y), taken: false });
  }

  // Shades spawn on far corridor tiles and patrol; none on level 1. The maze-graph depth of
  // that tile (not Euclidean) keeps them off the start corridor until the run has legs.
  world.shades = [];
  const farTiles = [];
  const enoughDepth = SHADE.minSpawnCells + level; // deeper as the maze grows
  for (let y = 1; y < maze.h - 1; y += 1) {
    for (let x = 1; x < maze.w - 1; x += 1) {
      if (!isSolid(maze, x, y) && dist[y * maze.w + x] >= enoughDepth) farTiles.push({ x, y });
    }
  }
  rng.shuffle(farTiles);
  const shadeCount = levelShades(level);
  for (let i = 0; i < shadeCount && i < farTiles.length; i += 1) {
    const t = farTiles[i];
    const rng = createRng((world.seed ^ Math.imul(level * 31 + i, 0x27d4eb2d)) >>> 0);
    world.shades.push(createShade(tileCenter(t.x), tileCenter(t.y), rng.range(0, Math.PI * 2), rng));
  }

  if (level === 1) {
    world.hint = { text: HINT.move, at: 0.25 };
    world.hintQueue = [HINT.keys];
  } else {
    setHint(world, HINT.keys);
  }
}

export function setHint(world, text) {
  if (world.hintQueue.length > 0) {
    world.hintQueue.push(text);
    return; // a queued hint is still on its timer; keep the queue order
  }
  world.hint = { text, at: world.time };
}

/**
 * A short-lived hint that is skippable: if a hint is already showing, this newest message
 * takes the slot; otherwise queue it behind the showing one and show it when that clears.
 */
export function pushHint(world, text) {
  if (world.time - world.hint.at < HINT.hintMs / 1000) {
    world.hintQueue.push(text);
  } else {
    world.hint = { text, at: world.time };
  }
}

/** Age the hint queue: when the showing hint's time is up, the next queued line slides in. */
function ageHints(world) {
  while (world.hintQueue.length > 0 && world.time - world.hint.at > HINT.hintMs / 1000) {
    world.hint = { text: world.hintQueue.shift(), at: world.time };
  }
}

/** Current lantern light radius in px: shrinks with oil, flickers worse when low, dims on strikes. */
export function lanternRadius(world) {
  const oilT = Math.max(world.oil, 0) / OIL.max;
  const base = (LIGHT.rMinCells + (LIGHT.rMaxCells - LIGHT.rMinCells) * oilT) * TILE;
  const amp = LIGHT.flickerCalm + (LIGHT.flickerWorst - LIGHT.flickerCalm) * (1 - oilT);
  const t = world.time;
  const flicker = 1 + amp * (Math.sin(t * 11.3) * 0.6 + Math.sin(t * 23.7 + 1.7) * 0.4);
  let r = base * flicker;
  if (world.lanternDim > 0) r *= 1 - 0.45 * (world.lanternDim / LANTERN_DIM_SEC);
  if (world.dying) r *= Math.max(0.04, 1 - world.deadT / DYING_SEC);
  return r;
}

/** True when a world point is lit right now: inside the lantern radius or a burning flare's. */
export function isLit(world, x, y) {
  const dx = x - world.player.x;
  const dy = y - world.player.y;
  if (dx * dx + dy * dy < lanternRadius(world) ** 2) return true;
  const fr = LIGHT.flareCells * TILE;
  return world.burning.some((f) => {
    const fx = x - f.x;
    const fy = y - f.y;
    return fx * fx + fy * fy < fr * fr;
  });
}

/** Move a circle with per-axis collision so it slides along walls; returns the mover. */
function slide(maze, body, dx, dy, radius) {
  if (dx !== 0 && !circleHitsSolid(maze, body.x + dx, body.y, radius)) body.x += dx;
  else if (dx !== 0) body.vx = 0;
  if (dy !== 0 && !circleHitsSolid(maze, body.x, body.y + dy, radius)) body.y += dy;
  else if (dy !== 0) body.vy = 0;
}

function stepPlayer(world, dt, ctl) {
  const p = world.player;
  const sprint = ctl.sprint && (ctl.mx !== 0 || ctl.my !== 0);
  p.vx += ctl.mx * PLAYER.accel * dt;
  p.vy += ctl.my * PLAYER.accel * dt;
  const damp = Math.exp(-PLAYER.friction * dt);
  p.vx *= damp;
  p.vy *= damp;
  const cap = PLAYER.maxSpeed * (sprint ? PLAYER.sprintMul : 1);
  const speed = Math.hypot(p.vx, p.vy);
  if (speed > cap) {
    p.vx = (p.vx / speed) * cap;
    p.vy = (p.vy / speed) * cap;
  }
  slide(world.maze, p, p.vx * dt, p.vy * dt, p.radius);
  if (speed > 12) p.dir = Math.atan2(p.vy, p.vx);

  const tx = Math.floor(p.x / TILE);
  const ty = Math.floor(p.y / TILE);
  if (tx !== p.tileX || ty !== p.tileY) {
    p.tileX = tx;
    p.tileY = ty;
    world.steps += 1;
    world.runSteps += 1;
  }

  // Map the corridors around the player.
  const r = PLAYER.exploreCells * TILE;
  const x0 = Math.max(0, Math.floor((p.x - r) / TILE));
  const x1 = Math.min(world.maze.w - 1, Math.floor((p.x + r) / TILE));
  const y0 = Math.max(0, Math.floor((p.y - r) / TILE));
  const y1 = Math.min(world.maze.h - 1, Math.floor((p.y + r) / TILE));
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const dx = tileCenter(x) - p.x;
      const dy = tileCenter(y) - p.y;
      if (dx * dx + dy * dy <= r * r) world.explored[y * world.maze.w + x] = 1;
    }
  }
  for (const key of world.keys) {
    if (!key.discovered && world.explored[key.ty * world.maze.w + key.tx] === 1) key.discovered = true;
  }
  return sprint;
}

function stepPickups(world) {
  const p = world.player;
  let events = 0;
  const near = (x, y) => Math.hypot(x - p.x, y - p.y) < PLAYER.pickupCells * TILE;
  for (const key of world.keys) {
    if (!key.taken && near(key.x, key.y)) {
      key.taken = true;
      key.discovered = true;
      world.keysHeld += 1;
      events |= EV.KEY;
      pushHint(world, world.keysHeld === world.keysTotal
        ? 'The gate is open — find the cyan light'
        : `${world.keysHeld} of ${world.keysTotal} rune keys`);
      if (world.keysHeld === world.keysTotal && !world.gate.open) {
        world.gate.open = true;
        world.shake = Math.max(world.shake, 0.7);
        world.ripples.push({ x: world.gate.x, y: world.gate.y, t: 0, life: 1.1, maxR: 60, alpha: 0.42 });
        events |= EV.GATE_OPEN;
      }
    }
  }
  for (const flask of world.flasks) {
    if (!flask.taken && near(flask.x, flask.y)) {
      flask.taken = true;
      world.oil = Math.min(OIL.max, world.oil + OIL.flaskAmount);
      events |= EV.FLASK;
      pushHint(world, `+${OIL.flaskAmount} oil`);
    }
  }
  for (const pickup of world.flarePickups) {
    if (!pickup.taken && near(pickup.x, pickup.y)) {
      pickup.taken = true;
      world.flares += 1;
      events |= EV.FLARE_PICKUP;
      pushHint(world, 'A spare flare');
    }
  }
  return events;
}

function stepFlares(world, dt, ctl) {
  let events = 0;
  if (ctl.throwTarget && world.flares > 0 && world.flying.length === 0) {
    world.flares -= 1;
    const dx = ctl.throwTarget.x - world.player.x;
    const dy = ctl.throwTarget.y - world.player.y;
    const d = Math.hypot(dx, dy) || 1;
    const range = Math.min(d, FLARE.maxCells * TILE);
    world.flying.push({
      x: world.player.x,
      y: world.player.y,
      tx: world.player.x + (dx / d) * range, // the landing point the arc peaks over
      ty: world.player.y + (dy / d) * range,
      left: range / FLARE.flySpeed,
    });
    events |= EV.FLARE_CAST;
    pushHint(world, 'A flare stuns the dark things');
  }
  const stillFlying = [];
  for (const f of world.flying) {
    f.left -= dt;
    if (f.left <= 0 || circleHitsSolid(world.maze, f.x, f.y, 4)) {
      const landed = { x: f.x, y: f.y, t: FLARE.burnSec, sparks: [], sparkT: 0 };
      for (let i = 0; i < FLARE.sparks.count; i += 1) {
        const a = (i / FLARE.sparks.count) * Math.PI * 2 + world.time * 1.3;
        landed.sparks.push({
          x: f.x,
          y: f.y,
          vx: Math.cos(a) * FLARE.sparks.speed * (0.6 + ((i * 7) % 10) / 10),
          vy: Math.sin(a) * FLARE.sparks.speed * (0.6 + ((i * 3) % 10) / 10) - 30,
          life: FLARE.sparks.life * (0.7 + ((i * 5) % 6) / 10),
          t: 0,
        });
      }
      world.burning.push(landed);
      world.ripples.push({ x: f.x, y: f.y, t: 0, life: 0.9, maxR: 46, alpha: 0.3 });
      events |= EV.FLARE_LAND;
      const fr = LIGHT.flareCells * TILE;
      for (const shade of world.shades) {
        if (Math.hypot(shade.x - f.x, shade.y - f.y) < fr) shade.stun = FLARE.stunSec;
      }
    } else {
      const step = FLARE.flySpeed * dt;
      const relX = f.tx - world.player.x;
      const relY = f.ty - world.player.y;
      const dirX = Math.abs(relX) > 1 ? Math.sign(relX) : 0;
      const dirY = Math.abs(relY) > 1 ? Math.sign(relY) : 0;
      f.x += dirX * step;
      f.y += dirY * step;
    }
  }
  world.flying = stillFlying;
  for (const b of world.burning) {
    b.t -= dt;
    for (const spark of b.sparks) {
      spark.t += dt;
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.vy += 130 * dt; // sparks fall a touch as they gutter
    }
    b.sparks = b.sparks.filter((s) => s.t < s.life);
  }
  world.burning = world.burning.filter((b) => b.t > 0);
  return events;
}

function stepShades(world, dt) {
  let events = 0;
  for (const shade of world.shades) {
    const strike = stepShade(world, shade, dt);
    if (strike & EV.STRIKE) {
      const p = world.player;
      if (world.invuln <= 0 && !world.dying) {
        world.oil = Math.max(0, world.oil - SHADE.contactOil);
        world.invuln = PLAYER.invulnSec;
        world.strikeFlash = STRIKE_FLASH_SEC;
        world.lanternDim = LANTERN_DIM_SEC;
        world.shake = Math.max(world.shake, 1);
        const dx = p.x - shade.x;
        const dy = p.y - shade.y;
        const d = Math.hypot(dx, dy) || 1;
        p.vx += (dx / d) * SHADE.knockback;
        p.vy += (dy / d) * SHADE.knockback;
        // Nudge the lamplighter a clear cell back along the line of the strike so the
        // knock lands and reads; sliding keeps the nudge from ever entering a wall.
        const kb = SHADE.knockbackCell * TILE;
        slide(world.maze, p, -dx / d * kb, -dy / d * kb, p.radius);
        events |= EV.STRIKE;
        pushHint(world, 'A shade drinks your oil');
      }
    } else {
      shade.strikeT = Math.max(0, shade.strikeT - dt);
    }
  }
  return events;
}

/** The point the compass ring turns toward: nearest untaken key, else the gate. */
export function compassTarget(world) {
  let best = null;
  let bestD = Infinity;
  for (const key of world.keys) {
    if (key.taken) continue;
    const d = (key.x - world.player.x) ** 2 + (key.y - world.player.y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = key;
    }
  }
  return best ?? world.gate;
}

function finishLevel(world) {
  world.allRevealed = true;
  world.explored.fill(1);
  world.clearT = 0;
  world.levelsCleared += 1;
  const par = levelPar(world.level);
  const timeBonus = Math.max(0, Math.round((par - world.time) * SCORE.bonusPerSecUnderPar));
  const score = world.keysTotal * SCORE.perKey
    + Math.round(world.oil) * SCORE.perOil
    + world.flares * SCORE.perFlare
    + timeBonus;
  world.score += score;
  world.levelStats = {
    level: world.level,
    time: world.time,
    steps: world.steps,
    keys: world.keysTotal,
    oil: Math.round(world.oil),
    flares: world.flares,
    timeBonus,
    score,
  };
}

/**
 * Advance the world one fixed step. ctl: { mx, my in -1..1, sprint, throwTarget: {x,y} | null }.
 * Returns an EV bitmask.
 */
export function stepWorld(world, dt, ctl) {
  let events = 0;
  world.time += dt;
  world.runTime += dt;
  world.invuln = Math.max(0, world.invuln - dt);
  world.strikeFlash = Math.max(0, world.strikeFlash - dt);
  world.lanternDim = Math.max(0, world.lanternDim - dt);
  world.shake = Math.max(0, world.shake - dt * 2.4);
  world.titleFade = Math.min(1, world.titleFade + dt);
  for (const rip of world.ripples) rip.t += dt;
  world.ripples = world.ripples.filter((r) => r.t < r.life);
  ageHints(world);
  if (ctl) world.pointer = ctl.pointer ?? null;

  if (world.clearT >= 0) {
    world.clearT += dt;
    return events; // frozen in the gate's light; main.js shows the card
  }

  if (world.dying) {
    world.deadT += dt;
    if (world.deadT >= DYING_SEC) events |= EV.DEAD;
    return events;
  }

  const sprinting = stepPlayer(world, dt, ctl);
  world.oil -= OIL.drainPerSec * (sprinting ? PLAYER.sprintDrainMul : 1) * dt;
  events |= stepPickups(world);
  events |= stepFlares(world, dt, ctl);
  events |= stepShades(world, dt);

  // The compass ring turns slowly toward its target.
  const target = compassTarget(world);
  const want = Math.atan2(target.y - world.player.y, target.x - world.player.x);
  let diff = want - world.ringAngle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  world.ringAngle += diff * Math.min(1, dt * 1.6);

  if (world.gate.open) {
    const d = Math.hypot(world.gate.x - world.player.x, world.gate.y - world.player.y);
    if (d < 0.6 * TILE) {
      finishLevel(world);
      events |= EV.CLEAR;
    }
  }

  if (world.oil <= 0 && !world.dying) {
    world.oil = 0;
    world.dying = true;
    world.deadT = 0;
  }
  return events;
}
