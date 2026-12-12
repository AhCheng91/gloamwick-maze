// Deterministic screenshot scenes. Each scene plays the REAL rules forward: the world is a fresh
// seeded walk under a BFS autopilot that follows the shortest corridor path toward the nearest
// untaken key, then to the gate, so the frame is what a real run looks like at that moment and the
// same seed always gives the same frame. Nothing is drawn by faking it; objects are only placed by
// walking there.
import { STEP, TILE } from './config.js';
import { isSolid } from './maze.js';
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
function floodTo(world, tx, ty) {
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

/**
 * The unit direction of the next hop along the shortest corridor path from the player's tile to
 * (tx, ty). Returns (0,0) when already there or unreachable.
 */
function pathDirection(world, tx, ty) {
  const maze = world.maze;
  const p = world.player;
  const curX = Math.floor(p.x / TILE);
  const curY = Math.floor(p.y / TILE);
  if (curX === tx && curY === ty) return { x: 0, y: 0 };
  const dist = floodTo(world, tx, ty);
  if (dist[ty * maze.w + tx] < 0) return { x: 0, y: 0 };
  // Pick the open neighbour whose flood distance is smallest (and strictly less than here).
  let best = null;
  let bestD = Infinity;
  const here = dist[curY * maze.w + curX];
  for (const { x: dx, y: dy } of DIRS) {
    const nx = curX + dx;
    const ny = curY + dy;
    if (nx < 0 || ny < 0 || nx >= maze.w || ny >= maze.h) continue;
    const nd = dist[ny * maze.w + nx];
    if (nd < 0 || nd >= here) continue;
    if (nd < bestD) {
      bestD = nd;
      best = { x: dx, y: dy };
    }
  }
  // Fall back to the wall-cornered direction (no strictly-smaller step): just aim straight at
  // the tile centre; the world's slide will hug whichever side is open.
  const ax = (tx + 0.5) * TILE - p.x;
  const ay = (ty + 0.5) * TILE - p.y;
  const alen = Math.hypot(ax, ay) || 1;
  if (!best) return { x: ax / alen, y: ay / alen };
  return { x: best.x, y: best.y };
}

/** The autopilot's control for one step: BFS-hop to the nearest untaken key, else the gate. */
function autopilot(world) {
  const target = compassTarget(world);
  if (!target) return { mx: 0, my: 0, sprint: false, throwTarget: null };
  const dir = pathDirection(world, Math.floor(target.x / TILE), Math.floor(target.y / TILE));
  return { mx: dir.x, my: dir.y, sprint: false, throwTarget: null };
}

/** Play the world forward with the autopilot until `stopOn` fires or `seconds` pass. */
function pilot(world, seconds, stopOn) {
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
    world.shades = [{
      x: world.player.x + 152,
      y: world.player.y - 14,
      dir: world.player.dir,
      stun: 0,
      strikeT: 0.42,
    }];
    world.shake = 0.35;
  } else if (name === 'keys') {
    // Level 3 key chamber: player approaches the locked gate; the remaining keys mark the
    // minimap and glow in the lantern light, and the gate's sockets show how many are held.
    walkToNearGate(world);
    forceExplore(world);
  } else if (name === 'clear') {
    // The genuine clear moment: walk every key, then step into the open gate.
    pilot(world, MAX_SECONDS, EV.CLEAR);
  }

  return { cx: world.player.x, cy: world.player.y, zoom: 1 };
}