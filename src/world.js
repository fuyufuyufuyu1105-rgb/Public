// 島の生成・建築物・当たり判定。描画に依存しないのでホスト/クライアント/テストで共用する。
import { C, H, ISLAND, BODY_R, BODY_H, GRAV, JUMP } from './defs.js';

export function rng(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ss = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };

export const HN = 120, HS = 2, HO = -120; // 地形グリッド: 120マス x 2m
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // 坂の上る向き

export class World {
  constructor(seed) {
    this.seed = seed;
    this.pieces = new Map();
    this.edges = new Map();  // 辺 -> その辺に接する建築物
    this.cells = new Map();  // マス -> コライダー
    this.trees = []; this.rocks = []; this.chests = [];
    this.gen();
  }

  // ---------- 生成 ----------
  gen() {
    const rand = rng(this.seed), s = this.seed;
    const hash = (x, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    const noise = (x, z) => {
      const ix = Math.floor(x), iz = Math.floor(z), u = ss(0, 1, x - ix), v = ss(0, 1, z - iz);
      const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    // 段々の地形: 平らな面がちょうど建築の階の高さにそろう
    const raw = (x, z) => {
      const n = noise(x / 36, z / 36) * 2.9 * (1 - ss(66, 92, Math.sqrt(x * x + z * z)));
      const k = Math.floor(n);
      return k + ss(0.25, 0.75, n - k);
    };
    const houses = [];
    for (let i = 0; i < 900 && houses.length < 12; i++) {
      const fl = rand() < 0.5 ? 2 : 1, w = 2 + Math.floor(rand() * 2), d = fl === 2 ? 3 : 2 + Math.floor(rand() * 2);
      const cx = Math.floor(rand() * 38) - 19, cz = Math.floor(rand() * 38) - 19;
      const mx = (cx + w / 2) * C, mz = (cz + d / 2) * C;
      if (mx * mx + mz * mz > 74 * 74) continue;
      if (houses.some((o) => (o.mx - mx) ** 2 + (o.mz - mz) ** 2 < 25 * 25)) continue;
      houses.push({ cx, cz, w, d, mx, mz, lv: Math.round(raw(mx, mz)), fl, c: 1 + Math.floor(rand() * 5) });
    }
    this.houses = houses;
    this.hgt = new Float32Array((HN + 1) * (HN + 1));
    for (let j = 0; j <= HN; j++) for (let i = 0; i <= HN; i++) {
      const x = HO + i * HS, z = HO + j * HS, r = Math.sqrt(x * x + z * z);
      let h = raw(x, z);
      for (const o of houses) {
        const dx = Math.max(o.cx * C - x, 0, x - (o.cx + o.w) * C), dz = Math.max(o.cz * C - z, 0, z - (o.cz + o.d) * C);
        const k = ss(3, 10, Math.sqrt(dx * dx + dz * dz));
        h = o.lv + (h - o.lv) * k;
      }
      this.hgt[j * (HN + 1) + i] = h * H - ss(94, 114, r) * 5;
    }
    for (const o of houses) this.genHouse(o, rand);
    // 木と岩はマスの角に置く。CPUが通るマス中央の道をふさがないため。
    const used = new Set(), free = (x, z, m) => !houses.some((o) => x > o.cx * C - m && x < (o.cx + o.w) * C + m && z > o.cz * C - m && z < (o.cz + o.d) * C + m);
    const scatter = (n, maxR, fn) => {
      for (let i = 0, c = 0; i < n * 20 && c < n; i++) {
        const gx = Math.floor(rand() * 50) - 25, gz = Math.floor(rand() * 50) - 25, k = gx + ',' + gz;
        const x = gx * C + (rand() - 0.5) * 1.4, z = gz * C + (rand() - 0.5) * 1.4;
        if (used.has(k) || x * x + z * z > maxR * maxR || !free(x, z, 3)) continue;
        used.add(k); fn(x, z); c++;
      }
    };
    scatter(125, 93, (x, z) => {
      const y = this.height(x, z), sc = 0.8 + rand() * 0.6, t = { kind: 't', id: this.trees.length, x, y, z, s: sc, hp: 150, alive: true };
      t.col = this.addBox(x - 0.3, y - 1, z - 0.3, x + 0.3, y + 5 * sc, z + 0.3, t); this.trees.push(t);
    });
    scatter(34, 90, (x, z) => {
      const y = this.height(x, z), sc = 0.8 + rand() * 0.5, t = { kind: 'k', id: this.rocks.length, x, y, z, s: sc, hp: 250, alive: true };
      t.col = this.addBox(x - sc, y - 1, z - sc, x + sc, y + 1.5 * sc, z + sc, t); this.rocks.push(t);
    });
    scatter(7, 84, (x, z) => this.addChest(x, this.height(x, z), z));
  }
  genHouse(o, rand) {
    const { cx, cz, w, d, lv, fl, c } = o, doorA = Math.floor(rand() * w), doorB = Math.floor(rand() * d);
    const put = (t, v, x, y, z, a) => this.addPiece({ t, v, cx: x, cy: y, cz: z, a, hp: 180, max: 180, c });
    const sx = cx + w - 1, sz = cz + 1; // 階段のマス(2階建ては奥行き3なので前後に床が残る)
    for (let f = 0; f < fl; f++) {
      const y = lv + f;
      for (let i = 0; i < w; i++) {
        put('w', f === 0 && i === doorA ? 1 : 2, cx + i, y, cz + d, 0);
        put('w', f === 0 && i === 0 ? 1 : (i + f) % 2 ? 2 : 0, cx + i, y, cz, 0);
      }
      for (let j = 0; j < d; j++) {
        put('w', f === 0 && j === doorB && j > 0 ? 1 : j % 2 ? 2 : 0, cx, y, cz + j, 1);
        put('w', j % 2 ? 2 : 0, cx + w, y, cz + j, 1);
      }
    }
    for (let f = 0; f <= fl; f++) for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) {
      if (fl === 2 && f === 1 && cx + i === sx && cz + j === sz) continue;
      put('f', 0, cx + i, lv + f, cz + j, 0);
    }
    if (fl === 2) put('r', 0, sx, lv, sz, 3);
    const spot = (x, f, z) => this.addChest(x * C + 0.9, (lv + f) * H + 0.06, z * C + 0.9);
    spot(cx, 0, cz + d - 1);
    if (fl === 2) spot(cx, 1, cz + d - 1);
  }
  addChest(x, y, z) {
    const t = { kind: 'c', id: this.chests.length, x, y, z, open: false };
    this.addBox(x - 0.45, y, z - 0.3, x + 0.45, y + 0.6, z + 0.3, t); this.chests.push(t);
  }

  // ---------- 地形 ----------
  height(x, z) {
    let u = (x - HO) / HS, v = (z - HO) / HS;
    u = Math.min(HN - 1e-4, Math.max(0, u)); v = Math.min(HN - 1e-4, Math.max(0, v));
    const i = Math.floor(u), j = Math.floor(v), n = HN + 1, g = this.hgt;
    u -= i; v -= j;
    const a = g[j * n + i], b = g[j * n + i + 1], c = g[(j + 1) * n + i], d = g[(j + 1) * n + i + 1];
    return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  cellLevel(cx, cz) { return Math.round(this.height((cx + 0.5) * C, (cz + 0.5) * C) / H); }

  // ---------- コライダー ----------
  addBox(x0, y0, z0, x1, y1, z1, ref) { const b = { x0, y0, z0, x1, y1, z1, ref }; this.link(b, true); return b; }
  link(b, on) {
    for (let i = Math.floor((b.x0 - 0.01) / C); i <= Math.floor((b.x1 + 0.01) / C); i++)
      for (let j = Math.floor((b.z0 - 0.01) / C); j <= Math.floor((b.z1 + 0.01) / C); j++) {
        const k = i * 1000 + j; let s = this.cells.get(k);
        if (on) { if (!s) this.cells.set(k, (s = new Set())); s.add(b); } else if (s) s.delete(b);
      }
  }
  near(x, z, r) {
    const out = new Set();
    for (let i = Math.floor((x - r) / C); i <= Math.floor((x + r) / C); i++)
      for (let j = Math.floor((z - r) / C); j <= Math.floor((z + r) / C); j++) {
        const s = this.cells.get(i * 1000 + j); if (s) for (const b of s) out.add(b);
      }
    return out;
  }
  rampY(p, x, z) {
    const u = x / C - p.cx, v = z / C - p.cz;
    return (p.cy + (p.a === 0 ? u : p.a === 1 ? v : p.a === 2 ? 1 - u : 1 - v)) * H;
  }

  // ---------- 建築 ----------
  static key(p) { return p.t === 'w' ? `w${p.a}:${p.cx},${p.cy},${p.cz}` : `${p.t}:${p.cx},${p.cy},${p.cz}`; }
  pieceEdges(p) {
    const { cx: x, cy: y, cz: z } = p, X = (a, b, c) => `x${a},${b},${c}`, Y = (a, b, c) => `y${a},${b},${c}`, Z = (a, b, c) => `z${a},${b},${c}`;
    if (p.t === 'w') return p.a === 0 ? [X(x, y, z), X(x, y + 1, z), Y(x, y, z), Y(x + 1, y, z)] : [Z(x, y, z), Z(x, y + 1, z), Y(x, y, z), Y(x, y, z + 1)];
    if (p.t === 'f') return [X(x, y, z), X(x, y, z + 1), Z(x, y, z), Z(x + 1, y, z)];
    return [[Z(x, y, z), Z(x + 1, y + 1, z)], [X(x, y, z), X(x, y + 1, z + 1)], [Z(x + 1, y, z), Z(x, y + 1, z)], [X(x, y, z + 1), X(x, y + 1, z)]][p.a];
  }
  grounded(p) {
    const x = p.cx * C, z = p.cz * C, lim = p.cy * H - 0.7;
    const ex = p.t === 'w' && p.a === 1 ? 0 : C, ez = p.t === 'w' && p.a === 0 ? 0 : C;
    return this.height(x, z) >= lim || this.height(x + ex, z + ez) >= lim || this.height(x + ex / 2, z + ez / 2) >= lim || this.height(x + ex, z) >= lim || this.height(x, z + ez) >= lim;
  }
  canPlace(p) {
    if (!['w', 'f', 'r'].includes(p.t) || ![p.cx, p.cy, p.cz, p.a].every(Number.isInteger)) return false;
    if (p.a < 0 || p.a > (p.t === 'w' ? 1 : 3) || p.cy < -1 || p.cy > 16) return false;
    const x = (p.cx + 0.5) * C, z = (p.cz + 0.5) * C;
    if (x * x + z * z > ISLAND * ISLAND || this.pieces.has(World.key(p))) return false;
    if (this.height(x, z) > (p.cy + 1) * H - 0.4) return false;
    return this.grounded(p) || this.pieceEdges(p).some((e) => this.edges.get(e)?.size);
  }
  addPiece(p) {
    const k = World.key(p);
    if (this.pieces.has(k)) return null;
    p.kind = 'b'; p.key = k; p.cols = [];
    const x = p.cx * C, y = p.cy * H, z = p.cz * C, T = 0.1;
    if (p.t === 'w') {
      const box = (a, b, lo, hi) => p.cols.push(p.a === 0 ? this.addBox(x + a, y + lo, z - T, x + b, y + hi, z + T, p) : this.addBox(x - T, y + lo, z + a, x + T, y + hi, z + b, p));
      if (!p.v) box(0, C, 0, H);
      else if (p.v === 1) { box(0, 1.2, 0, H); box(2.8, C, 0, H); box(1.2, 2.8, 2.45, H); }
      else { box(0, 1.2, 0, H); box(2.8, C, 0, H); box(1.2, 2.8, 0, 1.1); box(1.2, 2.8, 2.2, H); }
    } else if (p.t === 'f') p.cols.push(this.addBox(x, y - 0.14, z, x + C, y + 0.06, z + C, p));
    else { const b = { x0: x + 0.02, y0: y, z0: z + 0.02, x1: x + C - 0.02, y1: y + H, z1: z + C - 0.02, ref: p, ramp: p }; this.link(b, true); p.cols.push(b); }
    this.pieces.set(k, p);
    for (const e of this.pieceEdges(p)) { let s = this.edges.get(e); if (!s) this.edges.set(e, (s = new Set())); s.add(p); }
    return p;
  }
  removePiece(k) {
    const p = this.pieces.get(k); if (!p) return null;
    this.pieces.delete(k);
    for (const c of p.cols) this.link(c, false);
    for (const e of this.pieceEdges(p)) { const s = this.edges.get(e); s.delete(p); if (!s.size) this.edges.delete(e); }
    return p;
  }
  // 地面につながっていない建築物のキーを返す
  unsupported() {
    const ok = new Set(), q = [];
    for (const p of this.pieces.values()) if (this.grounded(p)) { ok.add(p); q.push(p); }
    while (q.length) for (const e of this.pieceEdges(q.pop())) for (const n of this.edges.get(e) || []) if (!ok.has(n)) { ok.add(n); q.push(n); }
    return [...this.pieces.values()].filter((p) => !ok.has(p)).map((p) => p.key);
  }
  removeProp(kind, id) {
    const t = (kind === 't' ? this.trees : this.rocks)[id];
    if (t && t.alive) { t.alive = false; this.link(t.col, false); return t; }
    return null;
  }
  // 見ている向きから建築位置を決める
  aimPiece(t, x, y, z, yaw, pitch) {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const a = Math.abs(fx) > Math.abs(fz) ? (fx > 0 ? 0 : 2) : fz > 0 ? 1 : 3, [dx, dz] = DIRS[a];
    const cy = Math.floor((y + 0.8) / H), ix = Math.floor(x / C), iz = Math.floor(z / C);
    if (t === 'w') {
      const up = pitch > 0.5 ? 1 : 0;
      return { t, v: 0, cx: ix + (a === 0 ? 1 : 0), cy: cy + up, cz: iz + (a === 1 ? 1 : 0), a: a % 2 ? 0 : 1 };
    }
    if (t === 'r') {
      const on = [cy, cy - 1].map((l) => this.pieces.get(`r:${ix},${l},${iz}`)).find((p) => p && p.a === a && Math.abs(this.rampY(p, x, z) - y) < 1.5);
      if (on) return { t, v: 0, cx: ix + dx, cy: on.cy + 1, cz: iz + dz, a };
      return { t, v: 0, cx: Math.floor((x + dx * 2.2) / C), cy, cz: Math.floor((z + dz * 2.2) / C), a };
    }
    return { t, v: 0, cx: Math.floor((x + fx * 2) / C), cy: cy + (pitch > 0.5 ? 1 : 0), cz: Math.floor((z + fz * 2) / C), a: 0 };
  }

  // ---------- 移動 ----------
  blocked(x, y, z, ox, oz, cand) {
    const R = BODY_R, lo = y + 0.5, hi = y + BODY_H;
    for (const b of cand) {
      if (b.ramp) {
        const inside = (px, pz) => { if (px < b.x0 || px > b.x1 || pz < b.z0 || pz > b.z1) return false; const s = this.rampY(b.ramp, px, pz); return s > lo && s < hi; };
        if (inside(x, z) && !inside(ox, oz)) return true;
        continue;
      }
      if (b.y1 <= lo || b.y0 >= hi) continue;
      const hit = (px, pz) => px + R > b.x0 && px - R < b.x1 && pz + R > b.z0 && pz - R < b.z1;
      if (hit(x, z) && !hit(ox, oz)) return true;
    }
    return false;
  }
  move(b, wx, wz, jump, dt) {
    const acc = Math.min(1, dt * (b.ground ? 14 : 4));
    b.vx += (wx - b.vx) * acc; b.vz += (wz - b.vz) * acc;
    if (jump && b.ground) { b.vy = JUMP; b.ground = false; }
    const cand = this.near(b.x, b.z, BODY_R + 0.8);
    const nx = b.x + b.vx * dt, nz = b.z + b.vz * dt;
    if (!this.blocked(nx, b.y, b.z, b.x, b.z, cand)) b.x = nx; else b.vx = 0;
    if (!this.blocked(b.x, b.y, nz, b.x, b.z, cand)) b.z = nz; else b.vz = 0;
    const r = Math.sqrt(b.x * b.x + b.z * b.z);
    if (r > ISLAND) { b.x *= ISLAND / r; b.z *= ISLAND / r; }
    b.vy = Math.max(-32, b.vy - GRAV * dt);
    let ny = b.y + b.vy * dt, floor = this.height(b.x, b.z);
    const R = BODY_R - 0.03, top = b.y + 0.5;
    for (const c of cand) {
      if (c.ramp) {
        if (b.x < c.x0 || b.x > c.x1 || b.z < c.z0 || b.z > c.z1) continue;
        const s = this.rampY(c.ramp, b.x, b.z);
        if (s <= top) floor = Math.max(floor, s);
        else if (b.vy > 0 && b.y + BODY_H <= s && ny + BODY_H > s) { ny = s - BODY_H; b.vy = 0; }
        continue;
      }
      if (b.x + R <= c.x0 || b.x - R >= c.x1 || b.z + R <= c.z0 || b.z - R >= c.z1) continue;
      if (c.y1 <= top) floor = Math.max(floor, c.y1);
      else if (b.vy > 0 && b.y + BODY_H <= c.y0 + 0.05 && ny + BODY_H > c.y0) { ny = c.y0 - BODY_H; b.vy = 0; }
    }
    if (b.vy <= 0 && (ny <= floor || (b.ground && ny - floor < 0.4))) { ny = floor; b.vy = 0; b.ground = true; } else b.ground = false;
    b.y = ny;
  }
  // 飛行船から落ちる動き。着地したらtrue
  airMove(b, wx, wz, dt) {
    const open = b.y - this.height(b.x, b.z) < 30; b.glide = open;
    const sp = open ? 11 : 15, k = Math.min(1, dt * 3);
    b.vx += (wx * sp - b.vx) * k; b.vz += (wz * sp - b.vz) * k;
    b.vy += ((open ? -6.5 : -20) - b.vy) * Math.min(1, dt * 4);
    const vy = b.vy; b.vy = vy + GRAV * dt; b.ground = false;
    const gx = b.vx, gz = b.vz;
    this.move(b, gx, gz, false, dt);
    return b.ground;
  }

  // ---------- レイキャスト ----------
  raycast(ox, oy, oz, dx, dy, dz, max) {
    let best = max, ref = null;
    // 地形
    let pt = 0;
    for (let t = 0; t <= max; t += 1) {
      const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
      if (y < this.height(x, z)) {
        let a = pt, b = t;
        for (let i = 0; i < 7; i++) { const m = (a + b) / 2; if (oy + dy * m < this.height(ox + dx * m, oz + dz * m)) b = m; else a = m; }
        best = b; ref = { kind: 'g' }; break;
      }
      pt = t;
      if (y > 60 && dy >= 0) break;
    }
    // マスを順にたどる
    let cx = Math.floor(ox / C), cz = Math.floor(oz / C);
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    let tx = dx ? ((cx + (dx > 0 ? 1 : 0)) * C - ox) / dx : Infinity, tz = dz ? ((cz + (dz > 0 ? 1 : 0)) * C - oz) / dz : Infinity;
    const ax = dx ? C / Math.abs(dx) : Infinity, az = dz ? C / Math.abs(dz) : Infinity;
    for (let n = 0, t0 = 0; n < 200 && t0 <= best; n++) {
      const s = this.cells.get(cx * 1000 + cz);
      if (s) for (const b of s) {
        const t = b.ramp ? this.rayRamp(b, ox, oy, oz, dx, dy, dz) : rayBox(b, ox, oy, oz, dx, dy, dz);
        if (t < best) { best = t; ref = b.ref; }
      }
      if (tx < tz) { t0 = tx; tx += ax; cx += sx; } else { t0 = tz; tz += az; cz += sz; }
    }
    return { t: best, ref };
  }
  rayRamp(b, ox, oy, oz, dx, dy, dz) {
    const p = b.ramp, f0 = oy - this.rampY(p, ox, oz), f1 = oy + dy - this.rampY(p, ox + dx, oz + dz), t = f0 / (f0 - f1);
    if (!(t > 0)) return Infinity;
    const x = ox + dx * t, z = oz + dz * t;
    return x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 ? t : Infinity;
  }
  clear(ax, ay, az, bx, by, bz) {
    const d = Math.hypot(bx - ax, by - ay, bz - az) || 1;
    return this.raycast(ax, ay, az, (bx - ax) / d, (by - ay) / d, (bz - az) / d, d).t >= d - 0.01;
  }

  // ---------- CPUの道さがし ----------
  // 壁は「通れない」ではなく「壊すので遠回り扱い」にして、必ず道が見つかるようにする
  edgeBlock(ax, az, bx, bz) {
    const wall = ax === bx ? [0, ax, Math.max(az, bz)] : [1, Math.max(ax, bx), az];
    const la = this.cellLevel(ax, az), lb = this.cellLevel(bx, bz);
    for (const l of la === lb ? [la] : [la, lb]) {
      const p = this.pieces.get(`w${wall[0]}:${wall[1]},${l},${wall[2]}`);
      if (p && p.v !== 1) return p;
    }
    return this.pieces.get(`r:${bx},${lb},${bz}`) || null;
  }
  path(x0, z0, x1, z1) {
    const N = 54, O = 27, id = (x, z) => (z + O) * N + x + O;
    const cl = (v) => Math.min(O - 1, Math.max(-O, Math.floor(v / C)));
    const sx = cl(x0), sz = cl(z0), gx = cl(x1), gz = cl(z1);
    const cost = new Float32Array(N * N).fill(Infinity), from = new Int32Array(N * N).fill(-1);
    const heap = [[0, sx, sz]]; cost[id(sx, sz)] = 0;
    const push = (e) => { let i = heap.push(e) - 1; while (i && heap[(i - 1) >> 1][0] > e[0]) { heap[i] = heap[(i - 1) >> 1]; i = (i - 1) >> 1; } heap[i] = e; };
    const pop = () => {
      const r = heap[0], e = heap.pop(); if (!heap.length) return r;
      let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= e[0]) break; heap[i] = heap[c]; i = c; }
      heap[i] = e; return r;
    };
    while (heap.length) {
      const [, x, z] = pop(); if (x === gx && z === gz) break;
      const c0 = cost[id(x, z)];
      for (const [dx, dz] of DIRS) {
        const nx = x + dx, nz = z + dz;
        if (nx < -O || nz < -O || nx >= O || nz >= O || (nx * nx + nz * nz) * C * C > 100 * 100) continue;
        const c = c0 + 1 + (this.edgeBlock(x, z, nx, nz) ? 12 : 0), i = id(nx, nz);
        if (c < cost[i]) { cost[i] = c; from[i] = id(x, z); push([c + Math.abs(nx - gx) + Math.abs(nz - gz), nx, nz]); }
      }
    }
    const out = []; let i = id(gx, gz);
    if (cost[i] === Infinity) return out;
    while (i !== id(sx, sz) && i >= 0) { out.push([(i % N) - O, Math.floor(i / N) - O]); i = from[i]; }
    return out.reverse();
  }
}

export function rayBox(b, ox, oy, oz, dx, dy, dz) {
  let t0 = 0, t1 = Infinity;
  for (const [o, d, lo, hi] of [[ox, dx, b.x0, b.x1], [oy, dy, b.y0, b.y1], [oz, dz, b.z0, b.z1]]) {
    if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return Infinity; continue; }
    let a = (lo - o) / d, c = (hi - o) / d; if (a > c) [a, c] = [c, a];
    if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) return Infinity;
  }
  return t0;
}
// プレイヤーへの命中判定。頭は少し大きめ
export function rayPlayer(p, ox, oy, oz, dx, dy, dz) {
  const lx = p.x - ox, ly = p.y + 1.6 - oy, lz = p.z - oz, m = lx * dx + ly * dy + lz * dz, q = lx * lx + ly * ly + lz * lz - m * m, r = 0.3;
  const th = m > 0 && q < r * r ? m - Math.sqrt(r * r - q) : Infinity;
  const tb = rayBox({ x0: p.x - 0.38, x1: p.x + 0.38, y0: p.y, y1: p.y + 1.38, z0: p.z - 0.38, z1: p.z + 0.38 }, ox, oy, oz, dx, dy, dz);
  return th <= tb ? { t: th, head: true } : { t: tb, head: false };
}
