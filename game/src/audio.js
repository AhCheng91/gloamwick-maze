// Every sound in GLOAMWICK, synthesised from scratch with WebAudio: a few master buses
// (music/ambience, effects) through one gentle master gain. Nothing loads a file; the
// context is created lazily on the first user gesture and stays silent until then, and
// M toggles the whole thing. Each sound is a small function of time and of the world.
import { AUDIO, OIL, TILE } from './config.js';

let ac = null;
let master = null;
let sfxBus = null;
let ambBus = null;
let muted = false;
let started = false;

// Re-entrant piece of state for the continuous sounds: their oscillator/noise nodes and
// when they last fired, so note triggers are owned by audio.js and the world stays clean.
const hum = { osc: null, gain: null };
const humTarget = { on: false, freq: 0 };
const heart = { limiter: 0 };
const step = { dist: 0, lastX: 0, lastY: 0 };

function now() {
  return ac.currentTime;
}

/** Create the context and buses on first user gesture; safe to call whenever. */
export function startAudio() {
  if (started) return;
  try {
    ac = new (window.AudioContext ?? window.webkitAudioContext)();
  } catch {
    return; // very old browsers: the game runs silently
  }
  ac.resume?.();
  master = ac.createGain();
  master.gain.value = muted ? 0 : AUDIO.masterGain;
  master.connect(ac.destination);
  sfxBus = ac.createGain();
  sfxBus.gain.value = AUDIO.sfxGain;
  sfxBus.connect(master);
  ambBus = ac.createGain();
  ambBus.gain.value = AUDIO.ambGain;
  ambBus.connect(master);
  started = true;
}

export function setMuted(m) {
  muted = m;
  if (ac && master) master.gain.setTargetAtTime(muted ? 0 : AUDIO.masterGain, now(), 0.02);
}

export function isMuted() {
  return muted;
}

/** A short envelope that ramps to peak then decays; returns at ~0 after `dur`. */
function env(gain, peak, attack, dur) {
  const t = now();
  gain.setValueAtTime(0.0001, t);
  gain.exponentialRampToValueAtTime(Math.max(peak, 0.0001), t + attack);
  gain.exponentialRampToValueAtTime(0.0001, t + dur);
  gain.setValueAtTime(0.0001, t + dur + 0.02);
}

function noiseBuffer(seconds, random) {
  const buf = ac.createBuffer(1, Math.max(1, Math.ceil(ac.sampleRate * seconds)), ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = (random ? Math.random() * 2 - 1 : 0);
  return buf;
}

let cachedNoise = null;
function whiteNoise() {
  if (!cachedNoise) cachedNoise = noiseBuffer(0.5, true);
  return cachedNoise;
}

/** Band-passed noise burst: the footstep's click and the flare's hiss start from here. */
function noiseDrum(peak, dur, freq, q, pan) {
  const src = ac.createBufferSource();
  src.buffer = whiteNoise();
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = q;
  const g = ac.createGain();
  env(g.gain, peak, 0.006, dur);
  const panner = ac.createStereoPanner();
  panner.pan.value = pan;
  src.connect(filter).connect(g).connect(panner).connect(sfxBus);
  src.start(now());
  src.stop(now() + dur + 0.05);
}

/** A sine (plus a touch of a lower partial) that slides from one pitch to another. */
function tone(freq0, freq1, dur, peak, pan, shape = 'sine') {
  const osc = ac.createOscillator();
  osc.type = shape;
  osc.frequency.setValueAtTime(freq0, now());
  osc.frequency.exponentialRampToValueAtTime(Math.max(freq1, 1), now() + dur);
  const g = ac.createGain();
  env(g.gain, peak, 0.02, dur);
  if (pan === undefined) {
    osc.connect(g).connect(sfxBus);
  } else {
    const panner = ac.createStereoPanner();
    panner.pan.value = pan;
    osc.connect(g).connect(panner).connect(sfxBus);
  }
  osc.start(now());
  osc.stop(now() + dur + 0.05);
}

// ---- one-shots: each exists for the moment it is called ----

/** Footstep: a tiny bandpassed click, panned by walking direction. */
export function footstep(world, sprinting) {
  if (!started) return;
  // The pan is the lateral side of the direction of travel.
  const sp = Math.hypot(world.player.vx, world.player.vy);
  const pan = sp > 1 ? Math.max(-1, Math.min(1, world.player.vx / sp)) : 0;
  const big = sprinting ? 1.2 : 1;
  const dur = sprinting ? 0.045 : 0.06;
  noiseDrum(0.5 * big, dur, 640, 1.6, pan);
  tone(210, 120, dur, 0.12 * big, pan, 'triangle');
}

/** The lantern: a low warm hum whose pitch sinks with the oil. Held, not retriggered. */
export function lanternHum(world) {
  if (!started) return;
  const frac = Math.max(0, Math.min(1, world.oil / OIL.max));
  const freq = AUDIO.hum.empty + (AUDIO.hum.full - AUDIO.hum.empty) * frac;
  if (!hum.osc) {
    hum.osc = ac.createOscillator();
    hum.osc.type = 'sine';
    hum.osc.frequency.value = freq;
    hum.gain = ac.createGain();
    hum.gain.gain.value = 0.0001;
    hum.osc.connect(hum.gain).connect(ambBus);
    hum.osc.start();
    humTarget.on = true;
    humTarget.freq = freq;
  }
  const t = now();
  hum.osc.frequency.setTargetAtTime(freq, t, 0.2);
  const targetGain = world.dying ? 0.16 : humTarget.on ? 0.9 : 0;
  hum.gain.gain.setTargetAtTime(targetGain, t, 0.3);
}

/** The heartbeat under a quarter of a tank: two low thumps, syncopated. */
export function heartbeat(world, dt) {
  if (!started || world.oil > OIL.lowWarn) return;
  const frac = Math.max(0, 1 - world.oil / OIL.lowWarn);
  heart.limiter -= dt;
  const period = 1 / (AUDIO.heartStart + (AUDIO.heartEnd - AUDIO.heartStart) * frac);
  if (heart.limiter > 0) return;
  heart.limiter = period;
  tone(66, 46, 0.16, 0.5, 0, 'sine');
  tone(50, 36, 0.2, 0.32, 0, 'sine');
}

/** Bell chime on a rune key. */
export function keyBell() {
  if (!started) return;
  tone(880, 880, 0.5, 0.28, 0, 'triangle');
  tone(1320, 1310, 0.42, 0.14, 0, 'sine');
  tone(2200, 2200, 0.3, 0.06, 0, 'sine');
}

/** Soft pickup pluck for oil flasks. */
export function flaskPickup() {
  if (!started) return;
  tone(520, 780, 0.18, 0.2, 0, 'triangle');
}

/** A rising shimmer when the lamplighter wanders within a few cells of the gate. */
export function gateShimmer(intensity) {
  if (!started) return;
  tone(600, 900, 0.3, 0.06 + intensity * 0.12, 0, 'sine');
}

/** The gate opens: a bright chime and a rising shimmer of sparks. */
export function gateOpen() {
  if (!started) return;
  tone(523, 1046, 0.6, 0.22, 0, 'triangle');
  tone(784, 1568, 0.75, 0.14, 0, 'triangle');
  tone(1568, 3136, 0.9, 0.07, 0, 'sine');
}

/** A flare is thrown: the hiss of the fuse while it flies. */
export function flareHiss() {
  if (!started) return;
  noiseDrum(0.3, 0.6, 2200, 5, 0);
}

/** A flare lands: a soft pop and a little ring. */
export function flarePop() {
  if (!started) return;
  tone(300, 120, 0.18, 0.5, 0, 'sine');
  tone(180, 90, 0.3, 0.3, 0, 'sine');
  noiseDrum(0.25, 0.12, 900, 2, 0);
}

/** A shade strikes: a dull thud and a descending tone. */
export function shadeThud() {
  if (!started) return;
  tone(150, 60, 0.4, 0.6, 0, 'sine');
  tone(220, 90, 0.5, 0.3, 0, 'sawtooth');
  noiseDrum(0.2, 0.15, 300, 1.5, 0);
}

/** Level clear: a swelling major-ish interpolation. */
export function levelSwell() {
  if (!started) return;
  tone(392, 392, 0.9, 0.22, 0, 'triangle');
  tone(494, 494, 0.9, 0.18, 0, 'triangle');
  tone(587, 587, 0.95, 0.18, 0, 'triangle');
  tone(784, 784, 1.05, 0.12, 0, 'sine');
}

/** Player caught: the dark swallows the lantern. */
export function caughtTone() {
  if (!started) return;
  tone(440, 60, 2.2, 0.5, 0, 'sine');
  tone(330, 40, 2.4, 0.3, 0, 'sawtooth');
}

export function stopEverything() {
  if (ac) ac.close?.();
  ac = null;
  started = false;
  hum.osc = null;
  hum.gain = null;
}

export default {
  start: startAudio,
  setMuted,
  footstep,
  lanternHum,
  heartbeat,
  keyBell,
  flaskPickup,
  gateShimmer,
  gateOpen,
  flareHiss,
  flarePop,
  shadeThud,
  levelSwell,
  caughtTone,
};