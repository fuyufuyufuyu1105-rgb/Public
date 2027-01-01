// CPUの頭脳: 降下 → 物資集め → 安全地帯へ → 見つけた敵と戦う
import * as D from './defs.js';
import { traceShot, spreadDir } from './host.js';

const { C, H } = D;
const gunScore = (g) => (g ? D.GUNS[g.k].score + g.r * 0.5 : 0);

export class Bot {
  constructor(host, p) {
    this.h = host; this.p = p; this.gun = null; this.alt = null; this.heals = { shield: 0, med: 0 }; this.mats = 60;
    this.think = Math.random() * 0.3; this.enemy = null; this.seen = 0; this.cool = 0; this.reload = 0; this.healT = 0; this.path = []; this.repath = 0;
    this.side = 1; this.sideT = 0; this.goal = null; this.goalT = 0; this.skip = new Set(); this.swingT = 0; this.stuck = 0; this.buildT = 0; this.aimX = 0; this.aimY = 0; this.aimT = 0; this.alert = 0;
    // 着地点はCPUどうしで散らばるように選ぶ
    const hs = host.w.houses, taken = (host.landed ||= []), far = (o) => Math.min(70, ...taken.map((t) => Math.hypot(t.x - o.mx, t.z - o.mz))) + Math.random() * 25;
    const o = hs.map((o) => [far(o), o]).sort((a, b) => b[0] - a[0])[0]?.[1];
    this.land = { x: o ? o.mx : 0, z: o ? (o.cz + o.d) * C + 5 : 0 };
    taken.push(this.land);
  }
  get cfg() { return D.DIFF[this.h.diff]; }
  onHit(by) {
    this.alert = 4; this.healT = 0;
    if (!this.enemy) { this.enemy = by; this.seen = 0; }
  }
  dropAll() {
    const { h, p } = this;
    for (const g of [this.gun, this.alt]) if (g) h.dropNear(g, p);
    for (const k of ['shield', 'med']) if (this.heals[k]) h.dropNear({ k, r: k === 'shield' ? 1 : 0, n: this.heals[k] }, p);
    if (this.mats >= 10) h.dropNear({ k: 'mat', r: 0, n: Math.min(150, Math.floor(this.mats)) }, p);
  }

  tick(dt) {
    const { h, p } = this, w = h.w;
    if (p.mode === 0) {
      const b = D.busAt(h.bus, h.time); p.x = b.x; p.y = b.y; p.z = b.z;
      const along = (this.land.x - b.x) * h.bus.dx + (this.land.z - b.z) * h.bus.dz;
      if ((h.time > 1.5 && along < 22) || h.time > D.BUS_TIME - 0.5) { p.mode = 1; p.vx = h.bus.dx * 8; p.vz = h.bus.dz * 8; p.vy = 0; }
      return;
    }
    if (p.mode < 3) {
      const dx = this.land.x - p.x, dz = this.land.z - p.z, d = Math.hypot(dx, dz) || 1, k = Math.min(1, d / 6);
      p.yaw = Math.atan2(-dx, -dz); const done = w.airMove(p, dx / d * k, dz / d * k, dt); p.mode = done ? 3 : p.glide ? 2 : 1; return;
    }
    this.cool -= dt; this.reload -= dt; this.buildT -= dt; this.alert -= dt; this.swingT -= dt; this.goalT += dt; this.repath -= dt;
    if ((this.think -= dt) <= 0) { this.think = 0.2; this.look(); }
    const st = h.st, out = Math.hypot(p.x - st.x, p.z - st.z) > st.r - 3;
    const late = Math.hypot(p.x - st.nx, p.z - st.nz) > st.nr * 0.85 && (st.moving || st.left < 16);
    let mv = [0, 0], jump = false; p.fl = 0;
    const armed = this.gun;
    if (this.healT > 0) {
      this.healT -= dt; p.fl |= 4; p.w = this.healK;
      if (this.healT <= 0) { h.heal(p, this.healK); this.heals[this.healK]--; }
      if (out) mv = this.walk(st.nx, st.nz, dt); 
    } else if (this.enemy && armed && this.seen > 0) {
      const r = this.fight(dt, out || late, st); mv = r.mv; jump = r.jump;
    } else {
      p.w = armed ? armed.k : 'pick';
      const need = p.hp < 65 && this.heals.med ? 'med' : p.sh < 51 && this.heals.shield ? 'shield' : null;
      if (need && !out && this.alert <= 0) { this.healK = need; this.healT = D.HEALS[need].time; }
      else {
        const g = this.pickGoal(out || late, st);
        if (armed && armed.n < D.GUNS[armed.k].mag * 0.5 && this.reload <= 0) { this.reload = D.GUNS[armed.k].reload; armed.n = D.GUNS[armed.k].mag; }
        if (g) { mv = this.walk(g.x, g.z, dt); this.reach(g); }
      }
    }
    const ox = p.x, oz = p.z, sp = (p.fl & 4 ? 3.2 : D.SPEED) * (this.enemy ? 0.92 : 1);
    if (this.jumpT > 0) { this.jumpT = 0; jump = true; }
    w.move(p, mv[0] * sp, mv[1] * sp, jump, dt);
    const m = Math.hypot(p.x - ox, p.z - oz);
    if (Math.hypot(...mv) > 0.3 && m < 0.3 * sp * dt && this.swingT < 0.3) {
      this.stuck += dt;
      if (this.stuck > 0.35) { this.jumpT = 1; this.repath = 0; }
      if (this.stuck > 1.1) { this.stuck = 0; this.breakAhead(mv); }
    } else this.stuck = Math.max(0, this.stuck - dt);
  }
  breakAhead(mv) {
    const { p, h } = this, l = Math.hypot(...mv) || 1;
    for (const y of [0.9, 1.5, 0.3]) {
      const r = h.w.raycast(p.x, p.y + y, p.z, mv[0] / l, 0, mv[1] / l, 2.2).ref;
      if (r && r.kind === 'b') { h.swing(p, { b: r.key }); this.mats += 8; return; }
      if (r && (r.kind === 't' || r.kind === 'k')) { h.swing(p, { k: r.kind, i: r.id }); return; }
    }
    if (this.goal) this.skip.add(this.goal.key); this.goal = null;
  }

  look() {
    const { p, h } = this; let best = null, bd = 1e9;
    for (const q of h.players) {
      if (q === p || !q.alive || q.mode < 2) continue;
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, q.y - p.y, dz);
      const near = d < 10 || this.alert > 0 || h.time - q.shotAt < 1.5;
      const front = Math.abs(D.angDiff(Math.atan2(-dx, -dz), p.yaw)) < 1.15;
      if (d > (this.alert > 0 ? 130 : this.cfg.sight * (q.bot && h.time < 95 ? 0.15 : 1)) || !(near || front)) continue;
      const score = d - (q === this.enemy ? 12 : 0);
      if (score < bd && h.w.clear(p.x, p.y + 1.5, p.z, q.x, q.y + 1.2, q.z)) { bd = score; best = q; }
    }
    if (best) { if (best !== this.enemy) { this.enemy = best; this.cool = Math.max(this.cool, this.cfg.react); this.aimX = (Math.random() - 0.5) * 0.3; } this.seen = 1.6; }
    else if ((this.seen -= 0.2) <= 0) this.enemy = null;
    // 武器の持ち替え
    if (this.gun && this.alt) {
      const d = this.enemy ? bd : 20, fit = (g) => gunScore(g) - Math.abs(Math.log((d + 2) / (D.GUNS[g.k].best + 2))) * 1.6;
      if (this.reload <= 0 && fit(this.alt) > fit(this.gun) + 0.4) { [this.gun, this.alt] = [this.alt, this.gun]; this.cool = Math.max(this.cool, 0.4); }
    }
  }
  fight(dt, hurry, st) {
    const { p, h } = this, e = this.enemy, g = this.gun, G = D.GUNS[g.k], cfg = this.cfg;
    const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz) || 0.01; p.w = g.k; p.fl |= 1;
    if ((this.aimT -= dt) <= 0) { this.aimT = 0.3 + Math.random() * 0.4; this.aimX = (Math.random() - 0.5) * 2 * cfg.err; this.aimY = (Math.random() - 0.6) * cfg.err; }
    const ty = Math.atan2(-dx, -dz), k = Math.min(1, dt * 9);
    p.yaw += D.angDiff(ty, p.yaw) * k; p.pitch += (Math.atan2(e.y + 1.05 - p.y - 1.5, d) - p.pitch) * k;
    if (g.n <= 0 && this.reload <= 0) { this.reload = G.reload; g.n = G.mag; }
    if (this.seen > 1 && this.cool <= 0 && this.reload <= 0 && Math.abs(D.angDiff(ty, p.yaw)) < 0.12 && d < G.range * 1.1) {
      this.cool = G.rate * (G.rate < 0.3 ? 1.25 : 1) + (Math.random() < 0.13 ? cfg.react * 0.8 : 0); g.n--;
      const o = [p.x, p.y + 1.5, p.z], base = D.lookDir(p.yaw + this.aimX, p.pitch + this.aimY), hs = [], es = [];
      for (let i = 0; i < G.pellets; i++) { const r = traceShot(h.w, h.players, p.id, o, spreadDir(base, G.aim + G.spread * 0.4), G.range); if (r.res) hs.push(r.res); es.push(r.e); }
      h.shoot(p, { k: g.k, r: g.r, h: hs, e: es });
    }
    if (h.time - p.hitAt < 0.5 && this.buildT <= 0 && this.mats >= D.BUILD_COST && p.ground) {
      this.buildT = 2.5 + Math.random() * 2;
      if (Math.random() < cfg.build && d > 6 && h.build(p, h.w.aimPiece('w', p.x, p.y, p.z, ty, 0))) this.mats -= D.BUILD_COST;
    }
    if (hurry) return { mv: this.walk(st.nx, st.nz, dt, true), jump: false };
    if (this.seen < 1) return { mv: this.walk(e.x, e.z, dt), jump: false };
    if ((this.sideT -= dt) <= 0) { this.sideT = 0.6 + Math.random() * 1.2; this.side = Math.random() < 0.5 ? -1 : 1; }
    const f = d > G.best * 1.3 ? 0.8 : d < G.best * 0.5 ? -0.7 : 0, ux = dx / d, uz = dz / d;
    const mx = ux * f - uz * this.side * 0.75, mz = uz * f + ux * this.side * 0.75, l = Math.max(1, Math.hypot(mx, mz));
    return { mv: [mx / l, mz / l], jump: d < 18 && Math.random() < dt * 0.5 };
  }

  pickGoal(run, st) {
    const { p, h } = this;
    if (run) { const key = 'zone' + st.i; if (!this.goal || this.goal.key !== key) this.set({ key, x: st.nx + (Math.random() - 0.5) * st.nr * 0.9, z: st.nz + (Math.random() - 0.5) * st.nr * 0.9 }); return this.goal; }
    if (this.goal && this.goalT > 14) { this.skip.add(this.goal.key); this.goal = null; }
    if (this.goal && this.goal.o && (this.goal.o.open || (this.goal.item && !h.items.has(this.goal.o.id)))) this.goal = null;
    if (this.goal && (this.goal.o || Math.hypot(this.goal.x - p.x, this.goal.z - p.z) > 3) && this.goalT < 14 && !(this.goal.hunt && this.goalT > 4)) return this.goal;
    const early = h.time < 85, lim = this.gun ? 42 : 110; let best = null, bd = lim;
    const test = (o, key, item, bonus) => {
      if (this.skip.has(key) || Math.hypot(o.x - st.nx, o.z - st.nz) > Math.max(st.nr, 20) + (this.gun ? 0 : 25)) return;
      if (Math.abs(o.y - h.w.height(o.x, o.z)) > 1) return;
      if (early && h.players.some((q) => q !== p && q.alive && q.bot && q.mode === 3 && Math.hypot(q.x - o.x, q.z - o.z) < 20)) return;
      const d = Math.hypot(o.x - p.x, o.z - p.z) - bonus; if (d < bd) { bd = d; best = { key, x: o.x, z: o.z, o, item }; }
    };
    for (const c of h.w.chests) if (!c.open) test(c, 'c' + c.id, false, 0);
    for (const o of h.items.values()) if (this.wants(o)) test(o, 'i' + o.id, true, 4);
    if (!best) { // 拾うものがなければ近くの敵のほうへ
      let q = null, qd = 1e9;
      for (const e of h.players) if (e !== p && e.alive && e.mode === 3) { const d = Math.hypot(e.x - p.x, e.z - p.z); if (d < qd) { qd = d; q = e; } }
      if (early) q = null;
      let x = q && this.gun ? q.x + (Math.random() - 0.5) * 24 : st.nx + (Math.random() - 0.5) * st.nr, z = q && this.gun ? q.z + (Math.random() - 0.5) * 24 : st.nz + (Math.random() - 0.5) * st.nr;
      const d = Math.hypot(x - st.nx, z - st.nz), lim2 = st.nr * 0.8; if (d > lim2) { x = st.nx + (x - st.nx) / d * lim2; z = st.nz + (z - st.nz) / d * lim2; }
      best = { key: 'hunt', hunt: true, x, z };
    }
    this.set(best); return best;
  }
  set(g) { this.goal = g; this.goalT = 0; this.repath = 0; }
  wants(o) {
    if (o.k === 'mat') return this.mats < 150;
    if (D.HEALS[o.k]) return this.heals[o.k] < D.HEALS[o.k].max;
    const s = gunScore(o); return !this.alt || !this.gun ? !(this.gun && this.gun.k === o.k && s <= gunScore(this.gun)) : s > Math.min(gunScore(this.gun), gunScore(this.alt)) + 0.3 && o.k !== this.gun.k && o.k !== this.alt.k;
  }
  reach(g) {
    const { p, h } = this, near = (o, r) => Math.hypot(o.x - p.x, o.z - p.z) < r && Math.abs(o.y - p.y) < 1.5;
    if (g.o && !g.item && near(g.o, 2.3)) { h.openChest(g.o); this.goal = null; return; }
    for (const o of [...h.items.values()]) if (near(o, 1.5) && this.wants(o)) {
      h.items.delete(o.id); h.cast({ t: 'gone', i: o.id });
      if (o.k === 'mat') this.mats += o.n;
      else if (D.HEALS[o.k]) this.heals[o.k] = Math.min(D.HEALS[o.k].max, this.heals[o.k] + o.n);
      else {
        const n = { k: o.k, r: o.r, n: D.GUNS[o.k].mag };
        if (!this.gun) this.gun = n; else if (!this.alt) this.alt = n;
        else { const worst = gunScore(this.gun) < gunScore(this.alt) ? 'gun' : 'alt'; h.dropNear(this[worst], p); this[worst] = n; }
      }
      this.goal = null; return;
    }
  }
  walk(x, z, dt, keepYaw) {
    const { p, h } = this;
    if (this.repath <= 0) { this.repath = 2; this.path = h.w.path(p.x, p.z, x, z); }
    let tx = x, tz = z;
    while (this.path.length) {
      const [cx, cz] = this.path[0]; tx = (cx + 0.5) * C; tz = (cz + 0.5) * C;
      if (this.path.length === 1 && Math.floor(x / C) === cx && Math.floor(z / C) === cz) { tx = x; tz = z; break; }
      if (Math.hypot(tx - p.x, tz - p.z) < 0.8) { this.path.shift(); tx = x; tz = z; continue; }
      const mx = Math.floor(p.x / C), mz = Math.floor(p.z / C);
      if (Math.abs(mx - cx) + Math.abs(mz - cz) === 1) {
        const b = h.w.edgeBlock(mx, mz, cx, cz);
        // 壁の手前まで来たらツルハシで壊す
        const ex = b && (mx === cx ? Math.abs((Math.max(mz, cz)) * C - p.z) : Math.abs((Math.max(mx, cx)) * C - p.x));
        if (b && ex < 0.9 && Math.abs(b.cy * H - p.y) < 2.5) {
          p.w = 'pick'; if (!keepYaw) p.yaw = Math.atan2(-(tx - p.x), -(tz - p.z));
          if (this.swingT <= 0) { this.swingT = 0.55; h.swing(p, { b: b.key }); this.mats = Math.min(300, this.mats + 8); }
          return [0, 0];
        }
      }
      break;
    }
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    if (d < 0.3) return [0, 0];
    if (!keepYaw) { p.yaw += D.angDiff(Math.atan2(-dx, -dz), p.yaw) * Math.min(1, dt * 8); p.pitch *= 0.9; }
    return [dx / d, dz / d];
  }
}
