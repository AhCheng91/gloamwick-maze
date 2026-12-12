// The lantern and the dark. After the maze is painted we lay a cold black veil over the whole
// level and cut a warm radial hole around the player's flame (and around any burning flare),
// squeezed to a pinprick as oil runs out. A soft vignette and a whisper of film grain sit on
// top, and the level-clear moment washes the frame white then sails the card in.
import { GRAIN, LIGHT, PAL, TILE, VIEW } from '../config.js';
import { lanternRadius as lanternLightRadius } from '../world.js';

const RPM = Math.PI * 2;

/**
 * Pull a radial gradient's stops so its bright edge tracks `radius`:
 * core white-warm, then a warm ring, then the cold dark swallows it.
 */
export function fillLightHole(ctx, cx, cy, radius, fadeAlpha) {
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(radius, 1));
  const r = Math.max(radius, 1);
  g.addColorStop(0, 'rgba(255,214,150,0.0)');
  g.addColorStop(0.34, 'rgba(255,196,110,0.14)');
  g.addColorStop(0.62, 'rgba(255,160,60,0.30)');
  g.addColorStop(0.82, 'rgba(20,12,26,0.55)');
  g.addColorStop(1, 'rgba(5,4,12,1)');
  ctx.fillStyle = g;
  ctx.globalAlpha = fadeAlpha;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, RPM);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** The darkness veil plus all light sources. `reveal` dims the hole for the level-clear card. */
export function paintDarkness(ctx, world, cam, reveal) {
  const r = lanternLightRadius(world);
  const p = world.player;
  // Shade the entire level toward the cold void.
  const fadeAlpha = reveal ? LIGHT.revealDark : 1;
  ctx.fillStyle = PAL.dark;
  ctx.globalAlpha = fadeAlpha * 0.98;
  ctx.fillRect(0, 0, VIEW.W, VIEW.H);
  ctx.globalAlpha = 1;

  if (reveal) return;
  // The lantern's hole.
  fillLightHole(ctx, p.x, p.y, r, 1);
  // Each burning flare opens a smaller, warmer hole.
  for (const f of world.burning) {
    const fr = LIGHT.flareCells * TILE;
    const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, fr);
    g.addColorStop(0, 'rgba(255,220,150,0.0)');
    g.addColorStop(0.55, 'rgba(255,170,80,0.12)');
    g.addColorStop(0.85, 'rgba(255,120,30,0.4)');
    g.addColorStop(1, 'rgba(5,4,12,1)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(f.x, f.y, fr, 0, RPM);
    ctx.fill();
  }
}

/** A warm additive bloom over the player's lantern and the flares. */
export function paintGlow(ctx, world, cam) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const r = lanternLightRadius(world);
  const p = world.player;
  const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 1.1);
  g.addColorStop(0, 'rgba(255,214,150,0.5)');
  g.addColorStop(0.4, 'rgba(255,160,60,0.14)');
  g.addColorStop(1, 'rgba(255,120,30,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r * 1.1, 0, RPM);
  ctx.fill();
  for (const f of world.burning) {
    const fr = LIGHT.flareCells * TILE;
    const g2 = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, fr * 0.9);
    g2.addColorStop(0, 'rgba(255,190,100,0.5)');
    g2.addColorStop(0.5, 'rgba(255,140,50,0.15)');
    g2.addColorStop(1, 'rgba(255,120,30,0)');
    ctx.fillStyle = g2;
    ctx.beginPath();
    ctx.arc(f.x, f.y, fr * 0.9, 0, RPM);
    ctx.fill();
  }
  ctx.restore();
}

/** Vignette: darkened corners, drawn in screen space. */
export function paintVignette(ctx) {
  const g = ctx.createRadialGradient(VIEW.W / 2, VIEW.H / 2, VIEW.H * 0.36, VIEW.W / 2, VIEW.H / 2, VIEW.H * 0.72);
  g.addColorStop(0, 'rgba(8,7,15,0)');
  g.addColorStop(1, 'rgba(8,7,15,0.5)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.W, VIEW.H);
}

/** A whisper of film grain, procedurally thrown (cheap and deterministic per frame). */
export function paintGrain(ctx, t) {
  ctx.save();
  ctx.globalAlpha = GRAIN.alpha;
  for (let i = 0; i < 40; i += 1) {
    const h = grainRand(i, t);
    ctx.fillStyle = (h >>> 0) % 2 === 0 ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.7)';
    ctx.fillRect(((h >>> 8) % VIEW.W), ((h >>> 16) % VIEW.H), 1.4, 1.4);
  }
  ctx.restore();
}

/** A touche of one-int grain: stable randoms per frame, cheap and closed. */
function grainRand(i, t) {
  let h = (7 >>> 0) ^ Math.imul(i * 11 + Math.floor(t * 30), 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h ^ Math.imul(t * 1000, 0x29a)) >>> 0;
}