/* mockup v6, round H (H-DESIGN «6b · A magia na boca do chapéu») — while the strip is open, the hat's mouth is magic: a warm light from
   inside the hat (the Brand Kit's yellow #FFC718, white at its heart), soft rays fanned upward that pulse slowly, and sparks — small
   yellow and white points that rise, twinkle and go out, thickest at the mouth. Opening: a short flash as the film comes out; closing:
   the light goes down as the film goes back in. Reduced motion: the light and the rays hold still, no sparks.
   All procedural, additive, one points system (≤ 200) and a handful of planes; it exists only while the strip is open.
   place(pos, dir, size) each frame: the mouth's centre and its axis (world), the mouth's radius in metres. */
import * as THREE from 'three';

export const SPARKS = 180, RAYS = 5;
const YELLOW = new THREE.Color('#ffc718'), WHITE = new THREE.Color('#ffffff');   // Brand Kit (linear working colours)
const CS = '\n#include <colorspace_fragment>\n}';

export function createHatMagic({ reduced = () => false } = {}) {
  const group = new THREE.Group(); group.name = 'magia'; group.visible = false; group.renderOrder = 6;
  const U = { uK: { value: 0 }, uT: { value: 0 }, uYel: { value: YELLOW.clone() }, uWhite: { value: WHITE.clone() } };
  const add = (geo, frag, vert, extra = {}) => { const m = new THREE.ShaderMaterial({ uniforms: { ...U, ...extra }, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, depthTest: false,
    blending: THREE.AdditiveBlending, toneMapped: false }); const o = new THREE.Mesh(geo, m); o.frustumCulled = false; o.renderOrder = 6; return o; };
  const UV = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  // the light from inside: a disc in the mouth's plane, white at its heart, the yellow out to its rim
  const glow = add(new THREE.CircleGeometry(1, 48), 'uniform float uK; uniform vec3 uYel; uniform vec3 uWhite; varying vec2 vUv;\nvoid main(){ float r = length(vUv - 0.5) * 2.0; float a = smoothstep(1.0, 0.0, r);\n  vec3 c = mix(uYel, uWhite, smoothstep(0.55, 0.0, r)); gl_FragColor = vec4(c * a * a * 1.1 * uK, 1.0);' + CS, UV);
  // a halo facing the camera over the mouth (the light seen from the side too)
  const halo = add(new THREE.PlaneGeometry(1, 1), 'uniform float uK; uniform vec3 uYel; uniform vec3 uWhite; varying vec2 vUv;\nvoid main(){ float r = length(vUv - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - r), 2.2);\n  gl_FragColor = vec4(mix(uYel, uWhite, a * 0.6) * a * 0.55 * uK, 1.0);' + CS, UV);
  // the rays: tall planes fanned upward from the mouth (turned to the camera about the mouth's axis), bright at the base, pulsing slowly
  const rays = new THREE.Group(), rayMats = [];
  for (let i = 0; i < RAYS; i++) {
    const g = new THREE.PlaneGeometry(1, 1); g.translate(0, 0.5, 0);
    const o = add(g, 'uniform float uK; uniform float uT; uniform float uPh; uniform vec3 uYel; uniform vec3 uWhite; varying vec2 vUv;\nvoid main(){ float x = abs(vUv.x - 0.5) * 2.0, y = vUv.y;\n  float a = pow(max(0.0, 1.0 - x), 2.0) * pow(1.0 - y, 1.6) * (0.75 + 0.25 * sin(uT * 1.3 + uPh));\n  gl_FragColor = vec4(mix(uYel, uWhite, (1.0 - y) * 0.45) * a * 0.5 * uK, 1.0);' + CS, UV, { uPh: { value: i * 1.7 } });
    const ang = (i - (RAYS - 1) / 2) * 0.32; o.rotation.z = ang; o.userData.ang = ang; rays.add(o); rayMats.push(o.material);
  }
  // the sparks: born on the mouth's disc, rising with a little spread, twinkling, gone after 1.2–2.4 s
  const pos = new Float32Array(SPARKS * 3), seed = new Float32Array(SPARKS * 4);
  for (let i = 0; i < SPARKS; i++) seed.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const pm = new THREE.ShaderMaterial({ uniforms: { ...U, uPx: { value: 30 } }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: 'uniform float uT; uniform float uPx; attribute vec4 aSeed; varying float vA; varying float vW;\n' +
      'void main(){ float life = 1.2 + aSeed.x * 1.2, t = mod(uT + aSeed.y * life, life) / life;\n' +
      '  float ang = aSeed.z * 6.2832, r = sqrt(aSeed.w) * 0.9; vec3 p = vec3(cos(ang) * r * (1.0 + t * 0.8), t * (1.2 + aSeed.x * 1.6), sin(ang) * r * (1.0 + t * 0.8));\n' +
      '  vA = (1.0 - t) * smoothstep(0.0, 0.08, t) * (0.6 + 0.4 * sin(uT * 9.0 + aSeed.z * 40.0)); vW = step(0.6, aSeed.w);\n' +
      '  vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = uPx * (0.4 + aSeed.x * 0.6) / max(0.2, -mv.z); }',
    fragmentShader: 'uniform float uK; uniform vec3 uYel; uniform vec3 uWhite; varying float vA; varying float vW;\nvoid main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - d), 2.0) * vA;\n  gl_FragColor = vec4(mix(uYel, uWhite, vW * 0.8 + (1.0 - d) * 0.2) * a * uK, 1.0);' + CS });
  const sparks = new THREE.Points(pg, pm); sparks.frustumCulled = false; sparks.renderOrder = 6;
  const axis = new THREE.Group(); axis.add(glow, sparks, rays); group.add(axis, halo); glow.rotation.x = -Math.PI / 2;
  const mats = [glow.material, halo.material, pm, ...rayMats];
  let level = 0, target = 0, flash = 0, on = false, radius = 0.1, shown = SPARKS;   // round I: shown — half the sparks at step 3 (lean)
  const UP = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
  function place(p, dir, r = radius) { radius = r; axis.position.copy(p); axis.quaternion.copy(_q.setFromUnitVectors(UP, _v.copy(dir).normalize())); axis.scale.setScalar(r); halo.position.copy(p); halo.scale.setScalar(r * 5); }
  function open() { on = true; target = 1; flash = reduced() ? 0 : 1; group.visible = true; sparks.visible = !reduced(); }
  function close(now = false) { target = 0; flash = 0; if (now) { level = 0; on = false; group.visible = false; } }   // now: gone at once (a reset)
  function update(dt, camera) {
    const k = 1 - Math.exp(-dt * (target > level ? 6 : 10)); level += (target - level) * k; flash = Math.max(0, flash - dt * 1.6);
    if (target === 0 && level < 0.01) { level = 0; on = false; group.visible = false; }
    const still = reduced(); if (!still) U.uT.value += dt;
    for (const m of mats) { m.uniforms.uK.value = level * (1 + flash * 0.9); if (m.uniforms.uT) m.uniforms.uT.value = U.uT.value; }
    pm.uniforms.uPx.value = 26 * radius * 10;
    if (camera) { halo.quaternion.copy(camera.quaternion);   // the halo faces the camera; the fan turns about the mouth's axis toward it
      _w.copy(camera.position).sub(axis.position).applyQuaternion(_q.copy(axis.quaternion).invert()); rays.rotation.y = Math.atan2(_w.x, _w.z);
      for (const o of rays.children) { o.scale.set(0.35, 3.2 + 0.4 * Math.sin(U.uT.value * 0.8 + o.userData.ang * 5), 1); } }
  }
  function dispose() { for (const m of mats) m.dispose(); glow.geometry.dispose(); halo.geometry.dispose(); pg.dispose(); rays.children.forEach(o => o.geometry.dispose()); }
  return { group, place, open, close, update, dispose, mats,
    lean(on) { shown = on ? SPARKS >> 1 : SPARKS; pg.setDrawRange(0, shown); },
    get info() { return { on, faiscas: on && sparks.visible ? shown : 0, raios: RAYS, nivel: Math.round(level * 1000) / 1000 }; } };
}
