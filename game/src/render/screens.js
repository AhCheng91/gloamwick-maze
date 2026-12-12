// The four cards of the run: the title, the pause veil, the level-clear results with the score
// breakdown, and the run summary on death. Cards live in a glassy panel over the frozen world,
// drawn in screen space; the world behind them stays visible (the clear card holds the whole
// revealed maze behind it).
import { CARD, FONT_MONO, FONT_TITLE, PAL, TITLE, VIEW } from '../config.js';
import { formatTime } from './hud.js';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** The glassy dark panel a card sits on; returns its top-left corner. */
function cardPanel(ctx, w, h, dark) {
  const x = (VIEW.W - w) / 2;
  const y = (VIEW.H - h) / 2;
  roundRect(ctx, x, y, w, h, 16);
  ctx.fillStyle = dark ? 'rgba(8,7,15,0.92)' : 'rgba(13,11,24,0.88)';
  ctx.fill();
  ctx.strokeStyle = PAL.hudBorder;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = PAL.wallEdge;
  ctx.globalAlpha = 0.5;
  ctx.fillRect(x + 3, y + 3, w - 6, 1.5);
  ctx.globalAlpha = 1;
  return { x, y };
}

function text(ctx, str, x, y, size, color, align, font) {
  ctx.font = `${size}px ${font ?? FONT_TITLE}`;
  ctx.textAlign = align ?? 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function labelValue(ctx, label, value, x, y, valueColor) {
  text(ctx, label, CARD.blockX, y, 20, PAL.textMuted, 'left', FONT_MONO);
  text(ctx, value, CARD.valueX, y, 26, valueColor ?? PAL.text, 'right', FONT_MONO);
}

/**
 * Title card: the name in a strong serif, a thin rule, a subtitle, and "press any key".
 * `alpha` (0..1) lets main.js dissolve the title into the lit maze after a fresh run.
 */
export function paintTitle(ctx, t, showsPrompt, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const g = ctx.createLinearGradient(0, VIEW.H * TITLE.far, 0, VIEW.H);
  g.addColorStop(0, '#0d0a1e');
  g.addColorStop(1, '#08070f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.W, VIEW.H);
  // Slow drip of embers above the name.
  ctx.fillStyle = PAL.key;
  for (let i = 0; i < 12; i += 1) {
    const h = i * 0.61;
    const x = VIEW.W / 2 - 360 + (h % 1) * 720;
    ctx.globalAlpha = alpha * 0.4 * (0.5 + 0.5 * Math.abs(Math.sin(t * 2 + i)));
    const y = (t * 26 + (h % 1) * 520 + 120) % (VIEW.H * 0.4);
    const s = 1 + (h % 1) * 2;
    ctx.fillRect(x, y, s, s + 4);
  }
  ctx.globalAlpha = alpha;
  text(ctx, 'GLOAMWICK', VIEW.W / 2, VIEW.H * TITLE.close + 34, TITLE.titleSize, PAL.text, 'center', FONT_TITLE);
  ctx.strokeStyle = PAL.gold;
  ctx.globalAlpha = 0.7 * alpha;
  ctx.beginPath();
  ctx.moveTo(VIEW.W / 2 - 220, VIEW.H * TITLE.close + 62);
  ctx.lineTo(VIEW.W / 2 + 220, VIEW.H * TITLE.close + 62);
  ctx.stroke();
  ctx.globalAlpha = alpha;
  text(ctx, 'A one-lantern crawl through a buried city', VIEW.W / 2, VIEW.H * TITLE.close + 108, TITLE.subtitleSize, PAL.textMuted, 'center', FONT_MONO);
  if (showsPrompt) {
    text(ctx, '— press any key —', VIEW.W / 2, VIEW.H * TITLE.far + 90, 24, PAL.gold, 'center', FONT_TITLE);
  }
  ctx.restore();
}

/** Pause veil: darken the frozen frame and say what it is. */
export function paintPaused(ctx, _world) {
  ctx.fillStyle = 'rgba(8,7,15,0.62)';
  ctx.fillRect(0, 0, VIEW.W, VIEW.H);
  const { y } = cardPanel(ctx, 460, 200, true);
  text(ctx, 'PAUSED', VIEW.W / 2, y + 76, 44, PAL.text, 'center', FONT_TITLE);
  text(ctx, 'the dark waits.  ESC to resume.', VIEW.W / 2, y + 132, 20, PAL.textMuted, 'center', FONT_MONO);
}

/** Level-clear results: the maze stays revealed behind it. */
export function paintLevelClear(ctx, world, stats) {
  const s = stats;
  const { y } = cardPanel(ctx, CARD.w, CARD.h, true);
  text(ctx, `LEVEL ${s.level} CLEAR`, VIEW.W / 2, y + 66, CARD.titleSize, PAL.gate, 'center', FONT_TITLE);
  let ry = y + 118;
  labelValue(ctx, 'LEVEL TIME', formatTime(s.time), CARD.blockX, ry, PAL.text);
  ry += CARD.lineH;
  labelValue(ctx, 'STEPS', String(s.steps), CARD.blockX, ry, PAL.text);
  ry += CARD.lineH;
  labelValue(ctx, 'KEYS', `${s.keys} of ${world.keysTotal}`, CARD.blockX, ry, PAL.key);
  ry += CARD.lineH;
  labelValue(ctx, 'OIL LEFT', `${s.oil}`, CARD.blockX, ry, PAL.oil);
  ry += CARD.lineH;
  labelValue(ctx, 'FLARES', String(s.flares), CARD.blockX, ry, PAL.flare);
  ry += CARD.lineH;
  labelValue(ctx, 'TIME BONUS', `+${s.timeBonus}`, CARD.blockX, ry, PAL.textMuted);
  ry += CARD.lineH + 6;
  ctx.strokeStyle = PAL.hudBorder;
  ctx.globalAlpha = 0.6;
  ctx.beginPath();
  ctx.moveTo(CARD.blockX - 16, ry);
  ctx.lineTo(CARD.valueX + 16, ry);
  ctx.stroke();
  ctx.globalAlpha = 1;
  text(ctx, `SCORE ${s.score}`, VIEW.W / 2, ry + 72, CARD.scoreSize, PAL.text, 'center', FONT_TITLE);
  text(ctx, 'any key — on to the next level', VIEW.W / 2, y + CARD.promptY, 19, PAL.textMuted, 'center', FONT_MONO);
}

/** Run summary on death: total time, steps, levels cleared, score and the restart prompt. */
export function paintRunSummary(ctx, world, runScore, best) {
  const { y } = cardPanel(ctx, 560, 330, true);
  text(ctx, 'THE DARK FOUND YOU', VIEW.W / 2, y + 70, 40, PAL.strike, 'center', FONT_TITLE);
  let ry = y + 116;
  text(ctx, `LEVEL ${world.level}`, VIEW.W / 2, ry, 20, PAL.textMuted, 'center', FONT_MONO);
  ry += 36;
  text(ctx, `time ${formatTime(world.runTime)}     steps ${world.runSteps}     levels ${world.levelsCleared}`, VIEW.W / 2, ry, 22, PAL.text, 'center', FONT_MONO);
  ry += 52;
  text(ctx, `SCORE ${Math.round(runScore)}`, VIEW.W / 2, ry, 44, PAL.text, 'center', FONT_TITLE);
  ry += 58;
  text(ctx, `best ${best}`, VIEW.W / 2, ry, 20, PAL.textMuted, 'center', FONT_MONO);
  text(ctx, 'press R or click to light a new lantern', VIEW.W / 2, y + 300, 18, PAL.gold, 'center', FONT_MONO);
}