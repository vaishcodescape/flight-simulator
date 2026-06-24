// F-117 Nighthawk — 3D dogfighter built on three.js
// Glass-cockpit HUD, target lock, screen feedback and synthesized cockpit audio.
//
// Libraries:
//   three           — scene / renderer / math
//   three/addons    — EffectComposer + UnrealBloom post-processing
//   cannon-es       — rigid-body flight dynamics & collisions
//   tone            — cockpit audio (engine drone + synthesized SFX)
import * as THREE from "three";
import * as CANNON from "cannon-es";
import * as Tone from "tone";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

// ===================================================================
// Renderer / scene / camera
// ===================================================================
const canvas = document.getElementById("canvas");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
const HORIZON = new THREE.Color(0x2a6ea0);
scene.background = HORIZON.clone();
scene.fog = new THREE.Fog(HORIZON.getHex(), 500, 3200);

const camera = new THREE.PerspectiveCamera(
  62,
  window.innerWidth / window.innerHeight,
  0.5,
  7000
);
camera.position.set(0, 140, 60);

// ===================================================================
// Post-processing — bloom makes tracers, exhaust and explosions glow
// ===================================================================
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.7,   // strength
  0.5,   // radius
  0.82   // threshold — only bright HDR pixels bloom
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// ===================================================================
// HUD overlay canvas
// ===================================================================
const hud = document.getElementById("hud-canvas");
const hctx = hud.getContext("2d");
let HW = 0, HH = 0, DPR = 1;

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  bloomPass.resolution.set(window.innerWidth, window.innerHeight);

  DPR = Math.min(window.devicePixelRatio, 2);
  HW = window.innerWidth;
  HH = window.innerHeight;
  hud.width = HW * DPR;
  hud.height = HH * DPR;
  hud.style.width = HW + "px";
  hud.style.height = HH + "px";
  hctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener("resize", onResize);
onResize();

// HUD palette
const HUD = "#37ff8b";
const HUD_DIM = "rgba(55,255,139,0.4)";
const WARN = "#ffd24d";
const DANGER = "#ff5b6e";

// ===================================================================
// Lighting
// ===================================================================
scene.add(new THREE.HemisphereLight(0xbcd8ff, 0x14385f, 0.9));
const sun = new THREE.DirectionalLight(0xfff2d8, 1.25);
sun.position.set(-400, 600, 200);
scene.add(sun);
scene.add(new THREE.AmbientLight(0x33405a, 0.4));

// ===================================================================
// Sky dome (gradient)
// ===================================================================
{
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color(0x081130) },
      mid: { value: new THREE.Color(0x123a6b) },
      bottom: { value: HORIZON.clone() },
    },
    vertexShader: `
      varying vec3 vWorld;
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vWorld;
      uniform vec3 top; uniform vec3 mid; uniform vec3 bottom;
      void main(){
        float h = normalize(vWorld).y;
        vec3 col = h > 0.0 ? mix(mid, top, pow(h, 0.7)) : mix(mid, bottom, pow(-h, 0.5));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(5000, 32, 16), skyMat));
}

// ===================================================================
// Ground / sea + motion grid
// ===================================================================
{
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(14000, 14000),
    new THREE.MeshStandardMaterial({ color: 0x123250, roughness: 1, metalness: 0 })
  );
  sea.rotation.x = -Math.PI / 2;
  scene.add(sea);

  const grid = new THREE.GridHelper(14000, 280, 0x4a8fc0, 0x244a6e);
  grid.position.y = 0.5;
  grid.material.opacity = 0.32;
  grid.material.transparent = true;
  scene.add(grid);
}

// ===================================================================
// Cloud puffs
// ===================================================================
const clouds = new THREE.Group();
scene.add(clouds);
function buildClouds() {
  clouds.clear();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, transparent: true, opacity: 0.16,
    roughness: 1, metalness: 0, depthWrite: false,
  });
  for (let i = 0; i < 60; i++) {
    const puff = new THREE.Group();
    const blobs = 3 + Math.floor(Math.random() * 4);
    for (let b = 0; b < blobs; b++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(rand(40, 110), 8, 6), cloudMat);
      m.position.set(rand(-120, 120), rand(-20, 20), rand(-80, 80));
      m.scale.y = 0.5;
      puff.add(m);
    }
    puff.position.set(rand(-4500, 4500), rand(180, 750), rand(-4500, 4500));
    clouds.add(puff);
  }
}

// ===================================================================
// Helpers
// ===================================================================
const rand = (a, b) => a + Math.random() * (b - a);
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();

function forwardOf(obj, out = new THREE.Vector3()) {
  return out.set(0, 0, -1).applyQuaternion(obj.quaternion);
}
function toScreen(world) {
  _p.copy(world).project(camera);
  return {
    x: (_p.x * 0.5 + 0.5) * HW,
    y: (-_p.y * 0.5 + 0.5) * HH,
    behind: _p.z > 1,
  };
}

// ===================================================================
// Synthesized cockpit audio (no assets)
// ===================================================================
const SFX = (() => {
  let started = false;
  let nodes = null;

  function build() {
    const out = new Tone.Gain(0.55).toDestination();
    const comp = new Tone.Compressor(-16, 3).connect(out);
    const bus = new Tone.Gain(1).connect(comp);

    // 20mm cannon — filtered noise crack + square pop
    const gunFilter = new Tone.Filter(1800, "lowpass").connect(bus);
    const gunNoise = new Tone.NoiseSynth({
      volume: -6, noise: { type: "white" },
      envelope: { attack: 0.001, decay: 0.05, sustain: 0 },
    }).connect(gunFilter);
    const gunPop = new Tone.Synth({
      volume: -10, oscillator: { type: "square" },
      envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.01 },
    }).connect(bus);

    // missile launch — descending whoosh
    const mslFilter = new Tone.Filter(1200, "lowpass").connect(bus);
    const mslNoise = new Tone.NoiseSynth({
      volume: -8, envelope: { attack: 0.02, decay: 0.5, sustain: 0 },
    }).connect(mslFilter);
    const mslTone = new Tone.Synth({
      volume: -8, oscillator: { type: "sawtooth" },
      envelope: { attack: 0.01, decay: 0.5, sustain: 0, release: 0.1 },
    }).connect(bus);

    // explosion — low boom + noise blast
    const expFilter = new Tone.Filter(700, "lowpass").connect(bus);
    const expNoise = new Tone.NoiseSynth({
      volume: -2, envelope: { attack: 0.005, decay: 0.6, sustain: 0 },
    }).connect(expFilter);
    const expBoom = new Tone.MembraneSynth({
      volume: -4, pitchDecay: 0.12, octaves: 5,
      envelope: { attack: 0.005, decay: 0.5, sustain: 0 },
    }).connect(bus);

    const hitSynth = new Tone.Synth({
      volume: -10, oscillator: { type: "square" },
      envelope: { attack: 0.001, decay: 0.06, sustain: 0 },
    }).connect(bus);
    const beep = new Tone.Synth({
      volume: -8, oscillator: { type: "sine" },
      envelope: { attack: 0.005, decay: 0.16, sustain: 0 },
    }).connect(bus);
    const warnSynth = new Tone.Synth({
      volume: -10, oscillator: { type: "square" },
      envelope: { attack: 0.005, decay: 0.18, sustain: 0 },
    }).connect(bus);

    // continuous engine drone — sawtooth + sub rumble through a moving lowpass
    const engineGain = new Tone.Gain(0).connect(bus);
    const engineFilter = new Tone.Filter(500, "lowpass").connect(engineGain);
    const engineOsc = new Tone.Oscillator(60, "sawtooth").connect(engineFilter);
    const engineSub = new Tone.Oscillator(32, "sine").connect(engineGain);
    engineOsc.start(); engineSub.start();

    nodes = { gunNoise, gunPop, mslNoise, mslTone, expNoise, expBoom,
      hitSynth, beep, warnSynth, engineGain, engineFilter, engineOsc };
  }

  async function init() {
    if (started) return;
    await Tone.start();
    if (!nodes) build();
    started = true;
  }
  const t = () => Tone.now();

  return {
    init,
    gun() {
      if (!started) return;
      nodes.gunNoise.triggerAttackRelease(0.05);
      nodes.gunPop.triggerAttackRelease(220, 0.05);
    },
    missile() {
      if (!started) return;
      nodes.mslNoise.triggerAttackRelease(0.5);
      nodes.mslTone.triggerAttackRelease(600, 0.5);
      nodes.mslTone.frequency.rampTo(120, 0.5);
    },
    explosion() {
      if (!started) return;
      nodes.expNoise.triggerAttackRelease(0.6);
      nodes.expBoom.triggerAttackRelease(55, 0.5);
    },
    hit() { if (started) nodes.hitSynth.triggerAttackRelease(900, 0.06); },
    lock() {
      if (!started) return;
      nodes.beep.triggerAttackRelease(1400, 0.08, t());
      nodes.beep.triggerAttackRelease(1400, 0.16, t() + 0.12);
    },
    warn() {
      if (!started) return;
      nodes.warnSynth.triggerAttackRelease(440, 0.18);
      nodes.warnSynth.frequency.rampTo(660, 0.18);
    },
    // engine drone tracks throttle / afterburner
    setEngine(throttle01, afterburner) {
      if (!started) return;
      nodes.engineGain.gain.rampTo(0.05 + throttle01 * 0.06, 0.1);
      nodes.engineOsc.frequency.rampTo(52 + throttle01 * 58, 0.15);
      nodes.engineFilter.frequency.rampTo(afterburner ? 1800 : 500 + throttle01 * 500, 0.2);
    },
    stopEngine() { if (started) nodes.engineGain.gain.rampTo(0, 0.4); },
  };
})();

// ===================================================================
// F-117 Nighthawk model — faceted stealth geometry
// ===================================================================
function makeNighthawk(color = 0x23262b) {
  const group = new THREE.Group();
  const V = {
    nose: [0, 0.0, -6.2], canopy: [0, 1.0, -2.6], spine: [0, 0.55, 1.0],
    tail: [0, 0.15, 3.6], belly: [0, -0.6, -0.6], bellyR: [0, -0.35, 2.0],
    chF: [1.15, 0.0, -3.1], chM: [1.7, -0.02, -1.0],
    wTip: [4.8, -0.12, 1.5], wTE: [1.4, -0.08, 3.1],
  };
  const topFaces = [
    ["nose", "chF", "canopy"], ["chF", "chM", "canopy"], ["canopy", "chM", "spine"],
    ["chM", "wTip", "spine"], ["wTip", "wTE", "spine"], ["wTE", "tail", "spine"],
  ];
  const botFaces = [
    ["nose", "belly", "chF"], ["chF", "belly", "chM"], ["chM", "belly", "bellyR"],
    ["chM", "bellyR", "wTip"], ["wTip", "bellyR", "wTE"], ["wTE", "bellyR", "tail"],
  ];
  const positions = [];
  const pushTri = (a, b, c, mir) => {
    for (const n of [a, b, c]) {
      const p = V[n];
      positions.push(mir ? -p[0] : p[0], p[1], p[2]);
    }
  };
  for (const f of [...topFaces, ...botFaces]) {
    pushTri(f[0], f[1], f[2], false);
    pushTri(f[2], f[1], f[0], true);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  const bodyMat = new THREE.MeshStandardMaterial({
    color, metalness: 0.55, roughness: 0.5, flatShading: true, side: THREE.DoubleSide,
  });
  group.add(new THREE.Mesh(geo, bodyMat));

  const canopy = new THREE.Mesh(
    new THREE.ConeGeometry(0.55, 1.6, 4),
    new THREE.MeshStandardMaterial({ color: 0x0a0c10, metalness: 0.9, roughness: 0.15, flatShading: true })
  );
  canopy.rotation.set(Math.PI / 2, 0, Math.PI / 4);
  canopy.scale.set(1, 1, 0.5);
  canopy.position.set(0, 0.7, -2.4);
  group.add(canopy);

  const finGeo = new THREE.BufferGeometry();
  finGeo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 2.6, 0, 1.4, 3.4, 0, 0, 3.5], 3));
  finGeo.computeVertexNormals();
  for (const s of [-1, 1]) {
    const fin = new THREE.Mesh(finGeo, bodyMat);
    fin.position.set(s * 0.5, 0.2, 0);
    fin.rotation.z = s * 0.5;
    group.add(fin);
  }

  const exhaust = new THREE.Mesh(
    new THREE.PlaneGeometry(1.8, 0.5),
    new THREE.MeshBasicMaterial({ color: 0x99ddff, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
  );
  exhaust.material.color.multiplyScalar(1.6); // glowing afterburner plume
  exhaust.rotation.x = -Math.PI / 2;
  exhaust.position.set(0, 0.05, 3.5);
  group.userData.exhaust = exhaust;
  group.add(exhaust);
  return group;
}

function makeEnemyJet() {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xb23440, metalness: 0.4, roughness: 0.6, flatShading: true, side: THREE.DoubleSide,
  });
  const pos = [
    0, 0, -4, 2.6, 0, 2.4, -2.6, 0, 2.4,
    0, 0, -4, 0, 0.7, 1.5, 2.6, 0, 2.4,
    0, 0, -4, -2.6, 0, 2.4, 0, 0.7, 1.5,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  group.add(new THREE.Mesh(geo, mat));
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xff7a3d });
  glowMat.color.multiplyScalar(1.8);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.35, 6, 6), glowMat);
  glow.position.set(0, 0.1, 2.4);
  group.add(glow);
  return group;
}

// ===================================================================
// Player jet
// ===================================================================
const jet = makeNighthawk();
jet.scale.setScalar(3);
scene.add(jet);

const player = {
  speed: 90, minSpeed: 50, maxSpeed: 160, boostSpeed: 240,
  health: 100, missiles: 6,
  gunCooldown: 0, missileCooldown: 0, invuln: 0, afterburner: false,
  lockTarget: null, lockProgress: 0, gForce: 1,
};

// ===================================================================
// Flight physics (cannon-es)
// Fly-by-wire: the pilot commands the jet's attitude directly, while
// cannon integrates real force-based motion — thrust, parasitic + induced
// drag, wing lift and gravity. Velocity is decoupled from heading, so you
// get genuine energy management: bleed speed in hard turns, mush/stall when
// slow, and ballistic arcs over the top.
// ===================================================================
const GRAV = 22;       // gravity accel (game units/s^2)
const DRAG = 0.012;    // parasitic drag — sets ~90 u/s level top speed
const INDUCED = 0.06;  // induced drag when the nose is off the velocity vector
const T_CRUISE = 98;   // military thrust  → ~90 u/s
const T_BOOST = 690;   // afterburner      → ~240 u/s
const physWorld = new CANNON.World({ gravity: new CANNON.Vec3(0, -GRAV, 0) });
physWorld.broadphase = new CANNON.NaiveBroadphase();
const jetBody = new CANNON.Body({
  mass: 1,
  shape: new CANNON.Box(new CANNON.Vec3(12, 4, 15)),
  linearDamping: 0,
});
physWorld.addBody(jetBody);
const _cf = new CANNON.Vec3();

// ===================================================================
// Projectiles / enemies / particles
// ===================================================================
let bullets = [], missiles = [], enemies = [], enemyShots = [];

const bulletGeo = new THREE.SphereGeometry(0.6, 6, 6);
const bulletMat = new THREE.MeshBasicMaterial({ color: 0xffe680 });
bulletMat.color.multiplyScalar(1.7);          // push into HDR so it blooms
const enemyShotMat = new THREE.MeshBasicMaterial({ color: 0xff5b6e });
enemyShotMat.color.multiplyScalar(1.7);
const missileGeo = new THREE.CylinderGeometry(0.25, 0.25, 2.2, 6);
const missileMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, emissive: 0x552200, metalness: 0.6, roughness: 0.4 });

// particle system
const MAX_PARTICLES = 4000;
const pPos = new Float32Array(MAX_PARTICLES * 3);
const pCol = new Float32Array(MAX_PARTICLES * 3);
const particleGeo = new THREE.BufferGeometry();
particleGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
particleGeo.setAttribute("color", new THREE.BufferAttribute(pCol, 3));
const particlePoints = new THREE.Points(particleGeo, new THREE.PointsMaterial({
  size: 2.2, vertexColors: true, transparent: true, opacity: 0.95,
  depthWrite: false, blending: THREE.AdditiveBlending,
}));
particlePoints.frustumCulled = false;
scene.add(particlePoints);
let particles = [];
const _col = new THREE.Color();

function spawnParticles(pos, count, colorHex, spread, life) {
  for (let i = 0; i < count && particles.length < MAX_PARTICLES; i++) {
    particles.push({
      x: pos.x, y: pos.y, z: pos.z,
      vx: rand(-spread, spread), vy: rand(-spread, spread), vz: rand(-spread, spread),
      life: life * rand(0.5, 1), maxLife: life, color: colorHex,
    });
  }
}
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.vx *= 0.94; p.vy *= 0.94; p.vz *= 0.94;
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }
  const n = particles.length;
  for (let i = 0; i < n; i++) {
    const p = particles[i];
    pPos[i * 3] = p.x; pPos[i * 3 + 1] = p.y; pPos[i * 3 + 2] = p.z;
    const f = Math.max(0, p.life / p.maxLife);
    _col.setHex(p.color);
    pCol[i * 3] = _col.r * f; pCol[i * 3 + 1] = _col.g * f; pCol[i * 3 + 2] = _col.b * f;
  }
  particleGeo.setDrawRange(0, n);
  particleGeo.attributes.position.needsUpdate = true;
  particleGeo.attributes.color.needsUpdate = true;
}

// ===================================================================
// Screen feedback
// ===================================================================
const dmgFlash = document.getElementById("damage-flash");
const lockFlash = document.getElementById("lock-flash");
let shake = 0;
let dmgOpacity = 0, lockOpacity = 0;
let hitMarker = 0;
let popups = []; // world-anchored {pos, text, life, color}

function addShake(amount) { shake = Math.min(1.2, shake + amount); }
function flashDamage(amount) { dmgOpacity = Math.min(0.9, dmgOpacity + amount); }
function addPopup(pos, text, color) { popups.push({ pos: pos.clone(), text, life: 1.4, color }); }

// ===================================================================
// Firing
// ===================================================================
function fireCannon() {
  if (player.gunCooldown > 0) return;
  player.gunCooldown = 0.09;
  const fwd = forwardOf(jet, _v);
  for (const off of [-1.5, 1.5]) {
    const right = _v2.set(1, 0, 0).applyQuaternion(jet.quaternion).multiplyScalar(off);
    const mesh = new THREE.Mesh(bulletGeo, bulletMat);
    mesh.position.copy(jet.position).add(right).addScaledVector(fwd, 12);
    mesh.userData = { vel: fwd.clone().multiplyScalar(420 + player.speed), life: 1.6 };
    bullets.push(mesh); scene.add(mesh);
  }
  spawnParticles(_v3.copy(jet.position).addScaledVector(fwd, 14), 2, 0xffd24d, 6, 0.15);
  SFX.gun();
}

function fireMissile() {
  if (player.missileCooldown > 0 || player.missiles <= 0) return;
  player.missiles--;
  player.missileCooldown = 0.6;
  const fwd = forwardOf(jet, _v);
  const mesh = new THREE.Mesh(missileGeo, missileMat);
  mesh.position.copy(jet.position).addScaledVector(fwd, 10);
  mesh.quaternion.copy(jet.quaternion);
  mesh.userData = { dir: fwd.clone(), speed: 170, life: 5, target: player.lockTarget };
  missiles.push(mesh); scene.add(mesh);
  SFX.missile();
}

function enemyFire(e) {
  const dir = _v.copy(jet.position).sub(e.position).normalize();
  const mesh = new THREE.Mesh(bulletGeo, enemyShotMat);
  mesh.position.copy(e.position);
  mesh.userData = { vel: dir.multiplyScalar(180).clone(), life: 3 };
  enemyShots.push(mesh); scene.add(mesh);
}

// ===================================================================
// Enemy spawning / lifecycle
// ===================================================================
let spawnTimer = 0, spawnInterval = 2.4;

function spawnEnemy() {
  const e = makeEnemyJet();
  e.scale.setScalar(3);
  const a = rand(0, Math.PI * 2), dist = rand(750, 1150);
  e.position.set(
    jet.position.x + Math.cos(a) * dist,
    THREE.MathUtils.clamp(jet.position.y + rand(-120, 120), 60, 800),
    jet.position.z + Math.sin(a) * dist
  );
  e.userData = { speed: rand(70, 110), health: 2, fireCooldown: rand(1, 2.5), vel: new THREE.Vector3() };
  enemies.push(e); scene.add(e);
}

function destroyEnemy(i) {
  const e = enemies[i];
  spawnParticles(e.position, 40, 0xff8a3d, 90, 1.2);
  spawnParticles(e.position, 20, 0xffd24d, 60, 1.0);
  addPopup(e.position, "+100", HUD);
  SFX.explosion();
  if (player.lockTarget === e) { player.lockTarget = null; player.lockProgress = 0; }
  scene.remove(e); enemies.splice(i, 1);
  score += 100; kills++;
}

function damagePlayer(amount) {
  if (player.invuln > 0) return;
  player.health -= amount;
  player.invuln = 0.6;
  spawnParticles(jet.position, 10, 0xff5b6e, 40, 0.6);
  flashDamage(0.5);
  addShake(0.6);
  SFX.hit();
  if (player.health <= 0) { player.health = 0; gameOver(); }
}

// ===================================================================
// Input
// ===================================================================
const keys = {};
window.addEventListener("keydown", (e) => {
  keys[e.code] = true;
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab"].includes(e.code) && running) e.preventDefault();
  if (e.code === "Tab" && running) cycleTarget();
  if (!running && e.code === "Enter") startGame();
});
window.addEventListener("keyup", (e) => { keys[e.code] = false; });

function cycleTarget() {
  if (!enemies.length) return;
  const i = enemies.indexOf(player.lockTarget);
  player.lockTarget = enemies[(i + 1) % enemies.length];
  player.lockProgress = 0;
}

// ===================================================================
// Update
// ===================================================================
let running = false, score = 0, kills = 0;
const prevFwd = new THREE.Vector3(0, 0, -1);

function update(dt) {
  // --- fly-by-wire attitude command (authority scales with airspeed) ---
  const pitchRate = 1.4, rollRate = 2.2, yawRate = 0.7;
  let pitch = 0, roll = 0, yaw = 0;
  if (keys["KeyW"] || keys["ArrowUp"]) pitch += 1;
  if (keys["KeyS"] || keys["ArrowDown"]) pitch -= 1;
  if (keys["KeyA"] || keys["ArrowLeft"]) roll += 1;
  if (keys["KeyD"] || keys["ArrowRight"]) roll -= 1;
  if (keys["KeyQ"]) yaw += 1;
  if (keys["KeyE"]) yaw -= 1;

  let speed = Math.hypot(jetBody.velocity.x, jetBody.velocity.y, jetBody.velocity.z);
  const authority = THREE.MathUtils.clamp(speed / 90, 0.3, 1.5);
  jet.rotateX(pitch * pitchRate * dt * authority);
  jet.rotateZ(roll * rollRate * dt * authority);
  jet.rotateY(yaw * yawRate * dt * authority);
  jet.rotateY(roll * 0.9 * dt * authority); // coordinated bank-turn
  jetBody.quaternion.set(jet.quaternion.x, jet.quaternion.y, jet.quaternion.z, jet.quaternion.w);

  player.afterburner = !!(keys["ShiftLeft"] || keys["ShiftRight"]);

  // --- aerodynamic forces (cannon integrates the motion) ---
  const fwd = forwardOf(jet, _v);                              // nose direction
  const up = _v2.set(0, 1, 0).applyQuaternion(jet.quaternion); // wing-lift axis
  const vel = _v3.set(jetBody.velocity.x, jetBody.velocity.y, jetBody.velocity.z);
  const velDir = speed > 1e-3 ? _p.copy(vel).multiplyScalar(1 / speed) : _p.copy(fwd);
  const align = THREE.MathUtils.clamp(fwd.dot(velDir), -1, 1); // 1 = flying where you point

  const thrust = player.afterburner ? T_BOOST : T_CRUISE;
  const dragMag = (DRAG + INDUCED * (1 - align)) * speed * speed;
  // lift rises with airspeed (stalls when slow) and with back-stick (pull G)
  const liftMag = THREE.MathUtils.clamp(speed / 90, 0, 2.4) * GRAV * (1 + 0.6 * Math.max(0, pitch));

  _cf.set(
    fwd.x * thrust - velDir.x * dragMag + up.x * liftMag,
    fwd.y * thrust - velDir.y * dragMag + up.y * liftMag,
    fwd.z * thrust - velDir.z * dragMag + up.z * liftMag
  );
  jetBody.applyForce(_cf);            // at centre of mass — no parasitic torque
  physWorld.step(1 / 120, dt, 4);

  jet.position.set(jetBody.position.x, jetBody.position.y, jetBody.position.z);
  player.speed = speed;
  SFX.setEngine(
    THREE.MathUtils.clamp((speed - player.minSpeed) / (player.boostSpeed - player.minSpeed), 0, 1),
    player.afterburner
  );

  // structural G = wing load factor
  player.gForce += (liftMag / GRAV - player.gForce) * Math.min(1, dt * 6);
  prevFwd.copy(fwd);

  let lowAlt = false;
  if (jet.position.y < 25) {
    jet.position.y = 25; jetBody.position.y = 25;
    if (jetBody.velocity.y < 0) jetBody.velocity.y = 0;
    damagePlayer(20 * dt * 4); lowAlt = true;
  } else if (jet.position.y < 60) lowAlt = true;
  if (jet.position.y > 1200) { jet.position.y = 1200; jetBody.position.y = 1200; }

  const ARENA = 5000;
  if (jet.position.x > ARENA) jet.position.x = -ARENA;
  if (jet.position.x < -ARENA) jet.position.x = ARENA;
  if (jet.position.z > ARENA) jet.position.z = -ARENA;
  if (jet.position.z < -ARENA) jet.position.z = ARENA;
  jetBody.position.set(jet.position.x, jet.position.y, jet.position.z);

  // engine trail + exhaust
  const tail = _v3.copy(jet.position).addScaledVector(fwd, -10);
  spawnParticles(tail, player.afterburner ? 4 : 2,
    player.afterburner ? 0xff8a3d : 0x9fd8ff, 6, player.afterburner ? 0.5 : 0.3);
  const ex = jet.userData.exhaust;
  if (ex) ex.material.opacity = player.afterburner ? rand(0.8, 1) : rand(0.4, 0.6);

  // weapons
  if (keys["Space"]) fireCannon();
  if (keys["KeyF"]) fireMissile();
  player.gunCooldown -= dt;
  player.missileCooldown -= dt;
  if (player.invuln > 0) player.invuln -= dt;

  // --- target lock acquisition (closest to boresight, in front, in range) ---
  acquireLock(fwd, dt);

  // --- spawn ---
  spawnTimer += dt;
  if (spawnTimer >= spawnInterval) {
    spawnTimer = 0; spawnEnemy();
    if (spawnInterval > 0.9) spawnInterval -= 0.04;
  }

  // --- bullets ---
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.position.addScaledVector(b.userData.vel, dt);
    b.userData.life -= dt;
    if (b.userData.life <= 0) { scene.remove(b); bullets.splice(i, 1); continue; }
    for (let j = enemies.length - 1; j >= 0; j--) {
      const e = enemies[j];
      if (b.position.distanceTo(e.position) < 16) {
        e.userData.health--;
        spawnParticles(b.position, 8, 0xffd24d, 30, 0.4);
        hitMarker = 0.12; SFX.hit();
        scene.remove(b); bullets.splice(i, 1);
        if (e.userData.health <= 0) destroyEnemy(j);
        break;
      }
    }
  }

  // --- missiles (homing, prefer locked target) ---
  for (let i = missiles.length - 1; i >= 0; i--) {
    const m = missiles[i];
    let tgt = m.userData.target;
    if (!tgt || !enemies.includes(tgt)) {
      let best = null, bestD = Infinity;
      for (const e of enemies) {
        const d = m.position.distanceTo(e.position);
        if (d < bestD) { bestD = d; best = e; }
      }
      tgt = best; m.userData.target = best;
    }
    if (tgt) {
      const desired = _v2.copy(tgt.position).sub(m.position).normalize();
      m.userData.dir.lerp(desired, Math.min(1, dt * 3)).normalize();
    }
    m.position.addScaledVector(m.userData.dir, m.userData.speed * dt);
    m.quaternion.setFromUnitVectors(_v3.set(0, 1, 0), m.userData.dir);
    m.userData.life -= dt;
    spawnParticles(m.position, 2, 0xffb24d, 8, 0.4);
    if (m.userData.life <= 0) { scene.remove(m); missiles.splice(i, 1); continue; }
    for (let j = enemies.length - 1; j >= 0; j--) {
      const e = enemies[j];
      if (m.position.distanceTo(e.position) < 26) {
        spawnParticles(e.position, 36, 0xff8a3d, 100, 1.2);
        scene.remove(m); missiles.splice(i, 1);
        destroyEnemy(j);
        break;
      }
    }
  }

  // --- enemies ---
  let threat = false;
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    const toPlayer = _v2.copy(jet.position).sub(e.position);
    const d = toPlayer.length();
    _q.setFromUnitVectors(_v3.set(0, 0, -1), toPlayer.clone().normalize());
    e.quaternion.slerp(_q, Math.min(1, dt * 1.2));
    const ef = forwardOf(e, _v3);
    e.userData.vel.copy(ef).multiplyScalar(e.userData.speed);
    e.position.addScaledVector(ef, e.userData.speed * dt);
    spawnParticles(_p.copy(e.position).addScaledVector(ef, -6), 1, 0xff7a3d, 4, 0.25);

    e.userData.fireCooldown -= dt;
    if (e.userData.fireCooldown <= 0 && d < 900) {
      enemyFire(e); e.userData.fireCooldown = rand(1.2, 2.5);
    }
    if (d < 700) threat = true;

    if (d < 24) { spawnParticles(e.position, 30, 0xff8a3d, 90, 1.0); destroyEnemy(i); damagePlayer(25); }
  }

  // --- enemy shots ---
  for (let i = enemyShots.length - 1; i >= 0; i--) {
    const s = enemyShots[i];
    s.position.addScaledVector(s.userData.vel, dt);
    s.userData.life -= dt;
    if (s.userData.life <= 0) { scene.remove(s); enemyShots.splice(i, 1); continue; }
    if (s.position.distanceTo(jet.position) < 14) {
      spawnParticles(s.position, 8, 0xff5b6e, 30, 0.4);
      scene.remove(s); enemyShots.splice(i, 1);
      damagePlayer(10);
    }
  }

  // warnings (audio)
  warnState.threat = threat;
  warnState.lowAlt = lowAlt;
  warnState.lowHealth = player.health <= 30;
  tickWarnAudio(dt);

  // decay feedback timers
  if (hitMarker > 0) hitMarker -= dt;
  shake = Math.max(0, shake - dt * 2);
  dmgOpacity = Math.max(0, dmgOpacity - dt * 1.5);
  lockOpacity = Math.max(0, lockOpacity - dt * 2);
  for (let i = popups.length - 1; i >= 0; i--) {
    popups[i].life -= dt;
    popups[i].pos.y += dt * 12;
    if (popups[i].life <= 0) popups.splice(i, 1);
  }

  updateParticles(dt);
  updateCamera(dt);
}

function acquireLock(fwd, dt) {
  let best = null, bestDot = Math.cos(THREE.MathUtils.degToRad(10));
  for (const e of enemies) {
    const dir = _v3.copy(e.position).sub(jet.position);
    const d = dir.length();
    if (d > 1800) continue;
    dir.normalize();
    const dot = fwd.dot(dir);
    if (dot > bestDot) { bestDot = dot; best = e; }
  }
  // keep a manually-cycled target if still valid & roughly ahead, else auto-pick
  if (player.lockTarget && enemies.includes(player.lockTarget)) {
    const dir = _v3.copy(player.lockTarget.position).sub(jet.position).normalize();
    if (fwd.dot(dir) < 0.2) player.lockTarget = best; // lost it behind us
  } else {
    player.lockTarget = best;
  }
  if (player.lockTarget) {
    const dir = _v3.copy(player.lockTarget.position).sub(jet.position).normalize();
    const aligned = fwd.dot(dir) > Math.cos(THREE.MathUtils.degToRad(8));
    const wasLocked = player.lockProgress >= 1;
    player.lockProgress = aligned
      ? Math.min(1, player.lockProgress + dt * 1.6)
      : Math.max(0, player.lockProgress - dt * 2);
    if (player.lockProgress >= 1 && !wasLocked) { SFX.lock(); lockOpacity = 0.5; }
  } else {
    player.lockProgress = 0;
  }
}

// ===================================================================
// Warning audio cadence
// ===================================================================
const warnState = { threat: false, lowAlt: false, lowHealth: false };
let warnTimer = 0;
function tickWarnAudio(dt) {
  warnTimer -= dt;
  if (warnTimer > 0) return;
  if (warnState.lowAlt) { SFX.warn(); warnTimer = 0.4; }
  else if (warnState.lowHealth) { SFX.warn(); warnTimer = 0.8; }
  else if (warnState.threat) { SFX.warn(); warnTimer = 1.1; }
}

// ===================================================================
// Chase camera — banks with the aircraft, with screen shake
// ===================================================================
const camTarget = new THREE.Vector3();
const camLook = new THREE.Vector3();
const jetUp = new THREE.Vector3();
function updateCamera(dt) {
  const fwd = forwardOf(jet, _v);
  jetUp.set(0, 1, 0).applyQuaternion(jet.quaternion);
  camera.up.lerp(jetUp, Math.min(1, dt * 5)).normalize();
  camTarget.copy(jet.position).addScaledVector(fwd, -42).addScaledVector(jetUp, 14);
  camera.position.lerp(camTarget, Math.min(1, dt * 4));
  if (shake > 0) {
    camera.position.x += rand(-1, 1) * shake * 6;
    camera.position.y += rand(-1, 1) * shake * 6;
    camera.position.z += rand(-1, 1) * shake * 6;
  }
  camLook.copy(jet.position).addScaledVector(fwd, 60);
  camera.lookAt(camLook);
}

// ===================================================================
// HUD drawing
// ===================================================================
function glow(color, blur = 8) { hctx.shadowColor = color; hctx.shadowBlur = blur; }
function noGlow() { hctx.shadowBlur = 0; }
function text(str, x, y, { size = 13, color = HUD, align = "left", weight = "normal" } = {}) {
  hctx.font = `${weight} ${size}px "Courier New", monospace`;
  hctx.textAlign = align; hctx.textBaseline = "middle";
  hctx.fillStyle = color; glow(color, 6);
  hctx.fillText(str, x, y); noGlow();
}

function attitude() {
  const fwd = forwardOf(jet, _v);
  const right = _v2.set(1, 0, 0).applyQuaternion(jet.quaternion);
  const up = _v3.set(0, 1, 0).applyQuaternion(jet.quaternion);
  const pitch = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(fwd.y, -1, 1)));
  const roll = Math.atan2(right.y, up.y); // radians, 0 = wings level
  const hdg = (THREE.MathUtils.radToDeg(Math.atan2(fwd.x, -fwd.z)) + 360) % 360;
  return { pitch, roll, hdg };
}

function drawPitchLadder(cx, cy, pitch, roll) {
  const pxPerDeg = HH / 62;
  hctx.save();
  hctx.translate(cx, cy);
  hctx.rotate(-roll);
  hctx.lineWidth = 1.5;
  for (let a = -90; a <= 90; a += 10) {
    // climb angle 'a' relative to current pitch; above horizon draws upward
    const Y = (pitch - a) * pxPerDeg;
    if (Math.abs(Y) > HH * 0.42) continue;
    const w = a === 0 ? 150 : 70;
    const gap = a === 0 ? 0 : 26;
    const col = a < 0 ? HUD_DIM : HUD;
    hctx.strokeStyle = col; hctx.fillStyle = col; glow(col, 4);
    if (a === 0) {
      hctx.beginPath();
      hctx.moveTo(-w, Y); hctx.lineTo(-26, Y);
      hctx.moveTo(26, Y); hctx.lineTo(w, Y);
      hctx.stroke();
    } else {
      // dashed for negative (dive), solid for positive
      hctx.setLineDash(a < 0 ? [6, 5] : []);
      const tick = a < 0 ? 7 : -7;
      hctx.beginPath();
      hctx.moveTo(-w, Y); hctx.lineTo(-gap, Y); hctx.lineTo(-gap, Y + tick);
      hctx.moveTo(w, Y); hctx.lineTo(gap, Y); hctx.lineTo(gap, Y + tick);
      hctx.stroke();
      hctx.setLineDash([]);
      hctx.font = `11px "Courier New", monospace`;
      hctx.textBaseline = "middle";
      hctx.textAlign = "right"; hctx.fillText(Math.abs(a), -w - 6, Y);
      hctx.textAlign = "left"; hctx.fillText(Math.abs(a), w + 6, Y);
    }
    noGlow();
  }
  hctx.restore();
}

function drawBoresight(cx, cy) {
  hctx.strokeStyle = HUD; hctx.lineWidth = 2; glow(HUD, 6);
  hctx.beginPath();
  hctx.moveTo(cx - 26, cy); hctx.lineTo(cx - 9, cy);
  hctx.moveTo(cx + 26, cy); hctx.lineTo(cx + 9, cy);
  hctx.moveTo(cx, cy - 9); hctx.lineTo(cx, cy - 18);
  hctx.stroke();
  hctx.beginPath(); hctx.arc(cx, cy, 3, 0, Math.PI * 2); hctx.stroke();
  noGlow();
}

function drawRollArc(cx, cy, roll) {
  const r = 150;
  hctx.strokeStyle = HUD_DIM; hctx.lineWidth = 1.5; glow(HUD, 3);
  hctx.beginPath(); hctx.arc(cx, cy, r, Math.PI * 1.25, Math.PI * 1.75); hctx.stroke();
  for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
    const ang = -Math.PI / 2 + THREE.MathUtils.degToRad(a);
    const inR = a === 0 ? r - 12 : r - 7;
    hctx.beginPath();
    hctx.moveTo(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r);
    hctx.lineTo(cx + Math.cos(ang) * inR, cy + Math.sin(ang) * inR);
    hctx.stroke();
  }
  // bank pointer (triangle) rotates opposite to roll
  const ang = -Math.PI / 2 - roll;
  const px = cx + Math.cos(ang) * (r - 14), py = cy + Math.sin(ang) * (r - 14);
  hctx.fillStyle = HUD; glow(HUD, 5);
  hctx.beginPath();
  hctx.moveTo(px, py);
  hctx.lineTo(px + Math.cos(ang - 0.06) * 12, py + Math.sin(ang - 0.06) * 12);
  hctx.lineTo(px + Math.cos(ang + 0.06) * 12, py + Math.sin(ang + 0.06) * 12);
  hctx.closePath(); hctx.fill();
  noGlow();
}

function drawHeadingTape(cx, top, hdg) {
  const w = 360, pxPerDeg = w / 60;
  hctx.save();
  hctx.beginPath(); hctx.rect(cx - w / 2, top - 4, w, 30); hctx.clip();
  hctx.strokeStyle = HUD_DIM; hctx.fillStyle = HUD; hctx.lineWidth = 1; glow(HUD, 3);
  const start = Math.floor((hdg - 30) / 10) * 10;
  for (let d = start; d <= hdg + 30; d += 10) {
    const x = cx + (d - hdg) * pxPerDeg;
    const dd = ((d % 360) + 360) % 360;
    hctx.beginPath(); hctx.moveTo(x, top); hctx.lineTo(x, top + 10); hctx.stroke();
    const label = dd === 0 ? "N" : dd === 90 ? "E" : dd === 180 ? "S" : dd === 270 ? "W" : (dd / 10 | 0);
    hctx.font = `11px "Courier New", monospace`;
    hctx.textAlign = "center"; hctx.textBaseline = "top";
    hctx.fillText(label, x, top + 13);
  }
  noGlow(); hctx.restore();
  // caret + readout
  hctx.fillStyle = HUD; glow(HUD, 6);
  hctx.beginPath();
  hctx.moveTo(cx, top - 5); hctx.lineTo(cx - 6, top - 13); hctx.lineTo(cx + 6, top - 13);
  hctx.closePath(); hctx.fill(); noGlow();
  drawBox(cx - 26, top - 36, 52, 20);
  text(String(Math.round(hdg)).padStart(3, "0"), cx, top - 26, { size: 14, align: "center" });
}

function drawBox(x, y, w, h) {
  hctx.strokeStyle = HUD; hctx.lineWidth = 1.5; glow(HUD, 4);
  hctx.strokeRect(x, y, w, h); noGlow();
}

function drawVTape(x, cy, value, { label, unit, step, range, side, format }) {
  const h = 260, pxPerUnit = h / range;
  hctx.save();
  hctx.beginPath(); hctx.rect(x - (side === "left" ? 70 : 0), cy - h / 2, 70, h); hctx.clip();
  hctx.strokeStyle = HUD_DIM; hctx.fillStyle = HUD; hctx.lineWidth = 1; glow(HUD, 2);
  const start = Math.floor((value - range / 2) / step) * step;
  for (let v = start; v <= value + range / 2; v += step) {
    if (v < 0) continue;
    const y = cy + (value - v) * pxPerUnit;
    const major = v % (step * 5) === 0;
    const len = major ? 12 : 6;
    if (side === "left") {
      hctx.beginPath(); hctx.moveTo(x, y); hctx.lineTo(x - len, y); hctx.stroke();
      if (major) { hctx.font = `10px "Courier New", monospace`; hctx.textAlign = "right"; hctx.textBaseline = "middle"; hctx.fillText(v, x - 14, y); }
    } else {
      hctx.beginPath(); hctx.moveTo(x, y); hctx.lineTo(x + len, y); hctx.stroke();
      if (major) { hctx.font = `10px "Courier New", monospace`; hctx.textAlign = "left"; hctx.textBaseline = "middle"; hctx.fillText(v, x + 14, y); }
    }
  }
  noGlow(); hctx.restore();
  // current value box w/ pointer
  const bw = 64, bh = 24;
  const bx = side === "left" ? x - 70 : x + 6;
  drawBox(bx, cy - bh / 2, bw, bh);
  text(format ? format(value) : String(Math.round(value)), bx + bw / 2, cy, { size: 14, align: "center" });
  // labels
  text(label, side === "left" ? x - 70 : x + 6, cy - h / 2 - 12, { size: 11, color: HUD_DIM });
  if (unit) text(unit, side === "left" ? x - 70 : x + 6, cy + h / 2 + 12, { size: 10, color: HUD_DIM });
}

function drawTargets(cx, cy) {
  const fwd = forwardOf(jet, _v);
  const bulletSpeed = 420 + player.speed;
  for (const e of enemies) {
    const s = toScreen(e.position);
    const dist = e.position.distanceTo(jet.position);
    const isLock = e === player.lockTarget;
    const col = isLock ? DANGER : HUD;
    if (!s.behind && s.x > 0 && s.x < HW && s.y > 0 && s.y < HH) {
      const size = THREE.MathUtils.clamp(2400 / dist, 14, 70);
      hctx.strokeStyle = col; hctx.lineWidth = isLock ? 2 : 1.3; glow(col, isLock ? 8 : 3);
      const h = size / 2;
      if (isLock) {
        // closing brackets driven by lock progress
        const ext = THREE.MathUtils.lerp(size, 6, player.lockProgress);
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          hctx.beginPath();
          hctx.moveTo(s.x + sx * h, s.y + sy * h - sy * Math.min(ext, h));
          hctx.lineTo(s.x + sx * h, s.y + sy * h);
          hctx.lineTo(s.x + sx * h - sx * Math.min(ext, h), s.y + sy * h);
          hctx.stroke();
        }
      } else {
        hctx.strokeRect(s.x - h, s.y - h, size, size);
      }
      noGlow();
      text(`${(dist / 30 | 0)}`, s.x + h + 4, s.y - h, { size: 10, color: col });
      if (isLock) {
        text(player.lockProgress >= 1 ? "LOCK" : "SCAN", s.x - h, s.y + h + 10, { size: 11, color: col });
        // lead pipper (gun solution)
        const t = dist / bulletSpeed;
        const lead = _v2.copy(e.position).addScaledVector(e.userData.vel, t);
        const ls = toScreen(lead);
        if (!ls.behind) {
          hctx.strokeStyle = WARN; hctx.lineWidth = 1.5; glow(WARN, 5);
          hctx.beginPath(); hctx.arc(ls.x, ls.y, 7, 0, Math.PI * 2); hctx.stroke();
          hctx.beginPath(); hctx.moveTo(ls.x - 11, ls.y); hctx.lineTo(ls.x - 7, ls.y);
          hctx.moveTo(ls.x + 11, ls.y); hctx.lineTo(ls.x + 7, ls.y); hctx.stroke();
          noGlow();
        }
      }
    } else if (isLock) {
      // off-screen direction arrow toward locked target
      const ang = Math.atan2(s.y - cy, s.x - cx) + (s.behind ? Math.PI : 0);
      const ax = cx + Math.cos(ang) * 170, ay = cy + Math.sin(ang) * 170;
      hctx.fillStyle = DANGER; glow(DANGER, 6);
      hctx.save(); hctx.translate(ax, ay); hctx.rotate(ang);
      hctx.beginPath(); hctx.moveTo(14, 0); hctx.lineTo(-6, -7); hctx.lineTo(-6, 7); hctx.closePath(); hctx.fill();
      hctx.restore(); noGlow();
    }
  }
}

function drawRadar(cx, cy, r) {
  hctx.strokeStyle = HUD_DIM; hctx.lineWidth = 1.5; glow(HUD, 3);
  hctx.beginPath(); hctx.arc(cx, cy, r, 0, Math.PI * 2); hctx.stroke();
  hctx.beginPath(); hctx.arc(cx, cy, r * 0.5, 0, Math.PI * 2); hctx.stroke();
  hctx.beginPath();
  hctx.moveTo(cx - r, cy); hctx.lineTo(cx + r, cy);
  hctx.moveTo(cx, cy - r); hctx.lineTo(cx, cy + r); hctx.stroke();
  noGlow();
  // sweep
  const sweep = (performance.now() / 1000 * 1.2) % (Math.PI * 2);
  hctx.strokeStyle = HUD; hctx.lineWidth = 2; glow(HUD, 6);
  hctx.beginPath(); hctx.moveTo(cx, cy);
  hctx.lineTo(cx + Math.cos(sweep - Math.PI / 2) * r, cy + Math.sin(sweep - Math.PI / 2) * r);
  hctx.stroke(); noGlow();

  const { hdg } = attitude();
  const hr = THREE.MathUtils.degToRad(hdg);
  const cos = Math.cos(-hr), sin = Math.sin(-hr); // rotate so heading = up
  const RANGE = 2200;
  for (const e of enemies) {
    let dx = e.position.x - jet.position.x;
    let dz = e.position.z - jet.position.z;
    const d = Math.hypot(dx, dz);
    if (d > RANGE) continue;
    // world: x east, -z north. radar up = heading.
    let rx = dx, ry = -dz; // map to up=north
    const px = rx * cos - ry * sin, py = rx * sin + ry * cos;
    const sx = cx + (px / RANGE) * r, sy = cy - (py / RANGE) * r;
    const lock = e === player.lockTarget;
    hctx.fillStyle = lock ? DANGER : "#ff8a3d"; glow(hctx.fillStyle, lock ? 6 : 3);
    hctx.beginPath(); hctx.arc(sx, sy, lock ? 4 : 3, 0, Math.PI * 2); hctx.fill(); noGlow();
  }
  // player triangle at center
  hctx.fillStyle = HUD; glow(HUD, 5);
  hctx.beginPath(); hctx.moveTo(cx, cy - 6); hctx.lineTo(cx - 4, cy + 4); hctx.lineTo(cx + 4, cy + 4);
  hctx.closePath(); hctx.fill(); noGlow();
  text("RADAR", cx, cy + r + 12, { size: 10, color: HUD_DIM, align: "center" });
}

function drawWeapons(x, y) {
  text("GUN", x, y, { size: 12, color: HUD });
  text(player.gunCooldown > 0 ? "····" : "RDY", x + 52, y, { size: 12, color: player.gunCooldown > 0 ? HUD_DIM : HUD });
  // missile pips
  text("MSL", x, y + 24, { size: 12, color: HUD });
  for (let i = 0; i < 6; i++) {
    const px = x + 50 + i * 16;
    const has = i < player.missiles;
    hctx.fillStyle = has ? WARN : "rgba(120,120,120,0.3)";
    if (has) glow(WARN, 4);
    hctx.beginPath();
    hctx.moveTo(px, y + 18); hctx.lineTo(px + 4, y + 30); hctx.lineTo(px - 4, y + 30);
    hctx.closePath(); hctx.fill(); noGlow();
  }
  // weapon mode
  const mode = player.lockTarget && player.lockProgress >= 1 ? "MSL LOCK" : "GUNS";
  text(mode, x, y + 50, { size: 12, color: mode === "MSL LOCK" ? DANGER : HUD });
}

function drawWarnings(cx, cy) {
  const blink = Math.floor(performance.now() / 250) % 2 === 0;
  let yy = cy + 120;
  const flash = (msg, color) => {
    if (blink) {
      hctx.font = `bold 18px "Courier New", monospace`;
      hctx.textAlign = "center"; hctx.textBaseline = "middle";
      hctx.fillStyle = color; glow(color, 10);
      hctx.fillText(msg, cx, yy); noGlow();
    }
    yy += 26;
  };
  if (warnState.lowAlt) flash("▲ PULL UP ▲", DANGER);
  if (warnState.lowHealth) flash("⚠ HULL CRITICAL ⚠", DANGER);
  if (warnState.threat && !warnState.lowAlt) flash("◆ THREAT ◆", WARN);
}

function drawHUD() {
  hctx.clearRect(0, 0, HW, HH);
  if (!running) return;

  const { pitch, roll, hdg } = attitude();
  // anchor center on the projected nose for a true HUD feel
  const nose = toScreen(_v.copy(jet.position).addScaledVector(forwardOf(jet, _v2), 200));
  let cx = HW / 2, cy = HH / 2;
  if (!nose.behind) {
    cx = THREE.MathUtils.clamp(nose.x, HW * 0.3, HW * 0.7);
    cy = THREE.MathUtils.clamp(nose.y, HH * 0.3, HH * 0.7);
  }

  drawPitchLadder(cx, cy, pitch, roll);
  drawBoresight(cx, cy);
  drawRollArc(cx, cy, roll);
  drawHeadingTape(HW / 2, 50, hdg);

  drawVTape(120, HH / 2, player.speed * 3.2, { label: "KCAS", unit: "", step: 50, range: 600, side: "left" });
  drawVTape(HW - 120, HH / 2, jet.position.y * 30, { label: "ALT", unit: "ft", step: 1000, range: 12000, side: "right" });

  drawTargets(cx, cy);
  drawRadar(110, HH - 110, 70);
  drawWeapons(HW - 230, HH - 110);
  drawWarnings(cx, cy);

  // top-left status block
  text("F-117 NIGHTHAWK", 24, 26, { size: 14, weight: "bold" });
  text(`SCORE ${score}`, 24, 48, { size: 13, color: WARN });
  text(`KILLS ${kills}   BOGEYS ${enemies.length}`, 24, 68, { size: 12, color: HUD_DIM });

  // G + throttle (bottom center)
  const bcx = HW / 2;
  text(`${player.gForce.toFixed(1)} G`, bcx - 90, HH - 40, { size: 14, color: player.gForce > 7 ? DANGER : HUD, align: "center" });
  // throttle bar
  const tbx = bcx - 50, tbw = 180, tby = HH - 46;
  hctx.strokeStyle = HUD_DIM; hctx.lineWidth = 1; hctx.strokeRect(tbx, tby, tbw, 10);
  const thr = (player.speed - player.minSpeed) / (player.boostSpeed - player.minSpeed);
  hctx.fillStyle = player.afterburner ? "#ff8a3d" : HUD; glow(hctx.fillStyle, 5);
  hctx.fillRect(tbx, tby, tbw * thr, 10); noGlow();
  text(player.afterburner ? "A/B" : "THR", tbx + tbw + 8, tby + 5, { size: 11, color: player.afterburner ? "#ff8a3d" : HUD_DIM });

  // hull bar
  const hbx = bcx - 50, hbw = 180, hby = HH - 28;
  hctx.strokeStyle = HUD_DIM; hctx.lineWidth = 1; hctx.strokeRect(hbx, hby, hbw, 10);
  const hcol = player.health > 40 ? HUD : DANGER;
  hctx.fillStyle = hcol; glow(hcol, 5);
  hctx.fillRect(hbx, hby, hbw * (player.health / 100), 10); noGlow();
  text("HULL", hbx - 8, hby + 5, { size: 11, color: HUD_DIM, align: "right" });

  // hit marker
  if (hitMarker > 0) {
    hctx.strokeStyle = "#ffffff"; hctx.lineWidth = 2; glow("#ffffff", 6);
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      hctx.beginPath();
      hctx.moveTo(cx + dx * 8, cy + dy * 8); hctx.lineTo(cx + dx * 16, cy + dy * 16); hctx.stroke();
    }
    noGlow();
  }

  // world-anchored popups
  for (const p of popups) {
    const s = toScreen(p.pos);
    if (s.behind) continue;
    hctx.globalAlpha = Math.min(1, p.life);
    text(p.text, s.x, s.y, { size: 16, color: p.color, align: "center", weight: "bold" });
    hctx.globalAlpha = 1;
  }

  // feedback overlays via DOM
  dmgFlash.style.opacity = dmgOpacity;
  lockFlash.style.opacity = lockOpacity;
}

// ===================================================================
// Game flow + loop
// ===================================================================
const el = {
  overlay: document.getElementById("overlay"),
  overlayMsg: document.getElementById("overlay-msg"),
};
const clock = new THREE.Clock();
function clearGroup(arr) { for (const o of arr) scene.remove(o); arr.length = 0; }

function startGame() {
  SFX.init();
  score = 0; kills = 0;
  jet.position.set(0, 300, 0);
  jet.quaternion.identity();
  jetBody.position.set(0, 300, 0);
  jetBody.quaternion.set(0, 0, 0, 1);
  jetBody.velocity.set(0, 0, -90);   // already moving forward
  jetBody.angularVelocity.set(0, 0, 0);
  jetBody.force.set(0, 0, 0);
  jetBody.torque.set(0, 0, 0);
  player.speed = 90; player.health = 100; player.missiles = 6;
  player.invuln = 1.0; player.gunCooldown = 0; player.missileCooldown = 0;
  player.lockTarget = null; player.lockProgress = 0; player.gForce = 1;
  prevFwd.set(0, 0, -1).applyQuaternion(jet.quaternion);
  clearGroup(bullets); clearGroup(missiles); clearGroup(enemies); clearGroup(enemyShots);
  particles = []; particleGeo.setDrawRange(0, 0);
  popups = []; shake = 0; dmgOpacity = 0; lockOpacity = 0; hitMarker = 0;
  spawnTimer = 0; spawnInterval = 2.4;
  buildClouds();
  el.overlay.classList.add("hidden");
  running = true;
  clock.getDelta();
}

function gameOver() {
  running = false;
  spawnParticles(jet.position, 80, 0xff8a3d, 140, 1.6);
  SFX.explosion(); SFX.stopEngine(); addShake(1.2);
  el.overlayMsg.innerHTML =
    `Nighthawk down.<br>Final score <b>${score}</b> &nbsp;·&nbsp; ${kills} confirmed kill${kills === 1 ? "" : "s"}.`;
  document.getElementById("start-btn").textContent = "RE-ENGAGE";
  setTimeout(() => el.overlay.classList.remove("hidden"), 700);
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (running) update(dt);
  else updateParticles(dt);
  composer.render();
  drawHUD();
}

document.getElementById("start-btn").addEventListener("click", startGame);

buildClouds();
jet.position.set(0, 300, 0);
updateCamera(1);
animate();
