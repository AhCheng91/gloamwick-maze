// The maze itself on screen: tinted stone floor with grout, cracks and moss, extruded walls
// whose top face catches the lantern light and whose southern face falls to shadow, fireflies
// that gather in the light, and the living things — the cloaked lamplighter with his compass
// ring, the gate, rune keys, oil flasks, flares and shades. Everything is deterministic from
// the world's clock, so a seed and a moment make exactly one frame.
import { LIGHT, PAL, PLAYER, TILE } from '../config.js';
import { hash2 } from '../rng.js';
import { lanternRadius as lanternLightRadius } from '../world.js';
import { viewRect } from '../camera.js';
import { paintVoid } from './lighting.js';

// ---- colour helpers ----

const WALL_TOP_H = 12; // the lit top face's rise above a wall tile
const WALL_FACE_H = 14; // the south face band at the bottom of the wall tile

const RGB = new Map();
function rgb(hex) {
  let v = RGB.get(hex);
  if (!v) {
    v = [
      Number.parseInt(hex.slice(1, 3), 16),
      Number.parseInt(hex.slice(3, 5), 16),
      Number.parseInt(hex.slice(5, 7), 16),
    ];
    RGB.set(hex, v);
  }
  return v;
}

/** Two hex colours blended by t (0..1) into an rgb() string. */
export function mix(hexA, hexB, t) {
  if (t <= 0) return hexA;
  if (t >= 1) return hexB;
  const a = rgb(hexA);
  const b = rgb(hexB);
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `rgb(${r},${g},${bl})`;
}

/** How bright the lantern region around the player is: 1 at the core, ~0 at the edge. */
function lanternAt(world, x, y) {
  const r = lanternLightRadius(world);
  const d = Math.hypot(x - world.player.x, y - world.player.y);
  if (r < 1) return 0;
  return Math.max(0, 1 - d / Math.max(r * 0.62, 1));
}

/** Overall light at a world point from the lantern and burning flares. */
export function lightAt(world, x, y) {
  if (world.allRevealed) return 0.8 + 0.18 * Math.sin(world.time * 0.7);
  let lit = lanternAt(world, x, y);
  const fr = LIGHT.flareCells * TILE;
  for (const f of world.burning) {
    const d = Math.hypot(x - f.x, y - f.y);
    if (d < fr) lit = Math.max(lit, 1 - d / fr);
  }
  return lit;
}

// ---- the tiled floor and walls ----

function visibleTiles(cam, maze) {
  const rect = viewRect(cam);
  return {
    x0: Math.max(0, Math.floor(rect.x0 / TILE)),
    x1: Math.min(maze.w - 1, Math.floor(rect.x1 / TILE)),
    y0: Math.max(0, Math.floor(rect.y0 / TILE)),
    y1: Math.min(maze.h - 1, Math.floor(rect.y1 / TILE)),
  };
}

function drawFloor(ctx, world, maze, tint) {
  const { x0, x1, y0, y1 } = tint;
  for (let ty = y0; ty <= y1; ty += 1) {
    for (let tx = x0; tx <= x1; tx += 1) {
      if (maze.solid[ty * maze.w + tx] === 1) continue;
      const h = hash2(tx, ty, maze.seed);
      const px = tx * TILE;
      const py = ty * TILE;
      const lit = lightAt(world, px + TILE / 2, py + TILE / 2);
      ctx.fillStyle = mix(PAL.floor, PAL.tint, h * 0.55);
      ctx.fillRect(px, py, TILE, TILE);
      // A soft lit sheen where the lantern reaches.
      ctx.fillStyle = mix(PAL.floorLitUp, PAL.tintLitUp, h * 0.6);
      ctx.globalAlpha = 0.09 + lit * 0.4;
      ctx.fillRect(px, py, TILE, TILE);
      ctx.globalAlpha = 1;
      ctx.fillStyle = PAL.grout;
      ctx.globalAlpha = 0.5;
      ctx.fillRect(px, py, 1, TILE);
      ctx.fillRect(px + TILE - 1, py, 1, TILE);
      ctx.fillRect(px, py, TILE, 1);
      ctx.fillRect(px, py + TILE - 1, TILE, 1);
      ctx.globalAlpha = 1;
      // Cracks.
      if (h < 0.07) {
        ctx.globalAlpha = 0.55;
        ctx.strokeStyle = PAL.crack;
        ctx.lineWidth = 1;
        ctx.beginPath();
        const ox = px + 4 + (h * 41) % 34;
        const oy = py + 5 + (h * 73) % 30;
        ctx.moveTo(ox, oy);
        ctx.lineTo(ox + 6, oy + 5 - h * 8);
        ctx.lineTo(ox + 12, oy + 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      // Moss dots.
      if (h > 0.93) {
        ctx.globalAlpha = 0.12 + lit * 0.35;
        ctx.fillStyle = PAL.moss;
        const ox = px + 6 + (h * 17) % 28;
        const oy = py + 8 + (h * 31) % 26;
        ctx.beginPath();
        ctx.arc(ox, oy, 2.2, 0, Math.PI * 2);
        ctx.arc(ox + 5, oy + 2, 1.6, 0, Math.PI * 2);
        ctx.arc(ox + 2, oy + 6, 1.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }
}

function drawWall(ctx, world, maze, tx, ty, lit) {
  const px = tx * TILE;
  const py = ty * TILE;
  const h = hash2(tx, ty, maze.seed ^ 0x1234);
  const northOpen = ty > 0 && maze.solid[(ty - 1) * maze.w + tx] === 0;

  // One filled mass for the whole cell: this wall body reads as solid stone, so adjacent wall
  // cells join seamlessly into corridors — no per-cell floating bars.
  ctx.fillStyle = mix('#241c3c', '#332a52', h);
  ctx.fillRect(px, py, TILE, TILE);

  const topFace = mix(PAL.wallTop, PAL.wallTopLit, Math.min(1, lit * 1.05 + 0.28));
  if (northOpen) {
    // The lit top face rises out of the tile.
    ctx.fillStyle = topFace;
    ctx.fillRect(px, py - 12, TILE, 12);
    // A thin lighter brim along the north edge.
    if (lit > 0.03) {
      ctx.globalAlpha = 0.35 + lit * 0.55;
      ctx.fillStyle = mix(PAL.wallEdge, PAL.wallEdgeLit, lit);
      ctx.fillRect(px + 1, py - 12, TILE - 2, 1.4);
      ctx.globalAlpha = 1;
    }
  } else {
    // Interior wall face away from a corridor just reads slightly dimmer so it stays solid.
    ctx.fillStyle = mix(PAL.wallTop, PAL.wallTopLit, Math.min(1, lit * 0.3));
    ctx.fillRect(px, py, TILE, WALL_TOP_H);
  }

  // The face that meets the corridor floor: darker south band so walls have weight, plus the
  // faint outline where the wall meets floor so the corridor boundary reads.
  const south = mix(PAL.wallSide, PAL.wallFaceLit, Math.min(1, lit * 0.7));
  ctx.fillStyle = south;
  ctx.fillRect(px, py, TILE, WALL_FACE_H);
  ctx.globalAlpha = lit > 0.03 ? 0.5 + lit * 0.5 : 0.3;
  ctx.strokeStyle = PAL.wallEdge;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(px, py + WALL_FACE_H);
  ctx.lineTo(px + TILE, py + WALL_FACE_H);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawMaze(ctx, world, cam, maze) {
  paintVoid(ctx, cam);
  const tint = visibleTiles(cam, maze);
  drawFloor(ctx, world, maze, tint);
  for (let ty = tint.y0; ty <= tint.y1; ty += 1) {
    for (let tx = tint.x0; tx <= tint.x1; tx += 1) {
      if (maze.solid[ty * maze.w + tx] !== 1) continue;
      drawWall(ctx, world, maze, tx, ty, lightAt(world, tx * TILE + TILE / 2, ty * TILE + TILE / 2));
    }
  }
}

/** A faint swirl of draft lines in a dead end, so a wrong turn is felt coming. */
function drawDrafts(ctx, world, maze, tint) {
  ctx.globalAlpha = 0.1;
  ctx.strokeStyle = PAL.weather;
  ctx.lineWidth = 1.2;
  for (const d of maze.deadEnds) {
    if (d.x < tint.x0 || d.x > tint.x1 || d.y < tint.y0 || d.y > tint.y1) continue;
    const h = hash2(d.x * 3, d.y * 7, maze.seed);
    if (h > 0.55) continue;
    const cx = d.x * TILE + TILE / 2;
    const cy = d.y * TILE + TILE / 2;
    const t = world.time * 1.1 + h * 8;
    ctx.globalAlpha = 0.08 + h * 0.06;
    for (let i = 0; i < 3; i += 1) {
      const a = t + i * 2.1;
      ctx.beginPath();
      ctx.arc(cx, cy, 9 + i * 4, a, a + 1.4);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

function drawFireflies(ctx, world) {
  const r = lanternLightRadius(world) * 1.15;
  const p = world.player;
  ctx.fillStyle = PAL.firefly;
  for (let i = 0; i < 7; i += 1) {
    const h = hash2(i * 51, Math.floor(world.time * 3), world.seed);
    const a = world.time * (0.4 + h * 0.5) + h * 9;
    const dist = r * (0.35 + h * 0.55);
    const x = p.x + Math.cos(a) * dist;
    const y = p.y + Math.sin(a * 1.7) * dist * 0.85;
    if (Math.hypot(x - p.x, y - p.y) > r) continue;
    ctx.globalAlpha = 0.2 + 0.4 * Math.sin(world.time * 2 + h * 90);
    ctx.beginPath();
    ctx.arc(x, y, 1.3 + h * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ---- the living things ----

function drawPlayer(ctx, world) {
  const p = world.player;
  const t = world.time;
  const bob = Math.sin(t * 3.1) * 1.4;
  const px = p.x;
  const py = p.y + bob * 0.25;
  const dir = p.dir;

  // Contact shadow.
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.ellipse(px, py + 9, PLAYER.radius * 0.95, PLAYER.radius * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // The compass ring: pale-gold arcs and tick marks, turning toward the nearest key.
  const ringR = PLAYER.radius + 13;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(world.ringAngle);
  ctx.strokeStyle = PAL.gold;
  ctx.lineWidth = 1.6;
  ctx.globalAlpha = 0.9;
  ctx.beginPath();
  ctx.arc(0, 0, ringR, -1.15, 1.15);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, ringR, Math.PI - 1.15, Math.PI + 1.15);
  ctx.stroke();
  ctx.globalAlpha = 0.45;
  for (let i = 1; i < 8; i += 1) {
    const a = (i * Math.PI) / 4;
    if (Math.abs(a) < 1.2 || Math.abs(a - Math.PI) < 1.2) continue;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * ringR, Math.sin(a) * ringR);
    ctx.lineTo(Math.cos(a) * (ringR + 3.5), Math.sin(a) * (ringR + 3.5));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(ringR - 4, 0);
  ctx.stroke();
  ctx.restore();

  // The cloaked lamplighter, facing his heading.
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(dir);
  const cloakW = PLAYER.radius * 1.85;
  const cloakL = PLAYER.radius * 2.5;
  ctx.fillStyle = PAL.cloak;
  ctx.beginPath();
  ctx.moveTo(-cloakW / 2, -3);
  ctx.quadraticCurveTo(-cloakW / 2 - 2, cloakL * 0.45, 0, cloakL * 0.8);
  ctx.quadraticCurveTo(cloakW / 2 + 2, cloakL * 0.45, cloakW / 2, -3);
  ctx.quadraticCurveTo(0, 5, -cloakW / 2, -3);
  ctx.fill();
  ctx.fillStyle = PAL.hood;
  ctx.beginPath();
  ctx.arc(0, -6, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PAL.hood;
  ctx.fillRect(-4, -6, 8, 3);
  ctx.restore();

  // The lantern bobbles at the side and draws its own bright core.
  const lx = px + Math.cos(dir - 0.9) * 15;
  const ly = py + Math.sin(dir - 0.9) * 15 + 3;
  ctx.fillStyle = '#3d3d3d';
  ctx.fillRect(px + Math.cos(dir) * 5, py + Math.sin(dir) * 5 - 12, 1.6, 13);
  const core = ctx.createRadialGradient(lx, ly, 0.5, lx, ly, 9);
  core.addColorStop(0, '#fff7e0');
  core.addColorStop(0.5, PAL.lightCore);
  core.addColorStop(1, 'rgba(255,138,43,0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(lx, ly, 9, 0, Math.PI * 2);
  ctx.fill();
}

function drawGate(ctx, world) {
  const g = world.gate;
  const x = g.x;
  const y = g.y;
  const t = world.time;
  const open = g.open || world.allRevealed;
  const breath = 1 + Math.sin(t * 2.4) * 0.05;
  const r = TILE * 0.62 * breath;
  // Floor pool of cyan light.
  const pool = ctx.createRadialGradient(x, y, 2, x, y, r * 2);
  pool.addColorStop(0, open ? 'rgba(70,230,216,0.5)' : 'rgba(31,111,114,0.28)');
  pool.addColorStop(1, 'rgba(70,230,216,0)');
  ctx.fillStyle = pool;
  ctx.beginPath();
  ctx.arc(x, y, r * 2, 0, Math.PI * 2);
  ctx.fill();
  // The portal body.
  const body = ctx.createRadialGradient(x - 16, y - 20, 2, x, y, r * 1.15);
  body.addColorStop(0, open ? 'rgba(143,252,242,0.95)' : 'rgba(14,52,56,0.92)');
  body.addColorStop(1, open ? 'rgba(70,230,216,0.5)' : 'rgba(14,52,56,0.55)');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(x, y, r * 1.1, r * 1.3, 0, 0, Math.PI * 2);
  ctx.fill();
  // Ring.
  ctx.strokeStyle = open ? PAL.gateEdge : PAL.gateDim;
  ctx.globalAlpha = open ? 0.9 : 0.5;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(x, y, r * 1.1, r * 1.3, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
  // The keyholes the lamplighter fills as keys are held.
  for (let i = 0; i < world.keysTotal; i += 1) {
    const a = -Math.PI / 2 + (i - (world.keysTotal - 1) / 2) * 0.45;
    const hx = x + Math.cos(a) * r * 0.8;
    const hy = y + Math.sin(a) * r * 0.95 + r * 0.05;
    ctx.fillStyle = open ? PAL.gate : PAL.key;
    ctx.globalAlpha = open ? 1 : (world.keysHeld > i ? 0.9 : 0.28);
    ctx.beginPath();
    ctx.arc(hx, hy, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Sparks rising when open.
  if (open) {
    ctx.fillStyle = PAL.gateEdge;
    ctx.globalAlpha = 0.75;
    for (let i = 0; i < 6; i += 1) {
      const h = hash2(i * 17, Math.floor(t * 6), 9);
      const a = t * 1.8 + h * 6;
      const hx = x + Math.cos(a) * r * 0.6;
      const hy = y - Math.sin(h * 7 + t * 3.2) * r * (1 + h * 0.8) - 10;
      ctx.fillRect(hx - 1, hy - 1, 2, 2);
    }
    ctx.globalAlpha = 1;
  }
}

function drawRuneKey(ctx, world, key) {
  const t = world.time + key.x * 0.013;
  const bobY = Math.sin(t * 2.2) * 4;
  const x = key.x;
  const y = key.y;
  ctx.globalAlpha = 0.4;
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.ellipse(x, y + 13, 7, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  // Warm glow and the thin beam upward.
  const glow = ctx.createRadialGradient(x, y + bobY - 6, 2, x, y + bobY - 6, 42);
  glow.addColorStop(0, 'rgba(255,209,102,0.5)');
  glow.addColorStop(1, 'rgba(255,209,102,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y + bobY - 6, 42, 0, Math.PI * 2);
  ctx.fill();
  const beam = ctx.createLinearGradient(0, y - 52, 0, y);
  beam.addColorStop(0, 'rgba(255,209,102,0)');
  beam.addColorStop(1, 'rgba(255,209,102,0.3)');
  ctx.fillStyle = beam;
  ctx.fillRect(x - 1.5, y - 52, 3, 52);
  // The floating amber rune.
  ctx.save();
  ctx.translate(x, y + bobY - 8);
  ctx.rotate(Math.sin(t * 1.1 + key.tx * 0.7) * 0.25);
  ctx.strokeStyle = PAL.keyEdge;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(7.2, 0);
  ctx.lineTo(0, 9);
  ctx.lineTo(-7.2, 0);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -3.5);
  ctx.lineTo(0, 3.5);
  ctx.stroke();
  ctx.restore();
}

function drawKeys(ctx, world) {
  for (const key of world.keys) {
    if (!key.taken) drawRuneKey(ctx, world, key);
  }
}

function drawFlasks(ctx, world) {
  for (const f of world.flasks) {
    if (f.taken) continue;
    const glow = ctx.createRadialGradient(f.x, f.y, 1, f.x, f.y, 24);
    glow.addColorStop(0, 'rgba(255,179,71,0.4)');
    glow.addColorStop(1, 'rgba(255,179,71,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 24, 0, Math.PI * 2);
    ctx.fill();
    // Flask: neck + body + wax cap, gently bobbing.
    ctx.fillStyle = PAL.oil;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(f.x - 1.6, f.y - 9, 3.2, 4);
    ctx.fillStyle = PAL.keyEdge;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const f of world.flarePickups) {
    if (f.taken) continue;
    ctx.strokeStyle = PAL.flare;
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = 0.8;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 4.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(f.x, f.y, 7.5, world.time * 3, world.time * 3 + 3);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

function drawBurningFlares(ctx, world) {
  for (const b of world.burning) {
    const x = b.x;
    const y = b.y;
    const fade = Math.min(1, b.t / 1.2);
    // Pool rings on the floor (ellipses read the pool's spread at eye level).
    ctx.save();
    ctx.globalAlpha = 0.5 * fade;
    ctx.strokeStyle = PAL.flarePoolEdge;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(x, y, 34, 22, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(x, y, 18, 12, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    // The flame itself.
    const fl = (9 + Math.sin(world.time * 18) * 2.5) * fade;
    const g = ctx.createRadialGradient(x, y, 1, x, y, fl * 2.2);
    g.addColorStop(0, 'rgba(255,255,230,0.95)');
    g.addColorStop(0.5, 'rgba(255,154,61,0.8)');
    g.addColorStop(1, 'rgba(255,106,31,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, fl * 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff3d6';
    ctx.beginPath();
    ctx.moveTo(x, y - fl);
    ctx.quadraticCurveTo(x + 5, y - 2, x, y + 4);
    ctx.quadraticCurveTo(x - 5, y - 2, x, y - fl);
    ctx.fill();
  }
}

function drawFlyingFlare(ctx, world) {
  for (const f of world.flying) {
    ctx.strokeStyle = PAL.flare;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.moveTo(f.x, f.y);
    ctx.lineTo(f.x - f.vx * 0.03, f.y - f.vy * 0.03);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = PAL.keyEdge;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawShades(ctx, world) {
  // Shades are only visible where light reaches; the darkness layer handles the cutoff.
  for (const shade of world.shades) {
    const x = shade.x;
    const y = shade.y;
    // Vague drifting mass, feathered by two offset radial strokes.
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const wisp = ctx.createRadialGradient(x, y, 2, x, y, 20);
    wisp.addColorStop(0, 'rgba(192,107,255,0.5)');
    wisp.addColorStop(1, 'rgba(192,107,255,0)');
    ctx.fillStyle = wisp;
    ctx.beginPath();
    ctx.arc(x, y, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PAL.danger;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.arc(x, y, 14 + i * 3.5, world.time * 1.6 + i * 1.9, world.time * 1.6 + i * 1.9 + 1.1);
      ctx.stroke();
    }
    // Two pale eyes facing the lamplighter.
    const face = Math.atan2(world.player.y - y, world.player.x - x);
    ctx.fillStyle = '#e8f6ff';
    ctx.globalAlpha = 0.85;
    for (const side of [-1, 1]) {
      const ex = x + Math.cos(face) * 5 + Math.cos(face + Math.PI / 2) * side * 4.6;
      const ey = y + Math.sin(face) * 5 + Math.sin(face + Math.PI / 2) * side * 4.6;
      ctx.beginPath();
      ctx.arc(ex, ey, 1.7, 0, Math.PI * 2);
      ctx.fill();
    }
    // The strike ring the moment they hit.
    if (shade.strikeT > 0) {
      ctx.globalAlpha = Math.min(1, shade.strikeT * 2.2);
      ctx.strokeStyle = PAL.strike;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, 20 + (1 - shade.strikeT) * 42, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawDust(ctx, world) {
  // Slow motes drifting inside the lit radius.
  const r = lanternLightRadius(world);
  if (r < 6) return;
  const p = world.player;
  ctx.fillStyle = PAL.lightCore;
  for (let i = 0; i < 26; i += 1) {
    const h = hash2(i * 13, Math.floor(world.time * 1.7), world.seed);
    const a = world.time * (0.6 + h * 0.7) + h * 20;
    const dist = r * (0.18 + h * 0.62);
    const x = p.x + Math.cos(a) * dist;
    const y = p.y + Math.sin(a * 1.3) * dist * 0.8;
    if (Math.hypot(x - p.x, y - p.y) > r * 0.8) continue;
    ctx.globalAlpha = 0.05 + h * 0.12;
    ctx.beginPath();
    ctx.arc(x, y, 1.1 + h * 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFootsteps(ctx, world) {
  // Fading puffs of dust behind a sprinting lamplighter.
  const p = world.player;
  const speed = Math.hypot(p.vx, p.vy);
  if (speed < 200) return;
  const t = world.time;
  for (let i = 0; i < 6; i += 1) {
    const h = hash2(i * 31, Math.floor(t * 12), world.seed);
    const age = (i + 1) * 0.045;
    const x = p.x - p.vx * 0.14 * (age * 4 + h);
    const y = p.y - p.vy * 0.14 * (age * 4 + h) + 5;
    const alpha = Math.max(0, 1 - age * 2.2) * 0.3;
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = PAL.cloakShadow;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(x, y, 7 + age * 9, 4 + age * 5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** Paint the maze world in world space; lighting and the HUD are layered over this. */
export function paintScene(ctx, world, cam) {
  const maze = world.maze;
  drawMaze(ctx, world, cam, maze);
  drawDrafts(ctx, world, maze, visibleTiles(cam, maze));
  drawFireflies(ctx, world);
  drawGate(ctx, world);
  drawFlasks(ctx, world);
  drawKeys(ctx, world);
  drawBurningFlares(ctx, world);
  drawFlyingFlare(ctx, world);
  drawShades(ctx, world);
  drawPlayer(ctx, world);
  drawFootsteps(ctx, world);
  drawDust(ctx, world);
}