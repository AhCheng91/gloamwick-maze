// The lantern and the dark. After the maze is painted we lay a cold, translucent ambient veil
// over the visible level so the maze's shape stays readable past the lamp (floors keep ~12-18%
// brightness, walls a touch dimmer), then repaint the lantern's warm pool and each flare so the
// pool reads full-warm while the dark still feels dark. A soft vignette and a whisper of film
// grain sit on top; the level-clear moment drops the veil to a light dim and sails the card in
// (main.js paints the card itself). Around a small level the uncovered backdrop is a very dark
// textured void so the frame never looks unfinished.
import { GRAIN, LIGHT, VIEW } from '../config.js';
import { lanternRadius as lanternLightRadius } from '../world.js';
import { viewRect } from '../camera.js';
import { hash2 } from '../rng.js';

const RPM = Math.PI * 2;

/**
 * The void behind a small level: a very dark field with faint brick-grid lines, a cold bluish
 * blush and a sparse scatter of ruin specks, so the frame never reads as flat #000. Filled for
 * the visible rect only; the maze tiles overpaint it wherever they reach.
 */
export function paintVoid(ctx, cam) {
  const v = viewRect(cam);
  ctx.save();
  ctx.fillStyle = '#070614';
  ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
  // Faint grid of grave-brick lines.
  const cell = 64;
  const x0 = Math.floor(v.x0 / cell) * cell;
  const y0 = Math.floor(v.y0 / cell) * cell;
  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = x0; x <= v.x1; x += cell) {
    ctx.moveTo(x, v.y0);
    ctx.lineTo(x, v.y1);
  }
  for (let y = y0; y <= v.y1; y += cell) {
    ctx.moveTo(v.x0, y);
    ctx.lineTo(v.x1, y);
  }
  ctx.stroke();
  // A cold blush bleeding in from the void's edges.
  const g = ctx.createRadialGradient(
    (v.x0 + v.x1) / 2, (v.y0 + v.y1) / 2, Math.min(v.x1 - v.x0, v.y1 - v.y0) * 0.35,
    (v.x0 + v.x1) / 2, (v.y0 + v.y1) / 2, Math.max(v.x1 - v.x0, v.y1 - v.y0),
  );
  g.addColorStop(0, 'rgba(157,180,255,0)');
  g.addColorStop(1, 'rgba(157,180,255,0.06)');
  ctx.fillStyle = g;
  ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
  // Ruin specks: short cold dashes, deterministic per grid cell.
  for (let gx = Math.floor(v.x0 / 86); gx <= Math.floor(v.x1 / 86); gx += 1) {
    for (let gy = Math.floor(v.y0 / 86); gy <= Math.floor(v.y1 / 86); gy += 1) {
      if (hash2(gx, gy, 0xbeef) > 0.5) continue;
      const h = hash2(gx, gy, 0xbeef + 1);
      ctx.strokeStyle = `rgba(157,180,255,${0.05 + h * 0.08})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(gx * 86 + (h * 61) % 70, gy * 86 + (h * 37) % 70);
      ctx.lineTo(gx * 86 + (h * 61) % 70 + 6, gy * 86 + (h * 37) % 70 + 4);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** The darkness veil plus all light sources. `reveal` dims the whole level for the clear card. */
export function paintDarkness(ctx, world, cam, reveal) {
  const v = viewRect(cam);
  if (reveal) {
    // Level clear: soak the frame toward the cold void, but keep it clearly brighter than the
    // playing dark so the whole revealed maze stays visible behind the card.
    ctx.fillStyle = 'rgba(10,8,22,0.3)';
    ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
    return;
  }

  // A cold, weak ambient veil over the whole visible level. The maze underneath stays faintly
  // visible past the lamp: floor bases sit near 12-18% and walls a few points dimmer, so the
  // maze's shape reads beyond the lamplight while the dark still feels dark. A touch stronger
  // toward the bottom of the frame for depth.
  const ambient = ctx.createLinearGradient(v.y0, v.y0, v.y0, v.y1);
  ambient.addColorStop(0, `rgba(22,17,40,${LIGHT.ambient * 0.8})`);
  ambient.addColorStop(1, `rgba(10,8,20,${LIGHT.ambient})`);
  ctx.fillStyle = ambient;
  ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);

  // Repaint the warm pool additively: near the flame the veil is pushed back to full light, and
  // the glow grades out to the ambient dark at the pool's edge — no hard disc, no muddy grey.
  ctx.save();
  paintPool(ctx, world.player.x, world.player.y, lanternLightRadius(world), false);
  for (const f of world.burning) {
    paintPool(ctx, f.x, f.y, LIGHT.flareCells * 48, true);
  }
  ctx.restore();
}

/** An additive warm pool that lifts the veil back to full light near a source, fading out softly. */
function paintPool(ctx, cx, cy, radius, flare) {
  const r = Math.max(radius, 1);
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  if (flare) {
    g.addColorStop(0, 'rgba(255,224,160,0.85)');
    g.addColorStop(0.35, 'rgba(255,178,90,0.55)');
    g.addColorStop(0.72, 'rgba(255,140,45,0.24)');
    g.addColorStop(1, 'rgba(255,120,30,0)');
  } else {
    g.addColorStop(0, 'rgba(255,208,130,0.72)');
    g.addColorStop(0.35, 'rgba(255,168,70,0.44)');
    g.addColorStop(0.72, 'rgba(255,128,38,0.18)');
    g.addColorStop(1, 'rgba(255,110,28,0)');
  }
  ctx.fillStyle = g;
  ctx.globalCompositeOperation = 'lighter';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, RPM);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
}

/** A warm additive bloom over the player's lantern and the flares (drawn after the veil). */
export function paintGlow(ctx, world, cam) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const r = lanternLightRadius(world);
  const p = world.player;
  const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 0.9);
  g.addColorStop(0, 'rgba(255,222,160,0.5)');
  g.addColorStop(0.35, 'rgba(255,168,70,0.14)');
  g.addColorStop(1, 'rgba(255,120,30,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r * 0.9, 0, RPM);
  ctx.fill();
  for (const f of world.burning) {
    const fr = LIGHT.flareCells * 48;
    const g2 = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, fr * 0.85);
    g2.addColorStop(0, 'rgba(255,196,110,0.5)');
    g2.addColorStop(0.5, 'rgba(255,140,50,0.15)');
    g2.addColorStop(1, 'rgba(255,120,30,0)');
    ctx.fillStyle = g2;
    ctx.beginPath();
    ctx.arc(f.x, f.y, fr * 0.85, 0, RPM);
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