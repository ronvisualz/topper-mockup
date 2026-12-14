/* mockup v6, round K (K-DESIGN, points 2 and 3) — the hologram projector in front of the stage, on the screen's side:
   a low dark disc with two rings of light and a lens, a glow on the floor, and the light rising on the diagonal to the screen (a frustum
   and brighter rays inside it, fading toward the screen, a slow flicker, fine dust drifting up the beam). The model is Blender's
   (blender/projetor_k.py → assets/holo/projetor-k.glb.js), in stage coordinates; the light is drawn here, live and additive, never baked,
   so it can go out. Colours: the Brand Kit's light blue #81CFE3 and blue #2F77B1 only (the disc in its black).
   The projector stands on the grey floor in front of the stage, not on the stage (the owner: the stage is a platform over the floor).
   createHolo() → { group, hit, lens, set(on), update(dt, now, reduced), k, on }: k eases 0 ↔ 1 (≈0.6 s); switching on flickers as a
   projector does when it starts (not in reduced motion). Off, the rings keep a faint standby glow — nothing more says it can be clicked. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const MODEL_URL = new URL('../assets/holo/projetor-k.glb.js', import.meta.url).href;
const LIGHT_BLUE = new THREE.Color(0x81CFE3), BLUE = new THREE.Color(0x2F77B1);   /* sRGB hex → linear by three's colour management */
const STANDBY = 0.12, FADE_S = 0.6, START_S = 0.35, DUST = 160;

const additive = (vs, fs, uniforms) => new THREE.ShaderMaterial({ uniforms, vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false,
  blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
const VS_UV = `varying vec2 vUv; varying vec3 vP; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

export async function createHolo() {
  const b64 = (await import(MODEL_URL)).default, bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const gltf = await new GLTFLoader().parseAsync(bin.buffer, ''), parts = {};
  gltf.scene.traverse(o => { if (o.isMesh) parts[(o.material && o.material.name) || o.name] = o; });
  const group = new THREE.Group(); group.name = 'holo';
  const uni = { uK: { value: 1 }, uT: { value: 0 }, uA: { value: LIGHT_BLUE.clone() }, uB: { value: BLUE.clone() } };
  // layer 1 only: drawn by the main camera (stage3d enables it), never by the water's mirror (its own camera sees layer 0) — the beam over the
  // stage's water reflected as dark streaks
  const add = (name, material) => { const o = parts[name]; if (!o) return null; o.material = material; o.userData.noId = true; o.renderOrder = 5; o.layers.set(1); group.add(o); return o; };
  // the disc: the Brand Kit's black; its rings and lens: light blue, at full when on, a faint standby when off
  add('PROJ_Base', new THREE.MeshBasicMaterial({ color: 0x000000 }));
  const ringMat = new THREE.MeshBasicMaterial({ color: LIGHT_BLUE.clone(), toneMapped: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const lensMat = new THREE.MeshBasicMaterial({ color: LIGHT_BLUE.clone().multiplyScalar(1.6), toneMapped: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  add('PROJ_Anel', ringMat); add('PROJ_Lente', lensMat);
  // the glow on the floor: uv.x is the distance from the centre (0 → 1)
  add('PROJ_Brilho', additive(VS_UV, `uniform float uK; uniform vec3 uA; varying vec2 vUv; void main() { float r = clamp(vUv.x, 0.0, 1.0); float a = pow(1.0 - r, 2.2) * 0.45 * uK; gl_FragColor = vec4(uA * a, a); }`, uni));
  // the beam: v from the lens (0) to the screen (1), u round it; bands that drift slowly up it, fading toward the screen and at its faces' edges
  add('PROJ_Feixe', additive(VS_UV, `uniform float uK; uniform float uT; uniform vec3 uA; uniform vec3 uB; varying vec2 vUv; varying vec3 vP;
    void main() { float v = 1.0 - vUv.y, side = fract(vUv.x * 4.0);   /* glTF flips V: 1 − v is 0 at the lens, 1 at the screen */ float band = 0.65 + 0.35 * sin(side * 37.0 + v * 6.0 - uT * 0.8) * sin(side * 11.0 + uT * 0.37);
      float edge = smoothstep(0.0, 0.25, side) * smoothstep(1.0, 0.75, side); float a = uK * (0.38 * pow(1.0 - v, 0.9) + 0.35 * pow(1.0 - v, 6.0)) * band * (0.35 + 0.65 * edge) * smoothstep(0.0, 0.04, v + 0.02);   /* + a brighter core near the lens */
      gl_FragColor = vec4(mix(uA, uB, v) * a, a); }`, uni));
  // the rays: strips, u across (its middle brightest), v along
  add('PROJ_Raios', additive(VS_UV, `uniform float uK; uniform float uT; uniform vec3 uA; uniform vec3 uB; varying vec2 vUv; varying vec3 vP;
    void main() { float v = 1.0 - vUv.y, c = 1.0 - abs(vUv.x * 2.0 - 1.0); float flick = 0.8 + 0.2 * sin(uT * 1.7 + vP.x * 3.1 + vP.y * 1.3);
      float a = uK * 0.75 * pow(c, 1.4) * pow(1.0 - v, 1.1) * flick; gl_FragColor = vec4(mix(uA, uB, v * 0.8) * a, a); }`, uni));
  // the dust: points drifting from the lens toward the screen inside the frustum
  const box = new THREE.Box3().setFromObject(parts['PROJ_Feixe'] || group), lens = new THREE.Vector3();
  if (parts['PROJ_Lente']) { parts['PROJ_Lente'].geometry.computeBoundingBox(); parts['PROJ_Lente'].geometry.boundingBox.getCenter(lens); }
  const scr = new THREE.Vector3((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, box.min.z), half = new THREE.Vector2((box.max.x - box.min.x) / 2, (box.max.y - box.min.y) / 2);
  const seed = new Float32Array(DUST * 3), pos = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++) { seed[i * 3] = Math.random() * 2 - 1; seed[i * 3 + 1] = Math.random() * 2 - 1; seed[i * 3 + 2] = Math.random(); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dm = new THREE.PointsMaterial({ color: LIGHT_BLUE.clone(), size: 0.035, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0.7 });
  const dust = new THREE.Points(dg, dm); dust.layers.set(1); dust.userData.noId = true; dust.renderOrder = 5; dust.frustumCulled = false; group.add(dust);
  // the click: a slightly larger, unseen cylinder round the disc (a finger is not a pixel)
  const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.5, 24), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.set(lens.x, lens.y - 0.05, lens.z); hit.userData.noId = true; group.add(hit);

  let on = true, k = 1, since = 1e9, bk = 1, tHold = 0;
  // update(dt, now, reduced, { still, beam }): still — the room held (reduced motion, the tests' frozen frames): no flicker, the dust and the
  // beam's bands where they are; beam — false out of the 360° («ver», the strip): the beam, its glow and its dust fade (the disc stays lit),
  // so nothing of it passes over the film being watched
  function update(dt, now, reduced, { still = false, beam = true } = {}) {
    since += dt; const target = on ? 1 : 0, step = dt / (reduced ? 0.15 : FADE_S); k = target > k ? Math.min(target, k + step) : Math.max(target, k - step);
    bk = beam ? Math.min(1, bk + step) : Math.max(0, bk - step);
    const t = still ? tHold : (tHold = now / 1000);
    let e = k; if (!reduced && !still) { e *= 0.95 + 0.05 * Math.sin(t * 7.3 + Math.sin(t * 2.1));   // the slow flicker
      if (on && since < START_S) e *= (since % 0.09) < 0.045 ? 0.25 : 1; }                         // switching on: a projector's stutter
    uni.uK.value = e * bk; uni.uT.value = t;
    const glow = Math.max(STANDBY, e); ringMat.color.copy(LIGHT_BLUE).multiplyScalar(glow); lensMat.color.copy(LIGHT_BLUE).multiplyScalar(1.6 * glow);
    dm.opacity = 0.7 * e * bk; dust.visible = e * bk > 0.01;
    for (let i = 0; i < DUST; i++) {
      const v = (seed[i * 3 + 2] + t * 0.035 * (0.6 + 0.4 * Math.abs(seed[i * 3]))) % 1;   // up the beam, spreading with it
      pos[i * 3] = lens.x + (scr.x + seed[i * 3] * half.x * 0.9 - lens.x) * v; pos[i * 3 + 1] = lens.y + (scr.y + seed[i * 3 + 1] * half.y * 0.9 - lens.y) * v; pos[i * 3 + 2] = lens.z + (scr.z - lens.z) * v;
    }
    dg.attributes.position.needsUpdate = true;
  }
  return {
    group, hit, lens,
    set(v) { if (v === on) return; on = v; if (on) since = 0; },
    update, get k() { return k; }, get on() { return on; }
  };
}
