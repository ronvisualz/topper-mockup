/* mockup v6.1 — the Work page's 3D stage (plan §6): a theatre seen from the stalls, in simple three.js shapes.
   Units are metres. The stage top is at y = 1, its front edge at z = 0. Review of 20 Nov: the proscenium opening is 10.5 × 6 and
   stands just in front of the screen (z −3.45), so curtains and valance frame the screen whole; the hats stay at the front edge.
   The works play on a screen hung in the air (8.4 × 4.725, centre (0, 3.9, −4)); the film is drawn as-is (no tone mapping, no tint).
   One hat per work along the front of the stage, in Brand Kit order; clicking a hat takes its work out of it.
   Tricks (each a timeline, queued): curtains 1200 ms · out of the hat 1100 ms (back into one: 400 ms) · the silk 900 ms.
   Phase C (plan §14): with «Theatre» on, the theatre baked in Blender replaces the simple house (theatre3d.js). Two framings on a
   laptop — «à porta» (the entry: curtains open, the light goes from «sala acesa» to «espetáculo», the first work comes out) and
   «no lugar» (the rest), joined by a 2 400 ms descent; the phone has one. The hats are the brand hat (≤ 3 000 triangles). */
import * as THREE from 'three';
import { clamp, lerp, fit, damp, EASE, onFrame, frameStats, setHeavy, log, isPhone } from './util.js';
import { asset, media } from './data.js';
import { loadTheatre, loadHat, paintHat } from './theatre3d.js';
import { loadAnfi } from './anfi3d.js';
import { shootingAt, skyPart, throughOculus, bandDist, NIGHT, setPanoMask } from './nightsky.js';
let anPanoSet = false;
import { pickHat, aimAt, descentAt, DESCENT_MS, SHORT_FROM, SHORT_MS, wheelLook, fling, clampPitch } from './anfie.js';
import { createCloth, smoothGrid, gridNormals } from './silkcloth.js';
import { playFilm, stopFilm, filmOf } from './film.js';
import { createFilmStrip, buildAtlas, MOUTH_IN, loadFilmFrame } from './filmstrip.js';
import { createPlayer } from './player.js';
import { createHatMagic } from './hatmagic.js';
import { createHolo } from './holo.js';

const RED = 0xe02727;
const HAT_COLOURS = [0xfbae9c, 0x81cfe3, 0xffc718, 0x2f77b1, 0xe02727, 0x2a7928];   // Brand Kit order: pink, light blue, yellow, blue, red, green
const SCREEN = { w: 8.4, h: 4.725, c: new THREE.Vector3(0, 3.9, -4) };
const ARCH = { w: 10.5, h: 6, z: -3.45 };          // the proscenium opening, from the stage top (y 1 → 7)
const ENTRY_BACK = 3;                              // the entry shot starts this many metres further back
const T_CURTAIN = 1200, T_OUT = 1100, T_IN = 400, T_SILK = 900, T_FADE = 200, T_CASE = 1400, T_CAM_BACK = 800;
const CAM = { y: 2.1, look: new THREE.Vector3(0, 3.6, -4), fov: 32, sway: { x: 0.45, y: 0.2 } };   // look y: 3.2 was decided; measured, it lifts the stage front past the seat band (see the review report) — 3.6 keeps it
// tests only: ?look=<y> tries another height for where the camera looks
const LOOK_Q = +new URLSearchParams(location.search).get('look'); if (LOOK_Q) CAM.look.y = LOOK_Q;

/* a lit-red material whose brightest point is exactly the brand red: colour = red × shade, shade ≤ 1, no tone mapping */
function redCloth({ side = THREE.FrontSide, waves = false } = {}) {
  return new THREE.ShaderMaterial({
    side, transparent: false,
    uniforms: { uRed: { value: new THREE.Color().setHex(RED, THREE.LinearSRGBColorSpace) }, uT: { value: 0 }, uAmp: { value: 0 }, uPhase: { value: 0 }, uK: { value: waves ? 1 : 0 }, uAmb: { value: 0.30 }, uFoot: { value: 0 }, uKey: { value: 1 }, uIdOn: { value: 0 }, uId: { value: new THREE.Color() },
      uCrumple: { value: 0 }, uDiag: { value: 0 }, uPullT: { value: 0 }, uPullDir: { value: new THREE.Vector3() }, uCorner: { value: new THREE.Vector2(5.25, 3.5) } },
    // C2b: the silk can be crumpled (a ball of cloth, folded unevenly towards its centre) and pulled away by one corner (each point
    // leaves later the further it is from that corner, so the cloth stretches out behind it)
    vertexShader: `uniform float uT; uniform float uAmp; uniform float uPhase; uniform float uCrumple; uniform float uDiag; uniform float uPullT; uniform vec3 uPullDir; uniform vec2 uCorner; varying vec3 vN; varying vec3 vW;
      /* C2c: the crumple from value noise in four octaves, turned at each one, plus ridged creases: folds of many sizes, no regular relief */
      float h2(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 q) { vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y) * 2.0 - 1.0; }
      float fbm(vec2 q) { float s = 0.0, a = 0.55; mat2 R = mat2(0.8, -0.6, 0.6, 0.8); for (int i = 0; i < 4; i++) { s += a * vn(q); q = R * q * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
      vec3 crm(vec2 c) { return vec3(fbm(c * 0.38 + uPhase), fbm(c * 0.55 + vec2(5.2, 1.3) - uPhase * 0.5), 1.0 - abs(fbm(c * 0.7 + vec2(3.1, 7.4) + uPhase))); }
      float crz(vec3 m) { return 1.1 * m.x + 0.55 * m.y + 0.45 * m.z; }
      void main(){ vec3 p = position; vec3 n = normal;
        ${waves ? `float a = uAmp, ky = 0.6 + 0.9 * uDiag, k2 = 1.6 * uDiag;   /* uDiag: folds running across the cloth, not down it like a curtain's */
        float w = sin(p.x * 1.4 + p.y * ky - uT * 9.0 + uPhase) * a + sin(p.x * 3.1 + p.y * k2 - uT * 13.0) * a * 0.444;
        p.z += w; float dx = cos(p.x * 1.4 + p.y * ky - uT * 9.0 + uPhase) * 1.4 * a + cos(p.x * 3.1 + p.y * k2 - uT * 13.0) * 3.1 * a * 0.444, dy = cos(p.x * 1.4 + p.y * ky - uT * 9.0 + uPhase) * ky * a + cos(p.x * 3.1 + p.y * k2 - uT * 13.0) * k2 * a * 0.444; n = normalize(vec3(-dx, -dy, 1.0));
        if (uCrumple > 0.0) { vec2 c = position.xy; vec3 m = crm(c); float f = m.x * 1.6, g = m.y * 1.6, e = 0.12;
          vec3 cr = vec3(c * vec2(0.24 + 0.12 * f, 0.09 + 0.07 * g) + vec2(0.45 * g, 0.35 * f * f), crz(m));   /* a long, uneven twist of cloth */
          float z0 = crz(m), zx = (crz(crm(c + vec2(e, 0.0))) - z0) / e, zy = (crz(crm(c + vec2(0.0, e))) - z0) / e;   /* the creases' own slope, for the light */
          p = mix(p, cr, uCrumple); n = normalize(mix(n, normalize(vec3(-zx, -zy, 0.6)), uCrumple)); }
        if (uPullT > 0.0) { float d = distance(position.xy, uCorner) / 12.6, k = clamp(uPullT * 1.6 - d * 0.6, 0.0, 1.0); p += uPullDir * k * k * (3.0 - 2.0 * k); }` : ''}
        vec4 w4 = modelMatrix * vec4(p, 1.0); vW = w4.xyz; vN = normalize(mat3(modelMatrix) * n); gl_Position = projectionMatrix * viewMatrix * w4; }`,
    fragmentShader: `uniform vec3 uRed; uniform float uK; uniform float uAmb; uniform float uFoot; uniform float uKey; uniform float uIdOn; uniform vec3 uId; varying vec3 vN; varying vec3 vW;
      void main(){ if (uIdOn > 0.5) { gl_FragColor = vec4(uId, 1.0); return; }   /* tests: an id pass with the cloth's own waves */
        vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
        float a = max(dot(n, normalize(vec3(-0.55, 0.35, 0.75))), 0.0), b = max(dot(n, normalize(vec3(0.55, 0.35, 0.75))), 0.0);
        float soft = uAmb + uKey * (0.55 * a + 0.35 * b) + uFoot * exp(-(vW.y - 1.0) / 1.1) * (0.55 + 0.45 * max(n.z, 0.0));   // curtains: ambient, two side spots, the footlights' glow at the base
        float hard = 0.06 + 1.10 * pow(a, 1.6) + 0.25 * b;                  // the silk: darker folds, the key spot catching the crests
        gl_FragColor = vec4(uRed * min(mix(soft, hard, uK), 1.0), 1.0); }`
  });
}
/* a cloth panel with vertical pleats in relief (9 pleats across, whatever its width once scaled) */
function pleated(w, h, pleats, depth, segX = 72) {
  const g = new THREE.PlaneGeometry(1, h, segX, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + 0.5; p.setZ(i, Math.sin(x * pleats * Math.PI * 2) * depth); }
  g.computeVertexNormals(); g.scale(w, 1, 1);
  return g;
}
/* a simple hat (lathe), in one mesh with vertex colours: shell (the given colour), band (black), lining (brand red) */
function hatGeometry(shellHex) {
  const V = (x, y) => new THREE.Vector2(x, y), SEG = 40, parts = [];
  const add = (geo, rgb) => { const n = geo.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set(rgb, i * 3); geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); parts.push(geo.index ? geo.toNonIndexed() : geo); };
  const sc = new THREE.Color().setHex(shellHex), shell = [sc.r, sc.g, sc.b], band = [0.03, 0.03, 0.035], red = new THREE.Color().setHex(RED);
  add(new THREE.LatheGeometry([V(0.555, 0), V(0.562, 0.5), V(0.586, 1.08), V(0.6, 1.29), V(0.585, 1.322), V(0.25, 1.331), V(0, 1.332)], SEG), shell);
  add(new THREE.LatheGeometry([V(0.53, -0.005), V(0.54, 0.6), V(0.545, 1.25), V(0.3, 1.288), V(0, 1.29)], SEG), [red.r, red.g, red.b]);
  const brim = new THREE.LatheGeometry([V(0.5, 0.018), V(0.95, 0.018), V(1.055, 0), V(1.045, -0.022), V(0.75, -0.026), V(0.5, -0.022), V(0.5, 0.018)], SEG), bp = brim.attributes.position;
  for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), z = bp.getZ(i), r = Math.hypot(x, z), phi = Math.atan2(z, x), t = clamp((r - 0.56) / 0.5); bp.setY(i, bp.getY(i) + t * t * (0.24 * Math.cos(phi) ** 2 - 0.045 * Math.sin(phi) ** 2)); }
  add(brim, shell);
  add(new THREE.LatheGeometry([V(0.566, 0.03), V(0.579, 0.05), V(0.579, 0.24), V(0.569, 0.265)], SEG), band);
  // merge (all non-indexed, same attributes)
  const total = parts.reduce((n, g) => n + g.attributes.position.count, 0), pos = new Float32Array(total * 3), col = new Float32Array(total * 3);
  let o = 0; for (const g of parts) { pos.set(g.attributes.position.array, o * 3); col.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals(); geo.scale(0.45 / 1.56, 0.45 / 1.56, 0.45 / 1.56);   // 0.45 m tall including the curled brim
  return geo;
}
/* E3 (the creative chat's point 4): the entry's hat, cleaned at load (the model as it is, by code):
   (1) its seams welded — the lining's and the felt's boundary vertices within 0.1 mm of another boundary vertex of their kind, or within
   1 mm with normals under 40° apart (the model's seams, at φ ≈ 116° and −90°: their two sides never joined — up to 0.8 mm apart on the
   brim — a hairline crack, lit by normals 10–40° apart), are merged, their normals averaged when within 40° (a hard edge keeps its two
   normals, only its crack closes). No other vertex moves nor any other normal changes: merging the whole mesh would round the crown's top
   edge and its join with the brim;
   (2) the brim's black edge raised 0.3 mm along its normals off the felt it lies on — fighting for depth, they drew dashes along the
   brim's back;
   (3) the lining starting just above the felt's ring at the mouth (y ≥ 0.031; it went down to 0.022, inside the ring, r 0.160–0.178,
   y 0.017–0.030) — through the ring's hairline cracks it showed as red specks along the lip. And in the shader, the felt seen from inside
   the crown (above that ring) takes the lining's colour: a hairline crack in the lining (at φ ≈ −90°, the back wall seen through the
   mouth) showed the felt behind it as a dark line. */
export function cleanHat(src) {
  const g = src.clone(), P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, I = g.index.array, n = P.count;
  const kind = i => C.getX(i) > 0.5 && C.getY(i) < 0.35 ? 1 : C.getX(i) > 0.9 ? 2 : 3;   // lining, felt (white before painting), black trim
  const uses = new Map(); for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3], k = a < b ? a * n + b : b * n + a; uses.set(k, (uses.get(k) || 0) + 1); }
  const onB = new Uint8Array(n); for (const [k, c] of uses) if (c === 1) { onB[Math.floor(k / n)] = 1; onB[k % n] = 1; }
  const T = 1e-3, cells = new Map(), cell = (x, y, z) => Math.floor(x / T) + ',' + Math.floor(y / T) + ',' + Math.floor(z / T), c40 = Math.cos(Math.PI * 40 / 180);
  for (let i = 0; i < n; i++) if (onB[i] && kind(i) !== 3) { const k = cell(P.getX(i), P.getY(i), P.getZ(i)); (cells.get(k) || cells.set(k, []).get(k)).push(i); }
  const up = new Int32Array(n); for (let i = 0; i < n; i++) up[i] = i; const root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (const list of cells.values()) for (const i of list) { const cx = Math.floor(P.getX(i) / T), cy = Math.floor(P.getY(i) / T), cz = Math.floor(P.getZ(i) / T);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (const j of cells.get((cx + dx) + ',' + (cy + dy) + ',' + (cz + dz)) || []) {
      if (j <= i || kind(j) !== kind(i)) continue; const d = Math.hypot(P.getX(i) - P.getX(j), P.getY(i) - P.getY(j), P.getZ(i) - P.getZ(j));
      if (d < 1e-4 || (d < T && N.getX(i) * N.getX(j) + N.getY(i) * N.getY(j) + N.getZ(i) * N.getZ(j) >= c40)) up[root(j)] = root(i); } }
  const groups = new Map(); for (let i = 0; i < n; i++) if (onB[i]) { const r = root(i); if (r !== i || groups.has(r)) (groups.get(r) || groups.set(r, [r]).get(r)).push(i); }
  const map = new Int32Array(n); for (let i = 0; i < n; i++) map[i] = i; const v = new THREE.Vector3(), w = new THREE.Vector3();
  for (const [r, ids] of groups) { const m = [...new Set(ids)]; if (m.length < 2) continue;
    v.set(0, 0, 0); for (const i of m) v.add(w.fromBufferAttribute(P, i)); v.divideScalar(m.length); for (const i of m) P.setXYZ(i, v.x, v.y, v.z);
    let soft = true; for (const a of m) for (const b of m) if (w.fromBufferAttribute(N, a).dot(v.fromBufferAttribute(N, b)) < Math.cos(Math.PI * 40 / 180)) soft = false;
    if (!soft) continue; v.set(0, 0, 0); for (const i of m) v.add(w.fromBufferAttribute(N, i)); v.normalize(); for (const i of m) { N.setXYZ(i, v.x, v.y, v.z); map[i] = r; } }
  for (let t = 0; t < I.length; t++) I[t] = map[I[t]];
  for (let i = 0; i < n; i++) { const k = kind(i), x = P.getX(i), z = P.getZ(i), r = Math.hypot(x, z);
    if (k === 3 && r > 0.30) P.setXYZ(i, x + N.getX(i) * 3e-4, P.getY(i) + N.getY(i) * 3e-4, z + N.getZ(i) * 3e-4);
    else if (k === 1 && P.getY(i) < 0.031) P.setY(i, 0.031); }
  P.needsUpdate = N.needsUpdate = g.index.needsUpdate = true; g.computeBoundingBox();
  return g;
}
const _sb = new THREE.Vector3(), _sb2 = new THREE.Vector3();   // E3: screenBehind's ray and screenSpan's points, reused
const _qScreen = new THREE.Quaternion();                          // E3: the screen's plane (the card lands in it), the identity

/* round F (Task 9, GUARDA-PLANO Task 1): a renderer with no graphics acceleration goes straight to the flat version, before the hat.
   First a probe context that refuses a major performance caveat (when a plain one works, the caveat is software); then the renderer's
   name — only these five words decide: an empty or masked name decides nothing and leaves it to the fps guard. Asked once a visit */
let softGL = null;
const SOFT_NAME = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i;
export function softwareGL() {
  if (softGL != null) return softGL;
  const ctx = o => { const c = document.createElement('canvas'); try { return c.getContext('webgl2', o) || c.getContext('webgl', o); } catch (e) { return null; } };
  const drop = gl => { const x = gl && gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); };
  const strict = ctx({ failIfMajorPerformanceCaveat: true });
  if (!strict) { const any = ctx({}); softGL = !!any; drop(any); return softGL; }   // no WebGL at all is not this: its own message stays
  const info = strict.getExtension('WEBGL_debug_renderer_info'), name = info ? String(strict.getParameter(info.UNMASKED_RENDERER_WEBGL) || '') : '';
  drop(strict); softGL = SOFT_NAME.test(name); return softGL;
}

export function createStage3D(canvas, { projects, reduced, onShown, onState, theatreOn = () => false, anfiOn = () => false }) {
  let renderer;
  // round F2: alpha — see-through around the entry's hat (the page under it); everything else the stage draws is opaque
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: true }); if (!renderer.getContext()) throw new Error('no webgl'); }
  catch (e) { return null; }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x050507);
  const camera = new THREE.PerspectiveCamera(CAM.fov, 1, 0.1, 120); scene.add(camera);

  /* light: ambient 8%, a spot on the hats, two on the curtains (the cloth shades itself in its shader), three faint beams */
  const amb = new THREE.AmbientLight(0xffffff, 0.08 * Math.PI); scene.add(amb);
  const hatSpot = new THREE.SpotLight(0xfff1e2, 60, 14, 0.35, 0.6, 1.4); hatSpot.position.set(0, 9, 2.5); hatSpot.target.position.set(0, 1, -0.7); scene.add(hatSpot, hatSpot.target);
  const key = new THREE.DirectionalLight(0xffffff, 0.6); key.position.set(2, 6, 8); scene.add(key);

  /* the house and the stage */
  const dark = new THREE.MeshStandardMaterial({ color: 0x0c0c10, roughness: 0.95 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x0d0b0a, roughness: 0.35, metalness: 0 });
  const stage = new THREE.Mesh(new THREE.BoxGeometry(16, 1, 8), wood); stage.position.set(0, 0.5, -4); scene.add(stage);
  const house = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x060608, roughness: 1 })); house.rotation.x = -Math.PI / 2; scene.add(house);
  // the proscenium wall with its 10.5 × 6 opening (from the stage top), just in front of the screen
  const wall = new THREE.Shape(); wall.moveTo(-20, -2); wall.lineTo(20, -2); wall.lineTo(20, 16); wall.lineTo(-20, 16); wall.lineTo(-20, -2);
  const AW = ARCH.w / 2, AT = 1 + ARCH.h;
  const hole = new THREE.Path(); hole.moveTo(-AW, 1); hole.lineTo(AW, 1); hole.lineTo(AW, AT); hole.lineTo(-AW, AT); hole.lineTo(-AW, 1); wall.holes.push(hole);
  const arch = new THREE.Mesh(new THREE.ShapeGeometry(wall), dark); arch.position.z = ARCH.z; scene.add(arch);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(16, 10), new THREE.MeshBasicMaterial({ color: 0x000000 })); back.position.set(0, 5, -8); scene.add(back);

  /* curtains (6 m tall, 9 pleats) and the valance (0.6 tall); open: 0.95 m each side (x ±4.3 → ±5.25, clear of the screen's ±4.2); closed: they meet */
  const clothMat = redCloth({ side: THREE.DoubleSide });
  const curtainGeo = pleated(1, ARCH.h, 9, 0.09), CZ = ARCH.z - 0.12;
  const curtL = new THREE.Mesh(curtainGeo, clothMat), curtR = new THREE.Mesh(curtainGeo, clothMat);
  curtL.position.set(0, 1 + ARCH.h / 2, CZ); curtR.position.set(0, 1 + ARCH.h / 2, CZ); scene.add(curtL, curtR);
  const valance = new THREE.Mesh(pleated(ARCH.w + 0.2, 0.6, 22, 0.07), clothMat); valance.position.set(0, AT - 0.3, ARCH.z - 0.06); scene.add(valance);
  function setCurtains(k) {          // k: 0 open, 1 closed
    const wOpen = 0.95, wClosed = AW + 0.05, w = lerp(wOpen, wClosed, k);
    curtL.scale.x = curtR.scale.x = w;
    curtL.position.x = -AW + w / 2; curtR.position.x = AW - w / 2;
    if (TH) TH.setOpen(1 - k);
  }

  /* the screen: the film as it is (MeshBasic, no tone mapping), floating ±4 cm over 7 s; and its faint reflection on the stage (18%) */
  const video = document.createElement('video'); video.muted = true; video.loop = true; video.playsInline = true; video.crossOrigin = 'anonymous'; video.preload = 'auto';
  const vtex = new THREE.VideoTexture(video); vtex.colorSpace = THREE.SRGBColorSpace;
  // round I: the big screen's element lives in the page (a 1 px holder, all but invisible) so it can go to full screen as itself
  { const host = canvas.closest('.k3') || document.body, hold = document.createElement('div'); hold.className = 'k3-vhold'; hold.setAttribute('aria-hidden', 'true'); hold.appendChild(video); host.appendChild(hold); }
  const player = createPlayer({ video, root: canvas.closest('.k3') || document.body,   // round H: the big screen is the player in «ver»
    fallback: () => { if (!cur || cur.soon) return; const ev = new CustomEvent('watch', { detail: cur }); ev.startAt = player.handOff(); document.dispatchEvent(ev); } });   // round I: no full screen at all — the page's player
  const posterTex = new THREE.Texture(); posterTex.colorSpace = THREE.SRGBColorSpace;
  const screenMat = new THREE.MeshBasicMaterial({ map: posterTex, toneMapped: false, transparent: true });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), screenMat); scene.add(screen);
  const reflMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    uniforms: { map: { value: posterTex }, uO: { value: 0.18 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D map; uniform float uO; varying vec2 vUv; void main(){ vec4 c = texture2D(map, vec2(vUv.x, 1.0 - vUv.y * 0.55)); gl_FragColor = vec4(c.rgb, uO * vUv.y); }'
  });
  const refl = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w, 3.6), reflMat); refl.rotation.x = -Math.PI / 2; refl.position.set(0, 1.002, -2.2); scene.add(refl);

  /* hats along the front of the stage, one per work, 1.1 m apart */
  const hats = projects.map((p, i) => {
    const m = new THREE.Mesh(hatGeometry(HAT_COLOURS[i % HAT_COLOURS.length]), trimFirst(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, emissive: 0x000000 })));
    m.userData = { i, x: 0, y: 1.0, lift: 0, sink: 0, tx: 0 }; m.rotation.x = 0.12; scene.add(m); return m;
  });
  let hatsReal = false;
  /* round H (Task 1): the brim's black edge, clean (the owner: «as if two hats lay one over the other»). Two causes, two cures:
     (1) the black trim (the brim's edge, the band) drawn a hair nearer in depth only — moved along its ray to the camera (0.04 % of its
     distance: 4 mm at 10 m), so it keeps its place on screen and wins over the felt it lies on;
     (2) where the brim curls up, the model's felt comes out through its edge's binding (not a depth fight: no depth step hides it) — the
     felt past the binding's inner radius (uBindR, measured on the model; the lining apart) takes the trim's black. */
  const TRIM_K = 0.9996, uBindR = { value: 1e9 };
  function trimFirst(mat) {
    mat.onBeforeCompile = sh => {
      sh.uniforms.uBindR = uBindR;
      sh.vertexShader = 'varying float vHatR;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n  vHatR = length(position.xz);\n  if (max(color.r, max(color.g, color.b)) < 0.1) { mvPosition.xyz *= ${TRIM_K}; gl_Position = projectionMatrix * mvPosition; }`);
      if (sh.fragmentShader.includes('#include <color_fragment>')) sh.fragmentShader = 'uniform float uBindR; varying float vHatR;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  if (vHatR > uBindR && !(vColor.r > 0.5 && vColor.g < 0.35 && vColor.b < 0.35)) diffuseColor.rgb = vec3(0.03, 0.03, 0.035);');
      // the room's hat material (anfi3d hatMaterial): its colour s is the vertex colour through 1/2.2 — the trim's black the same way
      else if (sh.fragmentShader.includes('/*HAT_TRIM*/')) sh.fragmentShader = 'uniform float uBindR; varying float vHatR;\n' + sh.fragmentShader.replace('/*HAT_TRIM*/', 'if (vHatR > uBindR && !(vC.r > 0.5 && vC.g < 0.35 && vC.b < 0.35)) s = pow(vec3(0.03, 0.03, 0.035), vec3(1.0 / 2.2));');
    };
    mat.customProgramCacheKey = () => 'trimFirst'; return mat;
  }
  // the binding's inner radius: the trim's vertices out on the brim (past 62 % of the hat's radius), the nearest to the axis
  function bindRadius(geo) { const P = geo.attributes.position, C = geo.attributes.color; let mx = 0; for (let i = 0; i < P.count; i++) mx = Math.max(mx, Math.hypot(P.getX(i), P.getZ(i)));
    let r = 1e9; for (let i = 0; i < P.count; i++) { const rr = Math.hypot(P.getX(i), P.getZ(i)); if (rr > mx * 0.62 && Math.max(C.getX(i), C.getY(i), C.getZ(i)) < 0.1) r = Math.min(r, rr); } return r; }
  const hatLoad = loadHat().then(geo => { hatRaw = geo; hatClean = hatClean || cleanHat(geo); hats.forEach((h, i) => { h.geometry.dispose(); h.geometry = paintHat(hatClean, HAT_COLOURS[i % HAT_COLOURS.length]); }); uBindR.value = bindRadius(hats[0].geometry); hatsReal = true; })   // round H (Task 1): cleaned — raw, the brim's black edge fought the felt for depth
    .catch(e => console.warn('[mockup] stage hat', e));

  /* the stalls: three rows of seat tops in silhouette (#111116), raked, at z = 5 · 6.2 · 7.4 */
  const seatMat = new THREE.MeshBasicMaterial({ color: 0x111116 });
  const seatGeo = new THREE.BoxGeometry(0.52, 0.5, 0.12); seatGeo.translate(0, -0.25, 0);
  const rows = [[5, 1.62], [6.2, 1.75], [7.4, 1.88]], perRow = 26;
  const seats = new THREE.InstancedMesh(seatGeo, seatMat, rows.length * perRow); const mm = new THREE.Matrix4();
  function placeSeats() {      // every row's tops on one screen line (raked: further rows sit higher): over the stage's front edge,
    // but no higher than 12% of the screen from the bottom (16% below a 1.55 aspect, e.g. 1180×820); the phone keeps one row at 11.5%
    const v = new THREE.Vector3(), ph = isPhone(); let si = 0;
    const fe = (1 - v.set(0, 1, 0).project(camera).y) / 2, band = camera.aspect >= 1.55 ? 0.12 : 0.16;
    const target = ph ? 1 - 0.115 : Math.max(1 - band, Math.min(1 - 0.115, fe - 0.004));
    // the phone's camera sits far back: one row only, a few metres in front of it (plan §9), the other two left out
    if (ph) { rows[0][0] = camera.position.z - 4; rows[1][0] = rows[2][0] = camera.position.z + 50; } else { rows[0][0] = 5; rows[1][0] = 6.2; rows[2][0] = 7.4; }
    for (const r of rows) {
      let lo = -2, hi = 6; for (let k = 0; k < 30; k++) { const mid = (lo + hi) / 2; v.set(0, mid, r[0]).project(camera); if ((1 - v.y) / 2 > target) lo = mid; else hi = mid; }
      r[1] = (lo + hi) / 2;
      for (let k = 0; k < perRow; k++) { mm.makeTranslation((k - perRow / 2 + 0.5) * 0.58 + (r[0] % 2 ? 0.29 : 0), r[1], r[0]); seats.setMatrixAt(si++, mm); }
    }
    seats.instanceMatrix.needsUpdate = true;
  }
  scene.add(seats);

  /* three faint beams with dust in them */
  const beamMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying float vY; void main(){ vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying float vY; void main(){ gl_FragColor = vec4(vec3(1.0, 0.95, 0.88) * 0.05 * vY, 1.0); }' });
  const beams = [-3.5, 0, 3.5].map((x, i) => { const b = new THREE.Mesh(new THREE.ConeGeometry(1.4, 9, 24, 1, true), beamMat); b.position.set(x * 1.6, 6.2, -6.2); /* behind the screen: nothing is drawn over the film */ b.rotation.z = (i - 1) * 0.18; scene.add(b); return b; });
  const dustN = 360, dpos = new Float32Array(dustN * 3), dseed = new Float32Array(dustN);
  for (let i = 0; i < dustN; i++) { const b = i % 3; dpos.set([(b - 1) * 5.6 + (Math.random() - 0.5) * 2.4, 1.5 + Math.random() * 7.5, -6.2 + (Math.random() - 0.5) * 1.6], i * 3); dseed[i] = Math.random() * 10; }
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3)); dustGeo.setAttribute('seed', new THREE.BufferAttribute(dseed, 1));
  const dustMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uPR: { value: 1 } },
    vertexShader: 'attribute float seed; uniform float uT; uniform float uPR; varying float vA; void main(){ vec3 p = position; p.x += sin(uT * 0.3 + seed) * 0.15; p.y += mod(uT * 0.08 + seed, 1.0) * 0.4; vA = 0.35 + 0.35 * sin(uT * 1.3 + seed * 3.0); vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = 2.2 * uPR * (8.0 / -mv.z); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying float vA; void main(){ vec2 d = gl_PointCoord - 0.5; if (dot(d, d) > 0.25) discard; gl_FragColor = vec4(vec3(1.0, 0.97, 0.9) * vA * 0.5, 1.0); }' });
  const dust = new THREE.Points(dustGeo, dustMat); scene.add(dust);
  // the burst out of a hat: 120 motes along the work's arc
  const burstN = 120, bpos = new Float32Array(burstN * 3), bdir = new Float32Array(burstN * 3);
  for (let i = 0; i < burstN; i++) bdir.set([(Math.random() - 0.5) * 1.2, 0.6 + Math.random() * 2.4, (Math.random() - 0.5) * 0.8], i * 3);
  const burstGeo = new THREE.BufferGeometry(); burstGeo.setAttribute('position', new THREE.BufferAttribute(bpos, 3)); burstGeo.setAttribute('dir', new THREE.BufferAttribute(bdir, 3));
  const burstMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 0 }, uO: { value: new THREE.Vector3() }, uPR: { value: 1 } },
    vertexShader: 'attribute vec3 dir; uniform float uK; uniform vec3 uO; uniform float uPR; varying float vA; void main(){ vec3 p = uO + dir * uK * 1.6 + vec3(0.0, -uK * uK * 0.8, 0.0); vA = sin(uK * 3.14159); vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = 3.0 * uPR * (8.0 / -mv.z); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying float vA; void main(){ vec2 d = gl_PointCoord - 0.5; if (dot(d, d) > 0.25) discard; gl_FragColor = vec4(vec3(1.0, 0.95, 0.85) * vA, 1.0); }' });
  const burst = new THREE.Points(burstGeo, burstMat); burst.frustumCulled = false; burst.visible = false; scene.add(burst);

  /* the silk: one 3D cloth, 10.5 × 7.0 m, 48 × 32 segments, 0.75 m in front of the screen, tilted 12°, rippling (waves 0.36 and 0.16 m at their peak) */
  const silkMat = redCloth({ side: THREE.DoubleSide, waves: true });
  const silk = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 7.0, 48, 32), silkMat); silk.visible = false; silk.frustumCulled = false; scene.add(silk);
  /* round E (Task 5): the silk of the viewing mode, real cloth (silkcloth.js, 32 × 20 particles) — its mesh follows the simulation every
     frame. Its material: the brand red (#E02727) × a shade capped at 1, so its brightest point is exactly the brand red (criterion 5): a
     key from the upper left, a fill from the right, a soft sheen at grazing angles, the film's light through it; both faces */
  // E2: the mesh it is drawn with (SRX × SRY) apart from the simulation's particles (SNX × SNY)
  const SNX = 32, SNY = 20, SRK = 3, SRX = SRK * (SNX - 1) + 1, SRY = SRK * (SNY - 1) + 1, silkCGeo = new THREE.BufferGeometry(), silkCN = new Float32Array(SRX * SRY * 3);
  { const idx = []; for (let j = 0; j < SRY - 1; j++) for (let i = 0; i < SRX - 1; i++) { const q = j * SRX + i; idx.push(q, q + 1, q + SRX, q + 1, q + SRX + 1, q + SRX); }
    silkCGeo.setIndex(idx); silkCGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SRX * SRY * 3), 3)); silkCGeo.setAttribute('normal', new THREE.BufferAttribute(silkCN, 3)); }
  const silkCMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide,
    uniforms: { uRed: { value: new THREE.Color().setHex(RED, THREE.LinearSRGBColorSpace) }, uAmb: { value: 0.14 }, uKey: { value: 1 }, uFilm: { value: 0 }, uIdOn: { value: 0 }, uId: { value: new THREE.Color() },
      uSheen: { value: 1 }, uSheenMap: { value: 0 }, uSheenCol: { value: new THREE.Vector3(0.30, 0.16, 0.13) } },   /* E2: a lighter, saturated red on the crests */
    vertexShader: 'varying vec3 vN; varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform vec3 uRed; uniform float uAmb; uniform float uKey; uniform float uFilm; uniform float uIdOn; uniform vec3 uId; uniform float uSheen; uniform float uSheenMap; uniform vec3 uSheenCol; varying vec3 vN; varying vec3 vW;
      void main(){ if (uIdOn > 0.5) { gl_FragColor = vec4(uId, 1.0); return; }   /* tests: the id pass */
        vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; vec3 v = normalize(cameraPosition - vW);
        vec3 kd = normalize(vec3(-0.55, 0.35, 0.75)); float a = max(dot(n, kd), 0.0), b = max(dot(n, normalize(vec3(0.55, 0.35, 0.75))), 0.0);
        float sheen = 0.30 * pow(1.0 - max(dot(n, v), 0.0), 3.0);                 /* silk: brighter at grazing angles */
        float shade = uAmb + uKey * (1.10 * pow(a, 1.6) + 0.25 * b) + sheen + uFilm; /* the film behind, through the cloth */
        float spec = pow(max(dot(n, normalize(kd + v)), 0.0), 80.0);               /* E2: the silk's sheen on the folds' crests (the key's highlight) */
        if (uSheenMap > 0.5) { gl_FragColor = vec4(vec3(spec), 1.0); return; }      /* tests: where the crests are */
        gl_FragColor = vec4(uRed * min(shade, 1.0) + uSheenCol * spec * uSheen, 1.0); }` });
  const silkC = new THREE.Mesh(silkCGeo, silkCMat); silkC.visible = false; silkC.frustumCulled = false; scene.add(silkC);

  /* the theatre (phase C) */
  let TH = null, thLoading = null, thMode = false, camT = 1, lightMix = 1, TP = null;
  const SIMPLE = [stage, house, arch, back, curtL, curtR, valance, seats, dust, ...beams];
  const thCloth = redCloth({ side: THREE.DoubleSide }), brassMat = new THREE.MeshBasicMaterial({ color: 0x4a3418 });
  function ensureTheatre() {
    if (!thLoading) {
      const t0 = performance.now();
      thLoading = loadTheatre().then(t => {
        TH = t; TH.group.visible = false; scene.add(TH.group);
        TH.panels.forEach(m => { m.material = thCloth; }); if (TH.valance) TH.valance.material = thCloth; if (TH.braid) TH.braid.material = brassMat;
        TH.readyMs = Math.round(performance.now() - t0); log({ name: 'theatre-ready', ms: TH.readyMs }); return TH;
      }).catch(e => { console.warn('[mockup] theatre unavailable', e); return null; });
    }
    return thLoading;
  }
  if (theatreOn()) ensureTheatre();            // start loading at once: by the time the Work page opens it is usually there
  /* the amphitheatre (plan §15, phases C1 and C2): the opening with the silk, swaps in the seat, the 360° gallery; see C2 below */
  let anFilmK = 1;                                // C2: the film lights the room in its true proportion (was 0.6 in C1)
  const FILM_LIN = 1.57;                          // round M: the film's linear mean × this lights the room (the logo reel and c28: sRGB ÷ linear 1.56–1.58)
  const AN_LIGHT = { key: 3.8, fill: 0.1, amb: 0.015 };        // tuned against the B2 render (hats' medians) under the 60% cap
  let filmFrame = null, filmFrameP = null;   // round J: the frame of film from Blender (filmstrip.js)
  let HOLO = null;   // round K: the hologram projector (holo.js) — its k (0 off … 1 on) fades the big screen and the screen's light
  const holoK = () => (anMode && HOLO ? HOLO.k : 1);
  let AN = null, anLoading = null, anMode = false, anCam = 'lugar', anYaw = 0, anPitch = 0, anFilm = [0, 0, 0], anFilmT = 0;
  const SCREEN0 = { c: SCREEN.c.clone() }, AN_SCREEN = new THREE.Vector3(0, 4.3, -7.9), AN_SCALE = 9.6 / SCREEN.w;
  const filmCv = document.createElement('canvas'); filmCv.width = filmCv.height = 16; const filmCx = filmCv.getContext('2d', { willReadFrequently: true });
  function ensureAnfi() {
    if (!anLoading) {
      const t0 = performance.now();
      /* round J: the 3D frame's shader needs WebGL2 (texelFetch, gl_InstanceID); on WebGL1 it is not even fetched and the flat strip stays */
      filmFrameP = (renderer.capabilities.isWebGL2 ? loadFilmFrame() : Promise.resolve(null)).then(g => { filmFrame = g; if (FS && g) FS.setFrame(g); return g; }).catch(e => { console.warn('[mockup] the 3D film frame unavailable (the flat strip stays)', e); return null; });   // round J
      anLoading = loadAnfi().then(a => {
        AN = a; AN.group.visible = false; scene.add(AN.group);
        // round G: the walls start on a dark placeholder (their programs compiled with the room); each theme's cover comes after the landing
        AN.setPosters(wallTex);
        /* round K: the hologram projector (its light live, never baked) — part of the room before the room is ready, so its programs are
           compiled under the veil with the rest (added later, they compiled in the entry: frames of 80–90 ms, F3/F5) */
        return createHolo().then(h => { HOLO = h; AN.group.add(h.group); camera.layers.enable(1); }).catch(e => console.warn('[mockup] the projector unavailable', e))
          .then(() => { AN.readyMs = Math.round(performance.now() - t0); log({ name: 'anfi-ready', ms: AN.readyMs }); return AN; });
      }).catch(e => { console.warn('[mockup] amphitheatre unavailable', e); return null; });
    }
    return anLoading;
  }
  if (anfiOn()) ensureAnfi();
  function setAnfi(on) {
    anMode = !!(on && AN);
    if (AN) AN.group.visible = anMode;
    if (anMode) { for (const o of SIMPLE) o.visible = false; if (TH) TH.group.visible = false; }
    SCREEN.c.copy(anMode ? AN_SCREEN : SCREEN0.c); shown.pos.copy(SCREEN.c);
    screen.material = anMode ? AN.screenMat : screenMat;
    for (const h of hats) { const u = h.userData; if (!u.matStd) u.matStd = h.material; if (anMode && !u.matLut) u.matLut = trimFirst(AN.hatMaterial(HAT_COLOURS[u.i % HAT_COLOURS.length])); h.material = anMode ? u.matLut : u.matStd; }   // B2: roughness 0.6, through Blender's view                                // the film through Blender's view, as in the render
    camera.far = anMode ? 400 : 120; camera.updateProjectionMatrix();                 // the sky (140 m) and the far ground stay inside the frustum
    renderer.toneMapping = anMode ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
    // the hats under neutral light, as the site will light them (decision 8)
    // the hats (decision 8, review of C1): a neutral key from the screen's side, as the film lights them in the render, and a soft
    // fill from the seats so they keep their volume; their colour stays the Brand Kit's, at most 60% of the film
    amb.intensity = (anMode ? AN_LIGHT.amb : 0.08) * Math.PI; hatSpot.color.set(anMode ? 0xffffff : 0xfff1e2); hatSpot.intensity = anMode ? AN_LIGHT.key : (thMode ? 34 : 60); key.intensity = anMode ? AN_LIGHT.fill : (thMode ? 0.32 : 0.6);
    if (anMode) { hatSpot.position.set(0, 6.5, -7.4); hatSpot.target.position.set(0, 0.4, -2.4); hatSpot.angle = 0.75; key.position.set(-3, 4, 9); }
    else { hatSpot.position.set(0, 9, 2.5); hatSpot.target.position.set(0, 1, -0.7); hatSpot.angle = 0.35; key.position.set(2, 6, 8); }
  }
  /* phase C2: the camera as a state — a pose (position, where it looks, lens) per place, and journeys between them on the house curve.
     States: «abertura» (the opening) → «lugar» (the seat) ⇄ «ida» → «galeria» (the stage's centre, turned by hand) ⇄ «volta». */
  let readyP = Promise.resolve();
  let anState = 'lugar', anTextIn = true, anFrom = null, anCamK = 1, anSeen = false, anPortal = -1, anDragged = false;
  const anLook = new THREE.Vector3(0, 3.9, -7.9), VER_SHARE = 0.80, verRoom = { top: 110, bottom: 170 }, verRoomT = { top: 110, bottom: 170 };   // round H: verRoom — px kept clear over and under the screen in «ver» (work3d)   // round E: the screen's share of the width in the viewing pose (75–85 %)
  function poseOf(name) {
    const I = AN.info.cams, wide = innerWidth / innerHeight >= 1.55, ph = isPhone(), V = a => new THREE.Vector3(a[0], a[1], a[2]);
    if (name === 'galeria') { const c = I.galeria, pos = V(c.pos), y = THREE.MathUtils.degToRad(anYaw), p = THREE.MathUtils.degToRad(anPitch);
      return { name, pos, look: pos.clone().add(new THREE.Vector3(Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p))), fov: lerp(ph ? 84 : c.fov, galFov, galZoom) }; }   // a phone held upright: a wider lens, about 45° across; closer on a portal (C2b)
    // round E: the descent (descentAt at descMs; round F: one movement, its own curve, from descFrom m): over the stage's centre, the gaze
    // from straight down to the screen; the gallery's lens. A pitch of −90° exactly would leave lookAt no «up»: −89.5 at most
    if (name === 'descida') { const d = descentAt(descMs, { from: descFrom }), p = THREE.MathUtils.degToRad(Math.max(-89.5, d.pitch)), pos = V(d.pos);
      return { name, pos, look: pos.clone().add(new THREE.Vector3(0, Math.sin(p), -Math.cos(p))), fov: ph ? 84 : I.galeria.fov }; }
    // round E: the viewing pose, close to the screen. A computer: level with the screen's centre (4.3 m: face on, no keystone — 4.0 m
    // looking up made its lower edge wider), 8 m from it, the lens worked out from the window's shape so the screen fills VER_SHARE of the
    // width (at most 90 % of the height) — a resize keeps it; the hats stay below the frame. A phone: the pose «telemovel», hats in view (owner)
    if (name === 'ver' && !ph) { const pos = new THREE.Vector3(0, AN_SCREEN.y, 0.1), d = pos.z - AN_SCREEN.z, asp = innerWidth / innerHeight, R = THREE.MathUtils.radToDeg;
      // round H: the bar and the text under the screen and the header over it stay in the window — the screen's height at most the band
      // between them (and 90 %), centred in it by moving the camera down (level: no keystone)
      const H = innerHeight, free = Math.max(H * 0.4, H - verRoom.top - verRoom.bottom), share = Math.min(0.9, free / H);
      const fw = 2 * R(Math.atan(SCREEN.w * AN_SCALE / 2 / (d * VER_SHARE * asp))), fh = 2 * R(Math.atan(SCREEN.h * AN_SCALE / 2 / (d * share))), fov = Math.max(fw, fh);
      const half = d * Math.tan(THREE.MathUtils.degToRad(fov / 2)), up = (H / 2 - (verRoom.top + free / 2)) / (H / 2) * half;   // the band's centre over the frame's (world m)
      pos.y -= up; const look = AN_SCREEN.clone(); look.y -= up;
      return { name, pos, look, fov }; }
    // the final review: a phone's «ver» along the pose «telemovel»'s own line of sight, as far from the screen as its window's shape needs
    // for the screen to fill 92 % of the width — the fixed pose gave ≥ 90 % only at 390 × 844 with no browser bars (0.72–0.86 with them)
    if (name === 'ver' && ph) { const c = I.telemovel, pos = V(c.pos), look = V(c.look), dir = look.clone().sub(pos).normalize(), asp = innerWidth / innerHeight;
      const d = SCREEN.w * AN_SCALE / 2 / (0.92 * Math.tan(THREE.MathUtils.degToRad(c.fov / 2)) * asp), t = (AN_SCREEN.z + d - pos.z) / dir.z;
      return { name, pos: pos.addScaledVector(dir, t), look, fov: c.fov }; }
    const n = name === 'lugar' && ph ? 'telemovel' : name, c = I[n];
    return { name, pos: V(c.pos), look: V(c.look), fov: n === 'lugar' && !wide ? c.fov_narrow : n === 'chegada' && ph ? 84 : c.fov };   // the arrival on a phone: a wider lens, the ring still whole
  }
  const UP_Y = new THREE.Vector3(0, 1, 0);
  function anPose() {   // round E (Task 7): in «ver», the wheel's sway turns the gaze about the camera (±8°, back to the centre in ~600 ms)
    return poseOf(anCam); }   /* round I: no sway in «ver» */
  /* tweens: timed, logged like the timelines (name, start, end, took), several at once (the descent and the light run together) */
  const tweens = []; let slowmo = 1;            // tests only: slow motion, to measure a moving shape at an exact moment
  function tween(name, dur, fn) {
    return new Promise(res => { const tw = { name, dur: dur * slowmo, fn, start: performance.now(), res }; log({ name, dir: 1, start: tw.start });
      if (reduced() || dur <= 0) { fn(1); log({ name, dir: 1, end: tw.start, took: 0 }); res(); return; } fn(0); tweens.push(tw); });
  }
  function runTweens(now) {
    for (let i = tweens.length - 1; i >= 0; i--) { const tw = tweens[i], t = Math.min(1, (now - tw.start) / tw.dur); tw.fn(t);
      if (t >= 1) { tweens.splice(i, 1); log({ name: tw.name, dir: 1, end: now, took: Math.round(now - tw.start) }); tw.res(); } }
  }
  function finishTweens() { while (tweens.length) { const tw = tweens.pop(); tw.fn(1); tw.res(); } }
  /* round F (Task 8): the room dims around the big screen like a cinema — DIM_VER of its light in «ver» (the hats DIM_HAT), 1 everywhere
     else. The change rides the camera's own journey (its eased progress), so it follows every way into and out of «ver» */
  let DIM_VER = 0.2, dimU0 = 0, dimU = 0; const DIM_HAT = 0.6;
  function dimFrame() {
    if (!AN || !AN.setDim) return; const end = anCam === 'ver' ? 1 : 0, u = Math.max(anFrom && anCamK < 1 ? lerp(dimU0, end, EASE.cam(anCamK)) : end, stripDim); dimU = u;   // round G: the strip open dims the room as «ver» does
    const k = u >= 1 ? DIM_VER : u <= 0 ? 1 : lerp(1, DIM_VER, u), h = u >= 1 ? DIM_HAT : u <= 0 ? 1 : lerp(1, DIM_HAT, u), d = AN.dim;
    if (d.k !== k || d.hatK !== h) AN.setDim(k, h);
  }
  function camTo(name, dur, label = name, open = null) {     // a journey from wherever the camera is now; open: {ms, fov} — the lens opens to fov over the first ms
    dimU0 = dimU; anFrom = { pos: camera.position.clone(), look: anLook.clone(), fov: camera.fov, open: open ? { ...open, dur } : null }; anCam = name; anCamK = 0;
    return tween(label, dur, t => { anCamK = t; });
  }
  function lightTo(k, dur) { const k0 = AN.mix; return tween('luz', dur, t => AN.setMix(lerp(k0, k, EASE.cam(t)))); }
  function strandsFlash() { return tween('fios', 600, t => AN.setStrandFlash(Math.sin(t * Math.PI))); }   // 8% → 40% → 8%
  const SILK_AN = 1.25;                            // the silk at 13.1 × 8.75 m: it covers the 9.6 × 5.4 screen with a margin (the other stages' silk)
  /* round E (E-DESIGN «Entrada»), replacing the opening with the silk: the site's hat appears facing the visitor, its mouth toward us
     (400 ms); the camera dives into it (600 ms) until its lining — the brand red at the mouth, black within — fills the frame. That dark is
     the new veil: the room is drawn under it and cleared (its shaders warm, the light guard measures it, as under the page's veil before),
     with a waiting sign after 1 s; it lasts as long as the room needs (300 ms at least). Then a cut to 22 m over the stage, looking straight
     down through the shell's opening, and the descent in three jumps (descentAt, 2 400 ms) to the 360°. Later entries in the visit: the
     last jump only, 800 ms, after the page's veil. An entry that brings a work: out of the dark into the last jump, then the hat trick.
     Reduced motion: no hat, no descent — the 360° at once, under the page's fade. The hat and the dive have a scene of their own: they are
     drawn before the room has loaded. */
  const introScene = new THREE.Scene(); introScene.background = new THREE.Color(0x050507);
  const introCam = new THREE.PerspectiveCamera(36, 1, 0.01, 20), introPivot = new THREE.Group(); introScene.add(introPivot);
  const introMat = new THREE.ShaderMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false,   // round F: no tone mapping (its colours are written as they are): one program whatever the stage's tone mapping
      // opaque: it appears by its colour rising from the dark (a fading alpha showed the hat through itself)
    uniforms: { uOp: { value: 0 }, uY0: { value: 0 }, uH: { value: 1 }, uIdMode: { value: 0 }, uCX: { value: 0 }, uCZ: { value: 0 }, uCrownR: { value: 1 }, uRimK: { value: 0.10 }, uRimP: { value: 4 }, uMouthC: { value: new THREE.Vector3() }, uMouthN: { value: new THREE.Vector3(0, 0, 1) }, uMouthR: { value: 0 }, uBand: { value: 0.117 } },
    vertexShader: 'uniform float uCX; uniform float uCZ; varying vec3 vC; varying vec3 vN; varying vec3 vW; varying float vY; varying float vR; void main(){ vC = color; vY = position.y; vR = length(position.xz - vec2(uCX, uCZ)); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
    // the colours are linear (as the stage's hats'); written through the sRGB curve here, so the lining at the mouth is exactly #E02727
    fragmentShader: `uniform float uBand; uniform float uOp; uniform float uY0; uniform float uH; uniform float uIdMode; uniform float uCrownR; uniform float uRimK; uniform float uRimP; uniform vec3 uMouthC; uniform vec3 uMouthN; uniform float uMouthR; varying vec3 vC; varying vec3 vN; varying vec3 vW; varying float vY; varying float vR;
      vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
      void main(){ vec3 n = normalize(vN); vec3 v = normalize(cameraPosition - vW); float nv0 = dot(n, v); if (!gl_FrontFacing) n = -n;
        float lining = step(0.5, vC.r) * step(vC.g, 0.35), depth = (vY - uY0) / uH;
        /* E3: the felt seen from inside the crown THROUGH THE MOUTH (a back face turned well away, n·v ≤ −0.3; above the mouth's ring; not
           the band; the way from the camera crossing the mouth's disc, or the camera already in) takes the lining's colour: a hairline crack
           in the lining shows lining, not a dark line — and a crack in the crown's outside still shows the dark inside, as in E2 */
        vec3 dd = vW - cameraPosition; float den = dot(dd, uMouthN), tq = abs(den) > 1e-6 ? dot(uMouthC - cameraPosition, uMouthN) / den : -1.0;
        vec3 cm = cameraPosition - uMouthC; float ca = dot(cm, uMouthN);   /* the camera in: past the mouth's plane, within its radius of the axis (the dive) */
        float viaMouth = max(step(ca, 0.0) * step(length(cm - uMouthN * ca), uMouthR), step(0.0, tq) * step(tq, 1.0) * step(length(cameraPosition + dd * tq - uMouthC), uMouthR));
        float inside = (gl_FrontFacing ? 0.0 : 1.0) * step(nv0, -0.3) * (1.0 - step(uCrownR * 1.04, vR)) * step(0.08, depth) * step(max(vC.r, max(vC.g, vC.b)), 0.02) * viaMouth;
        float lid = max(lining, inside); if (uIdMode > 0.5) { gl_FragColor = vec4(lid, (1.0 - lid) * step(uCrownR * 1.04, vR), (1.0 - lid) * (1.0 - step(uCrownR * 1.04, vR)), 1.0); return; }   /* tests (E2): lining red (E3: and the felt drawn as lining), brim green, crown blue */
        float key = 0.35 + 0.65 * max(dot(n, normalize(vec3(-0.35, 0.45, 0.82))), 0.0), rim = uRimK * pow(1.0 - abs(dot(n, v)), uRimP);   /* the key from the camera's side; a faint rim (neutral; E3: 0.10, power 4 — with the cut line it keeps the crown's top edge and the band as sharp as in E2, and leaves the brim's top, seen edge-on at 100 ms, dark) */
        /* E2 (the creative chat's point 1): black felt — a base of 1 % (the band a little more), so the brim's median stays ≤ 12 % lightness;
           the rim separates the silhouette from the dark */
        float base = mix(0.010, 0.016, step(0.02, max(vC.r, max(vC.g, vC.b))));
        vec3 shell = srgb(vec3(base * key)) + vec3(rim), lin = vec3(0.8784, 0.1529, 0.1529) * (1.0 - step(uBand, depth));   /* the lining: the brand red #E02727 in a band at the mouth (round F: past it the room shows — the mouth's disc hides the rest) */
        gl_FragColor = vec4(mix(vec3(0.0196, 0.0196, 0.0275), mix(shell, lin, max(lining, inside)), uOp), 1.0); }` });   /* from the background (#050507) to the hat */
  const introHat = new THREE.Mesh(hatGeometry(0x000000), introMat); introPivot.add(introHat);
  /* E3 (the creative chat's point 4): the cut line — the felt's shell (the crown and the brim; not the band nor the lining) drawn again by
     its back faces, pushed out on screen by uW px along its normals: what shows is a line of constant width at the silhouette (and where the
     crown stands over the brim), neutral, 18–25 %. A rim light by n·v could not do it: the model's normals at the silhouette stay 0.2–0.3
     from it (a stronger, narrower rim got darker at the edge), and at 100 ms it lit the whole brim's top, seen edge-on */
  const introHullMat = new THREE.ShaderMaterial({ side: THREE.BackSide, toneMapped: false,
    uniforms: { uW: { value: 1.25 }, uRes: { value: new THREE.Vector2(1, 1) }, uCol: { value: 0.38 }, uOp: { value: 0 }, uIdMode: { value: 0 } },
    vertexShader: 'uniform float uW; uniform vec2 uRes; void main(){ vec4 c = projectionMatrix * modelViewMatrix * vec4(position, 1.0); vec4 m = projectionMatrix * vec4(normalize(normalMatrix * normal), 0.0); vec2 d = m.xy; float l = length(d); if (l > 1e-6) c.xy += d / l * uW * 2.0 / uRes * c.w; gl_Position = c; }',
    fragmentShader: 'uniform float uCol; uniform float uOp; uniform float uIdMode; void main(){ if (uIdMode > 0.5) { gl_FragColor = vec4(0.3, 0.3, 0.3, 1.0); return; } gl_FragColor = vec4(mix(vec3(0.0196, 0.0196, 0.0275), vec3(uCol), uOp), 1.0); }' });
  const introHull = new THREE.Mesh(new THREE.BufferGeometry(), introHullMat); introHull.visible = false; introHat.add(introHull); let hullW = 1.25, hullCol = null;
  /* round F (F-DESIGN «A entrada», Task 4): the room at the bottom of the hat. The mouth's disc, a band's depth inside the hat (BAND of its
     height past the felt's ring), writes depth only: through the mouth nothing of the hat past the band is drawn. With the mouth open
     (the turn, the dive) the room is drawn first, from the descent's first pose, straight to the screen; then the hat over it, the
     depth cleared — the disc keeps the room in the mouth, a quad at the far plane paints the dark everywhere else (introBg), and the hat
     its own pixels. No render target: the room keeps its own colour pipeline, the same image the descent then starts from */
  const BAND = 0.05, RING = 0.03 / 0.45, BG_COL = introScene.background;
  const discMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, colorWrite: false, toneMapped: false, uniforms: { uId: { value: 0 } },
    vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float uId; void main(){ gl_FragColor = vec4(vec3(uId), 1.0); }' });
  const mouthDisc = new THREE.Mesh(new THREE.CircleGeometry(1, 64), discMat); mouthDisc.renderOrder = -2; introHat.add(mouthDisc);
  const mouthRef = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false })); mouthRef.layers.set(30); introHat.add(mouthRef);   // tests: the opening's own area
  // round F2 (Task 3): the quad no longer paints the dark around the open mouth — it writes nothing at all (transparent, unblended), so
  // the page one came from shows around the hat; the hat itself, and the room in its mouth, stay opaque
  const introBg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthWrite: false, toneMapped: false, blending: THREE.NoBlending, uniforms: {},
    vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.9999, 1.0); }', fragmentShader: 'void main(){ gl_FragColor = vec4(0.0); }' }));
  introBg.frustumCulled = false; introBg.renderOrder = -1; introBg.visible = false; introScene.add(introBg);
  introScene.background = null;   // round F2: the hat drawn on nothing — the page under the stage, or the stage's own dark behind the canvas (BG_COL only for the tests' reads)
  // round F (Task 5): never left out of a frame — off it at the glide's start, the hat was first drawn as it came in (its programs' first use
  // and ANGLE's draw-time costs, 17–31 ms, with the hat in view); drawn from the first frame under the veil, those costs stay there
  introHat.frustumCulled = false; introHull.frustumCulled = false; mouthDisc.frustumCulled = false;
  let glideK = 1, introPortal = false, introFase = '', introT0 = 0, introHoldT = null, waitFrom = 0, roomOK = true, waitLogged = false;
  let introRT = null, introTurn = 0, hatRaw = null, introK = 1, introOn = false, introAppear = 0, introDive = 0, anDark = false, anDarkSince = 0, entryId = 0, anHint = false, descMs = 0, descFrom = 22;
  let hatClean = null, introModel = false, rimSet = null;   // E3: the model's hat cleaned for the entry (cleanHat), once; the hat set up is the model's
  function introSetup() {          // the site's hat (the brand hat, black felt), its mouth toward the camera, 0.45 m tall
    introModel = !!hatRaw; introMat.uniforms.uRimK.value = rimSet != null ? rimSet : hatRaw ? 0.10 : 0.16;   // the lathe (no cut line) keeps E2's rim
    const g = hatRaw ? paintHat(hatClean || (hatClean = cleanHat(hatRaw)), 0x000000) : hatGeometry(0x000000); if (introHat.geometry !== g) { introHat.geometry.dispose(); introHat.geometry = g; }
    if (hatRaw && !introHull.visible) {   // the hull: the cleaned model's felt triangles (white before painting), its positions and normals shared
      const C = hatClean.attributes.color, I = hatClean.index.array, felt = i => C.getX(i) > 0.9 && C.getY(i) > 0.9, idx = [];
      for (let t = 0; t < I.length; t += 3) if (felt(I[t]) && felt(I[t + 1]) && felt(I[t + 2])) idx.push(I[t], I[t + 1], I[t + 2]);
      const hg = new THREE.BufferGeometry(); hg.setAttribute('position', hatClean.attributes.position); hg.setAttribute('normal', hatClean.attributes.normal); hg.setIndex(idx);
      introHull.geometry.dispose(); introHull.geometry = hg; introHull.visible = true; }
    g.computeBoundingBox(); const b = g.boundingBox, H = b.max.y - b.min.y; introK = 0.45 / H;
    introMat.uniforms.uY0.value = b.min.y; introMat.uniforms.uH.value = H;
    // E2 (tests): the crown's radius — the felt above 30 % of the height, from the axis; past 1.04 × that is the brim
    const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2, P = g.attributes.position, C = g.attributes.color; let cr = 0;
    for (let i = 0; i < P.count; i++) { if (C.getX(i) > 0.5 && C.getY(i) < 0.35) continue; if ((P.getY(i) - b.min.y) / H > 0.3) cr = Math.max(cr, Math.hypot(P.getX(i) - cx, P.getZ(i) - cz)); }
    introMat.uniforms.uCX.value = cx; introMat.uniforms.uCZ.value = cz; introMat.uniforms.uCrownR.value = cr || 1;
    introHat.position.set(-cx, -b.min.y, -cz); introPivot.scale.setScalar(introK);   // the pivot is the mouth's centre (y min)
    // round F: the mouth's disc a band deep, the opening's own disc at the felt's ring (tests); the red lining only in the band
    const r = 0.160 * H / 0.45; introMat.uniforms.uBand.value = RING + BAND;
    mouthDisc.position.set(cx, b.min.y + (RING + BAND) * H, cz); mouthDisc.rotation.set(-Math.PI / 2, 0, 0); mouthDisc.scale.setScalar(r * 0.99);
    mouthRef.position.set(cx, b.min.y + RING * H, cz); mouthRef.rotation.set(-Math.PI / 2, 0, 0); mouthRef.scale.setScalar(r);
    introAppear = 0; introDive = 0; introTurn = 0; glideK = 0; introMat.uniforms.uOp.value = 0;
  }
  /* round F (F-DESIGN «A entrada», Task 4; the owner: «o chapéu a aparecer de lado num movimento suave e depois virar a abertura para o ecrã
     onde já aparece ao fundo o anfiteatro»). The hat lies in profile, its mouth to the side it came from, its crown ahead: it glides in from
     the left and slows to the centre (GLIDE_MS at least, a cubic ease-out); turning slowly about its own axis all along, and floating a
     little while it waits for the room; then it turns its mouth to us (TURN_MS) and the room shows at the bottom. The camera a little
     above (8°) at the side; through the turn it comes round in front of the mouth, 1.7 m out — the pose the dive starts from */
  const GLIDE_MS = 1200, TURN_MS = 500, DIVE_MS = 600, GLIDE_X = 0.5, SPIN_W = 0.35, WAIT_MS = 3000;
  function introAt(ms) { introAppear = EASE.cam(Math.min(1, ms / 300)); glideK = Math.min(1, ms / GLIDE_MS); introTurn = 0; }   // tests and proofs: the hat at «ms» of its glide
  const introLook = new THREE.Vector3(), qYaw = new THREE.Quaternion(), qTip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), qSpin = new THREE.Quaternion(), AX_Y = new THREE.Vector3(0, 1, 0), hatAxis = new THREE.Vector3();
  let introSpinA = 0, introWaitK = 0;
  function introFrame() {           // then the camera on the hat's axis: 1.7 m out, into its mouth, 0.25 m deep
    introCam.aspect = innerWidth / innerHeight; introCam.fov = lerp(36, 30, introDive); introCam.updateProjectionMatrix();
    // E3 (the creative chat's point 4): a narrow window steps the camera back — round F: from 1.1:1 down (the hat turned to us, its brim
    // 60 % of a 16:10 window, overflowed a phone at 0.568), so the hat keeps ≥ 6 % of margin on each side
    const kD = Math.max(1, 1.1 / introCam.aspect), t = (introHoldT != null ? introHoldT : performance.now() - introT0) / 1000;
    introSpinA = SPIN_W * t;
    if (introFase === 'espera') introWaitK = Math.min(1, introWaitK + 0.03); else if (introFase !== 'deslize') introWaitK = Math.max(0, introWaitK - 0.05);
    const k = EASE.between(introTurn);   // the turn on the house «between» curve
    // the glide starts GLIDE_X m past the frame's left edge, whatever its shape (in metres alone, a phone started it 5.6 half-widths out)
    const halfW = 1.9 * kD * Math.tan(THREE.MathUtils.degToRad(18)) * introCam.aspect, g = 1 - glideK;
    introPivot.position.set(-(halfW + GLIDE_X) * g * g * g, 0.02 * introWaitK * Math.sin(t * 2.2), 0);
    if (introDive > 0) { const zEnd = 0.05 - (RING + BAND) * 0.45 * lerp(0.9, 1, introAppear); introCam.position.set(0, 0, lerp(1.7 * kD, zEnd, introDive)); introCam.lookAt(0, 0, -1); }   // round F: to 5 cm before the mouth's disc, which then fills any frame
    else { introLook.set(0.225 * (1 - k), 0, 0);   // the hat's middle at the glide's end (its crown ahead, +x), then the mouth
      const D = lerp(1.9, 1.7, k) * kD; introCam.position.set(introLook.x, D * Math.tan(THREE.MathUtils.degToRad(8)) * (1 - k), D); introCam.lookAt(introLook); }
    // in profile its mouth square to the line of sight wherever it is on its way (at the frame's edge the plain −90° showed it from behind:
    // 134°), then turned to face the camera
    const bearing = THREE.MathUtils.radToDeg(Math.atan2(introCam.position.x - introPivot.position.x, introCam.position.z - introPivot.position.z));
    qYaw.setFromAxisAngle(AX_Y, THREE.MathUtils.degToRad((bearing - 90) * (1 - k))); qSpin.setFromAxisAngle(AX_Y, introSpinA);
    introPivot.quaternion.copy(qYaw).multiply(qTip).multiply(qSpin);   // the mouth (−y) to the side in profile, to +z (the camera) once turned
    introMat.uniforms.uOp.value = introAppear; introPivot.scale.setScalar(introK * lerp(0.9, 1, introAppear));   // it grows a little as it appears, about its mouth
    // E3: the mouth's disc in the world (the felt's ring at the mouth: its top, 0.03 of the model's 0.45 up, its opening r 0.160), its
    // normal out of the hat — the felt's inside takes the lining's colour only seen through it
    const mu = introMat.uniforms; introPivot.updateMatrixWorld(true);
    mu.uMouthC.value.set(mu.uCX.value, mu.uY0.value + 0.03 * mu.uH.value / 0.45, mu.uCZ.value).applyMatrix4(introHat.matrixWorld);
    mu.uMouthN.value.set(0, -1, 0).transformDirection(introHat.matrixWorld); mu.uMouthR.value = 0.160 * mu.uH.value / 0.45 * introPivot.scale.x;
    const hu = introHullMat.uniforms; hu.uOp.value = introAppear; renderer.getDrawingBufferSize(hu.uRes.value); hu.uW.value = hullW * renderer.getPixelRatio();   // E3: the cut line, hullW CSS px
    hu.uCol.value = (hullCol != null ? hullCol : isPhone() ? 0.33 : Math.max(0.28, 0.38 - 0.1 * (renderer.getPixelRatio() - 1))) * lerp(0.82, 1, k);   // measured: 0.38 on a computer at 1× (a denser screen a touch darker), 0.33 on a phone (at 0.38 its contour read 0.25–0.26); round F: in profile the contour, longer and straighter, read 0.286 — 0.82 of it there
  }
  // round F: the whole descent (DESCENT_MS) or its last part from 5 m (SHORT_MS) — one curve, no jumps (anfie.js descentAt)
  const anDescend = short => { descFrom = short ? SHORT_FROM : 22; const T = short ? SHORT_MS : DESCENT_MS; return tween(short ? 'ultimo-salto' : 'descida-e', T, t => { descMs = T * t; }); };
  function anLand(p, carried) {     // the 360° at eye height in the centre, facing the screen; the hint until the first move
    anState = 'galeria'; anCam = 'galeria'; anYaw = 0; anPitch = 0; galZoom = 0; anFrom = null; anCamK = 1; anHint = true; anTextIn = true;
    const t = performance.now(); log({ name: 'aterra', t }); log({ name: 'texto-entra', t }); anLanded = true; afterLanding();   // round F (Task 9): the guard's reserve from here
    if (carried) enqueue(() => chooseFrom360(p));
  }
  /* round F (F-PLANO Task 3): the room made ready — every program compiled, every picture and every mesh on the GPU, one full frame drawn,
     the film playing and its light read — so the descent's first frame costs what any other does. sliced (the hat in view): in pieces,
     each one after a frame has gone (requestAnimationFrame, then setTimeout 0): the programs asked for in batches of 8 and compiled by the
     browser in the background (KHR_parallel_shader_compile), each picture uploaded alone, each object drawn alone into one pixel (layer
     31, the lights too: its program's own variant, its buffers), the water's mirror last (it draws the room). Not sliced (hidden: the
     dark, the page's veil): at once, the quickest. The throwaway test of 2 Dec (navegacao/TESTE-ENTRADA.md) measured both */
  let prepStats = null, noParallel = false, introSpin = 0, introReady = true;
  const parallelOK = () => !noParallel && !!renderer.extensions.get('KHR_parallel_shader_compile');
  const afterFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  async function prepareRoom(id, { sliced, carried, veilRes = () => {} }) {
    const st = prepStats = { sliced, paralelo: parallelOK(), pior: 0, pedacos: 0, programas: 0, frameInteiro: null, maiores: [] };
    if (sliced) { await afterFrame(); if (id !== entryId) return; }   // the entry's own setup (go) in a task of its own
    log({ name: 'prep-inicio', t: performance.now(), sliced });
    let kind = '';   // the slowest pieces, by kind (tests and the ledger)
    const piece = async fn => { const a = performance.now(), np = renderer.info.programs.length; try { fn(); } catch (e) {} const d = Math.round(performance.now() - a); if (renderer.info.programs.length > np) kind += ' +prog' + (renderer.info.programs.length - np); st.pior = Math.max(st.pior, d); st.pedacos++;
      if (d >= 8) { st.maiores.push(kind + ' ' + d); st.maiores.sort((x, y) => +y.split(' ').pop() - +x.split(' ').pop()); st.maiores.length = Math.min(st.maiores.length, 6); }
      if (sliced) await afterFrame(); return id === entryId; };
    const sv = screen.visible; silkC.visible = true; screen.visible = true; burst.visible = true;
    const mrt = AN.mirrorTarget ? AN.mirrorTarget() : null, inMirror = fn => { const rt = renderer.getRenderTarget(); renderer.setRenderTarget(mrt); try { return fn(); } finally { renderer.setRenderTarget(rt); } };
    if (!sliced) {
      try { renderer.compile(scene, camera); if (renderer.compileAsync) await renderer.compileAsync(scene, camera); if (mrt) inMirror(() => renderer.compile(scene, camera)); } catch (e) {}
      try { warmStrip(); } catch (e) {}   // round G: the strip's and its hat's programs, under the veil (none new at the landing)
      const a = performance.now(); try { renderer.render(scene, camera); } catch (e) {} st.frameInteiro = Math.round(performance.now() - a); veilRes();
    } else {
      const objs = [], lights = [], texs = new Set(), isT = v => v && v.isTexture && !v.isVideoTexture && !v.isRenderTargetTexture;
      scene.traverse(o => { if (o.isLight) lights.push(o); });
      scene.traverseVisible(o => { if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return; objs.push(o);
        for (const m of [].concat(o.material)) { if (!m) continue; for (const k in m) if (isT(m[k])) texs.add(m[k]); if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k] && m.uniforms[k].value; if (isT(v)) texs.add(v); } } });
      const hook = o => o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender; objs.sort((a, b) => hook(a) - hook(b));   // the mirror last
      // objects drawn alone into one pixel (layer 31, the lights too): their program's own variant, their buffers, and ANGLE's vertex
      // shader for their vertex layout (built at the first draw, on the GPU thread)
      const drawAlone = list => { const mask = camera.layers.mask, fcs = list.map(o => o.frustumCulled); lights.forEach(l => l.layers.enable(31)); list.forEach(o => { o.frustumCulled = false; o.layers.enable(31); }); camera.layers.set(31);
        renderer.setScissorTest(true); renderer.setScissor(0, 0, 1, 1);
        try { renderer.render(scene, camera); } finally { renderer.setScissorTest(false); camera.layers.mask = mask; list.forEach((o, i) => { o.layers.disable(31); o.frustumCulled = fcs[i]; }); lights.forEach(l => l.layers.disable(31)); } };
      // under the page's veil, before the hat is seen: what costs most — the large pictures' uploads (≥ 2 Mpx: the light maps, 4096 × 1024;
      // the first 47–76 ms, the next 20–40 on the main thread and as much on the GPU's, which cannot be sliced without cutting the pictures —
      // in the glide they made frames of 55–73 ms) and the stage hats' first draw (~35 ms: ANGLE's vertex shader for their layout). Then the
      // veil may lift
      { const a = performance.now(), area = t => (t.image && t.image.width * t.image.height) || 0, big = [...texs].filter(t => area(t) >= 2e6).sort((x, y) => area(y) - area(x));
        try { for (const t of big) { renderer.initTexture(t); texs.delete(t); }
          const hs = hats.filter(h => h.visible); await Promise.all(hs.map(h => renderer.compileAsync(h, camera, scene).catch(() => {}))); if (id !== entryId) return; drawAlone(hs); } catch (e) {}
        st.veu = Math.round(performance.now() - a); veilRes(); }
      // the programs: three.js's compileAsync waits only for a material's current program, so the screen's variants are asked for and
      // waited for first, the mirror's after — asked for together, the screen's were drawn before they had linked (the GPU thread waited
      // 30–35 ms on ANGLE's «MainLinkLoadEvent»)
      const ask = async (inRT, out) => { kind = inRT ? 'programas do espelho' : 'programas';
        for (let i = 0; i < objs.length; i += 8) if (!await piece(() => { for (const o of objs.slice(i, i + 8)) out.push((inRT ? inMirror(() => renderer.compileAsync(o, camera, scene)) : renderer.compileAsync(o, camera, scene)).catch(() => {})); })) return false;
        return true; };
      const screenW = [], mirrorW = [];
      if (!await ask(false, screenW)) return;
      for (const t of texs) { kind = 'textura ' + ((t.image && t.image.width) || '') + 'x' + ((t.image && t.image.height) || ''); if (!await piece(() => renderer.initTexture(t))) return; }   // the pictures while the programs link
      await Promise.all(screenW); if (id !== entryId) return;
      if (mrt) { if (!await ask(true, mirrorW)) return; await Promise.all(mirrorW); if (id !== entryId) return; }
      for (const o of objs) if ((kind = 'desenho ' + (o.name || (o.parent && o.parent.name) || o.type) + ':' + (o.geometry && o.geometry.attributes.position ? o.geometry.attributes.position.count : 0)) && !await piece(() => drawAlone([o]))) return;
      kind = 'fita'; if (!await piece(() => warmStrip())) return;   // round G: the strip's and its hat's programs (none new at the landing)
      kind = 'frame'; if (!await piece(() => { const a = performance.now(); renderer.render(scene, camera); st.frameInteiro = Math.round(performance.now() - a); })) return;
    }
    silkC.visible = false; screen.visible = sv; burst.visible = false; st.programas = renderer.info.programs.length; log({ name: 'compilado', programas: st.programas });
    // the film too: playing, its first frame already on the GPU (it cost 176 ms in view) — at most 2.5 s
    if (!carried && !filmWait) await new Promise(res => { if (!video.paused && video.readyState >= 2) return res(); const to = setTimeout(res, 2500); video.addEventListener('playing', () => { clearTimeout(to); res(); }, { once: true }); });
    if (id !== entryId) return;
    kind = 'filme'; if (!filmWait && !await piece(() => { vtex.needsUpdate = true; renderer.initTexture(vtex); })) return;   // round G: none while the film waits for the landing log({ name: 'filme-pronto', readyState: video.readyState });
    // the final review of E2: the film's light read once here (its wait for the GPU hidden), so the room lands in it — not in the neutral
    // light that the first reading after the landing then changed
    if (!carried) { const src = screenMat.map === vtex ? video : posterTex.image;
      kind = 'luz do filme'; if (!await piece(() => { if (src && (src.videoWidth || src.width)) { filmCx.clearRect(0, 0, 16, 16); filmCx.drawImage(src, 0, 0, 16, 16); readFilm(); for (let i = 0; i < 3; i++) anFilm[i] = anFilm.target[i]; anFilm.linS = anFilm.lin.slice(); } })) return; }
    log({ name: 'sala-pronta', t: performance.now() });
  }
  // round F (Task 4): the «Loading» once the hat has waited WAIT_MS for the room (gliding or floating); the hat's own dark's after 1 s
  const entryWait = () => introOn && !roomOK && (introFase === 'deslize' || introFase === 'espera') && performance.now() - waitFrom >= WAIT_MS;
  async function anEntry(id, p, carried, gate, roomReady, diveRes = () => {}) {
    await gate; if (id !== entryId) return;
    // round F (Task 5): the glide starts two frames after the page's veil has gone — the first frame Chrome composites then took ~100 ms
    // on a first load (its own compositor's pipelines, Skia and Dawn, cold): dark to dark, the hat still off the frame, and now before it moves
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); if (id !== entryId) return;
    // round F (Task 4): the glide (GLIDE_MS at least) while the room gets ready, a float if it is not ready yet, then the turn — it may
    // start in the glide's last 200 ms, when the hat has slowed to the centre, so nothing ever stops
    roomOK = false; roomReady.then(() => { roomOK = true; }); introT0 = performance.now(); introHoldT = null; introFase = 'deslize'; introPortal = false; introTurn = 0; introDive = 0; introWaitK = 0; waitFrom = introT0; waitLogged = false;
    log({ name: 'entrada-cartola', t: introT0 });
    const glide = tween('deslize', GLIDE_MS, t => { glideK = t; introAppear = EASE.cam(Math.min(1, t * GLIDE_MS / 300)); });
    await new Promise(r => setTimeout(r, GLIDE_MS - 200)); if (id !== entryId) return;
    if (!roomOK) { glide.then(() => { if (id === entryId && !roomOK) introFase = 'espera'; }); await roomReady; if (id !== entryId) return; }
    introFase = 'viragem'; introPortal = true;
    await tween('viragem', TURN_MS, t => { introTurn = t; }); if (id !== entryId) return;
    await glide; introFase = 'mergulho';
    // round F (Task 5): the dive and the descent are one movement. The room behind the mouth starts down as the dive starts (descentAt from
    // its top — or from 5 m for a work brought by the page), so it comes up in the mouth as we go in; the camera speeds up (ease-in) and at
    // the dive's end the mouth's disc fills the frame: the hat goes and the room, the same image, goes on down at the same speed («boca»).
    // No dark, no cut
    anCam = 'descida'; anCamK = 1; anFrom = null; descMs = 0; const T = descFrom === 22 ? DESCENT_MS : SHORT_MS;
    const descent = tween('descida-f', T, t => { descMs = T * t; });
    await tween('mergulho', DIVE_MS, t => { introDive = t * t; }); diveRes(); if (id !== entryId) return;
    introOn = false; introPortal = false; introFase = ''; log({ name: 'boca', t: performance.now() }); dispatchEvent(new Event('anfi:boca'));   // round F2: the page under the hat gives way to Work
    await descent; if (id !== entryId) return;
    anLand(p, carried);
  }
  /* round E (Task 7): the wheel over the room — two fingers on a touchpad look around (pixels: across turns, along tilts), a pinch
     (ctrlKey) changes the lens (45–75°), a classic wheel turns step by step (wheelLook, anfie.js). In the 360° only; in «ver» a small sway
     (±8°) that comes back to the centre within ~600 ms — the room does not turn (reduced motion: none). Elsewhere, and with the case
     study open (the page unlocked, its wheel the page's), it lets the event be: no preventDefault (the creative chat's note 5). */
  // E2 (the creative chat's point 6, minor 15): the wheel is heard over the whole room — the hats' buttons and the portals' names too, not
  // only the canvas — and in every state of it the room takes the event (no page zoom, no sideways «back» in the browser); the filters' row
  // keeps its own sideways scroll. The case study (the page unlocked) keeps its wheel
  (canvas.closest('.k3') || canvas.parentElement || canvas).addEventListener('wheel', e => {
    if (!(anMode || introOn || anDark) || !document.documentElement.classList.contains('stage-lock')) return;   // the hat and its dark too
    if (e.target && e.target.closest && e.target.closest('.k-filters')) return;
    e.preventDefault();
    if (anState === 'fita') { if (strip && strip.phase === 'aberta' && !e.ctrlKey) { const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; strip.glide = null; sFling = null; FS.nudge((e.deltaMode === 1 ? d * 40 : e.deltaMode === 2 ? d * 800 : d) / 240); } return; }   // round G: the strip
    if (anState === 'galeria') { anHint = false; flingF = null; const w = wheelLook(e);   // round F (Task 6): the touchpad takes over from a drag's inertia
      if (w.dfov) { galFov = clamp(camera.fov + w.dfov, 45, 75); galZoom = 1; return; }
      anYaw += w.dyaw; anPitch = clampPitch(anPitch + w.dpitch); return; }
    /* round I: in «ver» the wheel no longer sways the screen (round E's ±8°) — the screen is the player and holds still */
  }, { passive: false });
  /* the gallery: stops at the portals and the oculus; the centred portal lit at 100% playing its clip (a second video: the main
     screen goes to its poster meanwhile, one film at a time), the others at 55% on their posters */
  const portalAngles = () => AN.info.portals.map(o => o.theta).sort((a, b) => a - b);   // the posters are sorted the same way (by angle)
  // the final review (decision 2 of E-DESIGN: in the 360° the filters only filter the portals and the list): a portal whose work is
  // filtered out is no stop, takes no focus or click, and dims
  const portalIn = k => list.includes(projects[k % projects.length]);
  const STOPS = () => [...portalAngles().filter((a, k) => portalIn(k)), 0].sort((a, b) => a - b);
  const portalTone = (k, i) => k === i ? 1 : portalIn(k) ? 0.55 : 0.18;
  const pvideo = document.createElement('video'); pvideo.muted = true; pvideo.loop = true; pvideo.playsInline = true; pvideo.crossOrigin = 'anonymous'; pvideo.preload = 'auto';
  const ptex = new THREE.VideoTexture(pvideo); ptex.colorSpace = THREE.SRGBColorSpace; ptex.flipY = false;   // round I: the posters' UVs are the model's (glTF), as the still covers (round H) — the loops stood upside down
  function setPortalFocus(i) {
    if (i === anPortal) return; anPortal = i;
    AN.posters.forEach((o, k) => { const m = o.material; if (!m.userData.poster) m.userData.poster = m.map; m.map = k === i ? ptex : m.userData.poster; m.color.setScalar(portalTone(k, i)); m.needsUpdate = true; });
    pvideo.pause();
    if (i >= 0) { const p = projects[i % projects.length], clip = p.coverClip != null ? p.coverClip : p.clip; if (clip) { pvideo.src = asset(clip); pvideo.load(); const pr = pvideo.play(); if (pr && pr.catch) pr.catch(() => {}); } else AN.posters[i].material.map = AN.posters[i].material.userData.poster;   // round G: the theme's loop on its wall («Coming soon»: the card stays)
      video.pause(); screenMat.map = posterTex; screenMat.needsUpdate = true; }                    // one film at a time
  }
  function galleryOff() {          // the portals back on their posters at 55%, the main film playing again
    setPortalFocus(-1); AN.posters.forEach((o, k) => { o.material.color.setScalar(portalTone(k, -1)); });
    if (cur) { const pr = video.play(); if (pr && pr.catch) pr.catch(() => {}); }
  }
  function nearestPortal() {
    const ang = portalAngles(); let best = -1, bd = 25;
    ang.forEach((a, k) => { if (!portalIn(k)) return; const d = Math.abs(((anYaw - a) % 360 + 540) % 360 - 180); if (d < bd) { bd = d; best = k; } }); return best;
  }
  function turnTo(yaw, dur = 700, label = 'roda') { flingF = null; const y0 = anYaw, p0 = anPitch; anCam = 'galeria'; anCamK = 1; if (galZoom > 0) unzoom(); return tween(label, dur, t => { const k = EASE.cam(t); anYaw = lerp(y0, yaw, k); anPitch = lerp(p0, 0, k); }); }
  /* C2b · a portal centred (an arrow, Tab, the end of a drag): the camera tilts to its centre and the lens closes (500 ms) until the portal
     fills 30% of the width (65% on a phone); turning again opens it back (300 ms). The lens is worked out from the portal's projected width. */
  let galZoom = 0, galFov = 60;
  function portalBoxPx(k) {
    const o = AN.posters[k]; if (!o) return null; const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox, xs = [], ys = [], v = new THREE.Vector3();
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) { v.set(x, y, z).applyMatrix4(o.matrixWorld).project(camera); xs.push((v.x + 1) / 2 * innerWidth); ys.push((1 - v.y) / 2 * innerHeight); }
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys), pct: Math.round((Math.max(...xs) - Math.min(...xs)) / innerWidth * 1000) / 10 };
  }
  function zoomOn(k) {
    const o = AN.posters[k]; if (!o) return Promise.resolve(); const c = o.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(o.matrixWorld), pos = new THREE.Vector3(...AN.info.cams.galeria.pos);
    const elev = THREE.MathUtils.radToDeg(Math.atan2(c.y - pos.y, Math.hypot(c.x - pos.x, c.z - pos.z))), fOpen = isPhone() ? 84 : AN.info.cams.galeria.fov;
    // the portal's width now (the lens open, already turned to it) → the lens that makes it the target share
    const box = portalBoxPx(k), share = box ? (box.right - box.left) / innerWidth : 0.14, target = isPhone() ? 0.65 : 0.30;
    galFov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(lerp(fOpen, galFov, galZoom)) / 2) * share / target));
    const z0 = galZoom, p0 = anPitch; return tween('zoom', 500, t => { const e = EASE.cam(t); galZoom = lerp(z0, 1, e); anPitch = lerp(p0, elev, e); });
  }
  function unzoom() { const z0 = galZoom, p0 = anPitch; return tween('abre', 300, t => { const e = EASE.cam(t); galZoom = lerp(z0, 0, e); anPitch = lerp(p0, 0, e); }); }
  function portalAtYaw(yaw) { const a = portalAngles(); for (let k = 0; k < a.length; k++) if (portalIn(k) && Math.abs(((yaw - a[k]) % 360 + 540) % 360 - 180) < 1) return k; return -1; }
  function turnStop(d) {           // ← → : the next stop to the left or right (a portal, or the oculus at 0°)
    const st = STOPS(); let best = null; anHint = false;   // round E: the landing's hint goes at the first move
    for (const s of st) for (const w of [-360, 0, 360]) { const a = s + w; if (d > 0 ? a > anYaw + 1 : a < anYaw - 1) if (best == null || (d > 0 ? a < best : a > best)) best = a; }
    return turnTo(best == null ? anYaw : best).then(() => { const k = portalAtYaw(anYaw); return k >= 0 && anState === 'galeria' ? zoomOn(k) : null; });
  }
  /* round F (F-DESIGN «O olhar em volta», Task 6): a drag never takes hold of a screen — it ends where it is let go (C2b's «settle on the
     nearest portal and close the lens» is gone: with a mouse or a finger it held the camera on each screen it passed); a quick one goes on a
     little and slows down (fling, anfie.js: τ 0.35 s, ≤ 1.2 s; none if the hand had stopped). It starts anywhere in the room — the canvas,
     a screen's name, a hat: a press that does not move (≤ 6 px) is still a click (it chooses); one that moves takes the pointer and turns.
     One pointer at a time (a second finger is left out). The same 120° a window's width across and along; the gaze to ±89° (clampPitch) */
  const room = canvas.parentElement, dragHist = [];
  let dragId = null, flingF = null, flingT0 = 0;
  // round J2 (the owner): the cursor no longer turns the 360° at the window's edges (rounds F and F2's oval is gone) — the room moves with a
  // drag (mouse, a touchpad's click, a finger), two fingers on a touchpad and a pinch, the arrows and the themes' names
  room.addEventListener('pointerdown', e => {
    if (!anMode || anState !== 'galeria' || dragId != null) return;
    const t = e.target; if (t !== canvas && !(t.closest && t.closest('.k3-portal, .k3-hat'))) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (t !== canvas && e.pointerType === 'mouse') e.preventDefault();   // no focus from a press (a name's focus turns the camera to its screen); a click still clicks
    dragId = e.pointerId; flingF = null; anHint = false; anDragged = false; if (galZoom > 0) unzoom();
    const x0 = e.clientX, y0 = e.clientY, a0 = anYaw, p0 = anPitch, k = 120 / innerWidth; dragHist.length = 0; dragHist.push([performance.now(), anYaw]);
    const mv = ev => { if (ev.pointerId !== dragId) return;
      if (!anDragged && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 6) { anDragged = true; try { room.setPointerCapture(dragId); } catch (er) {} }
      if (!anDragged) return;
      anYaw = a0 - (ev.clientX - x0) * k; anPitch = clampPitch(p0 + (ev.clientY - y0) * k);
      const now = performance.now(); dragHist.push([now, anYaw]); while (dragHist.length > 2 && now - dragHist[0][0] > 100) dragHist.shift(); };
    const up = ev => { if (ev.pointerId !== dragId) return; dragId = null; removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      if (anDragged && anState === 'galeria' && !reduced() && dragHist.length > 1) { const [ta, ya] = dragHist[0], [tb, yb] = dragHist[dragHist.length - 1];
        flingF = tb > ta && performance.now() - tb < 80 ? fling((yb - ya) / ((tb - ta) / 1000)) : null; flingT0 = performance.now(); } };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up); });
  let filmReads = 0, filmScr = 0, filmLastNow = 0;   // tests only (E2): how many times the film has been read; the gloss last given to the room
  function readFilm() {          // the 16 × 16 picture's mean, in sRGB and in linear light
    filmReads++; const d = filmCx.getImageData(0, 0, 16, 16).data, m = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 256; i++) for (let c = 0; c < 3; c++) { const v = d[i * 4 + c] / 255; m[c] += v; m[c + 3] += v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }
    anFilm.target = [m[0] / 256, m[1] / 256, m[2] / 256]; anFilm.lin = [m[3] / 256, m[4] / 256, m[5] / 256];
  }
  let filmBusy = false;
  function sampleFilm(now) {     // the film's mean colour, read four times a second, smoothed over 400 ms (decision 7)
    const src = screenMat.map === vtex ? video : posterTex.image;
    // E2: not during the entry — the reading waits for the GPU, and on a cold first load the GPU is still busy with it (a trace: a 72 ms
    // GetImageData mid-descent); the film's light holds until the landing
    if (now - anFilmT > 250 && !filmBusy && anState !== 'entrada' && src && (src.videoWidth || src.width)) {
      anFilmT = now;
      // round D3b: the frame comes already shrunk to 16 × 16 and off the frame's own path (createImageBitmap) — drawing the whole video
      // into the readable canvas copied it from the GPU on the spot: 55–79 ms frames every 250 ms on an integrated GPU
      if (typeof createImageBitmap === 'function') { filmBusy = true;
        createImageBitmap(src, { resizeWidth: 16, resizeHeight: 16, resizeQuality: 'low' }).then(bm => { try { filmCx.clearRect(0, 0, 16, 16); filmCx.drawImage(bm, 0, 0); readFilm(); } catch (e) { anFilm.target = null; } finally { bm.close(); filmBusy = false; } },
          () => { anFilm.target = null; filmBusy = false; }); }
      else try { filmCx.drawImage(src, 0, 0, 16, 16); readFilm(); } catch (e) { anFilm.target = null; }
    }
    const tg = anFilm.target || [0.06, 0.06, 0.06];          // no reading (a tainted canvas): the neutral light of phase B
    // round F (Task 5): eased over 400 ms of time, not 1/25 of the way a frame — at 165 Hz that was 145 ms, and after the descent (the light
    // held ~2.5 s, the film on another shot) the gloss stepped 0.005 a frame at the landing
    const kF = Math.min(1, Math.max(0, now - (filmLastNow || now - 16)) / 400); filmLastNow = now;
    for (let i = 0; i < 3; i++) anFilm[i] += (tg[i] - anFilm[i]) * kF;
    // the final review of E2: the film's gloss on the room eased as its light is (it jumped in one frame at the first reading)
    const tl0 = anFilm.lin || [0.005, 0.005, 0.005]; if (!anFilm.linS) anFilm.linS = [0.005, 0.005, 0.005];
    for (let i = 0; i < 3; i++) anFilm.linS[i] += (tl0[i] - anFilm.linS[i]) * kF;
    const on = screen.visible ? holoK() : 0, e = AN.screenMat.uniforms.uEmit.value * on, lin = anFilm.linS;   // round K: the projector off takes the screen's light with it
    // round M (the creative chat's retouch 1): the room is lit by the film's real light, its linear mean — the sRGB mean gave a dark shot
    // ~10 × its light (the wall above the screen brighter than the film). FILM_LIN keeps a bright shot as it was (sRGB ÷ linear ≈ 1.57 there)
    const fl = anFilm.target && anFilm.lin ? anFilm.linS.map(v => v * FILM_LIN) : anFilm;
    AN.setFilm([fl[0] * anFilmK * on, fl[1] * anFilmK * on, fl[2] * anFilmK * on]); AN.setScreen([lin[0] * e, lin[1] * e, lin[2] * e]);
    filmScr = (0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]) * e;   // tests only (E2): the film's gloss on the room, its luminance
  }
  function setLight(k) {                       // 0 «sala acesa» → 1 «espetáculo»
    lightMix = k; if (TH) TH.setLight(k);
    // matched by eye to the Cycles frames: the velvet darker in the show, its base lit by the footlights
    thCloth.uniforms.uAmb.value = lerp(0.22, 0.10, k); thCloth.uniforms.uKey.value = lerp(0.72, 0.45, k); thCloth.uniforms.uFoot.value = lerp(0.18, 0.62, k);
  }
  function setMode(on) {
    thMode = !!(on && TH);
    for (const o of SIMPLE) o.visible = !thMode;
    if (TH) TH.group.visible = thMode;
    SCREEN.c.y = thMode ? 3.74 : 3.9; shown.pos.copy(SCREEN.c);
    // in the theatre the hats take less light: the yellow and the pink, fully lit, read brighter than the film (§14: the film leads)
    hatSpot.intensity = thMode ? 34 : 60; key.intensity = thMode ? 0.32 : 0.6;
  }
  // the framings (decisions of 19–20 Nov): laptop «à porta» / «no lugar» (1180×820 and narrower: a wider lens), phone one
  function thPoses() {
    const asp = innerWidth / innerHeight, wide = asp >= 1.55, V = (x, y, z) => new THREE.Vector3(x, y, z);
    const P = isPhone() ? (p => ({ porta: p, lugar: p }))({ pos: V(0, 2.3, 12), look: V(0, 3.6, -4), fov: 62 })
      : { porta: { pos: V(0, 2.4, 12), look: V(0, 3.6, -4), fov: wide ? 44 : 48 }, lugar: { pos: V(0, 1.6, 9), look: V(0, wide ? 4.1 : 3.8, -4), fov: wide ? 40 : 44 } };
    const f = P.lugar.fov, hfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(f / 2)) * asp), dc = SCREEN.w / 0.86 / (2 * Math.tan(hfov / 2));
    P.case = { pos: V(0, SCREEN.c.y - 0.2, SCREEN.c.z + dc), look: SCREEN.c.clone(), fov: f };
    return P;
  }
  // the descent «à porta» → «no lugar»: 2 400 ms on the house curve, 300 ms after a work has come out of its hat
  function descend() {
    if (!thMode || isPhone() || reduced()) { camT = 1; return Promise.resolve(); }
    camT = 0;
    return new Promise(r => setTimeout(r, 300)).then(() => runTL('descida3d', 2400, t => { camT = EASE.between(t / 2400); }));
  }

  let anNoScreen = false, anStill = false;   // anStill: tests only — the measure of the shafts holds reduced motion's freeze
  let anLean = 0, lowFor = 0, anCountFrom = Infinity;   // the light amphitheatre's guard (see the frame loop): level 0, 1 or 2
  const LEAN_RES = [1, 0.75, 0.6, 0.5];   /* round I: step 3, only from the 24 fps and median guards */ let anSlowTest = 0, anLeanNow = false;   // tests only: anSlowTest — ms of work added to each frame, as a slow GPU would; anLeanNow — the next level at the next frame
  /* round M (M-DESIGN §1, the owner: «só no 360°»): the stars twinkle (not under reduced motion); the shooting star passes only in the
     360° — never in «ver», where the film is watched, nor under reduced motion. skyClock: a test's own time for the calendar */
  let skyClock = null, skyShoots = 0, skyLast = null, skyAllow = false;
  function skyFrame(now) {
    const u = AN.skyU, t = skyClock != null ? skyClock : now / 1000, ev = shootingAt(t);
    skyAllow = anState === 'galeria' && !reduced(); u.uTw.value = reduced() ? 0 : 1;
    if (skyAllow && ev) { u.uShA.value.set(ev.from[0], ev.from[1], ev.from[2], (t - ev.t0) / ev.dur); u.uShB.value.set(ev.to[0], ev.to[1], ev.to[2], 1); if (ev.t0 !== skyLast) { skyLast = ev.t0; skyShoots++; } }
    else u.uShA.value.w = -1;
  }
  /* tests only: what the picture shows, pixel by pixel (an id pass: screen, water, hats, lamps, posters, sky, fog bank, the three
     rings of trees; the rest is the room), with the measures of §15 taken from the real frame */
  function measureAnfi() {
    const gl = renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
    renderer.render(scene, camera); const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    // ids in 8 bits: flat materials are written through the sRGB curve (so their colour is set in sRGB), the cards' shaders raw
    const PAL = { tela: [255, 0, 0], agua: [0, 255, 0], lampadas: [255, 255, 0], portais: [255, 0, 255], ceu: [0, 255, 255], nevoeiro: [255, 255, 255],
      perto: [255, 128, 0], meio: [0, 255, 128], longe: [128, 0, 255], chao: [96, 96, 96], cartola0: [0, 0, 255], cartola1: [0, 0, 128], cartola2: [128, 128, 255], cartola3: [128, 255, 255], lenco: [200, 60, 120] };
    const C = k => new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(PAL[k][0] / 255, PAL[k][1] / 255, PAL[k][2] / 255, THREE.SRGBColorSpace), toneMapped: false });
    const swaps = [], hide = [], black = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false });
    const sw = (o, m) => { swaps.push([o, o.material]); o.material = m; };
    sw(screen, C('tela')); hats.forEach((h, i) => sw(h, C('cartola' + (i % 4)))); if (silk.visible) { const u = silkMat.uniforms; u.uIdOn.value = 1; u.uId.value = new THREE.Color(PAL.lenco[0] / 255, PAL.lenco[1] / 255, PAL.lenco[2] / 255); swaps.push([silk, silkMat, () => { u.uIdOn.value = 0; }]); }
    if (silkC.visible) { const u = silkCMat.uniforms; u.uIdOn.value = 1; u.uId.value = new THREE.Color(PAL.lenco[0] / 255, PAL.lenco[1] / 255, PAL.lenco[2] / 255); swaps.push([silkC, silkCMat, () => { u.uIdOn.value = 0; }]); }   // round E: the cloth silk
    const sRGB = k => new THREE.Color(PAL[k][0] / 255, PAL[k][1] / 255, PAL[k][2] / 255);   // the shaders write their id raw (they return before the sRGB step)
    for (const ls of AN.lampSets) { const u = ls.mat.uniforms; u.uIdOn.value = 1; u.uId.value = sRGB('lampadas'); swaps.push([ls.points, ls.mat, () => { u.uIdOn.value = 0; }]); }
    AN.group.traverse(o => {
      if (!o.isMesh) return; const n = o.name;
      if (o.userData.noId) { hide.push(o); return; }
      if (o === AN.ground && AN.night) {   // round M: the ground cut behind the screen as it is drawn (the summit and the sky's mountains show there)
        sw(o, new THREE.ShaderMaterial({ toneMapped: false, defines: { ...o.material.defines }, uniforms: { uC: { value: sRGB('chao') } },
          vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
          fragmentShader: 'uniform vec3 uC; varying vec3 vW; void main(){\n#ifdef CUT\n  if (abs(degrees(atan(vW.x, -vW.z))) < SECTOR && length(vW.xz) > 9.6) discard;\n#endif\n  gl_FragColor = vec4(uC, 1.0); }' })); return; }
      if (o === AN.ground || (AN.cume && o === AN.cume)) { sw(o, C('chao')); return; }   // round M: the summit is ground
      if (o === AN.sky) sw(o, Object.assign(C('ceu'), { side: THREE.BackSide, depthWrite: false }));
      else if (n.startsWith('SM_Lamp')) sw(o, C('lampadas'));
      // round E: the posters are drawn both sides (setPosters) and seen from inside the shell by their back — a front-only id left them out
      else if (n.startsWith('REF_Portal')) sw(o, Object.assign(C('portais'), { side: THREE.DoubleSide }));
      else if (n.startsWith('SM_Stage_Water')) sw(o, C('agua'));
      else if (n.startsWith('SM_TreeD_')) {               // round D: the 3D forest — LOD 0 (within 24 m) «perto», LOD 1 «longe»
        const u = o.material.uniforms; u.uIdOn.value = 1; u.uId.value = sRGB(n.startsWith('SM_TreeD_near') ? 'perto' : 'longe'); swaps.push([o, o.material, () => { u.uIdOn.value = 0; }]);
      }
      else if (n.startsWith('SM_Tree_') || n.startsWith('SM_FogBank')) {
        const k = n.startsWith('SM_FogBank') ? 'nevoeiro' : { near: 'perto', mid: 'meio', far: 'longe' }[n.slice(8).split('_')[0]], u = o.material.uniforms;
        u.uIdOn.value = 1; u.uId.value = sRGB(k); swaps.push([o, o.material, () => { u.uIdOn.value = 0; }]);
      }
      else if (o.material && o.material.transparent && o.renderOrder === 4) hide.push(o);
      else sw(o, black);
    });
    const hid = hide.filter(o => o.visible);   // round E: only what is on is hidden, and only that comes back (the beams switched off stay off)
    hid.forEach(o => { o.visible = false; }); const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
    const dm = AN.dim; AN.setDim(1, 1);   // round F (Task 8): the ids at full light (they return early anyway)
    renderer.render(scene, camera); const id = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, id); AN.setDim(dm.k, dm.hatK);
    renderer.toneMapping = tm; hid.forEach(o => { o.visible = true; }); for (const [o, m, f] of swaps) { if (f) f(); else o.material = m; }
    const names = Object.keys(PAL), pal = names.map(k => PAL[k]);
    const lum = new Float32Array(W * H), cls = new Uint8Array(W * H);   // 0 the room, 1… the palette, 255 an edge between two (left out)
    for (let i = 0; i < W * H; i++) {
      const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2]; lum[i] = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      const R = id[i * 4], G = id[i * 4 + 1], Bb = id[i * 4 + 2]; if (R + G + Bb < 40) { cls[i] = 0; continue; }
      let best = 0, bd = 1e9; pal.forEach((p, k) => { const d = (p[0] - R) ** 2 + (p[1] - G) ** 2 + (p[2] - Bb) ** 2; if (d < bd) { bd = d; best = k + 1; } });
      cls[i] = bd <= 3 * 24 * 24 ? best : 255;
    }
    const L = names.indexOf('lampadas') + 1, lamp = new Uint8Array(W * H);      // the lamps' mask grows 2 px (glow, antialiased edge)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (cls[y * W + x] === L) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < H && xx >= 0 && xx < W) lamp[yy * W + xx] = 1; }
    const by = {}, hatL = [[], [], [], []], hatRGB = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], q = (a, p) => { if (!a.length) return null; a.sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
    const rest = [], sb = [1e9, 1e9, -1, -1]; let red = 0, silkTop = [0, 0, 0, -1], silkLit = 0; const redBy = {};
    for (let i = 0; i < W * H; i++) {
      if (cls[i] === 255) continue;
      const c = cls[i] ? names[cls[i] - 1] : 'sala', key = c.startsWith('cartola') ? 'cartolas' : c; (by[key] = by[key] || []).push(lum[i]);
      if (c.startsWith('cartola')) hatL[+c.slice(7)].push(lum[i]);
      if (c.startsWith('cartola') && lum[i] > 0.05) { const h = hatRGB[+c.slice(7)]; h[0] += px[i * 4]; h[1] += px[i * 4 + 1]; h[2] += px[i * 4 + 2]; h[3]++; }
      if (c !== 'tela' && c !== 'portais' && !lamp[i] && c !== 'lampadas') rest.push(lum[i]);
      const r = px[i * 4] / 255, g = px[i * 4 + 1] / 255, b = px[i * 4 + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
      if (c === 'lenco') { const xx = i % W, yy = (i - xx) / W; if (xx < sb[0]) sb[0] = xx; if (xx > sb[2]) sb[2] = xx; if (yy < sb[1]) sb[1] = yy; if (yy > sb[3]) sb[3] = yy; }
      if (c === 'lenco') { const R_ = px[i * 4], G_ = px[i * 4 + 1], B_ = px[i * 4 + 2], mx_ = Math.max(R_, G_, B_), sat_ = mx_ ? (mx_ - Math.min(R_, G_, B_)) / mx_ : 0;
        if (sat_ > 0.65 && R_ === mx_ && lum[i] > silkTop[3]) silkTop = [R_, G_, B_, lum[i]]; else if (sat_ <= 0.65 && lum[i] > 0.3) silkLit++; }   // its reddest bright point; lit pixels = a lamp or a strand in front of it
      // the brand red, outside the silk (and the red hat, the fifth): only the silk may be red (criterion 5)
      else if (mx > 0.4 && d / mx > 0.65 && r >= mx) { const hh = (60 * (g - b) / Math.max(d, 1e-6) + 360) % 360; if (hh < 12 || hh > 348) { redBy[c] = (redBy[c] || 0) + 1; if (c !== 'tela' && c !== 'portais') red++; } }   // the films' own colours (screen, portals) are the files', counted apart
    }
    const pct = v => v == null ? null : Math.round(v * 1000) / 10, out = { w: W, h: H };
    out.media_fora_da_tela = pct(rest.reduce((a, b) => a + b, 0) / rest.length); out.fora_p99_9 = pct(q(rest.slice(), 0.999));
    out.tela_p99 = by.tela && by.tela.length > 500 ? pct(q(by.tela.slice(), 0.99)) : null; out.vermelho_pct = Math.round(red / (W * H) * 100000) / 1000;
    out.vermelho_por_classe = redBy;
    // C2b: the silk's shape — its area over the rectangle around it (a flat sheet face-on is 1; a crumpled, tumbling cloth much less)
    if (by.lenco && by.lenco.length > 20) { const ba = (sb[2] - sb[0] + 1) * (sb[3] - sb[1] + 1); out.lenco_forma = { px: by.lenco.length, caixa: [sb[0], H - 1 - sb[3], sb[2], H - 1 - sb[1]], razao: Math.round(by.lenco.length / ba * 100) / 100 }; }
    // the silk's own brightest point, without the lamps and strands that hang in front of it and add their light (criterion 5)
    // round E: how much of the screen's rectangle the silk covers (the id pass; the screen's corners projected)
    if (silkC.visible) { const c = screen.position, sx = SCREEN.w / 2 * screen.scale.x, sy = SCREEN.h / 2 * screen.scale.y, xs = [], ys = [], v = new THREE.Vector3();
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { v.set(c.x + a * sx, c.y + b * sy, c.z).project(camera); xs.push((v.x + 1) / 2 * W); ys.push((v.y + 1) / 2 * H); }   // buffer rows run from the bottom
      const x0 = Math.max(0, Math.ceil(Math.min(...xs))), x1 = Math.min(W - 1, Math.floor(Math.max(...xs))), y0 = Math.max(0, Math.ceil(Math.min(...ys))), y1 = Math.min(H - 1, Math.floor(Math.max(...ys)));
      const Lc = names.indexOf('lenco') + 1; let n = 0, k = 0; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { k++; if (cls[y * W + x] === Lc) n++; }
      out.lenco_sobre_tela = k ? Math.round(n / k * 1000) / 1000 : null;
      // E3: the screen's central box (40 % × 40 %) — the swap must never leave it in view
      const cx0 = Math.round(x0 + (x1 - x0) * 0.3), cx1 = Math.round(x0 + (x1 - x0) * 0.7), cy0 = Math.round(y0 + (y1 - y0) * 0.3), cy1 = Math.round(y0 + (y1 - y0) * 0.7); let nc = 0, kc = 0;
      for (let y = cy0; y <= cy1; y++) for (let x = cx0; x <= cx1; x++) { kc++; if (cls[y * W + x] === Lc) nc++; } out.lenco_centro = kc ? Math.round(nc / kc * 1000) / 1000 : null; }
    // E2 (the creative chat's correction to Task 5): the cloth's own colour is measured with the sheen off — the sheen is light on it (≤ 66/255)
    if (silk.visible || silkC.visible) { const off = [], sv = silkCMat.uniforms.uSheen.value; silkCMat.uniforms.uSheen.value = 0; AN.group.traverse(o => { if (o.visible && (o.userData.noId || o.isPoints)) { off.push(o); o.visible = false; } }); renderer.render(scene, camera); const sp = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, sp); off.forEach(o => { o.visible = true; }); silkCMat.uniforms.uSheen.value = sv;
      // round E: the silk's inside only (its 8 neighbours silk too) — an antialiased edge over the bright screen mixed the two ([205, 69, 72])
      const L_ = names.indexOf('lenco') + 1, inside = i => { const x = i % W; if (x < 1 || x > W - 2 || i < W || i >= W * (H - 1)) return false; for (const o of [-W - 1, -W, -W + 1, -1, 1, W - 1, W, W + 1]) if (cls[i + o] !== L_) return false; return true; };
      let top = [0, 0, 0], tl = -1; for (let i = 0; i < W * H; i++) if (cls[i] === L_ && inside(i)) { const l = 0.2126 * sp[i * 4] + 0.7152 * sp[i * 4 + 1] + 0.0722 * sp[i * 4 + 2]; if (l > tl) { tl = l; top = [sp[i * 4], sp[i * 4 + 1], sp[i * 4 + 2]]; } }
      out.lenco_sozinho = { mais_claro: top, dif_max: Math.max(Math.abs(top[0] - 224), Math.abs(top[1] - 39), Math.abs(top[2] - 39)) }; }
    if (silkTop[3] >= 0) out.lenco = { px: (by.lenco || []).length, luzes_a_frente_px: silkLit, mais_claro: silkTop.slice(0, 3), dif_max: Math.max(Math.abs(silkTop[0] - 224), Math.abs(silkTop[1] - 39), Math.abs(silkTop[2] - 39)) };
    // round E: where the portals' pixels are (CSS px, from the top), to hold them inside the posters' own boxes
    { const P_ = names.indexOf('portais') + 1, b = [1e9, 1e9, -1, -1]; for (let i = 0; i < W * H; i++) if (cls[i] === P_) { const x = i % W, y = H - 1 - (i - x) / W; if (x < b[0]) b[0] = x; if (x > b[2]) b[2] = x; if (y < b[1]) b[1] = y; if (y > b[3]) b[3] = y; }
      out.portais_caixa = b[2] < 0 ? null : { left: Math.round(b[0] * innerWidth / W), right: Math.round((b[2] + 1) * innerWidth / W), top: Math.round(b[1] * innerHeight / H), bottom: Math.round((b[3] + 1) * innerHeight / H) }; }
    out._cls = cls; out._names = names; out._lum = lum; out._px = px;
    out.classes = {}; for (const [k, v] of Object.entries(by)) out.classes[k] = { n: v.length, mediana: pct(q(v.slice(), 0.5)), p99: pct(q(v.slice(), 0.99)) };
    const md = k => out.classes[k] ? out.classes[k].mediana : null, fundo = [md('ceu'), md('nevoeiro'), md('chao')].filter(v => v != null);
    out.oculo = { perto: md('perto'), meio: md('meio'), longe: md('longe'), fundo_min: fundo.length ? Math.min(...fundo) : null };
    out.oculo.troncos_mais_escuros = ['perto', 'meio', 'longe'].every(k => out.oculo[k] == null || out.oculo.fundo_min == null || out.oculo[k] < out.oculo.fundo_min);
    // where the water is, in the 32 × 20 blocks of criterion 9 (image rows from the top), so the sheet can show the criterion without it
    // (round E: and where the portals are — criterio9_d leaves both out; site_shots_d's oval mask stays as the check)
    for (const [k, key] of [['agua', 'blocos_agua'], ['portais', 'blocos_portais']]) { const A = names.indexOf(k) + 1, wb = new Float32Array(640); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (cls[y * W + x] === A) wb[Math.min(19, Math.floor((H - 1 - y) * 20 / H)) * 32 + Math.min(31, Math.floor(x * 32 / W))]++;
      const per = (W / 32) * (H / 20); out[key] = Array.from(wb, v => Math.round(v / per * 100) / 100); }
    // the hats' size on screen: the widest row of each (px), for the brim against the render
    out.cartolas_largura_px = [0, 1, 2, 3].map(j => { const c = names.indexOf('cartola' + j) + 1; let best = 0; for (let y = 0; y < H; y++) { let a = -1, b = -1; for (let x = 0; x < W; x++) if (cls[y * W + x] === c) { if (a < 0) a = x; b = x; } if (a >= 0) best = Math.max(best, b - a + 1); } return best || null; });
    const hue = ([r, g, b]) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn || 1e-6; let h = mx === r ? (g - b) / d : mx === g ? 2 + (b - r) / d : 4 + (r - g) / d; return (h * 60 + 360) % 360; };
    const BRAND = ['#fbae9c', '#81cfe3', '#ffc718', '#2f77b1'].map(x => [parseInt(x.slice(1, 3), 16), parseInt(x.slice(3, 5), 16), parseInt(x.slice(5, 7), 16)]);
    out.cartolas_tom = hatRGB.map((h, i) => { if (!h[3]) return null; const c = [h[0] / h[3], h[1] / h[3], h[2] / h[3]], dh = Math.abs(((hue(c) - hue(BRAND[i])) + 540) % 360 - 180); return { tom: Math.round(hue(c)), marca: Math.round(hue(BRAND[i])), desvio: Math.round(dh * 10) / 10 }; });
    // review of C1b: each hat between 12 and 30% (its median), its saturation ≥ 70% of the Brand Kit colour's
    const satv = ([r, g, b]) => { const mx = Math.max(r, g, b); return mx ? (mx - Math.min(r, g, b)) / mx : 0; };
    out.cartolas_lum = hatL.map(a => pct(q(a.slice(), 0.5)));
    out.cartolas_sat = hatRGB.map((h, i) => h[3] ? Math.round(satv([h[0] / h[3], h[1] / h[3], h[2] / h[3]]) / satv(BRAND[i]) * 100) / 100 : null);
    out.lampadas_px = AN.corePx(camera, H, renderer.getPixelRatio());   // the largest core of the spiral and of the strand tips (px)
    return out;
  }
  /* state */
  let list = projects.slice(), index = -1, cur = null, camK = 0, caseK = 0, curtainK = 1, active = false, seenOpen = false, dolly = 0;
  const pointer = { x: 0, y: 0 }, cam = { x: 0, y: 0 };
  const shown = { pos: SCREEN.c.clone(), scale: 1, op: 0 };
  addEventListener('pointermove', e => { pointer.x = e.clientX / innerWidth * 2 - 1; pointer.y = e.clientY / innerHeight * 2 - 1; }, { passive: true });

  let hatsX = 0;                     // world x of the row's centre (laptop: under 68% of the width, clear of the text; phone: centred)
  function hatSlot(i, n) { return (i - (n - 1) / 2) * 1.1; }
  function layoutHats(t = 1) { const vis = hats.filter(h => list.includes(projects[h.userData.i])); vis.forEach((h, k) => { h.userData.tx = hatSlot(k, vis.length); }); }
  function hatMouth(h) { return new THREE.Vector3(h.position.x, h.position.y + 0.43, h.position.z); }

  /* media */
  let loadId = 0;
  function show(p) {
    cur = p; const id = ++loadId;
    const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => { if (id !== loadId) return; if (posterTex.image && (posterTex.image.width !== im.width || posterTex.image.height !== im.height)) posterTex.dispose(); posterTex.image = im; posterTex.needsUpdate = true;   /* a poster of another size: the GPU copy is reallocated */ if (screenMat.map !== vtex || video.readyState < 2) { screenMat.map = posterTex; reflMat.uniforms.map.value = posterTex; screenMat.needsUpdate = true; } };
    im.src = asset(p.poster);
    const ready = posterReady.get(asset(p.poster));   // C2b: a poster already decoded (the card's) goes on the screen in this same frame, never the last work's
    if (ready) { if (posterTex.image && (posterTex.image.width !== ready.width || posterTex.image.height !== ready.height)) posterTex.dispose(); posterTex.image = ready; posterTex.needsUpdate = true; }
    screenMat.map = posterTex; reflMat.uniforms.map.value = posterTex; screenMat.needsUpdate = true;   // the poster until the new film plays
    // round G: a theme's film in HLS (≤ 720p: a texture), a plain clip otherwise; a film already given is not given again (C2b). In the
    // amphitheatre's entry the film waits for the landing (its poster meanwhile): nothing of it in the room's own load
    const want = p.film ? asset(p.film) : p.clip ? asset(p.clip) : '';
    if (filmOf(video) !== want || filmWait) { video.pause(); if (p.film && anMode && !anLanded) { filmWait = want; stopFilm(video); video.removeAttribute('src'); video.load(); }
      else { filmWait = null; playFilm(video, want, { maxHeight: 720 }).then(() => { if (cur === p && want) { const pr = video.play(); if (pr && pr.catch) pr.catch(() => {}); } }); } }
    else if (want) { const pr = video.play(); if (pr && pr.catch) pr.catch(() => {}); }
    onShown && onShown(p, list.indexOf(p), list.length);
  }
  video.addEventListener('playing', () => { screenMat.map = vtex; reflMat.uniforms.map.value = vtex; screenMat.needsUpdate = true; });
  /* round G: what waits for the landing — the big screen's film (HLS), then the walls' covers, one per idle moment (each a texture upload) */
  let filmWait = null, wallsDone = false;
  const wallTex = projects.map(() => { const c = document.createElement('canvas'); c.width = c.height = 2; const g = c.getContext('2d'); g.fillStyle = '#0c0c10'; g.fillRect(0, 0, 2, 2); const t = new THREE.Texture(c); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; });
  // round G (Task 4): each of these is a 40–70 ms frame (hls.js read and started, a cover's upload, a strip's picture built and uploaded):
  // one at a time, with the room at rest — REST_MS after the landing, REST_GAP apart, never in a gesture, its inertia, a tween or the strip
  const REST_MS = 900, REST_GAP = 300, restQ = []; let restT = 0, restTimer = 0, landT = 0;
  function atRest(f) { restQ.push(f); if (!restTimer) restTimer = setTimeout(restTick, 150); }
  function restTick() {
    restTimer = 0; if (!restQ.length) return; const now = performance.now();
    const ok = active && anLanded && anState !== 'entrada' && dragId == null && !flingF && !busy() && !strip && now - landT >= REST_MS && now - restT >= REST_GAP;
    if (ok) { restT = now; const f = restQ.shift(); try { f(); } catch (e) {} }
    if (restQ.length) restTimer = setTimeout(restTick, ok ? REST_GAP : 150);
  }
  function setWallImage(k, im) { const t = wallTex[k]; t.flipY = false;   // round H (Task 1): the posters' UVs are the model's (glTF: no flip) — with the default flip the covers stood upside down
    if (t.image && (t.image.width !== im.width || t.image.height !== im.height)) t.dispose(); t.image = im; t.needsUpdate = true; try { renderer.initTexture(t); } catch (e) {} }
  function afterLanding() {
    landT = performance.now();
    if (filmWait) atRest(() => { if (!filmWait) return; const u = filmWait, p = cur; filmWait = null; playFilm(video, u, { maxHeight: 720 }).then(() => { if (cur === p) { const pr = video.play(); if (pr && pr.catch) pr.catch(() => {}); } }); });
    projects.forEach(posterOf);   // the cards' posters, now the room is down (decoded off the main thread)
    if (wallsDone) return; wallsDone = true;
    projects.forEach((p, k) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.decoding = 'async'; im.onload = () => atRest(() => setWallImage(k, im)); im.src = asset(p.cover || p.poster); });
    atRest(() => projects.forEach(p => { if (p.theme && p.theme.videos.length) stripPosters(p); }));   // round G: the strips' small posters (each strip's picture built at rest too)
  }

  /* timelines */
  const tl = { name: null, t: 0, dur: 0, start: 0, render: null, done: null };
  const queue = [];
  function runTL(name, dur, render) {
    // the final review of E2: a timeline started over a running one (the case study's Back over a silk swap) first finishes that one — its
    // last frame drawn and its promise kept — or the job waiting on it never ended and the queue stood still for good
    if (tl.render) { const r = tl.render, d = tl.done, n = tl.name; tl.render = null; tl.done = null; try { r(tl.dur); } catch (e) {} log({ name: n, dir: 1, end: performance.now(), took: Math.round(performance.now() - tl.start), cortada: true }); d && d(); }
    return new Promise(res => { tl.name = name; tl.dur = dur; tl.start = performance.now(); tl.render = render; tl.done = res; log({ name, dir: 1, start: tl.start }); render(0); });
  }
  function tick() {
    if (!tl.render) return;
    const t = Math.min(tl.dur, performance.now() - tl.start); tl.render(t);
    if (t >= tl.dur) { const d = tl.done, n = tl.name; tl.render = null; tl.done = null; log({ name: n, dir: 1, end: performance.now(), took: Math.round(performance.now() - tl.start) }); d && d(); next(); }
  }
  // one job at a time: a job that is not a timeline (a camera journey, the opening, a compile) also holds the queue until it ends
  let running = false;
  async function next() { if (running || tl.render || !queue.length) return; running = true; const job = queue.shift(); try { await job(); } catch (e) { console.warn('[mockup] stage job', e); } finally { running = false; } next(); }
  function enqueue(job) { queue.push(job); next(); }
  const busy = () => running || !!tl.render || queue.length > 0 || tweens.length > 0;

  // «da cartola» on the stage: the hat tilts, a glowing card rises on an arc and grows into the screen (1100 ms), 120 motes
  /* C2b · the amphitheatre's «da cartola»: a card of its own — the new work's poster — rises out of the hat clicked (0.3 m wide at its
     mouth) and flies on a low arc into the oculus, landing at 700 ms of the swap's 1 100 (C2c). The film on the screen stays until the card
     is almost there and fades in the 250 ms before it lands: the oculus is never empty. As it lands the screen takes the new work (the same
     poster, then its film) and the title changes. */
  let card = null, cardTex = null, cardLoad = 0;
  const posterImg = new Map(), posterReady = new Map();     // every work's poster, decoded ahead: the card leaves the hat the moment it is clicked
  // round G (final review): keyed by the poster's address — a theme's item changes its poster with the video chosen
  function posterOf(p) { const u = asset(p.poster); if (!posterImg.has(u)) { const im = new Image(); im.crossOrigin = 'anonymous'; im.src = u; posterImg.set(u, (im.decode ? im.decode().then(() => im, () => im) : new Promise(r => { im.onload = im.onerror = () => r(im); })).then(x => { if (x.naturalWidth) posterReady.set(u, x); return x; })); } return posterImg.get(u); }
  // round E: hi — the hat it comes out of (drawn by lot, or the one clicked); none: the work's own. E2: follow(t, cardPosition, landed) —
  // called every frame of the flight (the camera that follows the card), and once more as it lands
  function cardFromHat(i, p, hi = null, follow = null) {
    const h = hats[hi != null ? hi : projects.indexOf(p)], m = hatMouth(h), S0 = SCREEN.c.clone(), ctrl = new THREE.Vector3((m.x + S0.x) / 2, 6.4, (m.z + S0.z) / 2);   // C2c: a lower arc (z +1.2 → 0): it no longer swells in front of the screen
    if (!card) { cardTex = new THREE.Texture(); cardTex.colorSpace = THREE.SRGBColorSpace; const mat = AN.screenMat.clone(); mat.uniforms.map.value = cardTex; mat.uniforms.uOp.value = 1;
      card = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), mat); card.visible = false; card.renderOrder = 2; scene.add(card); }
    if (reduced()) return runTL('fade', T_FADE, t => { if (t >= T_FADE / 2 && cur !== p) { show(p); index = i; } shown.op = Math.abs(t / T_FADE - 0.5) * 2; });
    const id = ++cardLoad;
    return posterOf(p).then(im => {
      if (id !== cardLoad) return;
      if (cardTex.image && (cardTex.image.width !== im.width || cardTex.image.height !== im.height)) cardTex.dispose(); cardTex.image = im; cardTex.needsUpdate = true;
      // E2 (the creative chat's point 3): the card leaves the hat 0.6 m wide and grows slowly at first (k²), so it is seen whole as it comes out
      burst.visible = true; burstMat.uniforms.uO.value.copy(m); strandsFlash(); const s0 = 0.6 / SCREEN.w, s1 = AN_SCALE;
      // C2c: the flight takes about 60% of the 1 100 ms — the card lands on the screen at 700 ms; the title changes the moment it lands
      const LAND = 700; let landed = false;
      return runTL('fromHat3d', T_OUT, t => {
        h.userData.tilt = Math.sin(fit(t, 0, 420) * Math.PI) * 0.35; h.userData.trick = t < T_OUT - 150 ? 1 : 0;   // the final review: the hat drawn tilts and glows (decision 1)
        if (landed) return;
        const k = EASE.cam(fit(t, 80, LAND)), a = 1 - k;
        card.visible = t < LAND; card.position.set(a * a * m.x + 2 * a * k * ctrl.x + k * k * S0.x, a * a * m.y + 2 * a * k * ctrl.y + k * k * S0.y, a * a * m.z + 2 * a * k * ctrl.z + k * k * (S0.z + 0.04));
        card.scale.setScalar(lerp(s0, s1, k * k)); card.material.uniforms.uOp.value = fit(t, 0, 80);
        // E3 (the creative chat's point 3): for the first third of the flight the card faces the camera (upright), then turns to the screen's
        // plane as it lands (a slerp on EASE.cam) — seen edge-on from a hat at the side it read as a blade, not a film
        card.lookAt(camera.position); const kr = EASE.cam(fit(t, LAND / 3, LAND)); if (kr > 0) card.quaternion.slerp(_qScreen, kr);
        shown.op = 1 - fit(t, LAND - 250, LAND);                                // the old film, under the card's arrival
        burstMat.uniforms.uK.value = fit(t, 0, 700); burst.visible = t < 700;
        if (follow) follow(t, card.position, t >= LAND);
        if (t >= LAND) { landed = true; burst.visible = false; show(p); index = i; shown.pos.copy(S0); shown.scale = 1; shown.op = 1; card.visible = false; log({ name: 'carta-assenta', t: performance.now() }); }
      });
    });
  }
  /* round E (E-DESIGN «Escolher um projeto»): a work chosen in the 360° — the camera turns and looks down at a hat drawn by lot (never the
     last one; a hat clicked: that one), with the lens open (700 ms; 1 300 ms from over 120° away); the work's card leaves it. E2 (the
     creative chat's point 3): the camera follows the card, aimed at it every frame of its flight (eased in from the hat over 120 ms), to
     the screen; as it lands, the camera goes to the viewing pose «ver» (1 400 ms). The work already on the screen: straight to «ver». */
  let lastHat = -1;
  async function chooseFrom360(p, hi = null) {
    if (!anMode || anState !== 'galeria' || !p || !list.includes(p)) return;
    anState = 'escolha'; galleryOff(); anHint = false;
    if (p !== cur && reduced()) { await camTo('ver', 1400, 'para-ver'); await cardFromHat(list.indexOf(p), p); }   // round E Task 6: reduced motion — a fade, no hat
    else if (p !== cur) {
      const h = hi != null ? hi : pickHat(lastHat, Math.min(4, hats.length)); lastHat = h;
      const m = hatMouth(hats[h]), a = aimAt(AN.info.cams.galeria.pos, [m.x, m.y, m.z]), d = ((a.yaw - anYaw) % 360 + 540) % 360 - 180, y0 = anYaw, p0 = anPitch, z0 = galZoom;
      anCam = 'galeria'; anCamK = 1; anFrom = null;
      await tween('ao-chapeu', Math.abs(d) > 120 ? 1300 : 700, t => { const k = EASE.cam(t); anYaw = y0 + d * k; anPitch = lerp(p0, a.pitch, k); galZoom = lerp(z0, 0, k); });
      log({ name: 'chapeu', i: h, t: performance.now() });
      const g = AN.info.cams.galeria.pos, y1 = anYaw, p1 = anPitch; let landRes; const landed = new Promise(r => { landRes = r; });
      const fly = cardFromHat(list.indexOf(p), p, h, (t, c, done) => {
        if (done) { landRes(); return; }
        const q = aimAt(g, [c.x, c.y, c.z]), k = EASE.cam(Math.min(1, t / 120));
        anYaw = y1 + (((q.yaw - y1) % 360 + 540) % 360 - 180) * k; anPitch = lerp(p1, q.pitch, k); });
      await Promise.race([landed, fly]); await camTo('ver', 1400, 'para-ver'); await fly;
    } else await camTo('ver', 1400, 'para-ver');
    galZoom = 0; anState = 'ver'; log({ name: 'ver', t: performance.now() });
  }
  /* round G (G-DESIGN «A fita», Task 3): a theme's wall clicked — a hat drawn by lot rises into the frame's lower right (the lower centre on
     a phone), tips over toward the film, and the film comes out of its mouth (filmstrip.js) until the theme's first video is at the centre.
     The strip and that hat are drawn over the room — a scene of their own, the depth cleared (held in front of the camera they would go into
     the floor) — the room dimmed behind them as for «ver». Scrolling runs the film along its fixed path, in and out of the hat; the centre
     frame plays its loop (one video at a time). A frame chosen: the film goes back into the hat, the hat down, the video to the big screen
     («ver»). Esc or a click outside the strip and the hat: back to where it was opened from. Film (no videos): «Coming soon», no strip. */
  const stripScene = new THREE.Scene(), stripRig = new THREE.Group(); stripRig.matrixAutoUpdate = false; stripScene.add(stripRig);
  stripScene.add(new THREE.AmbientLight(0xffffff, 0.45 * Math.PI));
  const magic = createHatMagic({ reduced }); stripScene.add(magic.group);   // round H (Task 4): the magic at the hat's mouth
  const _mp = new THREE.Vector3(), _md = new THREE.Vector3();
  function placeMagic() { if (!FS) return; syncRig(); _mp.copy(FS.mouth.pos).applyMatrix4(camera.matrixWorld); _md.copy(FS.mouth.dir).transformDirection(camera.matrixWorld); magic.place(_mp, _md, FS.W * 0.55); }
  { const l = new THREE.DirectionalLight(0xfff1e2, 2.4); l.position.set(-1.2, 2.2, 1.0); l.target.position.set(0, 0, -3); stripRig.add(l, l.target); }
  /* round I2: the strip's hat with the stage hats' clean brim (trimFirst, round H) — without it, specks of its colour in the black edge */
  const proxyMat = trimFirst(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, transparent: true }));
  const proxy = new THREE.Mesh(hats[0].geometry, proxyMat); proxy.visible = false; proxy.renderOrder = 4; stripRig.add(proxy);
  let FS = null, strip = null, stripDim = 0, stripSoon = 0, sFling = null, sDrag = null, sWant = -1, sAt = 0;
  const stripLast = new Map(), atlases = new Map(), onIdle = f => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 1500 }) : setTimeout(f, 200));
  const svideo = document.createElement('video'); svideo.muted = true; svideo.loop = true; svideo.playsInline = true; svideo.crossOrigin = 'anonymous'; svideo.preload = 'auto';
  const stex = new THREE.VideoTexture(svideo); stex.colorSpace = THREE.SRGBColorSpace;
  svideo.addEventListener('playing', () => { if (FS && strip && +svideo.dataset.i === sWant) { FS.uni.uVid.value = stex; FS.uni.uVidIdx.value = sWant; FS.uni.uVidOn.value = 1; } });
  function makeStrip() {
    if (!FS) FS = createFilmStrip({ camera: { get aspect() { return camera.aspect; }, get fov() { return camera.fov; }, add: o => stripRig.add(o), remove: o => stripRig.remove(o) }, frame: filmFrame });
    else if (filmFrame) FS.setFrame(filmFrame);
    return FS;
  }
  const syncRig = () => { stripRig.matrix.copy(camera.matrixWorld); stripRig.matrixWorldNeedsUpdate = true; stripRig.updateMatrixWorld(true); };
  // a theme's small posters, at low priority (after the landing), packed into one texture once they are all in
  function stripPosters(p) {
    let a = atlases.get(p.key); if (a) return a;
    const vids = p.theme.videos; a = { imgs: vids.map(() => null), tex: null, cols: 4, rows: Math.max(1, Math.ceil(vids.length / 4)), left: vids.length }; atlases.set(p.key, a);
    vids.forEach((v, i) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.decoding = 'async'; try { im.fetchPriority = 'low'; } catch (e) {}
      im.onload = im.onerror = () => { if (im.naturalWidth) a.imgs[i] = im; if (--a.left === 0) (strip && strip.p === p ? onIdle : atRest)(() => buildA(a)); }; im.src = asset(media(v.id, 'poster-s.jpg')); });
    return a;
  }
  function buildA(a) {
    const b = buildAtlas(a.imgs), old = a.tex; a.tex = b.tex; a.cols = b.cols; a.rows = b.rows; try { renderer.initTexture(a.tex); } catch (e) {}
    if (FS && strip && atlases.get(strip.p.key) === a) { FS.uni.uAtlas.value = a.tex; FS.uni.uCols.value = a.cols; FS.uni.uRows.value = a.rows; }
    if (old) old.dispose();
  }
  // the strip's and the hat's programs made ready while nothing happens (no compile at the first open)
  function warmStrip() {
    if (!anMode || !AN || strip) return; makeStrip(); FS.layout(); proxy.geometry = proxyGeo(0); FS.group.visible = proxy.visible = true; syncRig();
    magic.group.visible = true; try { renderer.compile(stripScene, camera); } catch (e) {} FS.group.visible = proxy.visible = false; magic.group.visible = false;   /* round H: the magic's programs with the strip's */
  }
  // the hat in the camera's space (its mouth at the model's foot, −Y: a hat resting on its brim): from under the frame, upright, up to the strip's mouth (its mouth a little along the path, so the film
  // starts inside it), tipped toward the film. fly: 0 → 1 (it rises over the first ¾, tips over from ⅓)
  const _hu = new THREE.Vector3(0, -1, 0), _hq = new THREE.Quaternion(), _hq0 = new THREE.Quaternion(), _hc = new THREE.Vector3(), _hm = new THREE.Vector3();
  function proxyPose(fly) {
    const g = proxy.geometry; if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox, k = (FS.tall ? 1.6 : 2.0) * FS.W / Math.max(1e-6, b.max.x - b.min.x), dir = FS.mouth.dir;   // the brim twice the film's width (the film fits the mouth); a phone's narrower
    _hq.setFromUnitVectors(_hu, dir); _hc.set((b.min.x + b.max.x) / 2 * k, b.min.y * k, (b.min.z + b.max.z) / 2 * k).applyQuaternion(_hq);
    _hm.copy(FS.mouth.pos).addScaledVector(dir, MOUTH_IN * FS.L).sub(_hc);                    // the hat's origin at its place by the strip
    const f = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), z = -_hm.z, kp = EASE.cam(fit(fly, 0, 0.75)), kr = EASE.cam(fit(fly, 0.35, 1));
    proxy.position.set(_hm.x, lerp(-f * z - (b.max.y - b.min.y) * k * 1.2, _hm.y, kp), _hm.z);
    proxy.quaternion.copy(_hq0.identity()).slerp(_hq, kr); proxy.scale.setScalar(k);
  }
  // the hat seen close: the model cleaned as for the entry (cleanHat: no crack at the mouth's ring), painted in the stage hat's colour
  const proxyGeos = new Map();
  function proxyGeo(h) { if (!hatRaw) return hats[h].geometry; const c = HAT_COLOURS[h % HAT_COLOURS.length]; if (!proxyGeos.has(c)) proxyGeos.set(c, paintHat(hatClean || (hatClean = cleanHat(hatRaw)), c)); return proxyGeos.get(c); }
  function playLoop(i) {
    const v = strip.p.theme.videos[i]; sWant = i; FS.uni.uVidOn.value = 0; svideo.dataset.i = i;
    svideo.src = asset(media(v.id, 'loop.mp4')); svideo.load(); const pr = svideo.play(); if (pr && pr.catch) pr.catch(() => {});
  }
  // round K: the projector's hidden switch — off: the beam goes out, the screen fades away and its film stops; on: back, the film again
  function holoSet(v) { if (!HOLO || HOLO.on === v) return; HOLO.set(v); if (!v) video.pause(); else if (video.getAttribute('src') || filmOf(video)) { player.keepPlaying(); const pr = video.play(); if (pr && pr.catch) pr.catch(() => {}); } }   /* keepPlaying: the click's own sound unlock would pause it again */
  function stopLoop() { svideo.pause(); if (svideo.getAttribute('src')) { svideo.removeAttribute('src'); svideo.load(); } sWant = -1; sAt = 0; if (FS) FS.uni.uVidOn.value = 0; }
  async function openStrip(p, back = false) {
    if (!anMode || !AN || !p || strip || !(anState === 'galeria' || anState === 'ver')) return;
    const vids = p.theme ? p.theme.videos : [];
    if (!vids.length) { stripSoon = performance.now(); log({ name: 'fita-em-breve', t: stripSoon }); return; }
    if (galZoom > 0) { anState = 'fita'; await unzoom(); await new Promise(r => requestAnimationFrame(r)); anState = 'galeria'; if (strip || !active) return; }   // final review: a zoomed wall's lens opens first — the strip is laid out at the lens it keeps
    const from = anState; anState = 'fita'; anHint = false; flingF = null;
    if (from === 'galeria') setPortalFocus(-1);
    video.pause(); pvideo.pause();
    makeStrip(); FS.layout(); FS.n = vids.length; const A = stripPosters(p); if (!A.tex) buildA(A);
    FS.uni.uAtlas.value = A.tex; FS.uni.uCols.value = A.cols; FS.uni.uRows.value = A.rows; FS.uni.uVidOn.value = 0; FS.uni.uFade.value = 1;
    const i0 = back && stripLast.has(p.key) ? Math.min(vids.length - 1, stripLast.get(p.key)) : 0, h = pickHat(lastHat, Math.min(4, hats.length)); lastHat = h;
    proxy.geometry = proxyGeo(h); const s = strip = { p, h, from, phase: 'abre', fly: 0, glide: null }; hats[h].userData.away = true;
    FS.offset = FS.shut; FS.hold(); FS.group.visible = true; proxy.visible = true; sWant = -1; sAt = 0;
    log({ name: 'fita-abre', tema: p.key, chapeu: h, t: performance.now() });
    tween('fita-luz', 700, t => { if (strip === s) stripDim = EASE.cam(t); });
    await tween('fita-chapeu', 700, t => { s.fly = t; }); if (strip !== s) return;
    placeMagic(); magic.open();   /* round H: the light as the film comes out */
    const o1 = FS.offsetFor(i0), oS = FS.shut; await tween('fita-sai', 900, t => { FS.offset = lerp(oS, o1, EASE.cam(t)); FS.hold(); }); if (strip !== s) return;
    FS.goTo(i0); s.phase = 'aberta'; log({ name: 'fita-aberta', t: performance.now() });
  }
  async function closeStrip(choice = null) {
    if (anState !== 'fita' || !strip || strip.phase !== 'aberta') return;
    const s = strip, p = s.p, vids = p.theme.videos; s.phase = 'fecha'; s.glide = null; sFling = null; stripLast.set(p.key, choice != null ? choice : FS.centreIndex()); stopLoop();
    log({ name: 'fita-fecha', escolha: choice, t: performance.now() }); magic.close();   /* round H: the light down as the film goes back */
    if (choice != null) posterOf({ poster: media(vids[choice].id, 'poster.jpg') });   // final review: the chosen video's poster decoded while the strip goes back
    const o0 = FS.offset, oS = FS.shut; await tween('fita-recolhe', 500, t => { FS.offset = lerp(o0, oS, EASE.cam(t)); FS.hold(); }); if (strip !== s) return;
    tween('fita-luz', 700, t => { if (strip === s || !strip) stripDim = 1 - EASE.cam(t); });
    const down = tween('fita-desce', 600, t => { s.fly = 1 - t; });
    if (choice != null) { const same = p.video === vids[choice] && cur === p; p.video = vids[choice]; show(p); if (same) { try { video.currentTime = 0; } catch (e) {} } index = list.indexOf(p); if (anCam !== 'ver') await camTo('ver', 1400, 'para-ver'); }
    await down; if (strip !== s) return;
    FS.group.visible = false; proxy.visible = false; hats[s.h].userData.away = false; strip = null; if (choice != null) galZoom = 0;
    if (choice != null) { anState = 'ver'; log({ name: 'ver', t: performance.now() }); return; }
    anState = s.from; if (s.from === 'galeria') galleryOff(); else if (cur) { const pr = video.play(); if (pr && pr.catch) pr.catch(() => {}); }
  }
  function stripReset() {   // the strip gone at once (the mockup bar, the tests, leaving the page)
    if (!strip && !stripDim) return; stopLoop(); if (strip) hats[strip.h].userData.away = false; strip = null; stripDim = 0; sFling = null; sDrag = null;
    if (FS) FS.group.visible = false; proxy.visible = false; magic.close(true);
  }
  function stepStrip(d) {   // ← → : the next frame to the centre, gliding
    if (!strip || strip.phase !== 'aberta') return; sFling = null;
    const base = strip.glide != null ? Math.round(strip.glide - FS.lo()) : FS.centreIndex(); strip.glide = FS.offsetFor(clamp(base + d, 0, FS.n - 1));
  }
  function stripTick(dt, now) {
    if (strip.phase !== 'aberta') return;
    if (sDrag != null) FS.hold();
    else if (strip.glide != null) { FS.offset = FS.offset + (strip.glide - FS.offset) * (1 - Math.exp(-dt * 12)); FS.hold();
      if (Math.abs(strip.glide - FS.offset) < 0.003) { FS.goTo(Math.round(strip.glide - FS.lo())); strip.glide = null; } }
    else if (sFling) { FS.nudge(sFling.v * dt); sFling.v *= Math.exp(-dt / 0.3); if (Math.abs(sFling.v) < 0.4) sFling = null; }
    FS.update(dt);
    // the centre frame's loop, once the film has stood 200 ms with that frame at the centre
    const i = FS.centreIndex(); if (FS.settled && strip.glide == null) { if (!sAt) sAt = now; if (now - sAt > 200 && sWant !== i) playLoop(i); } else sAt = 0;
  }
  function stripHit(x, y) {   // what is under a point of the window: a frame of the strip (its video's index), the strip's leader, the hat
    const r = { strip: false, frame: -1, hat: false }; if (!FS || !strip) return r; syncRig();
    const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1), camera);
    const a = ray.intersectObjects([FS.group.visible ? FS.mesh : null, proxy.visible ? proxy : null].filter(Boolean), false).find(h => h.object === proxy || (h.uv && FS.drawn(h.uv.x))); if (!a) return r;   // where there is film
    if (a.object === proxy) { r.hat = true; return r; } r.strip = true; r.frame = a.uv ? FS.frameAt(a.uv.x) : -1; return r;
  }
  function stripClick(x, y) { const h = stripHit(x, y); if (h.frame >= 0) enqueue(() => closeStrip(h.frame)); else if (!h.strip && !h.hat) enqueue(() => closeStrip(null)); }
  // a drag (a mouse or a finger) runs the film with it — to the right, forward; let go quickly, it goes on a little; a press that does not
  // move (≤ 6 px) is a click: a frame chooses it, outside the strip and the hat closes it
  room.addEventListener('pointerdown', e => {
    if (!anMode || anState !== 'fita' || !strip || strip.phase !== 'aberta' || sDrag != null) return;
    if (e.target !== canvas || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const id = e.pointerId, x0 = e.clientX, y0 = e.clientY, px = (FS.tall ? 0.66 : 0.25) * innerWidth, hist = [[performance.now(), 0]]; let last = x0, moved = false, acc = 0;
    sDrag = id; strip.glide = null; sFling = null;
    const mv = ev => { if (ev.pointerId !== id) return;
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 6) { moved = true; try { room.setPointerCapture(id); } catch (er) {} }
      if (!moved || !strip) return; const d = (ev.clientX - last) / px; last = ev.clientX; acc += d; FS.nudge(d);
      const now = performance.now(); hist.push([now, acc]); while (hist.length > 2 && now - hist[0][0] > 100) hist.shift(); };
    const up = ev => { if (ev.pointerId !== id) return; sDrag = null; removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      if (ev.type === 'pointercancel' || !strip || strip.phase !== 'aberta') return;
      if (!moved) { stripClick(ev.clientX, ev.clientY); return; }
      const [ta, a] = hist[0], [tb, b] = hist[hist.length - 1];
      if (!reduced() && tb > ta && performance.now() - tb < 80) { const v = (b - a) / ((tb - ta) / 1000); if (Math.abs(v) > 0.5) sFling = { v: clamp(v, -12, 12) }; } };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
  function stripInfo() {
    if (!FS || !strip) return { open: false, settled: false, centre: -1, phase: null };
    syncRig(); const pr = v => { v.project(camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; };
    const g = proxy.geometry; if (!g.boundingBox) g.computeBoundingBox(); const hc = proxy.localToWorld(g.boundingBox.getCenter(new THREE.Vector3()));
    const px = (FS.tall ? 0.66 : 0.25) * innerWidth, c = pr(FS.pointAt(FS.sC).applyMatrix4(camera.matrixWorld));
    return { open: true, phase: strip.phase, theme: strip.p.key, n: FS.n, offset: FS.offset, lo: FS.lo(), hi: FS.hi(), centre: FS.centreIndex(), settled: strip.phase === 'aberta' && FS.settled && strip.glide == null && !sFling,
      hat: strip.h, hatPx: pr(hc), mouthPx: pr(FS.mouth.pos.clone().applyMatrix4(camera.matrixWorld)), vidOn: FS.uni.uVidOn.value > 0.5, vidIdx: FS.uni.uVidIdx.value,
      playing: [video, pvideo, svideo].filter(v => !v.paused).length, pxPerFrame: px, centrePx: c, capY: c.y + px / 1.5 / 2 + 14 };
  }
  // tests only: how much of the oculus is covered now — the screen's own film (its opacity) or the card (its share of the screen's size)
  function oculusCover() { const img = screenMat.map === posterTex && posterTex.image ? posterTex.image.src || '' : null;
    return { tela: +shown.op.toFixed(3), carta: card && card.visible ? +Math.min(1, card.scale.x / AN_SCALE).toFixed(3) : 0, cartaz: img == null ? 'filme' : (cur && img === new URL(asset(cur.poster), location.href).href ? 'certo' : 'outro') }; }
  function outOfHat(i, p) {
    const h = hats[projects.indexOf(p)], m = hatMouth(h), ctrl = new THREE.Vector3((m.x + SCREEN.c.x) / 2, 6.4, (m.z + SCREEN.c.z) / 2 + 1.2);
    show(p); index = i;
    if (reduced()) return runTL('fade', T_FADE, t => { shown.pos.copy(SCREEN.c); shown.scale = 1; shown.op = t / T_FADE; });
    burst.visible = true; burstMat.uniforms.uO.value.copy(m); if (anMode) strandsFlash();
    const E = anMode ? EASE.cam : EASE.enter;     // the amphitheatre: the house curve in everything (C2)
    return runTL('fromHat3d', T_OUT, t => {
      const k = E(fit(t, 80, T_OUT)), a = 1 - k;
      h.userData.tilt = Math.sin(fit(t, 0, 420) * Math.PI) * 0.35;
      shown.pos.set(a * a * m.x + 2 * a * k * ctrl.x + k * k * SCREEN.c.x, a * a * m.y + 2 * a * k * ctrl.y + k * k * SCREEN.c.y, a * a * m.z + 2 * a * k * ctrl.z + k * k * SCREEN.c.z);
      shown.scale = lerp(0.04, 1, k); shown.op = fit(t, 0, 120);
      burstMat.uniforms.uK.value = fit(t, 0, 700); burst.visible = t < 700;
      camK = Math.sin(fit(t, 0, T_OUT) * Math.PI) * 0.4;
    });
  }
  // back into its own hat (400 ms, exit curve)
  function intoHat(p) {
    const h = hats[projects.indexOf(p)], m = hatMouth(h), ctrl = new THREE.Vector3((m.x + SCREEN.c.x) / 2, 6.4, (m.z + SCREEN.c.z) / 2 + 1.2);
    if (reduced()) return runTL('fade', T_FADE / 2, t => { shown.op = 1 - t / (T_FADE / 2); });
    return runTL('intoHat3d', T_IN, t => {
      const k = 1 - EASE.exit(t / T_IN), a = 1 - k;
      shown.pos.set(a * a * m.x + 2 * a * k * ctrl.x + k * k * SCREEN.c.x, a * a * m.y + 2 * a * k * ctrl.y + k * k * SCREEN.c.y, a * a * m.z + 2 * a * k * ctrl.z + k * k * SCREEN.c.z);
      shown.scale = lerp(0.04, 1, k); shown.op = t > T_IN - 60 ? fit(t, T_IN, T_IN - 60) : 1;
      camK = fit(t, 0, T_IN) * 0.4;
    });
  }
  // the silk (900 ms): sweeps across 0.75 m in front of the screen, fully covering it 380–460 ms; the film swaps at 420 ms
  function silkTo(i, p, dir) {
    if (reduced()) return runTL('fade', T_FADE, t => { if (t >= T_FADE / 2 && cur !== p) { show(p); index = i; } shown.op = Math.abs(t / T_FADE - 0.5) * 2; });
    // the amphitheatre: the silk scaled to the 9.6 m screen, on the house curve (C2)
    const S = anMode ? SILK_AN : 1, sw = SCREEN.w * (anMode ? AN_SCALE : 1), E = anMode ? EASE.cam : EASE.between;
    const half = 10.5 * S / 2, xs = -(half + sw / 2 + 1.2), x1 = -(half - sw / 2) + 0.15, x2 = -x1, xe = -xs;
    silk.visible = true; silk.scale.setScalar(S); silk.rotation.set(0, 0, dir * -12 * Math.PI / 180); silkMat.uniforms.uPullT.value = 0; silkMat.uniforms.uCrumple.value = 0; silkMat.uniforms.uDiag.value = 0; silkMat.uniforms.uPhase.value = Math.random() * 6;
    return runTL('silk3d', T_SILK, t => {
      let x = t < 380 ? lerp(xs, x1, E(fit(t, 0, 380))) : t < 460 ? lerp(x1, x2, fit(t, 380, 460)) : lerp(x2, xe, E(fit(t, 460, 900)));
      silk.position.set(dir * x, SCREEN.c.y, SCREEN.c.z + 0.75);   // 0.75 m out: the doubled waves reach ±0.52 m and must never dip behind the screen
      silkMat.uniforms.uT.value = t / 1000; silkMat.uniforms.uAmp.value = 0.30 * Math.sin(fit(t, 0, 900) * Math.PI) + 0.06;
      if (t >= 420 && cur !== p) { show(p); index = i; if (anMode) strandsFlash(); }
      camK = anMode ? 0 : Math.sin(fit(t, 0, T_SILK) * Math.PI) * 0.4;
      if (t >= T_SILK) silk.visible = false;
    });
  }
  /* round E (E-DESIGN «a troca no modo de visualização»): the silk out of a hat — real cloth, folded like a fan, held by one corner. On a
     computer the hand rises from the bottom of the frame under its hat (the hats are below the frame); on a phone it leaves the hat in view.
     It grows to the screen's size (0.5 → 13.1 m wide) as it rises; a second hand takes its other top corner at 250 ms and shows it open over
     the screen, 0.95 of its width apart (from ~480 ms); the work changes under it at 400 ms (E3; 560 until E2); at 650 ms the first hand lets go and the second
     pulls it away to the other side, faster and faster (1 100 ms). The cloth lives in its own units (1 wide); the stage moves and scales it,
     and the air it meets is the stage's motion (it trails behind). A frame over 100 ms (a hidden tab) replays it from the hand. */
  const SILK_MS = 1100, SILK_W = 15.8, SILK_SWAP_MS = 400;   // E3: the film swaps at the cloth's own 400 ms — the cover's best common to seeds 7, 3 and 11 on both screens (100 %; at 560 a computer's was 97.4–99 %)   // E2: a larger cloth (13.1 → 15.8 m), so the belly still covers the screen
  let silkSeedT = null, silkMsAvg = 0, lastSilk = null;
  function silkPlan(h, seed) {
    const hat = hats[h], d = hat.position.x < 0 ? 1 : -1, z = SCREEN.c.z + 0.75, C = new THREE.Vector3(SCREEN.c.x, SCREEN.c.y, z);
    let S; if (isPhone()) S = hatMouth(hat);
    else { const P = poseOf('ver'), yb = P.pos.y - (P.pos.z - z) * Math.tan(THREE.MathUtils.degToRad(P.fov / 2)); S = new THREE.Vector3(hat.position.x, yb - 0.6, z); }
    const st = { cloth: createCloth({ nx: SNX, ny: SNY, seed, inelastic: 1 }), h, d, S, C, seed }; silkRestart(st, 0); return st;
  }
  function silkRestart(st, to) { st.cloth.reset([0, 0, 0], 'pleat'); st.cloth.attach(); st.ms = 0; st.b0 = null; st.freeA = false; silkAdvance(st, to); }
  const silkGrow = ms => EASE.cam(fit(ms, 0, 480)), silkScale = ms => lerp(0.5, SILK_W, silkGrow(ms));
  const silkOrigin = (st, ms, out) => out.copy(st.S).lerp(st.C, silkGrow(ms));
  const SO0 = new THREE.Vector3(), SO1 = new THREE.Vector3();
  // the simulation from st.ms toward «to» (ms) in whole steps of 1/120 s; what is left waits for the next frame (the cloth drawn ≤ 8 ms
  // behind). The final review: cut at each frame's edge, a step of a few hundredths of a millisecond (the frames' jitter) took the cloth's
  // momentum away — the live silk drifted 0.27 of its width from the exact one, the sheets showed only the exact
  const SILK_H = 1000 / 120;
  function silkAdvance(st, to) {
    const c = st.cloth;
    while (st.ms + SILK_H <= to + 1e-6) {
      const t1 = st.ms + SILK_H, dt = SILK_H / 1000;
      if (t1 >= 250 && !st.b0) { c.attach2(); const B = (SNX - 1) * 3; st.b0 = [c.pos[B], c.pos[B + 1], c.pos[B + 2]]; }
      if (t1 >= 650 && !st.freeA) { c.release(); st.freeA = true; }
      const kA = EASE.cam(fit(t1, 0, 450)), A = st.freeA ? null : [-0.40 * kA, 0.43 * kA, 0];   // E2: the hands 0.80 of the width apart (0.95 in E), a belly between them; the top corners above the frame
      let Bh = null; if (st.b0) { const kB = EASE.cam(fit(t1, 250, 480)), kX = fit(t1, 650, SILK_MS); Bh = [lerp(st.b0[0], 0.40, kB) + 1.6 * kX * kX, lerp(st.b0[1], 0.43, kB) + 0.15 * kX, lerp(st.b0[2], 0, kB)]; }   // out of the frame by ~1 050 ms
      // the air: 35 % of the stage's speed (in cloth units) — at full strength the phone's flight from the hat back to the screen blew the
      // cloth toward the camera, and a silk falls too slowly to hang again by 500 ms
      silkOrigin(st, st.ms, SO0); silkOrigin(st, t1, SO1); const s = silkScale(t1), v = SO1.sub(SO0).divideScalar(dt * s / 0.35);
      c.step(dt, A, [-v.x * st.d, -v.y, -v.z + 0.25], Bh);
      st.ms = t1;
    }
  }
  function silkShow(st) {               // the mesh where the simulation is (E2: drawn from its smooth surface, SRK points per span)
    const g = silkCGeo.attributes.position;
    if (SRK > 1) { smoothGrid(st.cloth.pos, SNX, SNY, SRK, g.array); gridNormals(g.array, SRX, SRY, silkCN); } else { g.array.set(st.cloth.pos); st.cloth.normals(silkCN); }
    g.needsUpdate = true; silkCGeo.attributes.normal.needsUpdate = true;
    const s = silkScale(st.ms); silkOrigin(st, st.ms, silkC.position); silkC.scale.set(st.d * s, s, s); silkC.visible = true;
    silkCMat.uniforms.uFilm.value = 0.35 * (0.2126 * anFilm[0] + 0.7152 * anFilm[1] + 0.0722 * anFilm[2]);
  }
  // one frame of the live swap: at most 50 ms of cloth per frame — after a long frame the silk falls a little behind and catches up over
  // the next frames (the final review: replaying the whole swap after a frame over 100 ms could itself make the next frame long, again)
  function silkFrame(st, t) { silkAdvance(st, Math.min(t, st.ms + 50)); }
  function silkClothTo(i, p, dir = 1, hi = null) {
    if (reduced()) return runTL('fade', T_FADE, t => { if (t >= T_FADE / 2 && cur !== p) { show(p); index = i; } shown.op = Math.abs(t / T_FADE - 0.5) * 2; });
    const h = hi != null ? hi : pickHat(lastHat, Math.min(4, hats.length)); lastHat = h;
    const st = silkPlan(h, silkSeedT != null ? silkSeedT : (Math.random() * 2 ** 31) | 0); let swapped = false;
    log({ name: 'lenco-chapeu', i: h, t: performance.now() });
    return runTL('lenco3d', SILK_MS, t => {
      const t0 = performance.now(); silkFrame(st, t); silkShow(st);   // E2: the cost counts the drawn mesh too
      silkMsAvg = silkMsAvg ? silkMsAvg * 0.9 + (performance.now() - t0) * 0.1 : performance.now() - t0;
      hats[h].userData.tilt = Math.sin(fit(t, 0, 420) * Math.PI) * 0.35; hats[h].userData.trick = t < 600 ? 1 : 0;   // the hat it comes out of tilts and glows (decision 1)
      if ((st.ms >= SILK_SWAP_MS || t >= SILK_MS) && !swapped && cur !== p) { swapped = true; show(p); index = i; strandsFlash(); }   // when the cloth covers the screen (its own time; at the end at the latest)
      if (t >= SILK_MS) silkC.visible = false;
    });
  }
  function curtains(open, entry = false) {
    if (reduced()) { setCurtains(open ? 0 : 1); dolly = 0; setLight(open ? 1 : 0); return Promise.resolve(); }
    const from = curtainK, to = open ? 0 : 1;
    // the entry shot: the camera starts ENTRY_BACK metres further back, the whole house in view, and arrives as the curtains open
    // in the theatre there is no dolly: the house light goes from «sala acesa» to «espetáculo» as the curtains open
    return runTL('curtains3d', T_CURTAIN, t => { const k = EASE.between(t / T_CURTAIN); curtainK = lerp(from, to, k); setCurtains(curtainK); if (entry && !thMode) dolly = 1 - k; if (thMode) setLight(open ? Math.max(lightMix, k) : Math.min(lightMix, 1 - k)); });
  }

  /* camera: in the stalls, framed so the screen fills 64–70% of the width (phone ≥ 88%); follows the cursor with a soft lag */
  let base = new THREE.Vector3(0, CAM.y, 9.5), casePos = new THREE.Vector3(0, 3.2, 3.5), camBackT = -1;
  function setRes() {   // the light amphitheatre: less resolution
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isPhone() ? 1.5 : 2) * (anMode ? LEAN_RES[anLean] : 1)); renderer.setSize(innerWidth, innerHeight, false);
  }
  function frame() {
    const W = innerWidth, H = innerHeight, ph = isPhone();
    setRes();
    if (anMode) { camera.aspect = W / H; const P = anPose(); camera.fov = P.fov; camera.updateProjectionMatrix(); return; }
    if (thMode) {
      TP = thPoses(); camera.aspect = W / H;
      // the hats' row: under 68% of the width as seen «no lugar» (phone: centred)
      camera.fov = TP.lugar.fov; camera.updateProjectionMatrix(); camera.position.copy(TP.lugar.pos); camera.lookAt(TP.lugar.look); camera.updateMatrixWorld();
      hatsX = 0;
      if (!ph) { const q = new THREE.Vector3(0, 1.22, -0.22).project(camera), ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(0.68 * 2 - 1, q.y), camera); const k = (-0.22 - ray.ray.origin.z) / ray.ray.direction.z; hatsX = ray.ray.origin.x + ray.ray.direction.x * k; }
      hatSpot.position.x = hatSpot.target.position.x = hatsX;
      burstMat.uniforms.uPR.value = dustMat.uniforms.uPR.value = renderer.getPixelRatio();
      return;
    }
    camera.aspect = W / H; camera.fov = CAM.fov; camera.updateProjectionMatrix();
    const share = ph ? 0.9 : 0.67, hfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(CAM.fov / 2)) * camera.aspect);
    const d = SCREEN.w / share / (2 * Math.tan(hfov / 2));                // distance from the screen plane
    base = new THREE.Vector3(0, CAM.y + (ph ? (d - 13.5) * 0.06 : 0), SCREEN.c.z + d);
    const dc = SCREEN.w / 0.86 / (2 * Math.tan(hfov / 2));                 // case study: the screen at ~86% of the width
    casePos = new THREE.Vector3(0, 3.2 + (ph ? 0.4 : 0), SCREEN.c.z + dc);
    burstMat.uniforms.uPR.value = dustMat.uniforms.uPR.value = renderer.getPixelRatio();
    camera.position.copy(base); camera.lookAt(CAM.look); camera.updateMatrixWorld(); placeSeats();
    hatsX = 0;
    if (!ph) {
      const q = new THREE.Vector3(0, 1.22, -0.22).project(camera), ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(0.68 * 2 - 1, q.y), camera);
      const k = (-0.22 - ray.ray.origin.z) / ray.ray.direction.z; hatsX = ray.ray.origin.x + ray.ray.direction.x * k;
    }
    hatSpot.position.x = hatSpot.target.position.x = hatsX;
    valance.visible = !ph && !thMode;   // the phone frames the screen only: a valance there would float as a loose red band
  }
  addEventListener('resize', () => { if (!active) return; frame(); if (strip && FS) { const i = FS.centreIndex(); FS.layout(); if (strip.phase === 'aberta') { strip.glide = null; FS.goTo(i); } } });   // round G: the strip laid out again, the same frame at the centre

  /* frame loop + the fps guard (below 24 fps for 2 s: the flat version) */
  let slowFor = 0, failed = false, fpsCb = null;
  // round F (Task 9, GUARDA-PLANO Task 1): the flat version only for a machine that cannot draw the room. Not counted: a frame over 250 ms
  // (a page held back — a hidden panel, a pause — not a slow card), a page not visible, and the hat until its mouth (the hat and the dive only
  // compile). The reserve, after the landing, visible and focused: a median frame over 250 ms across 5 s — the machine at 2–5 fps
  let anLanded = false, resv = [], resvT0 = 0, resvCheck = 0;
  // round I (I-DESIGN 3): in the amphitheatre a slow machine never leaves for a flat page (the old red stage) — it goes straight to step 3
  // (half the resolution, the water's mirror off, half the sparks) and stays in the room; the mockup's comparison stages keep the callback
  function slowNow(why) {
    if (anMode) { if (anLean >= 3) return; anLean = 3; lowFor = 0; if (AN) { if (AN.lean) AN.lean(true, 3); setRes(); AN.setViewport(renderer.getContext().drawingBufferHeight, renderer.getPixelRatio()); }
      magic.lean(true); log({ name: 'anfi-leve', nivel: 3, motivo: why }); return; }
    if (!failed) { failed = true; fpsCb && fpsCb(); } }
  function guard(dt, raw, now, still) {
    const shown = document.visibilityState === 'visible';
    if (!still && dt > 0 && raw <= 0.25 && shown && !introOn && !anDark) { if (1 / dt < 24) slowFor += dt; else slowFor = Math.max(0, slowFor - dt); if (slowFor > 2) { slowFor = 0; slowNow('24fps'); } }
    if (still || !shown || !document.hasFocus() || (anMode && !anLanded) || introOn) { resv.length = 0; resvT0 = 0; return; }
    if (!resvT0) resvT0 = now; resv.push([now, raw]); while (resv.length && now - resv[0][0] > 5000) resv.shift();
    if (now - resvT0 < 5000 || now - resvCheck < 250) return; resvCheck = now;
    const d = resv.map(q => q[1]).sort((a, b) => a - b); if (d[d.length >> 1] > 0.25) slowNow('mediana');
  }
  // round D, the owner's option (b): the amphitheatre goes light when the GPU cannot keep up — 2 s of frames under 50 fps, counted from
  // the entry into Work (round D3b; under the veil too), single hitches over 250 ms (the warm-up's compiles) left out — and stays light
  // for the visit: level 1, the trees out of the water's mirror and 0.75 of the resolution; still slow 2 s more, level 2, 0.6 (the text is
  // HTML: it stays sharp) — anLean, lowFor, anCountFrom, LEAN_RES
  setHeavy(() => active && anMode && !introOn);   // round F (Task 10): the room being drawn is not a light moment for the cadence
  onFrame((dt, now) => {
    if (!active) return;
    if (player.isFullscreen()) return;   // the final review: behind full screen nothing is drawn and no fps guard counts (a weak phone)
    tick();
    if (introOn) { runTweens(now); if (!introReady) return; introFrame();   // round E: the hat and the dive, before the room (round F: once its programs have linked)
      if (!waitLogged && entryWait()) { waitLogged = true; log({ name: 'espera', t: performance.now() }); }   // round F: the «Loading» seen
      if (!introPortal || !anMode || !AN) { renderer.render(introScene, introCam); return; } }   // round F: the mouth open — the room first (below), then the hat over it
    const still = reduced();
    cam.x = damp(cam.x, still ? 0 : pointer.x * CAM.sway.x, 2.6, dt); cam.y = damp(cam.y, still ? 0 : -pointer.y * CAM.sway.y, 2.6, dt);
    if (camBackT >= 0) { /* the approach after a swap returns over 800 ms */ }
    if (anMode && AN) {
      if (anSlowTest) { const t0 = performance.now(); while (performance.now() - t0 < anSlowTest); }
      runTweens(now); AN.freeze(reduced() || anStill);
      if (HOLO) { if (!HOLO.on && anState !== 'galeria') holoSet(true); HOLO.update(dt, now, reduced(), { still: anStill || reduced(), beam: anState !== 'ver' && anState !== 'fita' }); }   // round K: the screen back by itself out of the 360° (a film chosen, the entry)
      if (flingF) { if (anState !== 'galeria' || dragId != null) flingF = null; else { const v = flingF((now - flingT0) / 1000); if (!v) flingF = null; else anYaw += v * dt; } }   // round F (Task 6): the drag's inertia
      verRoom.top = damp(verRoom.top, verRoomT.top, 8, dt); verRoom.bottom = damp(verRoom.bottom, verRoomT.bottom, 8, dt);   /* final review: «ver»'s room eased */
      if (magic.group.visible) { placeMagic(); magic.update(dt, camera); }   // round H: the magic follows the mouth, rises and fades
      if (strip && FS) stripTick(dt, now);   // round G: the strip's film (a gesture, a glide, its inertia, settling) and the centre's loop
      dimFrame();   // round F (Task 8): the room dims around the big screen, with the camera
      const P = anPose(); let pos = P.pos, look = P.look, fov = P.fov;
      if (anFrom && anCamK < 1) { const k = EASE.cam(anCamK); pos = anFrom.pos.clone().lerp(P.pos, k); look = anFrom.look.clone().lerp(P.look, k); fov = lerp(anFrom.fov, P.fov, k);
        const o = anFrom.open; if (o) { const ms = anCamK * o.dur; fov = ms < o.ms ? lerp(anFrom.fov, o.fov, EASE.cam(ms / o.ms)) : lerp(o.fov, P.fov, EASE.cam((ms - o.ms) / (o.dur - o.ms))); } }   // C2c: the lens opens first
      camera.position.copy(pos); anLook.copy(look);
      if (Math.abs(camera.fov - fov) > 1e-4) { camera.fov = fov; camera.updateProjectionMatrix(); }
      camera.lookAt(look);
      if (anState === 'galeria') setPortalFocus(nearestPortal());
      AN.tick(now / 1000); sampleFilm(now); AN.setViewport(renderer.getContext().drawingBufferHeight, renderer.getPixelRatio());
      if (AN.skyU) skyFrame(now);   // round M: the twinkle and the shooting star
      // round F (Task 10): the limit is min(50, 0.8 × the display's cadence) — a 30 Hz display is not slow at 30 fps (24 then; 48 at 60 Hz)
      const leanLim = frameStats.cad ? Math.min(50, 0.8 * frameStats.cad) : 50;
      if (anLean < 2 && now > anCountFrom && dt > 0 && dt < 0.25) lowFor = 1 / dt < leanLim ? lowFor + dt : Math.max(0, lowFor - dt);
      if (anLean < 2 && (lowFor > 2 || anLeanNow)) { anLean++; lowFor = 0; anCountFrom = now + 500; if (AN.lean) AN.lean(true);   // the switch's own frame not counted
        setRes(); AN.setViewport(renderer.getContext().drawingBufferHeight, renderer.getPixelRatio());   // D3: only the resolution — frame() would put the lens at rest mid-journey
        log({ name: 'anfi-leve', nivel: anLean, fps: Math.round(1 / dt), ...(anLeanNow ? { motivo: 'teste' } : {}) }); anLeanNow = false; }
    } else if (thMode && TP) {
      const a = TP.porta, b = TP.lugar, ck = EASE.cam(caseK);
      const pos = a.pos.clone().lerp(b.pos, camT).lerp(TP.case.pos, ck), look = a.look.clone().lerp(b.look, camT).lerp(TP.case.look, ck);
      const fov = lerp(lerp(a.fov, b.fov, camT), TP.case.fov, ck);
      const toward = look.clone().sub(pos).normalize().multiplyScalar(camK);
      camera.position.set(pos.x + cam.x * (1 - caseK), pos.y + cam.y * (1 - caseK), pos.z).add(toward);
      if (Math.abs(camera.fov - fov) > 1e-4) { camera.fov = fov; camera.updateProjectionMatrix(); }
      camera.lookAt(look);
    } else {
    const pos = new THREE.Vector3().lerpVectors(base, casePos, EASE.cam(caseK));
    const toward = new THREE.Vector3().subVectors(CAM.look, pos).normalize().multiplyScalar(camK);
    camera.position.set(pos.x + cam.x * (1 - caseK), pos.y + cam.y * (1 - caseK), pos.z + ENTRY_BACK * dolly).add(toward);
    camera.lookAt(lerp(CAM.look.x, SCREEN.c.x, caseK), lerp(CAM.look.y, SCREEN.c.y, caseK), CAM.look.z);
    }
    if (!tl.render) camK = damp(camK, 0, 1000 / T_CAM_BACK * 3, dt);
    // the screen floats ±4 cm over 7 s — round I: not in the amphitheatre, where the big screen is the player and holds still
    const fl = still || anMode ? 0 : Math.sin(now / 1000 * Math.PI * 2 / 7) * 0.04;
    screen.position.copy(shown.pos).add(new THREE.Vector3(0, fl, 0)); screen.scale.setScalar(Math.max(0.001, shown.scale) * (anMode ? AN_SCALE : 1)); screenMat.opacity = shown.op * holoK(); screen.visible = shown.op * holoK() > 0.001 && !anNoScreen;
    if (anMode && AN) { AN.screenMat.uniforms.map.value = screenMat.map; AN.screenMat.uniforms.uVid.value = screenMat.map && screenMat.map.isVideoTexture ? 1 : 0; AN.screenMat.uniforms.uOp.value = shown.op * holoK();   // the shafts keep off the screen only while it shows (a negative size: no screen)
      if (AN.setNoScreen) AN.setNoScreen(screen.position, screen.visible ? SCREEN.w / 2 * screen.scale.x : -1, screen.visible ? SCREEN.h / 2 * screen.scale.y : -1); }
    refl.visible = screen.visible && shown.scale > 0.98 && !anMode; reflMat.uniforms.uO.value = 0.18 * shown.op;
    // hats: lifted 0.15 m and lit when theirs is on the screen; out of the filter they sink under the stage — round E: not in the
    // amphitheatre, where a hat is no work's (props, all four always there, clickable)
    for (const h of hats) {
      const u = h.userData, on = !anMode && cur && projects[u.i] === cur, inList = anMode || list.includes(projects[u.i]), glowOn = anMode ? !!u.trick : on;   // the amphitheatre: only the hat a trick comes out of glows
      u.lift = damp(u.lift, on ? 0.15 : 0, 8, dt); u.sink = damp(u.sink, inList ? 0 : 1, 10, dt); u.x = damp(u.x, u.tx, 7.5, dt);
      if (anMode && AN) {      // the hats on the oculus side of the stage's edge, −70° … +70° (B2)
        const I = AN.info.hats, th = THREE.MathUtils.degToRad(I.theta[u.i % I.theta.length]), g = h.geometry;
        if (!g.boundingBox || g.userData.bbFor !== g.uuid) { g.computeBoundingBox(); g.userData.bbFor = g.uuid; }
        const k = AN.info.hat_height / (g.boundingBox.max.y - g.boundingBox.min.y);
        h.scale.setScalar(k); h.position.set(I.r * Math.sin(th), I.y - g.boundingBox.min.y * k + u.lift, -I.r * Math.cos(th)); h.rotation.set(u.tilt || 0, -th, 0, 'YXZ');   // its tilt about its own side
      } else { h.scale.setScalar(1); h.position.set(u.x + hatsX, 1.0 + u.lift - u.sink * 0.8, -0.22); }   /* at the very front of the stage */
      if (!(anMode && AN)) h.rotation.set(0.12 + (u.tilt || 0), Math.sin(now / 1000 * 0.5 + u.i) * 0.15, 0, 'XYZ');
      if (hatsReal) h.material.vertexColors = true;
      u.glow = damp(u.glow || 0, glowOn ? 1 : 0, 8, dt); if (h.material.emissive) h.material.emissive.setScalar(glowOn ? 0.12 : 0); else if (h.material.uniforms) h.material.uniforms.uOn.value = u.glow; h.visible = u.sink < 0.98 && !u.away;   // round G: the strip's hat is in the frame, not on the stage
    }
    dustMat.uniforms.uT.value = now / 1000;
    renderer.render(scene, camera);
    if (introOn && introPortal) {   // round F: the hat over the room — the depth cleared, the dark everywhere but in the mouth (introBg), the hat
      const ac = renderer.autoClear; renderer.autoClear = false; renderer.clearDepth(); introScene.background = null; introBg.visible = true;
      renderer.render(introScene, introCam); introBg.visible = false; renderer.autoClear = ac; }
    if (strip && FS && FS.group.visible) { syncRig(); if (strip.fly != null) proxyPose(strip.fly); const ac = renderer.autoClear; renderer.autoClear = false;   // round G: the hat, then the strip, over the room —
      renderer.clearDepth(); FS.group.visible = false; renderer.render(stripScene, camera); FS.group.visible = true; const pv = proxy.visible, mv = magic.group.visible; proxy.visible = false; magic.group.visible = false;   // the film over the hat: it comes out of the mouth over the brim
      renderer.clearDepth(); renderer.render(stripScene, camera); proxy.visible = pv; magic.group.visible = mv; renderer.autoClear = ac; }
    if (anDark) renderer.clear();   // round E: the hat's dark — the room drawn (its shaders warm, the guard measures it) but not shown
    guard(dt, frameStats.raw || dt, now, still);
  });

  return {
    renderer, scene, camera, screen, curtains: { l: curtL, r: curtR }, hats, silk,
    get index() { return index; }, get current() { return cur; }, get list() { return list; }, busy, get caseK() { return caseK; },
    onSlow(fn) { fpsCb = fn; },
    filterNow(l) { list = l.slice(); layoutHats(); hats.forEach(h => { h.userData.x = h.userData.tx; }); },
    resetVisit() { seenOpen = false; anSeen = false; },
    // C2b: resolves once the amphitheatre is ready to be seen (models in, shaders compiled, a frame drawn) — the page lifts its veil then
    ready() { return readyP; },
    enter(i = 0, { gate, carried = false } = {}) {   // round E: carried — the page brought a work («See the case study»): it comes out of a hat on landing
      if (anfiOn()) {
        let readyRes; readyP = new Promise(r => { readyRes = r; });
        anCountFrom = performance.now(); lowFor = 0;   // D3b: the light guard counts from the entry (under the dark too: a slow machine is light within ~2 s; the compiles' hitches over 250 ms are left out)
        active = true; setMode(false); queue.length = 0; tl.render = null; running = false; caseK = 0; camK = 0; finishTweens();
        for (const o of SIMPLE) o.visible = false; if (TH) TH.group.visible = false;
        const p = list[Math.max(0, Math.min(list.length - 1, i))], id = ++entryId, rm = reduced(), first = !anSeen && !rm;
        anSeen = true; anHint = false; anDark = false; introOn = false; anTextIn = false;
        // round E: the first entry in a visit dives into the hat, drawn at once (the page lifts its veil on it); the room loads and warms
        // meanwhile, and the dark lasts until roomReady
        let roomRes, diveRes; const roomReady = new Promise(r => { roomRes = r; }), diveDone = new Promise(r => { diveRes = r; });
        // the hat waits up to 400 ms for the room's own loading (under the page's veil): from the cache the room is parsed and built on the
        // main thread within a few hundred ms, and that work, landing as the hat began to appear, stopped its first frame for ~145 ms
        // E3 (the final review, C1): the hat shown is the model's (cleaned, with its cut line), not the lathe drawn while it loads — the page's
        // veil waits for it too (≤ 1 500 ms; 79 KB, from the cache a few ms; the lathe only if it fails), then the hat is set up again
        // round F (Task 3): the tests' tune for this entry (M.entryTune: noParallel); the hat's own programs compiled first,
        // under the page's veil (in the throwaway test its outline waited 163 ms behind the room's); without background compiling, the room
        // is made ready under the veil too, before the hat appears (F-DESIGN: a still wait rather than a hat that freezes)
        const tune = (window.__mock && window.__mock.entryTune) || {}; if (tune.noParallel != null) noParallel = !!tune.noParallel;
        let hatReady = Promise.resolve(), veilRes = () => {}; const underVeil = first && !parallelOK(), veilPart = new Promise(r => { veilRes = r; });
        if (first) { anState = 'entrada'; setRes(); introSetup(); introOn = true; introFase = ''; introPortal = false; introSpin = !underVeil ? performance.now() : 0;   // round F (Task 4): the room made ready with the hat in view
          const model = hatRaw ? Promise.resolve() : Promise.race([hatLoad, new Promise(r => setTimeout(r, 1500))]).then(() => { if (id === entryId && hatRaw && !introModel) introSetup(); });
          // the hat is drawn only once its programs have linked (drawn before, each first draw waited 13–33 ms for them); its first two
          // frames under the veil take ANGLE's draw-time costs. With the hat in view while the room gets ready, the veil also waits (≤ 1 000 ms
          // from here) for prepareRoom's first, hidden part
          introReady = false; hatReady = model.then(() => { introBg.visible = true; const c = renderer.compileAsync(introScene, introCam); introBg.visible = false; return c; }).catch(() => {}).then(() => { if (id === entryId) introReady = true; });   // round F: the open mouth's dark quad too
          Promise.resolve(gate).then(() => { if (id === entryId) log({ name: 'cartola-a-vista', t: performance.now() }); });
          Promise.all([hatReady, Promise.race([introSpin ? veilPart : ensureAnfi(), new Promise(r => setTimeout(r, introSpin ? 1000 : 400))]), underVeil ? roomReady : null]).then(() => requestAnimationFrame(() => requestAnimationFrame(readyRes))); enqueue(() => anEntry(id, p, carried, gate, roomReady, diveRes)); }
        const go = async () => {
          if (id !== entryId) return;
          // round D3 (point 3, the creative chat's proposal): a narrow touch screen — a phone, whose GPU no desk test stands for — starts
          // light (level 1); the guard may still take it to level 2. A narrow desk window does not (no touch).
          if (anLean < 1 && isPhone() && (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0)) { anLean = 1; if (AN.lean) AN.lean(true); log({ name: 'anfi-leve', nivel: 1, motivo: 'telemovel' }); }
          anCam = rm ? 'galeria' : 'descida'; descMs = 0; descFrom = first && !carried ? 22 : SHORT_FROM; anCamK = 1; anFrom = null; anYaw = 0; anPitch = 0; galZoom = 0;
          setAnfi(true); AN.freeze(rm); frame(); if (!anMode || anLanded) projects.forEach(posterOf); silk.visible = false;   /* round G: the posters for the cards wait for the landing (afterLanding) */ silkC.visible = false; setPortalFocus(-1); AN.setMix(1); AN.setStrandFlash(0);
          // the first work already playing on the screen when we land; a work brought by the page comes out of a hat (the screen empty till then)
          if (carried) { cur = null; shown.op = 0; } else { show(p); index = list.indexOf(p); shown.pos.copy(SCREEN.c); shown.scale = 1; shown.op = 1; }
          if (first) {
            // every shader ready before the descent's first frame (round F, Task 3: prepareRoom) — in pieces with the hat in view, at once
            // when hidden (the hat's dark, the page's veil)
            await prepareRoom(id, { sliced: !!introSpin, carried, veilRes }); if (id !== entryId) return;
            roomRes(); return;
          }
          try { renderer.compile(scene, camera); } catch (e) {}
          // a later entry: the page's veil, then the last jump (800 ms); reduced motion: the 360° at once, under the page's fade
          if (rm) { anLand(p, carried); requestAnimationFrame(() => requestAnimationFrame(readyRes)); return; }
          anState = 'entrada'; requestAnimationFrame(() => requestAnimationFrame(readyRes));
          enqueue(async () => { await gate; if (id !== entryId) return; await anDescend(true); if (id !== entryId) return; anLand(p, carried); });
        };
        // round E: in the first entry the room is made ready only once the dive has ended, in the dark it hides in — compiled while the hat
        // was in view (even compileAsync builds its programs on the main thread), it stopped frames of the hat for 160–460 ms
        // round F (Task 3): with the hat in view the room gets ready at once, once the hat's own programs are; with no background
        // compiling, at once too, under the page's veil
        const start = () => first ? (introSpin ? hatReady.then(go) : underVeil ? go() : diveDone.then(go)) : go();
        if (AN) start(); else { if (!first) shown.op = 0; ensureAnfi().then(a => { if (a && active) start(); }); }
        return;
      }
      setAnfi(false);
      active = true; const want = theatreOn();
      setMode(want); camT = thMode && !isPhone() && !reduced() ? 0 : 1; frame(); layoutHats(); hats.forEach(h => { h.userData.x = h.userData.tx; });
      const p = list[Math.max(0, Math.min(list.length - 1, i))];
      queue.length = 0; tl.render = null; running = false; shown.op = 0; caseK = 0;
      // the theatre not there yet: wait for it (the simple house shows meanwhile, curtains closed, screen dark)
      if (want && !TH) for (const o of SIMPLE) o.visible = false;   // dark until it arrives: never a flash of the simple stage
      if (want && !TH) enqueue(() => ensureTheatre().then(() => { setMode(true); camT = !isPhone() && !reduced() ? 0 : 1; frame(); layoutHats(); hats.forEach(h => { h.userData.x = h.userData.tx; }); try { renderer.compile(scene, camera); } catch (e) {} }));
      // compile every material now and let two frames pass, so the first trick is not eaten by shader compilation
      try { renderer.compile(scene, camera); } catch (e) {}
      enqueue(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      if (!seenOpen && !reduced()) { seenOpen = true; curtainK = 1; setCurtains(1); dolly = want ? 0 : 1; setLight(0); enqueue(() => curtains(true, true)); }
      else { curtainK = 0; setCurtains(0); seenOpen = true; dolly = 0; setLight(1); }
      enqueue(() => outOfHat(list.indexOf(p), p));
      if (want) enqueue(() => descend());
    },
    leave() { active = false; ++entryId; introOn = false; anDark = false; anLanded = false; video.pause(); pvideo.pause(); finishTweens(); stripReset(); },
    // arrows, keys, swipe: the silk; a request made mid-trick waits its turn
    // round E: in «ver» the cloth silk out of a hat drawn by lot
    // the final review: the amphitheatre decides when the arrow's turn comes, not when it is pressed — the 360° turns, «ver» swaps with the
    // cloth silk, anything else (the entry, a choice, «Look around» on its way) waits for the state it lands in; the old silk never here
    step(d) { enqueue(() => { if (anMode) { if (anState === 'galeria') return turnStop(d); if (anState !== 'ver') return; }
      const i = clamp(index + d, 0, list.length - 1); if (i === index) return Promise.resolve(); return anMode ? silkClothTo(i, list[i], d) : silkTo(i, list[i], d); }); },
    // a hat: back into the current one (400 ms), out of the chosen one (1100 ms)
    // the amphitheatre (C2): the work rises out of its hat as a glowing card and flies to the oculus (1100 ms)
    // round E: in the amphitheatre a hat is not a work's — clicked, the next work comes out of it (no draw): in the 360° with the trick
    // above, in «ver» with the silk
    pick(pi) { if (anMode) { enqueue(async () => { const nx = list[(Math.max(0, index) + 1) % list.length];
        if (anState === 'galeria') return chooseFrom360(nx, pi);
        if (anState === 'ver') { if (nx !== cur) return silkClothTo(list.indexOf(nx), nx, 1, pi); return; }
        const p = projects[pi]; if (anState !== 'lugar' || !list.includes(p) || p === cur) return; await cardFromHat(list.indexOf(p), p); }); return; } enqueue(async () => { const p = projects[pi]; if (!list.includes(p) || p === cur) return; if (cur) await intoHat(cur); await outOfHat(list.indexOf(p), p); }); },
    filter(newList) {
      enqueue(() => {
        list = newList.slice(); layoutHats();
        // round E: the work on the screen filtered out — in the 360° the first of the list comes out of a hat drawn by lot; in «ver» the silk
        return runTL('filter3d', 400, () => {}).then(() => { if (anMode && AN) { anPortal = -2; setPortalFocus(anState === 'galeria' ? nearestPortal() : -1); }   // the final review: the portals filtered out dim
          if (!list.includes(cur)) { if (anMode && anState === 'ver') return silkClothTo(0, list[0], 1); if (anMode) { show(list[0]); index = 0; if (anPortal >= 0) { video.pause(); screenMat.map = posterTex; screenMat.needsUpdate = true; } return; }   /* (one film at a time) the 360° and the rest: the far screen takes the list's first work, no trick, no camera move (decision 2) */ return silkTo(0, list[0], 1); }
          index = list.indexOf(cur); onShown && onShown(cur, index, list.length); });
      });
    },
    caseStudy(on) {
      const from = caseK, to = on ? 1 : 0;
      if (thMode && !on) camT = isPhone() ? 1 : 0;   // «Back to the stage» returns to the door and repeats the descent
      const p = runTL('case3d', reduced() ? 1 : T_CASE, t => { caseK = lerp(from, to, reduced() ? 1 : EASE.cam(t / T_CASE)); });
      if (thMode && !on) p.then(() => enqueue(() => descend()));
      return p;
    },
    pickAt(x, y) {   // which hat is under the pointer (screen px)
      const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects(hats.filter(h => h.visible), false)[0]; return hit ? hit.object.userData.i : -1;
    },
    project(v) { const p = v.clone().project(camera); return { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight }; },
    // round E: the screen's width in the frame, 0–1 (what of it is inside the window)
    anfiScreenShare() { const r = this.screenRect(); return Math.max(0, Math.min(innerWidth, r.right) - Math.max(0, r.left)) / innerWidth; },
    screenRect() { const c = screen.position, s = screen.scale.x, pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => this.project(new THREE.Vector3(c.x + a * SCREEN.w / 2 * s, c.y + b * SCREEN.h / 2 * s, c.z))); const xs = pts.map(q => q.x), ys = pts.map(q => q.y); return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }; },
    // E2: the share of the screen's rectangle inside the window (0–1); 0 when a corner is behind the camera (the rectangle is then meaningless)
    screenVisible() { const c = screen.position, s = screen.scale.x; camera.updateMatrixWorld(); let behind = false;
      const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const v = new THREE.Vector3(c.x + a * SCREEN.w / 2 * s, c.y + b * SCREEN.h / 2 * s, c.z); if (v.clone().applyMatrix4(camera.matrixWorldInverse).z >= 0) behind = true; return this.project(v); });
      if (behind) return 0; const xs = pts.map(q => q.x), ys = pts.map(q => q.y), l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys), A = (r - l) * (b - t);
      /* round K: × the projector's k — the screen switched off counts as out of view (its caption goes with it, the owner asked) */
      return A > 0 ? holoK() * Math.max(0, Math.min(innerWidth, r) - Math.max(0, l)) * Math.max(0, Math.min(innerHeight, b) - Math.max(0, t)) / A : 0; },
    // E3 (point 1): the share of a band of the window, rows y0–y1 (px from the top), with the screen behind it — a ray from the camera
    // through each point of a 24 × 3 grid, against the screen's plane; continuous as the camera turns, a corner behind it or not
    screenBehind(y0, y1) { const c = screen.position, s = screen.scale.x, hw = SCREEN.w / 2 * s, hh = SCREEN.h / 2 * s, o = camera.position; camera.updateMatrixWorld(); let n = 0;
      for (let j = 0; j < 3; j++) for (let i = 0; i < 24; i++) { const x = (i + 0.5) / 24, y = (y0 + (y1 - y0) * (j + 0.5) / 3) / innerHeight;
        _sb.set(x * 2 - 1, 1 - y * 2, 0.5).unproject(camera).sub(o); if (Math.abs(_sb.z) < 1e-6) continue; const t = (c.z - o.z) / _sb.z; if (t <= 0) continue;
        if (Math.abs(o.x + _sb.x * t - c.x) <= hw && Math.abs(o.y + _sb.y * t - c.y) <= hh) n++; }
      return n / 72; },
    // E3 (point 1): the film's visible span, rows top–bottom (px): its outline sampled (16 points an edge), only the points in the window's
    // columns — in perspective the bounding box of the corners is not the film; null with a point behind the camera or none in the window
    screenSpan() { const c = screen.position, s = screen.scale.x, hw = SCREEN.w / 2 * s, hh = SCREEN.h / 2 * s; camera.updateMatrixWorld(); let t = Infinity, b = -Infinity;
      for (let e = 0; e < 4; e++) for (let i = 0; i <= 16; i++) { const u = i / 8 - 1, x = e < 2 ? u * hw : (e === 2 ? -hw : hw), y = e < 2 ? (e === 0 ? hh : -hh) : u * hh;
        _sb.set(c.x + x, c.y + y, c.z); _sb2.copy(_sb).applyMatrix4(camera.matrixWorldInverse); if (_sb2.z >= 0) return null;
        _sb.project(camera); const px = (_sb.x + 1) / 2 * innerWidth, py = (1 - _sb.y) / 2 * innerHeight; if (px < 0 || px > innerWidth) continue; t = Math.min(t, py); b = Math.max(b, py); }
      return t === Infinity ? null : { top: Math.max(0, t), bottom: Math.min(innerHeight, b) }; },
    curtainEdge() { return this.project(new THREE.Vector3(curtL.position.x + curtL.scale.x / 2, 1 + ARCH.h / 2, CZ)).x; },
    valanceRect() { if (!valance.visible) return null; const pts = [[-AW, AT], [AW, AT], [-AW, AT - 0.6], [AW, AT - 0.6]].map(([x, y]) => this.project(new THREE.Vector3(x, y, ARCH.z - 0.06))); return { left: Math.min(...pts.map(p => p.x)), right: Math.max(...pts.map(p => p.x)), top: Math.min(...pts.map(p => p.y)), bottom: Math.max(...pts.map(p => p.y)) }; },
    curtainRects() { return [curtL, curtR].map(c => { const x0 = c.position.x - c.scale.x / 2, x1 = c.position.x + c.scale.x / 2, pts = [[x0, 1], [x1, 1], [x0, AT], [x1, AT]].map(([x, y]) => this.project(new THREE.Vector3(x, y, CZ))); return { left: Math.min(...pts.map(p => p.x)), right: Math.max(...pts.map(p => p.x)), top: Math.min(...pts.map(p => p.y)), bottom: Math.max(...pts.map(p => p.y)) }; }); },
    get dolly() { return dolly; }, get hatsX() { return hatsX; },
    get theatre() { return { mode: thMode, loaded: !!TH, camT, light: lightMix, loadMs: TH ? TH.loadMs : null, readyMs: TH ? TH.readyMs : null, hatsReal }; },
    theatreObj() { return TH; },
    // the gallery (C2): to the stage's centre (1600 ms); a portal chosen turns the camera to the oculus (700 ms) and the silk brings its work;
    // «Back to my seat» or Esc: back (1600 ms). Requests made mid-journey wait their turn.
    gallery() { enqueue(async () => { if (!anMode || anState !== 'lugar') return; anState = 'ida'; anYaw = 0; anPitch = 0; galZoom = 0; await camTo('galeria', 1600, 'galeria'); anState = 'galeria'; }); },
    seat() { enqueue(async () => { if (!anMode || anState !== 'galeria') return; anState = 'volta'; galleryOff(); await camTo('lugar', 1600, 'regresso'); galZoom = 0; anState = 'lugar'; }); },
    // round E: a portal, a work from the list or the filters in the 360° — the hat drawn by lot (chooseFrom360); the screen clicked, or
    // Enter with no portal in focus: straight to «ver»
    choosePortal(k) { if (k < 0) return; enqueue(() => openStrip(projects[k % projects.length])); },   // round G: a theme's wall opens its film strip (Film: «Coming soon»)
    backToTheme() { enqueue(() => openStrip(cur, true)); },   // round G: «Back to <theme>» — the strip again, at the frame chosen
    stripStep(d) { stepStrip(d); }, stripChoose(i) { if (strip && FS) enqueue(() => closeStrip(i == null ? FS.centreIndex() : i)); }, stripClose() { enqueue(() => closeStrip(null)); },
    stripGoTo(i) { if (strip && FS && strip.phase === 'aberta') { strip.glide = null; sFling = null; FS.goTo(clamp(i, 0, FS.n - 1)); } },   // tests
    stripFrame(i) { if (!FS || !strip) return null; const s = FS.offset - i - 0.5; syncRig(); const v = FS.pointAt(Math.max(0, s)).applyMatrix4(camera.matrixWorld).project(camera); return { s, inHat: s < 0.3, x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; },
    // round H (Task 3), tests only: the strip's faces along its path, its width at the mouth, the frames in the band one reads, a picture on its back
    stripShape() { if (!FS || !strip) return null; const pts = []; for (let s = 0; s <= FS.total; s += 0.05) pts.push([Math.round(s * 100) / 100, FS.faceAt(s)]);
      return { faces: pts, sC: FS.sC, total: FS.total, offset: FS.offset, head: FS.head, bandFrames: FS.bandFrames(), widthMouth: FS.widthAt(MOUTH_IN), widthFull: FS.widthAt(FS.sC - FS.flatHalf), share: FS.share }; },
    stripBackPix() { if (!FS || !strip) return null; syncRig(); const gl = renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, pv = proxy.visible, mg = magic.group.visible; proxy.visible = false; magic.group.visible = false; FS.uni.uIdBack.value = 1;   /* the film alone (no hat, no magic) */
      const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), ac = renderer.autoClear; renderer.autoClear = true; renderer.setClearColor(0x000000, 1); renderer.render(stripScene, camera);
      const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); FS.uni.uIdBack.value = 0; proxy.visible = pv; magic.group.visible = mg; renderer.setClearColor(cc, ca); renderer.autoClear = ac;
      let back = 0, front = 0; for (let i = 0; i < W * H; i++) { if (px[i * 4] > 128) back++; if (px[i * 4 + 1] > 128) front++; } return { costas: back, frente: front }; },
    // round J (Task 3), tests only: the film drawn alone (no hat, no magic) over black, then fn(pixels, width, height)
    stripAlone(fn, id = 0) { if (!FS || !strip) return null; syncRig(); FS.uni.uIdBack.value = id; const gl = renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, pv = proxy.visible, mg = magic.group.visible; proxy.visible = false; magic.group.visible = false;
      const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), ac = renderer.autoClear; renderer.autoClear = true; renderer.setClearColor(0x000000, 1); renderer.render(stripScene, camera);
      const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); FS.uni.uIdBack.value = 0; proxy.visible = pv; magic.group.visible = mg; renderer.setClearColor(cc, ca); renderer.autoClear = ac;
      const at = q => { const v = q.clone().applyMatrix4(camera.matrixWorld).project(camera), x = Math.round((v.x + 1) / 2 * W), y = Math.round((v.y + 1) / 2 * H); return x >= 0 && y >= 0 && x < W && y < H ? (y * W + x) * 4 : -1; };
      return fn(px, at); },
    // J1: the back of the film in the two loops (the middle of each frame, away from its edges): its light from p10 to p90 (0–1); all: along the
    // whole film instead (on a phone the loops are mostly out of the frame)
    stripLoopLight(all = false) { if (!FS || !FS.path) return null; const ids = this.stripAlone(px => px, 2), sOf = i => ids[i] / 255 + Math.round(ids[i + 1] / 255 * 64);   /* which part of the film each pixel shows */
      return this.stripAlone((px, at) => { const out = {};
      (all ? [[0, FS.total]] : FS.path.loops).forEach(([a, b], k) => { const ls = []; for (let s = a; s <= b; s += 0.01) { const c = FS.offset - s, fr = c - Math.floor(c); if (FS.faceAt(s) !== -1 || fr < 0.2 || fr > 0.8 || !FS.drawn(s)) continue;
        const i = at(FS.surfaceAt(s, 0.5)); if (i < 0 || ids[i + 3] === 0 || Math.abs(sOf(i) - s) > 0.05) continue;   /* only where that part of the loop is the one seen */ ls.push((0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255); }
        ls.sort((x, y) => x - y); const q = t => +(ls[Math.min(ls.length - 1, Math.floor(t * ls.length))] || 0).toFixed(3); out[all ? 'toda' : k ? 'direita' : 'esquerda'] = { n: ls.length, p10: q(0.1), p90: q(0.9) }; });
      return out; }); },
    // J6: the middle perforation of the centre frame's upper margin: the film drawn alone over black — through a hole, black
    stripHoleSee() { if (!FS || !FS.path) return null; const s = FS.offset - (FS.centreIndex() + 0.5); return this.stripAlone((px, at) => { const i = at(FS.surfaceAt(s, 0.06)); return i < 0 ? null : { dif: Math.max(px[i], px[i + 1], px[i + 2]) }; }); },
    // round J (Task 4), tools: the strip's numbers for the owner's .blend (mockup/tools/dump-strip-j.mjs) — all in the camera's space
    stripDump() { if (!FS || !strip || !FS.path) return null; syncRig(); proxyPose(1); proxy.updateMatrix(); const P = FS.path, g = proxy.geometry, pa = g.getAttribute('position'), ca = g.getAttribute('color'), v = new THREE.Vector3();
      const hp = [], hc = []; for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(proxy.matrix); hp.push(v.x, v.y, v.z); if (ca) hc.push(ca.getX(i), ca.getY(i), ca.getZ(i)); }
      const idx = g.index ? Array.from(g.index.array) : [...Array(pa.count).keys()];
      const probe = sv => { const q = FS.surfaceAt(sv, 0.5), w = q.clone().applyMatrix4(camera.matrixWorld).project(camera); return { cam: [q.x, q.y, q.z], px: [(w.x + 1) / 2 * innerWidth, (1 - w.y) / 2 * innerHeight] }; };
      return { camera: { matrixWorld: Array.from(camera.matrixWorld.elements), fov: camera.fov, aspect: camera.aspect, w: innerWidth, h: innerHeight },
        path: { n: P.n, total: P.total, L: P.L, W: P.W, sC: P.sC, bandStart: P.bandStart, mouthIn: MOUTH_IN, funnelW: P.widthAt(0), pos: Array.from(P.pos), side: Array.from(P.side), nrm: Array.from(P.nrm) },
        offset: FS.offset, lead: FS.head - FS.offset, mouth: { pos: FS.mouth.pos.toArray(), dir: FS.mouth.dir.toArray() }, hat: { pos: hp, idx, col: hc },
        probes: [probe(P.sC), probe(P.sC - 1.2), probe(P.bandStart - 2)] }; },
    /* round J2 (J2-DESIGN, point 1), tests only: the strip's hat at rest — its outline on screen (every vertex, CSS px) and how far its mouth
       turns from the camera (the angle between the film's way out of it and the way to the camera, degrees) */
    stripHatBox() { if (!FS || !strip) return null; syncRig(); proxyPose(1); proxy.updateMatrix(); const pa = proxy.geometry.getAttribute('position'), v = new THREE.Vector3();
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(proxy.matrix).applyMatrix4(camera.matrixWorld).project(camera);
        const x = (v.x + 1) / 2 * innerWidth, y = (1 - v.y) / 2 * innerHeight; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      const to = FS.mouth.pos.clone().negate().normalize(), ang = THREE.MathUtils.radToDeg(Math.acos(Math.max(-1, Math.min(1, to.dot(FS.mouth.dir)))));
      return { x0, y0, x1, y1, w: innerWidth, h: innerHeight, bocaGraus: ang }; },
    // round K, tests: the projector — on, k, the screen shown, the screen's light on the room, the film paused; where its lens and its click land (px)
    get holo() { if (!HOLO) return null; const pr = v => { const q = v.clone().applyMatrix4(HOLO.group.matrixWorld).project(camera); return { x: (q.x + 1) / 2 * innerWidth, y: (1 - q.y) / 2 * innerHeight }; };
      return { on: HOLO.on, k: +HOLO.k.toFixed(3), ecra: screen.visible, luzEcra: +filmScr.toFixed(4), filmeParado: video.paused, px: pr(HOLO.lens), hit: pr(HOLO.hit.position) }; },
    // round K, tests: the projector's light alone over black — the share of the window it lights and its mean colour (0–255)
    holoAlone() { if (!HOLO || !AN) return null; const gl = renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, off = [];
      scene.children.forEach(o => { if (o.visible && o !== AN.group) { off.push(o); o.visible = false; } }); AN.group.children.forEach(o => { if (o.visible && o !== HOLO.group) { off.push(o); o.visible = false; } });
      const bg = scene.background, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(); scene.background = null; renderer.setClearColor(0x000000, 1); renderer.render(scene, camera);
      const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); off.forEach(o => { o.visible = true; }); scene.background = bg; renderer.setClearColor(cc, ca);
      let n = 0; const m = [0, 0, 0]; for (let i = 0; i < W * H; i++) { const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2]; if (r + g + b > 24) { n++; m[0] += r; m[1] += g; m[2] += b; } }
      return { share: +(n / (W * H)).toFixed(4), mean: n ? m.map(v => Math.round(v / n)) : [0, 0, 0] }; },
    get anfiMagic() { const i = magic.info; let px = null; if (FS) { placeMagic(); const v = _mp.clone().project(camera); px = { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; } return { ...i, px }; },   // round H (Task 4), tests
    programs() { return renderer.info.programs.length; },
    magicColours() { if (!magic.group.visible) return null; syncRig(); const gl = renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, off = [];   // tests: the magic alone on black, each lit pixel's hue
      stripScene.traverse(o => { if (o !== magic.group && !magic.group.getObjectById(o.id) && (o.isMesh || o.isPoints) && o.visible) { off.push(o); o.visible = false; } });
      const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), ac = renderer.autoClear; renderer.autoClear = true; renderer.setClearColor(0x000000, 1); renderer.render(stripScene, camera);
      const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); renderer.setClearColor(cc, ca); renderer.autoClear = ac; off.forEach(o => { o.visible = true; });
      let lit = 0, out = 0; const bad = [];
      for (let i = 0; i < W * H; i++) { const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mx < 24) continue; lit++; if (mx < 64) continue;   /* too dim for its hue: 8-bit rounding moves it a few degrees */
        const sat = (mx - mn) / mx; if (sat < 0.2) continue; const d = mx - mn, h = mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4), hue = (h + 360) % 360;
        if (hue < 30 || hue > 62) {   /* #FFC718 is 46.7°; added light clipped at the top goes to 60° (yellow-white) */  out++; if (bad.length < 4) bad.push([r, g, b]); } }
      return { acesos: lit, fora: out, exemplos: bad }; },
    stripAt(x, y) { return stripHit(x, y); }, get anfiStrip() { return stripInfo(); }, get anfiSoon() { return stripSoon; },
    chooseProject(pi) { enqueue(() => chooseFrom360(projects[pi])); },
    toView() { enqueue(() => chooseFrom360(cur || list[0])); },
    get player() { return player; },   // round H
    setVerRoom(top, bottom) { verRoomT.top = top; verRoomT.bottom = bottom; },   /* final review: a target, eased each frame (no snap of the camera) */
    mediaSound() { const lb = document.getElementById('lbVideo'); return [video, pvideo, svideo, lb].filter(v => v && !v.muted && v.volume > 0 && !v.paused).length; },   // tests: the elements heard now
    projectorAt(x, y) { if (!HOLO || !anMode || anState !== 'galeria') return false; const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1), camera); return ray.intersectObject(HOLO.hit, false).length > 0; },   // round K
    holoToggle() { if (HOLO) holoSet(!HOLO.on); },
    holoDraw(v) { if (HOLO) HOLO.group.visible = !!v; },   // round K, tests: the projector drawn or not (the room measured without it)
    screenAt(x, y) { const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1), camera); return screen.visible && ray.intersectObject(screen, false).length > 0; },
    focusedPortal() { return anPortal; },
    portalAt(x, y) { if (!AN) return -1; const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1), camera); const hit = ray.intersectObjects(AN.posters, false)[0], k = hit ? AN.posters.indexOf(hit.object) : -1; return k >= 0 && portalIn(k) ? k : -1; },   // a filtered-out portal takes no click
    portalPoints() { if (!AN) return []; const d = new THREE.Vector3(); camera.getWorldDirection(d); return AN.posters.map((o, k) => { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); const w = o.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(o.matrixWorld);   /* its vertices are in world space */ const front = w.clone().sub(camera.position).dot(d) > 0.5, q = this.project(w);
      const ang = portalAngles()[k], side = ((ang - anYaw) % 360 + 540) % 360 - 180, rel = w.clone().sub(camera.position), alto = Math.abs(THREE.MathUtils.radToDeg(Math.atan2(rel.y, Math.hypot(rel.x, rel.z))) - anPitch) > camera.fov / 2;   // round F: out of the frame along
      const box = front ? portalBoxPx(k) : null;
      return { x: q.x, y: q.y, bottom: box ? box.bottom : q.y, on: front && q.x > 0 && q.x < innerWidth && q.y > 0 && q.y < innerHeight, side, alto, focus: k === anPortal, project: projects[k % projects.length].title, inList: portalIn(k) }; }); },
    turnToPortal(k) { const a = portalAngles()[k]; if (a == null || anState !== 'galeria' || !portalIn(k)) return; const d = ((a - anYaw) % 360 + 540) % 360 - 180; if (Math.abs(d) > 2 || galZoom < 1) enqueue(async () => { if (anState !== 'galeria') return; if (Math.abs(d) > 2) await turnTo(anYaw + d); await zoomOn(k); }); },
    portalBox(k) { return AN ? portalBoxPx(k) : null; }, get galZoom() { return galZoom; },
    get dragged() { return anDragged; },
    get anfiPitch() { return +anPitch.toFixed(3); }, portalAngles() { return AN ? portalAngles() : []; },   // round F (Task 6, tests): the gaze's tilt; each screen's yaw
    get anfi() { return { mode: anMode, loaded: !!AN, cam: anCam, state: anState, fov: +camera.fov.toFixed(1), yaw: +anYaw.toFixed(1), pitch: +anPitch.toFixed(2), portal: anPortal, uT: AN ? +AN.U.uT.value.toFixed(3) : null, mix: AN ? AN.mix : null, loadMs: AN ? AN.loadMs : null, readyMs: AN ? AN.readyMs : null, triangles: AN ? AN.triangles : null, film: anFilm.slice(0, 3), leve: anLean }; },
    anfiCam(n) {   // mockup bar and tests: a place at once (the entry cut short)
      ++entryId; introOn = false; anDark = false; anDarkSince = 0; anTextIn = true; flingF = null; finishTweens(); stripReset(); queue.length = 0; tl.render = null; running = false; hats.forEach(h => { h.userData.tilt = 0; h.userData.trick = 0; });   // a trick cut short: its hat at rest
      anCam = n || { chegada: 'lugar', lugar: 'galeria', galeria: 'ver', ver: 'chegada' }[anCam] || 'galeria'; anCamK = 1; anFrom = null; galZoom = 0;   // the final review: «ver» in the cycle; from the descent (or anything else) to the 360°
      if (anCam === 'galeria') anState = 'galeria'; else { if (anState === 'galeria' || anState === 'escolha') galleryOff(); anState = anCam === 'ver' ? 'ver' : 'lugar'; }
      if (anMode) frame(); return anCam; },
    get anfiTextIn() { return anTextIn; },   // round E: the page's text and controls, from the landing
    get anfiIntro() { return introOn; },
    get anfiIntroModel() { return { modelo: introModel, casco: introHull.visible, aparece: +introAppear.toFixed(2) }; },   // tests only (E3, the final review C1): the hat on show     // round E: the hat and the dive are on (the page lifts its veil on them at once)
    get anfiDarkFor() { return anDark ? performance.now() - anDarkSince : 0; },   // round E: how long the hat's dark has lasted (the waiting sign after 1 s)
    get anfiWait() { return entryWait() || (anDark && performance.now() - anDarkSince > 1000); },   // round F: the «Loading» — the hat waiting 3 s for the room, or the dark for 1 s
    // tests only (round F, Task 4): the entry held at an instant — the hat's glide, its wait, its turn, its dive (the room made ready), or
    // the descent at k of DESCENT_MS; and the hat's pose now (its middle on screen, 0–1 from the left and the top; its turn and spin, °)
    anfiEntryHold(fase, k = 0) { ++entryId; finishTweens(); queue.length = 0; running = false; anDark = false;
      if (fase === 'descida') { introOn = false; introPortal = false; introFase = ''; anState = 'entrada'; anCam = 'descida'; anCamK = 1; anFrom = null; descMs = k * DESCENT_MS; descFrom = 22; if (anMode) frame(); return; }
      setRes(); introSetup(); introOn = true; introReady = true; introAppear = 1; introFase = fase; introHoldT = fase === 'espera' ? 1400 + k * 3000 : 1400;
      glideK = fase === 'deslize' ? k : 1; introTurn = fase === 'viragem' ? k : fase === 'mergulho' ? 1 : 0; introDive = fase === 'mergulho' ? k * k : 0; introWaitK = fase === 'espera' ? 1 : 0;
      introPortal = fase === 'viragem' || fase === 'mergulho'; anState = 'entrada'; anCam = 'descida'; anCamK = 1; anFrom = null; descMs = fase === 'mergulho' ? k * DIVE_MS : 0; descFrom = 22; if (anMode) frame(); },
    anfiIntroPose() { hatAxis.set(0, 1, 0).applyQuaternion(introPivot.quaternion).multiplyScalar(0.225).add(introPivot.position).project(introCam);
      return { fase: introFase, x: +((hatAxis.x + 1) / 2).toFixed(5), y: +((1 - hatAxis.y) / 2).toFixed(5), rot: +(90 * (1 - EASE.between(introTurn)) + THREE.MathUtils.radToDeg(introSpinA)).toFixed(4), camZ: +introCam.position.z.toFixed(5) }; },
    get anfiHint() { return anHint && anState === 'galeria'; },                    // round E: the landing's hint, until the first move
    // tests only (round E, the proofs): the entry held at an instant — the hat (appear 0–1, dive 0–1), or the descent at «ms» (0–2 400);
    // null gives the frame back to the room
    anfiIntroAt(appear, dive) { ++entryId; finishTweens(); queue.length = 0; running = false; if (appear == null) { introOn = false; return; } setRes(); introSetup(); introOn = true; introAppear = appear; introDive = dive || 0; introTurn = 1; },   // E2: the hat already turned to the camera
    get anfiCard() { return card; },   // tests only (E2): the work's card, out of a hat
    // tests only (E2): the hat held at «ms» of its first 400 ms (the proofs at 100 %)
    anfiIntroMs(ms) { ++entryId; finishTweens(); queue.length = 0; running = false; setRes(); introSetup(); introOn = true; introAt(ms); introDive = 0; },
    // tests only (E2): the entry's hat at «ms» of its first 400 ms, drawn off screen — the brim's and the felt's median lightness (the sRGB
    // luma, 0–1), the red pixels outside the lining (1 px of margin), and the angle (°) between the mouth's normal and the way to the camera
    anfiIntroRim(k, p, col, w) { if (k != null) { rimSet = k; introMat.uniforms.uRimK.value = k; } if (p != null) introMat.uniforms.uRimP.value = p; if (col != null) hullCol = col; if (w != null) hullW = w; return [introMat.uniforms.uRimK.value, introMat.uniforms.uRimP.value, introHullMat.uniforms.uCol.value, hullW]; },   // tests only (E3): the cut line's strength and power
    anfiIntroMeasure(ms) {
      const was = [introAppear, introDive, introOn, introTurn, glideK, introHoldT, introFase, introWaitK];
      introSetup();
      if (ms && typeof ms === 'object') { introAppear = 1; introHoldT = 1400; introFase = ms.fase; glideK = ms.fase === 'deslize' ? ms.k : 1; introTurn = ms.fase === 'viragem' ? ms.k : ms.fase === 'mergulho' ? 1 : 0; introDive = ms.fase === 'mergulho' ? ms.k * ms.k : 0; introWaitK = 0; }   // round F: { fase, k }
      else { introAt(ms); introDive = 0; introHoldT = 1400; }
      introFrame(); introScene.updateMatrixWorld(true);
      const W = renderer.domElement.width, H = renderer.domElement.height;
      // E3: the colours drawn twice — as in E2 (px, its measures), and with 4× multisampling as on screen (pm: a crack under a pixel shows only
      // there; the cut line, the lines and seams); the id pass without (no blends)
      if (!introRT || introRT.width !== W || introRT.height !== H) { if (introRT) { introRT.dispose(); introRT.ms.dispose(); } introRT = new THREE.WebGLRenderTarget(W, H); introRT.ms = new THREE.WebGLRenderTarget(W, H, { samples: 4 }); }
      const read = rt => { renderer.setRenderTarget(rt); introScene.background = BG_COL; renderer.render(introScene, introCam); introScene.background = null; renderer.setRenderTarget(null); const b = new Uint8Array(W * H * 4); renderer.readRenderTargetPixels(rt, 0, 0, W, H, b); return b; };
      const px = read(introRT), pm = read(introRT.ms); introMat.uniforms.uIdMode.value = 1; introHullMat.uniforms.uIdMode.value = 1; const id = read(introRT); introMat.uniforms.uIdMode.value = 0; introHullMat.uniforms.uIdMode.value = 0;
      const brim = [], felt = []; let red = 0, brimPx = 0;
      const isLin = i => id[i * 4] > 128, med = a => a.length ? +a.sort((x, y) => x - y)[a.length >> 1].toFixed(3) : null;
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x, r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2], L = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        if (id[i * 4 + 1] > 128) { brim.push(L); felt.push(L); brimPx++; } else if (id[i * 4 + 2] > 128) felt.push(L);
        if (r >= 2 * g && r >= 2 * b && r >= 40) { let near = false; for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if (isLin(i + dy * W + dx)) { near = true; break; } if (!near) red++; } }
      const m = new THREE.Vector3(), nrm = new THREE.Vector3(0, -1, 0).transformDirection(introHat.matrixWorld); introPivot.getWorldPosition(m);
      const ang = THREE.MathUtils.radToDeg(nrm.angleTo(introCam.position.clone().sub(m)));
      // round F: the mouth — the room's share of its opening (the disc's pixels in an id pass, over the opening's own disc's), the band
      discMat.colorWrite = true; discMat.uniforms.uId.value = 1; introMat.uniforms.uIdMode.value = 1; introHullMat.uniforms.uIdMode.value = 1; const idD = read(introRT);
      discMat.colorWrite = false; discMat.uniforms.uId.value = 0; introMat.uniforms.uIdMode.value = 0; introHullMat.uniforms.uIdMode.value = 0;
      introCam.layers.set(30); const ref = read(introRT); introCam.layers.set(0);
      let discPx = 0, refPx = 0; for (let i = 0; i < W * H; i++) { if (idD[i * 4] > 200 && idD[i * 4 + 1] > 200 && idD[i * 4 + 2] > 200) discPx++; if (ref[i * 4] > 200 && ref[i * 4 + 1] > 200 && ref[i * 4 + 2] > 200) refPx++; }
      const bocaSala = refPx ? +(Math.min(1, discPx / refPx)).toFixed(3) : 0;
      [introAppear, introDive, introOn, introTurn, glideK, introHoldT, introFase, introWaitK] = was;
      // E3 (point 4): the hat in the frame (its box's margins, a share of each side); the cut line (the felt's pixels with the background
      // within 1 px: median luma, 95th percentile of the saturation; the felt's pixels at ≥ 0.15 farther than 3 px from it); the lines and
      // seams (a felt or lining pixel ≥ 5 px from any edge between ids or with the background, lighter or darker than both pixels 2 px away
      // along its row or its column by > 0.06); the sharpness of the crown's top edge and of the band (down the hat's middle column, the
      // rows between 10 and 90 % of the largest step in the crown's top 30 % and its bottom 35 %). Rows from the top.
      // the lines and seams by the strongest channel (Vm): the lining's crack was 35/255 darker in red, 0.035 in luma
      const cl = new Uint8Array(W * H), Lm = new Float32Array(W * H), Vm = new Float32Array(W * H);
      for (let i = 0; i < W * H; i++) { cl[i] = id[i * 4] > 128 ? 1 : id[i * 4 + 1] > 128 ? 2 : id[i * 4 + 2] > 128 ? 3 : id[i * 4] > 40 ? 4 : 0;   /* 4: the cut line (grey in the id pass) */ Lm[i] = (0.2126 * pm[i * 4] + 0.7152 * pm[i * 4 + 1] + 0.0722 * pm[i * 4 + 2]) / 255; Vm[i] = Math.max(pm[i * 4], pm[i * 4 + 1], pm[i * 4 + 2]) / 255; }
      let x0 = W, x1 = -1, y0 = H, y1 = -1; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (cl[y * W + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const margem = x1 < 0 ? null : { esq: +(x0 / W).toFixed(3), dir: +((W - 1 - x1) / W).toFixed(3), cima: +((H - 1 - y1) / H).toFixed(3), baixo: +(y0 / H).toFixed(3) };
      const dil = (mk, r) => { const a = new Uint8Array(W * H), o = new Uint8Array(W * H);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = 0; for (let d = -r; d <= r && !v; d++) { const xx = x + d; if (xx >= 0 && xx < W && mk[y * W + xx]) v = 1; } a[y * W + x] = v; }
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = 0; for (let d = -r; d <= r && !v; d++) { const yy = y + d; if (yy >= 0 && yy < H && a[yy * W + x]) v = 1; } o[y * W + x] = v; }
        return o; };
      const bgM = new Uint8Array(W * H), edM = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; bgM[i] = cl[i] === 0 ? 1 : 0; if ((x + 1 < W && cl[i] !== cl[i + 1]) || (y + 1 < H && cl[i] !== cl[i + W])) edM[i] = 1; }
      const c4 = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) c4[i] = cl[i] === 4 ? 1 : 0;
      const bg1 = dil(bgM, 1), bg3 = dil(bgM, 3), ed5 = dil(edM, 5), near4 = dil(c4, 3);   // the cut line's own pixels and 3 px about it: the line, not a bright area
      // the lines and seams are of two kinds: a shading line inside a surface, and a crack — through it the id pass shows another class: a
      // pixel of another class between two of the same hat class 2 px away along its row or its column («lascas»)
      const corte = [], sat = [], longe = []; let feltN = 0, claroLonge = 0, inner = 0, sombra = 0, lascas = 0; const amostra = [];
      const note = (x, y, k) => { if (amostra.length < 10 && amostra.every(q => Math.abs(q[0] - x) + Math.abs(q[1] - (H - 1 - y)) > 12)) amostra.push([x, H - 1 - y, k]); };
      for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) { const i = y * W + x, c = cl[i];
        const a = cl[i - 2], b = cl[i + 2], u = cl[i - 2 * W], d = cl[i + 2 * W];
        if (c !== 4 && ((a && a !== 4 && a === b && c !== a) || (u && u !== 4 && u === d && c !== u))) { lascas++; note(x, y, 'lasca'); }
        if (!c) continue; const L = Lm[i];
        if (c > 1) { feltN++; if (bg1[i]) { corte.push(L); const r = pm[i * 4], g = pm[i * 4 + 1], bb = pm[i * 4 + 2], mx = Math.max(r, g, bb); sat.push(mx ? (mx - Math.min(r, g, bb)) / mx : 0); } if (L >= 0.15 && !bg3[i] && !near4[i]) { claroLonge++; if (longe.length < 6) longe.push([x, H - 1 - y]); } }
        if (ed5[i]) continue; inner++;
        const V = Vm[i], h1 = Vm[i - 2], h2 = Vm[i + 2], v1 = Vm[i - 2 * W], v2 = Vm[i + 2 * W], t = 0.06;
        if (V - Math.max(h1, h2) > t || Math.min(h1, h2) - V > t || V - Math.max(v1, v2) > t || Math.min(v1, v2) - V > t) { sombra++; note(x, y, 'sombra'); } }
      const pct = (a, q) => a.length ? +a.slice().sort((u, v) => u - v)[Math.min(a.length - 1, Math.floor(a.length * q))].toFixed(3) : null;
      // the sharpness: down the middle column, the hat's pixels ≥ 4 px from the background; the crown's top edge in the first 15 % of them,
      // the band's edge in 55–97 %
      const xc = Math.round((x0 + x1) / 2), col = []; for (let y = y1; y >= y0; y--) { const i = y * W + xc; if (cl[i] && cl[i] !== 4 && !bg3[i] && !near4[i]) col.push(Lm[i]); }
      const width = (a, b) => { a = Math.max(a, 5); b = Math.min(b, col.length - 6); if (b - a < 4) return null; let r = -1, g = 0; for (let k = a; k <= b; k++) { const dd = Math.abs(col[k + 2] - col[k - 2]); if (dd > g) { g = dd; r = k; } }
        const lo = col[r - 5], hi = col[r + 5]; if (r < 0 || Math.abs(hi - lo) < 3 / 255) return null; let n = 0; for (let k = r - 5; k <= r + 5; k++) { const f = (col[k] - lo) / (hi - lo); if (f > 0.1 && f < 0.9) n++; } return n; };
      const nitidez = { topo: width(0, Math.round(col.length * 0.15)), fita: width(Math.round(col.length * 0.55), Math.round(col.length * 0.97)), colunaPx: col.length };
      return { abaMediana: med(brim), feltroMediana: med(felt), abaPx: brimPx, vermelhoForaDoForro: red, angBoca: +ang.toFixed(1),
        margem, recorte: { mediana: pct(corte, 0.5), sat95: pct(sat, 0.95), px: corte.length, claroLonge: feltN ? +(claroLonge / feltN).toFixed(4) : null, longe },
        tracos: { sombra, lascas, interior: inner, amostra }, nitidez, bocaSala, bocaPx: refPx, faixa: BAND }; },
    anfiDescentAt(ms) { ++entryId; introOn = false; anDark = false; finishTweens(); queue.length = 0; running = false; anState = 'entrada'; anCam = 'descida'; anCamK = 1; anFrom = null; descMs = ms; descFrom = 22; if (anMode) frame(); },
    // tests only (round E, Task 8): the same frame with the sunbeams on and off — the warm share (hue 20–50°, saturation > 0.3, not dark)
    // of the forest and the sky in the frame's upper half (the shell's lit wood, warm already, would hide them), and how much of the screen
    // they change (it must be none)
    anfiBeams() {
      if (!AN || !AN.tune) return null; const was = AN.tune({ beams: null }).beams;
      AN.tune({ beams: true }); const a = measureAnfi(); AN.tune({ beams: false }); const b = measureAnfi(); AN.tune({ beams: was });
      const W = a.w, H = a.h, T = a._names.indexOf('tela') + 1, OUT = ['perto', 'meio', 'longe', 'ceu', 'nevoeiro'].map(n => a._names.indexOf(n) + 1);
      const warm = px => { let n = 0, w = 0; for (let y = Math.floor(H / 2); y < H; y++) for (let x = 0; x < W; x++) { if (!OUT.includes(a._cls[y * W + x])) continue; const i = (y * W + x) * 4, r = px[i] / 255, g = px[i + 1] / 255, bl = px[i + 2] / 255, mx = Math.max(r, g, bl), d = mx - Math.min(r, g, bl); n++;   // rows from the bottom: the upper half
        if (mx > 0.12 && d / mx > 0.3) { const h = (mx === r ? ((g - bl) / d) % 6 : mx === g ? (bl - r) / d + 2 : (r - g) / d + 4) * 60; if (h >= 20 && h <= 50) w++; } } return Math.round(w / n * 1000) / 10; };
      let nt = 0, ch = 0; for (let i = 0; i < W * H; i++) if (a._cls[i] === T) { nt++; const k = i * 4; if (Math.max(Math.abs(a._px[k] - b._px[k]), Math.abs(a._px[k + 1] - b._px[k + 1]), Math.abs(a._px[k + 2] - b._px[k + 2])) > 2) ch++; }
      // round M: the moonlight's share — lit (max > 0.10), blue at least as red: the night's white-blue (the warm share stays for the sunset)
      const cool = px => { let n = 0, w = 0; for (let y = Math.floor(H / 2); y < H; y++) for (let x = 0; x < W; x++) { if (!OUT.includes(a._cls[y * W + x])) continue; const i = (y * W + x) * 4, mx = Math.max(px[i], px[i + 1], px[i + 2]) / 255; n++; if (mx > 0.10 && px[i + 2] >= px[i]) w++; } return Math.round(w / n * 1000) / 10; };
      return { quentes_com: warm(a._px), quentes_sem: warm(b._px), frios_com: cool(a._px), frios_sem: cool(b._px), tela_px: nt, tela_mudada_pct: nt ? Math.round(ch / nt * 10000) / 100 : 0 };
    },
    anfiCover() { return oculusCover(); },
    anfiSlowmo(k) { slowmo = k || 1; },
    // round E: «Look around» and Esc — from «ver» back to the 360°, facing the screen (1 000 ms)
    lookAround() { enqueue(async () => { if (!anMode || anState !== 'ver') return; anState = 'volta'; anYaw = 0; anPitch = 0; galZoom = 0; await camTo('galeria', 1000, 'olhar-em-volta'); anState = 'galeria'; }); },
    // tests only (round E): the cloth silk held at «ms» of its swap, out of hat 1 (on the left: it leaves to the right), with the seed set by
    // anfiTune({ silkSeed }) (1 if none); null puts it away (the opening's silk and its phases left with the opening, round E Task 6)
    // E2: { real: true, from: i } — the swap as it happens: the work list[from] under the cloth before its swap (SILK_SWAP_MS), the next one after (the proofs)
    anfiSilkAt(ms, o = {}) { if (ms == null) { silkC.visible = false; silk.visible = false; return; } const st = silkPlan(1, silkSeedT != null ? silkSeedT : 1); silkAdvance(st, ms); silkShow(st); lastSilk = st;
      if (o.real && o.from != null) { const i = st.ms >= SILK_SWAP_MS ? (o.from + 1) % list.length : o.from; if (list[i] !== cur) { show(list[i]); index = i; } } },
    // tests only (E2): the silk held at «ms» — its belly (how far the top edge's middle hangs under the line between the hands, in widths), its
    // folds (the middle row's depth extremes, prominence ≥ 0.008), the screen it covers, and its drawn outline's largest turn (°, on screen, the
    // corners left out)
    anfiSilkShape(ms) {
      this.anfiSilkAt(ms); const st = lastSilk, P = st.cloth.pos, B = SNX - 1, mid = B >> 1, PR = 0.008;
      const barriga = (P[1] + P[B * 3 + 1]) / 2 - P[mid * 3 + 1];
      // the folds: three rows (a quarter, the middle, three quarters down), the most found — one row alone missed the diagonal folds
      let dobras = 0; for (const jm of [SNY >> 2, SNY >> 1, (3 * SNY) >> 2]) { let dir = 0, hi = P[jm * SNX * 3 + 2], lo = hi, n = 0;
        for (let i = 1; i < SNX; i++) { const z = P[(jm * SNX + i) * 3 + 2];
          if (dir !== -1) { hi = Math.max(hi, z); if (hi - z >= PR) { if (dir === 1) n++; dir = -1; lo = z; continue; } }
          if (dir !== 1) { lo = Math.min(lo, z); if (z - lo >= PR) { if (dir === -1) n++; dir = 1; hi = z; } } }
        dobras = Math.max(dobras, n); }
      const cobre = measureAnfi().lenco_sobre_tela;
      silkC.updateMatrixWorld(true); const g = silkCGeo.attributes.position, idx = [], corners = [];
      for (let i = 0; i < SRX; i++) idx.push(i); corners.push(0, SRX - 1);
      for (let j = 1; j < SRY; j++) idx.push(j * SRX + SRX - 1); corners.push(idx.length - 1);
      for (let i = SRX - 2; i >= 0; i--) idx.push((SRY - 1) * SRX + i); corners.push(idx.length - 1);
      for (let j = SRY - 2; j >= 1; j--) idx.push(j * SRX);
      const v = new THREE.Vector3(), q = idx.map(k => { v.fromBufferAttribute(g, k).applyMatrix4(silkC.matrixWorld); const c = v.clone().applyMatrix4(camera.matrixWorldInverse); if (c.z >= 0) return null; v.project(camera);
        const x = (v.x + 1) / 2 * innerWidth, y = (1 - v.y) / 2 * innerHeight; return x >= 8 && x <= innerWidth - 8 && y >= 8 && y <= innerHeight - 8 ? [x, y] : null; });   // not at the window's border
      const nearCorner = n => corners.some(c => Math.min(Math.abs(n - c), idx.length - Math.abs(n - c)) <= SRK);
      // only the outline that is seen: a drawn edge point with both silk and something else within 3 px in the id pass (an edge folded behind the
      // cloth's own front is not the silhouette)
      const mm = measureAnfi(), cl = mm._cls, nm = mm._names, MW = mm.w, MH = mm.h, Ls = nm.indexOf('lenco') + 1, kx = MW / innerWidth, ky = MH / innerHeight;
      const seen = pt => { if (!pt) return false; const cx = Math.round(pt[0] * kx), cy = MH - 1 - Math.round(pt[1] * ky); let s = 0, o = 0;
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= MW || y >= MH) continue; const c = cl[y * MW + x]; if (c === Ls) s++; else if (c !== 255) o++; } return s > 0 && o > 0; };
      let degrauMax = null, onde = null; for (let n = 0; n < idx.length; n++) { const a = q[(n - 1 + idx.length) % idx.length], b = q[n], c = q[(n + 1) % idx.length]; if (!a || !b || !c || nearCorner(n) || !seen(b)) continue;
        const ux = b[0] - a[0], uy = b[1] - a[1], wx = c[0] - b[0], wy = c[1] - b[1], lu = Math.hypot(ux, uy), lw = Math.hypot(wx, wy); if (lu < 1.5 || lw < 1.5) continue;
        const ang = Math.acos(Math.max(-1, Math.min(1, (ux * wx + uy * wy) / lu / lw))) * 180 / Math.PI;
        if (ang > (degrauMax || 0)) { degrauMax = ang; const side = n < SRX ? 'cima' : n < SRX + SRY - 1 ? 'direita' : n < 2 * SRX + SRY - 2 ? 'baixo' : 'esquerda'; onde = [side, Math.round(b[0]), Math.round(b[1])]; } }
      return { barriga: +barriga.toFixed(3), dobras, cobre, degrauMax: degrauMax == null ? null : +degrauMax.toFixed(1), onde, malha: [SRX, SRY] }; },
    // tests only (E2): the silk's sheen in this frame — the brightest silk pixel's distance from #E02727, the share of its pixels lighter than
    // it by > 20/255, their largest hue shift (°) and lowest saturation (HSV), and the crests' median lightness (the 10 % of its pixels where
    // the sheen is strongest, from a map of it) against the rest's
    anfiSilkSheen() {
      const m = measureAnfi(), cls = m._cls, names = m._names, W = m.w, H = m.h, L = names.indexOf('lenco') + 1, gl = renderer.getContext();
      // the silk with its own light only: the lamps, strands and motes that hang in front of it (no id) hidden, as for criterion 5
      const off = []; AN.group.traverse(o => { if (o.visible && (o.userData.noId || o.isPoints)) { off.push(o); o.visible = false; } });
      const read = () => { renderer.render(scene, camera); const b = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
      const px = read(); silkCMat.uniforms.uSheenMap.value = 1; const sm = read(); silkCMat.uniforms.uSheenMap.value = 0; off.forEach(o => { o.visible = true; });
      const inside = i => { const x = i % W; if (x < 1 || x > W - 2 || i < W || i >= W * (H - 1)) return false; for (const o of [-W - 1, -W, -W + 1, -1, 1, W - 1, W, W + 1]) if (cls[i + o] !== L) return false; return true; };
      const pix = []; let top = null, tl = -1, above = 0, tomMax = 0, satMin = 1;
      for (let i = 0; i < W * H; i++) { if (cls[i] !== L || !inside(i)) continue; const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2], l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        pix.push([sm[i * 4], l]); if (l > tl) { tl = l; top = [r, g, b]; }
        if (Math.max(r - 224, g - 39, b - 39) > 20) { above++; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
          let h = d ? (mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 : 0; if (h > 180) h -= 360; tomMax = Math.max(tomMax, Math.abs(h)); satMin = Math.min(satMin, mx ? d / mx : 0); } }
      if (!pix.length) return null; pix.sort((x, y) => y[0] - x[0]); const nc = Math.max(1, Math.round(pix.length * 0.1)), med = a => { const s = a.map(x => x[1]).sort((x, y) => x - y); return s.length ? +s[s.length >> 1].toFixed(1) : null; };
      return { maisClaroDif: top ? Math.max(Math.abs(top[0] - 224), Math.abs(top[1] - 39), Math.abs(top[2] - 39)) : null, maisClaro: top, acima20Pct: +(above / pix.length * 100).toFixed(2),
        tomMax: +tomMax.toFixed(1), satMin: +satMin.toFixed(3), cristas: med(pix.slice(0, nc)), corpo: med(pix.slice(nc)), px: pix.length }; },
    // tests only (the final review): the same swap advanced as the page does, with frames of 16.7 ± 0.4 ms, against exact steps — the
    // largest gap between the two cloths (its own units)
    anfiSilkJitter(ms, seed = 7) { const a = silkPlan(1, seed), b = silkPlan(1, seed); silkAdvance(a, ms); let t = 0, k = 0; while (t < ms) { t = Math.min(ms, t + 1000 / 60 + (k++ % 2 ? 0.4 : -0.4)); silkFrame(b, t); }
      let d = 0; for (let i = 0; i < a.cloth.pos.length; i++) d = Math.max(d, Math.abs(a.cloth.pos[i] - b.cloth.pos[i])); return { desvio: +d.toExponential(2), ms: [+a.ms.toFixed(2), +b.ms.toFixed(2)] }; },
    // tests only: tune the amphitheatre's live values against the B2 renders (screen emission, film factor, the hats' lights)
    // tests only (round M, Task 5: choosing the moon's place): the disc moved to (az, el) in the gallery's yaw — the sky and the measure
    anfiMoonTry(az, el) { if (!AN || !AN.skyU) return null; const a = az * Math.PI / 180, e = el * Math.PI / 180, d = [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
      NIGHT.moon.disc = d; AN.skyU.uMoonD.value.set(d[0], d[1], d[2]); return d; },
    // tests only (round M): the sky's own clock (null: the real one; 0 also counts the shooting stars from nought)
    anfiSkyClock(t) { skyClock = t; if (t === 0) { skyShoots = 0; skyLast = null; } return { t: skyClock, shoots: skyShoots, allowShoot: skyAllow }; },
    // tests only (round M): the night in this frame — per pixel its line of sight: the sky's part (mountain, lake, sky), the moon's disc
    // seen or hidden, the trees through the oculus, the warm (20–50°, saturation > 0.3) and the cool (blue ≥ red) shares, the bright stars
    anfiNight() {
      if (!AN || !AN.night) return { on: false };
      if (AN.panoMaskData && !anPanoSet) { const pm = AN.panoMaskData(); if (pm) setPanoMask(pm); anPanoSet = true; }   // round M: the Blender panorama's mountains and lakes
      const m = measureAnfi(), cls = m._cls, names = m._names, px = m._px, lum = m._lum, W = m.w, H = m.h, ix = k => names.indexOf(k) + 1, SKYI = ix('ceu'), T = [ix('perto'), ix('longe')];
      camera.updateMatrixWorld(); const inv = camera.projectionMatrixInverse, cw = camera.matrixWorld, v = new THREE.Vector3(), C = camera.position.toArray(), md = new THREE.Vector3(...NIGHT.moon.disc).normalize();
      let warm = 0, cool = 0, nc = 0, trees = 0, stars = 0, lake = 0, mount = 0, sky = 0, mVis = 0, mTot = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, c = cls[i];
        v.set((x + 0.5) / W * 2 - 1, (y + 0.5) / H * 2 - 1, 1).applyMatrix4(inv).applyMatrix4(cw).sub(camera.position).normalize(); const d = [v.x, v.y, v.z];
        const mAng = v.angleTo(md) * 180 / Math.PI; if (mAng <= NIGHT.moon.r) { mTot++; if (c === SKYI) mVis++; }
        const r = px[i * 4] / 255, g = px[i * 4 + 1] / 255, b = px[i * 4 + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), dd = mx - mn;
        if (c === SKYI || T.includes(c)) { if (mx > 0.02) { nc++; if (b >= r) cool++; if (mx > 0.12 && dd / mx > 0.3) { const h = (mx === r ? ((g - b) / dd) % 6 : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4) * 60; if (h >= 20 && h <= 50) warm++; } } }
        if (T.includes(c) && throughOculus(C, d)) trees++;
        if (c === SKYI) { sky++; const p = skyPart(d); if (p === 'montanha') mount++; else if (p === 'lago') lake++; else if (lum[i] > 0.35 && mAng > NIGHT.moon.halo) stars++; } }
      const bm = AN.shafts.userData.beams, dev = bm && bm.axes ? bm.axes.map(a => +(new THREE.Vector3(...a).angleTo(md) * 180 / Math.PI).toFixed(2)) : [];
      return { on: true, moonPx: { visiveis: mVis, total: mTot }, beamsDev: dev, warmPct: nc ? Math.round(warm / nc * 1000) / 10 : 0, coolPct: nc ? Math.round(cool / nc * 1000) / 10 : 0,
        treesInOculus: trees, montanha: mount, lago: lake, ceu: sky, estrelas: stars, crest: AN.night.crest_r, allowShoot: skyAllow, shoots: skyShoots, tw: AN.skyU ? AN.skyU.uTw.value : null, dustN: AN.dustN ? AN.dustN() : null };
    },
    // tests only (round M, M6): the motes — how many are drawn, the share behind the audience, their colour, and the screen's pixels
    // with them and without them (the share that changes by more than 2/255)
    anfiDust() {
      if (!AN || !AN.dustInfo) return null; const d = AN.dustInfo(); if (!d) return null;
      const a = measureAnfi(); d.mesh.visible = false; const b = measureAnfi(); d.mesh.visible = true; const T = a._names.indexOf('tela') + 1; let n = 0, ch = 0;
      for (let i = 0; i < a._cls.length; i++) { if (a._cls[i] !== T) continue; n++; for (let c = 0; c < 3; c++) if (Math.abs(a._px[i * 4 + c] - b._px[i * 4 + c]) > 2) { ch++; break; } }
      let all = 0; for (let i = 0; i < a._cls.length; i++) for (let c = 0; c < 3; c++) if (Math.abs(a._px[i * 4 + c] - b._px[i * 4 + c]) > 2) { all++; break; }
      return { n: d.n, atras: d.atras, cor: d.cor, tam: d.tam, junto: d.junto, brilho: d.brilho, ecraMudado: n ? Math.round(ch / n * 10000) / 100 : 0, ecraPx: n, quadroPx: all, visivel: d.mesh.visible, pai: !!d.mesh.parent && d.mesh.parent.visible };
    },
    // tests only (round M, M2-b): the galaxy in this frame — the sky's mean luminance within 4° of the band's line against 20–35° from it
    // (the bright stars left out of both)
    anfiBand() {
      if (!AN || !AN.night) return null;
      const m = measureAnfi(), cls = m._cls, names = m._names, lum = m._lum, W = m.w, H = m.h, SKYI = names.indexOf('ceu') + 1;
      camera.updateMatrixWorld(); const inv = camera.projectionMatrixInverse, cw = camera.matrixWorld, v = new THREE.Vector3(); let a = 0, na = 0, b = 0, nb = 0, sa = 0, sb = 0;   /* round M: the bright stars counted apart, in and out of the band */
      for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { const i = y * W + x; if (cls[i] !== SKYI) continue; const star = lum[i] > 0.35;
        v.set((x + 0.5) / W * 2 - 1, (y + 0.5) / H * 2 - 1, 1).applyMatrix4(inv).applyMatrix4(cw).sub(camera.position).normalize(); const o = bandDist([v.x, v.y, v.z]);
        if (o < 4) { if (star) sa++; else { a += lum[i]; na++; } } else if (o > 20 && o < 35) { if (star) sb++; else { b += lum[i]; nb++; } } }
      return { faixa: na ? +(a / na).toFixed(4) : null, fora: nb ? +(b / nb).toFixed(4) : null, razao: na && nb && b > 0 ? +((a / na) / (b / nb)).toFixed(2) : null, n: [na, nb], estrelas_dentro: na ? +(sa / (na + sa) * 1e4).toFixed(1) : null, estrelas_fora: nb ? +(sb / (nb + sb) * 1e4).toFixed(1) : null };
    },
    anfiTune(o = {}) { if (o.slowMs != null) { anSlowTest = o.slowMs; return { slowMs: anSlowTest }; }   // D3b: also before the amphitheatre has loaded
      if (o.noParallel != null) { noParallel = !!o.noParallel; return { noParallel, paralelo: parallelOK() }; }   // round F, Task 3 (tests)
      if (o.silkSeed !== undefined) { silkSeedT = o.silkSeed; return { silkSeed: silkSeedT }; }          // round E: the silk's seed (null: a new one each swap)
      if (!AN) return null;
      if (o.dimVer != null) { DIM_VER = o.dimVer; dimFrame(); return { dim: AN.dim }; }   // round F (Task 8): the room's light in «ver» (the owner chooses)
      if (o.leanNow) { anLeanNow = true; return { leanNow: true, nivel: anLean }; }                       // D3: the light mode's switch, on demand
      if (o.moveTo) { camTo(o.moveTo, o.ms || 1500, 'teste-' + o.moveTo); return { moveTo: o.moveTo }; }   // D3: a journey to switch in the middle of
      if (AN.tune && ['sunK', 'treeSun', 'treeAmb', 'shaftK', 'back', 'rim', 'a2c', 'beams', 'beamK'].some(k => k in o)) return AN.tune(o);   /* round D's knobs: no side effects (a null only reads them) */ if (o.emit != null) AN.screenMat.uniforms.uEmit.value = o.emit; if (o.filmK != null) anFilmK = o.filmK; for (const k of ['key', 'fill', 'amb']) if (o[k] != null) AN_LIGHT[k] = o[k]; setAnfi(anMode); return { emit: AN.screenMat.uniforms.uEmit.value, filmK: anFilmK, ...AN_LIGHT }; },
    anfiFilmK(k) { if (k != null) anFilmK = k; return anFilmK; },
    anfiMix(k) { if (AN && k != null) AN.setMix(k); return AN ? AN.mix : null; },
    anfiYaw(y, p = 0) { flingF = null; anYaw = y; anPitch = p; },   // round F (Task 6): the camera set at once also ends a drag's inertia
    get anfiSeen() { return anSeen; },   // round F2: an entry already made this visit (the next one has no hat)
    get anfiCad() { return frameStats.cad; },   // round F (Task 10), tests: the display's cadence (Hz)
    get anfiDim() { return AN && AN.dim ? { ...AN.dim, to: anCam, cam: anFrom && anCamK < 1 ? EASE.cam(anCamK) : 1 } : null; },   // round F (Task 8), tests: the factor, where the camera is going and how far it has got
    // round F (Task 8), tests: the room's mean luminance outside the screen, and a checksum of the film's own pixels — its inside, more
    // than 4 px from any other class (along an edge a hat or the frame blends into the film's pixel, and the hats dim)
    anfiDimProbe() {
      const m = measureAnfi(), cls = m._cls, lum = m._lum, px = m._px, W = m.w, H = m.h, r = this.screenRect(), k = W / innerWidth, T = m._names.indexOf('tela') + 1, R = 4;
      const rowNear = new Uint8Array(W * H), near = new Uint8Array(W * H);   // a non-film pixel within R, along the row, then down the column
      for (let y = 0; y < H; y++) { let last = -1e9; for (let x = 0; x < W; x++) { if (cls[y * W + x] !== T) last = x; if (x - last <= R) rowNear[y * W + x] = 1; }
        last = 1e9; for (let x = W - 1; x >= 0; x--) { if (cls[y * W + x] !== T) last = x; if (last - x <= R) rowNear[y * W + x] = 1; } }
      for (let x = 0; x < W; x++) { let last = -1e9; for (let y = 0; y < H; y++) { if (rowNear[y * W + x]) last = y; if (y - last <= R) near[y * W + x] = 1; }
        last = 1e9; for (let y = H - 1; y >= 0; y--) { if (rowNear[y * W + x]) last = y; if (last - y <= R) near[y * W + x] = 1; } }
      const x0 = r.left * k, x1 = r.right * k, y0 = H - r.bottom * k, y1 = H - r.top * k; let s = 0, n = 0, h = 2166136261, tn = 0, te = 0;
      for (let i = 0; i < W * H; i++) { const c = cls[i]; if (c === T) { if (near[i]) { te++; continue; } tn++; for (let j = 0; j < 3; j++) h = Math.imul(h ^ px[i * 4 + j], 16777619) >>> 0; continue; }
        if (c !== 0) continue; const x = i % W, y = (i - x) / W; if (x >= x0 && x <= x1 && y >= y0 && y <= y1) continue; s += lum[i]; n++; }
      const A = m._names.indexOf('agua') + 1; let aw = 0, an = 0; for (let i = 0; i < W * H; i++) if (cls[i] === A) { aw += lum[i]; an++; }   // the water (final review)
      return { sala: n ? +(s / n).toFixed(5) : null, salaPx: n, telaN: tn, telaBorda: te, telaHash: h, agua: an ? +(aw / an).toFixed(5) : null, aguaPx: an }; },
    // tests only: a frame of a clip held on the screen, or no screen at all (the arrival in «aberto»)
    anfiFrame(o) {
      if (o === 'none') { anNoScreen = true; return Promise.resolve(); }
      anNoScreen = false; if (!o) return Promise.resolve();
      if (o.image) return new Promise(res => { ++loadId; video.pause(); stopFilm(video); video.removeAttribute('src'); video.load(); const im = new Image(); im.onload = () => { posterTex.dispose(); posterTex.image = im; posterTex.needsUpdate = true; screenMat.map = posterTex;   /* dispose: the GPU copy has a fixed size */ reflMat.uniforms.map.value = posterTex; screenMat.needsUpdate = true; res(); }; im.src = o.image; });   // the very still a render used
      return new Promise(res => { video.pause(); stopFilm(video); video.src = asset(o.clip); video.load(); video.addEventListener('loadeddata', () => { video.currentTime = o.t; video.addEventListener('seeked', () => { screenMat.map = vtex; reflMat.uniforms.map.value = vtex; screenMat.needsUpdate = true; vtex.needsUpdate = true; res(); }, { once: true }); }, { once: true }); });
    },
    /* round H (Task 1), tests only: the big screen's picture against the file's own frame (luminance mean and spread, 0–1), the film paused */
    async screenProbe() {
      video.pause(); await new Promise(r => requestAnimationFrame(r)); await new Promise(r => requestAnimationFrame(r));
      const L = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255, st = a => { let s = 0, s2 = 0; for (const v of a) { s += v; s2 += v * v; } const mu = s / Math.max(1, a.length); return { media: Math.round(mu * 1e4) / 1e4, contraste: Math.round(Math.sqrt(Math.max(0, s2 / Math.max(1, a.length) - mu * mu)) * 1e4) / 1e4, n: a.length }; };
      const m = measureAnfi(), cls = m._cls, px = m._px, T = m._names.indexOf('tela') + 1, a = [];
      for (let i = 0; i < m.w * m.h; i++) if (cls[i] === T) a.push(L(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]));
      // the screen drawn alone (nothing in front of it, no haze): what its own material gives, apart from the room's light over it
      const off = []; scene.traverse(o => { if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o !== screen && o.visible) { off.push(o); o.visible = false; } });
      const gl = renderer.getContext(), q = new Uint8Array(m.w * m.h * 4); renderer.render(scene, camera); gl.readPixels(0, 0, m.w, m.h, gl.RGBA, gl.UNSIGNED_BYTE, q); off.forEach(o => { o.visible = true; });
      const al = []; for (let i = 0; i < m.w * m.h; i++) if (cls[i] === T) al.push(L(q[i * 4], q[i * 4 + 1], q[i * 4 + 2]));
      const src = screenMat.map === vtex ? video : posterTex.image, sw = src.videoWidth || src.width, sh = src.videoHeight || src.height, c = document.createElement('canvas');
      c.width = 320; c.height = Math.max(1, Math.round(320 * sh / Math.max(1, sw))); const g = c.getContext('2d'); g.drawImage(src, 0, 0, c.width, c.height); const d = g.getImageData(0, 0, c.width, c.height).data, b = [];
      for (let i = 0; i < d.length; i += 4) b.push(L(d[i], d[i + 1], d[i + 2]));
      const pr = video.play(); if (pr && pr.catch) pr.catch(() => {});
      return { ecra: st(a), sozinho: st(al), ficheiro: st(b), aTocar: screenMat.map === vtex };
    },
    /* round H (Task 1), tests only: wall k shown a still that is white above and black below, through the covers' own path (setWallImage):
       its upper half brighter than its lower half (as the film's loop, which shows the right way up) — then its cover back */
    /* round I (Task 1), tests only: wallProbe through the loop's own path — a canvas still (white above, black below) streamed into the
       portal's video and drawn by its video texture, as the theme's loop is; the loop's source put back after */
    async wallLoopProbe(k) {
      const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 32); g.fillStyle = '#000'; g.fillRect(0, 32, 64, 32);
      const o = AN.posters[k], m0 = o.material.map, was = pvideo.getAttribute('src'), st = c.captureStream(30);
      pvideo.removeAttribute('src'); pvideo.srcObject = st; o.material.map = ptex; o.material.needsUpdate = true;
      await pvideo.play().catch(() => {}); for (let i = 0; i < 40 && pvideo.readyState < 2; i++) await new Promise(r => setTimeout(r, 50));
      for (let i = 0; i < 6; i++) { g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 32); await new Promise(r => requestAnimationFrame(r)); }
      const m = measureAnfi(), cls = m._cls, lum = m._lum, P = m._names.indexOf('portais') + 1, b = portalBoxPx(k), kx = m.w / innerWidth, ky = m.h / innerHeight;
      const x0 = Math.max(0, Math.floor(b.left * kx)), x1 = Math.min(m.w, Math.ceil(b.right * kx)), yT = m.h - b.top * ky, yB = m.h - b.bottom * ky, yM = (yT + yB) / 2;   // the buffer's rows go up
      let up = 0, nu = 0, dn = 0, nd = 0;
      for (let y = Math.max(0, Math.floor(yB)); y < Math.min(m.h, Math.ceil(yT)); y++) for (let x = x0; x < x1; x++) { const i = y * m.w + x; if (cls[i] !== P) continue; if (y > yM) { up += lum[i]; nu++; } else { dn += lum[i]; nd++; } }
      const vw = pvideo.videoWidth || 0; st.getTracks().forEach(t => t.stop()); pvideo.srcObject = null; o.material.map = m0; o.material.needsUpdate = true;
      if (was) { pvideo.src = was; pvideo.load(); const pr = pvideo.play(); if (pr && pr.catch) pr.catch(() => {}); }
      return { cima: nu ? Math.round(up / nu * 1000) / 1000 : null, baixo: nd ? Math.round(dn / nd * 1000) / 1000 : null, px: nu + nd, video: vw };
    },
    wallProbe(k) {
      const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 32); g.fillStyle = '#000'; g.fillRect(0, 32, 64, 32);
      const o = AN.posters[k], m0 = o.material.map, was = wallTex[k].image; setWallImage(k, c); o.material.map = wallTex[k]; o.material.needsUpdate = true;
      const m = measureAnfi(), cls = m._cls, lum = m._lum, P = m._names.indexOf('portais') + 1, b = portalBoxPx(k), kx = m.w / innerWidth, ky = m.h / innerHeight;
      const x0 = Math.max(0, Math.floor(b.left * kx)), x1 = Math.min(m.w, Math.ceil(b.right * kx)), yT = m.h - b.top * ky, yB = m.h - b.bottom * ky, yM = (yT + yB) / 2;   // the buffer's rows go up
      let up = 0, nu = 0, dn = 0, nd = 0;
      for (let y = Math.max(0, Math.floor(yB)); y < Math.min(m.h, Math.ceil(yT)); y++) for (let x = x0; x < x1; x++) { const i = y * m.w + x; if (cls[i] !== P) continue; if (y > yM) { up += lum[i]; nu++; } else { dn += lum[i]; nd++; } }
      setWallImage(k, was); o.material.map = m0; o.material.needsUpdate = true;
      return { cima: nu ? Math.round(up / nu * 1000) / 1000 : null, baixo: nd ? Math.round(dn / nd * 1000) / 1000 : null, px: nu + nd };
    },
    /* round H (Task 1), tests only: the stage hats alone, drawn twice — as on screen (their own material) and by part (the brim's edge
       white, the band grey, the felt blue: where each part is). The specks: pixels inside the brim's edge (and inside by one pixel all round)
       that show on screen with the felt's light — over half the felt's median luminance */
    hatTrimProbe(crop = null, which = 'palco') {
      /* round I2: which = 'fita' — the hat the strip comes out of (the proxy, drawn in the strip's own scene), measured the same way */
      const fita = which === 'fita'; if (fita && (!strip || !proxy.visible)) return null; if (fita) syncRig(); const HS = fita ? [proxy] : hats, SC = fita ? stripScene : scene;
      const g0 = HS[0].geometry; if (!g0.boundingBox) g0.computeBoundingBox(); const rB = Math.max(g0.boundingBox.max.x, g0.boundingBox.max.z) * 0.62;   // the brim's edge: past 62 % of the hat's radius (the band is at ~30 %)
      // the stage hats' own vertex step (trimFirst: the same depth for the trim as on screen) and the faces they draw (their material's side), with its colours by part
      const idMat = trimFirst(new THREE.ShaderMaterial({ uniforms: { uRb: { value: rB } }, vertexColors: true, side: HS[0].material.side, toneMapped: false, vertexShader: 'varying vec3 vC; varying float vR; void main(){ vC = color; vR = length(position.xz); vec3 transformed = position;\n#include <project_vertex>\n}',
        fragmentShader: 'uniform float uRb; uniform float uBindR; varying vec3 vC; varying float vR; void main(){ float mx = max(vC.r, max(vC.g, vC.b)); float lining = step(0.5, vC.r) * step(vC.g, 0.35) * step(vC.b, 0.35); if (vR > uBindR && lining < 0.5) mx = 0.0;   /* the felt past the binding drawn as trim, as on screen */\n gl_FragColor = mx < 0.1 ? (vR > uRb ? vec4(1.0) : vec4(0.5, 0.5, 0.5, 1.0)) : lining > 0.5 ? vec4(1.0, 0.0, 0.0, 1.0) : vec4(0.0, 0.0, 1.0, 1.0); }' }));
      const off = [], mats = HS.map(h => h.material); SC.traverse(o => { if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && !HS.includes(o) && o.visible) { off.push(o); o.visible = false; } });
      const bg = SC.background; SC.background = null; const gl = renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 1); renderer.render(SC, camera); const real = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, real);
      HS.forEach(h => { h.material = idMat; }); renderer.render(SC, camera); const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      renderer.setClearColor(cc, ca); SC.background = bg; HS.forEach((h, i) => { h.material = mats[i]; }); off.forEach(o => { o.visible = true; }); idMat.dispose();
      const kind = i => { const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2]; return r > 200 && g > 200 && b > 200 ? 2 : r > 100 && g > 100 && b > 100 ? 3 : b > 200 && r < 60 ? 1 : 0; };   // 2 the brim's edge, 3 the band, 1 the felt
      const lum = i => (0.2126 * real[i * 4] + 0.7152 * real[i * 4 + 1] + 0.0722 * real[i * 4 + 2]) / 255, fl = [];
      let specks = 0, trim = 0, felt = 0;
      for (let i = 0; i < W * H; i++) if (kind(i) === 1) fl.push(lum(i)); fl.sort((a, b) => a - b); felt = fl.length; const fMed = fl.length ? fl[fl.length >> 1] : 1;
      /* round I2: a speck is a pixel of the brim's edge lit nearer the felt than the edge itself — over half way from the edge's own (median)
         light to the felt's. Half the felt's light alone (round H) took a dark hat's (the blue's) plain black edge, lit, for specks */
      const oL = []; for (let i = 0; i < W * H; i++) if (kind(i) === 2) oL.push(lum(i)); oL.sort((a, b) => a - b); const oMed = oL.length ? oL[oL.length >> 1] : 0, cut = (oMed + fMed) / 2;
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (kind(i) !== 2) continue; trim++;
        if (kind(i - 1) === 2 && kind(i + 1) === 2 && kind(i - W) === 2 && kind(i + W) === 2 && lum(i) > cut) specks++; }
      let imagem = null, imagemReal = null;   // crop [x, y, w, h] in CSS px: that part of the id picture (and, round I2, of the picture as on screen), as PNGs (to look at)
      if (crop) { const kx = W / innerWidth, [cx, cy, cw, ch] = crop.map(v => Math.round(v * kx)), c = document.createElement('canvas'); c.width = cw; c.height = ch; const g = c.getContext('2d'), d = g.createImageData(cw, ch);
        for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const s = ((H - 1 - (cy + y)) * W + cx + x) * 4, t = (y * cw + x) * 4; d.data[t] = px[s]; d.data[t + 1] = px[s + 1]; d.data[t + 2] = px[s + 2]; d.data[t + 3] = 255; }
        g.putImageData(d, 0, 0); imagem = c.toDataURL('image/png');
        for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const s = ((H - 1 - (cy + y)) * W + cx + x) * 4, t = (y * cw + x) * 4; d.data[t] = real[s]; d.data[t + 1] = real[s + 1]; d.data[t + 2] = real[s + 2]; d.data[t + 3] = 255; }
        g.putImageData(d, 0, 0); imagemReal = c.toDataURL('image/png'); }
      const q = (a, k) => a.length ? Math.round(a[Math.min(a.length - 1, Math.floor(a.length * k))] * 1000) / 1000 : null;
      return { pixCorNaOrla: specks, orla: trim, feltro: felt, luzFeltro: Math.round(fMed * 1000) / 1000, luzOrla: { mediana: q(oL, 0.5), p95: q(oL, 0.95), max: q(oL, 0.999) }, imagemReal, real: hatsReal, raioOrla: Math.round(uBindR.value * 1e4) / 1e4, raioAba: Math.round(rB / 0.62 * 1e4) / 1e4, imagem };
    },
    anfiMeasure() { const m = measureAnfi(); delete m._cls; delete m._names; delete m._lum; delete m._px; return m; },
    // tests only (round E2): each id class's share of a box of the frame, [x0, y0, x1, y1] from the top left in 0–1 (edges left out)
    anfiClassShare(box = [0, 0, 1, 1]) {
      const m = measureAnfi(), cls = m._cls, names = m._names, W = m.w, H = m.h, n = {}; let tot = 0;
      const x0 = Math.floor(box[0] * W), x1 = Math.ceil(box[2] * W), r0 = Math.floor(box[1] * H), r1 = Math.ceil(box[3] * H);
      for (let r = r0; r < r1; r++) { const row = H - 1 - r; for (let x = x0; x < x1; x++) { const c = cls[row * W + x]; if (c === 255) continue; tot++; const k = c === 0 ? 'sala' : names[c - 1]; n[k] = (n[k] || 0) + 1; } }
      for (const k in n) n[k] = +(n[k] / tot).toFixed(4); return n; },
    // tests only (round D3, point 4): the trees seen in this frame — the share of their pixels in a warm hue (20–50°, saturation > 0.3, not
    // dark) and their mean luminance, against the room's wood in the upper half of the frame (the shell: below it are the tiers and the floor)
    anfiRim() {
      const m = measureAnfi(), cls = m._cls, names = m._names, lum = m._lum, px = m._px, ix = k => names.indexOf(k) + 1, T = [ix('perto'), ix('longe')];
      let nt = 0, warm = 0, cool = 0, zl = 0, sl = 0, ns = 0; const W = m.w, H = m.h;
      for (let i = 0; i < cls.length; i++) { const c = cls[i];
        if (c === 0) { if (Math.floor(i / W) >= H / 2) { sl += lum[i]; ns++; } continue; }   // the buffer runs bottom-up: the upper half
        if (T.includes(c)) { nt++; zl += lum[i]; const r = px[i * 4] / 255, g = px[i * 4 + 1] / 255, b = px[i * 4 + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
          if (mx > 0.12 && d / mx > 0.3) { const h = (mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60; if (h >= 20 && h <= 50) warm++; }
          if (mx > 0.10 && b >= r) cool++; } }   /* round M: the moonlit edge (white-blue) */
      return { arvores_px: nt, quentes_pct: nt ? Math.round(warm / nt * 1000) / 10 : 0, frios_pct: nt ? Math.round(cool / nt * 1000) / 10 : 0, arvores_media: nt ? +(zl / nt).toFixed(3) : null, madeira_media: ns ? +(sl / ns).toFixed(3) : null };
    },
    // tests only (criterion 4): what moves in 3 s at rest — per class, the share of its pixels that change by more than 2/255 from
    // second to second (the film paused); and the trees' fastest sway on screen, worked out from their shader (% of the width per s)
    // tests only (round D, Task 5): real 3D trees shift on screen with depth — from the arrival to the seat, the 5 trees nearest the seat
    // move ≥ 2× as much as the 5 farthest (their mid-height, both in view); and no card trees left (SM_Tree_*)
    anfiParallax() {
      if (!AN || !AN.DF) return { razao: null, cartoes: AN ? AN.group.children.length : null };
      const cam = camera.clone(), proj = (pose, p) => { cam.position.copy(pose.pos); cam.fov = pose.fov; cam.aspect = camera.aspect; cam.updateProjectionMatrix(); cam.lookAt(pose.look); cam.updateMatrixWorld();
        const v = p.clone().project(cam); return Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z < 1 ? new THREE.Vector2((v.x + 1) * innerWidth / 2, (1 - v.y) * innerHeight / 2) : null; };
      // the camera moved, not turned: both views look the seat's way (a turn moves near and far alike and hides the depth)
      const Bp = poseOf('lugar'), A0 = poseOf('chegada'), A = { pos: A0.pos, fov: Bp.fov, look: A0.pos.clone().add(Bp.look.clone().sub(Bp.pos)) }, seat = Bp.pos;
      const ts = AN.forestPositions().filter(t => t.sp === 'abeto' || t.sp === 'larico').map(t => ({ p: new THREE.Vector3(t.x, t.y + t.H * 0.5, t.z), d: Math.hypot(t.x - seat.x, t.z - seat.z) }))
        .map(t => ({ ...t, a: proj(A, t.p), b: proj(Bp, t.p) })).filter(t => t.a && t.b).sort((x, y) => x.d - y.d);
      const mv = l => l.reduce((s, t) => s + t.a.distanceTo(t.b), 0) / Math.max(1, l.length), near = ts.slice(0, 5), far = ts.slice(-5);
      let cards = 0, flat = 0; AN.group.traverse(o => { if (o.isMesh && o.name.startsWith('SM_Tree_')) cards++; });
      for (const im of AN.forest) { if (im.userData.sp === 'feto') continue; const bb = im.geometry.boundingBox; if (Math.min(bb.max.x - bb.min.x, bb.max.z - bb.min.z) < 1.0) flat++; }   // volume, not a plane
      return { visiveis: ts.length, perto_px: Math.round(mv(near)), longe_px: Math.round(mv(far)), razao: +(mv(near) / Math.max(1e-6, mv(far))).toFixed(2), cartoes: cards, planas: flat };
    },
    // tests only (round D, Task 7): round D's light rules on the site's own frame (sunset_d.d_metrics, with the id pass's classes).
    // The render tells sunlit from tree-shaded by a ray toward the sun; here the frame is drawn without the baked sun layer and with it
    // at full strength, and a room pixel is «sol» where the sun adds ≥ 0.03 and ≥ 25% of it, «sombra» where it adds < 0.01 (so the
    // classes do not move with the sun's tuning); the light measures themselves are read on the frame as it is. Then, as in the render:
    // the room's right half against its left (about the screen's centre), the stripes along the rows of the right half (the sun's share
    // falls to ≤ ½ and comes back ≥ 2×: a tree's shadow across the patch), the contrast of sol against sombra, the screen against the
    // sunlit patch, the patch touching the screen (box + 2%),
    // the brightest of the oculus (sky, trees, ground; p99.5) as a share of the screen's p99, and burnt-out pixels (> 0.95) outside the films
    anfiSol() {
      if (!AN || !AN.DF) return null;
      const k0 = AN.tune().sunK; AN.setSunK(0); const m0 = measureAnfi(); AN.setSunK(1); const m1 = measureAnfi(); AN.setSunK(k0); const m = measureAnfi();
      const cls = m._cls, names = m._names, lum = m._lum, lum0 = m0._lum, lum1 = m1._lum, W = m.w, H = m.h, r = this.screenRect(), k = W / innerWidth;
      const sx0 = r.left * k, sx1 = r.right * k, sy0 = H - r.bottom * k, sy1 = H - r.top * k, cx = (sx0 + sx1) / 2, dil = 0.02 * W;
      const ix = n => names.indexOf(n) + 1, TELA = ix('tela'), PORT = ix('portais'), OUT_ = [ix('ceu'), ix('perto'), ix('longe'), ix('chao')];
      const mean = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0, q = (a, p) => { if (!a.length) return 0; const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
      const kind = new Uint8Array(W * H);   // 1 sol, 2 sombra (room, right half only)
      const R = [], Lf = [], lit = [], shade = [], tela = [], oc = []; let touch = false, burnt = 0, nb = 0;
      for (let i = 0; i < W * H; i++) { const x = i % W, y = (i - x) / W, c = cls[i];
        if (c === 0) { (x > cx ? R : Lf).push(lum[i]);
          if (x > cx) { const s = lum1[i] - lum0[i]; if (s >= 0.03 && s >= 0.25 * lum1[i]) { kind[i] = 1; lit.push(lum[i]); if (x > sx0 - dil && x < sx1 + dil && y > sy0 - dil && y < sy1 + dil) touch = true; } else if (s < 0.01) { kind[i] = 2; shade.push(lum[i]); } } }
        else if (c === TELA) tela.push(lum[i]); else if (OUT_.includes(c)) oc.push(lum[i]);
        if (c !== TELA && c !== PORT && c !== 255) { nb++; if (lum[i] > 0.95) burnt++; } }
      let stripes = 0;
      for (let y = 0; y < H; y += 2) { let hi = 0, lo = 1e9, st = 0, n = 0;   // along the row, on the sun's own share: lit (≥ 0.03) → ≤ ½ of it → back to ≥ 2× and lit
        for (let x = Math.ceil(cx); x < W; x++) { const i = y * W + x; if (cls[i] !== 0) continue; const v = Math.max(0, lum1[i] - lum0[i]) + 0.004;
          if (st === 0) { hi = Math.max(hi, v); if (hi >= 0.034 && v <= hi / 2) { st = 1; lo = v; } } else { lo = Math.min(lo, v); if (v >= lo * 2 && v >= 0.034) { n++; st = 0; hi = v; } } }
        stripes = Math.max(stripes, n); }
      const pctOf = (a, b) => a.length && b.length ? +(mean(a) / Math.max(1e-6, mean(b))).toFixed(2) : null;
      return { lado_ratio: +(mean(R) / Math.max(1e-6, mean(Lf))).toFixed(2), riscas: stripes, riscas_contraste: pctOf(lit, shade), tela_vs_mancha: pctOf(tela, lit),
        mancha_toca_tela: touch, oculo_mais_claro_pct_tela: tela.length && oc.length ? Math.round(q(oc, 0.995) / Math.max(1e-6, q(tela, 0.99)) * 1000) / 10 : null,
        estoiro_pct: Math.round(burnt / Math.max(1, nb) * 10000) / 100, medias: { tela: +mean(tela).toFixed(3), sol: +mean(lit).toFixed(3), sombra: +mean(shade).toFixed(3), esquerda: +mean(Lf).toFixed(3), direita: +mean(R).toFixed(3) },
        amostras: { sala: R.length + Lf.length, sol: lit.length, sombra: shade.length, tela: tela.length } };
    },
    // tests only (round D, Task 6): the rays and the dust — their share of the frame (the frame with and without them), the share of the
    // screen's rectangle they touch (never over the film), and, frozen as with reduced motion, how many of their pixels off the screen change in 1 s (0)
    async anfiShafts() {
      if (!AN || !AN.DF || !AN.shafts) return null;
      const gl = renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
      const read = () => { renderer.render(scene, camera); const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
      const dif = (a, b, i) => Math.abs(a[i * 4] - b[i * 4]) + Math.abs(a[i * 4 + 1] - b[i * 4 + 1]) + Math.abs(a[i * 4 + 2] - b[i * 4 + 2]) > 6;
      video.pause(); anStill = true; await new Promise(res => setTimeout(res, 700));   // reduced motion's freeze (held by the frame loop); the film's light settles on the paused frame
      const on = read(); AN.shafts.visible = false; const off = read(); AN.shafts.visible = true;
      const r = this.screenRect(), k = W / innerWidth, x0 = Math.floor(r.left * k), x1 = Math.ceil(r.right * k), y0 = H - Math.ceil(r.bottom * k), y1 = H - Math.floor(r.top * k);
      let n = 0, scr = 0, inScr = 0; const mask = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, s = x >= x0 && x < x1 && y >= y0 && y < y1; if (s) inScr++; if (dif(on, off, i)) { n++; mask[i] = 1; if (s) scr++; } }
      const a = read(); await new Promise(res => setTimeout(res, 1000)); const b = read(); let still = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (mask[i] && !(x >= x0 && x < x1 && y >= y0 && y < y1) && dif(a, b, i)) still++; }   // off the screen: the film may change, the shafts may not
      anStill = false; const pr = video.play(); if (pr && pr.catch) pr.catch(() => {});
      return { raios_pct: Math.round(n / (W * H) * 1000) / 10, sobre_tela_pct: Math.round(scr / Math.max(1, inScr) * 1000) / 10, parado_mudou_px: still };
    },
    async anfiAlive() {
      video.pause(); const m = measureAnfi(), cls = m._cls, names = m._names, gl = renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, frames = [];
      for (let k = 0; k < 4; k++) { if (k) await new Promise(r => setTimeout(r, 1000)); renderer.render(scene, camera); const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); frames.push(px); }
      const ch = {}, n = {};
      for (let i = 0; i < W * H; i++) { const c = cls[i] === 255 ? null : cls[i] ? names[cls[i] - 1] : 'sala'; if (!c || c === 'tela') continue; n[c] = (n[c] || 0) + 1;
        for (let k = 1; k < 4; k++) { const a = frames[k - 1], b = frames[k]; if (Math.abs(a[i * 4] - b[i * 4]) + Math.abs(a[i * 4 + 1] - b[i * 4 + 1]) + Math.abs(a[i * 4 + 2] - b[i * 4 + 2]) > 6) { ch[c] = (ch[c] || 0) + 1 / 3; break; } } }
      const muda = Object.fromEntries(Object.entries(n).map(([c, v]) => [c, Math.round((ch[c] || 0) / v * 1000) / 10]));
      // the trees: x += 0.0087·sin(0.5·t + φ)·y·0.7 → at most 0.003 05·y m/s; on screen, through this camera, at each card's distance
      let tree = AN.DF ? AN.forestSwayPx(camera, W, H) : 0; const v = new THREE.Vector3(), pxm = camera.projectionMatrix.elements[0] * W / 2;   // round D: the 3D trees' own sway
      AN.group.traverse(o => { if (!o.isMesh || !o.name.startsWith('SM_Tree_')) return; const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); const bb = g.boundingBox;
        for (const x of [bb.min.x, bb.max.x]) for (const z of [bb.min.z, bb.max.z]) { v.set(x, bb.max.y, z).applyMatrix4(o.matrixWorld).applyMatrix4(camera.matrixWorldInverse); if (v.z < -1) tree = Math.max(tree, 0.0087 * 0.5 * 0.7 * bb.max.y * pxm / -v.z); } });
      const pr = video.play(); if (pr && pr.catch) pr.catch(() => {});
      return { muda_pct: muda, arvores_max_pct_largura_s: Math.round(tree / W * 1000) / 10, t: AN.U.uT.value };
    },
    // tests only: hold a framing and a light (camT 0 «à porta» → 1 «no lugar»; light 0 «sala acesa» → 1 «espetáculo»; open 0 → 1)
    hold(o = {}) { if (o.camT != null) camT = o.camT; if (o.light != null) setLight(o.light); if (o.open != null) { curtainK = 1 - o.open; setCurtains(curtainK); } if (o.caseK != null) caseK = o.caseK; if (o.poster) { video.pause(); screenMat.map = posterTex; reflMat.uniforms.map.value = posterTex; screenMat.needsUpdate = true; } },
    seatTops() { return rows.map(r => [r[0], r[1]]); },
    stats() { return { prep: prepStats, silkSwapMs: SILK_SWAP_MS, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs.length, filmReads, filme: { lido: !!anFilm.lin, brilho: +filmScr.toFixed(5), aTocar: screenMat.map === vtex }, posterSrc: screenMat.map === posterTex && posterTex.image ? posterTex.image.src || null : null, pr: renderer.getPixelRatio(),
      silkCount: (silk.visible ? 1 : 0) + (silkC.visible ? 1 : 0), silkMs: +silkMsAvg.toFixed(3) }; },   // round E: silks in this frame; the cloth's simulation per frame (ms, averaged)
    video
  };
}
