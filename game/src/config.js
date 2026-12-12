// GLOAMWICK tuning: every number and colour of the game lives here, so balance and palette
// changes never touch logic. Distances in pixels unless a name says "cells"; one cell is TILE px.
export const VIEW = { W: 1280, H: 720 };
export const STEP = 1 / 60; // fixed simulation step, seconds
export const TILE = 48; // px per maze tile (a corridor cell or a wall block)
export const WALL_H = 20; // px a wall rises toward the screen top (2.5D extrusion)

export const PAL = {
  void: '#08070f',
  floor: '#2a2049',
  tint: '#1c1536',
  floorLitUp: '#3b2d63',
  tintLitUp: '#4a3977',
  grout: '#251c3d',
  crack: '#0d0918',
  moss: '#23324a',
  wallTop: '#3f3361',
  wallTopLit: '#645090',
  wallSide: '#211a35',
  wallFaceLit: '#463767',
  wallSideLit: '#392b5c',
  wallEdge: '#555e94',
  wallEdgeLit: '#a88ef0',
  wallRune: '#8a6fd0',
  dark: '#05040c',
  lightCore: '#ffd9a0',
  lightMid: '#ff8a2b',
  gate: '#46e6d8',
  gateDim: '#1f6f72',
  gateEdge: '#8ffcf2',
  key: '#ffd166',
  keyEdge: '#fff3c4',
  danger: '#c06bff',
  strike: '#ff3d7f',
  cloak: '#f4e9d8',
  cloakShadow: '#cfc2ab',
  hood: '#241d33',
  gold: '#d8c284',
  hudGlass: '#0d0b18',
  hudBorder: '#3a2f5c',
  oil: '#ffb347',
  oilLow: '#ff5340',
  flare: '#ff9a3d',
  flarePoolEdge: '#ff6a1f',
  weather: '#9db4ff',
  firefly: '#ffe9b0',
  text: '#efe9f8',
  textMuted: '#9a8fc0',
  textDim: '#6d6391',
  cream: '#f4e9d8',
};

/** Fonts: Georgia/serif for titles, ui-monospace for numbers and labels. */
export const FONT_TITLE = '"Georgia", "Times New Roman", serif';
export const FONT_MONO = 'ui-monospace, "SF Mono", "Cascadia Mono", "Roboto Mono", Menlo, Consolas, monospace';
export const FONT_SANS = '"Segoe UI", system-ui, Arial, sans-serif';

/** HUD geometry: the fixed logical canvas is 1280x720. */
export const HUD = {
  panel: { x: 26, y: 22, w: 240, h: 58, r: 10 },
  levelY: 41,
  levelSize: 28,
  levelFont: FONT_TITLE,
  socketsY: 52,
  socketSize: 16,
  timeX: 1254,
  timeSize: 28,
  rowsFont: FONT_MONO,
  rowsPad: 14,
  hintText: 'Move with WASD or the arrow keys — the ring points to the nearest key',
  hintSize: 17,
  hintMs: 4200,
  hintFadeMs: 700,
  bar: { x: 30, y: 682, w: 292, h: 20, r: 6, innerPad: 3 },
  labelOil: 'OIL',
  pips: { x: 346, y: 670, size: 20, gap: 26 },
  minimap: { size: 216, x: 1280 - 216 - 26, y: 720 - 216 - 26, r: 14, font: 9, cell: 4, inset: 16 },
};

export const CARD = {
  w: 700,
  h: 440,
  titleY: 106,
  titleSize: 54,
  lineH: 32,
  blockX: 372,
  valueX: 906,
  scoreY: 318,
  scoreSize: 40,
  promptY: 418,
};

export const TITLE = {
  factor: 0.9,
  far: 1.4,
  close: 0.18,
  fadeOutSec: 0.45,
  fadeInSec: 0.4, // the title dissolves into the maze after this many seconds
  titleSize: 88,
  subtitleSize: 24,
  dripSize: 5,
};

export const GRAIN = {
  alpha: 0.05,
  size: 112,
};

export const FOOT = {
  threshold: 210,
  counter: 0.012,
  bootY: 8,
  bootSize: 10,
  dust: { xy: 4, r: 2.4, count: 40 },
  puffs: 7,
  puffY: 5,
  cavern: 0.14,
};

export const MAZE = {
  baseCells: 11, // level 1 grid, in cells
  growPerLevel: 2,
  maxCells: 21,
  braidFraction: 0.12, // share of dead ends opened into loops
  chambersMin: 3,
  chambersMax: 6,
  chamberSpan: 2, // chamber is chamberSpan x chamberSpan cells
};

export const PLAYER = {
  radius: 13,
  accel: 1500, // px/s^2
  friction: 8.5, // exponential damping per second
  maxSpeed: 178, // px/s walking
  sprintMul: 1.58,
  sprintDrainMul: 2.6, // oil drains this much faster while sprinting
  exploreCells: 2.6, // radius around the player mapped onto the minimap
  pickupCells: 0.55,
  invulnSec: 1.2, // after a shade strike
};

export const OIL = {
  max: 100,
  drainPerSec: 0.42,
  flaskAmount: 38,
  lowWarn: 25,
};

export const LIGHT = {
  rMaxCells: 5.5, // lantern radius at full oil
  rMinCells: 1.2, // at empty oil
  flickerCalm: 0.035, // flicker amplitude at full oil
  flickerWorst: 0.17, // at empty oil
  revealDark: 0.22, // darkness alpha on the level-clear reveal
  ambient: 0.5, // cold ambient veil strength everywhere (0..1); ~12-18% floors beyond the lamp
  flareCells: 4,
  poolAlpha: 0.18, // soft pool a burning flare casts
};

/** Pond ripples (footsteps, flare lands, gate opening). */
export const RIPPLE = {
  foot: { alpha: 0.14, maxR: 16, life: 0.42 },
  flare: { alpha: 0.3, maxR: 46, life: 0.9 },
  gate: { alpha: 0.42, maxR: 60, life: 1.1, count: 2 },
};

export const KEYS = { early: 2, fromLevel: 3, late: 3 }; // 2 keys on levels 1-2, 3 after

export const FLARE = {
  startCount: 3,
  burnSec: 7,
  stunSec: 4,
  flySpeed: 560, // px/s
  maxCells: 6, // throw range
  pickupChance: 0.5, // a bonus flare appears on about half the levels
  arcHeight: 62, // px the thrown flare rises above the corridor as it arcs
  sparks: { count: 9, speed: 95, life: 0.5 }, // landing sparks
};

export const SHADE = {
  maxCount: 6,
  firstLevel: 2, // no shades on level 1
  patrolCells: 1.1, // cells/s while drifting
  chaseCells: 2.1, // cells/s when the lantern is close
  chaseRangeCells: 5, // the shade drifts toward the player only then (lit range)
  contactOil: 18,
  knockback: 320, // px/s imparted to the player
  knockbackCell: 0.34, // tiles nudged back on top of the impulse
  minSpawnCells: 8, // explored depth from the player start
  repathSec: 0.25, // BFS chase route recomputed this often
};

export const AUDIO = {
  masterGain: 0.32, // gentle master level
  sfxGain: 0.9,
  ambGain: 0.5,
  strideWalk: 30, // px travelled between footsteps walking
  strideSprint: 56, // px between footsteps sprinting
  strideMin: 0.35, // speed threshold (of max) before steps count
  hum: { full: 106, empty: 60 }, // lantern hum pitch at full / empty oil
  heartStart: 0.9, // beats per second just under the low-oil warning
  heartEnd: 1.55, // as the flame gutters
};

export const HINT = {
  move: 'Move with WASD or the arrow keys',
  flare: 'Click to throw a flare',
  keys: 'Collect the rune keys',
  hintMs: 4200, // a hint stays up this long before the next queued line can show
};

export const SCORE = {
  perKey: 1000,
  perOil: 5,
  perFlare: 50,
  parBaseSec: 40, // par time = parBaseSec + parPerLevelSec * level
  parPerLevelSec: 14,
  bonusPerSecUnderPar: 10,
};

export const CAMERA = {
  followRate: 6, // 1/s exponential follow
  lookAhead: 0.28, // seconds of velocity added ahead of the player
  lookAheadMax: 90, // px
  clearZoom: 1.12,
  zoomRate: 2.2,
  shakeDecay: 3.2, // 1/s
  minFitZoom: 1.15, // smallest zoom a level may be shown at, so even a big maze fills more view
  fitCap: 3.2,     // ...and the largest, so the tiniest levels still frame and big ones scroll
};

/** Grid side length in cells for a level: 11, 13, 15, 17, 19, 21, then stays 21. */
export function levelCells(level) {
  return Math.min(MAZE.baseCells + (level - 1) * MAZE.growPerLevel, MAZE.maxCells);
}

/** Rune keys a level demands. */
export function levelKeys(level) {
  return level < KEYS.fromLevel ? KEYS.early : KEYS.late;
}

/** Shades patrolling a level: none on level 1, one on level 2, then +1 a level to the cap. */
export function levelShades(level) {
  return Math.min(Math.max(level - SHADE.firstLevel + 1, 0), SHADE.maxCount);
}

/** Oil flasks a level places in dead ends: always 3, so a low tank can always be topped. */
export function levelFlasks(level) {
  return 3;
}

/** Par time in seconds for a level; grows a touch faster than the maze, so the bonus bites. */
export function levelPar(level) {
  return SCORE.parBaseSec + SCORE.parPerLevelSec * level;
}

/**
 * The sub-View HUD row: run time, run steps and this level's going score, tucked under the
 * top-right panel at a smaller, quieter point size than the level's numbers.
 */
export const HUDSMALL = {
  timeX: 1254,
  y: 134,
  font: 19,
};
