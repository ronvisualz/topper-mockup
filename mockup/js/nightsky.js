/* mockup v6, round M (M-DESIGN §1–2, M-PLANO Task 2) — the night: the sky, the galaxy, the moon's disc, the mountains, the mist and
   the lakes behind the screen, the stars that twinkle and the shooting star. No DOM, no textures: the shapes are functions here (checked
   in Node by mockup/tools/test-nightsky.mjs) and repeated in GLSL_NIGHT for the site's shaders.
   Directions in the site's coordinates (Y up); az in the gallery's yaw: from −z (behind the screen) toward +x.
   GLSL_NIGHT defines skyRad(d) — the sky's light alone (the trees, the ground and the haze use it, as they used the sunset's) — and
   skyView(d) — the sky as seen (the sky's sphere): stars, galaxy, moon, shooting star, mountains, mist, lakes. */
const R = Math.PI / 180;
export function dirAt(az, el) { const a = az * R, e = el * R; return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)]; }
export function azElOf(d) { const n = Math.hypot(d[0], d[1], d[2]); let az = Math.atan2(d[0], -d[2]) / R; if (az < 0) az += 360; return [az, Math.asin(d[1] / n) / R]; }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const n = Math.hypot(a[0], a[1], a[2]); return a.map(v => v / n); };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/* the galaxy: one great circle, through its bright core low behind the screen (A) and a point high over the room (B), so it crosses the
   whole sky slanting and comes down behind the audience (−A); the moon's disc behind the audience, right of who looks back */
const GAL_A = dirAt(-22, 1), GAL_B = dirAt(60, 62);   // Task 3: slanted as in the owner's 2nd image (62°), still over the room (19° from the oculus' top)
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
export const MOON_HEX = '#C0E7F1';   // the owner (17 Dec.): bluer — half white, half #81CFE3 (the Brand Kit's light blue)
export const PANO = { lon: [-95, 95], lat: [-35, 5], img: 'montanhas-m.jpg', mask: 'montanhas-m-mask.png' };   // blender/montanhas_m.py
export const NIGHT = {
  top: '#05070F', hor: '#18233A', mist: '#8C9AB0', near: '#0C0F15', far: '#58637A', lake: 0.35,
  galaxy: { pole: norm(cross(GAL_A, GAL_B)), core: GAL_A, width: 6, warm: '#D9C7A8', cool: '#A9B4E0' },   // narrow, blue-violet, warm only in the core (refs 4 and 6)
  moon: { disc: dirAt(230, 38), r: 1.6, halo: 6 },   // Task 5: at 20–30° the crowns behind the audience hide it whole from the 360°; at 38° a fifth shows (to the owner)
  layers: 5,
};
export function bandDist(d) { return Math.asin(Math.min(1, Math.abs(dot(norm(d), NIGHT.galaxy.pole)))) / R; }

/* the mountains: five ranges of jagged crests below the eye, the nearest the lowest and darkest; a 1D value noise (the GLSL's own) */
// Task 3: ridged noise (1 − |2n − 1|)² makes peaks and sharp crests; the near ranges taller and tighter (the first look was waves)
const BASE = [-8.5, -6.4, -4.5, -2.8, -1.3], AMP = [3.0, 2.4, 1.8, 1.2, 0.7], FRQ = [0.22, 0.17, 0.13, 0.10, 0.08];
const fract = x => x - Math.floor(x);
const hash1 = (i, s) => fract(Math.sin(i * 12.9898 + s * 78.233) * 43758.5453);
const noise1 = (x, s) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash1(i, s) * (1 - u) + hash1(i + 1, s) * u; };
const fbmR = (x, s) => { let v = 0, a = 0.5, f = 1; for (let o = 0; o < 4; o++) { const n = 1 - Math.abs(2 * noise1(x * f, s + o) - 1); v += a * n * n; a *= 0.5; f *= 2; } return v / 0.9375; };
export function ridgeElev(k, az) { return Math.min(-0.15, BASE[k] + AMP[k] * (2 * fbmR(az * FRQ[k], k * 7 + 1) - 1)); }

/* the shooting star: a calendar, the same every time — every 20 to 40 s, 0.6 to 1 s long, high in the sky (30–70°), falling */
const EV = []; let evEnd = 8;
const h2 = (k, j) => hash1(k * 1.618 + j * 0.37, 3.1 + j);
function grow(t) { while (evEnd <= t + 40) { const k = EV.length, az = 360 * h2(k, 3), el = 30 + 40 * h2(k, 4), turn = (h2(k, 5) < 0.5 ? -1 : 1) * (10 + 10 * h2(k, 7));
  EV.push({ t0: +evEnd.toFixed(3), dur: +(0.6 + 0.4 * h2(k, 2)).toFixed(3), from: dirAt(az, el), to: dirAt(az + turn, el - (6 + 8 * h2(k, 6))) }); evEnd += 20 + 20 * h2(k, 1); } }
export function shootingAt(t) { if (t < 0) return null; grow(t); for (let i = EV.length - 1; i >= 0; i--) { const e = EV[i]; if (e.t0 <= t) return t < e.t0 + e.dur ? e : null; } return null; }

/* the uniforms the GLSL reads (linear colours; uNT is the scene's clock, shared) */
export function nightUniforms(THREE, clock) {
  const L = h => new THREE.Color(h).convertSRGBToLinear(), V = a => new THREE.Vector3(...a);
  return { uNTop: { value: L(NIGHT.top) }, uNHor: { value: L(NIGHT.hor) }, uNMist: { value: L(NIGHT.mist) }, uNNear: { value: L(NIGHT.near) }, uNFar: { value: L(NIGHT.far) },
    uGalP: { value: V(NIGHT.galaxy.pole) }, uGalA: { value: V(NIGHT.galaxy.core) }, uGalW: { value: L(NIGHT.galaxy.warm) }, uGalC: { value: L(NIGHT.galaxy.cool) },
    uMoonD: { value: V(NIGHT.moon.disc) }, uMoonC: { value: L(MOON_HEX) }, uNK: { value: 2.5 }, uGalK: { value: 1 }, uStarK: { value: 1 }, uMoonK: { value: 1 },
    uTw: { value: 1 }, uShA: { value: new THREE.Vector4(0, 1, 0, -1) }, uShB: { value: new THREE.Vector4(0, 1, 0, 0) }, uNT: clock, uLoopN: { value: 4 } };
}

const F = v => (Number.isInteger(v) ? v.toFixed(1) : String(v));
export const GLSL_NIGHT =
  'uniform vec3 uNTop; uniform vec3 uNHor; uniform vec3 uNMist; uniform vec3 uNNear; uniform vec3 uNFar; uniform vec3 uGalP; uniform vec3 uGalA; uniform vec3 uGalW; uniform vec3 uGalC;\n' +
  'uniform vec3 uSunD; uniform vec3 uMoonD; uniform vec3 uMoonC; uniform float uNK; uniform float uGalK; uniform float uStarK; uniform float uMoonK; uniform float uTw; uniform vec4 uShA; uniform vec4 uShB; uniform float uNT; uniform float uLoopN;\n' +
  /* the final regression: the noise's octaves loop up to uLoopN (always 4), a bound the compiler cannot see, so the loop stays a loop —
     written out (unrolled) they took the sky ~470 ms to compile on ANGLE (the screen's and the mirror's), and a return after leaving
     mid-glide waited for it under the veil; looped, ~290 ms, the same pixels and the same fps (the stars' cells looped too cost 6–9 %
     of the fps on an integrated GPU: they stay written out) */
  /* the sky's light alone: the night's gradient and the moon's glow */
  'vec3 skyRad(vec3 d){ float up = smoothstep(-0.05, 0.6, d.y); vec3 c = mix(uNHor, uNTop, up); c += vec3(0.55, 0.62, 0.75) * (0.006 * pow(max(dot(d, uMoonD), 0.0), 40.0) + 0.0015 * pow(max(dot(d, uMoonD), 0.0), 6.0)); return c * uNK; }   /* the creative chat (17 Dec.): night-blue by the moon too, a halo only */\n' +
  'float nH1(float i, float s){ return fract(sin(i * 12.9898 + s * 78.233) * 43758.5453); }\n' +
  'float nN1(float x, float s){ float i = floor(x); float f = x - i; float u = f * f * (3.0 - 2.0 * f); return mix(nH1(i, s), nH1(i + 1.0, s), u); }\n' +
  'float nF1(float x, float s){ float v = 0.0; float a = 0.5; float f = 1.0; for (int o = 0; o < 4; o++){ v += a * nN1(x * f, s + float(o)); a *= 0.5; f *= 2.0; } return v / 0.9375; }\n' +
  'float ridgeElev(int k, float az){ float b = ' + BASE.map(F).reduceRight((acc, v, i) => i === BASE.length - 1 ? F(v) : `k == ${i} ? ${F(v)} : (${acc})`, '') + ';\n' +
  '  float a = ' + AMP.map(F).reduceRight((acc, v, i) => i === AMP.length - 1 ? F(v) : `k == ${i} ? ${F(v)} : (${acc})`, '') + ';\n' +
  '  float f = ' + FRQ.map(F).reduceRight((acc, v, i) => i === FRQ.length - 1 ? F(v) : `k == ${i} ? ${F(v)} : (${acc})`, '') + ';\n' +
  '  return min(-0.15, b + a * (2.0 * nF1(az * f, float(k) * 7.0 + 1.0) - 1.0)); }\n' +
  'vec3 nH3(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }\n' +
  'float nN3(vec3 p){ vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f); float n000 = nH3(i).x; float n100 = nH3(i + vec3(1,0,0)).x; float n010 = nH3(i + vec3(0,1,0)).x; float n110 = nH3(i + vec3(1,1,0)).x;\n' +
  '  float n001 = nH3(i + vec3(0,0,1)).x; float n101 = nH3(i + vec3(1,0,1)).x; float n011 = nH3(i + vec3(0,1,1)).x; float n111 = nH3(i + vec3(1,1,1)).x;\n' +
  '  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y), mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z); }\n' +
  'float nF3(vec3 p){ float v = 0.0; float a = 0.5; int n = int(uLoopN); for (int o = 0; o < 4; o++){ if (o >= n) break; float k = o == 0 ? 1.0 : o == 1 ? 2.03 : o == 2 ? 4.01 : 8.05; v += a * nN3(p * k); a *= 0.5; } return v; }\n' +
  /* a layer of stars: one in some of the cells of a grid of K over the direction, a soft point, a few twinkling */
  'float nStars(vec3 d, float K, float p, float sz){ vec3 q = d * K; vec3 c = floor(q); float s = 0.0;\n' +
  '  for (int x = 0; x < 2; x++) for (int y = 0; y < 2; y++) for (int z = 0; z < 2; z++){ vec3 cc = c + vec3(float(x), float(y), float(z)); vec3 h = nH3(cc);\n' +
  '    if (h.x < p){ vec3 st = cc + nH3(cc + 7.1); float r = length(q - st); float b = pow(h.y, 6.0) * 0.9 + 0.1;\n' +
  '      float tw = 1.0 - uTw * step(0.75, h.z) * 0.55 * (0.5 + 0.5 * sin(uNT * 6.2832 / (2.0 + 2.0 * h.y) + h.x * 50.0));\n' +
  '      s += b * tw * exp(-r * r / (sz * sz)); } }\n' +
  '  return s; }\n' +
  'vec3 skyView(vec3 d){ vec3 c = skyRad(d); float el = degrees(asin(clamp(d.y, -1.0, 1.0))); float az = degrees(atan(d.x, -d.z));\n' +
  /* the galaxy: a soft band along its great circle, cloudy, torn by dark dust, warmer and brighter toward its core */
  '  float off = degrees(asin(clamp(abs(dot(d, uGalP)), 0.0, 1.0))); vec3 q = normalize(d - uGalP * dot(d, uGalP)); float core = pow(0.5 + 0.5 * dot(q, uGalA), 3.0);\n' +
  '  float glow = exp(-pow(off / ' + F(NIGHT.galaxy.width) + ', 2.0)) * (0.15 + 0.8 * pow(nF3(d * 4.0), 3.0)); float dust = smoothstep(0.48, 0.62, nF3(d * 11.0 + 3.0)) * exp(-pow(off / 5.0, 2.0));\n' +
  '  float gal = glow * (1.0 - 0.75 * dust) * (0.8 + 0.55 * core);   /* the owner (18 Dec.): it ran out over the room — the core ~1.2 ×, the arm over the room ~2.5 × (with the floor of the glow) */ c += mix(uGalC, uGalW, pow(core, 4.0)) * gal * 0.24 * uGalK;\n' +
  /* the stars: many faint ones (more inside the band), fewer bright ones */
  '  float dens = 1.0 + 14.0 * glow;   /* the band made of stars, not of haze */ c += vec3(0.9, 0.95, 1.0) * (nStars(d, 260.0, 0.22 * dens, 0.10) * 0.35 + nStars(d, 90.0, 0.05, 0.08) * 1.6) * uStarK;\n' +
  /* the moon: a white-blue disc with faint marks, and a halo; the trees hide most of it */
  '  float dm = degrees(acos(clamp(dot(d, uMoonD), -1.0, 1.0))); float disc = smoothstep(' + F(NIGHT.moon.r) + ' + 0.08, ' + F(NIGHT.moon.r) + ' - 0.08, dm) * (0.85 + 0.15 * nF3(d * 400.0));\n' +
  '  c += (vec3(0.92, 0.95, 1.0) * disc * 1.4 + vec3(0.6, 0.68, 0.8) * exp(-dm / 3.0) * 0.03) * uMoonK;   /* the disc white, its halo small: the sky keeps natural colours */\n' +
  /* the shooting star: a short streak along its arc, from its tail to its head */
  '  if (uShA.w >= 0.0){ vec3 a = normalize(uShA.xyz); vec3 b = normalize(uShB.xyz); vec3 n = normalize(cross(a, b)); float o = asin(clamp(dot(d, n), -1.0, 1.0)); vec3 qq = normalize(d - n * dot(d, n));\n' +
  '    float tot = acos(clamp(dot(a, b), -1.0, 1.0)); float al = atan(dot(cross(a, qq), n), dot(a, qq)) / tot; float p = uShA.w; float tail = clamp((al - (p - 0.35)) / 0.35, 0.0, 1.0) * step(al, p) * step(0.0, al);\n' +
  '    c += vec3(0.85, 0.92, 1.0) * tail * tail * exp(-pow(o / 0.0016, 2.0)) * 1.2 * uShB.w; }\n' +
  /* behind the screen, below the eye: the ranges, darkest near; mist low in each valley; lakes in some valleys mirroring the sky */
  '#ifndef PANO\n' +   /* round M, the owner's option A: with the Blender panorama (PANO) these drawn ranges give way to it */
  '  float sec = 1.0 - smoothstep(70.0, 85.0, abs(az));\n' +
  '  if (el < 0.5 && sec > 0.0){ int lay = ' + NIGHT.layers + '; float below = -90.0;\n' +
  '    for (int k = 0; k < ' + NIGHT.layers + '; k++){ float r = ridgeElev(k, az); if (lay == ' + NIGHT.layers + ' && el < mix(-0.15, r, sec)){ lay = k; } if (lay == ' + NIGHT.layers + ') below = mix(-0.15, r, sec); }\n' +
  '    if (lay < ' + NIGHT.layers + '){ float t = float(lay) / ' + F(NIGHT.layers - 1) + '; vec3 m = mix(uNNear, uNFar, t) * (0.8 + 0.4 * nN1(az * 0.8 + float(lay), 2.0)) * uNK;\n' +
  '      m += uMoonC * 0.004 * (1.0 - t);   /* the moon behind the viewer lights their faces, faintly */\n' +
  '      float rid = mix(-0.15, ridgeElev(lay, az), sec); m *= mix(0.6, 1.1, smoothstep(below, rid, el)); m += uMoonC * 0.012 * uNK * smoothstep(rid - 0.35, rid, el);   /* darker low, a moonlit rim */\n' +
  '      float mist = lay > 0 ? 1.0 - smoothstep(below, below + 0.9, el) : 0.0; float lake = lay > 0 && lay < 4 ? step(0.55, nN1(az * 0.05 + float(lay) * 3.7, 5.0)) * (1.0 - smoothstep(below + 0.2, below + 0.7, el)) : 0.0;\n' +
  '      vec3 refl = skyRad(vec3(d.x, -d.y, d.z)) * 1.2 + uMoonC * 0.03;\n' +
  '      m = mix(m, uNMist * 0.22 * uNK, mist * 0.8); m = mix(m, refl, lake * ' + F(NIGHT.lake) + ' * 2.0); c = mix(c, m, sec); }\n' +
  '    else c = mix(c, mix(uNHor, uNMist * 0.05, 0.4) * uNK, sec * smoothstep(0.5, -0.15, el)); }\n' +
  '  else if (el < 0.0) c = mix(c, uNHor * 0.6 * uNK, smoothstep(0.0, -3.0, el));\n' +
  '#else\n  if (el < 0.0) c = mix(c, uNHor * 0.6 * uNK, smoothstep(0.0, -3.0, el));\n#endif\n' +
  '  return c; }\n' +
  /* the Blender panorama (blender/montanhas_m.py): its colour as shown (display values, laid over the sky after the colour table),
     its cover and lakes in the mask (R, G) — az × el over uPanoR (lon0, lon1, lat0, lat1); below its lowest row, that row */
  '#ifdef PANO\nuniform sampler2D uPano; uniform sampler2D uPanoM; uniform vec4 uPanoR; uniform float uPanoK;\n' +
  'vec4 panoAt(vec3 d){ float el = degrees(asin(clamp(d.y, -1.0, 1.0))); float az = degrees(atan(d.x, -d.z));\n' +
  '  vec2 uv = vec2((az - uPanoR.x) / (uPanoR.y - uPanoR.x), 1.0 - clamp((el - uPanoR.z) / (uPanoR.w - uPanoR.z), 0.002, 0.998));   /* the site loads it unflipped: row 0 on top */ if (uv.x < 0.0 || uv.x > 1.0) return vec4(0.0);\n' +
  '  return vec4(texture2D(uPano, uv).rgb * uPanoK, texture2D(uPanoM, uv).r); }\n#endif\n';

/* tests only: what the sky shows toward d (the GLSL's own rules) — 'montanha', 'lago' or 'ceu' — and whether a line of sight from C
   along d passes through the oculus' void (blender/noite_m.py's rule: anfi_a2's outline, at the wall r 9–11 m) */
let panoMask = null;   // { data, w, h }: the panorama's mask, once the site has read it (setPanoMask)
export function setPanoMask(m) { panoMask = m; }
export function skyPart(d) {
  if (panoMask) { const [az0, el] = azElOf(d), az = az0 > 180 ? az0 - 360 : az0, u = (az - PANO.lon[0]) / (PANO.lon[1] - PANO.lon[0]), v = Math.min(0.998, Math.max(0.002, (el - PANO.lat[0]) / (PANO.lat[1] - PANO.lat[0])));
    if (u < 0 || u > 1) return 'ceu'; const x = Math.min(panoMask.w - 1, Math.floor(u * panoMask.w)), y = Math.min(panoMask.h - 1, Math.floor((1 - v) * panoMask.h)), i = (y * panoMask.w + x) * 4;
    return panoMask.data[i] < 128 ? 'ceu' : panoMask.data[i + 1] >= 128 ? 'lago' : 'montanha'; }
  const [az0, el] = azElOf(d), az = az0 > 180 ? az0 - 360 : az0, sec = 1 - Math.min(1, Math.max(0, (Math.abs(az) - 70) / 15));
  if (el >= 0.5 || sec <= 0) return 'ceu';
  let below = -90;
  for (let k = 0; k < NIGHT.layers; k++) { const r = -0.15 + (ridgeElev(k, az) + 0.15) * sec;
    if (el < r) { const lake = k > 0 && k < 4 && noise1(az * 0.05 + k * 3.7, 5) >= 0.55 && el < below + 0.5; return lake ? 'lago' : 'montanha'; } below = r; }
  return 'ceu';
}
const OC = { peak: 7.6, at: 3, left: -45, right: 50, p: 4 };
function oculusY(th) { if (!(th > OC.left && th < OC.right)) return -1; const x = th > OC.at ? (th - OC.at) / (OC.right - OC.at) : (th - OC.at) / (OC.at - OC.left); return OC.peak * Math.max(0, 1 - Math.abs(x) ** OC.p) ** (1 / OC.p); }
export function throughOculus(C, d, far = 80) {
  const D = [d[0] * far, d[1] * far, d[2] * far], a = D[0] ** 2 + D[2] ** 2, b = 2 * (C[0] * D[0] + C[2] * D[2]);
  for (const R of [9, 10, 11]) { const c = C[0] ** 2 + C[2] ** 2 - R * R, disc = b * b - 4 * a * c; if (disc < 0 || a < 1e-9) continue;
    for (const t of [(-b + Math.sqrt(disc)) / (2 * a), (-b - Math.sqrt(disc)) / (2 * a)]) { if (t <= 0 || t >= 1) continue;
      const P = [C[0] + t * D[0], C[1] + t * D[1], C[2] + t * D[2]], th = Math.atan2(P[0], -P[2]) / R_, oy = oculusY(th); if (oy > 0 && P[1] > -0.5 && P[1] < oy + 0.3) return true; } }
  return false;
}
const R_ = Math.PI / 180;

/* the night is on only when anfi.json has it (blender/anfi_c.py writes it from a night bake, --m): a sunset bake keeps the sunset, and
   the room then asks for neither the summit nor the panorama (the final review of round M: a preview fallback made the sunset unreachable) */
export function nightOf(info) { return info && info.forest ? (info.night || null) : null; }
