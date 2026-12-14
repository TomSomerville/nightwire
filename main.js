// NIGHTWIRE — a small cyberpunk demo. Three.js, no build step.
// Textures and 3D models were generated locally on the EVO-X3 (Qwen Image 2.1 + TRELLIS 2 via ComfyUI);
// music/rain were synthesised on the laptop. Everything else (city layout, neon, rain, physics) is procedural.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ---------------------------------------------------------------- config
const BLOCK = 44, STREET = 16, PITCH = BLOCK + STREET, GRID = 3; // blocks from -GRID..GRID
const HALF_WORLD = (GRID + 0.5) * PITCH;
const SHARD_COUNT = 10;
const NEON = [0xff2a9d, 0x00f0ff, 0xb44bff, 0xffd23a, 0x37ff8b, 0xff5a2a];
// Model orientation fixes (TRELLIS output faces vary); radians added after loading.
const MODEL_FIX = { character: 0, car: Math.PI, vending: 0, foodcart: 0, dumpster: 0, acunit: 0 };

let rngSeed = 1337;
const rand = () => ((rngSeed = (rngSeed * 16807) % 2147483647) / 2147483647);
const rr = (a, b) => a + rand() * (b - a);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];

// ---------------------------------------------------------------- renderer / scene
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0c0618);
scene.fog = new THREE.FogExp2(0x160a26, 0.0065);
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 1500);

scene.add(new THREE.HemisphereLight(0x6a4aaa, 0x181830, 0.9));
const moon = new THREE.DirectionalLight(0x8fa8ff, 0.35);
moon.position.set(-80, 200, 60);
scene.add(moon);

// Neon environment map for reflective materials (car paint, metal props)
{
  const env = new THREE.Scene();
  env.background = new THREE.Color(0x05020a);
  const g = new THREE.PlaneGeometry(4, 1);
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: NEON[i % NEON.length], side: THREE.DoubleSide }));
    const a = (i / 14) * Math.PI * 2;
    m.position.set(Math.cos(a) * 8, rr(-2, 6), Math.sin(a) * 8);
    m.lookAt(0, 0, 0);
    env.add(m);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(env, 0.04).texture;
  scene.environmentIntensity = 0.6;
}

// ---------------------------------------------------------------- loaders
const texLoader = new THREE.TextureLoader();
const gltfLoader = new GLTFLoader();
const maxAniso = renderer.capabilities.getMaxAnisotropy();

function canvasTex(draw, w = 256, h = 256) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const fallbackFacade = () => canvasTex((x, w, h) => {
  x.fillStyle = '#0d0d14'; x.fillRect(0, 0, w, h);
  for (let r = 0; r < 16; r++) for (let c = 0; c < 16; c++) {
    const lit = Math.random() < .25;
    x.fillStyle = lit ? pick(['#ffcf7a', '#7af0ff', '#ff9ad5']) : '#16161f';
    x.fillRect(c * 16 + 3, r * 16 + 4, 10, 8);
  }
});

function loadTex(name, { repeat = true, fallback } = {}) {
  return new Promise((res) => {
    texLoader.load(`assets/tex/${name}.jpg`, (t) => {
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
      if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      res(t);
    }, undefined, () => {
      const t = (fallback || fallbackFacade)();
      if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      res(t);
    });
  });
}
function loadModel(name, opts) {
  return new Promise((res) => gltfLoader.load(`assets/models/${name}.glb`, (g) => res(normalize(g.scene, name, opts)),
    undefined, () => res(null)));
}
// Scale a generated model to real-world size and put its base on y=0, centred.
function normalize(obj, name, { height, length }) {
  const inner = new THREE.Group();
  inner.add(obj);
  obj.rotation.y = MODEL_FIX[name] || 0;
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = false; if (o.material) o.material.envMapIntensity = 1.2; } });
  let box = new THREE.Box3().setFromObject(inner);
  const size = box.getSize(new THREE.Vector3());
  const s = height ? height / size.y : length / Math.max(size.x, size.z);
  obj.scale.multiplyScalar(s);
  box = new THREE.Box3().setFromObject(inner);
  const c = box.getCenter(new THREE.Vector3());
  obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= box.min.y;
  const wrap = new THREE.Group(); wrap.add(inner);
  wrap.userData.size = new THREE.Box3().setFromObject(wrap).getSize(new THREE.Vector3());
  return wrap;
}

const loadingEl = document.getElementById('loading');
const [facA, facB, facC, asphalt, pavement, bbSynapse, bbVolt, bbNoodle, bbVert, bbCorp, skyline] = await Promise.all([
  loadTex('facade_a'), loadTex('facade_b'), loadTex('facade_c'),
  loadTex('asphalt', { fallback: () => canvasTex((x, w, h) => { x.fillStyle = '#141418'; x.fillRect(0, 0, w, h); }) }),
  loadTex('pavement', { fallback: () => canvasTex((x, w, h) => { x.fillStyle = '#2a2a30'; x.fillRect(0, 0, w, h); x.strokeStyle = '#111'; x.strokeRect(0, 0, w, h); }) }),
  ...['billboard_synapse', 'billboard_volt', 'billboard_noodle', 'sign_vertical', 'billboard_corp'].map((n, i) =>
    loadTex(n, { repeat: false, fallback: () => canvasTex((x, w, h) => { x.fillStyle = '#000'; x.fillRect(0, 0, w, h); x.fillStyle = '#' + NEON[i].toString(16).padStart(6, '0'); x.font = 'bold 60px monospace'; x.fillText('NEON', 40, 150); }) })),
  loadTex('skyline', { repeat: true, fallback: () => canvasTex((x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#05020a'); g.addColorStop(1, '#3a1050'); x.fillStyle = g; x.fillRect(0, 0, w, h); }) }),
]);
loadingEl.textContent = 'LOADING MODELS…';
const models = {};
await Promise.all([
  ['character', { height: 1.8 }], ['car', { length: 4.8 }], ['vending', { height: 2.0 }],
  ['foodcart', { height: 2.4 }], ['dumpster', { height: 1.5 }], ['acunit', { height: 1.1 }],
].map(async ([n, o]) => { models[n] = await loadModel(n, o); }));
loadingEl.textContent = 'READY';

// ---------------------------------------------------------------- collision world
// Boxes: {minX,maxX,minZ,maxZ,minY,maxY}. Standing on tops, pushed out of sides.
const colliders = [];
const cameraBlockers = [];
function addCollider(minX, maxX, minZ, maxZ, minY, maxY) { colliders.push({ minX, maxX, minZ, maxZ, minY, maxY }); }

function groundAt(x, z, y, r = 0.3) {
  let g = 0;
  for (const b of colliders) {
    if (x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ && b.maxY <= y + 0.65 && b.maxY > g) g = b.maxY;
  }
  return g;
}
function pushOut(p, r, height) {
  for (const b of colliders) {
    if (p.y + height <= b.minY || p.y >= b.maxY - 0.6) continue;
    const cx = Math.max(b.minX, Math.min(p.x, b.maxX)), cz = Math.max(b.minZ, Math.min(p.z, b.maxZ));
    const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      if (d2 > 1e-6) { const d = Math.sqrt(d2), k = (r - d) / d; p.x += dx * k; p.z += dz * k; }
      else { // centre inside the box: exit via nearest face
        const opts = [[b.minX - r - p.x, 0], [b.maxX + r - p.x, 0], [0, b.minZ - r - p.z], [0, b.maxZ + r - p.z]];
        opts.sort((a, c) => Math.abs(a[0] + a[1]) - Math.abs(c[0] + c[1]));
        p.x += opts[0][0]; p.z += opts[0][1];
      }
    }
  }
}

// ---------------------------------------------------------------- ground: wet reflective streets
const groundSize = HALF_WORLD * 2 + 200;
const mirror = new Reflector(new THREE.PlaneGeometry(groundSize, groundSize), {
  textureWidth: Math.floor(innerWidth * 0.5), textureHeight: Math.floor(innerHeight * 0.5), color: 0x8a8a9a, clipBias: 0.003,
});
mirror.rotation.x = -Math.PI / 2;
scene.add(mirror);
asphalt.repeat.set(groundSize / 12, groundSize / 12);
const road = new THREE.Mesh(new THREE.PlaneGeometry(groundSize, groundSize),
  new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.4, metalness: 0.1, transparent: true, opacity: 0.78, depthWrite: false }));
road.rotation.x = -Math.PI / 2; road.position.y = 0.02; road.renderOrder = 1;
scene.add(road);

// Lane markings (instanced dashes)
{
  const dash = new THREE.PlaneGeometry(0.25, 3); dash.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ color: 0xd8c27a, transparent: true, opacity: 0.55 });
  const pts = [];
  for (let k = -GRID - 1; k <= GRID; k++) {
    const c = (k + 0.5) * PITCH;
    for (let t = -HALF_WORLD; t < HALF_WORLD; t += 7) {
      const inBlock = Math.abs(((t + PITCH / 2) % PITCH + PITCH) % PITCH - PITCH / 2) < BLOCK / 2;
      if (!inBlock) continue;
      pts.push([c, t, 0], [t, c, Math.PI / 2]);
    }
  }
  const im = new THREE.InstancedMesh(dash, mat, pts.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
  pts.forEach(([x, z, r], i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r); m4.compose(new THREE.Vector3(x, 0.03, z), q, new THREE.Vector3(1, 1, 1)); im.setMatrixAt(i, m4); });
  im.renderOrder = 2;
  scene.add(im);
}

// Skyline backdrop
{
  skyline.wrapS = THREE.RepeatWrapping; skyline.repeat.set(3, 1);
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(900, 900, 520, 48, 1, true),
    new THREE.MeshBasicMaterial({ map: skyline, side: THREE.BackSide, fog: false, color: 0x9a8aa8 }));
  cyl.position.y = 200;
  scene.add(cyl);
}

// ---------------------------------------------------------------- buildings
const facades = [facA, facB, facC];
const facadeMats = facades.map((t) => new THREE.MeshStandardMaterial({
  map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 2.0, roughness: 0.55, metalness: 0.3,
}));
const roofMat = new THREE.MeshStandardMaterial({ color: 0x15141c, roughness: 0.9 });
const sidewalkMat = new THREE.MeshStandardMaterial({ map: pavement, roughness: 0.45, metalness: 0.05 });
pavement.repeat.set(BLOCK / 4, BLOCK / 4);

const buildings = []; // {x,z,w,d,h}
function building(x, z, w, d, h, mi) {
  const g = new THREE.BoxGeometry(w, h, d);
  // scale UVs so the facade tiles at ~real size (one texture tile ≈ 18m × 18m)
  const uv = g.attributes.uv, T = 18;
  const faceDims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) {
    const i = f * 4 + v; uv.setXY(i, uv.getX(i) * faceDims[f][0] / T, uv.getY(i) * faceDims[f][1] / T);
  }
  const mats = [facadeMats[mi], facadeMats[mi], roofMat, roofMat, facadeMats[mi], facadeMats[mi]];
  const m = new THREE.Mesh(g, mats);
  m.position.set(x, h / 2 + 0.2, z);
  scene.add(m);
  cameraBlockers.push(m);
  addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0, h + 0.2);
  buildings.push({ x, z, w, d, h: h + 0.2 });
  // roof details: antenna + rim light
  if (h > 60 && rand() < 0.6) {
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.5, rr(8, 22)), roofMat);
    ant.position.set(x + rr(-w / 4, w / 4), h + 0.2 + ant.geometry.parameters.height / 2, z + rr(-d / 4, d / 4));
    scene.add(ant);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.6), new THREE.MeshBasicMaterial({ color: 0xff2020 }));
    tip.position.copy(ant.position).y += ant.geometry.parameters.height / 2;
    tip.userData.blink = rand() * 6; blinkers.push(tip);
    scene.add(tip);
  }
  if (rand() < 0.55) {
    const c = new THREE.Color(pick(NEON)).multiplyScalar(2.2);
    const rm = new THREE.MeshBasicMaterial({ color: c });
    for (const [ew, ed, ox, oz] of [[w + 0.3, 0.3, 0, d / 2], [w + 0.3, 0.3, 0, -d / 2], [0.3, d + 0.3, w / 2, 0], [0.3, d + 0.3, -w / 2, 0]]) {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(ew, 0.35, ed), rm);
      rim.position.set(x + ox, h + 0.2, z + oz);
      scene.add(rim);
    }
  }
  return m;
}
const blinkers = [];

for (let i = -GRID; i <= GRID; i++) for (let j = -GRID; j <= GRID; j++) {
  const cx = i * PITCH, cz = j * PITCH;
  // sidewalk slab
  const sw = new THREE.Mesh(new THREE.BoxGeometry(BLOCK, 0.2, BLOCK), sidewalkMat);
  sw.position.set(cx, 0.1, cz); scene.add(sw);
  addCollider(cx - BLOCK / 2, cx + BLOCK / 2, cz - BLOCK / 2, cz + BLOCK / 2, -1, 0.2);
  const inner = BLOCK - 8; // 4m of sidewalk all round
  const dist = Math.hypot(i, j);
  const tall = () => (rand() < 0.25 + 0.15 * (3 - Math.min(dist, 3)) ? rr(90, 190) : rr(22, 70));
  if (i === 0 && j === 0) { // central plaza with one mega-tower in the far corner
    building(cx + 10, cz + 10, 14, 14, 210, 2);
    continue;
  }
  const split = rand();
  if (split < 0.3) building(cx, cz, inner, inner, tall(), Math.floor(rand() * 3));
  else if (split < 0.6) {
    const a = inner / 2 - 1;
    building(cx - inner / 4, cz, a, inner, tall(), Math.floor(rand() * 3));
    building(cx + inner / 4, cz, a, inner * rr(0.7, 1), tall(), Math.floor(rand() * 3));
  } else {
    const a = inner / 2 - 1;
    for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) building(cx + ox * inner / 4, cz + oz * inner / 4, a * rr(0.8, 1), a * rr(0.8, 1), tall(), Math.floor(rand() * 3));
  }
}

// ---------------------------------------------------------------- neon signs, billboards, holograms
const signTex = [bbSynapse, bbVolt, bbNoodle, bbCorp];
const lightAnchors = []; // positions + colours used by the dynamic light pool
const signMatCache = new Map();
function signMat(tex, k = 1.6) {
  const key = tex.uuid + k;
  if (!signMatCache.has(key)) signMatCache.set(key, makeSignMat(tex, k));
  return signMatCache.get(key);
}
function makeSignMat(tex, k) {
  return new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(k, k, k), side: THREE.DoubleSide, toneMapped: true });
}
const holoMat = (tex) => new THREE.ShaderMaterial({
  uniforms: { map: { value: tex }, time: { value: 0 } },
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D map; uniform float time; varying vec2 vUv;
    void main(){ vec2 uv=vUv; float g=step(.985,fract(time*.37+uv.y*.3)); uv.x+=g*.02*sin(time*40.);
      vec3 c=texture2D(map,uv).rgb; float scan=.75+.25*sin(uv.y*500.+time*8.);
      float flick=.85+.15*sin(time*13.)*sin(time*3.7);
      gl_FragColor=vec4(c*scan*flick*1.9,1.); }`,
});
const holos = [];

// Facade signs at street level facing the streets, a few per building
for (const b of buildings) {
  const n = 2 + Math.floor(rand() * 3);
  for (let k = 0; k < n; k++) {
    const side = Math.floor(rand() * 4);
    const along = side < 2 ? b.w : b.d;
    const tex = pick(signTex);
    const wide = tex.image && tex.image.width > tex.image.height;
    const sw = wide ? rr(6, 10) : rr(3, 4.5), sh = wide ? sw * 0.57 : sw * 1.75;
    const y = rr(3.5, Math.min(b.h - sh, 16));
    if (y < 3) continue;
    const off = rr(-along / 2 + sw / 2 + 0.5, along / 2 - sw / 2 - 0.5);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), signMat(tex));
    const e = 0.15;
    if (side === 0) { m.position.set(b.x + off, y, b.z + b.d / 2 + e); }
    if (side === 1) { m.position.set(b.x + off, y, b.z - b.d / 2 - e); m.rotation.y = Math.PI; }
    if (side === 2) { m.position.set(b.x + b.w / 2 + e, y, b.z + off); m.rotation.y = Math.PI / 2; }
    if (side === 3) { m.position.set(b.x - b.w / 2 - e, y, b.z + off); m.rotation.y = -Math.PI / 2; }
    scene.add(m);
    lightAnchors.push({ p: m.position.clone(), c: new THREE.Color(pick(NEON)) });
  }
  // projecting vertical blade sign
  if (rand() < 0.5 && b.h > 18) {
    const side = Math.floor(rand() * 4);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.3, 9, 2.4), [roofMat, roofMat, roofMat, roofMat, signMat(bbVert, 1.8), signMat(bbVert, 1.8)]);
    const y = rr(6, Math.min(b.h - 6, 16));
    const sx = [0, 0, 1, -1][side], sz = [1, -1, 0, 0][side];
    m.position.set(b.x + sx * (b.w / 2 + 1.3) + (sz ? rr(-b.w / 3, b.w / 3) : 0), y, b.z + sz * (b.d / 2 + 1.3) + (sx ? rr(-b.d / 3, b.d / 3) : 0));
    if (sz) m.rotation.y = Math.PI / 2;
    scene.add(m);
    lightAnchors.push({ p: m.position.clone(), c: new THREE.Color(0x00f0ff) });
  }
  // neon tube stripes up a corner
  if (rand() < 0.35) {
    const c = new THREE.Color(pick(NEON)).multiplyScalar(2.5);
    const tube = new THREE.Mesh(new THREE.BoxGeometry(0.25, b.h * rr(0.4, 0.9), 0.25), new THREE.MeshBasicMaterial({ color: c }));
    const sx = rand() < .5 ? -1 : 1, sz = rand() < .5 ? -1 : 1;
    tube.position.set(b.x + sx * (b.w / 2 + 0.15), tube.geometry.parameters.height / 2, b.z + sz * (b.d / 2 + 0.15));
    scene.add(tube);
  }
  // giant rooftop hologram on the tall ones
  if (b.h > 110 && rand() < 0.6) {
    const tex = pick(signTex);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(34, 20), holoMat(tex));
    m.position.set(b.x, b.h + 14, b.z);
    m.rotation.y = rand() * Math.PI;
    scene.add(m); holos.push(m);
  }
}

// Street lamps (instanced)
{
  const pole = new THREE.CylinderGeometry(0.12, 0.16, 7); pole.translate(0, 3.5, 0);
  const head = new THREE.BoxGeometry(1.6, 0.15, 0.4); head.translate(0.7, 7, 0);
  const positions = [];
  for (let i = -GRID; i <= GRID; i++) for (let j = -GRID; j <= GRID; j++) {
    const cx = i * PITCH, cz = j * PITCH, e = BLOCK / 2 - 0.8;
    for (let t = -BLOCK / 2 + 6; t < BLOCK / 2; t += 14) {
      positions.push([cx + t, cz + e, -Math.PI / 2], [cx + t, cz - e, Math.PI / 2], [cx + e, cz + t, 0], [cx - e, cz + t, Math.PI]);
    }
  }
  const pm = new THREE.InstancedMesh(pole, new THREE.MeshStandardMaterial({ color: 0x222228, metalness: 0.8, roughness: 0.4 }), positions.length);
  const hm = new THREE.InstancedMesh(head, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 1.0, 1.5) }), positions.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  positions.forEach(([x, z, r], i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r); m4.compose(new THREE.Vector3(x, 0.2, z), q, one);
    pm.setMatrixAt(i, m4); hm.setMatrixAt(i, m4);
    if (i % 3 === 0) lightAnchors.push({ p: new THREE.Vector3(x + Math.cos(r) * 1.2, 6.6, z - Math.sin(r) * 1.2), c: new THREE.Color(0xd8a8ff) });
    addCollider(x - 0.2, x + 0.2, z - 0.2, z + 0.2, 0, 7.2);
  });
  scene.add(pm, hm);
}

// Elevated highway with neon edges over one avenue
{
  const x = -1.5 * PITCH, y = 15, w = 12;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 1.2, HALF_WORLD * 2), new THREE.MeshStandardMaterial({ color: 0x1c1b24, roughness: 0.6, metalness: 0.4 }));
  deck.position.set(x, y, 0); scene.add(deck); cameraBlockers.push(deck);
  addCollider(x - w / 2, x + w / 2, -HALF_WORLD, HALF_WORLD, y - 0.6, y + 0.6);
  for (const s of [-1, 1]) {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, HALF_WORLD * 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(s > 0 ? 0xff2a9d : 0x00f0ff).multiplyScalar(2.5) }));
    edge.position.set(x + s * w / 2, y - 0.5, 0); scene.add(edge);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1, HALF_WORLD * 2), deck.material);
    rail.position.set(x + s * (w / 2 - 0.15), y + 1.1, 0); scene.add(rail);
  }
  for (let z = -HALF_WORLD + 20; z < HALF_WORLD; z += PITCH) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.2, y - 0.6, 12), deck.material);
    p.position.set(x, (y - 0.6) / 2, z); scene.add(p);
    addCollider(x - 1.1, x + 1.1, z - 1.1, z + 1.1, 0, y - 0.6);
  }
}

// ---------------------------------------------------------------- props from generated models
function place(name, x, z, rotY, collide = true) {
  const src = models[name]; if (!src) return null;
  const o = src.clone(true); o.position.set(x, groundAt(x, z, 1), z); o.rotation.y = rotY; scene.add(o);
  if (collide) { const s = src.userData.size, r = Math.max(s.x, s.z) / 2 * 0.8; addCollider(x - r, x + r, z - r, z + r, 0, o.position.y + s.y); }
  return o;
}
for (const b of buildings) {
  const faces = [[0, 1, 0], [0, -1, Math.PI], [1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2]];
  for (const [sx, sz, r] of faces) {
    const along = sx ? b.d : b.w;
    if (rand() < 0.35) { // vending machine against the wall
      const t = rr(-along / 2 + 2, along / 2 - 2);
      place('vending', b.x + (sx ? sx * (b.w / 2 + 0.6) : t), b.z + (sz ? sz * (b.d / 2 + 0.6) : t), r);
    }
    if (rand() < 0.25) {
      const t = rr(-along / 2 + 2, along / 2 - 2);
      place('dumpster', b.x + (sx ? sx * (b.w / 2 + 1.0) : t), b.z + (sz ? sz * (b.d / 2 + 1.0) : t), r + Math.PI / 2);
    }
    // AC units bolted to the wall
    if (models.acunit) for (let k = 0; k < 3; k++) if (rand() < 0.4) {
      const t = rr(-along / 2 + 1.5, along / 2 - 1.5), y = rr(4, Math.min(b.h - 2, 30));
      const o = models.acunit.clone(true);
      o.position.set(b.x + (sx ? sx * (b.w / 2 + 0.55) : t), y, b.z + (sz ? sz * (b.d / 2 + 0.55) : t));
      o.rotation.y = r; scene.add(o);
    }
  }
}
// food carts around the plaza
for (let k = 0; k < 5; k++) {
  const a = k / 5 * Math.PI * 2;
  place('foodcart', Math.cos(a) * 12 - 6, Math.sin(a) * 12 - 6, -a + Math.PI / 2);
  lightAnchors.push({ p: new THREE.Vector3(Math.cos(a) * 12 - 6, 3, Math.sin(a) * 12 - 6), c: new THREE.Color(0xff6a3a), i: 22 });
}

// ---------------------------------------------------------------- dynamic light pool (nearest neon sources)
const POOL = 12;
const pool = Array.from({ length: POOL }, () => { const l = new THREE.PointLight(0xffffff, 0, 26, 1.6); scene.add(l); return l; });
function updateLightPool(p) {
  lightAnchors.sort((a, b) => a.p.distanceToSquared(p) - b.p.distanceToSquared(p));
  for (let i = 0; i < POOL; i++) {
    const a = lightAnchors[i]; if (!a) break;
    pool[i].position.copy(a.p); pool[i].color.copy(a.c); pool[i].intensity = a.i || 90;
  }
}

// ---------------------------------------------------------------- rain
const RAIN = 9000, RAIN_BOX = 70;
const rainGeo = new THREE.BufferGeometry();
const rainPos = new Float32Array(RAIN * 6);
for (let i = 0; i < RAIN; i++) {
  const x = rr(-RAIN_BOX, RAIN_BOX), y = rr(0, 60), z = rr(-RAIN_BOX, RAIN_BOX);
  rainPos.set([x, y, z, x + 0.05, y + 0.9, z], i * 6);
}
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0x9ab8ff, transparent: true, opacity: 0.32 }));
rain.frustumCulled = false;
scene.add(rain);
function updateRain(dt, center) {
  const a = rainPos, fall = 38 * dt;
  for (let i = 0; i < RAIN; i++) {
    const o = i * 6;
    a[o + 1] -= fall; a[o + 4] -= fall; a[o] -= fall * 0.05; a[o + 3] -= fall * 0.05;
    if (a[o + 1] < center.y - 10 || a[o + 1] < 0) {
      const x = center.x + rr(-RAIN_BOX, RAIN_BOX), z = center.z + rr(-RAIN_BOX, RAIN_BOX), y = center.y + rr(30, 55);
      a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = x + 0.05; a[o + 4] = y + 0.9; a[o + 5] = z;
    }
    // keep drops near the player when moving fast
    if (a[o] - center.x > RAIN_BOX) { a[o] -= 2 * RAIN_BOX; a[o + 3] -= 2 * RAIN_BOX; }
    else if (center.x - a[o] > RAIN_BOX) { a[o] += 2 * RAIN_BOX; a[o + 3] += 2 * RAIN_BOX; }
    if (a[o + 2] - center.z > RAIN_BOX) { a[o + 2] -= 2 * RAIN_BOX; a[o + 5] -= 2 * RAIN_BOX; }
    else if (center.z - a[o + 2] > RAIN_BOX) { a[o + 2] += 2 * RAIN_BOX; a[o + 5] += 2 * RAIN_BOX; }
  }
  rainGeo.attributes.position.needsUpdate = true;
}

// ---------------------------------------------------------------- flying traffic
const traffic = [];
function carMesh() {
  if (models.car) return models.car.clone(true);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(2, 1, 4.6), new THREE.MeshStandardMaterial({ color: 0x111118, metalness: 0.9, roughness: 0.3 })));
  g.children[0].position.y = 0.5; return g;
}
function lights(car, len) {
  const tail = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.2, 0.3) }));
  tail.position.set(0, 0.6, -len / 2); car.add(tail);
  const headL = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3.2, 4) }));
  headL.position.set(0, 0.6, len / 2); car.add(headL);
  const under = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 3.6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0, 1.2, 1.5), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  under.rotation.x = Math.PI / 2; under.position.y = 0.15; under.scale.set(0.9, 0.9, 1); car.add(under);
}
for (let k = 0; k < 22; k++) {
  const car = carMesh(); lights(car, 4.8);
  const axis = rand() < 0.5 ? 'x' : 'z';
  const lane = (Math.floor(rr(-GRID - 1, GRID + 1)) + 0.5) * PITCH + (rand() < .5 ? -3 : 3);
  const dir = rand() < 0.5 ? 1 : -1;
  const alt = pick([28, 44, 62, 85]) + rr(-2, 2);
  car.userData = { axis, lane, dir, alt, speed: rr(22, 40), t: rr(-HALF_WORLD, HALF_WORLD) };
  scene.add(car); traffic.push(car);
}
function updateTraffic(dt) {
  for (const c of traffic) {
    const u = c.userData; u.t += u.dir * u.speed * dt;
    if (u.t > HALF_WORLD + 60) u.t = -HALF_WORLD - 60; if (u.t < -HALF_WORLD - 60) u.t = HALF_WORLD + 60;
    if (u.axis === 'x') { c.position.set(u.t, u.alt, u.lane); c.rotation.y = u.dir > 0 ? Math.PI / 2 : -Math.PI / 2; }
    else { c.position.set(u.lane, u.alt, u.t); c.rotation.y = u.dir > 0 ? 0 : Math.PI; }
  }
}

// ---------------------------------------------------------------- shards (objective)
const shards = [];
{
  const geo = new THREE.OctahedronGeometry(0.6);
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 3, 3.5) });
  const spots = [];
  // street shards
  for (let k = 0; k < 5; k++) {
    const a = rand() < .5;
    const lane = (Math.floor(rr(-GRID - 1, GRID + 1)) + 0.5) * PITCH;
    const t = rr(-HALF_WORLD + 20, HALF_WORLD - 20);
    spots.push(a ? new THREE.Vector3(lane, 1.4, t) : new THREE.Vector3(t, 1.4, lane));
  }
  spots.push(new THREE.Vector3(-1.5 * PITCH, 17.4, rr(-80, 80))); // on the highway
  // rooftop shards
  const roofs = buildings.filter((b) => b.h > 30).sort(() => rand() - 0.5).slice(0, SHARD_COUNT - spots.length);
  for (const b of roofs) spots.push(new THREE.Vector3(b.x, b.h + 1.4, b.z));
  for (const p of spots) {
    const s = new THREE.Mesh(geo, mat); s.position.copy(p);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 400, 6, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.25, depthWrite: false }));
    beam.position.y = 200; s.add(beam);
    scene.add(s); shards.push(s);
    lightAnchors.push({ p: p.clone(), c: new THREE.Color(0x00f0ff), shard: s });
  }
}

// ---------------------------------------------------------------- player + vehicle
const player = new THREE.Group();
const body = models.character ? models.character.clone(true) : (() => {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 1.1), new THREE.MeshStandardMaterial({ color: 0x202030, emissive: 0x00a0b0, emissiveIntensity: 0.2 }));
  m.position.y = 0.9; g.add(m); return g;
})();
player.add(body);
scene.add(player);
// cinematic key + rim lights that travel with the player so the dark generated mesh reads against the street
const keyLight = new THREE.PointLight(0xbfe6ff, 14, 9, 1.5); scene.add(keyLight);
const rimLight = new THREE.PointLight(0xff3ea5, 18, 8, 1.5); scene.add(rimLight);
player.position.set(PITCH / 2, 0, 6);
const P = { vel: new THREE.Vector3(), onGround: true, yaw: Math.PI, inCar: false, walk: 0 };

const hover = carMesh(); lights(hover, 4.8);
hover.position.set(PITCH / 2 + 4, 0.8, -6);
scene.add(hover);
const thrusterLight = new THREE.PointLight(0x00e0ff, 30, 10, 2); thrusterLight.position.y = -0.3; hover.add(thrusterLight);
const C = { vel: new THREE.Vector3(), yaw: 0, vy: 0, bob: 0 };

// ---------------------------------------------------------------- input
const keys = {};
let yaw = Math.PI, pitch = -0.15, started = false, lastMouse = 0;
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyE') toggleCar();
  if (e.code === 'KeyM') audio.mute();
  if (e.code === 'Space') e.preventDefault();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== renderer.domElement) return;
  lastMouse = performance.now();
  yaw -= e.movementX * 0.0022; pitch -= e.movementY * 0.0022;
  pitch = Math.max(-1.2, Math.min(0.6, pitch));
});
const lockPointer = () => { try { const r = renderer.domElement.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) {} };
const startEl = document.getElementById('start');
startEl.addEventListener('click', () => {
  lockPointer(); startEl.style.display = 'none';
  if (!started) { started = true; audio.start(); t0 = performance.now(); }
});
renderer.domElement.addEventListener('click', () => { if (started) lockPointer(); });

function toggleCar() {
  if (!started) return;
  if (P.inCar) {
    P.inCar = false; player.visible = true;
    const side = new THREE.Vector3(Math.cos(C.yaw), 0, -Math.sin(C.yaw)).multiplyScalar(2.6);
    player.position.copy(hover.position).add(side);
    player.position.y = groundAt(player.position.x, player.position.z, hover.position.y + 0.5);
    pushOut(player.position, 0.4, 1.8);
    P.vel.set(0, 0, 0);
    toast('');
  } else if (player.position.distanceTo(hover.position) < 5) {
    P.inCar = true; player.visible = false; C.yaw = hover.rotation.y; C.vel.set(0, 0, 0);
  }
}

// ---------------------------------------------------------------- audio
const audio = (() => {
  let ctx, master, engineOsc, engineGain, engineFilter, muted = false;
  function loop(url, vol) {
    fetch(url).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).then((buf) => {
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
      const g = ctx.createGain(); g.gain.value = vol; s.connect(g).connect(master); s.start();
    }).catch(() => {});
  }
  return {
    start() {
      ctx = new AudioContext(); master = ctx.createGain(); master.gain.value = 0.8; master.connect(ctx.destination);
      loop('assets/audio/music.ogg', 0.45); loop('assets/audio/rain.ogg', 0.35);
      engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth';
      engineFilter = ctx.createBiquadFilter(); engineFilter.type = 'lowpass'; engineFilter.frequency.value = 400;
      engineGain = ctx.createGain(); engineGain.gain.value = 0;
      engineOsc.connect(engineFilter).connect(engineGain).connect(master); engineOsc.start();
    },
    engine(on, speed) {
      if (!ctx) return;
      engineGain.gain.setTargetAtTime(on ? 0.05 + speed * 0.001 : 0, ctx.currentTime, 0.1);
      engineOsc.frequency.setTargetAtTime(48 + speed * 1.6, ctx.currentTime, 0.1);
      engineFilter.frequency.setTargetAtTime(300 + speed * 18, ctx.currentTime, 0.1);
    },
    blip() {
      if (!ctx) return;
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'square';
      o.frequency.setValueAtTime(880, ctx.currentTime); o.frequency.exponentialRampToValueAtTime(1760, ctx.currentTime + 0.15);
      g.gain.setValueAtTime(0.12, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      o.connect(g).connect(master); o.start(); o.stop(ctx.currentTime + 0.4);
    },
    mute() { if (!ctx) return; muted = !muted; master.gain.value = muted ? 0 : 0.8; },
  };
})();

// ---------------------------------------------------------------- post-processing
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.85, 0.55, 0.78);
composer.addPass(bloom);
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, amount: { value: 0.0018 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, amount; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){ vec2 d=vUv-.5; float r2=dot(d,d); vec2 off=d*amount*(1.+r2*8.);
      vec3 c=vec3(texture2D(tDiffuse,vUv+off).r, texture2D(tDiffuse,vUv).g, texture2D(tDiffuse,vUv-off).b);
      c*=1.-r2*1.1;                                  // vignette
      c+= (h(vUv*1000.+time)-.5)*.035;                // film grain
      c=mix(c, c*vec3(1.05,.95,1.12), .5);            // cool magenta grade
      gl_FragColor=vec4(c,1.); }`,
});
composer.addPass(grade);
composer.addPass(new OutputPass());

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  mirror.getRenderTarget().setSize(Math.floor(innerWidth * 0.5), Math.floor(innerHeight * 0.5));
});

// ---------------------------------------------------------------- HUD
const $ = (id) => document.getElementById(id);
let collected = 0, t0 = performance.now(), finished = false, toastTimer = 0;
function toast(msg, secs = 2.5) { const el = $('toast'); el.innerHTML = msg; el.style.display = msg ? 'block' : 'none'; toastTimer = secs; }

// ---------------------------------------------------------------- update loop
const clock = new THREE.Clock();
const ray = new THREE.Raycaster();
const tmp = new THREE.Vector3(), camTarget = new THREE.Vector3(), desired = new THREE.Vector3();
let lightTimer = 0, camDist = 4.5;

function updatePlayer(dt) {
  const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
  const move = new THREE.Vector3();
  if (keys.KeyW) move.add(fwd); if (keys.KeyS) move.sub(fwd);
  if (keys.KeyD) move.add(right); if (keys.KeyA) move.sub(right);
  const sprint = keys.ShiftLeft || keys.ShiftRight;
  const speed = sprint ? 9 : 4.5;
  if (move.lengthSq() > 0) {
    move.normalize();
    const targetYaw = Math.atan2(move.x, move.z);
    let d = targetYaw - P.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    P.yaw += d * Math.min(1, dt * 12);
  }
  const accel = P.onGround ? 14 : 3;
  P.vel.x += (move.x * speed - P.vel.x) * Math.min(1, dt * accel);
  P.vel.z += (move.z * speed - P.vel.z) * Math.min(1, dt * accel);
  if (P.onGround && keys.Space) { P.vel.y = 6.5; P.onGround = false; }
  P.vel.y -= 20 * dt;
  const p = player.position;
  p.x += P.vel.x * dt; p.z += P.vel.z * dt;
  pushOut(p, 0.4, 1.8);
  p.y += P.vel.y * dt;
  const g = groundAt(p.x, p.z, p.y + 0.05);
  if (p.y <= g) { p.y = g; P.vel.y = 0; P.onGround = true; } else P.onGround = p.y - g < 0.05;
  p.x = THREE.MathUtils.clamp(p.x, -HALF_WORLD, HALF_WORLD); p.z = THREE.MathUtils.clamp(p.z, -HALF_WORLD, HALF_WORLD);
  // procedural walk animation (generated mesh has no rig)
  const hs = Math.hypot(P.vel.x, P.vel.z);
  P.walk += hs * dt * 2.2;
  body.position.y = P.onGround ? Math.abs(Math.sin(P.walk)) * 0.06 * Math.min(1, hs / 4) : 0;
  body.rotation.set(Math.min(0.18, hs * 0.018), P.yaw, Math.sin(P.walk) * 0.04 * Math.min(1, hs / 4), 'YXZ');
  $('prompt').style.display = player.position.distanceTo(hover.position) < 5 ? 'block' : 'none';
  $('prompt').textContent = 'Press E to steal hover car';
}

function updateCar(dt) {
  const boost = keys.ShiftLeft || keys.ShiftRight;
  const maxV = boost ? 75 : 42;
  const f = new THREE.Vector3(Math.sin(C.yaw), 0, Math.cos(C.yaw));
  const speed = C.vel.dot(f);
  if (keys.KeyW) C.vel.addScaledVector(f, (boost ? 40 : 24) * dt);
  if (keys.KeyS) C.vel.addScaledVector(f, -30 * dt);
  const steer = (keys.KeyA ? 1 : 0) - (keys.KeyD ? 1 : 0);
  C.yaw += steer * dt * (1.1 + Math.min(1, Math.abs(speed) / 20)) * (speed < -0.5 ? -1 : 1);
  // grip: bleed sideways velocity
  const side = new THREE.Vector3(f.z, 0, -f.x);
  C.vel.addScaledVector(side, -C.vel.dot(side) * Math.min(1, dt * 3));
  C.vel.multiplyScalar(1 - dt * 0.6);
  if (C.vel.length() > maxV) C.vel.setLength(maxV);
  if (keys.Space) C.vy += 30 * dt; if (keys.KeyC || keys.ControlLeft) C.vy -= 30 * dt;
  C.vy *= 1 - dt * 2.5; C.vy = THREE.MathUtils.clamp(C.vy, -18, 18);
  const p = hover.position;
  p.x += C.vel.x * dt; p.z += C.vel.z * dt; p.y += C.vy * dt;
  const before = p.clone();
  pushOut(p, 2.0, 1.4);
  if (before.distanceToSquared(p) > 1e-4) C.vel.multiplyScalar(0.6); // scrape
  const g = groundAt(p.x, p.z, p.y) + 0.7;
  if (p.y < g) { p.y = g; C.vy = Math.max(0, C.vy); }
  p.y = Math.min(p.y, 240);
  p.x = THREE.MathUtils.clamp(p.x, -HALF_WORLD, HALF_WORLD); p.z = THREE.MathUtils.clamp(p.z, -HALF_WORLD, HALF_WORLD);
  C.bob += dt * 2.2;
  hover.rotation.set(-C.vy * 0.012 + Math.sin(C.bob) * 0.01, C.yaw, -steer * Math.min(0.35, Math.abs(speed) * 0.01), 'YXZ');
  player.position.copy(p);
  audio.engine(true, C.vel.length());
  $('speed').style.display = 'block';
  $('kmh').textContent = Math.round(C.vel.length() * 3.6);
  $('alt').textContent = Math.round(p.y);
  $('prompt').style.display = 'none';
}

function updateCamera(dt) {
  const inCar = P.inCar;
  if (inCar && performance.now() - lastMouse > 800) { // drift the chase cam back behind the car
    let d = C.yaw + Math.PI - yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); yaw += d * Math.min(1, dt * 2.5);
  }
  camTarget.copy(inCar ? hover.position : player.position).y += inCar ? 1.6 : 1.55;
  const dist = inCar ? 10 : 4.2;
  const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  const shoulder = inCar ? 0 : 0.55;
  desired.copy(camTarget).addScaledVector(dir, dist).add(new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(shoulder));
  // keep the camera out of walls
  tmp.copy(desired).sub(camTarget); const len = tmp.length(); tmp.normalize();
  ray.set(camTarget, tmp); ray.far = len;
  const hit = ray.intersectObjects(cameraBlockers, false)[0];
  const want = hit ? Math.max(0.6, hit.distance - 0.3) : len;
  camDist += (want - camDist) * Math.min(1, dt * (want < camDist ? 20 : 4));
  camera.position.copy(camTarget).addScaledVector(tmp, camDist);
  camera.position.y = Math.max(camera.position.y, 0.3);
  camera.lookAt(camTarget.x, camTarget.y, camTarget.z);
  const fovTarget = inCar ? 70 + C.vel.length() * 0.25 : 70;
  camera.fov += (fovTarget - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix();
}

function animate() {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  if (started && !finished) {
    if (P.inCar) updateCar(dt); else { updatePlayer(dt); audio.engine(false, 0); $('speed').style.display = 'none'; }
    $('mode').textContent = P.inCar ? 'Hover car' : 'On foot';
    const s = Math.floor((performance.now() - t0) / 1000);
    $('time').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  if (!P.inCar) { hover.position.y = groundAt(hover.position.x, hover.position.z, hover.position.y) + 0.8 + Math.sin(t * 2) * 0.08; }
  // shards
  const here = P.inCar ? hover.position : player.position;
  for (const s of shards) {
    if (!s.visible) continue;
    s.rotation.y += dt * 2; s.position.y += Math.sin(t * 3 + s.id) * 0.004;
    if (s.position.distanceTo(here) < (P.inCar ? 4 : 2)) {
      s.visible = false; collected++; audio.blip();
      const a = lightAnchors.findIndex((l) => l.shard === s); if (a >= 0) lightAnchors.splice(a, 1);
      $('shards').textContent = `${collected}/${SHARD_COUNT}`;
      if (collected === SHARD_COUNT) { finished = true; toast(`ALL SHARDS RECOVERED<br><small>${$('time').textContent} — the district is yours</small>`, 9999); }
      else toast(`DATA SHARD ${collected}/${SHARD_COUNT}`, 1.8);
    }
  }
  { // waypoint to nearest shard
    let best = null, bd = Infinity;
    for (const s of shards) if (s.visible) { const d = s.position.distanceTo(here); if (d < bd) { bd = d; best = s; } }
    if (best) {
      const ang = Math.atan2(best.position.x - here.x, best.position.z - here.z);
      const rel = ang - (yaw + Math.PI); // camera looks along yaw+PI
      $('arrow').style.transform = `rotate(${-rel}rad)`;
      const dy = best.position.y - here.y;
      $('dist').textContent = `SHARD ${Math.round(bd)}m${dy > 8 ? ' ↑ ROOFTOP' : ''}`;
    } else $('dist').textContent = '—';
  }
  if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) toast(''); }
  for (const b of blinkers) b.visible = Math.sin(t * 2 + b.userData.blink) > 0.3;
  for (const h of holos) h.material.uniforms.time.value = t;
  grade.uniforms.time.value = t;
  thrusterLight.intensity = 10 + Math.sin(t * 20) * 2;
  updateTraffic(dt);
  updateRain(dt, here);
  lightTimer -= dt; if (lightTimer <= 0) { lightTimer = 0.3; updateLightPool(here); }
  updateCamera(dt);
  {
    const f = new THREE.Vector3().subVectors(camera.position, here).setY(0).normalize();
    keyLight.position.copy(here).addScaledVector(f, 2.2).add(new THREE.Vector3(0, 2.4, 0));
    rimLight.position.copy(here).addScaledVector(f, -1.6).add(new THREE.Vector3(0, 2.2, 0));
    keyLight.visible = rimLight.visible = !P.inCar;
  }
  composer.render();
  requestAnimationFrame(animate);
}
updateLightPool(player.position);
animate();
window.__game = { renderer, composer, scene, camera, player, hover, models, P, C, keys, setView: (y, p) => { yaw = y; pitch = p; } };
