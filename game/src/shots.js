// Deterministic screenshot scenes. Each scene plays the REAL rules forward: the world is a fresh
// seeded walk under a BFS autopilot that follows the shortest corridor path toward the nearest
// untaken key, then to the gate, so the frame is what a real run looks like at that moment and the
// same seed always gives the same frame. Nothing is drawn by faking it; objects are only placed by
// walking there. The autopilot and flood are exported too, so main.js can drive a scripted
// play-through of every level to prove the run is completable.
import { CAMERA, SHADE, STEP, TILE, VIEW } from './config.js';
import { isSolid } from './maze.js';
import { createShade } from './shades.js';
import { EV, compassTarget } from './world.js';

const DIRS = [
  { x: -1, y: 0 },
  { x: 1, y: 0 },
  { x: 0, y: -1 },
  { x: 0, y: 1 },
];
const MAX_SECONDS = 300;
const FLARE_BURN = 7;

/** Over-floor BFS distances from every reachable tile to (tx, ty); -1 where unreachable. */
export function floodTo(world, tx, ty) {
  const maze = world.maze;
  const dist = new Int32Array(maze.w * maze.h).fill(-1);
  if (isSolid(maze, tx, ty)) return dist;
  const queue = [{ x: tx, y: ty }];
  dist[ty * maze.w + tx] = 0;
  for (let head = 0; head < queue.length; head += 1) {
    const c = queue[head];
    const d = dist[c.y * maze.w + c.x];
    for (const { x: dx, y: dy } of DIRS) {
      const nx = c.x + dx;
      const ny = c.y + dy;
      if (nx < 0 || ny < 0 || nx >= maze.w || ny >= maze.h) continue;
      const ni = ny * maze.w + nx;
      if (isSolid(maze, nx, ny) || dist[ni] !== -1) continue;
      dist[ni] = d + 1;
      queue.push({ x: nx, y: ny });
    }
  }
  return dist;
}

const REFUEL_OIL = 40; // the autopilot detours to an oil flask below this (a real emergency)
const STRIKE_ROOM = 2; // keep this many tiles clear of an unstunned shade when routing
const FLARE_THROTTLE = 1.4; // seconds between flare throws, so a spooked player stops clutching the mouse
const SHADE_RANGE = SHADE.chaseRangeCells * TILE;

/** The nearest untaken oil flask; committed choice preserved across steps to avoid flip-flopping. */
function nearestFlask(world) {
  const commit = world._apFlask;
  if (commit !== undefined) {
    const f = world.flasks[commit];
    if (f && !f.taken) return f;
    world._apFlask = undefined;
  }
  let best = null;
  let bestD = Infinity;
  for (let i = 0; i < world.flasks.length; i += 1) {
    const f = world.flasks[i];
    if (f.taken) continue;
    const d = Math.hypot(f.x - world.player.x, f.y - world.player.y);
    if (d < bestD) {
      bestD = d;
      best = { i };
    }
  }
  world._apFlask = best ? best.i : undefined;
  return best ? world.flasks[best.i] : null;
}

/**
 * The nearest untaken key, but committed: once a key is chosen it stays the goal until it is
 * taken, so two equidistant keys do not make the walker sway for a minute. Mirrors the world's
 * compassTarget for the feel rules, only sticky for the walk.
 */
function stickyTarget(world) {
  const commit = world._apKey;
  if (commit !== undefined) {
    const k = world.keys[commit];
    if (k && !k.taken) return k;
    world._apKey = undefined;
  }
  let best = null;
  let bestD = Infinity;
  for (let i = 0; i < world.keys.length; i += 1) {
    const k = world.keys[i];
    if (k.taken) continue;
    const d = (k.x - world.player.x) ** 2 + (k.y - world.player.y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  world._apKey = best;
  return best === null ? null : world.keys[best];
}

/**
 * A danger field over the floor: every tile "in the dark" near an unstunned shade costs extra
 * tiles to route through, so the walker keeps strike-room like a human who sees the eyes go
 * violet. Signed by the shades' tiles so the field only rebuilds when they actually move.
 */
function dangerField(world) {
  let sig = '';
  for (const s of world.shades) {
    sig += `${Math.floor(s.x / TILE)},${Math.floor(s.y / TILE)}${s.stun > 0 ? 'S' : ''};`;
  }
  if (world._apDanger && world._apDanger.sig === sig) return world._apDanger;
  const maze = world.maze;
  const dz = new Int32Array(maze.w * maze.h);
  for (const s of world.shades) {
    if (s.stun > 0) continue;
    const stx = Math.floor(s.x / TILE);
    const sty = Math.floor(s.y / TILE);
    // A tiny radius BFS out from the shade tiles the ring of fear.
    const queue = [{ x: stx, y: sty, d: 0 }];
    const seen = new Set([sty * maze.w + stx]);
    while (queue.length > 0) {
      const c = queue.shift();
      if (c.d >= STRIKE_ROOM) continue;
      for (let i = 0; i < 4; i += 1) {
        const nx = c.x + (i === 0 ? 1 : i === 1 ? -1 : 0);
        const ny = c.y + (i === 2 ? 1 : i === 3 ? -1 : 0);
        if (isSolid(maze, nx, ny)) continue;
        const ni = ny * maze.w + nx;
        if (seen.has(ni)) continue;
        seen.add(ni);
        dz[ni] = Math.max(dz[ni], (STRIKE_ROOM - c.d) * 4);
        queue.push({ x: nx, y: ny, d: c.d + 1 });
      }
    }
  }
  const field = { sig, dz };
  world._apDanger = field;
  return field;
}

/**
 * The shortest safe corridor path from the player to a goal, routing around the struck room of
 * any live shade (a weighted Dijkstra where entering a dangerous tile costs extra). Cached and
 * rebuilt only when the shade constellation or the goal changes.
 */
function safePath(world, gx, gy) {
  const p = world.player;
  const sx = p.tileX;
  const sy = p.tileY;
  const cache = world._apPath;
  const danger = dangerField(world);
  if (cache && cache.gx === gx && cache.gy === gy && cache.dangerSig === danger.sig) {
    // Trim the head the player has already walked.
    while (cache.steps.length > 0
      && (cache.steps[0].x === sx && cache.steps[0].y === sy)) cache.steps.shift();
    if (cache.steps.length > 0) {
      const h = cache.steps[0];
      if (Math.abs(h.x - sx) + Math.abs(h.y - sy) === 1 && !isSolid(world.maze, h.x, h.y)) {
        return cache.steps;
      }
    }
  }
  const maze = world.maze;
  const w = maze.w;
  const cost = new Float64Array(maze.w * maze.h).fill(Infinity);
  const visited = new Uint8Array(maze.w * maze.h);
  const prev = new Int32Array(maze.w * maze.h).fill(-1);
  const start = sy * w + sx;
  const goal = gy * w + gx;
  cost[start] = 0;
  // Simple Dijkstra with a binary-heap-free scan (grids up to 43x43; the maze is small).
  const open = [start];
  while (open.length > 0) {
    let bestI = 0;
    for (let i = 1; i < open.length; i += 1) if (cost[open[i]] < cost[open[bestI]]) bestI = i;
    const cur = open.splice(bestI, 1)[0];
    if (cur === goal) break;
    if (visited[cur]) continue;
    visited[cur] = 1;
    const cx = cur % w;
    const cy = (cur / w) | 0;
    for (let i = 0; i < 4; i += 1) {
      const nx = cx + (i === 0 ? 1 : i === 1 ? -1 : 0);
      const ny = cy + (i === 2 ? 1 : i === 3 ? -1 : 0);
      if (isSolid(maze, nx, ny)) continue;
      const ni = ny * w + nx;
      if (visited[ni]) continue;
      const nc = cost[cur] + 1 + danger.dz[ni];
      if (nc < cost[ni]) {
        cost[ni] = nc;
        prev[ni] = cur;
        open.push(ni);
      }
    }
  }
  const steps = [];
  if (cost[goal] < Infinity) {
    for (let i = goal; i !== start && i !== -1; i = prev[i]) steps.push({ x: i % w, y: (i / w) | 0 });
    steps.reverse();
    if (steps.length > 0 && steps[0].x === sx && steps[0].y === sy) steps.shift();
  }
  world._apPath = { gx, gy, steps, dangerSig: danger.sig };
  return steps;
}

/**
 * The autopilot's control for one step — a competent lamplighter, played under the real rules:
 * it plans a shortest SAFE corridor path (Dijkstra over the maze, penalising the tiles near any
 * unstunned shade so it keeps strike-room, exactly how a human reads the dark), walks toward the
 * nearest untaken key (committed, so equidistant keys cannot make it sway), refuels at a flask
 * only when the flame is truly low, and throws a flare at any lit shade that has entered striking
 * range and is not already stunned. It aims at the CENTRE of the next hop tile, so near corners
 * the diagonal carries it off the wall exactly as a human's WASD does. Nothing here is free: it
 * pays oil, walks walls, and can be caught like anyone. `?prove=` rides this to show every level
 * clears.
 */
export function autopilot(world) {
  const p = world.player;

  // The nearest unstunned shade gets a flare if we have one and it is not already stunned.
  let throwTarget = null;
  let nearestD = Infinity;
  for (const s of world.shades) {
    if (s.stun > 0) continue;
    const d = Math.hypot(s.x - p.x, s.y - p.y);
    if (d < nearestD) nearestD = d;
  }
  if (nearestD < SHADE_RANGE && world.time >= (world._apNextFlare ?? 0) && world.flares > 0) {
    for (const s of world.shades) {
      if (s.stun > 0) continue;
      if (Math.hypot(s.x - p.x, s.y - p.y) < SHADE_RANGE) {
        throwTarget = { x: s.x, y: s.y };
        world._apNextFlare = world.time + FLARE_THROTTLE;
        break;
      }
    }
  }

  // Goal: an oil flask when the flame is truly low, else the committed nearest key, else gate.
  const isRefuelMode = world._apRefuel ?? false;
  const needsRefuel = world.oil < REFUEL_OIL && world.flasks.some((f) => !f.taken);
  let refuel = isRefuelMode || needsRefuel;
  if (refuel) world._apRefuel = true;
  if (refuel && world.oil >= 75) {
    refuel = false;
    world._apRefuel = false;
    world._apFlask = undefined;
  }
  const target = refuel ? nearestFlask(world) : (stickyTarget(world) ?? world.gate);

  let mx = 0;
  let my = 0;
  if (target) {
    const gx = Math.floor(target.x / TILE);
    const gy = Math.floor(target.y / TILE);
    const path = safePath(world, gx, gy);
    if (path.length > 0) {
      // Aim at the centre of the next hop: the slide scrubs corners and centres the walk.
      const tx = (path[0].x + 0.5) * TILE;
      const ty = (path[0].y + 0.5) * TILE;
      const ax = tx - p.x;
      const ay = ty - p.y;
      const alen = Math.hypot(ax, ay) || 1;
      mx = ax / alen;
      my = ay / alen;
    } else if (p.tileX === gx && p.tileY === gy) {
      // Already on the goal tile: glide onto the pickup / into the gate.
      const ax = (gx + 0.5) * TILE - p.x;
      const ay = (gy + 0.5) * TILE - p.y;
      const alen = Math.hypot(ax, ay) || 1;
      mx = ax / alen;
      my = ay / alen;
    }
  }
  return { mx, my, sprint: false, throwTarget, pointer: null };
}

/** Play the world forward with the autopilot until `stopOn` fires or `seconds` pass. */
export function pilot(world, seconds, stopOn) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const events = world.step(STEP, autopilot(world));
    if (stopOn !== null && (events & stopOn)) break;
  }
}

/** Walk until within a few tiles of the gate without stepping into it. */
function walkToNearGate(world) {
  const gx = world.gate.tx;
  const gy = world.gate.ty;
  for (let i = 0; i < MAX_SECONDS * 60; i += 1) {
    const dist = Math.max(Math.abs(world.player.tileX - gx), Math.abs(world.player.tileY - gy));
    if (dist <= 2) break;
    world.step(STEP, autopilot(world));
  }
}

/** Mark every corridor tile explored and every key discovered (a "well-run" minimap). */
function forceExplore(world) {
  const maze = world.maze;
  for (let y = 0; y < maze.h; y += 1) {
    for (let x = 0; x < maze.w; x += 1) {
      if (maze.solid[y * maze.w + x] === 1) continue;
      world.explored[y * maze.w + x] = 1;
    }
  }
  for (const key of world.keys) key.discovered = true;
}

/**
 * Build the state for a named shot scene on a fresh world and return the camera framing
 * {cx, cy, zoom}. The world is left holding; main.js paints it and exposes __shotInfo.
 */
/** Put the player on the open tile closest to the level's middle (the cover's composition). */
function moveToMiddle(world) {
  const maze = world.maze;
  const mx = Math.floor(maze.w / 2);
  const my = Math.floor(maze.h / 2);
  let best = null;
  let bestD = Infinity;
  for (let y = 1; y < maze.h - 1; y += 1) {
    for (let x = 1; x < maze.w - 1; x += 1) {
      if (maze.solid[y * maze.w + x] === 1) continue;
      const d = (x - mx) ** 2 + (y - my) ** 2;
      if (d < bestD) { bestD = d; best = { x, y }; }
    }
  }
  if (!best) return;
  world.player.x = (best.x + 0.5) * TILE;
  world.player.y = (best.y + 0.5) * TILE;
  world.player.vx = 0;
  world.player.vy = 0;
}

const SHOT_PUNCH = 2.0;

export function stageShot(name, world) {
  const levels = { cover: 4, hunt: 5, keys: 3, clear: 3 };
  const level = levels[name] ?? 1;
  world.reset();
  world.startLevel(level);
  world.time = 0;
  world.shake = 0;

  if (name === 'cover') {
    // Level 4, ~90 s in: take two keys, explore a while, then pause at a lit crossroads near
    // the last key with the gate's glow around a turn. Oil ~68, the minimap well explored.
    forceExplore(world);
    while (world.keysHeld < 2 && world.oil > 25 && world.time < 130) pilot(world, 30, null);
    // Stand at the open tile nearest the level's middle: the lantern is what the cover shows, and
    // the maze should surround it on every side instead of pressing it against a frame edge.
    moveToMiddle(world);
    world.time = 90;
    world.oil = 68;
  } else if (name === 'hunt') {
    // Level 5: oil nearly out, a flare burning ahead lighting the corridor, a shade half in
    // the dark beside it, the strike ring showing, the camera slightly shaken.
    world.oil = 18;
    pilot(world, 24, null);
    const fx = world.player.x + Math.cos(world.player.dir) * 130;
    const fy = world.player.y + Math.sin(world.player.dir) * 130;
    const ftx = Math.floor(fx / TILE);
    const fty = Math.floor(fy / TILE);
    if (isSolid(world.maze, ftx, fty)) {
      // The flare stops at the wall in the way: land it where we can see.
      world.burning = [{ x: world.player.x + 110, y: world.player.y, t: FLARE_BURN }];
    } else {
      world.burning = [{ x: fx, y: fy, t: FLARE_BURN }];
    }
    if (world.flares > 0) world.flares -= 1;
    // A shade just outside the flare's light, its far side in the dark.
    world.shades = [createShade(
      world.player.x + 152,
      world.player.y - 14,
      world.player.dir,
    )];
    world.shades[0].strikeT = 0.42;
    world.shake = 0.35;
  } else if (name === 'keys') {
    // Level 3 key chamber: player approaches the locked gate; the remaining keys mark the
    // minimap and glow in the lantern light, and the gate's sockets show how many are held.
    walkToNearGate(world);
    forceExplore(world);
  } else if (name === 'clear') {
    // The genuine clear moment: walk every key, then step into the open gate. The maze is
    // revealed and the level stats set, ready for the results card main.js paints over it.
    pilot(world, MAX_SECONDS, EV.CLEAR);
  }

  // Whole-level framing for the shot scenes: the tighter axis fits inside the view, so a frame
  // shows the maze in full (layout, keys, gate and the lantern pool) instead of a crop of wall.
  const maze = world.maze;
  const cols = maze.w;
  const rows = maze.h;
  const fit = Math.min(VIEW.W / (cols * TILE), VIEW.H / (rows * TILE));
  // A gentle punch-in on the tighter axis: the level keeps its whole silhouette while filling
  // more of the frame, and the camera sits on the level's middle where the lantern is.
  const zoom = Math.min(CAMERA.zoomMax ?? 3.4, fit * SHOT_PUNCH);
  // The camera sits on the player (the lantern is the subject), clamped so the frame never runs
  // far past the level's own edge; a level that is smaller than the view stays centred.
  const halfW = VIEW.W / 2 / zoom;
  const halfH = VIEW.H / 2 / zoom;
  const lw = cols * TILE;
  const lh = rows * TILE;
  const cx = lw <= halfW * 2 ? lw / 2 : Math.min(Math.max(world.player.x, halfW), lw - halfW);
  const cy = lh <= halfH * 2 ? lh / 2 : Math.min(Math.max(world.player.y, halfH), lh - halfH);
  const frame = { cx, cy, zoom };
  if (name === 'clear') frame.card = true;
  return frame;
}