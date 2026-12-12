// Camera: smooth follow with a look-ahead toward the player's motion, clamped to the level's
// pixel bounds, plus impact shake and a slow zoom-in on level clear. Pure state, no canvas work;
// render modules read x/y/zoom and the shake offset.
import { CAMERA, TILE, VIEW } from './config.js';

export function createCamera() {
  return { x: 0, y: 0, zoom: 1, shake: 0, t: 0 };
}

/**
 * A zoom that makes a level fill the viewport, capped so a large level still scrolls.
 * For a small level the whole thing sits inside the view even at the cap; for a large one it
 * never exceeds the cap, the follow clamps as normal and the level scrolls with the player.
 */
export function fitZoom(maze) {
  const maxFit = Math.max(VIEW.W / (maze.w * TILE), VIEW.H / (maze.h * TILE));
  return Math.min(CAMERA.fitCap, Math.max(maxFit, CAMERA.minFitZoom));
}

/** A zoom that shows the WHOLE level at once (both axes fit), for overview scenes and the card. */
export function fullFitZoom(maze) {
  return Math.min(VIEW.W / (maze.w * TILE), VIEW.H / (maze.h * TILE));
}

/** Place the camera on a point immediately (level start, respawn). */
export function snapCamera(cam, x, y) {
  cam.x = x;
  cam.y = y;
  cam.shake = 0;
}

/**
 * Follow the player. levelW/levelH are the level's pixel size; zoomTarget eases in over time;
 * shakeAmount (0..1) comes from strikes and the gate opening.
 */
export function updateCamera(cam, dt, px, py, vx, vy, levelW, levelH, zoomTarget, shakeAmount) {
  cam.t += dt;
  const lookX = Math.max(-CAMERA.lookAheadMax, Math.min(CAMERA.lookAheadMax, vx * CAMERA.lookAhead));
  const lookY = Math.max(-CAMERA.lookAheadMax, Math.min(CAMERA.lookAheadMax, vy * CAMERA.lookAhead));
  const k = 1 - Math.exp(-CAMERA.followRate * dt);
  cam.x += (px + lookX - cam.x) * k;
  cam.y += (py + lookY - cam.y) * k;
  cam.zoom += (zoomTarget - cam.zoom) * Math.min(1, CAMERA.zoomRate * dt);

  const halfW = VIEW.W / 2 / cam.zoom;
  const halfH = VIEW.H / 2 / cam.zoom;
  if (levelW >= halfW * 2) cam.x = Math.max(halfW, Math.min(levelW - halfW, cam.x));
  else cam.x = levelW / 2;
  if (levelH >= halfH * 2) cam.y = Math.max(halfH, Math.min(levelH - halfH, cam.y));
  else cam.y = levelH / 2;

  cam.shake = Math.max(cam.shake, shakeAmount);
  cam.shake *= Math.exp(-CAMERA.shakeDecay * dt);
  if (cam.shake < 0.005) cam.shake = 0;
}

/** Current shake offset in px: two detuned sines, deterministic in camera time. */
export function shakeOffset(cam) {
  const m = cam.shake * 9;
  return {
    x: m * (Math.sin(cam.t * 47.3) * 0.6 + Math.sin(cam.t * 29.1 + 1.3) * 0.4),
    y: m * (Math.sin(cam.t * 39.7 + 2.1) * 0.6 + Math.sin(cam.t * 53.9) * 0.4),
  };
}

/** Apply the camera transform to a context already scaled to logical pixels. */
export function applyCamera(ctx, cam) {
  const s = shakeOffset(cam);
  ctx.translate(VIEW.W / 2 + s.x, VIEW.H / 2 + s.y);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
}

/** Logical screen point to world point (flare aim). */
export function screenToWorld(cam, sx, sy) {
  return {
    x: (sx - VIEW.W / 2) / cam.zoom + cam.x,
    y: (sy - VIEW.H / 2) / cam.zoom + cam.y,
  };
}

/** World rectangle the camera sees (unclamped), so the scene can cull what is off screen. */
export function viewRect(cam) {
  const halfW = VIEW.W / 2 / cam.zoom;
  const halfH = VIEW.H / 2 / cam.zoom;
  return { x0: cam.x - halfW, y0: cam.y - halfH, x1: cam.x + halfW, y1: cam.y + halfH };
}
