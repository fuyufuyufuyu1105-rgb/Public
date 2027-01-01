// 画面なしでCPU同士の試合を最後まで回して、進行が止まらないか確かめる
import { Host } from '../src/host.js';
import { World } from '../src/world.js';
import * as D from '../src/defs.js';
import assert from 'node:assert';

const a = new World(77), b = new World(77);
assert.deepEqual([...a.hgt], [...b.hgt]); assert.deepEqual([...a.pieces.keys()], [...b.pieces.keys()]);
assert.equal(a.unsupported().length, 0, '家は最初から崩れない');

// 2階への階段を歩いて上れる
let tested = 0;
for (let s = 1; s < 9; s++) { const w = new World(s); for (const h of w.houses.filter((h) => h.fl === 2)) {
  const b = { x: (h.cx + h.w - 0.5) * 4, z: (h.cz + 2.6) * 4, y: h.lv * D.H + 0.06, vx: 0, vy: 0, vz: 0, ground: true };
  for (let i = 0; i < 90; i++) w.move(b, 0, -6, false, 1 / 60);
  assert(b.y > (h.lv + 1) * D.H - 0.1, `階段 seed${s} y=${b.y} lv=${h.lv}`); tested++;
} }
console.log('stairs ok', tested);

for (const diff of ['easy', 'normal', 'hard']) for (let n = 0; n < 8; n++) {
  const h = new Host(); h.diff = diff; let over = null; const c = {};
h.start(1000 + n); h.humans.set(0, { id: 0, name: 'obs', send: (m) => { c[m.t] = (c[m.t] || 0) + 1; if (m.t === 'dead') (c.how ||= []).push(m.how + '@' + Math.round(h.time)); if (m.t === 'over') over = m; } });
  // 観戦だけなので「人間が全滅したら終了」を無効化
  const kill = h.kill.bind(h); h.kill = (...x) => { kill(...x); if (h.players.filter((p) => p.alive).length > 1) h.overIn = 0; };
  const t0 = performance.now(); let worst = 0, stuck = 0;
  while (!over && h.time < 400) { const t = performance.now(); h.tick(0.05); worst = Math.max(worst, performance.now() - t); for (const p of h.players) { assert([p.x, p.y, p.z].every(Number.isFinite)); if (p.alive && p.bot.stuck > 0.6) stuck++; } }
  assert(over, '試合が終わらない');
  console.log(diff, Math.round(h.time) + 's', 'ms/tick', ((performance.now() - t0) / (h.time * 20)).toFixed(2), 'max', worst.toFixed(0), 'chest', c.chest, 'shot', c.shot, 'built', c.built, 'stuck', stuck, c.how.join(' '));
}
