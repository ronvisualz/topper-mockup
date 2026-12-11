/* mockup v6, round G — the film strip that comes out of a hat (G-DESIGN). A ribbon of film along a fixed path held in front of the camera,
   drawn as in the owner's reference: out of the hat's mouth at the lower right (the lower centre on a phone), along the bottom to the left,
   up, across the middle facing us (the part one reads: three frames on a computer, one on a phone), and off the frame at the top left. The
   path stays where it is; the film runs along it — forward, more film comes out of the hat and the frames travel up and away; back, the film
   goes back into the hat. Nothing on it ever stands still while it moves: everything that moves enters or leaves by the hat's mouth.
   The frames: each video's small poster, in one atlas texture per theme; the centre frame shows its loop (one video at a time).
   Content coordinate along the film, in frame lengths: frame i covers [−(i+1), −i]; a point of the ribbon at arc length s (from the mouth, in
   frame lengths) shows content c = s − offset. Offset 0: the film's head at the mouth (all of it inside the hat). */
import * as THREE from 'three';

// the path in the window's own terms: x and y from −1 to 1 (left → right, bottom → top), z the distance from the camera in metres; the
// first point is the hat's mouth, CENTRE the point the chosen frame sits on
// round H: the owner's spiral — from the mouth along the bottom to the left, a roll up, the band one reads rising to the right (≈ 25° on
// screen, as the reference's), a roll up at the right, the top band back to the left and out. flat: the half-length (frame lengths) of the
// band one reads, untwisted; roll: the length over which each curl turns the film over (a half turn about its length)
const WIDE = { pts: [[0.70, -0.64, 2.4], [0.30, -0.82, 2.6], [-0.22, -0.86, 2.8], [-0.66, -0.78, 3.0], [-0.90, -0.62, 3.1], [-0.84, -0.46, 2.9], [-0.56, -0.38, 2.5], [0.0, 0.0, 2.3], [0.56, 0.38, 2.5],
  [0.84, 0.50, 2.9], [0.90, 0.68, 3.1], [0.62, 0.80, 3.1], [0.06, 0.84, 3.3], [-0.64, 0.90, 3.6], [-1.6, 1.0, 4.0]], centre: 7, share: 0.20, flat: 1.55, roll: 1.1 };
const TALL = { pts: [[0.16, -0.84, 2.4], [-0.32, -0.88, 2.6], [-0.82, -0.80, 2.8], [-1.00, -0.56, 2.9], [-0.80, -0.30, 2.6], [0.0, -0.06, 2.2], [0.80, 0.18, 2.6], [1.00, 0.44, 2.9],
  [0.72, 0.64, 3.1], [0.0, 0.76, 3.4], [-0.84, 0.88, 3.7], [-1.9, 1.04, 4.1]], centre: 5, share: 0.62, flat: 0.55, roll: 0.9 };
const SEG = 700;                         // ribbon samples along the path
export const FRAME_ASPECT = 1.5;         // a frame's length over the film's width (the picture inside it 16:9-ish)
const OVER = 0.35;                       // how far past the first or the last frame the film may be pulled before it springs back
export const MOUTH_IN = 0.15;            // the hat's mouth, this far along the path from its first point (frame lengths): nothing of the film before it
const LEAD = 0.8;                        // the reel's head before round H; now worked out in layout so the film fills the S
export const FUNNEL = { w: 0.3, len: 1.5 };   // round H: the film out of the hat's mouth at 30 % of its width, full after 1.5 frame lengths

export function createFilmStrip({ camera }) {
  const group = new THREE.Group(); group.name = 'fita'; group.visible = false; camera.add(group);
  const ink = new THREE.Color('#0c0c10'), paper = new THREE.Color('#e6e1dc'), back = new THREE.Color('#eeeeee');   // Brand Kit (round H: the film's back, grey #EEEEEE)
  const uni = { uOffset: { value: 0 }, uN: { value: 0 }, uAtlas: { value: null }, uCols: { value: 4 }, uRows: { value: 3 }, uVid: { value: null }, uVidIdx: { value: -1 }, uVidOn: { value: 0 },
    uInk: { value: ink }, uPaper: { value: paper }, uFade: { value: 1 }, uLead: { value: LEAD }, uHide: { value: MOUTH_IN }, uIdBack: { value: 0 }, uBack: { value: back } };
  const mat = new THREE.ShaderMaterial({ uniforms: uni, side: THREE.DoubleSide, toneMapped: false, transparent: true, depthWrite: true,
    vertexShader: 'attribute float aS; attribute float aV; varying float vS; varying float vV; void main(){ vS = aS; vV = aV; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform float uOffset; uniform float uN; uniform sampler2D uAtlas; uniform float uCols; uniform float uRows; uniform sampler2D uVid; uniform float uVidIdx; uniform float uVidOn;',
      'uniform vec3 uInk; uniform vec3 uPaper; uniform float uFade; uniform float uLead; uniform float uHide; uniform float uIdBack; uniform vec3 uBack; varying float vS; varying float vV;',
      'void main(){',
      '  float fi = uOffset - vS, i = floor(fi), u = fract(fi);',               // u: 0 at the frame's outer end, 1 at its inner end
      '  if (vS < uHide || fi < -uLead) discard;',                            // inside the hat; past the reel's head (no film there yet)
      '  vec3 col = uInk + vec3(0.012);',
      '  float px = fract(fi * 5.0), row = step(0.025, vV) * step(vV, 0.095) + step(0.905, vV) * step(vV, 0.975);',
      '  float hole = row * smoothstep(0.16, 0.22, px) * (1.0 - smoothstep(0.6, 0.66, px));',
      '  col = mix(col, uPaper * 0.82, hole); float pic = 0.0;',
      '  float pu = (u - 0.05) / 0.90, pv = (vV - 0.12) / 0.76;',
      '  if (pu > 0.0 && pu < 1.0 && pv > 0.0 && pv < 1.0) {',
      '    vec2 q = vec2(1.0 - pu, 1.0 - pv);',                                   // the picture reads left to right along the middle band, top up
      '    if (i >= 0.0 && i < uN) { vec3 img;',
      '      if (uVidOn > 0.5 && abs(i - uVidIdx) < 0.5) img = texture2D(uVid, q).rgb;',
      '      else { float ci = mod(i, uCols), ri = floor(i / uCols); img = texture2D(uAtlas, vec2((ci + q.x) / uCols, 1.0 - (ri + 1.0 - q.y) / uRows)).rgb; }',
      '      col = img; pic = 1.0; }',
      '    else col = uPaper * 0.09;',                                         // blank film: the reel's leader
      '  }',
      /* round H: the back — no picture: the film's plain grey, its perforated margins a shade darker, the frames' edges only hinted, the holes light */
      '  if (!gl_FrontFacing) { float edge = 1.0 - step(0.12, vV) * step(vV, 0.88), div = 1.0 - smoothstep(0.0, 0.025, min(u, 1.0 - u));',
      '    col = uBack * mix(0.74, 0.60, edge); col = mix(col, uBack * 0.46, div * (1.0 - edge) * 0.55); col = mix(col, uBack * 0.95, hole); pic = 0.0; }',
      '  if (uIdBack > 0.5) { gl_FragColor = vec4(gl_FrontFacing ? 0.0 : pic, gl_FrontFacing ? pic : 0.0, 0.0, 1.0); return; }',   // round H, tests: a picture drawn (after the back's own colour) on the back (red) or the front (green)
      '  gl_FragColor = vec4(col, uFade);',
      '#include <colorspace_fragment>',
      '}'].join('\n')
  });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); mesh.frustumCulled = false; mesh.renderOrder = 5; group.add(mesh);
  let L = 1, W = 1, sC = 0, total = 0, len = 1, path = null, cfg = WIDE, mouth = { pos: new THREE.Vector3(), dir: new THREE.Vector3(0, 1, 0) };
  // round H: the twist at arc length s (frame lengths) and the film's width there (of W) — one function each, for the ribbon and the tests
  // the half turn: none across the band one reads, π past each roll (the other face to us)
  const twistAt = s => { const d = Math.abs(s - sC); return (s < sC ? 1 : -1) * Math.PI * THREE.MathUtils.smootherstep(d, cfg.flat, cfg.flat + cfg.roll); };
  const widthAt = s => THREE.MathUtils.lerp(FUNNEL.w, 1, THREE.MathUtils.smootherstep(s, MOUTH_IN, MOUTH_IN + FUNNEL.len));   // the funnel
  let lead = LEAD;
  const FLAT = () => cfg.flat || 1.2;
  // the path in camera space for this window (its lens and shape): the points, the ribbon, the frame's length and the centre's arc length
  function layout() {
    const asp = camera.aspect, tall = asp < 1, f = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)); cfg = tall ? TALL : WIDE;
    const P = cfg.pts.map(([x, y, z]) => new THREE.Vector3(x * f * asp * z, y * f * z, -z));
    const zc = cfg.pts[cfg.centre][2]; L = cfg.share * 2 * f * asp * zc; W = L / FRAME_ASPECT;
    const curve = new THREE.CatmullRomCurve3(P, false, 'centripetal'), lens = curve.getLengths(SEG); len = lens[SEG]; path = curve;
    // the centre's arc length: the sample nearest the centre point
    let best = 0, bd = 1e9; for (let k = 0; k <= SEG; k++) { const d = curve.getPointAt(k / SEG).distanceTo(P[cfg.centre]); if (d < bd) { bd = d; best = k; } }
    sC = (best / SEG) * len / L; total = len / L;
    lead = total + 1 + OVER - (sC + 0.5); uni.uLead.value = lead;   // round H: the S always full: the reel's head past the path's end with the first video at the centre
    const pos = new Float32Array((SEG + 1) * 6), aS = new Float32Array((SEG + 1) * 2), aV = new Float32Array((SEG + 1) * 2), idx = [];
    const p = new THREE.Vector3(), t = new THREE.Vector3(), s0 = new THREE.Vector3(), toCam = new THREE.Vector3(), q = new THREE.Quaternion();
    for (let k = 0; k <= SEG; k++) {
      const u = k / SEG; curve.getPointAt(u, p); curve.getTangentAt(u, t); toCam.copy(p).negate().normalize();
      s0.crossVectors(t, toCam).normalize();
      // a twist where the film turns (the curls), none across the part one reads: as in the reference, the bands show their other face
      const s = u * len / L, tw = twistAt(s);
      q.setFromAxisAngle(t, tw); s0.applyQuaternion(q);
      const hw = W / 2 * widthAt(s);
      pos.set([p.x - s0.x * hw, p.y - s0.y * hw, p.z - s0.z * hw, p.x + s0.x * hw, p.y + s0.y * hw, p.z + s0.z * hw], k * 6);
      aS.set([s, s], k * 2); aV.set([0, 1], k * 2);
      if (k < SEG) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aS', new THREE.BufferAttribute(aS, 1)); g.setAttribute('aV', new THREE.BufferAttribute(aV, 1));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((SEG + 1) * 4).map((_, j) => (j % 2 ? (Math.floor(j / 2) % 2) : aS[Math.floor(j / 2)])), 2)); g.setIndex(idx);
    mesh.geometry.dispose(); mesh.geometry = g;
    mouth.pos.copy(P[0]); curve.getTangentAt(0, mouth.dir);
  }
  // the film's position along the path, its pull and its settling on a frame
  const st = { offset: 0, vel: 0, n: 0, idle: 1e9, settle: true };
  const lo = () => sC + 0.5, hi = () => sC + Math.max(1, st.n) - 0.5;
  function nudge(d) {                     // a gesture's step (frame lengths): past the ends it pulls against a spring
    const o = st.offset, past = o < lo() ? lo() - o : o > hi() ? o - hi() : 0;
    st.offset += d * (past > 0 && Math.sign(d) === (o < lo() ? -1 : 1) ? Math.max(0.15, 1 - past / OVER) * 0.5 : 1);
    st.offset = Math.max(lo() - OVER, Math.min(hi() + OVER, st.offset)); st.idle = 0; st.settle = false;
  }
  function update(dt) {
    st.idle += dt;
    if (st.idle > 0.14) {                  // let go: it settles with the nearest frame at the centre (within the ends)
      const target = Math.max(lo(), Math.min(hi(), lo() + Math.round(st.offset - lo())));
      st.offset += (target - st.offset) * (1 - Math.exp(-dt * 9)); if (Math.abs(target - st.offset) < 0.0015) { st.offset = target; st.settle = true; }
    }
    uni.uOffset.value = st.offset;
  }
  const centreIndex = () => Math.max(0, Math.min(st.n - 1, Math.round(st.offset - lo())));
  return {
    group, mesh, mat, uni, layout, update, nudge,
    get L() { return L; }, get W() { return W; }, get sC() { return sC; }, get total() { return total; }, get mouth() { return mouth; }, get tall() { return cfg === TALL; },
    get shut() { return MOUTH_IN - lead; },   // the offset with the film's head at the hat's mouth: all of it inside
    get offset() { return st.offset; }, set offset(v) { st.offset = v; uni.uOffset.value = v; },
    get n() { return st.n; }, set n(v) { st.n = v; uni.uN.value = v; },
    get settled() { return st.settle; }, get idle() { return st.idle; },
    centreIndex, offsetFor: i => lo() + i, lo, hi,
    // the point of the path at arc length s (frame lengths from the mouth), in the camera's space; a frame's middle: s = offset − i − ½
    pointAt(s, v = new THREE.Vector3()) { return path ? path.getPointAt(Math.max(0, Math.min(1, s * L / len)), v) : v.set(0, 0, -1); },
    // which frame (video index) a hit on the ribbon falls on, or −1 (the leader, the picture's margin)
    frameAt(hitS) { const fi = st.offset - hitS, i = Math.floor(fi); return i >= 0 && i < st.n ? i : -1; },
    drawn(hitS) { return hitS >= MOUTH_IN && st.offset - hitS >= -lead; },
    // round H: the face turned to the camera at arc length s (+1 the front, −1 the back), the film's width there (of W), the frames whole in
    // the band one reads (untwisted, all of each frame within it); where the path ends (frame lengths)
    faceAt(s) { return Math.abs(twistAt(s)) < Math.PI / 2 ? 1 : -1; }, widthAt, get share() { return cfg.share; }, get head() { return st.offset + lead; },
    bandFrames() { let n = 0; for (let i = 0; i < st.n; i++) { const a = st.offset - i - 1, b = st.offset - i; if (a >= sC - FLAT() - 1e-6 && b <= sC + FLAT() + 1e-6) n++; } return n; },   // is there film at that point of the path (out of the hat, not past its head)
    goTo(i) { st.offset = lo() + i; st.idle = 1e9; st.settle = true; uni.uOffset.value = st.offset; },
    hold() { st.idle = 0; st.settle = false; },
    dispose() { camera.remove(group); mesh.geometry.dispose(); mat.dispose(); }
  };
}

// one atlas per theme: each video's small poster drawn to cover a 512 × 288 cell (columns of 4)
export function buildAtlas(images) {
  const cols = 4, rows = Math.max(1, Math.ceil(images.length / cols)), cw = 512, ch = 288, c = document.createElement('canvas'); c.width = cols * cw; c.height = rows * ch;
  const g = c.getContext('2d'); g.fillStyle = '#0c0c10'; g.fillRect(0, 0, c.width, c.height);
  images.forEach((im, i) => { if (!im || !im.width) return; const x = (i % cols) * cw, y = Math.floor(i / cols) * ch, k = Math.max(cw / im.width, ch / im.height), w = im.width * k, h = im.height * k;
    g.save(); g.beginPath(); g.rect(x, y, cw, ch); g.clip(); g.drawImage(im, x + (cw - w) / 2, y + (ch - h) / 2, w, h); g.restore(); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; return { tex: t, cols, rows };
}
