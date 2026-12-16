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

let difficulty = localStorage.getItem('nb-difficulty') || 'normal';
let state = Sim.createGame(SEED, difficulty);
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
renderer.toneMappingExposure = 1.12;
renderer.domElement.className = 'webgl';
$('game').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8ec7ee);
scene.fog = new THREE.FogExp2(0xd7e9f5, 0.0055);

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
  // sun-bleached concrete slabs
  g.fillStyle = '#b7a98f'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 5200; i++) {
    const v = Math.random();
    g.fillStyle = v < 0.5 ? `rgba(90,78,58,${Math.random() * 0.13})` : `rgba(255,250,235,${Math.random() * 0.12})`;
    g.fillRect(Math.random() * s, Math.random() * s, 2.4, 2.4);
  }
  for (let i = 0; i < 7; i++) { // stains
    const x = Math.random() * s, y = Math.random() * s, r = 26 + Math.random() * 70;
    const grad = g.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(0, 'rgba(96,82,60,.16)'); grad.addColorStop(1, 'rgba(96,82,60,0)');
    g.fillStyle = grad; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  g.strokeStyle = 'rgba(84,72,54,.75)'; g.lineWidth = 5;
  g.strokeRect(2, 2, s - 4, s - 4);
  g.strokeStyle = 'rgba(84,72,54,.4)'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(s / 2, 0); g.lineTo(s / 2, s); g.moveTo(0, s / 2); g.lineTo(s, s / 2); g.stroke();
  g.strokeStyle = 'rgba(70,60,44,.35)'; g.lineWidth = 1.4; // cracks
  for (let i = 0; i < 5; i++) {
    let x = Math.random() * s, y = Math.random() * s;
    g.beginPath(); g.moveTo(x, y);
    for (let j = 0; j < 6; j++) { x += (Math.random() - 0.5) * 70; y += (Math.random() - 0.5) * 70; g.lineTo(x, y); }
    g.stroke();
  }
}, 9);
function facadeTexture(base, band, repeat) {
  return canvasTexture(512, (g, s) => {
    g.fillStyle = base; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 3600; i++) {
      g.fillStyle = Math.random() < 0.5 ? `rgba(110,88,58,${Math.random() * 0.1})` : `rgba(255,252,240,${Math.random() * 0.1})`;
      g.fillRect(Math.random() * s, Math.random() * s, 2.4, 2.4);
    }
    g.fillStyle = band; g.fillRect(0, 0, s, 26); g.fillRect(0, s - 64, s, 64);
    g.fillStyle = 'rgba(70,54,36,.55)'; g.fillRect(0, s - 70, s, 6);
    // windows with white frames and sills
    for (let row = 0; row < 2; row++) for (let col = 0; col < 4; col++) {
      const x = 34 + col * 122, y = 62 + row * 176, w = 78, h = 118;
      g.fillStyle = '#f2ead8'; g.fillRect(x - 6, y - 6, w + 12, h + 12);
      const grad = g.createLinearGradient(x, y, x + w, y + h);
      grad.addColorStop(0, '#5d7d94'); grad.addColorStop(0.45, '#33475c'); grad.addColorStop(1, '#49657c');
      g.fillStyle = grad; g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(255,255,255,.35)';
      g.beginPath(); g.moveTo(x + 8, y + h); g.lineTo(x + 38, y); g.lineTo(x + 56, y); g.lineTo(x + 26, y + h); g.fill();
      g.strokeStyle = '#e8dfca'; g.lineWidth = 5;
      g.beginPath(); g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y + h); g.stroke();
      g.beginPath(); g.moveTo(x, y + h / 2); g.lineTo(x + w, y + h / 2); g.stroke();
      g.fillStyle = '#c9b48c'; g.fillRect(x - 10, y + h + 6, w + 20, 10);
    }
    const grime = g.createLinearGradient(0, s - 150, 0, s);
    grime.addColorStop(0, 'rgba(90,72,48,0)'); grime.addColorStop(1, 'rgba(90,72,48,.28)');
    g.fillStyle = grime; g.fillRect(0, s - 150, s, 150);
  }, repeat);
}
const wallTex = facadeTexture('#dec9a2', '#a8552f', 5);
const buildingTex = facadeTexture('#d3bd96', '#7d6a4a', 2);
const crateTex = canvasTexture(256, (g, s) => {
  // wooden military crate: planks, battens, stencil
  const plankH = s / 5;
  for (let i = 0; i < 5; i++) {
    g.fillStyle = ['#c08a4e', '#b57f45', '#c99355', '#ad7740', '#bd874b'][i];
    g.fillRect(0, i * plankH, s, plankH);
    g.strokeStyle = 'rgba(90,54,22,.35)'; g.lineWidth = 1.2;
    for (let j = 0; j < 7; j++) {
      const y = i * plankH + 5 + Math.random() * (plankH - 10);
      g.beginPath(); g.moveTo(0, y);
      g.bezierCurveTo(s * 0.3, y + (Math.random() - 0.5) * 5, s * 0.7, y + (Math.random() - 0.5) * 5, s, y);
      g.stroke();
    }
    g.fillStyle = 'rgba(70,42,18,.8)'; g.fillRect(0, i * plankH - 1.5, s, 3);
  }
  g.fillStyle = '#8a5a2e';
  g.fillRect(0, 0, s, 26); g.fillRect(0, s - 26, s, 26); g.fillRect(0, 0, 26, s); g.fillRect(s - 26, 0, 26, s);
  g.save(); g.translate(s / 2, s / 2); g.rotate(Math.atan2(s - 52, s - 52));
  g.fillRect(-s * 0.62, -13, s * 1.24, 26); g.restore();
  g.strokeStyle = 'rgba(60,36,14,.85)'; g.lineWidth = 3; g.strokeRect(2, 2, s - 4, s - 4);
  g.fillStyle = 'rgba(46,58,38,.88)'; g.font = 'bold 34px monospace';
  g.fillText('NB-07', 40, 76);
  g.font = 'bold 20px monospace'; g.fillText('AMMO ↑', 40, s - 40);
  g.fillStyle = '#5e3c1a';
  [[13, 13], [s - 13, 13], [13, s - 13], [s - 13, s - 13]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); });
});
const coverTex = canvasTexture(256, (g, s) => {
  g.fillStyle = '#bdbfb2'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 2400; i++) {
    g.fillStyle = Math.random() < 0.5 ? `rgba(88,90,80,${Math.random() * 0.16})` : `rgba(255,255,248,${Math.random() * 0.13})`;
    g.fillRect(Math.random() * s, Math.random() * s, 2.4, 2.4);
  }
  g.strokeStyle = 'rgba(92,94,84,.6)'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(0, s / 2); g.lineTo(s, s / 2); g.stroke();
  const grime = g.createLinearGradient(0, s - 70, 0, s);
  grime.addColorStop(0, 'rgba(96,88,66,0)'); grime.addColorStop(1, 'rgba(96,88,66,.35)');
  g.fillStyle = grime; g.fillRect(0, s - 70, s, 70);
}, 2);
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
  floor: new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.94, metalness: 0.0 }),
  wall: new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.92, metalness: 0.0 }),
  pillar: new THREE.MeshStandardMaterial({ map: coverTex, color: 0xd8d2c2, roughness: 0.9, metalness: 0.0 }),
  reactor: new THREE.MeshStandardMaterial({ map: buildingTex, roughness: 0.92, metalness: 0.0 }),
  cover: new THREE.MeshStandardMaterial({ map: coverTex, roughness: 0.92, metalness: 0.0 }),
  crate: new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.88, metalness: 0.0 }),
  darkMetal: new THREE.MeshStandardMaterial({ color: 0x565e66, roughness: 0.5, metalness: 0.65 }),
  gunMetal: new THREE.MeshStandardMaterial({ color: 0x4b525a, roughness: 0.42, metalness: 0.7 }),
  gunAccent: new THREE.MeshStandardMaterial({ color: 0x0b2c3d, emissive: 0x19b8e6, emissiveIntensity: 1.6, roughness: 0.4 }),
  glove: new THREE.MeshStandardMaterial({ color: 0xb08a5c, roughness: 0.95, metalness: 0.0 }),
  sleeve: new THREE.MeshStandardMaterial({ color: 0x66704c, roughness: 0.97 }),
  cyanGlow: new THREE.MeshStandardMaterial({ color: 0x06222e, emissive: 0x2fd4ff, emissiveIntensity: 2.4 }),
  orangeGlow: new THREE.MeshStandardMaterial({ color: 0x2e1606, emissive: 0xff8a2a, emissiveIntensity: 2.2 }),
  redGlow: new THREE.MeshStandardMaterial({ color: 0x2e0606, emissive: 0xff2a2a, emissiveIntensity: 2.6 }),
  gunBlack: new THREE.MeshStandardMaterial({ color: 0x414852, roughness: 0.46, metalness: 0.72 }),
  gunTan: new THREE.MeshStandardMaterial({ color: 0xc7ab7c, roughness: 0.78, metalness: 0.08 }),
  gloveDark: new THREE.MeshStandardMaterial({ color: 0x4c4438, roughness: 0.96 }),
  wood: new THREE.MeshStandardMaterial({ map: crateTex, color: 0xd8b088, roughness: 0.85 }),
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
scene.add(new THREE.HemisphereLight(0xd6ecff, 0xa08a68, 1.6));
const sun = new THREE.DirectionalLight(0xfff1d6, 3.1);
sun.position.set(24, 36, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -30; sun.shadow.camera.right = 30;
sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -30;
sun.shadow.bias = -0.0004;
scene.add(sun);
scene.add(new THREE.AmbientLight(0xffffff, 0.35));
const reactorLight = new THREE.PointLight(0xfff4e0, 26, 30, 1.8);
reactorLight.position.set(0, 4.6, 0);
scene.add(reactorLight);

// ---------------------------------------------------------------- arena
const arena = new THREE.Group(); scene.add(arena);
{
  // sky dome with painted gradient + clouds
  const skyTex = canvasTexture(512, (g, s) => {
    const grad = g.createLinearGradient(0, 0, 0, s);
    grad.addColorStop(0, '#3f8fd2'); grad.addColorStop(0.45, '#7db9e8');
    grad.addColorStop(0.75, '#c4e2f4'); grad.addColorStop(1, '#eef6fb');
    g.fillStyle = grad; g.fillRect(0, 0, s, s);
    g.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 26; i++) {
      const x = Math.random() * s, y = s * 0.12 + Math.random() * s * 0.42;
      for (let j = 0; j < 5; j++) {
        g.beginPath();
        g.ellipse(x + (Math.random() - 0.5) * 70, y + (Math.random() - 0.5) * 14,
          26 + Math.random() * 42, 9 + Math.random() * 10, 0, 0, 7);
        g.fill();
      }
    }
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(160, 32, 18),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }));
  arena.add(sky);
  // ground beyond the walls + distant town blocks and trees
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(320, 320),
    new THREE.MeshStandardMaterial({ color: 0xa99a7c, roughness: 1 }));
  outer.rotation.x = -Math.PI / 2; outer.position.y = -0.05; outer.receiveShadow = true;
  arena.add(outer);
  const townMats = [0xd8c49c, 0xcbb28a, 0xe2d2ae, 0xc4a87e].map(c =>
    new THREE.MeshStandardMaterial({ map: buildingTex, color: c, roughness: 0.95 }));
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2 + (i % 3) * 0.07;
    const r = 42 + (i % 5) * 7;
    const h = 9 + ((i * 37) % 13);
    const b = box(10 + (i % 4) * 3, h, 9, townMats[i % 4], Math.cos(a) * r, h / 2, Math.sin(a) * r);
    b.lookAt(0, h / 2, 0);
    arena.add(b);
    arena.add(box(10.6 + (i % 4) * 3, 0.5, 9.6,
      new THREE.MeshStandardMaterial({ color: 0x9a5a38, roughness: 0.95 }),
      Math.cos(a) * r, h + 0.25, Math.sin(a) * r));
  }
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6e4f30, roughness: 1 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x5d7d3c, roughness: 1 });
  [[-30, -28], [31, -26], [-29, 30], [30, 29], [-34, 2], [34, -3]].forEach(([x, z]) => {
    const trunk = cyl(0.22, 0.34, 3.4, trunkMat, 10);
    trunk.position.set(x, 1.7, z); arena.add(trunk);
    for (let j = 0; j < 3; j++) {
      const blob = new THREE.Mesh(new THREE.SphereGeometry(1.9 - j * 0.35, 14, 12), leafMat);
      blob.position.set(x + (j - 1) * 0.9, 4.4 + j * 0.7, z + ((j % 2) - 0.5) * 1.1);
      blob.castShadow = true; arena.add(blob);
    }
  });

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(52, 52), M.floor);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  arena.add(floor);

  const A = Sim.ARENA + 1.2, H = 7;
  const mkWall = (w, x, z, ry) => {
    const wall = box(w, H, 1.2, M.wall, x, H / 2, z);
    wall.rotation.y = ry; arena.add(wall);
    const cornice = box(w, 0.42, 1.55,
      new THREE.MeshStandardMaterial({ color: 0xa8552f, roughness: 0.9 }), x, H + 0.18, z);
    cornice.rotation.y = ry; arena.add(cornice);
  };
  mkWall(A * 2 + 1.2, 0, -A, 0); mkWall(A * 2 + 1.2, 0, A, Math.PI);
  mkWall(A * 2 + 1.2, -A, 0, Math.PI / 2); mkWall(A * 2 + 1.2, A, 0, -Math.PI / 2);

  // painted boundary + centre lines on the concrete
  const paintWhite = new THREE.MeshStandardMaterial({ color: 0xf4f0e2, roughness: 0.95 });
  const paintYellow = new THREE.MeshStandardMaterial({ color: 0xe8b81c, roughness: 0.95 });
  [[0, -21.4, 43, 0.22], [0, 21.4, 43, 0.22], [-21.4, 0, 0.22, 43], [21.4, 0, 0.22, 43]].forEach(([x, z, w, d]) => {
    arena.add(box(w, 0.03, d, paintWhite, x, 0.02, z, false));
  });
  arena.add(box(43, 0.03, 0.18, paintYellow, 0, 0.02, 0, false));
  const centreRing = new THREE.Mesh(new THREE.RingGeometry(3.4, 3.65, 48),
    new THREE.MeshStandardMaterial({ color: 0xf4f0e2, roughness: 0.95, side: THREE.DoubleSide }));
  centreRing.rotation.x = -Math.PI / 2; centreRing.position.y = 0.025; centreRing.receiveShadow = true;
  arena.add(centreRing);

  // obstacles straight from the sim, so visuals == collision
  for (const o of Sim.OBSTACLES) {
    const mat = M[o.type] || M.cover;
    arena.add(box(o.w, o.h, o.d, mat, o.x, o.h / 2, o.z));
    if (o.type === 'cover') {
      arena.add(box(o.w + 0.04, 0.09, o.d + 0.04,
        new THREE.MeshStandardMaterial({ color: 0xe8b81c, roughness: 0.9 }), o.x, o.h + 0.045, o.z, false));
    }
    if (o.type === 'crate') {
      // a second smaller crate stacked on the big corner crates
      if (o.w > 2) arena.add(box(1.4, 1.0, 1.4, M.crate, o.x - 0.25, o.h + 0.5, o.z + 0.2));
    }
    if (o.type === 'pillar') {
      arena.add(box(o.w + 0.4, 0.55, o.d + 0.4,
        new THREE.MeshStandardMaterial({ color: 0x8f8a7a, roughness: 0.95 }), o.x, 0.27, o.z));
      arena.add(box(o.w + 0.24, 0.34, o.d + 0.24,
        new THREE.MeshStandardMaterial({ color: 0xa8552f, roughness: 0.9 }), o.x, o.h + 0.17, o.z));
    }
    if (o.type === 'reactor') {
      arena.add(box(o.w + 0.3, 0.32, o.d + 0.3,
        new THREE.MeshStandardMaterial({ color: 0x9a5a38, roughness: 0.95 }), o.x, o.h + 0.16, o.z));
    }
  }
  // reactor core + rotating holo rings above the central block
  const mast = cyl(0.06, 0.09, 3.6, M.darkMetal, 10);
  mast.position.set(0, 5.2, 0); arena.add(mast);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 12), M.redGlow.clone());
  core.position.set(0, 7.1, 0); core.castShadow = false;
  arena.add(core);
  const flag = box(1.25, 0.72, 0.04,
    new THREE.MeshStandardMaterial({ color: 0xc23b2a, roughness: 0.9, side: THREE.DoubleSide }), 0.68, 6.55, 0, false);
  arena.add(flag);
  window.__core = core;
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.045, 10, 48), M.darkMetal);
  ring1.position.set(0, 5.9, 0); ring1.rotation.x = Math.PI / 2.4; arena.add(ring1);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.03, 10, 48), M.orangeGlow);
  ring2.position.set(0, 5.9, 0); ring2.rotation.x = Math.PI / 1.8; arena.add(ring2);
  window.__rings = [ring1, ring2];

  // spawn gates: glowing frames at every gate
  for (const g of Sim.SPAWN_GATES) {
    const gate = new THREE.Group();
    const post = (x) => gate.add(box(0.26, 3.4, 0.26, new THREE.MeshStandardMaterial({ color: 0x5c6647, roughness: 0.8, metalness: 0.3 }), x, 1.7, 0));
    post(-1.3); post(1.3);
    gate.add(box(2.9, 0.34, 0.3, new THREE.MeshStandardMaterial({ color: 0x5c6647, roughness: 0.8, metalness: 0.3 }), 0, 3.45, 0));
    const sandbagMat = new THREE.MeshStandardMaterial({ color: 0xa08b62, roughness: 1 });
    [-1.75, 1.75].forEach(sx => {
      for (let r = 0; r < 3; r++) for (let cIdx = 0; cIdx < 2; cIdx++) {
        const bag = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), sandbagMat);
        bag.scale.set(1.25, 0.55, 0.8);
        bag.position.set(sx + (cIdx - 0.5) * 0.55 + (r % 2) * 0.14, 0.2 + r * 0.34, 0.35);
        bag.castShadow = true; bag.receiveShadow = true;
        gate.add(bag);
      }
    });
    gate.add(box(2.4, 0.1, 0.1, M.redGlow, 0, 3.2, 0, false));
    const portal = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 3.1),
      new THREE.MeshBasicMaterial({ map: glowTex, color: 0xff3b30, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false }));
    portal.position.y = 1.65; gate.add(portal);
    gate.position.set(g.x, 0, g.z);
    gate.lookAt(0, 0, 0);
    arena.add(gate);
  }

  // jump pads
  for (const pad of Sim.JUMP_PADS) {
    const base = cyl(1.25, 1.45, 0.22, M.darkMetal, 28);
    base.position.set(pad.x, 0.11, pad.z); arena.add(base);
    const top = cyl(1.02, 1.02, 0.08, M.orangeGlow, 28);
    top.position.set(pad.x, 0.26, pad.z); top.castShadow = false; arena.add(top);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.05, 2.6, 20, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false }));
    beam.position.set(pad.x, 1.5, pad.z); arena.add(beam);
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
    color: 0xfff3d0, size: 0.04, transparent: true, opacity: 0.35, depthWrite: false,
  }));
  arena.add(dust);
  window.__dust = dust;
}

// ---------------------------------------------------------------- weapon viewmodels (code-built, with hands)
const camoTex = canvasTexture(256, (g, s) => {
  g.fillStyle = '#6a7250'; g.fillRect(0, 0, s, s);
  const cols = ['#55603e', '#7d8460', '#48523a', '#8a8a68', '#3e4a34'];
  for (let i = 0; i < 90; i++) {
    g.fillStyle = cols[i % cols.length];
    g.beginPath();
    g.ellipse(Math.random() * s, Math.random() * s, 14 + Math.random() * 34, 8 + Math.random() * 18, Math.random() * 3, 0, 7);
    g.fill();
  }
}, 2);
const camoMat = new THREE.MeshStandardMaterial({ map: camoTex, roughness: 0.97 });

// Tactical-gloved hand with segmented curled fingers. Local axes: palm at
// origin, fingers curl around the -Z side (toward the muzzle), thumb on +X.
function buildHand() {
  const hand = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.052, 16, 14), M.glove);
  palm.scale.set(0.92, 1.25, 1.35); palm.castShadow = false;
  hand.add(palm);
  const backPad = new THREE.Mesh(new THREE.SphereGeometry(0.046, 14, 12), M.gloveDark);
  backPad.scale.set(0.95, 1.1, 0.8); backPad.position.set(0, 0.018, 0.032); backPad.castShadow = false;
  hand.add(backPad);
  for (let i = 0; i < 4; i++) {
    const fx = -0.034 + i * 0.0225;
    const len = [0.052, 0.06, 0.056, 0.044][i];
    // proximal segment reaching forward-down, then fingertip curling back
    const seg1 = cyl(0.0125, 0.0115, len, M.glove, 10);
    seg1.castShadow = false;
    seg1.position.set(fx, -0.038, -0.045);
    seg1.rotation.x = 1.95;
    hand.add(seg1);
    const knuckle = new THREE.Mesh(new THREE.SphereGeometry(0.0135, 10, 8), M.gloveDark);
    knuckle.position.set(fx, -0.062, -0.066); knuckle.castShadow = false;
    hand.add(knuckle);
    const seg2 = cyl(0.011, 0.0095, len * 0.78, M.glove, 10);
    seg2.castShadow = false;
    seg2.position.set(fx, -0.072, -0.038);
    seg2.rotation.x = 0.65;
    hand.add(seg2);
  }
  const thumb = cyl(0.0135, 0.0115, 0.062, M.glove, 10);
  thumb.castShadow = false;
  thumb.position.set(0.048, -0.012, -0.038);
  thumb.rotation.set(1.5, 0, 0.85);
  hand.add(thumb);
  const cuff = cyl(0.05, 0.056, 0.055, M.gloveDark, 14);
  cuff.castShadow = false;
  cuff.position.set(0, -0.045, 0.062);
  cuff.rotation.x = 1.15;
  hand.add(cuff);
  return hand;
}
// Forearm in camo sleeve running from the wrist toward the camera corner.
function buildArm(from, to) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  const arm = new THREE.Group();
  const fore = cyl(0.052, 0.068, len, camoMat, 14);
  fore.castShadow = false;
  arm.add(fore);
  const cuff = cyl(0.058, 0.06, 0.07, M.gloveDark, 14);
  cuff.castShadow = false; cuff.position.y = len / 2 - 0.05;
  arm.add(cuff);
  arm.position.copy(from).add(to).multiplyScalar(0.5);
  arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return arm;
}

function buildRifle() {
  const g = new THREE.Group();
  const add = (mesh, x, y, z, rx = 0, ry = 0, rz = 0) => {
    mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.castShadow = false; g.add(mesh); return mesh;
  };
  // receivers
  add(box(0.062, 0.085, 0.4, M.gunBlack), 0, 0.01, -0.06);                 // upper
  add(box(0.058, 0.075, 0.3, M.gunBlack), 0, -0.055, 0.0);                 // lower
  add(box(0.066, 0.03, 0.42, M.gunBlack), 0, 0.062, -0.08);                // top rail base
  for (let i = 0; i < 9; i++) add(box(0.07, 0.016, 0.024, M.darkMetal), 0, 0.082, 0.1 - i * 0.045);
  add(box(0.004, 0.035, 0.11, M.darkMetal), 0.033, 0.018, -0.1);           // ejection port
  add(cyl(0.011, 0.011, 0.05, M.darkMetal, 10), 0.045, -0.01, -0.02, 0, 0, Math.PI / 2); // forward assist
  add(box(0.05, 0.02, 0.045, M.darkMetal), 0, 0.045, 0.16);                // charging handle
  // quad-rail handguard (tan) with rail slots
  add(box(0.066, 0.078, 0.36, M.gunTan), 0, 0.005, -0.44);
  for (let i = 0; i < 7; i++) {
    add(box(0.072, 0.018, 0.026, M.gunBlack), 0, 0.052, -0.3 - i * 0.048);
    add(box(0.072, 0.018, 0.026, M.gunBlack), 0, -0.042, -0.3 - i * 0.048);
    add(box(0.018, 0.06, 0.026, M.gunBlack), -0.04, 0.005, -0.3 - i * 0.048);
    add(box(0.018, 0.06, 0.026, M.gunBlack), 0.04, 0.005, -0.3 - i * 0.048);
  }
  add(box(0.045, 0.085, 0.05, M.gunBlack), 0, -0.085, -0.5, 0.18);         // vertical foregrip
  // barrel + muzzle brake
  add(cyl(0.0145, 0.0145, 0.24, M.gunBlack, 14), 0, 0.018, -0.72, Math.PI / 2);
  add(cyl(0.021, 0.021, 0.085, M.darkMetal, 14), 0, 0.018, -0.875, Math.PI / 2);
  for (let i = 0; i < 3; i++) add(box(0.05, 0.012, 0.016, M.gunBlack), 0, 0.04, -0.85 - i * 0.028);
  // red-dot optic with lens
  add(box(0.045, 0.03, 0.07, M.gunBlack), 0, 0.1, -0.02);
  add(cyl(0.027, 0.027, 0.075, M.gunBlack, 18), 0, 0.135, -0.02, Math.PI / 2);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.021, 18),
    new THREE.MeshStandardMaterial({ color: 0x1a2c3a, emissive: 0x2a6a8a, emissiveIntensity: 0.9, roughness: 0.15, metalness: 0.4 }));
  lens.position.set(0, 0.135, 0.019); g.add(lens);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.004, 8, 8), M.redGlow);
  dot.position.set(0, 0.135, 0.012); g.add(dot);
  add(cyl(0.013, 0.013, 0.03, M.darkMetal, 10), 0, 0.172, -0.02);          // turret
  // flip-up front sight
  add(box(0.014, 0.05, 0.014, M.gunBlack), 0, 0.085, -0.6);
  add(box(0.05, 0.014, 0.014, M.gunBlack), 0, 0.112, -0.6);
  // curved magazine (3 segments) — animated on reload
  const mag = new THREE.Group();
  const magSeg = (y, z, rx) => {
    const m = box(0.042, 0.11, 0.07, M.gunBlack, 0, y, z); m.rotation.x = rx; mag.add(m);
  };
  magSeg(-0.05, 0, 0.1); magSeg(-0.14, -0.018, 0.24); magSeg(-0.225, -0.05, 0.4);
  const magBase = box(0.048, 0.028, 0.082, M.gunTan, 0, -0.278, -0.072); magBase.rotation.x = 0.45; mag.add(magBase);
  mag.position.set(0, -0.075, -0.13);
  g.add(mag);
  // pistol grip + trigger guard
  add(box(0.045, 0.125, 0.062, M.gunTan), 0, -0.135, 0.085, 0.38);
  add(box(0.02, 0.045, 0.1, M.gunBlack), 0, -0.1, -0.015);
  // collapsible stock
  add(cyl(0.02, 0.02, 0.14, M.darkMetal, 12), 0, 0.005, 0.22, Math.PI / 2);
  add(box(0.052, 0.095, 0.19, M.gunTan), 0, -0.012, 0.35, 0.06);
  add(box(0.056, 0.13, 0.03, M.gloveDark), 0, -0.02, 0.45, 0.06);          // buttpad
  // hands: right on pistol grip, left wrapping handguard/foregrip
  const rightHand = buildHand();
  rightHand.position.set(0.012, -0.145, 0.1); rightHand.rotation.set(0.5, 0, -0.15);
  g.add(rightHand);
  const leftHand = buildHand();
  leftHand.position.set(-0.028, -0.075, -0.48); leftHand.rotation.set(0.35, 0.5, 0.9);
  leftHand.scale.x = -1;
  g.add(leftHand);
  g.add(buildArm(new THREE.Vector3(0.03, -0.19, 0.17), new THREE.Vector3(0.24, -0.46, 0.52)));
  g.add(buildArm(new THREE.Vector3(-0.07, -0.13, -0.42), new THREE.Vector3(-0.3, -0.48, 0.34)));
  g.userData = { mag, muzzle: new THREE.Vector3(0, 0.018, -0.95) };
  return g;
}

function buildPistol() {
  const g = new THREE.Group();
  const add = (mesh, x, y, z, rx = 0, ry = 0, rz = 0) => {
    mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.castShadow = false; g.add(mesh); return mesh;
  };
  add(box(0.042, 0.058, 0.26, M.gunBlack), 0, 0.025, -0.08);               // slide
  for (let i = 0; i < 5; i++) add(box(0.046, 0.04, 0.012, M.darkMetal), 0, 0.025, 0.015 - i * 0.02); // serrations
  add(box(0.04, 0.04, 0.22, M.gunTan), 0, -0.022, -0.07);                  // frame
  add(box(0.036, 0.03, 0.05, M.gunBlack), 0, -0.055, -0.16);               // rail light
  const mag = add(box(0.04, 0.15, 0.062, M.gunTan), 0, -0.125, 0.028, 0.2); // grip/mag
  add(box(0.044, 0.024, 0.07, M.gunBlack), 0, -0.198, 0.045, 0.2);
  add(box(0.01, 0.03, 0.01, M.darkMetal), 0, 0.068, -0.2);
  add(box(0.034, 0.026, 0.016, M.darkMetal), 0, 0.062, 0.035);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.004, 8, 8), M.redGlow);
  dot.position.set(0, 0.07, -0.2); g.add(dot);
  const rightHand = buildHand();
  rightHand.position.set(0.01, -0.135, 0.045); rightHand.rotation.set(0.42, 0, -0.12);
  g.add(rightHand);
  const leftHand = buildHand();
  leftHand.position.set(-0.035, -0.155, 0.03); leftHand.rotation.set(0.5, 0.4, 0.7);
  leftHand.scale.x = -1;
  g.add(leftHand);
  g.add(buildArm(new THREE.Vector3(0.03, -0.18, 0.11), new THREE.Vector3(0.22, -0.44, 0.46)));
  g.add(buildArm(new THREE.Vector3(-0.06, -0.19, 0.08), new THREE.Vector3(-0.26, -0.46, 0.42)));
  g.userData = { mag, muzzle: new THREE.Vector3(0, 0.03, -0.24) };
  return g;
}

function buildShotgun() {
  const g = new THREE.Group();
  const add = (mesh, x, y, z, rx = 0, ry = 0, rz = 0) => {
    mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.castShadow = false; g.add(mesh); return mesh;
  };
  add(box(0.066, 0.1, 0.42, M.gunBlack), 0, 0, -0.02);                     // receiver
  add(box(0.05, 0.025, 0.3, M.darkMetal), 0, 0.06, -0.04);                 // top rail
  add(cyl(0.024, 0.024, 0.5, M.gunBlack, 16), 0, 0.028, -0.52, Math.PI / 2); // barrel
  add(cyl(0.03, 0.03, 0.09, M.darkMetal, 16), 0, 0.028, -0.8, Math.PI / 2);  // choke
  add(cyl(0.02, 0.02, 0.42, M.darkMetal, 14), 0, -0.032, -0.48, Math.PI / 2); // tube magazine
  const mag = add(box(0.06, 0.07, 0.19, M.wood), 0, -0.04, -0.44);         // wooden pump (animated)
  for (let i = 0; i < 4; i++) add(box(0.064, 0.074, 0.018, M.gloveDark), 0, -0.04, -0.5 + i * 0.045);
  add(box(0.058, 0.1, 0.24, M.wood), 0, -0.018, 0.3, 0.1);                 // wooden stock
  add(box(0.06, 0.13, 0.03, M.gloveDark), 0, -0.028, 0.42, 0.1);           // buttpad
  add(box(0.045, 0.12, 0.06, M.gunBlack), 0, -0.125, 0.1, 0.36);           // grip
  add(box(0.014, 0.04, 0.014, M.gunBlack), 0, 0.075, -0.76);
  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), M.orangeGlow);
  bead.position.set(0, 0.098, -0.76); g.add(bead);
  // shell holder on receiver side
  for (let i = 0; i < 3; i++) add(cyl(0.013, 0.013, 0.055, M.redGlow, 10), 0.042, -0.01, -0.1 + i * 0.045);
  const rightHand = buildHand();
  rightHand.position.set(0.012, -0.135, 0.115); rightHand.rotation.set(0.5, 0, -0.15);
  g.add(rightHand);
  const leftHand = buildHand();
  leftHand.position.set(-0.026, -0.07, -0.44); leftHand.rotation.set(0.35, 0.5, 0.9);
  leftHand.scale.x = -1;
  g.add(leftHand);
  g.add(buildArm(new THREE.Vector3(0.03, -0.18, 0.18), new THREE.Vector3(0.24, -0.46, 0.52)));
  g.add(buildArm(new THREE.Vector3(-0.065, -0.12, -0.38), new THREE.Vector3(-0.3, -0.48, 0.34)));
  g.userData = { mag, muzzle: new THREE.Vector3(0, 0.028, -0.88), magBaseY: -0.04 };
  return g;
}

const weaponRig = new THREE.Group();
weaponRig.scale.setScalar(1.05);
camera.add(weaponRig);
// soft fill light so the viewmodel weapon and hands stay readable in dark corners
const viewmodelLight = new THREE.PointLight(0xfff0da, 2.4, 3.4, 1.5);
viewmodelLight.position.set(0.35, 0.3, 0.15);
camera.add(viewmodelLight);
const rifleModel = buildRifle();
const shotgunModel = buildShotgun();
const pistolModel = buildPistol();
shotgunModel.visible = false;
pistolModel.visible = false;
weaponRig.add(rifleModel, shotgunModel, pistolModel);
const weaponModels = { rifle: rifleModel, shotgun: shotgunModel, pistol: pistolModel };
rifleModel.userData.magBaseY = -0.075;
pistolModel.userData.magBaseY = -0.125;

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
    color: kind === 'brute' || kind === 'boss' ? 0x7a4a3a : kind === 'stinger' ? 0x4a6a8a : kind === 'exploder' ? 0xc96a26 : kind === 'sniper' ? 0x4d7a58 : 0x5d7488,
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
  } else if (kind === 'exploder') {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.36, 20, 16), bodyMat);
    body.castShadow = true; g.add(body);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0x331a00, emissive: 0xff7a1a, emissiveIntensity: 2.6 }));
    core.position.set(0, 0, -0.24); g.add(core);
    g.userData.coreMat = core.material;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.3, 8), M.darkMetal);
      spike.position.set(Math.cos(a) * 0.38, Math.sin(a) * 0.38, 0.08);
      spike.rotation.z = a - Math.PI / 2;
      spike.castShadow = true; g.add(spike);
    }
    add(new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), eyeMat), 0, 0.22, -0.3);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff8a2a, transparent: true, opacity: 0.6, depthWrite: false }));
    glow.scale.set(1.15, 1.15, 1); glow.position.set(0, 0, -0.3); g.add(glow);
    g.userData.spin = null;
  } else if (kind === 'sniper') {
    add(cyl(0.16, 0.24, 0.85, bodyMat, 14), 0, -0.1, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 14), bodyMat);
    head.position.y = 0.48; head.castShadow = true; g.add(head);
    add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), eyeMat), 0, 0.52, -0.19);
    add(cyl(0.028, 0.028, 0.95, M.darkMetal, 10), 0.14, 0.28, -0.55, Math.PI / 2); // long barrel
    add(box(0.07, 0.12, 0.34, M.darkMetal), 0.14, 0.22, -0.05);
    add(box(0.5, 0.04, 0.22, M.darkMetal), 0, 0.72, 0.12, 0, 0, 0.16);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x51ffb0, transparent: true, opacity: 0.5, depthWrite: false }));
    glow.scale.set(0.75, 0.75, 1); glow.position.set(0, 0.52, -0.26); g.add(glow);
    g.userData.spin = null;
  } else if (kind === 'boss') {
    add(box(1.9, 1.5, 1.6, bodyMat), 0, 0, 0);
    add(box(2.3, 0.45, 1.1, M.darkMetal), 0, 0.92, 0);
    add(new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 16), eyeMat), 0, 0.22, -0.82);
    add(box(0.55, 0.95, 1.25, bodyMat), -1.28, 0.15, 0);
    add(box(0.55, 0.95, 1.25, bodyMat), 1.28, 0.15, 0);
    add(cyl(0.24, 0.32, 0.8, M.darkMetal), -0.7, -1.05, 0);
    add(cyl(0.24, 0.32, 0.8, M.darkMetal), 0.7, -1.05, 0);
    for (let i = -2; i <= 2; i++) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.55, 8), M.darkMetal);
      horn.position.set(i * 0.42, 1.35, 0.1); horn.rotation.z = -i * 0.22; horn.castShadow = true; g.add(horn);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.06, 10, 56), M.redGlow);
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.55; g.add(ring);
    g.userData.spin = ring;
    add(box(1.95, 0.14, 0.14, M.redGlow), 0, -0.55, -0.82).castShadow = false;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff2222, transparent: true, opacity: 0.7, depthWrite: false }));
    glow.scale.set(2.6, 2.6, 1); glow.position.set(0, 0.22, -0.95); g.add(glow);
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
  const barW = kind === 'boss' ? 2.2 : 0.9;
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(barW, 0.09),
    new THREE.MeshBasicMaterial({ color: 0x10151d, transparent: true, opacity: 0.75, depthWrite: false }));
  const fg = new THREE.Mesh(new THREE.PlaneGeometry(barW - 0.04, 0.055),
    new THREE.MeshBasicMaterial({ color: 0xff4747, depthWrite: false }));
  fg.position.z = 0.005;
  barGroup.add(bg, fg);
  barGroup.position.y = kind === 'boss' ? 1.85 : kind === 'brute' ? 1.05 : kind === 'sniper' ? 1.05 : 0.78;
  g.add(barGroup);
  g.userData.bodyMat = bodyMat;
  g.userData.eyeMat = eyeMat;
  g.userData.barFg = fg;
  g.userData.barGroup = barGroup;
  g.userData.barW = barW;
  return g;
}

const enemyMeshes = new Map();
const boltMeshes = new Map();
const pickupMeshes = new Map();
const grenadeMeshes = new Map();
const laserLines = new Map();

function buildPickup(kind) {
  const g = new THREE.Group();
  const color = kind === 'health' ? 0x2aff7a : kind === 'armor' ? 0x33bbff : kind === 'rapid' ? 0x2affd5 : kind === 'double' ? 0xc44dff : 0xffa02a;
  const mat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: 1.8, roughness: 0.4 });
  if (kind === 'health') {
    g.add(box(0.34, 0.11, 0.11, mat, 0, 0, 0, false));
    g.add(box(0.11, 0.34, 0.11, mat, 0, 0, 0, false));
  } else if (kind === 'armor') {
    const shield = cyl(0.2, 0.13, 0.34, mat, 6); shield.castShadow = false; g.add(shield);
  } else if (kind === 'rapid' || kind === 'double') {
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.24), mat);
    orb.castShadow = false; g.add(orb);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.03, 8, 28), mat);
    ring.rotation.x = Math.PI / 2.6; g.add(ring);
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
let dashQueued = false, slideQueued = false, grenadeQueued = false, upgradeQueued = null;
let sensitivity = (parseInt(localStorage.getItem('nb-sens') || '100', 10) || 100) / 100;
let swayX = 0, swayY = 0;

addEventListener('keydown', e => {
  if (['Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (e.code === 'KeyR') reloadQueued = true;
  if (e.code === 'KeyE') dashQueued = true;
  if (e.code === 'KeyC' || e.code === 'ControlLeft') slideQueued = true;
  if (e.code === 'KeyG') grenadeQueued = true;
  if (state.phase === 'upgrade') {
    if (e.code === 'Digit1') upgradeQueued = 0;
    if (e.code === 'Digit2') upgradeQueued = 1;
    if (e.code === 'Digit3') upgradeQueued = 2;
  } else {
    if (e.code === 'Digit1') weaponQueued = 'rifle';
    if (e.code === 'Digit2') weaponQueued = 'shotgun';
    if (e.code === 'Digit3') weaponQueued = 'pistol';
  }
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('mousemove', e => {
  if (document.pointerLockElement !== renderer.domElement || !running) return;
  const sens = (adsDown ? 0.00125 : 0.00215) * sensitivity;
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
    dash: dashQueued, slide: slideQueued, grenade: grenadeQueued,
    upgradeChoice: upgradeQueued,
    yaw, pitch,
  };
  fireQueued = false; reloadQueued = false; weaponQueued = null;
  dashQueued = false; slideQueued = false; grenadeQueued = false; upgradeQueued = null;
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
  state = Sim.createGame(SEED, difficulty);
  recordedInputs = [];
  yaw = 0; pitch = 0;
  for (const [, m] of enemyMeshes) scene.remove(m);
  for (const [, m] of boltMeshes) scene.remove(m);
  for (const [, m] of pickupMeshes) scene.remove(m);
  for (const [, m] of grenadeMeshes) scene.remove(m);
  for (const [, m] of laserLines) scene.remove(m);
  enemyMeshes.clear(); boltMeshes.clear(); pickupMeshes.clear(); grenadeMeshes.clear(); laserLines.clear();
  $('killfeed').innerHTML = '';
  for (const [key, m] of Object.entries(weaponModels)) m.visible = key === 'rifle';
  $('upgradeScreen').classList.add('hidden');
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
// difficulty / settings
for (const btn of document.querySelectorAll('#diffRow .diffBtn')) {
  btn.classList.toggle('active', btn.dataset.diff === difficulty);
  btn.addEventListener('click', () => {
    difficulty = btn.dataset.diff;
    localStorage.setItem('nb-difficulty', difficulty);
    for (const b of document.querySelectorAll('#diffRow .diffBtn')) b.classList.toggle('active', b === btn);
    started = false;
    resetGame();
    AudioSys.ensure(); AudioSys.SFX.uiClick();
  });
}
const sensRange = $('sensRange');
sensRange.value = Math.round(sensitivity * 100);
sensRange.addEventListener('input', () => {
  sensitivity = sensRange.value / 100;
  localStorage.setItem('nb-sens', sensRange.value);
});
$('muteCheck').addEventListener('change', e => {
  AudioSys.ensure();
  AudioSys.setMuted(e.target.checked);
});
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement !== renderer.domElement && running && state.phase !== 'dead' && state.phase !== 'upgrade') {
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
const KIND_NAME = { drone: '巡逻无人机', stinger: '毒刺突袭者', brute: '重装堡垒', exploder: '自爆蜂', sniper: '狙击哨兵', boss: '指挥节点 BOSS' };

let recoil = 0, flashUntil = 0, shake = 0, landDip = 0, switchDip = 0;
const dmgPool = [];
function spawnDamageNumber(x, y, z, damage, crit) {
  const v = new THREE.Vector3(x, y + 0.55, z).project(camera);
  if (v.z > 1) return;
  let el = dmgPool.find(d => !d.active);
  if (!el) {
    if (dmgPool.length >= 24) return;
    const div = document.createElement('div');
    $('dmgNumbers').appendChild(div);
    el = { div, active: false, life: 0, x: 0, y: 0 };
    dmgPool.push(el);
  }
  el.active = true; el.life = 0.75;
  el.x = (v.x * 0.5 + 0.5) * innerWidth + (Math.random() - 0.5) * 36;
  el.y = (-v.y * 0.5 + 0.5) * innerHeight;
  el.div.className = 'dmg' + (crit ? ' crit' : '');
  el.div.textContent = damage;
  el.div.style.display = 'block';
}
function updateDamageNumbers(dt) {
  for (const el of dmgPool) {
    if (!el.active) continue;
    el.life -= dt;
    el.y -= dt * 64;
    el.div.style.left = el.x + 'px';
    el.div.style.top = el.y + 'px';
    el.div.style.opacity = Math.max(0, Math.min(1, el.life * 2.2));
    if (el.life <= 0) { el.active = false; el.div.style.display = 'none'; }
  }
}
function processEvents() {
  for (const ev of state.events) {
    switch (ev.type) {
      case 'shot': {
        const model = weaponModels[state.player.weapon];
        const muzzleWorld = model.userData.muzzle.clone().applyMatrix4(model.matrixWorld);
        spawnTracer(muzzleWorld, new THREE.Vector3(ev.x, ev.y, ev.z));
        if (ev.hitWall) spawnParticles(ev.x, ev.y, ev.z, 7, 0xffc46b, 2.2, 0.35, -7, 0.6);
        if (ev.primary) {
          recoil = Math.min(1.4, recoil + (ev.weapon === 'shotgun' ? 1.25 : ev.weapon === 'rifle' ? 0.55 : 0.8));
          pitch = Math.min(1.45, pitch + (ev.weapon === 'shotgun' ? 0.016 : ev.weapon === 'rifle' ? 0.0038 : 0.007));
          if (ev.weapon === 'shotgun') shake = Math.min(1, shake + 0.35);
          flashUntil = performance.now() + 45;
          muzzleFlash.rotation.z = Math.random() * Math.PI;
          const fs = (ev.weapon === 'shotgun' ? 1.5 : 0.8) + Math.random() * 0.55;
          muzzleFlash.scale.set(fs, fs, 1);
          muzzleLight.position.copy(muzzleWorld);
          muzzleLight.intensity = ev.weapon === 'shotgun' ? 40 : 26;
          ejectShell();
          if (ev.weapon === 'rifle') AudioSys.SFX.shootRifle();
          else if (ev.weapon === 'shotgun') AudioSys.SFX.shootShotgun();
          else AudioSys.SFX.shootPistol();
        }
        break;
      }
      case 'emptyClick': AudioSys.SFX.emptyClick(); break;
      case 'reloadStart': AudioSys.SFX.reloadStart(); break;
      case 'reloadDone': AudioSys.SFX.reloadDone(); break;
      case 'weaponSwitch':
        switchDip = 1;
        for (const [key, m] of Object.entries(weaponModels)) m.visible = key === ev.weapon;
        AudioSys.SFX.uiClick();
        break;
      case 'hitEnemy': {
        const hm = $('hitmarker');
        hm.className = ev.crit ? 'crit' : '';
        hm.style.opacity = 1;
        hitmarkUntil = performance.now() + 130;
        AudioSys.SFX.hit(ev.crit);
        spawnDamageNumber(ev.x, ev.cy, ev.z, ev.damage, ev.crit);
        spawnParticles(ev.x, ev.cy, ev.z, ev.crit ? 16 : 9, ev.crit ? 0xffd257 : 0xff7a4d, 3, 0.4, -5, 1);
        break;
      }
      case 'kill': {
        const t = Sim.ENEMY_TYPES[ev.kind];
        spawnParticles(ev.x, ev.cy, ev.z, 46, 0xff8a3c, 4.6, 0.8, -6, 1.8);
        spawnParticles(ev.x, ev.cy, ev.z, 22, 0x9fe8ff, 3.2, 0.6, -3, 1.2);
        spawnShockwave(ev.x, ev.cy, ev.z, 0xffa040);
        AudioSys.SFX.kill();
        if (ev.combo >= 3) AudioSys.SFX.comboKill(ev.combo);
        addKillfeed(`${ev.crit ? '弱点击破 · ' : ''}击毁 ${KIND_NAME[ev.kind]} +${ev.gained}${ev.combo >= 2 ? ` · ${ev.combo}连击` : ''}`);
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
        addKillfeed(ev.kind === 'health' ? '+ 生命补给' : ev.kind === 'armor' ? '+ 护甲补给'
          : ev.kind === 'rapid' ? '⚡ 射速过载 10秒' : ev.kind === 'double' ? '✦ 双倍伤害 10秒' : '+ 弹药补给');
        break;
      case 'waveStart':
        if (started && ev.wave > 1) { showBanner(`WAVE ${ev.wave}`, '新一波入侵信号'); AudioSys.SFX.waveStart(); }
        break;
      case 'waveClear':
        showBanner('区域肃清', `第 ${ev.wave} 波完成 · 选择一项强化`);
        AudioSys.SFX.waveClear();
        break;
      case 'upgradeOffer': {
        const cards = $('upgradeCards');
        cards.innerHTML = '';
        state.upgradeChoices.forEach((choice, i) => {
          const div = document.createElement('div');
          div.className = 'card';
          div.innerHTML = `<div class="key">按 ${i + 1}</div><div class="name"></div><div class="desc"></div>`;
          div.querySelector('.name').textContent = choice.name;
          div.querySelector('.desc').textContent = choice.desc;
          cards.appendChild(div);
        });
        $('upgradeScreen').classList.remove('hidden');
        break;
      }
      case 'upgradeChosen': {
        $('upgradeScreen').classList.add('hidden');
        AudioSys.SFX.upgrade();
        const up = Sim.UPGRADES.find(u => u.id === ev.id);
        if (up) addKillfeed(`强化生效：${up.name}`);
        break;
      }
      case 'dash':
        AudioSys.SFX.dash();
        spawnParticles(state.player.x, 1, state.player.z, 14, 0x57d7ff, 1.6, 0.4, -1, 0.3);
        break;
      case 'slide': AudioSys.SFX.slide(); break;
      case 'grenadeThrow': AudioSys.SFX.grenadeThrow(); break;
      case 'explosion': {
        AudioSys.SFX.explosion(ev.radius > 5);
        spawnParticles(ev.x, ev.y, ev.z, 60, 0xff8a3c, 6.5, 0.9, -7, 2.4);
        spawnParticles(ev.x, ev.y, ev.z, 30, 0xffd257, 4.5, 0.7, -5, 1.8);
        spawnShockwave(ev.x, Math.max(ev.y, 0.4), ev.z, 0xffa040);
        const d = Math.hypot(state.player.x - ev.x, state.player.z - ev.z);
        if (d < 9) shake = Math.min(1, shake + (1 - d / 9) * 0.8);
        break;
      }
      case 'jumpPad':
        AudioSys.SFX.jumpPad();
        spawnParticles(ev.x, 0.4, ev.z, 22, 0xffa040, 2.4, 0.55, -2, 2.2);
        break;
      case 'bossSpawn':
        showBanner('⚠ BOSS 接近', '指挥节点已进入战场');
        AudioSys.SFX.bossAlarm();
        break;
      case 'bossBurst': AudioSys.SFX.enemyShoot(); break;
      case 'bossPhase':
        addKillfeed('BOSS 召唤增援！');
        AudioSys.SFX.bossAlarm();
        break;
      case 'sniperTelegraph': AudioSys.SFX.sniperWarn(); break;
      case 'sniperShot':
        AudioSys.SFX.sniperShot();
        spawnTracer(new THREE.Vector3(ev.x, ev.y, ev.z),
          new THREE.Vector3(state.player.x, Sim.EYE + state.player.y, state.player.z), 0x51ffb0);
        break;
      case 'exploderArm': AudioSys.SFX.exploderBeep(); break;
      case 'exploderBeep': AudioSys.SFX.exploderBeep(); break;
      case 'land': landDip = 1; AudioSys.SFX.land(); break;
      case 'playerDead': {
        AudioSys.SFX.death();
        running = false;
        document.exitPointerLock && document.exitPointerLock();
        const replay = Sim.replay(SEED, recordedInputs, difficulty);
        $('finalScore').textContent = state.score;
        $('finalWave').textContent = state.wave;
        $('finalKills').textContent = state.kills;
        $('finalAcc').textContent = state.pellets ? Math.round(state.pelletHits / state.pellets * 100) + '%' : '0%';
        $('finalCombo').textContent = 'x' + state.combo.max;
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
    mm.fillStyle = pk.kind === 'health' ? '#2aff7a' : pk.kind === 'armor' ? '#33bbff' : pk.kind === 'rapid' ? '#2affd5' : pk.kind === 'double' ? '#c44dff' : '#ffa02a';
    mm.beginPath(); mm.arc(px(pk.x), pz(pk.z), 2.6, 0, 7); mm.fill();
  }
  for (const e of state.enemies) {
    mm.fillStyle = e.kind === 'boss' ? '#ff2222' : e.kind === 'brute' ? '#ff5544' : e.kind === 'exploder' ? '#ffa02a' : '#ff7a4d';
    mm.beginPath(); mm.arc(px(e.x), pz(e.z), e.kind === 'boss' ? 5.5 : e.kind === 'brute' ? 4 : 3, 0, 7); mm.fill();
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
    if (mesh.userData.coreMat) {
      mesh.userData.coreMat.emissiveIntensity = e.fuse >= 0
        ? (Math.sin(now * 34) > 0 ? 4.2 : 0.6)
        : 2.2 + Math.sin(now * 6 + e.phase) * 0.8;
    }
    // sniper telegraph laser
    if (e.kind === 'sniper' && e.telegraph > 0) {
      let laser = laserLines.get(e.id);
      if (!laser) {
        const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
        laser = new THREE.Line(geo, new THREE.LineBasicMaterial({
          color: 0xff3333, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        laserLines.set(e.id, laser); scene.add(laser);
      }
      const pos = laser.geometry.attributes.position;
      pos.setXYZ(0, e.x, Sim.ENEMY_TYPES.sniper.cy + 0.35, e.z);
      pos.setXYZ(1, p.x, Sim.EYE + p.y - 0.1, p.z);
      pos.needsUpdate = true;
      laser.material.opacity = 0.45 + Math.abs(Math.sin(now * 16)) * 0.5;
    } else if (laserLines.has(e.id)) {
      scene.remove(laserLines.get(e.id)); laserLines.delete(e.id);
    }
    const flash = e.flash > 0;
    mesh.userData.bodyMat.emissive.setHex(flash ? 0xff5522 : 0x000000);
    mesh.userData.bodyMat.emissiveIntensity = flash ? 1.4 : 0;
    const frac = Math.max(0, e.hp / e.maxHp);
    mesh.userData.barFg.scale.x = frac;
    mesh.userData.barFg.position.x = -(1 - frac) * (mesh.userData.barW - 0.04) / 2;
    mesh.userData.barFg.material.color.setHSL(frac * 0.33, 0.95, 0.55);
    // barGroup is a child of a rotated group; counter-rotate in world space
    const parentQ = new THREE.Quaternion();
    mesh.getWorldQuaternion(parentQ);
    mesh.userData.barGroup.quaternion.copy(parentQ.invert().multiply(camera.quaternion));
  }
  for (const [id, mesh] of enemyMeshes) {
    if (!seen.has(id)) {
      scene.remove(mesh); enemyMeshes.delete(id);
      if (laserLines.has(id)) { scene.remove(laserLines.get(id)); laserLines.delete(id); }
    }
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
  // grenades
  const seenGrenades = new Set();
  for (const g of state.grenades) {
    seenGrenades.add(g.id);
    let mesh = grenadeMeshes.get(g.id);
    if (!mesh) {
      mesh = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), M.darkMetal);
      body.castShadow = true;
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 8, 20), M.orangeGlow);
      band.rotation.x = Math.PI / 2;
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffa040, transparent: true, opacity: 0.65, depthWrite: false }));
      glow.scale.set(0.55, 0.55, 1);
      mesh.add(body, band, glow);
      grenadeMeshes.set(g.id, mesh); scene.add(mesh);
    }
    mesh.position.set(g.x, g.y, g.z);
    mesh.rotation.x += dt * 9; mesh.rotation.z += dt * 6;
    if (g.fuse < 28 && Math.random() < 0.6) spawnParticles(g.x, g.y, g.z, 1, 0xffd257, 0.4, 0.2, 0, 0.4);
  }
  for (const [id, mesh] of grenadeMeshes) {
    if (!seenGrenades.has(id)) { scene.remove(mesh); grenadeMeshes.delete(id); }
  }
}

function updateHUD(now) {
  const p = state.player;
  $('hpNum').textContent = Math.ceil(p.hp);
  $('armorNum').textContent = Math.floor(p.armor);
  const hpFill = $('hpFill');
  hpFill.style.width = Math.max(0, p.hp) + '%';
  hpFill.className = p.hp <= 30 ? 'low' : '';
  const ammo = p.ammo[p.weapon];
  $('weaponName').textContent = Sim.WEAPONS[p.weapon].name + (p.weapon === 'rifle' ? ' · 全自动' : p.weapon === 'shotgun' ? ' · 8弹丸' : ' · 半自动');
  $('ammo').innerHTML = `${ammo.mag} <small>/ ${ammo.reserve}</small>`;
  $('ammo').className = ammo.mag <= 6 ? 'low' : '';
  $('reloadTip').textContent = p.reload > 0 ? '换弹中…'
    : ammo.mag === 0 ? '按 R 换弹'
    : (p.sprinting && p.moving) ? '疾跑中无法射击' : '';
  $('grenadeNum').textContent = p.grenades;
  const dashTotal = Math.round(175 * state.mods.dashCdMul);
  $('dashCd').style.width = (p.dashCd === 0 ? 100 : (1 - p.dashCd / dashTotal) * 100) + '%';
  $('dashIcon').style.color = p.dashCd === 0 ? '#7dffb0' : '#5f7a94';
  const combo = state.combo;
  $('combo').style.opacity = combo.chain >= 2 ? 1 : 0;
  if (combo.chain >= 2) {
    $('comboNum').textContent = `x${combo.chain} 连击`;
    $('comboFill').style.width = (combo.timer / 240 * 100) + '%';
  }
  const boss = state.enemies.find(e => e.kind === 'boss');
  $('bossBar').style.display = boss ? 'block' : 'none';
  if (boss) $('bossFill').style.width = Math.max(0, boss.hp / boss.maxHp * 100) + '%';
  const powers = [];
  if (p.powerRapid > 0) powers.push(`⚡射速过载 ${Math.ceil(p.powerRapid / 60)}s`);
  if (p.powerDouble > 0) powers.push(`✦双倍伤害 ${Math.ceil(p.powerDouble / 60)}s`);
  $('powerTag').textContent = powers.join('   ');
  $('armorFill').style.width = (p.armor / p.maxArmor * 100) + '%';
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

const indicatorPool = [];
function updateIndicators() {
  const p = state.player;
  let idx = 0;
  for (const e of state.enemies) {
    const dx = e.x - p.x, dz = e.z - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 3.5) continue;
    const v = new THREE.Vector3(e.x, Sim.ENEMY_TYPES[e.kind].cy, e.z).project(camera);
    const behind = v.z > 1;
    const offscreen = behind || Math.abs(v.x) > 0.92 || Math.abs(v.y) > 0.88;
    if (!offscreen) continue;
    let el = indicatorPool[idx];
    if (!el) {
      el = document.createElement('div');
      el.className = 'indicator';
      $('indicators').appendChild(el);
      indicatorPool.push(el);
    }
    idx++;
    let nx = behind ? -v.x : v.x;
    let ny = behind ? -1 : v.y;
    const m = Math.max(Math.abs(nx), Math.abs(ny), 0.001);
    nx = nx / m * 0.9; ny = ny / m * 0.82;
    el.style.display = 'block';
    el.style.left = ((nx * 0.5 + 0.5) * innerWidth - 9) + 'px';
    el.style.top = ((-ny * 0.5 + 0.5) * innerHeight - 8) + 'px';
    el.style.transform = `rotate(${Math.atan2(nx, ny)}rad)`;
    el.style.opacity = e.kind === 'boss' ? 1 : 0.75;
    el.style.borderBottomColor = e.kind === 'boss' ? '#ff2222' : 'rgba(255,71,71,.9)';
  }
  for (let i = idx; i < indicatorPool.length; i++) indicatorPool[i].style.display = 'none';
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
  reactorLight.intensity = 24 + Math.sin(elapsed * 2.4) * 6;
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
  const slideDip = p.slideTicks > 0 ? 0.52 : 0;
  weaponRig.userData.slideBlend = ((weaponRig.userData.slideBlend || 0) +
    ((p.slideTicks > 0 ? 1 : 0) - (weaponRig.userData.slideBlend || 0)) * Math.min(1, dt * 10));
  camera.position.set(
    p.x + (Math.random() - 0.5) * shake * 0.05,
    Sim.EYE + p.y + bobY - landDip * 0.09 - slideDip * weaponRig.userData.slideBlend + (Math.random() - 0.5) * shake * 0.05,
    p.z,
  );
  camera.rotation.order = 'YXZ';
  camera.rotation.y = p.yaw;
  camera.rotation.x = p.pitch;
  camera.rotation.z = (keys.KeyA ? 0.012 : 0) + (keys.KeyD ? -0.012 : 0) + weaponRig.userData.slideBlend * 0.06;
  const targetFov = p.ads ? 54 : p.dashTicks > 0 ? 88 : p.sprinting && p.moving ? 82 : 75;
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
  const hip = { x: 0.21, y: -0.175, z: -0.58 };
  const ads = { x: 0, y: -0.142, z: -0.46 };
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
  const model = weaponModels[p.weapon];
  if (p.reload > 0) {
    const total = Sim.WEAPONS[p.weapon].reloadTicks;
    const prog = 1 - p.reload / total;
    const magDrop = prog < 0.35 ? prog / 0.35 : prog > 0.72 ? Math.max(0, 1 - (prog - 0.72) / 0.28) : 1;
    model.userData.mag.position.y = model.userData.magBaseY - magDrop * 0.17;
    weaponRig.rotation.z += Math.sin(prog * Math.PI) * 0.38;
    weaponRig.rotation.x += Math.sin(prog * Math.PI) * 0.22;
  } else {
    model.userData.mag.position.y = model.userData.magBaseY;
  }
  // muzzle flash follows the active muzzle
  const muzzleLocal = model.userData.muzzle;
  muzzleFlash.position.copy(muzzleLocal).add(new THREE.Vector3(0, 0, -0.06));
  muzzleFlash.visible = now < flashUntil;
  muzzleLight.intensity = Math.max(0, muzzleLight.intensity - dt * 340);

  if (p.dashTicks > 0) spawnParticles(p.x, 1, p.z, 3, 0x57d7ff, 0.5, 0.35, -0.5, 0.2);
  if (p.slideTicks > 0 && p.y === 0) spawnParticles(p.x, 0.15, p.z, 2, 0xffc46b, 1.1, 0.4, -3, 0.7);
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
  updateDamageNumbers(dt);
  updateIndicators();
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
