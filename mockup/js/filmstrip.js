/* mockup v6, round G — the film strip that comes out of a hat (G-DESIGN). A ribbon of film along a fixed path held in front of the camera,
   drawn as in the owner's reference: out of the hat's mouth at the lower right (the lower centre on a phone), along the bottom to the left,
   up, across the middle facing us (the part one reads: three frames on a computer, one on a phone), and off the frame at the top left. The
   path stays where it is; the film runs along it — forward, more film comes out of the hat and the frames travel up and away; back, the film
   goes back into the hat. Nothing on it ever stands still while it moves: everything that moves enters or leaves by the hat's mouth.
   The frames: each video's small poster, in one atlas texture per theme; the centre frame shows its loop (one video at a time).
   Content coordinate along the film, in frame lengths: frame i covers [−(i+1), −i]; a point of the ribbon at arc length s (from the mouth, in
   frame lengths) shows content c = s − offset. Offset 0: the film's head at the mouth (all of it inside the hat). */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildPath, WIDE, TALL, FUNNEL_W } from './filmpath.js';

// round J: the path is filmpath.js's — a coil a real film can take (no half turns, never bent sideways), the funnel along the bottom band
export const FRAME_ASPECT = 1.5;         // a frame's length over the film's width (the picture inside it 16:9-ish)
const OVER = 0.35;                       // how far past the first or the last frame the film may be pulled before it springs back
export const MOUTH_IN = 0.15;            // the hat's mouth, this far along the path from its first point (frame lengths): nothing of the film before it
const LEAD = 0.8;                        // the reel's head before round H; now worked out in layout so the film fills the S
// round J (J-DESIGN «1 · O modelo no Blender»): the frame of film made in Blender (blender/filmstrip_j.py) — x along [0, 1], y across [0, 1],
// z the thickness (of the width; the front +z). Shipped as a script module (base64): the artifact host serves no .glb.
const FRAME_URL = new URL('../assets/film/film-j.glb.js', import.meta.url).href;
export async function loadFilmFrame() {
  const b64 = (await import(FRAME_URL)).default, bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), gltf = await new GLTFLoader().parseAsync(bin.buffer, '');
  let geo = null; gltf.scene.traverse(o => { if (o.isMesh && !geo) geo = o.geometry; }); return geo;
}
// the picture's own light: all of it given (emissive), none taken from the lights, so the covers keep their colour (J7); the acetate's sheen
// (a rougher gloss over the picture) still runs over it
const PIC_EMIT = 1.0, PIC_DIFFUSE = 0.0, PIC_SHEEN = 0.15, INK_SHEEN = 0.5;   /* the ink round the picture: half the gloss, so it stays the Brand Kit's near-black */

export function createFilmStrip({ camera, frame = null }) {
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
      '  if (uIdBack > 1.5) { gl_FragColor = vec4(fract(vS), floor(vS) / 64.0, 0.0, 1.0); return; }',   // round J, tests: which part of the film this pixel is
      '  if (uIdBack > 0.5) { gl_FragColor = vec4(gl_FrontFacing ? 0.0 : pic, gl_FrontFacing ? pic : 0.0, 0.0, 1.0); return; }',   // round H, tests: a picture drawn (after the back's own colour) on the back (red) or the front (green)
      '  gl_FragColor = vec4(col, uFade);',
      '#include <colorspace_fragment>',
      '}'].join('\n')
  });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); mesh.frustumCulled = false; mesh.renderOrder = 5; group.add(mesh);
  /* round J (Task 3): the 3D film — the Blender frame repeated along the film (one copy per frame, a window of copies that slides with the
     film) and bent on the graphics card along the coil (the path's samples in a float texture: position, across, the front's normal), lit by
     the strip scene's lights. The flat ribbon above stays, unseen, for the click (the ray cannot see a shape bent on the card). */
  const filmUni = { uPath: { value: null }, uN3: { value: 1 }, uTotal: { value: 1 }, uL: { value: 1 }, uW: { value: 1 }, uFunW: { value: FUNNEL_W }, uBandStart: { value: 1 }, uMouthIn: { value: MOUTH_IN }, uJ0: { value: 0 } };
  let film = null, pathTex = null;
  function setFrame(geo) {
    if (film || !geo) return;
    const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; g.setAttribute('position', geo.getAttribute('position')); g.setAttribute('normal', geo.getAttribute('normal')); g.instanceCount = 0;
    const fm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0, transparent: true, toneMapped: false });
    fm.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, uni, filmUni);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + "\nuniform highp sampler2D uPath; uniform float uN3; uniform float uTotal; uniform float uL; uniform float uW; uniform float uFunW; uniform float uBandStart; uniform float uMouthIn; uniform float uJ0; uniform float uOffset;\nvarying float vS; varying float vV; varying float vNz; varying float vFi;\nvec3 jPath(int row, float s) { float x = clamp(s / uTotal, 0.0, 1.0) * (uN3 - 1.0), f = floor(x); int i = int(f), j = min(i + 1, int(uN3) - 1);\n  return mix(texelFetch(uPath, ivec2(i, row), 0).xyz, texelFetch(uPath, ivec2(j, row), 0).xyz, x - f); }").replace('#include <beginnormal_vertex>', "\n  float jFi = uJ0 + float(gl_InstanceID) + position.x, jS = uOffset - jFi;          // this copy's frame, the vertex's arc length\n  vec3 jP = jPath(0, jS), jSd = normalize(jPath(1, jS)), jNn = normalize(jPath(2, jS)), jT = cross(jSd, jNn);\n  float jW = uFunW + (1.0 - uFunW) * smoothstep(uMouthIn, uBandStart, jS);           // the funnel\n  vec3 jNm = normal / vec3(uL, uW * jW, uW);                                           // the model's normal under the frame's own scale\n  vec3 objectNormal = normalize(-jNm.x * jT - jNm.y * jSd + jNm.z * jNn);              // along: −T (s falls as x grows); across: −side; thickness: the front\n  vS = jS; vV = position.y; vNz = normal.z; vFi = jFi;").replace('#include <begin_vertex>', "\n  vec3 transformed = jP + jSd * (0.5 - position.y) * uW * jW + jNn * position.z * uW;");
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + "\nuniform float uOffset; uniform float uN; uniform sampler2D uAtlas; uniform float uCols; uniform float uRows; uniform sampler2D uVid; uniform float uVidIdx; uniform float uVidOn;\nuniform vec3 uInk; uniform vec3 uPaper; uniform vec3 uBack; uniform float uFade; uniform float uLead; uniform float uHide; uniform float uIdBack; uniform float uTotal;\nvarying float vS; varying float vV; varying float vNz; varying float vFi;\nfloat jPic = 0.0, jRough = 0.4, jSheen = 1.0; vec3 jImg = vec3(0.0);").replace('#include <color_fragment>', '#include <color_fragment>\n' + "\n  if (vS < uHide || vFi < -uLead || vS > uTotal) discard;                             // inside the hat; past the reel's head; past the path's end\n  float jI = floor(vFi), jU = vFi - jI; vec3 jCol;\n  if (vNz > 0.5) {                                                                     // the front: the picture in its window, the film's ink around it\n    jCol = uInk + vec3(0.012); jRough = 0.5; jSheen = INK_SHEEN;\n    float pu = (jU - 0.05) / 0.90, pv = (vV - 0.12) / 0.76;\n    if (pu > 0.0 && pu < 1.0 && pv > 0.0 && pv < 1.0) { vec2 q = vec2(1.0 - pu, 1.0 - pv);\n      if (jI >= 0.0 && jI < uN) { if (uVidOn > 0.5 && abs(jI - uVidIdx) < 0.5) jImg = texture2D(uVid, q).rgb;\n        else { float ci = mod(jI, uCols), ri = floor(jI / uCols); jImg = texture2D(uAtlas, vec2((ci + q.x) / uCols, 1.0 - (ri + 1.0 - q.y) / uRows)).rgb; }\n        jPic = 1.0; jCol = jImg; jRough = 0.6; jSheen = PIC_SHEEN; }\n      else jCol = uPaper * 0.09; }                                                     // blank film: the reel's leader\n  } else if (vNz < -0.5) {                                                             // the back (round H: the film's plain grey, the margins a shade darker, the frames' edges hinted)\n    float edge = 1.0 - step(0.12, vV) * step(vV, 0.88), div = 1.0 - smoothstep(0.0, 0.025, min(jU, 1.0 - jU));\n    jCol = uBack * mix(0.74, 0.60, edge); jCol = mix(jCol, uBack * 0.46, div * (1.0 - edge) * 0.55); jRough = 0.45;\n  } else { jCol = uPaper; jRough = 0.5; }                                              // the edges and the holes' walls\n  diffuseColor.rgb = jCol * (jPic > 0.5 ? JPIC_DIFFUSE : 1.0); diffuseColor.a *= uFade;".replace('JPIC_DIFFUSE', PIC_DIFFUSE.toFixed(3)).replace('INK_SHEEN', INK_SHEEN.toFixed(3)).replace('PIC_SHEEN', PIC_SHEEN.toFixed(3)))
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = jRough;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += jImg * jPic * ' + PIC_EMIT.toFixed(3) + ';')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n  reflectedLight.directSpecular *= jSheen;')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n' + "\n  if (uIdBack > 1.5) gl_FragColor = vec4(fract(vS), floor(vS) / 64.0, 0.0, 1.0);         // tests: which part of the film this pixel is\n  else if (uIdBack > 0.5) gl_FragColor = vec4(vNz < -0.5 ? jPic : 0.0, vNz > 0.5 ? jPic : 0.0, 0.0, 1.0);   // tests: a picture on the back (red) or the front (green)");
    };
    fm.customProgramCacheKey = () => 'film-j';
    film = new THREE.Mesh(g, fm); film.name = 'pelicula'; film.frustumCulled = false; film.renderOrder = 5;
    film.onBeforeRender = () => { filmUni.uJ0.value = Math.floor(st.offset - total) - 1; };   // the copies' window: from past the path's end back to the mouth
    group.add(film); mesh.visible = false; if (P) fillPath();
  }
  function fillPath() {
    if (!film || !P) return; const n = P.n, d = new Float32Array(n * 3 * 4);
    for (let k = 0; k < n; k++) for (let r = 0; r < 3; r++) { const a = [P.pos, P.side, P.nrm][r], o = (r * n + k) * 4; d[o] = a[k * 3]; d[o + 1] = a[k * 3 + 1]; d[o + 2] = a[k * 3 + 2]; d[o + 3] = 1; }
    if (pathTex) pathTex.dispose(); pathTex = new THREE.DataTexture(d, n, 3, THREE.RGBAFormat, THREE.FloatType); pathTex.minFilter = pathTex.magFilter = THREE.NearestFilter; pathTex.needsUpdate = true;
    filmUni.uPath.value = pathTex; filmUni.uN3.value = n; filmUni.uTotal.value = P.total; filmUni.uL.value = P.L; filmUni.uW.value = P.W; filmUni.uBandStart.value = P.bandStart;
    film.geometry.instanceCount = Math.ceil(P.total) + 3;
  }
  let L = 1, W = 1, sC = 0, total = 0, P = null, tall = false, mouth = { pos: new THREE.Vector3(), dir: new THREE.Vector3(0, 1, 0) };
  // round J: the film's width there (of W): the funnel, from the path
  const widthAt = s => (P ? P.widthAt(s) : 1);
  let lead = LEAD;
  const FLAT = () => (P ? P.flatHalf : 1.2);
  // the path in camera space for this window (its lens and shape): filmpath.js's coil, and the ribbon along it
  function layout() {
    tall = camera.aspect < 1; P = buildPath(THREE, { aspect: camera.aspect, fov: camera.fov, tall }); L = P.L; W = P.W; sC = P.sC; total = P.total;
    lead = total + 1 + OVER - (sC + 0.5); uni.uLead.value = lead;   // round H: the S always full: the reel's head past the path's end with the first video at the centre
    const n = P.n, SEG = n - 1, pos = new Float32Array(n * 6), aS = new Float32Array(n * 2), aV = new Float32Array(n * 2), idx = [];
    for (let k = 0; k < n; k++) {
      const s = P.s[k], hw = W / 2 * P.widthAt(s), o = k * 3, px = P.pos[o], py = P.pos[o + 1], pz = P.pos[o + 2], sx = -P.side[o], sy = -P.side[o + 1], sz = -P.side[o + 2];   /* v = 0 on the band's upper edge, the front wound toward the camera (as round H) */
      pos.set([px - sx * hw, py - sy * hw, pz - sz * hw, px + sx * hw, py + sy * hw, pz + sz * hw], k * 6);
      aS.set([s, s], k * 2); aV.set([0, 1], k * 2);
      if (k < SEG) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aS', new THREE.BufferAttribute(aS, 1)); g.setAttribute('aV', new THREE.BufferAttribute(aV, 1));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, j) => (j % 2 ? (Math.floor(j / 2) % 2) : aS[Math.floor(j / 2)])), 2)); g.setIndex(idx);
    mesh.geometry.dispose(); mesh.geometry = g;
    mouth.pos.copy(P.mouth.pos); mouth.dir.copy(P.mouth.dir); fillPath();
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
  if (frame) setFrame(frame);
  const centreIndex = () => Math.max(0, Math.min(st.n - 1, Math.round(st.offset - lo())));
  return {
    group, mesh, mat, uni, layout, update, nudge, setFrame, get film() { return film; },
    get L() { return L; }, get W() { return W; }, get sC() { return sC; }, get total() { return total; }, get mouth() { return mouth; }, get tall() { return tall; }, get path() { return P; },
    get shut() { return MOUTH_IN - lead; },   // the offset with the film's head at the hat's mouth: all of it inside
    get offset() { return st.offset; }, set offset(v) { st.offset = v; uni.uOffset.value = v; },
    get n() { return st.n; }, set n(v) { st.n = v; uni.uN.value = v; },
    get settled() { return st.settle; }, get idle() { return st.idle; },
    centreIndex, offsetFor: i => lo() + i, lo, hi,
    // the point of the path at arc length s (frame lengths from the mouth), in the camera's space; a frame's middle: s = offset − i − ½
    pointAt(s, v = new THREE.Vector3()) { if (!P) return v.set(0, 0, -1); const x = Math.max(0, Math.min(P.n - 1, s / P.total * (P.n - 1))), i = Math.min(P.n - 2, Math.floor(x)), t = x - i, a = i * 3, b = a + 3;
      return v.set(P.pos[a] + (P.pos[b] - P.pos[a]) * t, P.pos[a + 1] + (P.pos[b + 1] - P.pos[a + 1]) * t, P.pos[a + 2] + (P.pos[b + 2] - P.pos[a + 2]) * t); },
    // round J: a point of the film's surface at arc length s and v across (0 the upper edge, 1 the lower), in the camera's space
    surfaceAt(s, v, out = new THREE.Vector3()) { this.pointAt(s, out); if (!P) return out; const x = Math.max(0, Math.min(P.n - 1, Math.round(s / P.total * (P.n - 1)))) * 3, h = W * widthAt(s) * (0.5 - v);
      return out.set(out.x + P.side[x] * h, out.y + P.side[x + 1] * h, out.z + P.side[x + 2] * h); },
    // which frame (video index) a hit on the ribbon falls on, or −1 (the leader, the picture's margin)
    frameAt(hitS) { const fi = st.offset - hitS, i = Math.floor(fi); return i >= 0 && i < st.n ? i : -1; },
    drawn(hitS) { return hitS >= MOUTH_IN && st.offset - hitS >= -lead; },
    // round H: the face turned to the camera at arc length s (+1 the front, −1 the back), the film's width there (of W), the frames whole in
    // the band one reads (untwisted, all of each frame within it); where the path ends (frame lengths)
    faceAt(s) { return P ? P.faceAt(s) : 1; }, widthAt, get share() { return (tall ? TALL : WIDE).share; }, get flatHalf() { return FLAT(); }, get head() { return st.offset + lead; },
    bandFrames() { let n = 0; for (let i = 0; i < st.n; i++) { const a = st.offset - i - 1, b = st.offset - i; if (a >= sC - FLAT() - 1e-6 && b <= sC + FLAT() + 1e-6) n++; } return n; },   // is there film at that point of the path (out of the hat, not past its head)
    goTo(i) { st.offset = lo() + i; st.idle = 1e9; st.settle = true; uni.uOffset.value = st.offset; },
    hold() { st.idle = 0; st.settle = false; },
    dispose() { camera.remove(group); mesh.geometry.dispose(); mat.dispose(); if (film) { film.geometry.dispose(); film.material.dispose(); } if (pathTex) pathTex.dispose(); }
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
