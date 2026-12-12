// GLOAMWICK tuning: every number and colour of the game lives here, so balance and palette
// changes never touch logic. Distances in pixels unless a name says "cells"; one cell is TILE px.
export const VIEW = { W: 1280, H: 720 };
export const STEP = 1 / 60; // fixed simulation step, seconds
export const TILE = 48; // px per maze tile (a corridor cell or a wall block)
export const WALL_H = 20; // px a wall rises toward the screen top (2.5D extrusion)

export const PAL = {
  void: '#08070f',
  floor: '#171129',
  grout: '#251c3d',
  crack: '#0d0918',
  moss: '#23324a',
  wallTop: '#3a2f57',
  wallSide: '#211a35',
  wallEdge: '#6b57a0',
  wallRune: '#8a6fd0',
  dark: '#05040c',
  lightCore: '#ffd9a0',
  lightMid: '#ff8a2b',
  gate: '#46e6d8',
  key: '#ffd166',
  danger: '#c06bff',
  strike: '#ff3d7f',
  cloak: '#f4e9d8',
  hood: '#241d33',
  gold: '#d8c284',
  hudGlass: '#0d0b18',
  hudBorder: '#3a2f5c',
  oil: '#ffb347',
  oilLow: '#ff5340',
  flare: '#ff9a3d',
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
  drainPerSec: 0.5,
  flaskAmount: 30,
  lowWarn: 25,
};

export const LIGHT = {
  rMaxCells: 5.5, // lantern radius at full oil
  rMinCells: 1.2, // at empty oil
  flickerCalm: 0.035, // flicker amplitude at full oil
  flickerWorst: 0.17, // at empty oil
  ambientDark: 0.94, // darkness alpha far from the lantern
  revealDark: 0.22, // darkness alpha on the level-clear reveal
  flareCells: 4,
};

export const KEYS = { early: 2, fromLevel: 3, late: 3 }; // 2 keys on levels 1-2, 3 after

export const FLARE = {
  startCount: 3,
  burnSec: 7,
  stunSec: 4,
  flySpeed: 560, // px/s
  maxCells: 6, // throw range
  pickupChance: 0.5, // a bonus flare appears on about half the levels
};

export const SHADE = {
  maxCount: 5,
  firstLevel: 2, // no shades on level 1
  patrolCells: 1.1, // cells/s while drifting
  chaseCells: 2.1, // cells/s when the lantern is close
  chaseRangeCells: 7,
  contactOil: 18,
  knockback: 340, // px/s imparted to the player
  minSpawnCells: 8, // from the player start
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
};

/** Grid side length in cells for a level: 11, 13, 15, 17, 19, 21, then stays 21. */
export function levelCells(level) {
  return Math.min(MAZE.baseCells + (level - 1) * MAZE.growPerLevel, MAZE.maxCells);
}

/** Rune keys a level demands. */
export function levelKeys(level) {
  return level < KEYS.fromLevel ? KEYS.early : KEYS.late;
}

/** Shades patrolling a level: none on level 1, then one more each level up to the cap. */
export function levelShades(level) {
  return Math.min(Math.max(level - SHADE.firstLevel + 1 - 1, 0), SHADE.maxCount);
}
