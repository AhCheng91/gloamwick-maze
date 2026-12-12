// Maze generation and queries. A level's maze is a tile grid of (2*cells+1)^2 where odd tiles are
// corridor cells and even tiles are wall blocks: generation is a recursive backtracker over the cell
// graph, then ~12% of dead ends are braided open for loops and 3-6 small chambers are carved, so
// every level stays fully connected (and therefore solvable) by construction. All randomness comes
// from the level seed.
import { MAZE, levelCells } from './config.js';
import { createRng } from './rng.js';

const DIRS = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

export function tileIndex(maze, x, y) {
  return y * maze.w + x;
}

export function isSolid(maze, x, y) {
  if (x < 0 || y < 0 || x >= maze.w || y >= maze.h) return true;
  return maze.solid[y * maze.w + x] === 1;
}

/** Open orthogonal neighbours of a floor tile (0-4). */
export function openDegree(maze, x, y) {
  let n = 0;
  for (const d of DIRS) if (!isSolid(maze, x + d.x, y + d.y)) n += 1;
  return n;
}

/** Breadth-first distances over floor tiles from (sx, sy); -1 where unreachable. */
export function bfsDistances(maze, sx, sy) {
  const dist = new Int32Array(maze.w * maze.h).fill(-1);
  const queue = [sy * maze.w + sx];
  dist[queue[0]] = 0;
  for (let head = 0; head < queue.length; head += 1) {
    const i = queue[head];
    const x = i % maze.w;
    const y = (i / maze.w) | 0;
    for (const d of DIRS) {
      const nx = x + d.x;
      const ny = y + d.y;
      const ni = ny * maze.w + nx;
      if (!isSolid(maze, nx, ny) && dist[ni] === -1) {
        dist[ni] = dist[i] + 1;
        queue.push(ni);
      }
    }
  }
  return dist;
}

/** Shortest tile path from (sx, sy) to (gx, gy), both ends inclusive; null when unreachable. */
export function findPath(maze, sx, sy, gx, gy) {
  if (isSolid(maze, sx, sy) || isSolid(maze, gx, gy)) return null;
  const parent = new Int32Array(maze.w * maze.h).fill(-1);
  const start = sy * maze.w + sx;
  const goal = gy * maze.w + gx;
  parent[start] = start;
  const queue = [start];
  for (let head = 0; head < queue.length; head += 1) {
    const i = queue[head];
    if (i === goal) break;
    const x = i % maze.w;
    const y = (i / maze.w) | 0;
    for (const d of DIRS) {
      const nx = x + d.x;
      const ny = y + d.y;
      const ni = ny * maze.w + nx;
      if (!isSolid(maze, nx, ny) && parent[ni] === -1) {
        parent[ni] = i;
        queue.push(ni);
      }
    }
  }
  if (parent[goal] === -1) return null;
  const path = [];
  for (let i = goal; ; i = parent[i]) {
    path.push({ x: i % maze.w, y: (i / maze.w) | 0 });
    if (i === start) break;
  }
  return path.reverse();
}

/** Recursive backtracker over the cell graph, carved straight into the tile grid. */
function carveBacktracker(maze, rng) {
  const { cols, rows } = maze;
  const visited = new Uint8Array(cols * rows);
  const stack = [{ x: 0, y: 0 }];
  visited[0] = 1;
  const openTile = (cx, cy) => {
    maze.solid[(2 * cy + 1) * maze.w + (2 * cx + 1)] = 0;
  };
  openTile(0, 0);
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const options = [];
    for (const d of DIRS) {
      const nx = cur.x + d.x;
      const ny = cur.y + d.y;
      if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && visited[ny * cols + nx] === 0) options.push(d);
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const d = rng.pick(options);
    const nx = cur.x + d.x;
    const ny = cur.y + d.y;
    // The wall tile between the two cells.
    maze.solid[(2 * cur.y + 1 + d.y) * maze.w + (2 * cur.x + 1 + d.x)] = 0;
    openTile(nx, ny);
    visited[ny * cols + nx] = 1;
    stack.push({ x: nx, y: ny });
  }
}

/** Open ~12% of dead-end cells into a loop by knocking one more wall to a visited neighbour. */
function braidDeadEnds(maze, rng) {
  const { cols, rows } = maze;
  const cellOpen = (cx, cy) => maze.solid[(2 * cy + 1) * maze.w + (2 * cx + 1)] === 0;
  for (let cy = 0; cy < rows; cy += 1) {
    for (let cx = 0; cx < cols; cx += 1) {
      if (!cellOpen(cx, cy)) continue;
      const tx = 2 * cx + 1;
      const ty = 2 * cy + 1;
      if (openDegree(maze, tx, ty) !== 1) continue;
      if (!rng.chance(MAZE.braidFraction)) continue;
      const closed = DIRS.filter((d) => {
        const nx = cx + d.x;
        const ny = cy + d.y;
        return nx >= 0 && ny >= 0 && nx < cols && ny < rows && cellOpen(nx, ny)
          && maze.solid[(2 * cy + 1 + d.y) * maze.w + (2 * cx + 1 + d.x)] === 1;
      });
      if (closed.length === 0) continue;
      const d = rng.pick(closed);
      maze.solid[(2 * cy + 1 + d.y) * maze.w + (2 * cx + 1 + d.x)] = 0;
    }
  }
}

/** Carve 3-6 non-overlapping chamberSpan x chamberSpan-cell chambers into open 3x3-tile rooms. */
function carveChambers(maze, rng) {
  const { cols, rows } = maze;
  const span = MAZE.chamberSpan;
  const wanted = rng.int(MAZE.chambersMin, MAZE.chambersMax);
  const placed = [];
  let attempts = 80;
  while (placed.length < wanted && attempts > 0) {
    attempts -= 1;
    const cx = rng.int(0, cols - span);
    const cy = rng.int(0, rows - span);
    const overlaps = placed.some((p) => Math.abs(p.cx - cx) < span + 1 && Math.abs(p.cy - cy) < span + 1);
    const coversStart = cx === 0 && cy === 0;
    if (overlaps || coversStart) continue;
    placed.push({ cx, cy });
    // Open every tile of the (2*span-1)-wide tile square the cells and their inner walls form.
    for (let ty = 2 * cy + 1; ty <= 2 * (cy + span - 1) + 1; ty += 1) {
      for (let tx = 2 * cx + 1; tx <= 2 * (cx + span - 1) + 1; tx += 1) {
        maze.solid[ty * maze.w + tx] = 0;
      }
    }
    const centerTile = { x: 2 * cx + span, y: 2 * cy + span };
    const tiles = [];
    for (let ty = 2 * cy + 1; ty <= 2 * (cy + span - 1) + 1; ty += 1) {
      for (let tx = 2 * cx + 1; tx <= 2 * (cx + span - 1) + 1; tx += 1) tiles.push(ty * maze.w + tx);
    }
    maze.chambers.push({ x: centerTile.x, y: centerTile.y, tiles });
  }
}

/**
 * Generate the maze for a level from a seed. Returns the tile grid plus the landmarks the world
 * needs: start tile, gate tile (a dead end farthest from the start), chambers and dead ends.
 */
export function generateMaze(seed, level) {
  const cells = levelCells(level);
  const rng = createRng((seed ^ Math.imul(level, 0x9e3779b1)) >>> 0);
  const maze = {
    seed,
    level,
    cols: cells,
    rows: cells,
    w: 2 * cells + 1,
    h: 2 * cells + 1,
    solid: new Uint8Array((2 * cells + 1) * (2 * cells + 1)).fill(1),
    chambers: [],
    deadEnds: [],
    start: { x: 1, y: 1 },
    gate: { x: 1, y: 1 },
    distFromStart: null,
  };
  carveBacktracker(maze, rng);
  braidDeadEnds(maze, rng);
  carveChambers(maze, rng);

  const dist = bfsDistances(maze, maze.start.x, maze.start.y);
  maze.distFromStart = dist;

  for (let y = 1; y < maze.h - 1; y += 1) {
    for (let x = 1; x < maze.w - 1; x += 1) {
      if (!isSolid(maze, x, y) && openDegree(maze, x, y) === 1) maze.deadEnds.push({ x, y });
    }
  }

  // The gate sits in the reachable dead end farthest from the start, or the farthest floor tile
  // at all on the odd level with no dead ends.
  let best = maze.start;
  let bestDist = -1;
  const consider = (t) => {
    const d = dist[t.y * maze.w + t.x];
    if (d > bestDist) {
      bestDist = d;
      best = t;
    }
  };
  for (const t of maze.deadEnds) consider(t);
  if (bestDist <= 0) {
    for (let y = 0; y < maze.h; y += 1) {
      for (let x = 0; x < maze.w; x += 1) if (!isSolid(maze, x, y)) consider({ x, y });
    }
  }
  maze.gate = best;
  return maze;
}
