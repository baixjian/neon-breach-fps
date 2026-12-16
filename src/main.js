/*
 * NEON BREACH — rendering / input layer (Three.js + WebGL).
 * All geometry, materials, textures and effects are generated in code.
 * No external GLB models, image textures or audio files are loaded;
 * the only network dependency is the Three.js library itself.
 * Game rules live in sim.js (deterministic, testable in Node).
 */
import * as THREE from 'three';

const Sim = window.FPSSim;
const AudioSys = window.FPSAudio;
const $ = id => document.getElementById(id);

const params = new URLSearchParams(location.search);
const SEED = (parseInt(params.get('seed') || '20261216', 10) >>> 0) || 20261216;
$('seedTag').textContent = SEED;
$('repoLinks').innerHTML =
  '源码与核验方法：<a href="https://github.com/baixjian/neon-breach-fps" target="_blank" rel="noopener">github.com/baixjian/neon-breach-fps</a> · 可用 ?seed=数字 换一局';

let state = Sim.createGame(SEED);
let recordedInputs = [];
let running = false, started = false;

// ---------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.34;
renderer.domElement.className = 'webgl';
$('game').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x060d18);
scene.fog = new THREE.FogExp2(0x0a1626, 0.014);

const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 220);
scene.add(camera);

// ---------------------------------------------------------------- code-generated textures
function canvasTexture(size, draw, repeat = 1) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
const floorTex = canvasTexture(512, (g, s) => {
  g.fillStyle = '#131c29'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(${140 + Math.random() * 80},${180 + Math.random() * 60},255,${Math.random() * 0.05})`;
    g.fillRect(Math.random() * s, Math.random() * s, 2, 2);
  }
  g.strokeStyle = 'rgba(70,110,150,.55)'; g.lineWidth = 3;
  g.strokeRect(2, 2, s - 4, s - 4);
  g.strokeStyle = 'rgba(87,215,255,.28)'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(s / 2, 0); g.lineTo(s / 2, s); g.moveTo(0, s / 2); g.lineTo(s, s / 2); g.stroke();
  g.fillStyle = 'rgba(87,215,255,.5)';
  [[26, 26], [s - 26, 26], [26, s - 26], [s - 26, s - 26]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); });
}, 11);
const wallTex = canvasTexture(512, (g, s) => {
  const grad = g.createLinearGradient(0, 0, 0, s);
  grad.addColorStop(0, '#1b2a3f'); grad.addColorStop(1, '#0d1624');
  g.fillStyle = grad; g.fillRect(0, 0, s, s);
  g.strokeStyle = 'rgba(90,140,190,.4)'; g.lineWidth = 3;
  for (let i = 0; i <= 2; i++) {
    g.beginPath(); g.moveTo(i * s / 2, 0); g.lineTo(i * s / 2, s); g.stroke();
    g.beginPath(); g.moveTo(0, i * s / 2); g.lineTo(s, i * s / 2); g.stroke();
  }
  g.fillStyle = 'rgba(87,215,255,.16)'; g.fillRect(0, s * 0.72, s, 7);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`;
    g.fillRect(Math.random() * s, Math.random() * s, 2, 2);
  }
}, 6);
const crateTex = canvasTexture(256, (g, s) => {
  g.fillStyle = '#4a4238'; g.fillRect(0, 0, s, s);
  g.fillStyle = '#5d5346'; g.fillRect(14, 14, s - 28, s - 28);
  g.strokeStyle = '#2c2620'; g.lineWidth = 10; g.strokeRect(8, 8, s - 16, s - 16);
  g.save(); g.beginPath(); g.rect(0, s - 52, s, 38); g.clip();
  for (let x = -s; x < s * 2; x += 44) {
    g.fillStyle = (x / 44) % 2 ? '#e8a51c' : '#1c1c1c';
    g.beginPath(); g.moveTo(x, s); g.lineTo(x + 22, s - 52); g.lineTo(x + 44, s - 52); g.lineTo(x + 22, s); g.fill();
  }
  g.restore();
  g.fillStyle = 'rgba(255,255,255,.75)'; g.font = 'bold 30px monospace'; g.fillText('NB-07', 26, 58);
});
const glowTex = canvasTexture(128, (g, s) => {
  const grad = g.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, s, s);
});
const flashTex = canvasTexture(256, (g, s) => {
  g.translate(s / 2, s / 2);
  for (let i = 0; i < 7; i++) {
    g.rotate((Math.PI * 2) / 7 + Math.random() * 0.3);
    const grad = g.createLinearGradient(0, 0, s / 2, 0);
    grad.addColorStop(0, 'rgba(255,240,190,1)');
    grad.addColorStop(0.5, 'rgba(255,160,60,.75)');
    grad.addColorStop(1, 'rgba(255,90,20,0)');
    g.fillStyle = grad;
    g.beginPath(); g.moveTo(0, -9); g.lineTo(s / 2, 0); g.lineTo(0, 9); g.fill();
  }
});

// ---------------------------------------------------------------- materials
const M = {
  floor: new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.42, metalness: 0.72 }),
  wall: new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.6, metalness: 0.55 }),
  pillar: new THREE.MeshStandardMaterial({ color: 0x27394f, roughness: 0.45, metalness: 0.8 }),
  reactor: new THREE.MeshStandardMaterial({ color: 0x1a2c42, roughness: 0.35, metalness: 0.85 }),
  cover: new THREE.MeshStandardMaterial({ color: 0x2c4258, roughness: 0.5, metalness: 0.7 }),
  crate: new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.75, metalness: 0.25 }),
  darkMetal: new THREE.MeshStandardMaterial({ color: 0x232b36, roughness: 0.38, metalness: 0.88 }),
  gunMetal: new THREE.MeshStandardMaterial({ color: 0x3d4957, roughness: 0.32, metalness: 0.9 }),
  gunAccent: new THREE.MeshStandardMaterial({ color: 0x0b2c3d, emissive: 0x19b8e6, emissiveIntensity: 1.6, roughness: 0.4 }),
  glove: new THREE.MeshStandardMaterial({ color: 0x33453a, roughness: 0.92, metalness: 0.05 }),
  sleeve: new THREE.MeshStandardMaterial({ color: 0x24382e, roughness: 0.95 }),
  cyanGlow: new THREE.MeshStandardMaterial({ color: 0x06222e, emissive: 0x2fd4ff, emissiveIntensity: 2.4 }),
  orangeGlow: new THREE.MeshStandardMaterial({ color: 0x2e1606, emissive: 0xff8a2a, emissiveIntensity: 2.2 }),
  redGlow: new THREE.MeshStandardMaterial({ color: 0x2e0606, emissive: 0xff2a2a, emissiveIntensity: 2.6 }),
};

function box(w, h, d, mat, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
  return m;
}
function cyl(rt, rb, h, mat, seg = 18) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

// ---------------------------------------------------------------- lights
scene.add(new THREE.HemisphereLight(0x9fd4ff, 0x2a2018, 1.2));
const sun = new THREE.DirectionalLight(0xd8ecff, 2.5);
sun.position.set(18, 30, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -30; sun.shadow.camera.right = 30;
sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -30;
sun.shadow.bias = -0.0004;
scene.add(sun);
[[-17, -17, 0x2fd4ff], [17, -17, 0xff8a2a], [-17, 17, 0xff8a2a], [17, 17, 0x2fd4ff]].forEach(([x, z, c]) => {
  const pl = new THREE.PointLight(c, 55, 34, 1.9);
  pl.position.set(x, 5.4, z);
  scene.add(pl);
});
const reactorLight = new THREE.PointLight(0x33ccff, 70, 30, 1.8);
reactorLight.position.set(0, 4.6, 0);
scene.add(reactorLight);

// ---------------------------------------------------------------- arena
const arena = new THREE.Group(); scene.add(arena);
{
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(52, 52), M.floor);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  arena.add(floor);

  const A = Sim.ARENA + 1.2, H = 7;
  const mkWall = (w, x, z, ry) => {
    const wall = box(w, H, 1.2, M.wall, x, H / 2, z);
    wall.rotation.y = ry; arena.add(wall);
    const strip = box(w, 0.14, 0.1, M.cyanGlow, 0, 0, 0, false);
    strip.position.set(x, H - 0.7, z); strip.rotation.y = ry;
    strip.translateZ(0.66); arena.add(strip);
  };
  mkWall(A * 2 + 1.2, 0, -A, 0); mkWall(A * 2 + 1.2, 0, A, Math.PI);
  mkWall(A * 2 + 1.2, -A, 0, Math.PI / 2); mkWall(A * 2 + 1.2, A, 0, -Math.PI / 2);

  // ceiling beams + hanging light bars
  for (let i = -2; i <= 2; i++) {
    arena.add(box(48, 0.5, 0.9, M.darkMetal, 0, 7.6, i * 10));
    const bar = box(7, 0.1, 0.34, M.cyanGlow, i * 8, 7.25, i * 10, false);
    arena.add(bar);
  }
  // floor edge glow lines
  [[0, -21.4, 43, 0.12], [0, 21.4, 43, 0.12], [-21.4, 0, 0.12, 43], [21.4, 0, 0.12, 43]].forEach(([x, z, w, d]) => {
    arena.add(box(w, 0.04, d, M.orangeGlow, x, 0.03, z, false));
  });

  // obstacles straight from the sim, so visuals == collision
  for (const o of Sim.OBSTACLES) {
    const mat = M[o.type] || M.cover;
    arena.add(box(o.w, o.h, o.d, mat, o.x, o.h / 2, o.z));
    if (o.type === 'cover' || o.type === 'crate') {
      arena.add(box(o.w + 0.06, 0.07, o.d + 0.06, o.type === 'cover' ? M.cyanGlow : M.orangeGlow, o.x, o.h + 0.035, o.z, false));
    }
    if (o.type === 'pillar') {
      arena.add(box(o.w + 0.35, 0.5, o.d + 0.35, M.darkMetal, o.x, 0.25, o.z));
      arena.add(box(0.12, o.h - 0.6, 0.12, M.cyanGlow, o.x + o.w / 2, o.h / 2, o.z + o.d / 2, false));
    }
  }
  // reactor core + rotating holo rings above the central block
  const core = cyl(0.85, 0.85, 3.4, M.cyanGlow, 24);
  core.position.set(0, 4.9, 0); core.castShadow = false;
  arena.add(core);
  window.__core = core;
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.05, 10, 64), M.cyanGlow);
  ring1.position.set(0, 5.2, 0); ring1.rotation.x = Math.PI / 2.4; arena.add(ring1);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(3.1, 0.035, 10, 64), M.orangeGlow);
  ring2.position.set(0, 5.2, 0); ring2.rotation.x = Math.PI / 1.8; arena.add(ring2);
  window.__rings = [ring1, ring2];

  // spawn gates: glowing frames at every gate
  for (const g of Sim.SPAWN_GATES) {
    const gate = new THREE.Group();
    const post = (x) => gate.add(box(0.22, 3.4, 0.22, M.darkMetal, x, 1.7, 0));
    post(-1.3); post(1.3);
    gate.add(box(2.9, 0.3, 0.26, M.darkMetal, 0, 3.45, 0));
    gate.add(box(2.4, 0.1, 0.1, M.redGlow, 0, 3.2, 0, false));
    const portal = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 3.1),
      new THREE.MeshBasicMaterial({ map: glowTex, color: 0xff3b30, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
    portal.position.y = 1.65; gate.add(portal);
    gate.position.set(g.x, 0, g.z);
    gate.lookAt(0, 0, 0);
    arena.add(gate);
  }

  // drifting dust
  const dustCount = 420;
  const pos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 44;
    pos[i * 3 + 1] = Math.random() * 6.5 + 0.3;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 44;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    color: 0x9fd4ff, size: 0.045, transparent: true, opacity: 0.55, depthWrite: false,
  }));
  arena.add(dust);
  window.__dust = dust;
}

// ---------------------------------------------------------------- weapon viewmodels (code-built, with hands)
function buildHand(gripAngle) {
  const hand = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 12), M.glove);
  palm.scale.set(0.85, 1.15, 1.25); palm.castShadow = false;
  hand.add(palm);
  for (let i = 0; i < 4; i++) {
    const finger = cyl(0.011, 0.01, 0.055, M.glove, 8);
    finger.castShadow = false;
    finger.position.set(-0.03 + i * 0.02, -0.028, -0.038);
    finger.rotation.x = gripAngle;
    hand.add(finger);
  }
  const thumb = cyl(0.012, 0.011, 0.05, M.glove, 8);
  thumb.castShadow = false;
  thumb.position.set(0.045, 0.005, -0.02); thumb.rotation.z = 0.7; thumb.rotation.x = 0.5;
  hand.add(thumb);
  return hand;
}

function buildRifle() {
  const g = new THREE.Group();
  const add = (mesh, x, y, z, rx = 0, ry = 0, rz = 0) => {
    mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.castShadow = false; g.add(mesh); return mesh;
  };
  add(box(0.07, 0.11, 0.52, M.gunMetal), 0, 0, -0.08);                    // receiver
  add(box(0.055, 0.075, 0.34, M.darkMetal), 0, 0.012, -0.48);           // handguard
  add(cyl(0.016, 0.016, 0.3, M.darkMetal, 12), 0, 0.02, -0.78, Math.PI / 2); // barrel
  add(cyl(0.026, 0.026, 0.09, M.gunMetal, 12), 0, 0.02, -0.95, Math.PI / 2); // muzzle device
  add(box(0.06, 0.09, 0.2, M.darkMetal), 0, -0.015, 0.26, 0.12);        // stock
  add(box(0.05, 0.13, 0.07, M.darkMetal), 0, -0.1, 0.1, 0.35);          // grip
  const mag = add(box(0.045, 0.2, 0.085, M.gunMetal), 0, -0.15, -0.16, 0.28); // magazine
  add(box(0.048, 0.03, 0.09, M.gunAccent), 0, -0.245, -0.19, 0.28, 0, 0).castShadow = false;
  add(box(0.02, 0.05, 0.02, M.darkMetal), 0, 0.085, -0.55);             // front sight post
  add(box(0.055, 0.07, 0.09, M.darkMetal), 0, 0.09, 0.02);              // optic housing
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.007, 10, 8), M.redGlow);
  dot.position.set(0, 0.095, -0.03); g.add(dot);
  for (let i = 0; i < 5; i++) add(box(0.062, 0.02, 0.03, M.darkMetal), 0, 0.058, -0.3 - i * 0.07); // rails
  add(box(0.075, 0.018, 0.3, M.gunAccent), 0, -0.045, -0.42).castShadow = false; // energy cell strip
  // hands + sleeves
  const rightHand = buildHand(1.15); rightHand.position.set(0.005, -0.115, 0.115); rightHand.rotation.x = 0.35; g.add(rightHand);
  const leftHand = buildHand(1.35); leftHand.position.set(-0.01, -0.055, -0.5); leftHand.rotation.set(0.2, 0, 0.25); g.add(leftHand);
  const sleeveR = cyl(0.052, 0.062, 0.34, M.sleeve, 12);
  sleeveR.castShadow = false; sleeveR.position.set(0.09, -0.24, 0.34); sleeveR.rotation.set(1.05, 0, -0.45); g.add(sleeveR);
  const sleeveL = cyl(0.052, 0.062, 0.36, M.sleeve, 12);
  sleeveL.castShadow = false; sleeveL.position.set(-0.13, -0.22, -0.3); sleeveL.rotation.set(1.25, 0, 0.55); g.add(sleeveL);
  g.userData = { mag, muzzle: new THREE.Vector3(0, 0.02, -1.02) };
  return g;
}

function buildPistol() {
  const g = new THREE.Group();
  const add = (mesh, x, y, z, rx = 0, ry = 0, rz = 0) => {
    mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.castShadow = false; g.add(mesh); return mesh;
  };
  add(box(0.045, 0.07, 0.24, M.gunMetal), 0, 0.02, -0.08);              // slide
  add(box(0.04, 0.045, 0.2, M.darkMetal), 0, -0.03, -0.07);             // frame
  const mag = add(box(0.04, 0.14, 0.06, M.darkMetal), 0, -0.12, 0.03, 0.22); // grip/mag
  add(box(0.012, 0.035, 0.012, M.darkMetal), 0, 0.07, -0.19);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.005, 10, 8), M.redGlow);
  dot.position.set(0, 0.072, -0.02); g.add(dot);
  add(box(0.048, 0.014, 0.12, M.gunAccent), 0, -0.005, -0.12).castShadow = false;
  const rightHand = buildHand(1.2); rightHand.position.set(0, -0.12, 0.045); rightHand.rotation.x = 0.25; g.add(rightHand);
  const sleeveR = cyl(0.05, 0.06, 0.32, M.sleeve, 12);
  sleeveR.castShadow = false; sleeveR.position.set(0.08, -0.25, 0.26); sleeveR.rotation.set(1.05, 0, -0.45); g.add(sleeveR);
  g.userData = { mag, muzzle: new THREE.Vector3(0, 0.03, -0.24) };
  return g;
}

const weaponRig = new THREE.Group();
camera.add(weaponRig);
// soft fill light so the viewmodel weapon and hands stay readable in dark corners
const viewmodelLight = new THREE.PointLight(0xcfe8ff, 1.7, 3.2, 1.6);
viewmodelLight.position.set(0.35, 0.3, 0.15);
camera.add(viewmodelLight);
const rifleModel = buildRifle();
const pistolModel = buildPistol();
pistolModel.visible = false;
weaponRig.add(rifleModel, pistolModel);

const muzzleFlash = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42),
  new THREE.MeshBasicMaterial({ map: flashTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
muzzleFlash.visible = false;
weaponRig.add(muzzleFlash);
const muzzleLight = new THREE.PointLight(0xffa040, 0, 13, 1.8);
scene.add(muzzleLight);

// ---------------------------------------------------------------- enemies (code-built drones)
function buildEnemy(kind) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: kind === 'brute' ? 0x3d2c2c : kind === 'stinger' ? 0x2c3a4a : 0x333f4d,
    roughness: 0.35, metalness: 0.85, emissive: 0x000000,
  });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff2222, emissiveIntensity: 3.2 });
  const add = (mesh, x, y, z, rx = 0, ry = 0, rz = 0) => {
    mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); g.add(mesh); return mesh;
  };
  if (kind === 'drone') {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 18), bodyMat);
    body.scale.set(1.15, 0.82, 1.15); body.castShadow = true; g.add(body);
    add(new THREE.Mesh(new THREE.SphereGeometry(0.16, 18, 14), eyeMat), 0, 0.05, -0.36);
    add(cyl(0.09, 0.11, 0.34, M.darkMetal), -0.52, 0.02, 0, 0, 0, Math.PI / 2);
    add(cyl(0.09, 0.11, 0.34, M.darkMetal), 0.52, 0.02, 0, 0, 0, Math.PI / 2);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.035, 10, 40), M.darkMetal);
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.3; ring.castShadow = true; g.add(ring);
    g.userData.spin = ring;
    add(box(0.05, 0.3, 0.05, M.darkMetal), 0, 0.48, 0.18, 0.4);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff4040, transparent: true, opacity: 0.5, depthWrite: false }));
    glow.scale.set(1.1, 1.1, 1); glow.position.set(0, 0.05, -0.42); g.add(glow);
  } else if (kind === 'stinger') {
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.95, 18), bodyMat);
    body.rotation.x = -Math.PI / 2; body.castShadow = true; g.add(body);
    add(new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), eyeMat), 0, 0.06, -0.34);
    add(box(0.62, 0.04, 0.3, M.darkMetal), 0, 0.05, 0.32, 0, 0, 0.18);
    add(box(0.04, 0.42, 0.3, M.darkMetal), 0, 0.16, 0.34);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffa02a, transparent: true, opacity: 0.55, depthWrite: false }));
    glow.scale.set(0.8, 0.8, 1); glow.position.set(0, 0, 0.5); g.add(glow);
    g.userData.spin = null;
  } else { // brute
    add(box(1.15, 0.95, 1.0, bodyMat), 0, 0, 0);
    add(box(1.35, 0.32, 0.7, M.darkMetal), 0, 0.58, 0);
    add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 14), eyeMat), 0, 0.12, -0.52);
    add(box(0.34, 0.6, 0.8, bodyMat), -0.78, 0.1, 0);
    add(box(0.34, 0.6, 0.8, bodyMat), 0.78, 0.1, 0);
    add(cyl(0.16, 0.2, 0.5, M.darkMetal), -0.45, -0.68, 0);
    add(cyl(0.16, 0.2, 0.5, M.darkMetal), 0.45, -0.68, 0);
    add(box(1.2, 0.1, 0.12, M.redGlow), 0, -0.34, -0.5).castShadow = false;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff2222, transparent: true, opacity: 0.6, depthWrite: false }));
    glow.scale.set(1.6, 1.6, 1); glow.position.set(0, 0.12, -0.6); g.add(glow);
    g.userData.spin = null;
  }
  // health bar (billboarded each frame)
  const barGroup = new THREE.Group();
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.09),
    new THREE.MeshBasicMaterial({ color: 0x10151d, transparent: true, opacity: 0.75, depthWrite: false }));
  const fg = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.055),
    new THREE.MeshBasicMaterial({ color: 0xff4747, depthWrite: false }));
  fg.position.z = 0.005;
  barGroup.add(bg, fg);
  barGroup.position.y = kind === 'brute' ? 1.05 : 0.78;
  g.add(barGroup);
  g.userData.bodyMat = bodyMat;
  g.userData.eyeMat = eyeMat;
  g.userData.barFg = fg;
  g.userData.barGroup = barGroup;
  return g;
}

const enemyMeshes = new Map();
const boltMeshes = new Map();
const pickupMeshes = new Map();

function buildPickup(kind) {
  const g = new THREE.Group();
  const color = kind === 'health' ? 0x2aff7a : kind === 'armor' ? 0x33bbff : 0xffa02a;
  const mat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: 1.8, roughness: 0.4 });
  if (kind === 'health') {
    g.add(box(0.34, 0.11, 0.11, mat, 0, 0, 0, false));
    g.add(box(0.11, 0.34, 0.11, mat, 0, 0, 0, false));
  } else if (kind === 'armor') {
    const shield = cyl(0.2, 0.13, 0.34, mat, 6); shield.castShadow = false; g.add(shield);
  } else {
    g.add(box(0.3, 0.2, 0.18, mat, 0, 0, 0, false));
    g.add(box(0.34, 0.06, 0.22, M.darkMetal, 0, 0.12, 0, false));
  }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: 0.55, depthWrite: false }));
  glow.scale.set(1.15, 1.15, 1); g.add(glow);
  return g;
}

// ---------------------------------------------------------------- particles / tracers / shells
const PMAX = 900;
const pPos = new Float32Array(PMAX * 3), pCol = new Float32Array(PMAX * 3);
const particles = [];
for (let i = 0; i < PMAX; i++) particles.push({ life: 0, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1, grav: 0 });
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
const points = new THREE.Points(pGeo, new THREE.PointsMaterial({
  size: 0.09, vertexColors: true, transparent: true, opacity: 0.95,
  blending: THREE.AdditiveBlending, depthWrite: false,
}));
points.frustumCulled = false;
scene.add(points);
let pCursor = 0;
function spawnParticles(x, y, z, count, color, speed = 3.2, life = 0.55, grav = -6, up = 1.4) {
  const c = new THREE.Color(color);
  for (let n = 0; n < count; n++) {
    const p = particles[pCursor]; pCursor = (pCursor + 1) % PMAX;
    p.life = life * (0.5 + Math.random() * 0.8);
    p.x = x; p.y = y; p.z = z;
    const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
    const sp = speed * (0.3 + Math.random() * 0.9);
    p.vx = Math.sin(ph) * Math.cos(th) * sp;
    p.vy = Math.cos(ph) * sp * 0.7 + up;
    p.vz = Math.sin(ph) * Math.sin(th) * sp;
    p.r = c.r; p.g = c.g; p.b = c.b; p.grav = grav;
  }
}
function updateParticles(dt) {
  for (let i = 0; i < PMAX; i++) {
    const p = particles[i];
    if (p.life > 0) {
      p.life -= dt;
      p.vy += p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.03) { p.y = 0.03; p.vy *= -0.4; }
    } else p.y = -10;
    pPos[i * 3] = p.x; pPos[i * 3 + 1] = p.y; pPos[i * 3 + 2] = p.z;
    const fade = Math.max(0, Math.min(1, p.life * 2.4));
    pCol[i * 3] = p.r * fade; pCol[i * 3 + 1] = p.g * fade; pCol[i * 3 + 2] = p.b * fade;
  }
  pGeo.attributes.position.needsUpdate = true;
  pGeo.attributes.color.needsUpdate = true;
}

const tracers = [];
function spawnTracer(from, to, color = 0xffd9a0) {
  const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({
    color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  scene.add(line);
  tracers.push({ line, life: 0.07 });
}
const shells = [];
const shellGeo = new THREE.BoxGeometry(0.014, 0.014, 0.04);
const shellMat = new THREE.MeshStandardMaterial({ color: 0xd8a83c, metalness: 0.9, roughness: 0.3 });
function ejectShell() {
  const m = new THREE.Mesh(shellGeo, shellMat);
  const origin = new THREE.Vector3(0.3, -0.12, -0.45).applyMatrix4(camera.matrixWorld);
  m.position.copy(origin);
  const right = new THREE.Vector3(1, 0.55, 0.25).applyQuaternion(camera.quaternion);
  shells.push({ m, v: right.multiplyScalar(1.5 + Math.random() * 0.5), spin: Math.random() * 18, life: 1.1 });
  scene.add(m);
}
const shockwaves = [];
function spawnShockwave(x, y, z, color) {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.045, 8, 40),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
  ring.position.set(x, y, z);
  ring.rotation.x = Math.PI / 2;
  scene.add(ring);
  shockwaves.push({ ring, life: 0.42 });
}

// ---------------------------------------------------------------- input
const keys = {};
let yaw = 0, pitch = 0, mouseDown = false, adsDown = false, fireQueued = false;
let reloadQueued = false, weaponQueued = null;
let swayX = 0, swayY = 0;

addEventListener('keydown', e => {
  if (['Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (e.code === 'KeyR') reloadQueued = true;
  if (e.code === 'Digit1') weaponQueued = 'rifle';
  if (e.code === 'Digit2') weaponQueued = 'pistol';
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('mousemove', e => {
  if (document.pointerLockElement !== renderer.domElement || !running) return;
  const sens = adsDown ? 0.00125 : 0.00215;
  yaw -= e.movementX * sens;
  pitch -= e.movementY * sens;
  pitch = Math.max(-1.45, Math.min(1.45, pitch));
  swayX = Math.max(-0.06, Math.min(0.06, swayX - e.movementX * 0.00035));
  swayY = Math.max(-0.05, Math.min(0.05, swayY + e.movementY * 0.0003));
});
document.addEventListener('mousedown', e => {
  if (!running || document.pointerLockElement !== renderer.domElement) return;
  if (e.button === 0) { mouseDown = true; fireQueued = true; }
  if (e.button === 2) adsDown = true;
});
document.addEventListener('mouseup', e => {
  if (e.button === 0) mouseDown = false;
  if (e.button === 2) adsDown = false;
});

function currentInput() {
  const w = Sim.WEAPONS[state.player.weapon];
  const input = {
    forward: !!keys.KeyW, back: !!keys.KeyS, left: !!keys.KeyA, right: !!keys.KeyD,
    sprint: !!(keys.ShiftLeft || keys.ShiftRight),
    jump: !!keys.Space,
    fire: w.auto ? mouseDown : fireQueued,
    ads: adsDown,
    reload: reloadQueued,
    weapon: weaponQueued,
    yaw, pitch,
  };
  fireQueued = false; reloadQueued = false; weaponQueued = null;
  return input;
}

// ---------------------------------------------------------------- game flow
function lockPointer() {
  try {
    const p = renderer.domElement.requestPointerLock({ unadjustedMovement: true });
    if (p && p.catch) p.catch(() => { try { renderer.domElement.requestPointerLock(); } catch (_) {} });
  } catch (_) {
    try { renderer.domElement.requestPointerLock(); } catch (_) {}
  }
}
// If pointer lock is refused (e.g. Chrome's relock cooldown after Esc),
// fall back to the pause screen instead of leaving the player stuck.
document.addEventListener('pointerlockerror', () => {
  if (started && state.phase !== 'dead') {
    running = false;
    $('pauseScreen').classList.remove('hidden');
  }
});
renderer.domElement.addEventListener('click', () => {
  if (started && running && document.pointerLockElement !== renderer.domElement) lockPointer();
});
function resetGame() {
  state = Sim.createGame(SEED);
  recordedInputs = [];
  yaw = 0; pitch = 0;
  for (const [, m] of enemyMeshes) scene.remove(m);
  for (const [, m] of boltMeshes) scene.remove(m);
  for (const [, m] of pickupMeshes) scene.remove(m);
  enemyMeshes.clear(); boltMeshes.clear(); pickupMeshes.clear();
  $('killfeed').innerHTML = '';
  showBanner('WAVE 1', '入侵信号接近中');
}
function startGame() {
  AudioSys.ensure();
  AudioSys.SFX.uiClick();
  if (!started) { started = true; resetGame(); }
  running = true;
  $('startScreen').classList.add('hidden');
  $('pauseScreen').classList.add('hidden');
  $('deathScreen').classList.add('hidden');
  $('hud').classList.remove('hidden');
  lockPointer();
}
$('startBtn').addEventListener('click', startGame);
$('resumeBtn').addEventListener('click', startGame);
const restart = () => { started = true; resetGame(); running = true; startGame(); };
$('restartBtn1').addEventListener('click', restart);
$('restartBtn2').addEventListener('click', restart);
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement !== renderer.domElement && running && state.phase !== 'dead') {
    running = false;
    $('pauseScreen').classList.remove('hidden');
  }
});

// ---------------------------------------------------------------- HUD helpers
let bannerUntil = 0, hitmarkUntil = 0, damageFlash = 0;
function showBanner(big, small) {
  $('bannerBig').textContent = big;
  $('bannerSmall').textContent = small;
  $('banner').style.opacity = 1;
  bannerUntil = performance.now() + 2600;
}
function addKillfeed(text) {
  const div = document.createElement('div');
  div.textContent = text;
  $('killfeed').prepend(div);
  while ($('killfeed').children.length > 5) $('killfeed').lastChild.remove();
  setTimeout(() => { div.style.opacity = 0.35; }, 2600);
  setTimeout(() => div.remove(), 4200);
}
const KIND_NAME = { drone: '巡逻无人机', stinger: '毒刺突袭者', brute: '重装堡垒' };

let recoil = 0, flashUntil = 0, shake = 0, landDip = 0, switchDip = 0;
function processEvents() {
  for (const ev of state.events) {
    switch (ev.type) {
      case 'shot': {
        recoil = Math.min(1, recoil + (ev.weapon === 'rifle' ? 0.55 : 0.8));
        pitch = Math.min(1.45, pitch + (ev.weapon === 'rifle' ? 0.0038 : 0.007));
        flashUntil = performance.now() + 45;
        muzzleFlash.rotation.z = Math.random() * Math.PI;
        const s = 0.8 + Math.random() * 0.55;
        muzzleFlash.scale.set(s, s, 1);
        const model = state.player.weapon === 'rifle' ? rifleModel : pistolModel;
        const muzzleWorld = model.userData.muzzle.clone().applyMatrix4(model.matrixWorld);
        muzzleLight.position.copy(muzzleWorld);
        muzzleLight.intensity = 26;
        spawnTracer(muzzleWorld, new THREE.Vector3(ev.x, ev.y, ev.z));
        if (ev.hitWall) spawnParticles(ev.x, ev.y, ev.z, 7, 0xffc46b, 2.2, 0.35, -7, 0.6);
        ejectShell();
        if (ev.weapon === 'rifle') AudioSys.SFX.shootRifle(); else AudioSys.SFX.shootPistol();
        break;
      }
      case 'emptyClick': AudioSys.SFX.emptyClick(); break;
      case 'reloadStart': AudioSys.SFX.reloadStart(); break;
      case 'reloadDone': AudioSys.SFX.reloadDone(); break;
      case 'weaponSwitch':
        switchDip = 1;
        rifleModel.visible = ev.weapon === 'rifle';
        pistolModel.visible = ev.weapon === 'pistol';
        AudioSys.SFX.uiClick();
        break;
      case 'hitEnemy': {
        const hm = $('hitmarker');
        hm.className = ev.crit ? 'crit' : '';
        hm.style.opacity = 1;
        hitmarkUntil = performance.now() + 130;
        AudioSys.SFX.hit(ev.crit);
        spawnParticles(ev.x, ev.cy, ev.z, ev.crit ? 16 : 9, ev.crit ? 0xffd257 : 0xff7a4d, 3, 0.4, -5, 1);
        break;
      }
      case 'kill': {
        const t = Sim.ENEMY_TYPES[ev.kind];
        spawnParticles(ev.x, ev.cy, ev.z, 46, 0xff8a3c, 4.6, 0.8, -6, 1.8);
        spawnParticles(ev.x, ev.cy, ev.z, 22, 0x9fe8ff, 3.2, 0.6, -3, 1.2);
        spawnShockwave(ev.x, ev.cy, ev.z, 0xffa040);
        AudioSys.SFX.kill();
        addKillfeed(`${ev.crit ? '弱点击破 · ' : ''}击毁 ${KIND_NAME[ev.kind]} +${t.score + (ev.crit ? 50 : 0)}`);
        break;
      }
      case 'playerHurt':
        damageFlash = Math.min(1, damageFlash + 0.55);
        shake = Math.min(1, shake + 0.5);
        AudioSys.SFX.hurt();
        break;
      case 'enemyShoot': AudioSys.SFX.enemyShoot(); break;
      case 'spawn': spawnParticles(ev.x, 1.6, ev.z, 18, 0xff4747, 2.4, 0.55, -1, 0.4); break;
      case 'pickup':
        AudioSys.SFX.pickup();
        addKillfeed(ev.kind === 'health' ? '+ 生命补给' : ev.kind === 'armor' ? '+ 护甲补给' : '+ 弹药补给');
        break;
      case 'waveStart':
        if (started && ev.wave > 1) { showBanner(`WAVE ${ev.wave}`, '新一波入侵信号'); AudioSys.SFX.waveStart(); }
        break;
      case 'waveClear':
        showBanner('区域肃清', `第 ${ev.wave} 波完成 · 奖励 +250 · 护甲补充`);
        AudioSys.SFX.waveClear();
        break;
      case 'land': landDip = 1; AudioSys.SFX.land(); break;
      case 'playerDead': {
        AudioSys.SFX.death();
        running = false;
        document.exitPointerLock && document.exitPointerLock();
        const replay = Sim.replay(SEED, recordedInputs);
        $('finalScore').textContent = state.score;
        $('finalWave').textContent = state.wave;
        $('finalKills').textContent = state.kills;
        $('finalAcc').textContent = state.shots ? Math.round(state.hits / state.shots * 100) + '%' : '0%';
        $('finalHash').textContent = replay.hash;
        $('finalSeed').textContent = SEED;
        $('hud').classList.add('hidden');
        $('deathScreen').classList.remove('hidden');
        break;
      }
    }
  }
}

// ---------------------------------------------------------------- minimap
const mm = $('minimap').getContext('2d');
function drawMinimap() {
  const S = 150, scale = S / (Sim.ARENA * 2 + 4);
  const px = x => S / 2 + x * scale, pz = z => S / 2 + z * scale;
  mm.fillStyle = 'rgba(7,16,28,.92)'; mm.fillRect(0, 0, S, S);
  mm.fillStyle = 'rgba(87,150,200,.5)';
  for (const o of Sim.OBSTACLES) mm.fillRect(px(o.x - o.w / 2), pz(o.z - o.d / 2), o.w * scale, o.d * scale);
  mm.strokeStyle = 'rgba(87,215,255,.6)'; mm.strokeRect(px(-Sim.ARENA), pz(-Sim.ARENA), Sim.ARENA * 2 * scale, Sim.ARENA * 2 * scale);
  for (const pk of state.pickups) {
    mm.fillStyle = pk.kind === 'health' ? '#2aff7a' : pk.kind === 'armor' ? '#33bbff' : '#ffa02a';
    mm.beginPath(); mm.arc(px(pk.x), pz(pk.z), 2.6, 0, 7); mm.fill();
  }
  for (const e of state.enemies) {
    mm.fillStyle = e.kind === 'brute' ? '#ff2222' : '#ff7a4d';
    mm.beginPath(); mm.arc(px(e.x), pz(e.z), e.kind === 'brute' ? 4 : 3, 0, 7); mm.fill();
  }
  const p = state.player;
  mm.save();
  mm.translate(px(p.x), pz(p.z));
  mm.rotate(-p.yaw);
  mm.fillStyle = '#fff';
  mm.beginPath(); mm.moveTo(0, -6); mm.lineTo(4, 4); mm.lineTo(-4, 4); mm.closePath(); mm.fill();
  mm.restore();
}

// ---------------------------------------------------------------- main loop
const clock = new THREE.Clock();
let accumulator = 0, bobPhase = 0, stepTimer = 0, fpsEma = 60, minimapTimer = 0;
let qualityChecked = false, elapsed = 0;

function syncMeshes(dt, now) {
  const p = state.player;
  // enemies
  const seen = new Set();
  for (const e of state.enemies) {
    seen.add(e.id);
    let mesh = enemyMeshes.get(e.id);
    if (!mesh) { mesh = buildEnemy(e.kind); enemyMeshes.set(e.id, mesh); scene.add(mesh); }
    const t = Sim.ENEMY_TYPES[e.kind];
    mesh.position.set(e.x, t.cy + Math.sin(now * 2.6 + e.phase) * 0.09, e.z);
    mesh.lookAt(p.x, mesh.position.y, p.z);
    mesh.rotateY(Math.PI); // models are built facing -Z; Object3D.lookAt points +Z at the target
    if (mesh.userData.spin) mesh.userData.spin.rotation.z += dt * 9;
    const flash = e.flash > 0;
    mesh.userData.bodyMat.emissive.setHex(flash ? 0xff5522 : 0x000000);
    mesh.userData.bodyMat.emissiveIntensity = flash ? 1.4 : 0;
    const frac = Math.max(0, e.hp / e.maxHp);
    mesh.userData.barFg.scale.x = frac;
    mesh.userData.barFg.position.x = -(1 - frac) * 0.43;
    mesh.userData.barFg.material.color.setHSL(frac * 0.33, 0.95, 0.55);
    // barGroup is a child of a rotated group; counter-rotate in world space
    const parentQ = new THREE.Quaternion();
    mesh.getWorldQuaternion(parentQ);
    mesh.userData.barGroup.quaternion.copy(parentQ.invert().multiply(camera.quaternion));
  }
  for (const [id, mesh] of enemyMeshes) {
    if (!seen.has(id)) { scene.remove(mesh); enemyMeshes.delete(id); }
  }
  // bolts
  const seenBolts = new Set();
  for (const b of state.bolts) {
    seenBolts.add(b.id);
    let mesh = boltMeshes.get(b.id);
    if (!mesh) {
      mesh = new THREE.Group();
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), M.redGlow);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff4040, transparent: true, opacity: 0.9, depthWrite: false }));
      glow.scale.set(0.85, 0.85, 1);
      mesh.add(core, glow);
      boltMeshes.set(b.id, mesh); scene.add(mesh);
    }
    mesh.position.set(b.x, b.y, b.z);
    if (Math.random() < 0.7) spawnParticles(b.x, b.y, b.z, 1, 0xff5544, 0.25, 0.28, 0, 0);
  }
  for (const [id, mesh] of boltMeshes) {
    if (!seenBolts.has(id)) { scene.remove(mesh); boltMeshes.delete(id); }
  }
  // pickups
  const seenPickups = new Set();
  for (const pk of state.pickups) {
    seenPickups.add(pk.id);
    let mesh = pickupMeshes.get(pk.id);
    if (!mesh) { mesh = buildPickup(pk.kind); pickupMeshes.set(pk.id, mesh); scene.add(mesh); }
    mesh.position.set(pk.x, 0.65 + Math.sin(now * 3 + pk.id) * 0.12, pk.z);
    mesh.rotation.y += dt * 2.4;
  }
  for (const [id, mesh] of pickupMeshes) {
    if (!seenPickups.has(id)) { scene.remove(mesh); pickupMeshes.delete(id); }
  }
}

function updateHUD(now) {
  const p = state.player;
  $('hpNum').textContent = Math.ceil(p.hp);
  $('armorNum').textContent = Math.floor(p.armor);
  const hpFill = $('hpFill');
  hpFill.style.width = Math.max(0, p.hp) + '%';
  hpFill.className = p.hp <= 30 ? 'low' : '';
  $('armorFill').style.width = (p.armor / 50 * 100) + '%';
  const ammo = p.ammo[p.weapon];
  $('weaponName').textContent = Sim.WEAPONS[p.weapon].name + (p.weapon === 'rifle' ? ' · 全自动' : ' · 半自动');
  $('ammo').innerHTML = `${ammo.mag} <small>/ ${ammo.reserve}</small>`;
  $('ammo').className = ammo.mag <= 6 ? 'low' : '';
  $('reloadTip').textContent = p.reload > 0 ? '换弹中…'
    : ammo.mag === 0 ? '按 R 换弹'
    : (p.sprinting && p.moving) ? '疾跑中无法射击' : '';
  $('waveNum').textContent = state.wave;
  $('enemiesLeft').textContent = state.enemies.length + state.spawnQueue.length;
  $('scoreNum').textContent = state.score;
  const spreadGap = p.ads ? 3 : p.sprinting ? 20 : p.moving ? 13 : 8;
  $('crosshair').style.setProperty('--gap', spreadGap + 'px');
  $('crosshair').style.opacity = p.ads ? 0.35 : 1;
  if (now > bannerUntil) $('banner').style.opacity = 0;
  if (now > hitmarkUntil) $('hitmarker').style.opacity = 0;
  damageFlash = Math.max(0, damageFlash - 0.02);
  const lowHp = p.hp <= 30 && state.phase !== 'dead' ? 0.35 + Math.sin(now * 0.008) * 0.15 : 0;
  $('damageFlash').style.opacity = Math.max(damageFlash, lowHp);
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  const now = performance.now();
  elapsed += dt;
  fpsEma = fpsEma * 0.95 + (1 / Math.max(dt, 1e-4)) * 0.05;
  if (!qualityChecked && elapsed > 6) {
    qualityChecked = true;
    if (fpsEma < 42) renderer.setPixelRatio(1); // auto quality drop keeps it playable
  }
  $('fpsTag').firstChild.textContent = `${Math.round(fpsEma)} FPS · 种子 `;

  // ambient animation always runs (menu backdrop too)
  window.__rings[0].rotation.z += dt * 0.5;
  window.__rings[1].rotation.z -= dt * 0.34;
  window.__core.material.emissiveIntensity = 2.1 + Math.sin(elapsed * 2.4) * 0.7;
  reactorLight.intensity = 62 + Math.sin(elapsed * 2.4) * 16;
  window.__dust.rotation.y += dt * 0.008;

  if (!started) {
    // slow orbit backdrop behind the start screen
    const t = elapsed * 0.07;
    camera.position.set(Math.sin(t) * 17, 6.5 + Math.sin(elapsed * 0.23) * 1.4, Math.cos(t) * 17);
    camera.lookAt(0, 1.6, 0);
    weaponRig.visible = false;
    syncMeshes(dt, elapsed);
    updateParticles(dt);
    renderer.render(scene, camera);
    return;
  }
  weaponRig.visible = true;

  if (running && state.phase !== 'dead') {
    accumulator += dt;
    let steps = 0;
    while (accumulator >= Sim.TICK && steps < 5) {
      const input = currentInput();
      recordedInputs.push(input);
      Sim.step(state, input);
      processEvents();
      accumulator -= Sim.TICK;
      steps++;
    }
    if (steps === 5) accumulator = 0;
  }

  const p = state.player;
  // camera
  const speedFactor = p.sprinting ? 1.5 : 1;
  if (p.moving && p.y === 0 && running) {
    bobPhase += dt * (p.sprinting ? 11.5 : 8.6);
    stepTimer -= dt;
    if (stepTimer <= 0) { stepTimer = p.sprinting ? 0.3 : 0.42; AudioSys.SFX.step(p.sprinting); }
  }
  landDip = Math.max(0, landDip - dt * 5);
  shake = Math.max(0, shake - dt * 3.2);
  const bobY = p.moving && p.y === 0 ? Math.abs(Math.sin(bobPhase)) * 0.045 : 0;
  camera.position.set(
    p.x + (Math.random() - 0.5) * shake * 0.05,
    Sim.EYE + p.y + bobY - landDip * 0.09 + (Math.random() - 0.5) * shake * 0.05,
    p.z,
  );
  camera.rotation.order = 'YXZ';
  camera.rotation.y = p.yaw;
  camera.rotation.x = p.pitch;
  camera.rotation.z = (keys.KeyA ? 0.012 : 0) + (keys.KeyD ? -0.012 : 0);
  const targetFov = p.ads ? 54 : p.sprinting && p.moving ? 82 : 75;
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 11);
    camera.updateProjectionMatrix();
  }

  // weapon rig pose
  recoil = Math.max(0, recoil - dt * 7.5);
  switchDip = Math.max(0, switchDip - dt * 3.4);
  swayX *= Math.pow(0.0018, dt); swayY *= Math.pow(0.0018, dt);
  const adsT = p.ads ? 1 : 0;
  weaponRig.userData.adsBlend = ((weaponRig.userData.adsBlend || 0) + (adsT - (weaponRig.userData.adsBlend || 0)) * Math.min(1, dt * 13));
  const ab = weaponRig.userData.adsBlend;
  const hip = { x: 0.27, y: -0.255, z: -0.52 };
  const ads = { x: 0, y: -0.163, z: -0.38 };
  const bobX = p.moving ? Math.sin(bobPhase) * 0.012 * (1 - ab) : 0;
  const bobW = p.moving ? Math.abs(Math.cos(bobPhase)) * 0.014 * (1 - ab) : 0;
  const sprintPose = p.sprinting && p.moving ? 1 : 0;
  weaponRig.userData.sprintBlend = ((weaponRig.userData.sprintBlend || 0) + (sprintPose - (weaponRig.userData.sprintBlend || 0)) * Math.min(1, dt * 8));
  const sb = weaponRig.userData.sprintBlend;
  weaponRig.position.set(
    hip.x + (ads.x - hip.x) * ab + bobX + swayX,
    hip.y + (ads.y - hip.y) * ab - bobW + swayY - switchDip * 0.16 - sb * 0.05,
    hip.z + (ads.z - hip.z) * ab + recoil * 0.045,
  );
  weaponRig.rotation.set(
    recoil * 0.055 + sb * 0.32 + switchDip * 0.5,
    sb * 0.55 + swayX * 1.6,
    sb * 0.18 + swayY * 1.2,
  );
  // reload animation: mag drops out and back in, weapon tilts
  const model = p.weapon === 'rifle' ? rifleModel : pistolModel;
  if (p.reload > 0) {
    const total = Sim.WEAPONS[p.weapon].reloadTicks;
    const prog = 1 - p.reload / total;
    const magDrop = prog < 0.35 ? prog / 0.35 : prog > 0.72 ? Math.max(0, 1 - (prog - 0.72) / 0.28) : 1;
    model.userData.mag.position.y = (p.weapon === 'rifle' ? -0.15 : -0.12) - magDrop * 0.17;
    weaponRig.rotation.z += Math.sin(prog * Math.PI) * 0.38;
    weaponRig.rotation.x += Math.sin(prog * Math.PI) * 0.22;
  } else {
    model.userData.mag.position.y = p.weapon === 'rifle' ? -0.15 : -0.12;
  }
  // muzzle flash follows the active muzzle
  const muzzleLocal = model.userData.muzzle;
  muzzleFlash.position.copy(muzzleLocal).add(new THREE.Vector3(0, 0, -0.06));
  muzzleFlash.visible = now < flashUntil;
  muzzleLight.intensity = Math.max(0, muzzleLight.intensity - dt * 340);

  syncMeshes(dt, elapsed);
  updateParticles(dt);
  for (let i = tracers.length - 1; i >= 0; i--) {
    tracers[i].life -= dt;
    tracers[i].line.material.opacity = Math.max(0, tracers[i].life / 0.07) * 0.85;
    if (tracers[i].life <= 0) { scene.remove(tracers[i].line); tracers.splice(i, 1); }
  }
  for (let i = shells.length - 1; i >= 0; i--) {
    const s = shells[i];
    s.life -= dt;
    s.v.y -= 9.5 * dt;
    s.m.position.addScaledVector(s.v, dt);
    s.m.rotation.x += s.spin * dt; s.m.rotation.z += s.spin * 0.7 * dt;
    if (s.m.position.y < 0.02) { s.m.position.y = 0.02; s.v.y *= -0.35; s.v.x *= 0.6; s.v.z *= 0.6; }
    if (s.life <= 0) { scene.remove(s.m); shells.splice(i, 1); }
  }
  for (let i = shockwaves.length - 1; i >= 0; i--) {
    const s = shockwaves[i];
    s.life -= dt;
    const k = 1 - Math.max(0, s.life / 0.42);
    s.ring.scale.setScalar(1 + k * 5.2);
    s.ring.material.opacity = (1 - k) * 0.85;
    if (s.life <= 0) { scene.remove(s.ring); shockwaves.splice(i, 1); }
  }

  updateHUD(now);
  minimapTimer -= dt;
  if (minimapTimer <= 0) { minimapTimer = 0.1; drawMinimap(); }
  renderer.render(scene, camera);
}
animate();
window.__gameReady = true;

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
