// three.js での見た目づくり。ゲームのルールは持たない。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { C, H, RARITY, GUNS } from './defs.js';
import { HN, HS, HO, rng } from './world.js';

const V = THREE.Vector3, M4 = THREE.Matrix4, Q = THREE.Quaternion, E3 = THREE.Euler;
const tint = (g, c) => {
  const col = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
};
const box = (w, h, d, x, y, z, c, rx = 0, ry = 0, rz = 0) => tint(new THREE.BoxGeometry(w, h, d).applyMatrix4(new M4().compose(new V(x, y, z), new Q().setFromEuler(new E3(rx, ry, rz)), new V(1, 1, 1))), c);
const rbox = (w, h, d, x, y, z, c, r = 0.06) => tint(new RoundedBoxGeometry(w, h, d, 2, r).translate(x, y, z), c);
const flat = (g) => (g.index ? g.toNonIndexed() : g);
const merge = (l) => mergeGeometries(l.map((g) => { g = flat(g); g.deleteAttribute('uv'); return g; }));
const put = (g, x, y, z, c, sx = 1, sy = 1, sz = 1) => tint(g.scale(sx, sy, sz).translate(x, y, z), c);

export const PAINT = ['#e0a865', '#f2efe4', '#f58f6c', '#7cc6d6', '#f4cf6b', '#9a8fd8'];
export const SKINS = [
  { main: '#ff7a2f', sub: '#fff1dc', dark: '#3b2a4a', kind: 'fox' },
  { main: '#2f8cff', sub: '#eaf6ff', dark: '#1b2c56', kind: 'astro' },
  { main: '#35c46a', sub: '#ffe98a', dark: '#1f4a3c', kind: 'dino' },
  { main: '#f45da0', sub: '#ffe3f0', dark: '#4b2450', kind: 'bunny' },
];

// ---------- 建築パーツ ----------
function wallGeo(v) {
  const g = [], plank = (x0, x1, y0, y1, s) => {
    const n = Math.max(1, Math.round((y1 - y0) / 0.53)), h = (y1 - y0) / n;
    for (let i = 0; i < n; i++) g.push(box(x1 - x0, h - 0.035, 0.12, (x0 + x1) / 2, y0 + h * (i + 0.5), 0, (i + s) % 2 ? '#ffffff' : '#e9e4da'));
    g.push(box(x1 - x0, y1 - y0, 0.07, (x0 + x1) / 2, (y0 + y1) / 2, 0, '#8d8375'));
  };
  if (!v) plank(0, C, 0, H, 0);
  if (v === 1) { plank(0, 1.2, 0, H, 0); plank(2.8, C, 0, H, 0); plank(1.2, 2.8, 2.45, H, 1); for (const x of [1.2, 2.8]) g.push(box(0.14, 2.5, 0.26, x, 1.25, 0, '#6b5340')); g.push(box(1.74, 0.16, 0.26, 2, 2.5, 0, '#6b5340')); }
  if (v === 2) { plank(0, 1.2, 0, H, 0); plank(2.8, C, 0, H, 0); plank(1.2, 2.8, 0, 1.1, 1); plank(1.2, 2.8, 2.2, H, 1); for (const y of [1.1, 2.2]) g.push(box(1.8, 0.12, 0.28, 2, y, 0, '#6b5340')); for (const x of [1.2, 2.8]) g.push(box(0.12, 1.2, 0.28, x, 1.65, 0, '#6b5340')); }
  for (const x of [0.07, C - 0.07]) g.push(box(0.16, H, 0.2, x, H / 2, 0, '#b59a7a'));
  g.push(box(C, 0.14, 0.2, C / 2, H - 0.07, 0, '#b59a7a'));
  return merge(g);
}
function floorGeo() {
  const g = []; for (let i = 0; i < 6; i++) g.push(box(C - 0.02, 0.18, C / 6 - 0.04, C / 2, -0.04, (i + 0.5) * C / 6, i % 2 ? '#fff6e6' : '#e6dac6'));
  g.push(box(C, 0.1, C, C / 2, -0.06, C / 2, '#8d7a62')); return merge(g);
}
function rampGeo() { // 基準の向き: +x へ上る
  const L = Math.hypot(C, H), a = Math.atan2(H, C), g = [];
  for (let i = 0; i < 8; i++) { const k = (i + 0.5) / 8; g.push(box(L / 8 - 0.05, 0.14, C - 0.06, k * C + 0.045, k * H - 0.055, C / 2, i % 2 ? '#ffffff' : '#e6dccb', 0, 0, a)); }
  for (const z of [0.14, C - 0.14]) g.push(box(L, 0.2, 0.16, C / 2 + 0.08, H / 2 - 0.14, z, '#a8855e', 0, 0, a));
  return merge(g);
}
class Pool { // 同じ形を1回の描画でまとめて出す
  constructor(scene, geo, cap, mat) {
    this.m = new THREE.InstancedMesh(geo, mat, cap); this.m.count = 0; this.m.frustumCulled = false; this.m.castShadow = this.m.receiveShadow = true;
    this.m.setColorAt(0, new THREE.Color(1, 1, 1)); this.cap = cap; this.keys = []; this.idx = new Map(); scene.add(this.m);
  }
  set(k, mat, col) {
    let i = this.idx.get(k);
    if (i === undefined) { if (this.m.count >= this.cap) return; i = this.m.count++; this.idx.set(k, i); this.keys[i] = k; }
    if (mat) { this.m.setMatrixAt(i, mat); this.m.instanceMatrix.needsUpdate = true; }
    if (col) { this.m.setColorAt(i, col); this.m.instanceColor.needsUpdate = true; }
  }
  del(k) {
    const i = this.idx.get(k); if (i === undefined) return;
    const l = --this.m.count, t = new M4(), c = new THREE.Color();
    if (i !== l) { this.m.getMatrixAt(l, t); this.m.setMatrixAt(i, t); this.m.getColorAt(l, c); this.m.setColorAt(i, c); const lk = this.keys[l]; this.keys[i] = lk; this.idx.set(lk, i); }
    this.idx.delete(k); this.m.instanceMatrix.needsUpdate = true; this.m.instanceColor.needsUpdate = true;
  }
}

// ---------- 武器・アイテム ----------
const geoCache = {};
export function itemGeo(k) {
  if (geoCache[k]) return geoCache[k];
  const d = '#2a3140', m = '#566173', w = '#a8683a', g = [];
  if (k === 'pistol') g.push(box(0.07, 0.1, 0.34, 0, 0.05, -0.12, m), box(0.06, 0.17, 0.09, 0, -0.06, 0.01, d, 0.25));
  else if (k === 'smg') g.push(box(0.09, 0.13, 0.42, 0, 0.04, -0.14, m), box(0.04, 0.04, 0.16, 0, 0.05, -0.42, d), box(0.06, 0.26, 0.07, 0, -0.12, -0.18, d), box(0.06, 0.15, 0.08, 0, -0.07, 0.03, d, 0.25));
  else if (k === 'sg') g.push(box(0.06, 0.06, 0.8, 0, 0.08, -0.36, d), box(0.1, 0.09, 0.28, 0, 0.01, -0.42, w), box(0.09, 0.13, 0.26, 0, 0.05, 0, m), box(0.07, 0.13, 0.3, 0, -0.02, 0.24, w, -0.2));
  else if (k === 'ar') g.push(box(0.09, 0.14, 0.5, 0, 0.05, -0.12, m), box(0.045, 0.045, 0.36, 0, 0.06, -0.52, d), box(0.1, 0.1, 0.2, 0, 0.05, -0.4, d), box(0.06, 0.24, 0.1, 0, -0.1, -0.16, d, -0.25), box(0.07, 0.14, 0.28, 0, 0.01, 0.24, d), box(0.04, 0.07, 0.16, 0, 0.15, -0.1, d));
  else if (k === 'sniper') g.push(box(0.05, 0.05, 0.85, 0, 0.06, -0.62, d), box(0.09, 0.13, 0.55, 0, 0.04, -0.06, '#58704a'), box(0.08, 0.16, 0.3, 0, -0.01, 0.32, '#58704a'), put(new THREE.CylinderGeometry(0.045, 0.045, 0.34, 8).rotateX(Math.PI / 2), 0, 0.17, -0.06, d), box(0.1, 0.05, 0.08, 0, 0.06, -1.05, m));
  else if (k === 'pick') g.push(box(0.05, 0.05, 0.85, 0, 0, -0.3, w), box(0.05, 0.62, 0.1, 0, 0, -0.68, '#8fa3b8'), box(0.05, 0.14, 0.14, 0, 0.34, -0.63, '#c8d6e4', 0.5), box(0.05, 0.14, 0.14, 0, -0.34, -0.63, '#c8d6e4', -0.5));
  else if (k === 'build') g.push(box(0.02, 0.36, 0.5, 0, 0.02, -0.2, '#2f6fd0'), box(0.03, 0.05, 0.4, 0, 0.1, -0.2, '#dbeaff'), box(0.03, 0.25, 0.04, 0, -0.02, -0.3, '#dbeaff'));
  else if (k === 'shield') g.push(put(new THREE.CylinderGeometry(0.13, 0.15, 0.3, 8), 0, 0, 0, '#36bdff'), put(new THREE.CylinderGeometry(0.06, 0.09, 0.12, 8), 0, 0.2, 0, '#b9ecff'), put(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 8), 0, 0.28, 0, '#e9eef5'));
  else if (k === 'med') g.push(box(0.44, 0.3, 0.2, 0, 0, 0, '#f6f7f9'), box(0.2, 0.07, 0.22, 0, 0, 0, '#f0413e'), box(0.07, 0.2, 0.22, 0, 0, 0, '#f0413e'), box(0.16, 0.05, 0.06, 0, 0.17, 0, d));
  else for (let i = 0; i < 3; i++) g.push(box(0.5, 0.08, 0.14, 0, i * 0.09 - 0.05, (i % 2) * 0.1 - 0.05, i % 2 ? '#d79a55' : '#b87a3c', 0, i * 0.35));
  return (geoCache[k] = merge(g));
}

// ---------- キャラクター ----------
const toon = (o = {}) => new THREE.MeshLambertMaterial({ vertexColors: true, ...o });
export class Hero {
  constructor(i) {
    const s = SKINS[i], skin = '#ffd0a6', r = rbox, mat = (this.mat = toon());
    this.g = new THREE.Group(); this.body = new THREE.Group(); this.g.add(this.body);
    const mesh = (l, x = 0, y = 0, z = 0, p = this.body) => { const m = new THREE.Mesh(merge(l), mat); m.position.set(x, y, z); m.castShadow = true; p.add(m); return m; };
    mesh([r(0.52, 0.56, 0.32, 0, 1.08, 0, s.main), r(0.54, 0.14, 0.34, 0, 0.84, 0, s.dark, 0.04), r(0.3, 0.28, 0.06, 0, 1.12, -0.16, s.sub, 0.03), r(0.36, 0.42, 0.18, 0, 1.12, 0.24, s.dark), r(0.24, 0.12, 0.06, 0, 1.02, 0.34, s.sub, 0.03)]);
    const h = [r(0.42, 0.4, 0.4, 0, 0.2, 0, skin, 0.12)], eye = (x) => h.push(box(0.055, 0.1, 0.02, x, 0.2, -0.2, '#26202e'));
    if (s.kind === 'astro') h.push(r(0.5, 0.48, 0.46, 0, 0.22, 0.03, s.sub, 0.14), r(0.4, 0.24, 0.1, 0, 0.22, -0.2, '#1d2f57', 0.05), box(0.14, 0.04, 0.02, -0.08, 0.28, -0.255, '#9be1ff'), box(0.03, 0.2, 0.03, 0.2, 0.52, 0.05, s.main), r(0.08, 0.08, 0.08, 0.2, 0.62, 0.05, '#ffcf3f', 0.03));
    else {
      eye(-0.09); eye(0.09); h.push(r(0.48, 0.22, 0.46, 0, 0.36, 0.02, s.main, 0.1), r(0.48, 0.4, 0.2, 0, 0.2, 0.15, s.main, 0.08));
      if (s.kind === 'fox') for (const x of [-0.15, 0.15]) h.push(put(new THREE.ConeGeometry(0.1, 0.24, 4), x, 0.56, 0.04, s.main), put(new THREE.ConeGeometry(0.055, 0.14, 4), x, 0.54, -0.01, s.sub));
      if (s.kind === 'bunny') for (const x of [-0.11, 0.11]) h.push(r(0.11, 0.42, 0.08, x, 0.64, 0.06, s.main, 0.035), r(0.05, 0.3, 0.03, x, 0.63, 0.015, s.sub, 0.012));
      if (s.kind === 'dino') for (let k = 0; k < 4; k++) h.push(put(new THREE.ConeGeometry(0.08, 0.18, 4), 0, 0.52 - k * 0.12, 0.02 + k * 0.1, s.sub));
    }
    this.head = mesh(h, 0, 1.36, 0);
    this.legs = [-0.13, 0.13].map((x) => mesh([r(0.2, 0.62, 0.22, 0, -0.3, 0, s.dark), r(0.22, 0.16, 0.32, 0, -0.7, -0.04, s.sub)], x, 0.79, 0));
    this.arms = new THREE.Group(); this.arms.position.set(0, 1.3, 0); this.body.add(this.arms);
    const arm = [r(0.16, 0.5, 0.17, 0, -0.2, 0, s.main), r(0.15, 0.14, 0.16, 0, -0.48, 0, s.sub, 0.05)];
    this.armR = mesh(arm.map((g) => g.clone()), 0.33, 0, 0, this.arms); this.armL = mesh(arm, -0.33, 0, 0, this.arms);
    this.hand = new THREE.Group(); this.arms.add(this.hand); this.item = new THREE.Mesh(itemGeo('pick'), toon()); this.item.castShadow = true; this.hand.add(this.item); this.ik = 'pick';
    const gl = []; for (let k = 0; k < 8; k++) gl.push(tint(new THREE.SphereGeometry(1.7, 3, 4, k * Math.PI / 4, Math.PI / 4, 0, Math.PI / 2.6).translate(0, 1.15, 0), k % 2 ? s.main : s.sub)); gl.push(box(0.05, 1.3, 0.05, 0, 2.3, 0, '#e8e3da'));
    this.glider = new THREE.Mesh(merge(gl), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); this.glider.castShadow = true; this.glider.position.y = -0.1; this.g.add(this.glider); this.glider.visible = false;
    this.t = Math.random() * 9; this.sw = 0; this.kick = 0; this.sp = 0; this.p = null; this.flash = 0;
  }
  update(p, dt) { // p: {x,y,z,yaw,pitch,mode,w,fl,alive}
    this.g.visible = p.alive && p.mode > 0; if (!this.g.visible) { this.p = null; return; }
    const l = this.p || p, vx = (p.x - l.x) / Math.max(dt, 0.001), vz = (p.z - l.z) / Math.max(dt, 0.001); this.p = { x: p.x, y: p.y, z: p.z };
    this.sp += (Math.min(9, Math.hypot(vx, vz)) - this.sp) * Math.min(1, dt * 10);
    this.g.position.set(p.x, p.y, p.z); this.g.rotation.y = p.yaw; this.t += dt * (3 + this.sp * 1.25);
    const fwd = -(vx * Math.sin(p.yaw) + vz * Math.cos(p.yaw)) < -0.5 ? -1 : 1, air = p.mode < 3, jump = p.fl & 2, k = Math.min(1, this.sp / 5), s = Math.sin(this.t) * 0.85 * k;
    this.glider.visible = p.mode === 2;
    this.body.rotation.x = p.mode === 1 ? -1.25 : 0; this.body.position.y = p.mode === 1 ? 0.7 : Math.abs(Math.cos(this.t)) * 0.06 * k;
    this.legs[0].rotation.x = air ? 0.25 + Math.sin(this.t) * 0.1 : jump ? 0.7 : s * fwd; this.legs[1].rotation.x = air ? -0.15 : jump ? -0.35 : -s * fwd;
    this.head.rotation.x = p.pitch * 0.6;
    if (p.w !== this.ik) { this.ik = p.w; this.item.geometry = itemGeo(p.w); }
    this.sw = Math.max(0, this.sw - dt * 3.2); this.kick = Math.max(0, this.kick - dt * 8); this.item.visible = !air;
    const gun = GUNS[p.w], heal = p.fl & 4;
    this.arms.rotation.x = air || !gun ? 0 : p.pitch;
    if (air) { this.armR.rotation.set(p.mode === 2 ? 2.9 : 0, 0, p.mode === 2 ? 0.25 : 1.3); this.armL.rotation.set(p.mode === 2 ? 2.9 : 0, 0, p.mode === 2 ? -0.25 : -1.3); }
    else if (gun) { this.armR.rotation.set(1.35 + this.kick * 0.15, 0, -0.2); this.armL.rotation.set(1.45, 0, 0.62); this.hand.position.set(0.24, -0.1, -0.5 + this.kick * 0.09); this.hand.rotation.set(this.kick * 0.1, 0, 0); }
    else if (heal || p.w === 'shield' || p.w === 'med') { const q = heal ? 0.3 + Math.sin(this.t * 2) * 0.1 : 0; this.armR.rotation.set(1.3 + q, 0, -0.5); this.armL.rotation.set(1.2, 0, 0.5); this.hand.position.set(0, 0.02 + q * 0.4, -0.45); this.hand.rotation.set(q, 0, 0); }
    else { const a = this.sw > 0 ? Math.sin(this.sw * Math.PI) * 1.5 : 0; this.armR.rotation.set(0.9 + a - s * 0.25, 0, 0); this.armL.rotation.set(s * 0.7, 0, -0.08); this.hand.position.set(0.33, -0.3 + a * 0.3, -0.4); this.hand.rotation.set(0.6 + a * 0.5 - (this.sw > 0 ? 0.9 : 0), 0, 0); }
    this.flash = Math.max(0, this.flash - dt * 6); this.mat.emissive.setRGB(this.flash * 0.7, this.flash * 0.15, this.flash * 0.1);
  }
  muzzle(out) { this.item.updateWorldMatrix(true, false); return out.set(0, 0.06, this.ik === 'sniper' ? -1.05 : this.ik === 'pistol' ? -0.3 : -0.7).applyMatrix4(this.item.matrixWorld); }
}

// ---------- 全体 ----------
export class View {
  constructor(canvas, low) {
    this.low = low;
    this.r = new THREE.WebGLRenderer({ canvas, antialias: !low, powerPreference: 'high-performance' });
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap; this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.15;
    this.cam = new THREE.PerspectiveCamera(70, 1, 0.1, 700); this.cam.rotation.order = 'YXZ';
    this.ratio = Math.min(devicePixelRatio || 1, low ? 1.5 : 2); this.resize();
  }
  resize() { const w = innerWidth, h = innerHeight; this.r.setPixelRatio(this.ratio); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
  load(w) {
    if (this.s) this.s.traverse((o) => { if (o.isMesh && !Object.values(geoCache).includes(o.geometry)) o.geometry.dispose(); });
    const s = (this.s = new THREE.Scene()); this.w = w; s.fog = new THREE.Fog('#a9dcf5', 110, 420);
    s.add(new THREE.HemisphereLight('#d9f1ff', '#8aa05a', 1.7));
    const sun = (this.sun = new THREE.DirectionalLight('#fff0cf', 2.7)); sun.castShadow = true; sun.shadow.mapSize.setScalar(this.low ? 1024 : 2048);
    const c = sun.shadow.camera; c.left = c.bottom = -42; c.right = c.top = 42; c.near = 1; c.far = 200; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05; s.add(sun, sun.target);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 24, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p;void main(){float h=clamp(p.y,0.,1.);vec3 c=mix(vec3(.66,.88,.97),vec3(.16,.47,.86),pow(h,.55));float s=max(dot(normalize(p),normalize(vec3(.5,.8,.35))),0.);c+=vec3(1.,.85,.5)*(pow(s,400.)*1.5+pow(s,12.)*.18);gl_FragColor=vec4(c,1.);}' })); this.sky = sky; s.add(sky);
    this.terrain(); this.props();
    const pm = toon({ side: THREE.DoubleSide });
    this.pools = { w0: new Pool(s, wallGeo(0), 900, pm), w1: new Pool(s, wallGeo(1), 120, pm), w2: new Pool(s, wallGeo(2), 300, pm), f0: new Pool(s, floorGeo(), 600, pm), r0: new Pool(s, rampGeo(), 400, pm) };
    for (const p of w.pieces.values()) this.piece(p);
    this.pops = [];
    this.heroes = [0, 1, 2, 3].map((i) => { const h = new Hero(i); s.add(h.g); h.g.visible = false; return h; });
    this.items = new Map(); this.fx();
    const gm = (this.ghostMat = new THREE.MeshBasicMaterial({ color: '#4cc3ff', transparent: true, opacity: 0.38, depthWrite: false }));
    this.ghosts = { w: new THREE.Mesh(this.pools.w0.m.geometry, gm), f: new THREE.Mesh(this.pools.f0.m.geometry, gm), r: new THREE.Mesh(this.pools.r0.m.geometry, gm) };
    for (const k in this.ghosts) { this.ghosts[k].visible = false; s.add(this.ghosts[k]); }
    this.storm = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 130, 72, 1, true), new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 u;varying float y;void main(){u=uv;y=position.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;varying float y;uniform float t;void main(){float a=sin(u.x*150.+y*.12+t*1.4)*.5+.5;float b=sin(u.x*62.-y*.2-t*.9)*.5+.5;float k=.3+.16*a*b;k*=smoothstep(65.,20.,y);gl_FragColor=vec4(mix(vec3(.45,.2,.95),vec3(.86,.45,1.),a*b),k);}' })); this.storm.position.y = 50; this.storm.visible = false; s.add(this.storm);
    this.ship(); s.add(this.bus); this.bus.visible = false;
  }
  terrain() {
    const { w, s } = this, n = HN + 1, pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3), idx = [], c = new THREE.Color(), r = rng(w.seed + 5);
    const sand = new THREE.Color('#f2dc9b'), g = ['#7cc650', '#93d258', '#b3dc62', '#c9e27a'].map((x) => new THREE.Color(x)), cliff = new THREE.Color('#a98e62'), sea = new THREE.Color('#5cb8c0');
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, x = HO + i * HS, z = HO + j * HS, h = w.hgt[k]; pos.set([x, h, z], k * 3);
      const lv = Math.max(0, h / H), a = Math.min(2, Math.floor(lv)), f = lv - Math.floor(lv); c.copy(g[a]).lerp(g[a + 1], f);
      const slope = Math.hypot(w.height(x + 1, z) - w.height(x - 1, z), w.height(x, z + 1) - w.height(x, z - 1)) / 2; c.lerp(cliff, Math.min(0.55, slope * 0.75)).multiplyScalar(0.94 + r() * 0.1);
      const d = Math.hypot(x, z); if (d > 92) c.lerp(sand, Math.min(1, (d - 92) / 5)); if (h < -1.5) c.lerp(sea, Math.min(1, (-1.5 - h) / 2)); col.set([c.r, c.g, c.b], k * 3);
      if (i < HN && j < HN) idx.push(k, k + n, k + 1, k + 1, k + n, k + n + 1);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, toon()); m.receiveShadow = true; s.add(m);
    const water = new THREE.Mesh(new THREE.CircleGeometry(600, 48).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: '#2fa9d4', transparent: true, opacity: 0.86, shininess: 90, specular: '#bfefff' })); water.position.y = -1.6; this.water = water; s.add(water);
    const foam = new THREE.Mesh(new THREE.RingGeometry(103.2, 104.4, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.5 })); foam.position.y = -1.52; this.foam = foam; s.add(foam);
    // 草と花
    const bl = []; for (let i = 0; i < 4; i++) bl.push(tint(new THREE.ConeGeometry(0.05, 0.42, 3).rotateZ((i - 1.5) * 0.3).translate((i - 1.5) * 0.12, 0.18, (i % 2) * 0.1), i % 2 ? '#6fb944' : '#8fd257'));
    const num = this.low ? 900 : 2600, grass = new THREE.InstancedMesh(merge(bl), toon(), num), t = new M4(), q = new Q(), up = new V(0, 1, 0); let k = 0;
    for (let i = 0; i < num * 3 && k < num; i++) { const x = (r() - 0.5) * 184, z = (r() - 0.5) * 184; if (x * x + z * z > 90 * 90 || w.houses.some((o) => x > o.cx * C - 1 && x < (o.cx + o.w) * C + 1 && z > o.cz * C - 1 && z < (o.cz + o.d) * C + 1)) continue; const sc = 0.5 + r() * 0.6; grass.setMatrixAt(k++, t.compose(new V(x, w.height(x, z), z), q.setFromAxisAngle(up, r() * 6), new V(sc, sc, sc))); }
    grass.count = k; grass.frustumCulled = false; grass.receiveShadow = true; s.add(grass);
    const cl = []; for (let i = 0; i < 5; i++) cl.push(put(new THREE.IcosahedronGeometry(1, 1), (i - 2) * 1.1, Math.sin(i * 1.3) * 0.35, (i % 2) * 0.6, '#ffffff', 1, 0.7, 1));
    const clouds = new THREE.InstancedMesh(merge(cl), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#8fb4cc', emissiveIntensity: 0.55, fog: false }), 22);
    for (let i = 0; i < 22; i++) { const a = r() * 6.28, d = 150 + r() * 260, sc = 8 + r() * 12; clouds.setMatrixAt(i, t.compose(new V(Math.cos(a) * d, 95 + r() * 70, Math.sin(a) * d), q.setFromAxisAngle(up, r() * 6), new V(sc * 1.4, sc * 0.7, sc))); } clouds.frustumCulled = false; this.clouds = clouds; s.add(clouds);
  }
  props() {
    const { w, s } = this, t = new M4(), q = new Q(), up = new V(0, 1, 0);
    const pine = merge([put(new THREE.CylinderGeometry(0.16, 0.28, 2.2, 6), 0, 1, 0, '#8a5a38'), put(new THREE.ConeGeometry(1.7, 2.2, 7), 0, 2.7, 0, '#3f9a4c'), put(new THREE.ConeGeometry(1.35, 1.9, 7), 0, 3.9, 0, '#4fb055'), put(new THREE.ConeGeometry(0.9, 1.6, 7), 0, 5, 0, '#68c562')]);
    const oak = merge([put(new THREE.CylinderGeometry(0.2, 0.3, 2.8, 6), 0, 1.3, 0, '#96623b'), put(new THREE.IcosahedronGeometry(1.5, 1), 0, 3.7, 0, '#6abf45'), put(new THREE.IcosahedronGeometry(1.05, 1), 0.95, 3.1, 0.4, '#58ad42'), put(new THREE.IcosahedronGeometry(1, 1), -0.8, 3.2, -0.5, '#7fd052'), put(new THREE.IcosahedronGeometry(0.85, 1), 0.1, 4.75, 0.1, '#92db5c')]);
    this.tp = [pine, oak].map((g) => new Pool(s, g, 130, toon({ flatShading: true }))); this.rp = new Pool(s, merge([put(new THREE.IcosahedronGeometry(1.15, 0), 0, 0.55, 0, '#a3abb5', 1, 0.85, 1), put(new THREE.IcosahedronGeometry(0.55, 0), 0.75, 0.3, 0.5, '#8d96a3')]), 50, toon({ flatShading: true }));
    this.mats = { t: [], k: [] }; const white = new THREE.Color(1, 1, 1);
    for (const o of w.trees) { t.compose(new V(o.x, o.y - 0.1, o.z), q.setFromAxisAngle(up, o.id * 1.7), new V(o.s, o.s, o.s)); this.mats.t[o.id] = t.clone(); this.tp[o.id % 2].set(o.id, t, white); }
    for (const o of w.rocks) { t.compose(new V(o.x, o.y - 0.1, o.z), q.setFromAxisAngle(up, o.id * 2.3), new V(o.s, o.s, o.s)); this.mats.k[o.id] = t.clone(); this.rp.set(o.id, t, white); }
    const base = merge([box(0.9, 0.36, 0.6, 0, 0.18, 0, '#b8702f'), box(0.94, 0.07, 0.64, 0, 0.34, 0, '#ffd34d'), box(0.08, 0.36, 0.64, -0.3, 0.18, 0, '#ffd34d'), box(0.08, 0.36, 0.64, 0.3, 0.18, 0, '#ffd34d')]), lid = merge([box(0.9, 0.22, 0.6, 0, 0.11, 0.3, '#d08a3c'), box(0.08, 0.24, 0.64, -0.3, 0.12, 0.3, '#ffd34d'), box(0.08, 0.24, 0.64, 0.3, 0.12, 0.3, '#ffd34d'), box(0.16, 0.16, 0.05, 0, 0.02, 0.62, '#fff3b0')]);
    const mat = toon({ emissive: '#ffae2b', emissiveIntensity: 0.22 }); this.chests = w.chests.map((c) => { const g = new THREE.Group(); g.add(new THREE.Mesh(base, mat)); const l = new THREE.Mesh(lid, mat); l.position.set(0, 0.38, -0.3); g.add(l); g.position.set(c.x, c.y, c.z); g.children.forEach((m) => { m.castShadow = true; }); const gl = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.35, 1.6, 12, 1, true), glow('#ffcf4a')); gl.position.y = 1; g.add(gl); s.add(g); return { g, l, gl, o: 0, c }; });
  }
  ship() {
    const g = []; g.push(put(new THREE.SphereGeometry(4, 16, 10), 0, 5, 0, '#ff6b4a', 1, 0.85, 1.9)); for (const a of [0, 1, 2, 3]) g.push(put(new THREE.SphereGeometry(4.04, 4, 10, a * Math.PI / 2, 0.5), 0, 5, 0, '#fff0d0', 1, 0.85, 1.9));
    g.push(box(0.3, 3, 2.2, 0, 7.5, 7, '#ffd23f'), box(5.5, 0.3, 2, 0, 5, 7.2, '#ffd23f'), rbox(2.4, 1.5, 5.4, 0, 0.4, 0, '#2e5fb8', 0.3), box(2.46, 0.5, 4.4, 0, 0.65, 0, '#bfeaff')); for (const x of [-1, 1]) for (const z of [-2, 2]) g.push(box(0.08, 1.4, 0.08, x, 1.6, z, '#5a4636'));
    this.bus = new THREE.Mesh(merge(g), toon());
  }
  pieceMat(p, k = 1) {
    const q = new Q(), up = new V(0, 1, 0), x = p.cx * C, y = p.cy * H, z = p.cz * C, pos = new V(x, y, z);
    if (p.t === 'w' && p.a === 1) { q.setFromAxisAngle(up, -Math.PI / 2); }
    if (p.t === 'r' && p.a) { const a = p.a; q.setFromAxisAngle(up, -a * Math.PI / 2); pos.add(new V(a === 2 ? C : a === 1 ? C : 0, 0, a === 2 ? C : a === 3 ? C : 0)); }
    const m = new M4().compose(pos, q, new V(1, 1, 1));
    if (k < 1) m.multiply(new M4().makeTranslation(C / 2, 0, p.t === 'w' ? 0 : C / 2)).multiply(new M4().makeScale(0.6 + k * 0.4, k, 0.6 + k * 0.4)).multiply(new M4().makeTranslation(-C / 2, 0, p.t === 'w' ? 0 : -C / 2));
    return m;
  }
  poolOf(p) { return this.pools[p.t + (p.v || 0)]; }
  piece(p, pop) { if (pop) this.pops.push({ p, k: 0 }); this.poolOf(p).set(p.key, this.pieceMat(p, pop ? 0.1 : 1), this.pcol(p, 1)); }
  pcol(p, f) { const c = new THREE.Color(p.t === 'f' && p.c ? '#d9b184' : PAINT[p.c || 0]); return c.multiplyScalar(0.45 + 0.55 * f); }
  hurtPiece(p, f) { this.poolOf(p).set(p.key, null, this.pcol(p, f)); }
  dropPiece(p) { this.poolOf(p).del(p.key); this.pops = this.pops.filter((o) => o.p !== p); const m = this.pieceMat(p), c = new V(C / 2, p.t === 'f' ? 0 : H / 2, p.t === 'w' ? 0 : C / 2).applyMatrix4(m); this.burst(c.x, c.y, c.z, PAINT[p.c || 0], 12, 5, 1.6); }
  prop(k, i, dead) {
    const o = (k === 't' ? this.w.trees : this.w.rocks)[i], pool = k === 't' ? this.tp[i % 2] : this.rp; if (!o) return;
    this.burst(o.x, o.y + 1.1, o.z, k === 't' ? '#b5793f' : '#aab2bd', dead ? 22 : 7, dead ? 6 : 4, dead ? 1 : 0.3);
    if (dead) { pool.del(i); (this.shakes ||= []).forEach((s) => { if (s.k === k && s.i === i) s.t = 0; }); } else (this.shakes ||= []).push({ k, i, t: 0.3 });
  }
  item(o) {
    this.noItem(o.id); const g = new THREE.Group(), col = o.k === 'mat' ? '#d79a55' : RARITY[o.r].color, m = new THREE.Mesh(itemGeo(o.k), toon()); m.scale.setScalar(GUNS[o.k] ? 1.35 : 1.15); m.position.y = 0.5; m.castShadow = true;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.3, 0.9, 14, 1, true), glow(col)); ring.position.y = 0.45; g.add(m, ring); g.position.set(o.x, o.y, o.z); this.s.add(g); this.items.set(o.id, { g, m });
  }
  noItem(id) { const i = this.items.get(id); if (i) { this.s.remove(i.g); i.g.children[1].geometry.dispose(); this.items.delete(id); } }
  fx() {
    const n = 260; this.pm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), n); this.pm.frustumCulled = false; this.pm.setColorAt(0, new THREE.Color()); this.ps = Array.from({ length: n }, () => ({ t: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0 })); this.pi = 0; this.s.add(this.pm);
    const z = new M4().makeScale(0, 0, 0); for (let i = 0; i < n; i++) this.pm.setMatrixAt(i, z);
    this.tr = Array.from({ length: 40 }, () => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#fff1b0', transparent: true, depthWrite: false, fog: false })); m.visible = false; m.t = 0; this.s.add(m); return m; }); this.ti = 0;
    this.fl = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 0), new THREE.MeshBasicMaterial({ color: '#ffe27a', transparent: true, depthWrite: false })); m.visible = false; m.t = 0; this.s.add(m); return m; }); this.fi = 0;
  }
  burst(x, y, z, col, n = 8, sp = 4, spread = 0.1) {
    const c = new THREE.Color(col);
    for (let i = 0; i < n; i++) { const k = this.pi++ % this.ps.length, r = () => Math.random() - 0.5; Object.assign(this.ps[k], { t: 0.5 + Math.random() * 0.4, x: x + r() * spread * 2, y: y + r() * spread * 2, z: z + r() * spread * 2, vx: r() * sp * 2, vy: Math.random() * sp, vz: r() * sp * 2, s: 0.07 + Math.random() * 0.13 }); this.pm.setColorAt(k, c.clone().multiplyScalar(0.75 + Math.random() * 0.4)); }
    this.pm.instanceColor.needsUpdate = true;
  }
  tracer(a, e, k) { const m = this.tr[this.ti++ % this.tr.length], b = new V(...e), d = a.distanceTo(b); m.position.copy(a).lerp(b, 0.5); m.lookAt(b); const w = k === 'sniper' ? 0.06 : 0.028; m.scale.set(w, w, Math.max(0.1, d)); m.visible = true; m.t = k === 'sniper' ? 0.28 : 0.09; m.m = m.t; }
  flash(p) { const m = this.fl[this.fi++ % this.fl.length]; m.position.copy(p); m.rotation.set(Math.random() * 6, Math.random() * 6, 0); m.scale.setScalar(0.8 + Math.random() * 0.6); m.visible = true; m.t = 0.05; }
  ghost(p, ok) { for (const k in this.ghosts) this.ghosts[k].visible = !!p && k === p.t; if (!p) return; const g = this.ghosts[p.t]; g.matrixAutoUpdate = false; g.matrix.copy(this.pieceMat(p)); this.ghostMat.color.set(ok ? '#4cc3ff' : '#ff5a4d'); }
  setStorm(st) { this.storm.visible = !!st && st.r < 134; if (st) { this.storm.position.set(st.x, 50, st.z); this.storm.scale.set(Math.max(0.01, st.r), 1, Math.max(0.01, st.r)); } }
  frame(dt, t, focus) {
    const f = focus || this.cam.position; this.sun.target.position.set(f.x, f.y, f.z); this.sun.position.set(f.x + 50, f.y + 80, f.z + 35); this.sky.position.copy(this.cam.position);
    this.storm.material.uniforms.t.value = t; this.clouds.rotation.y = t * 0.002; this.foam.scale.setScalar(1 + Math.sin(t * 0.8) * 0.006); this.foam.scale.y = 1;
    for (const o of this.pops) { o.k = Math.min(1, o.k + dt * 7); this.poolOf(o.p).set(o.p.key, this.pieceMat(o.p, o.k), null); } this.pops = this.pops.filter((o) => o.k < 1);
    for (const o of this.shakes || []) { if (o.t <= 0) continue; o.t -= dt; const list = o.k === 't' ? this.w.trees : this.w.rocks; if (!list[o.i].alive) continue; const k = Math.max(0, o.t), m = this.mats[o.k][o.i].clone().multiply(new M4().makeRotationZ(Math.sin(k * 50) * k * 0.15)); (o.k === 't' ? this.tp[o.i % 2] : this.rp).set(o.i, m, null); } if (this.shakes) this.shakes = this.shakes.filter((o) => o.t > 0);
    for (const c of this.chests) { if (c.c.open && c.o < 1) c.o = Math.min(1, c.o + dt * 4); c.l.rotation.x = -c.o * 1.9; c.gl.visible = !c.c.open; }
    for (const i of this.items.values()) { i.m.rotation.y = t * 1.6; i.m.position.y = 0.5 + Math.sin(t * 2.5 + i.g.position.x) * 0.07; }
    const m = new M4(), q = new Q(), e = new E3(); this.ps.forEach((p, i) => { if (p.t <= 0) return; p.t -= dt; p.vy -= 14 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const k = p.t > 0 ? p.s * Math.min(1, p.t * 4) : 0; this.pm.setMatrixAt(i, m.compose(new V(p.x, p.y, p.z), q.setFromEuler(e.set(p.t * 7, p.t * 5, 0)), new V(k, k, k))); }); this.pm.instanceMatrix.needsUpdate = true;
    for (const o of this.tr) if (o.visible) { o.t -= dt; o.material.opacity = Math.max(0, o.t / o.m) * 0.8; if (o.t <= 0) o.visible = false; }
    for (const o of this.fl) if (o.visible && (o.t -= dt) <= 0) o.visible = false;
    this.r.render(this.s, this.cam);
  }
}
const glow = (c) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(c) } }, vertexShader: 'varying float y;void main(){y=uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float y;uniform vec3 c;void main(){gl_FragColor=vec4(c,(1.-y)*.55);}' });
