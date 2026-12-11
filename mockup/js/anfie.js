/* topper. mockup v6 — round E of the amphitheatre (E-DESIGN): the pure logic of the new Work page, with no three.js (tested in Node by
   mockup/tools/test-anfie.mjs). Angles in degrees, positions as [x, y, z] in the amphitheatre's metres (the screen at z −7.9). */

// the hat a trick comes out of: any of the n, never the one before (prev −1: none yet)
export function pickHat(prev, n = 4, rnd = Math.random) {
  if (n <= 1) return 0;
  if (prev < 0 || prev >= n) return Math.min(n - 1, Math.floor(rnd() * n));
  const k = Math.min(n - 2, Math.floor(rnd() * (n - 1)));
  return k >= prev ? k + 1 : k;
}

// yaw and pitch from a point to another, in the gallery's convention (stage3d poseOf('galeria')):
// look = pos + (sin y·cos p, sin p, −cos y·cos p) — yaw 0 faces the screen (−z), positive turns toward +x
export function aimAt(from, to) {
  const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2];
  const rad = 180 / Math.PI;
  return { yaw: Math.atan2(dx, -dz) * rad, pitch: Math.atan2(dy, Math.hypot(dx, dz)) * rad };
}

// the descent into the amphitheatre, 22 m over the stage looking straight down through the shell's opening, to eye height in the centre
// (the gallery's place). Round F (F-DESIGN «A descida»): one movement, no jumps — the height on a cubic ease-out (it starts at the dive's
// speed; its speed and its acceleration nil at the landing); the gaze straight down until the camera passes the crest (9.2 m: above it
// the island's edge would show, E2), then up on one smooth curve that passes −45° at 5 m (E2: the water's mirror out of the frame's
// centre) and reaches the screen (0°) at the landing. The short version (later entries, a work brought by the page) is the same curve's
// last part, from 5 m, played in SHORT_MS.
const CREST = 9.2, TOP = 22, FLOOR = 1.9;
export const DESCENT_MS = 2200, SHORT_FROM = 5, SHORT_MS = 800;
const yAt = u => TOP - (TOP - FLOOR) * (1 - Math.pow(1 - u, 3));                          // u: 0 → 1 over DESCENT_MS
const uAt = y => 1 - Math.cbrt(1 - (TOP - y) / (TOP - FLOOR));                             // its inverse
const U_CREST = uAt(CREST), U_5 = uAt(SHORT_FROM);
const smooth = x => x * x * (3 - 2 * x);
// the gaze: smoothstep of √w, w the way from the crest to the landing — √ puts −45° at 5 m (w ≈ 0.25), and its rate is finite at the crest
const pitchAt = u => u <= U_CREST ? -90 : -90 + 90 * smooth(Math.sqrt(Math.min(1, (u - U_CREST) / (1 - U_CREST))));
const uOf = (ms, from) => from === TOP ? Math.min(1, Math.max(0, ms / DESCENT_MS)) : U_5 + (1 - U_5) * Math.min(1, Math.max(0, ms / SHORT_MS));
export function descentAt(ms, { from = TOP } = {}) {
  const u = uOf(ms, from);
  return { pos: [0, u >= 1 ? FLOOR : yAt(u), 0], pitch: u >= 1 ? 0 : pitchAt(u) };
}
// the descent's speed (m/s, downward) at ms — for the tests, and to match the dive's speed as it passes the hat's mouth
export function descentSpeed(ms, opts = {}) {   // one-sided at the ends: at 0 ms it is the speed the descent starts with
  const T = (opts.from ?? TOP) === TOP ? DESCENT_MS : SHORT_MS, a = Math.max(0, ms - 0.5), b = Math.min(T, ms + 0.5);
  return b > a ? (descentAt(a, opts).pos[1] - descentAt(b, opts).pos[1]) / ((b - a) / 1000) : 0;
}

// Round F: the room turns with the cursor at the sides' edges — 0 at 10 % of the width from the edge, 60°/s from 2 % on (negative: left)
export function edgeTurn(x, width) {
  const d = Math.min(x, width - x) / width; if (d >= 0.10) return 0;
  const v = 60 * smooth(Math.min(1, (0.10 - d) / 0.08)); return x < width / 2 ? -v : v;
}
// round F2 (Task 1): the oval — the cursor's distance from the window's centre on a horizontal oval (half the width and half the height
// count 1): still within OVAL_IN of the way to the edge, then a smoothstep up to the edge; toward the cursor, OVAL_YAW °/s across and
// OVAL_PITCH °/s up and down (the cursor above the centre looks up); the corners keep the direction and never pass the maxima
export const OVAL_IN = 0.35, OVAL_YAW = 60, OVAL_PITCH = 30;
export function ovalTurn(x, y, w, h) {
  const dx = (x - w / 2) / (w / 2), dy = (y - h / 2) / (h / 2), r = Math.hypot(dx, dy); if (r <= OVAL_IN) return { yaw: 0, pitch: 0 };
  const k = smooth(Math.min(1, (r - OVAL_IN) / (1 - OVAL_IN))); return { yaw: OVAL_YAW * k * dx / r, pitch: -OVAL_PITCH * k * dy / r };
}
// Round F: the drag's inertia — a gesture over 30°/s keeps turning, slowing down (τ 0.35 s); nil below 2°/s or from 1.2 s on
export function fling(v0) {
  if (Math.abs(v0) < 30) return null;
  return t => { if (t >= 1.2) return 0; const v = v0 * Math.exp(-t / 0.35); return Math.abs(v) < 2 ? 0 : v; };
}
// Round F: the gaze up and down as far as straight up and straight down, never over the top
export const PITCH_MAX = 89;
export const clampPitch = p => Math.max(-PITCH_MAX, Math.min(PITCH_MAX, p));

// a wheel event → the turn it asks for. Two fingers on a touchpad come in pixels (deltaMode 0): both ways turn (round I); a classic mouse wheel comes in lines (deltaMode 1): it turns, step by step; a pinch comes with ctrlKey: the lens only
// The final review: Chrome, Edge and Safari report a mouse wheel's notch in pixels too (deltaMode 0, deltaY ±100, wheelDeltaY ∓120) — a
// notch is told from two fingers by being vertical only, large and whole (and, where the browser gives it, a multiple of 120 in
// wheelDeltaY): it turns as a line does, 12° for 100 px (three lines)
export function wheelLook(e, k = { perPx: 0.15, perLine: 4, fovPerPx: 0.05 }) {
  if (e.ctrlKey) return { dyaw: 0, dpitch: 0, dfov: (e.deltaY || 0) * k.fovPerPx };
  if (e.deltaMode === 1) return { dyaw: (e.deltaY || e.deltaX || 0) * k.perLine, dpitch: 0, dfov: 0 };
  const dy = e.deltaY || 0, notch = !e.deltaX && Math.abs(dy) >= 50 && (e.wheelDeltaY != null ? e.wheelDeltaY !== 0 && e.wheelDeltaY % 120 === 0 : Number.isInteger(dy));
  if (notch) return { dyaw: dy * k.perLine * 3 / 100, dpitch: 0, dfov: 0 };
  // round I (the owner: «Rodar em qualquer direção»): two fingers turn the room whichever way they go; along turns as across does (fingers
  // up = fingers left, the way a page's own scroll goes), and tilting is left to a drag
  // the final review: the larger axis leads — a diagonal (up-right, down-left) never cancels itself out
  const dx = e.deltaX || 0, dy2 = e.deltaY || 0;
  return { dyaw: (Math.abs(dx) >= Math.abs(dy2) ? dx : dy2) * k.perPx, dpitch: 0, dfov: 0 };
}
