// ゲーム全体で使う数値。バランス調整はだいたいここだけで済む。
export const C = 4;        // 建築マスの幅
export const H = 3.2;      // 建築1階分の高さ
export const ISLAND = 104; // 歩ける範囲の半径
export const BODY_R = 0.35;
export const BODY_H = 1.75;
export const SPEED = 6.4;
export const SPRINT = 8.6;
export const JUMP = 8.2;
export const GRAV = 22;
export const BUS_Y = 78;
export const BUS_TIME = 15;
export const MAX_MATS = 300;
export const BUILD_COST = 10;
export const SLOTS = 4;

export const RARITY = [
  { name: 'コモン', color: '#b9c4d0', mul: 1 },
  { name: 'レア', color: '#3fa9ff', mul: 1.08 },
  { name: 'エピック', color: '#c46bff', mul: 1.16 },
  { name: 'レジェンド', color: '#ffab2e', mul: 1.25 },
];

export const GUNS = {
  pistol: { name: 'ピストル', dmg: 24, rate: 0.21, mag: 15, reload: 1.3, spread: 0.02, aim: 0.008, range: 80, head: 1.6, pellets: 1, best: 16, score: 1 },
  smg: { name: 'サブマシンガン', dmg: 17, rate: 0.09, mag: 30, reload: 1.8, spread: 0.036, aim: 0.02, range: 70, head: 1.5, pellets: 1, best: 12, score: 2 },
  sg: { name: 'ショットガン', dmg: 11, rate: 0.95, mag: 5, reload: 2.5, spread: 0.07, aim: 0.055, range: 30, head: 1.4, pellets: 8, best: 6, score: 2.5 },
  ar: { name: 'アサルトライフル', dmg: 29, rate: 0.18, mag: 30, reload: 2.1, spread: 0.02, aim: 0.006, range: 150, head: 1.6, pellets: 1, best: 24, score: 3 },
  sniper: { name: 'スナイパー', dmg: 95, rate: 1.4, mag: 4, reload: 2.8, spread: 0.05, aim: 0.0005, range: 300, head: 2.2, pellets: 1, best: 45, score: 2.4, scope: true },
};
export const HEALS = {
  shield: { name: 'シールド', time: 2, sh: 50, hp: 0, max: 3 },
  med: { name: '回復キット', time: 3.2, sh: 0, hp: 100, max: 2 },
};
export const itemName = (k) => (GUNS[k] || HEALS[k] || { name: '資材' }).name;

export const DIFF = {
  easy: { name: 'よわい', err: 0.085, react: 1.1, dmg: 0.55, build: 0.1, sight: 42 },
  normal: { name: 'ふつう', err: 0.05, react: 0.65, dmg: 0.75, build: 0.45, sight: 58 },
  hard: { name: 'つよい', err: 0.026, react: 0.35, dmg: 1, build: 0.85, sight: 75 },
};

// 嵐: wait秒待ってからshrink秒かけて半径rへ
export const STORM = [
  { wait: 50, shrink: 30, r: 58, dps: 1 },
  { wait: 30, shrink: 25, r: 32, dps: 3 },
  { wait: 20, shrink: 20, r: 14, dps: 6 },
  { wait: 15, shrink: 25, r: 0, dps: 10 },
];
export const STORM_R0 = 135;

export function gunDamage(k, r, dist, head) {
  const g = GUNS[k];
  let f = 1;
  if (!g.scope) { const s = g.range * 0.4; if (dist > s) f = Math.max(0.35, 1 - 0.65 * (dist - s) / (g.range - s)); }
  return g.dmg * RARITY[r].mul * f * (head ? g.head : 1);
}

export function makeStorm(rand) {
  let x = 0, z = 0, r = STORM_R0; const out = [];
  for (const p of STORM) {
    const a = rand() * Math.PI * 2;
    const room = Math.min(r - p.r, out.length ? 99 : 32) * 0.8 * Math.sqrt(rand());
    const nx = x + Math.cos(a) * room, nz = z + Math.sin(a) * room;
    out.push({ ...p, x0: x, z0: z, r0: r, x: nx, z: nz });
    x = nx; z = nz; r = p.r;
  }
  return out;
}
export function stormAt(sch, t) {
  t -= BUS_TIME;
  for (let i = 0; i < sch.length; i++) {
    const p = sch[i];
    const cur = { x: p.x0, z: p.z0, r: p.r0, nx: p.x, nz: p.z, nr: p.r, dps: p.dps, i };
    if (t < p.wait) return { ...cur, left: p.wait - Math.max(0, t), moving: false };
    t -= p.wait;
    if (t < p.shrink) {
      const k = t / p.shrink;
      return { ...cur, x: p.x0 + (p.x - p.x0) * k, z: p.z0 + (p.z - p.z0) * k, r: p.r0 + (p.r - p.r0) * k, left: p.shrink - t, moving: true };
    }
    t -= p.shrink;
  }
  const l = sch[sch.length - 1];
  return { x: l.x, z: l.z, r: 0, nx: l.x, nz: l.z, nr: 0, dps: 14, left: 0, moving: false, i: sch.length };
}
export function busAt(bus, t) {
  const k = Math.min(1, Math.max(0, t / BUS_TIME)) * 2 - 1;
  return { x: bus.x + bus.dx * k * 95, y: BUS_Y, z: bus.z + bus.dz * k * 95 };
}
export const lookDir = (yaw, pitch) => {
  const c = Math.cos(pitch);
  return [-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c];
};
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
