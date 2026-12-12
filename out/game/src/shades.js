// Shade behaviour: how one of the dark things moves. A shade patrols the corridor network,
// and when the lantern's light reaches within a few cells AND an open line of sight lets the
// shade actually see the lamplighter, it stops drifting and stalks in along the maze graph
// (BFS away from the player, so it never walks through a wall). No state here beyond each
// shade's own { route, repath, probe } — the A* of a wanderer, kept in its head, not the world's.
import { SHADE, TILE } from './config.js';
import { isSolid, openDegree } from './maze.js';

/** True when the lamplighter and a point share a clear corridor line (BFS walks the open floor). */
export function lineOfSight(world, x, y) {
  const maze = world.maze;
  const a = Math.floor(x / TILE);
  const b = Math.floor(y / TILE);
  const p = world.player;
  const ptx = Math.floor(p.x / TILE);
  const pty = Math.floor(p.y / TILE);
  if (isSolid(maze, a, b) || isSolid(maze, ptx, pty)) return false;
  if (a === ptx && b === pty) return true;
  // Walk from the shade's tile to the player; at each step that is not the goal, the open
  // neighbour nearest the goal is strictly closer under Manhattan distance, so the walk is
  // monotone and cannot leave the corridor graph (it slides along walls like the player does).
  let cx = a;
  let cy = b;
  let guard = maze.w * maze.h;
  const visGoal = (x2, y2) => Math.abs(x2 - ptx) + Math.abs(y2 - pty);
  const hereDist = visGoal(a, b);
  while (cx !== ptx || cy !== pty) {
    let bestD = Infinity;
    let bx = cx;
    let by = cy;
    for (let i = 0; i < 4; i += 1) {
      const nx = cx + (i === 0 ? 1 : i === 1 ? -1 : 0);
      const ny = cy + (i === 2 ? 1 : i === 3 ? -1 : 0);
      if (isSolid(maze, nx, ny)) continue;
      const d = visGoal(nx, ny);
      if (d < bestD) {
        bestD = d;
        bx = nx;
        by = ny;
      }
    }
    if (bestD >= hereDist) return false; // no strictly-closer step: a wall blocks the view
    if (--guard < 0) return false;
    cx = bx;
    cy = by;
  }
  return true;
}

/** Over-floor BFS distances from the player to every tile; -1 where the dark never reaches. */
function distanceFromPlayer(world) {
  const maze = world.maze;
  const dist = new Int32Array(maze.w * maze.h).fill(-1);
  const p = world.player;
  const ptx = Math.floor(p.x / TILE);
  const pty = Math.floor(p.y / TILE);
  if (isSolid(maze, ptx, pty)) return dist;
  const queue = [{ x: ptx, y: pty }];
  dist[pty * maze.w + ptx] = 0;
  for (let head = 0; head < queue.length; head += 1) {
    const c = queue[head];
    const d = dist[c.y * maze.w + c.x];
    const tryDir = (nx, ny) => {
      if (nx < 0 || ny < 0 || nx >= maze.w || ny >= maze.h) return;
      if (isSolid(maze, nx, ny)) return;
      const ni = ny * maze.w + nx;
      if (dist[ni] !== -1) return;
      dist[ni] = d + 1;
      queue.push({ x: nx, y: ny });
    };
    tryDir(c.x + 1, c.y);
    tryDir(c.x - 1, c.y);
    tryDir(c.x, c.y + 1);
    tryDir(c.x, c.y - 1);
  }
  return dist;
}

/** Next-tile step down a distance field: the open neighbour with the smallest distance below here. */
function stepDown(dist, x, y) {
  const here = dist[y * dist.w + x];
  let best = null;
  let bestD = Infinity;
  for (let i = 0; i < 4; i += 1) {
    const nx = x + (i === 0 ? 1 : i === 1 ? -1 : 0);
    const ny = y + (i === 2 ? 1 : i === 3 ? -1 : 0);
    if (nx < 0 || ny < 0 || nx >= dist.w || ny >= dist.h) continue;
    const d = dist[ny * dist.w + nx];
    if (d < 0 || d >= here) continue;
    if (d < bestD) {
      bestD = d;
      best = { x: nx, y: ny };
    }
  }
  return best;
}

/** The shade turns toward the open neighbour that is farthest from the lamplighter. */
function preferUnexploredTurn(world, shade) {
  const maze = world.maze;
  const tx = Math.floor(shade.x / TILE);
  const ty = Math.floor(shade.y / TILE);
  const p = world.player;
  const ptx = Math.floor(p.x / TILE);
  const pty = Math.floor(p.y / TILE);
  let best = null;
  let bestScore = -1;
  for (let i = 0; i < 4; i += 1) {
    const nx = tx + (i === 0 ? 1 : i === 1 ? -1 : 0);
    const ny = ty + (i === 2 ? 1 : i === 3 ? -1 : 0);
    if (isSolid(maze, nx, ny)) continue;
    let score = 0;
    if (world.explored[ny * maze.w + nx] !== 1) score += 2; // prefer corridors the map does not know
    score += Math.abs(nx - ptx) + Math.abs(ny - pty);
    if (score > bestScore) {
      bestScore = score;
      best = Math.atan2(ny - ty, nx - tx);
    }
  }
  return best;
}

/** Seed one shade with an empty head; its route builds the first time it moves. */
export function createShade(x, y, dir, rng) {
  return {
    x,
    y,
    dir: dir ?? 0,
    stun: 0,
    strikeT: 0,
    rng: rng ?? null,
    route: null,
    target: null,
    repath: 0,
    probe: null,
  };
}

/**
 * Advance a shade one fixed step. Returns an EV bitmask (STRIKE when it touches the lamplighter).
 * Only rules live here — nothing is drawn, and world.js owns oil, health and knockback.
 */
export function stepShade(world, shade, dt) {
  const p = world.player;
  let events = 0;

  if (shade.stun > 0) {
    shade.stun -= dt;
    shade.route = null;
    shade.target = null;
    shade.probe = null;
    shade.repath = 0;
    return events;
  }

  const dist = Math.hypot(p.x - shade.x, p.y - shade.y);
  if (dist < 15 && !world.dying) {
    shade.strikeT = 0.6;
    events = 16; // EV.STRIKE
    return events;
  }

  let vx = 0;
  let vy = 0;
  const stalking = !world.dying && dist < SHADE.chaseRangeCells * TILE && lineOfSight(world, shade.x, shade.y);
  if (stalking) {
    // Stalk the lamplighter along the maze graph, one BFS hop at a time; once on the same
    // tile as the lamplighter, close the last distance straight at them.
    shade.probe = { x: p.x, y: p.y };
    shade.repath -= dt;
    const sx = Math.floor(shade.x / TILE);
    const sy = Math.floor(shade.y / TILE);
    if (sx === p.tileX && sy === p.tileY) {
      const s = SHADE.chaseCells * TILE;
      const d2 = Math.hypot(p.x - shade.x, p.y - shade.y) || 1;
      vx = ((p.x - shade.x) / d2) * s;
      vy = ((p.y - shade.y) / d2) * s;
      shade.route = null;
      shade.target = null;
    } else if (shade.repath <= 0 || !shade.route || shade.route.length === 0) {
      const field = distanceFromPlayer(world);
      field.w = world.maze.w;
      field.h = world.maze.h;
      const next = stepDown(field, sx, sy);
      shade.route = next ? [next] : [];
      shade.target = next;
      shade.repath = SHADE.repathSec;
    }
    if (shade.route && shade.route.length > 0) {
      const curTx = sx;
      const curTy = sy;
      while (shade.route.length > 0
        && Math.abs(shade.route[0].x - curTx) + Math.abs(shade.route[0].y - curTy) < 1) {
        shade.route.shift();
      }
      if (shade.route.length > 0) {
        const s = SHADE.chaseCells * TILE;
        vx = (shade.route[0].x - curTx) * s;
        vy = (shade.route[0].y - curTy) * s;
      }
    }
  } else {
    // Patrol: keep the heading; on a wall turn to the corridor the map has not seen,
    // else toward any open neighbour; near a junction, drift a little.
    shade.route = null;
    shade.target = null;
    shade.probe = null;
    shade.repath = 0;
    const probeRadius = TILE * 0.62;
    const probeX = shade.x + Math.cos(shade.dir) * probeRadius;
    const probeY = shade.y + Math.sin(shade.dir) * probeRadius;
    const blocked = isSolid(world.maze, Math.floor(probeX / TILE), Math.floor(probeY / TILE));
    if (blocked) {
      const turn = preferUnexploredTurn(world, shade);
      shade.dir = turn ?? (shade.rng ? shade.rng.range(0, Math.PI * 2) : shade.dir + Math.PI);
    } else if (shade.rng && shade.rng.chance(0.02)) {
      const tx = Math.floor(shade.x / TILE);
      const ty = Math.floor(shade.y / TILE);
      if (openDegree(world.maze, tx, ty) > 2) {
        shade.dir += shade.rng.pick([-Math.PI / 2, Math.PI / 2]);
      }
    }
    vx = Math.cos(shade.dir) * SHADE.patrolCells * TILE;
    vy = Math.sin(shade.dir) * SHADE.patrolCells * TILE;
  }

  // Face the way it is moving, so the eyes and tendrils read a direction.
  if (vx !== 0 || vy !== 0) shade.dir = Math.atan2(vy, vx);
  slide(world.maze, shade, vx * dt, vy * dt, 11);
  return events;
}

/** Slide a circle against wall tiles per axis, exactly like the player. */
function slide(maze, body, dx, dy, radius) {
  if (dx !== 0 && !circleHitsSolid(maze, body.x + dx, body.y, radius)) body.x += dx;
  if (dy !== 0 && !circleHitsSolid(maze, body.x, body.y + dy, radius)) body.y += dy;
}

/** True when a circle at (x, y) overlaps any solid tile around it. */
function circleHitsSolid(maze, x, y, r) {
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