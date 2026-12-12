// The glassy HUD: level and key sockets top-left, the timed run top-right, the OIL bar and flare
// pips bottom-left, the minimap bottom-right, and a centre-bottom hint line that fades. The little
// compass ring around the player's feet points at the next key — the minimap's cold dark is kept
// readable by drawing only explored corridors, the gate at once and keys when discovered.
import { FONT_MONO, FONT_SANS, FONT_TITLE, HUD, LIGHT, OIL, PAL, TILE, VIEW } from '../config.js';
import { compassTarget } from '../world.js';
import { mix } from './scene.js';

/** mm:ss.d */
export function formatTime(t) {
  const d = Math.floor(t * 10) % 10;
  const s = Math.floor(t) % 60;
  const m = Math.floor(t / 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${d}`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function glassPanel(ctx, x, y, w, h, r) {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = PAL.hudGlass;
  ctx.globalAlpha = 0.82;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = PAL.hudBorder;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawTopLeft(ctx, world) {
  const p = HUD.panel;
  glassPanel(ctx, p.x, p.y, p.w, p.h, p.r);
  ctx.font = `${HUD.levelSize}px ${FONT_TITLE}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = PAL.text;
  ctx.fillText(`LEVEL ${world.level}`, p.x + 18, HUD.levelY - 28);
  // The key sockets: big filled/empty glyphs.
  const socket = (i, filled) => {
    const x = p.x + 20 + i * (HUD.socketSize + 10);
    const y = HUD.socketsY + 2;
    ctx.strokeStyle = filled ? PAL.key : PAL.hudBorder;
    ctx.lineWidth = filled ? 2.4 : 1.8;
    ctx.globalAlpha = filled ? 1 : 0.7;
    ctx.beginPath();
    // A diamond "◈"-like socket.
    ctx.moveTo(x, y);
    ctx.lineTo(x + HUD.socketSize * 0.62, y + HUD.socketSize * 0.62);
    ctx.lineTo(x, y + HUD.socketSize * 1.24);
    ctx.lineTo(x - HUD.socketSize * 0.62, y + HUD.socketSize * 0.62);
    ctx.closePath();
    ctx.stroke();
    if (filled) {
      ctx.fillStyle = PAL.key;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };
  for (let i = 0; i < world.keysTotal; i += 1) socket(i, world.keysHeld > i);
}

function drawTopRight(ctx, world) {
  ctx.font = `${24}px ${FONT_MONO}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillStyle = PAL.textMuted;
  ctx.fillText('TIME', HUD.timeX, 30);
  ctx.font = `${HUD.timeSize}px ${FONT_MONO}`;
  ctx.fillStyle = PAL.text;
  ctx.fillText(formatTime(world.time), HUD.timeX, 52);
  ctx.font = `22px ${FONT_MONO}`;
  ctx.fillStyle = PAL.textMuted;
  ctx.fillText('STEPS', HUD.timeX, 84);
  ctx.font = `${26}px ${FONT_MONO}`;
  ctx.fillStyle = PAL.text;
  ctx.fillText(String(world.steps), HUD.timeX, 102);
}

function drawOilBar(ctx, world) {
  const b = HUD.bar;
  glassPanel(ctx, b.x - 8, b.y - 8, b.w + 16, b.h + 16, 8);
  ctx.font = `17px ${FONT_MONO}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = PAL.textMuted;
  ctx.fillText(HUD.labelOil, b.x, b.y - 2);
  ctx.textAlign = 'right';
  ctx.fillStyle = PAL.text;
  ctx.fillText(`${Math.round(world.oil)}`, b.x + b.w, b.y - 2);
  // Track.
  const track = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
  track.addColorStop(0, '#241c38');
  track.addColorStop(1, '#170f28');
  roundRect(ctx, b.x, b.y, b.w, b.h, b.r);
  ctx.fillStyle = '#1a1228';
  ctx.fill();
  ctx.strokeStyle = PAL.hudBorder;
  ctx.lineWidth = 1;
  ctx.stroke();
  // Fill: amber to red under 25%.
  const frac = Math.max(0, Math.min(1, world.oil / OIL.max));
  const amber = mix(PAL.oil, PAL.oilLow, world.oil <= OIL.lowWarn ? (OIL.lowWarn - world.oil) / OIL.lowWarn : 0);
  const pulse = world.oil <= OIL.lowWarn ? 0.7 + 0.3 * Math.sin(world.time * 8) : 1;
  const fillW = Math.max(4, b.w * frac);
  roundRect(ctx, b.x, b.y, fillW, b.h, b.r);
  ctx.fillStyle = amber;
  ctx.globalAlpha = pulse;
  ctx.fill();
  ctx.globalAlpha = 1;
  // Flame icon.
  ctx.fillStyle = PAL.lightCore;
  ctx.beginPath();
  ctx.moveTo(b.x - 20, b.y + b.h * 0.2);
  ctx.quadraticCurveTo(b.x - 26, b.y + b.h * 0.75, b.x - 15, b.y + b.h * 0.9);
  ctx.quadraticCurveTo(b.x - 10, b.y + b.h * 0.75, b.x - 12, b.y + b.h * 0.3);
  ctx.quadraticCurveTo(b.x - 16, b.y + b.h * 0.5, b.x - 20, b.y + b.h * 0.2);
  ctx.fill();
}

function drawPips(ctx, world) {
  const pips = world.flares;
  const x0 = HUD.pips.x;
  const y0 = HUD.pips.y;
  ctx.font = `16px ${FONT_MONO}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = PAL.textMuted;
  ctx.fillText('FLARES', x0, y0 - 2);
  for (let i = 0; i < 3; i += 1) {
    const x = x0 + i * HUD.pips.gap;
    if (i < pips) {
      ctx.strokeStyle = PAL.flare;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.9;
    } else {
      ctx.strokeStyle = PAL.hudBorder;
      ctx.lineWidth = 1.4;
      ctx.globalAlpha = 0.6;
    }
    ctx.beginPath();
    ctx.arc(x, y0 + 18, HUD.pips.size / 2, 0, Math.PI * 2);
    ctx.stroke();
    if (i < pips) {
      ctx.fillStyle = PAL.flare;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.arc(x, y0 + 18, HUD.pips.size / 2 - 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

function drawMinimap(ctx, world) {
  const m = HUD.minimap;
  glassPanel(ctx, m.x, m.y, m.size, m.size, m.r);
  const maze = world.maze;
  const s = (m.size - m.inset * 2) / Math.max(maze.w, maze.h);
  const ox = m.x + m.inset;
  const oy = m.y + m.inset;
  // Explored corridors as thin lines.
  ctx.strokeStyle = PAL.wallEdge;
  ctx.lineWidth = 1.4;
  ctx.globalAlpha = 0.6;
  for (let ty = 0; ty < maze.h; ty += 1) {
    for (let tx = 0; tx < maze.w; tx += 1) {
      if (maze.solid[ty * maze.w + tx] === 1) continue;
      if (world.explored[ty * maze.w + tx] !== 1) continue;
      ctx.fillStyle = PAL.wallEdge;
      ctx.fillRect(ox + tx * s, oy + ty * s, s, s);
    }
  }
  ctx.globalAlpha = 1;
  // The gate: cyan from the start.
  ctx.fillStyle = PAL.gate;
  const gs = s * 2.6;
  ctx.fillRect(ox + world.gate.tx * s - gs / 2 + s / 2, oy + world.gate.ty * s - gs / 2 + s / 2, gs, gs);
  // Keys: amber once discovered.
  for (const key of world.keys) {
    if (key.taken) continue;
    if (!key.discovered && !world.allRevealed) continue;
    ctx.fillStyle = PAL.key;
    ctx.beginPath();
    ctx.arc(ox + key.tx * s + s / 2, oy + key.ty * s + s / 2, s * 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Shades in the light: magenta dots.
  ctx.fillStyle = PAL.danger;
  for (const shade of world.shades) {
    const tx = Math.floor(shade.x / TILE);
    const ty = Math.floor(shade.y / TILE);
    if (tx < 0 || ty < 0 || tx >= maze.w || ty >= maze.h) continue;
    if (world.explored[ty * maze.w + tx] !== 1) continue;
    if (Math.hypot(shade.x - world.player.x, shade.y - world.player.y) > LIGHT.rMaxCells * TILE) continue;
    ctx.beginPath();
    ctx.arc(ox + tx * s + s / 2, oy + ty * s + s / 2, s * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  // The player as a cream arrow.
  ctx.save();
  ctx.translate(ox + world.player.tileX * s + s / 2, oy + world.player.tileY * s + s / 2);
  ctx.rotate(world.player.dir + Math.PI / 2);
  ctx.fillStyle = PAL.cream;
  ctx.beginPath();
  ctx.moveTo(0, -s * 1.1);
  ctx.lineTo(s * 0.8, s * 0.9);
  ctx.lineTo(0, s * 0.35);
  ctx.lineTo(-s * 0.8, s * 0.9);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // A breath on the board.
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = PAL.wallEdge;
  ctx.fillRect(ox + 3, oy + 3, s, s);
  ctx.globalAlpha = 1;
}

/** The HUD compass: a small glass roundel, its needle toward the nearest undiscovered key. */
function drawCompass(ctx, world) {
  const target = compassTarget(world);
  const cx = VIEW.W / 2;
  const cy = 26;
  const r = 13;
  const a = Math.atan2(target.y - world.player.y, target.x - world.player.x);
  roundRect(ctx, cx - r - 4, cy - r - 4, (r + 4) * 2, (r + 4) * 2, r + 4);
  ctx.fillStyle = PAL.hudGlass;
  ctx.globalAlpha = 0.8;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = PAL.hudBorder;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = PAL.hudBorder;
  ctx.globalAlpha = 0.7;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.rotate(a);
  ctx.strokeStyle = PAL.gold;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.7);
  ctx.lineTo(0, r * 0.7);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.7);
  ctx.lineTo(3.2, -r * 0.15);
  ctx.moveTo(0, -r * 0.7);
  ctx.lineTo(-3.2, -r * 0.15);
  ctx.fillStyle = PAL.gold;
  ctx.fill();
  ctx.restore();
}

function drawHint(ctx, world) {
  const since = world.time - world.hint.at;
  if (since < 0) return;
  const total = HUD.hintMs / 1000;
  const fade = HUD.hintFadeMs / 1000;
  let a = 1;
  if (since > total - fade) a = Math.max(0, (total - since) / fade);
  ctx.font = `${HUD.hintSize}px ${FONT_SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = PAL.text;
  ctx.globalAlpha = a * 0.9;
  ctx.fillText(world.hint.text, VIEW.W / 2, 610);
  ctx.globalAlpha = 1;
}

/** Paint the HUD over the lit world (screen space; the canvas transform is already identity). */
export function paintHud(ctx, world) {
  drawTopLeft(ctx, world);
  drawTopRight(ctx, world);
  drawOilBar(ctx, world);
  drawPips(ctx, world);
  drawMinimap(ctx, world);
  drawCompass(ctx, world);
  drawHint(ctx, world);
}

export { FONT_MONO, FONT_TITLE };