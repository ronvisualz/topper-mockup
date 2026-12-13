/* mockup v6, round J (J-DESIGN «3 · A espiral sem torcidas») — the film strip's path as a real film can take it. A film bends across its
   width (round a reel) and twists slowly; it never bends sideways in its own plane. So the path is wound on an invisible prism: its plan
   (seen along the prism's axis) is a curve of straight runs and round ends, and the film climbs the axis at a steady rate per length of
   that plan. Unrolled, the prism is a plane and the film on it a straight band — no sideways bend anywhere, and the only twist is the
   gentle one the climb gives in the round ends. The ends of the loops turn the film over by themselves: the band one reads (in front)
   shows its front, the bands above and below (behind) their back, as in round H, with no half turns.
   Plan, from the hat's mouth: a short run back and to the left, the bottom band (behind) to the left, the left end coming forward, the band
   one reads (in front) to the right, the right end going back, the top band (behind) to the left and out of the frame.
   No DOM: used by filmstrip.js and by mockup/tools/test-filmpath.mjs (Node). THREE comes in as an argument. */
export const FUNNEL_W = 0.3;              // the film out of the hat's mouth at 30 % of its width (round H, J4: ≤ 35 %)
const MOUTH_IN = 0.15, SAMPLES = 701;

// per layout: lengths in u (the half width one sees at the band's depth), depths in metres, angles in degrees
//   zc: the band one reads' depth · share: a frame's length over the width one sees there · flat: the band one reads, in frame lengths
//   r: the round ends' radius · climb: the film's rise along the axis per unit of plan · roll: the whole coil turned about the view axis
//   lead: the run from the mouth (its length, its heading off the bottom band — < 0 toward the camera, J2 — the radius it straightens on) · out: the top band's length
//   at: the band's centre on screen (x, y from −1 to 1)
export const WIDE = { zc: 2.3, share: 0.20, flat: 3.1, r: 0.55, climb: 0.25, roll: 11, tilt: 8, lead: { len: 0.3, head: -35, R: 0.35 }, bottom: 0.95, out: 2.6, at: [0, 0.04] };
export const TALL = { zc: 2.2, share: 0.556, flat: 1.3, r: 0.95, climb: 0.40, roll: 5, tilt: 6, lead: { len: 0.6, head: -50, R: 0.5 }, bottom: 0.4, out: 4.0, at: [0, -0.06] };

export function buildPath(THREE, { aspect, fov, tall }) {
  const cfg = tall ? TALL : WIDE, f = Math.tan(THREE.MathUtils.degToRad(fov / 2)), u = f * aspect * cfg.zc;
  const L = cfg.share * 2 * u, W = L / 1.5, D = THREE.MathUtils.degToRad;
  // the loops and the run from the mouth keep their size in metres whatever the window's shape (u at the reference shape): wider, the bands grow, not the depth
  const ur = f * (tall ? 390 / 844 : 1.6) * cfg.zc, r = cfg.r * ur;
  // and the coil keeps its height: on a wider window the bands are longer, so they climb and lean less (as round H's path, in the window's terms, did)
  const sq = Math.min(1, ur / u), k = cfg.climb * sq;
  // the plan: a turtle in (X right, Z away from the camera), heading 0 = +X
  const segs = [], add = (len, curv) => segs.push({ len, curv });
  // heading at the mouth: to the left and away (head > 0), or (round J2) to the left and toward the camera (head < 0) — the hat's mouth,
  // turned along it, then faces the viewer and the film comes out of the mouth, not the hat's side
  const head = D(cfg.lead.head), h0 = Math.PI - head;
  add(cfg.lead.len * ur, 0); add(Math.abs(head) * cfg.lead.R * ur, Math.sign(head) / (cfg.lead.R * ur));   // straighten to −X
  add(cfg.bottom * u, 0);                            // the bottom band, behind
  add(Math.PI * r, 1 / r);                           // the left end, coming forward
  const lStart = segs.reduce((a, s) => a + s.len, 0) - Math.PI * r, fStart = lStart + Math.PI * r; add(cfg.flat * L, 0);                   // the band one reads, in front, to the right
  add(Math.PI * r, 1 / r);                           // the right end, going back
  add(cfg.out * u, 0);                               // the top band, behind, to the left and out
  const planLen = segs.reduce((a, s) => a + s.len, 0), pc = fStart + cfg.flat * L / 2;
  // walk the plan finely, then resample evenly
  const fine = [], N = 6000; let x = 0, z = 0, hd = h0, si = 0, sAcc = 0;
  for (let i = 0; i <= N; i++) {
    const p = i / N * planLen; while (si < segs.length - 1 && p > sAcc + segs[si].len) { sAcc += segs[si].len; si++; }
    fine.push([p, x, z, hd]); const dp = planLen / N, c = segs[si].curv;
    if (c === 0) { x += Math.cos(hd) * dp; z += Math.sin(hd) * dp; } else { const nh = hd + c * dp; x += (Math.sin(nh) - Math.sin(hd)) / c; z += (Math.cos(hd) - Math.cos(nh)) / c; hd = nh; }
  }
  // the band one reads' middle: the origin; the roll about the view axis; the centre on screen at `at`
  const mid = fine[Math.round(pc / planLen * N)], roll = Math.atan(Math.tan(D(cfg.roll)) * sq), cr = Math.cos(roll), sr = Math.sin(roll);
  const cx = cfg.at[0] * f * aspect * cfg.zc, cy = cfg.at[1] * f * cfg.zc;
  const tl = D(cfg.tilt || 0), ct = Math.cos(tl), st = Math.sin(tl);   // tilt: the axis leant about the horizontal (its top toward the camera, +)
  const rig = (X, Y, Z) => { const y = Y * ct - Z * st, z = Y * st + Z * ct; return [X * cr - y * sr, X * sr + y * cr, z]; };
  const toCam = (X, Y, Z) => { const [a, b, c] = rig(X, Y, Z); return new THREE.Vector3(a + cx, b + cy, -(cfg.zc + c)); };
  const n = SAMPLES, pos = new Float32Array(n * 3), side = new Float32Array(n * 3), nrm = new Float32Array(n * 3), s = new Float32Array(n);
  const len3 = planLen * Math.sqrt(1 + k * k);
  for (let i = 0; i < n; i++) {
    const p = i / (n - 1) * planLen, j = Math.min(N, Math.round(p / planLen * N)), [, X, Z, h] = fine[j];
    const P = toCam(X - mid[1], k * (p - pc), Z - mid[2]);
    const cv = rig(Math.cos(h), 0, Math.sin(h)), av = rig(0, 1, 0), c = new THREE.Vector3(cv[0], cv[1], -cv[2]), ax = new THREE.Vector3(av[0], av[1], -av[2]);   // the plan's tangent and the axis, in the camera's space
    const T = c.clone().addScaledVector(ax, k).normalize(), Sd = ax.clone().addScaledVector(c, -k).normalize(), Nm = new THREE.Vector3().crossVectors(T, Sd);
    pos.set([P.x, P.y, P.z], i * 3); side.set([Sd.x, Sd.y, Sd.z], i * 3); nrm.set([Nm.x, Nm.y, Nm.z], i * 3); s[i] = p * Math.sqrt(1 + k * k) / L;
  }
  const sC = pc * Math.sqrt(1 + k * k) / L, flatHalf = cfg.flat * L / 2 * Math.sqrt(1 + k * k) / L, total = len3 / L;
  // the front: the face turned to the camera at the band's middle
  const ic = Math.round(pc / planLen * (n - 1)), front = (nrm[ic * 3] * -pos[ic * 3] + nrm[ic * 3 + 1] * -pos[ic * 3 + 1] + nrm[ic * 3 + 2] * -pos[ic * 3 + 2]) > 0 ? 1 : -1;
  if (front < 0) for (let i = 0; i < nrm.length; i++) nrm[i] = -nrm[i];
  const bandStart = sC - flatHalf - 0.1, toS = p => p * Math.sqrt(1 + k * k) / L, rStart = fStart + cfg.flat * L;
  const loops = [[toS(lStart), toS(fStart)], [toS(rStart), toS(rStart + Math.PI * r)]];   // the two round ends (frame lengths), for the tests
  const idx = sv => Math.max(0, Math.min(n - 1, Math.round(sv / total * (n - 1))));
  const smooth = (a, b, t) => { const q = Math.max(0, Math.min(1, (t - a) / (b - a))); return q * q * (3 - 2 * q); };
  return {
    n, len: len3, L, W, sC, total, flatHalf, bandStart, loops, pos, side, nrm, s,
    mouth: { pos: new THREE.Vector3(pos[0], pos[1], pos[2]), dir: new THREE.Vector3(pos[3] - pos[0], pos[4] - pos[1], pos[5] - pos[2]).normalize() },
    widthAt: sv => FUNNEL_W + (1 - FUNNEL_W) * smooth(MOUTH_IN, bandStart, sv),
    faceAt: sv => { const i = idx(sv); return nrm[i * 3] * -pos[i * 3] + nrm[i * 3 + 1] * -pos[i * 3 + 1] + nrm[i * 3 + 2] * -pos[i * 3 + 2] >= 0 ? 1 : -1; }
  };
}
