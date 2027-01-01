// 試合の進行役。部屋主のブラウザの中だけで動き、全員の体力・アイテム・建築・嵐・CPUを管理する。
import * as D from './defs.js';
import { World, rayPlayer } from './world.js';
import { Bot } from './bots.js';

const num = (v, a, b) => (Number.isFinite(v) ? D.clamp(v, a, b) : 0);
const r2 = (v) => Math.round(v * 100) / 100;
export const cleanName = (s) => String(s ?? '').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, '').trim().slice(0, 10) || 'プレイヤー';
const BOT_NAMES = ['もちもち', 'カラアゲ', 'ゼロ', 'ぽんず', 'タイガ', 'ミント', 'コロッケ', 'ハヤテ', 'わさび', 'ルナ'];

export class Host {
  constructor() { this.humans = new Map(); this.diff = 'normal'; this.state = 'lobby'; this.players = []; }

  // ---------- 部屋 ----------
  join(name, send) {
    const id = [0, 1, 2, 3].find((i) => !this.humans.has(i));
    if (id === undefined) return -1;
    this.humans.set(id, { id, name: cleanName(name), send });
    send({ t: 'welcome', id, playing: this.state === 'play' });
    this.lobby();
    return id;
  }
  leave(id) {
    const h = this.humans.get(id); if (!h) return;
    this.humans.delete(id);
    const p = this.players[id];
    if (this.state === 'play' && p && p.human) {
      p.human = false; p.bot = new Bot(this, p); p.bot.gun = { k: 'ar', r: 0, n: 30 };
      this.cast({ t: 'note', s: `${p.name} が抜けたのでCPUが交代` });
    }
    this.lobby();
  }
  lobby() { this.cast({ t: 'lobby', diff: this.diff, state: this.state, list: [...this.humans.values()].map((h) => ({ id: h.id, name: h.name })) }); }
  cast(m, except = -1) { for (const h of this.humans.values()) if (h.id !== except) h.send(m); }
  to(id, m) { this.humans.get(id)?.send(m); }

  // ---------- 試合 ----------
  start(seed = (Math.random() * 1e9) | 0) {
    this.w = new World(seed); this.time = 0; this.state = 'play'; this.iid = 1; this.landed = []; this.overIn = 0; this.items = new Map(); this.stormAcc = 0;
    this.storm = D.makeStorm(Math.random);
    const a = Math.random() * Math.PI * 2, off = (Math.random() - 0.5) * 40;
    this.bus = { x: -Math.sin(a) * off, z: Math.cos(a) * off, dx: Math.cos(a), dz: Math.sin(a) };
    const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5);
    this.players = [0, 1, 2, 3].map((id) => {
      const h = this.humans.get(id), b = D.busAt(this.bus, 0);
      const p = { id, name: h ? h.name : names[id], human: !!h, x: b.x, y: b.y, z: b.z, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, hp: 100, sh: 0, alive: true, mode: 0, w: 'pick', fl: 0, kills: 0, rank: 0, last: -1, hitAt: -99, shotAt: -99 };
      if (!h) p.bot = new Bot(this, p);
      return p;
    });
    for (const h of this.w.houses) for (let i = 0; i < 2; i++) if (Math.random() < 0.7) {
      const x = (h.cx + 0.6 + Math.random() * (h.w - 1.2)) * D.C, z = (h.cz + 0.6 + Math.random() * (h.d - 1.2)) * D.C;
      this.drop(this.rollItem(Math.random() < 0.55), x, h.lv * D.H + 0.06, z, true);
    }
    for (const h of this.humans.values()) h.send({ t: 'start', seed, you: h.id, bus: this.bus, storm: this.storm, roster: this.players.map((p) => ({ id: p.id, name: p.name, human: p.human })), items: [...this.items.values()] });
  }
  rollItem(gun) {
    if (!gun) return Math.random() < 0.6 ? { k: 'shield', r: 1, n: 1 } : { k: 'med', r: 0, n: 1 };
    const q = Math.random(), k = q < 0.16 ? 'pistol' : q < 0.38 ? 'smg' : q < 0.62 ? 'sg' : q < 0.87 ? 'ar' : 'sniper';
    const e = Math.random(), r = e < 0.45 ? 0 : e < 0.75 ? 1 : e < 0.93 ? 2 : 3;
    return { k, r, n: D.GUNS[k].mag };
  }
  drop(it, x, y, z, silent) {
    const o = { id: this.iid++, k: it.k, r: it.r, n: it.n, x: r2(x), y: r2(y), z: r2(z) };
    this.items.set(o.id, o);
    if (!silent) this.cast({ t: 'item', o });
    return o;
  }
  // 足元より下の、いちばん近い床へ置く
  dropNear(it, p) {
    const a = Math.random() * 6.28, d = 0.5 + Math.random() * 0.8;
    let x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
    if (!this.w.clear(p.x, p.y + 0.7, p.z, x, p.y + 0.7, z)) { x = p.x; z = p.z; }
    const t = this.w.raycast(x, p.y + 0.7, z, 0, -1, 0, 200).t;
    this.drop(it, x, p.y + 0.7 - t, z);
  }

  msg(id, m) {
    if (!m || typeof m !== 'object') return;
    const p = this.players[id];
    if (this.state !== 'play' || !p || !p.human || !p.alive) return;
    switch (m.t) {
      case 'st':
        p.x = num(m.x, -120, 120); p.y = num(m.y, -10, 120); p.z = num(m.z, -120, 120); p.yaw = num(m.yaw, -1e4, 1e4); p.pitch = num(m.pitch, -1.6, 1.6);
        p.mode = num(m.mode, 0, 3) | 0; p.fl = num(m.fl, 0, 63) | 0; p.w = D.GUNS[m.w] || D.HEALS[m.w] || m.w === 'build' ? m.w : 'pick'; break;
      case 'shoot': this.shoot(p, m); break;
      case 'swing': this.swing(p, m); break;
      case 'build': this.build(p, m.p); break;
      case 'use': {
        const c = this.w.chests[m.c], o = this.items.get(m.i);
        if (c) { if (Math.hypot(c.x - p.x, c.z - p.z) < 4) this.openChest(c); }
        else if (o && Math.hypot(o.x - p.x, o.z - p.z) < 4) { this.items.delete(o.id); this.cast({ t: 'gone', i: o.id }); this.to(id, { t: 'give', o }); }
        break;
      }
      case 'drop': if (this.validItem(m.o)) this.dropNear(m.o, p); break;
      case 'heal': if (Object.hasOwn(D.HEALS, m.k)) this.heal(p, m.k); break;
    }
  }
  validItem(o) { return o && (Object.hasOwn(D.GUNS, o.k) || Object.hasOwn(D.HEALS, o.k) || o.k === 'mat') && D.RARITY[o.r] && Number.isInteger(o.n) && o.n >= 0 && o.n <= 999; }
  // 倒れた人の持ち物は本人の端末しか知らないので、倒れた直後に一度だけ受け取る
  loot(id, list) {
    const p = this.players[id];
    if (!p || p.alive || p.looted || this.state !== 'play' || !Array.isArray(list)) return;
    p.looted = true;
    for (const o of list.slice(0, 6)) if (this.validItem(o)) this.dropNear(o, p);
  }

  shoot(p, m) {
    if (!Object.hasOwn(D.GUNS, m.k) || !D.RARITY[m.r]) return;
    const g = D.GUNS[m.k]; p.shotAt = this.time;
    const hits = (Array.isArray(m.h) ? m.h : []).slice(0, g.pellets), ends = (Array.isArray(m.e) ? m.e : []).slice(0, g.pellets).filter((e) => Array.isArray(e) && e.length === 3 && e.every(Number.isFinite));
    this.cast({ t: 'shot', id: p.id, k: m.k, e: ends }, p.id);
    const tot = new Map();
    for (const h of hits) {
      if (!h) continue;
      if (h.b !== undefined) { this.hurtPiece(String(h.b), g.dmg * 0.75); continue; }
      const q = this.players[h.p]; if (!q || !q.alive || q === p) continue;
      const d = D.gunDamage(m.k, m.r, Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z), !!h.h), o = tot.get(q) || { d: 0, h: false };
      o.d += d; o.h ||= !!h.h; tot.set(q, o);
    }
    for (const [q, o] of tot) this.hurt(q, o.d * (p.bot ? D.DIFF[this.diff].dmg * (q.bot ? 0.45 : 1) : 1), p, o.h, m.k);
  }
  swing(p, m) {
    this.cast({ t: 'swing', id: p.id }, p.id);
    if (m.p !== undefined) { const q = this.players[m.p]; if (q && q !== p && q.alive && Math.hypot(q.x - p.x, q.z - p.z) < 4) this.hurt(q, 20, p, false, 'pick'); return; }
    if (m.b !== undefined) { if (this.w.pieces.has(String(m.b))) { this.to(p.id, { t: 'mat', n: 8 }); this.hurtPiece(String(m.b), 50); } return; }
    const list = m.k === 't' ? this.w.trees : m.k === 'k' ? this.w.rocks : null, o = list && list[m.i];
    if (!o || !o.alive) return;
    o.hp -= 50; this.to(p.id, { t: 'mat', n: m.k === 't' ? 20 : 16 });
    if (p.bot) p.bot.mats += 20;
    this.cast({ t: 'prop', k: m.k, i: o.id, dead: o.hp <= 0 });
    if (o.hp <= 0) this.w.removeProp(m.k, o.id);
  }
  build(p, q) {
    if (!q || !this.w.canPlace(q)) { this.to(p.id, { t: 'mat', n: D.BUILD_COST, back: true }); return false; }
    const c = { t: q.t, v: 0, cx: q.cx, cy: q.cy, cz: q.cz, a: q.a, hp: 150, max: 150, c: 0 };
    this.w.addPiece(c); this.lift(c);
    this.cast({ t: 'built', p: { t: c.t, v: 0, cx: c.cx, cy: c.cy, cz: c.cz, a: c.a } });
    return true;
  }
  lift(c) { for (const p of this.players) if (p.bot && p.alive) liftOnRamp(this.w, c, p); }
  hurtPiece(k, d) {
    const p = this.w.pieces.get(k); if (!p) return;
    p.hp -= d;
    if (p.hp > 0) { this.cast({ t: 'phit', k, f: r2(p.hp / p.max) }); return; }
    this.w.removePiece(k); const ks = [k];
    for (const u of this.w.unsupported()) { this.w.removePiece(u); ks.push(u); }
    this.cast({ t: 'broke', ks });
    // 床がなくなったアイテムは下へ落とす
    for (const o of this.items.values()) {
      const t = this.w.raycast(o.x, o.y + 0.3, o.z, 0, -1, 0, 200).t - 0.3;
      if (t > 0.3) { o.y = r2(o.y - t); this.cast({ t: 'item', o }); }
    }
  }
  openChest(c) {
    if (c.open) return; c.open = true; this.cast({ t: 'chest', i: c.id });
    const p = { x: c.x, y: c.y, z: c.z };
    this.dropNear(this.rollItem(true), p); this.dropNear(this.rollItem(false), p); this.dropNear({ k: 'mat', r: 0, n: 40 }, p);
  }
  heal(p, k) { const h = D.HEALS[k]; p.hp = Math.min(100, p.hp + h.hp); p.sh = Math.min(100, p.sh + h.sh); }

  hurt(q, d, by, head, how) {
    if (!q.alive || this.state !== 'play') return;
    d = Math.max(1, Math.round(d)); const sh = how === 'storm' ? 0 : Math.min(q.sh, d);
    q.sh -= sh; q.hp -= d - sh;
    if (by) { q.last = by.id; q.hitAt = this.time; if (q.bot) q.bot.onHit(by); }
    const m = { t: 'hurt', id: q.id, by: by ? by.id : -1, d, head, sh: sh > 0, how };
    if (by) this.to(by.id, m);
    this.to(q.id, m);
    if (q.hp <= 0) this.kill(q, by || (this.time - q.hitAt < 12 ? this.players[q.last] : null), how);
  }
  kill(q, by, how) {
    q.hp = 0; q.alive = false;
    const alive = this.players.filter((p) => p.alive); q.rank = alive.length + 1;
    if (by && by !== q) by.kills++;
    this.cast({ t: 'dead', id: q.id, by: by ? by.id : -1, how, left: alive.length, rank: q.rank });
    if (q.bot) { q.bot.dropAll(); }
    if (alive.length <= 1 || !alive.some((p) => p.human)) this.overIn = 1.6;
  }
  finish() {
    const alive = this.players.filter((p) => p.alive).sort((a, b) => b.kills - a.kills || b.hp + b.sh - a.hp - a.sh);
    const solo = alive.length === 1; alive.forEach((p, i) => { p.rank = i + 1; });
    this.state = 'over'; this.overIn = 0;
    this.cast({ t: 'over', win: solo ? alive[0].id : -1, list: this.players.map((p) => ({ id: p.id, name: p.name, rank: p.rank, kills: p.kills, human: p.human })).sort((a, b) => a.rank - b.rank) });
  }
  toLobby() { this.state = 'lobby'; this.players = []; this.lobby(); }

  tick(dt) {
    if (this.state !== 'play') return;
    this.time += dt;
    if (this.overIn > 0 && (this.overIn -= dt) <= 0) return this.finish();
    const st = D.stormAt(this.storm, this.time);
    this.st = st;
    for (const p of this.players) if (p.bot && p.alive) p.bot.tick(dt);
    if ((this.stormAcc += dt) >= 1) {
      this.stormAcc -= 1;
      for (const p of this.players) if (p.alive && p.mode === 3 && Math.hypot(p.x - st.x, p.z - st.z) > st.r) this.hurt(p, st.dps, null, false, 'storm');
    }
    if (this.state !== 'play') return;
    this.cast({ t: 's', time: r2(this.time), p: this.players.map((p) => [r2(p.x), r2(p.y), r2(p.z), r2(p.yaw), r2(p.pitch), p.hp, p.sh, p.mode, p.w, p.fl, p.alive ? 1 : 0]) });
  }
}

// 坂が体の位置に建ったら、埋まらないように上へ乗せる
export function liftOnRamp(w, c, b) {
  if (c.t !== 'r' || Math.floor(b.x / D.C) !== c.cx || Math.floor(b.z / D.C) !== c.cz) return;
  const s = w.rampY(c, b.x, b.z);
  if (b.y < s && b.y > c.cy * D.H - 1.2) { b.y = s; b.vy = 0; b.ground = true; }
}
// 弾1発ぶんの判定(CPUと人間で共用)
export function traceShot(w, players, self, o, d, range) {
  const hit = w.raycast(o[0], o[1], o[2], d[0], d[1], d[2], range);
  let t = hit.t, res = hit.ref && hit.ref.kind === 'b' ? { b: hit.ref.key } : null, ref = hit.ref;
  for (const p of players) {
    if (p.id === self || !p.alive) continue;
    const h = rayPlayer(p, o[0], o[1], o[2], d[0], d[1], d[2]);
    if (h.t < t) { t = h.t; res = { p: p.id, h: h.head }; ref = { kind: 'p', id: p.id }; }
  }
  return { t, res, ref, e: [r2(o[0] + d[0] * t), r2(o[1] + d[1] * t), r2(o[2] + d[2] * t)] };
}
export function spreadDir(d, s) {
  const a = Math.random() * Math.PI * 2, r = s * Math.sqrt(Math.random());
  let ux = -d[2], uz = d[0]; const l = Math.hypot(ux, uz) || 1; ux /= l; uz /= l;
  const vx = -uz * d[1], vy = uz * d[0] - ux * d[2], vz = ux * d[1], c = Math.cos(a) * r, q = Math.sin(a) * r;
  const o = [d[0] + ux * c + vx * q, d[1] + vy * q, d[2] + uz * c + vz * q], n = Math.hypot(...o);
  return [o[0] / n, o[1] / n, o[2] / n];
}
