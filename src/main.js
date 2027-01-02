import * as THREE from 'three';
import * as D from './defs.js';
import { World } from './world.js';
import { Host, traceShot, spreadDir, cleanName } from './host.js';
import { View, SKINS } from './scene.js';
import { openRoom, joinRoom, netError } from './net.js';
import * as A from './audio.js';

const $ = (i) => document.getElementById(i), { C, H } = D;
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('lf-' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('lf-' + k, JSON.stringify(v)); } catch { /* 保存できない環境では覚えないだけ */ } } };
const touch = matchMedia('(pointer: coarse)').matches || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1) || new URLSearchParams(location.search).has('touch');
document.body.classList.toggle('touch', touch);

const view = new View($('cv'), touch), cam = view.cam;
let host = null, room = null, link = null, myId = 0, mode = 'home', G = null, sens = store.get('sens', 1), timer = null, lobbyList = [];
A.setVolume(store.get('vol', 0.6));

// ---------- 画面の切りかえ ----------
function show(m) {
  mode = m; document.body.dataset.mode = m;
  for (const s of ['home', 'lobby', 'hud', 'over', 'pause', 'dead']) $(s).hidden = !(s === m || (s === 'hud' && (m === 'play' || m === 'over')));
  if (m !== 'play' && document.pointerLockElement) document.exitPointerLock();
}
function toast(s, ms = 3200) { const e = el('div', 'toast', s); $('toasts').append(e); setTimeout(() => e.remove(), ms); }
function notice(s) { $('err').textContent = s || ''; }
let spot = null;
function stage() { // タイトル背景: 島の上にキャラを並べる
  G = null; const w = new World((Math.random() * 1e9) | 0); view.load(w);
  spot = { x: 0, z: 0 }; let best = -1e9;
  for (let i = 0; i < 400; i++) {
    const x = (Math.random() - 0.5) * 130, z = (Math.random() - 0.5) * 130, y = w.height(x, z); let sc = -w.near(x, z + 3, 7).size * 4 + Math.random();
    for (const [a, b] of [[-3, 0], [3, 0], [0, 6], [-2, 4], [2, 4], [0, -4]]) sc -= Math.abs(w.height(x + a, z + b) - y) * 5;
    if (w.houses.some((h) => h.mz < z - 12 && h.mz > z - 45 && Math.abs(h.mx - x) < 18)) sc += 4;
    if (sc > best) { best = sc; spot = { x, y, z }; }
  }
}
function stopAll() { room?.close(); link?.close?.(); if (timer) { timer.terminate(); timer = null; } room = host = link = null; lobbyList = []; }
function home(msg) { stopAll(); stage(); show('home'); homeDiff(); notice(msg); busy(false); }
function busy(b, s) { for (const x of ['bSolo', 'bMake', 'bJoin']) $(x).disabled = b; $('busy').textContent = b ? s : ''; }

// ---------- 部屋 ----------
function makeHost() {
  host = new Host(); host.diff = soloDiff || store.get('diff', 'normal');
  host.join(myName(), (m) => { const c = JSON.parse(JSON.stringify(m)); Promise.resolve().then(() => onMsg(c)); });
  const h = host; link = { send: (m) => { if (m.t === 'loot') h.loot(0, m.l); else h.msg(0, m); } };
  // 別タブを見ている間も試合が止まらないよう、Workerの時計で進める
  let last = performance.now(); timer = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),50)'], { type: 'text/javascript' })));
  timer.onmessage = () => { const n = performance.now(), dt = (n - last) / 1000; last = n; let left = Math.min(0.5, dt); while (left > 0.001) { const s = Math.min(0.06, left); h.tick(s); left -= s; } room?.alive(dt); };
}
const myName = () => { const n = cleanName($('name').value); store.set('name', $('name').value.trim() ? n : ''); return n; };
// 対応端末(Androidなど)では全画面・横向きにする
const full = () => { if (touch) document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape')).catch(() => {}); };
$('bSolo').onclick = () => { full(); A.unlock(); A.play('ui'); makeHost(); host.start(); };
$('bMake').onclick = async () => {
  full();  A.unlock(); A.play('ui'); notice(''); busy(true, '部屋を作っています…');
  makeHost(); const h = host;
  try { const r = await openRoom(h); if (host !== h) return r.close(); room = r; $('code').textContent = r.code; show('lobby'); lobby(); busy(false); } catch (e) { home(netError(e)); }
};
$('bJoin').onclick = async () => {
  full(); A.unlock(); const code = $('joinCode').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (code.length !== 5) return notice('部屋コードは5文字だよ。');
  A.play('ui'); notice(''); busy(true, '部屋に入っています…');
  try { const l = await joinRoom(code, myName(), onMsg, () => home('部屋との接続が切れました。部屋主が抜けたか、ネットが不安定かもしれません。')); link = l; $('code').textContent = code; if (mode === 'home') { show('lobby'); lobby(); } busy(false); } catch (e) { home(netError(e)); }
};
$('joinCode').onkeydown = (e) => { if (e.key === 'Enter') $('bJoin').click(); };
const inviteUrl = () => location.href.split(/[?#]/)[0] + '?room=' + $('code').textContent;
$('bCopy').onclick = async () => {
  const url = /^https?:/.test(location.protocol) ? inviteUrl() : $('code').textContent;
  if (touch && navigator.share && url.startsWith('http')) { try { await navigator.share({ title: 'ラストフォー', text: '一緒に遊ぼう！', url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); toast('招待をコピーしたよ。友達に送ってね。'); } catch { prompt('これを友達に送ってね', url); }
};
$('bStart').onclick = () => { A.play('ui'); host?.start(); };
$('bLeave').onclick = $('bQuit').onclick = $('bQuit2').onclick = $('bQuit3').onclick = () => home();
$('bAgain').onclick = () => { if (room) { host.toLobby(); } else host?.start(); };
for (const b of $('diff').children) b.onclick = () => { if (!host) return; host.diff = b.dataset.d; soloDiff = b.dataset.d; store.set('diff', b.dataset.d); host.lobby(); };
const homeDiff = () => { for (const b of $('diffH').children) b.setAttribute('aria-pressed', b.dataset.d === store.get('diff', 'normal')); };
for (const b of $('diffH').children) b.onclick = () => { store.set('diff', b.dataset.d); soloDiff = b.dataset.d; for (const x of $('diffH').children) x.setAttribute('aria-pressed', x === b); };
let soloDiff = null;
function lobby() {
  const box = $('slots'); box.textContent = '';
  for (let i = 0; i < 4; i++) { const p = lobbyList.find((x) => x.id === i), e = el('div', 'slot' + (p ? '' : ' cpu')); e.style.setProperty('--c', SKINS[i].main); e.append(el('b', '', p ? p.name : 'CPU'), el('span', '', p ? (i === myId ? 'あなた' : i === 0 ? '部屋主' : '参加中') : 'だれか来たら交代')); box.append(e); }
  const isHost = !!host; $('bStart').hidden = !isHost; $('waitHost').hidden = isHost; $('waitHost').textContent = lobbyState === 'play' ? '今は試合中。次の試合から参加できるよ。' : '部屋主がスタートするのを待っています…';
  for (const b of $('diff').children) { b.disabled = !isHost; b.setAttribute('aria-pressed', b.dataset.d === curDiff); }
}
let lobbyState = 'lobby', curDiff = 'normal';

// ---------- 受信 ----------
function onMsg(m) {
  if (m.t === 'welcome') { myId = m.id; return; }
  if (m.t === 'lobby') {
    lobbyList = Array.isArray(m.list) ? m.list : []; lobbyState = m.state; curDiff = m.diff; lobby();
    if (m.state === 'lobby' && (mode === 'over' || mode === 'play' || mode === 'dead' || mode === 'pause')) { stage(); show('lobby'); }
    return;
  }
  if (m.t === 'start') return begin(m);
  if (!G) return; const g = G, w = g.w;
  const at = (x, y, z) => { const c = cam.position, d = Math.hypot(x - c.x, y - c.y, z - c.z), r = ((x - c.x) * Math.cos(cam.rotation.y) - (z - c.z) * Math.sin(cam.rotation.y)) / (d + 1); return [1 / (1 + d / 14), r]; };
  switch (m.t) {
    case 's':
      g.time = m.time; g.timeAt = performance.now();
      m.p.forEach((a, i) => { const p = g.ps[i]; if (!p) return; p.hp = a[5]; p.sh = a[6]; p.alive = !!a[10]; if (i !== myId) { p.buf.push({ at: performance.now(), a }); if (p.buf.length > 20) p.buf.shift(); } });
      break;
    case 'shot': { const p = g.ps[m.id]; if (!p || !p.alive) break; const h = view.heroes[m.id], mz = h.muzzle(new THREE.Vector3()); h.kick = 1; view.flash(mz); for (const e of m.e) { view.tracer(mz, e, m.k); view.burst(...e, '#ffe9b0', 2, 2); } A.play(m.k, ...at(p.x, p.y, p.z)); p.loud = performance.now(); break; }
    case 'swing': view.heroes[m.id].sw = 1; break;
    case 'prop': { view.prop(m.k, m.i, m.dead); const o = m.dead ? w.removeProp(m.k, m.i) : (m.k === 't' ? w.trees : w.rocks)[m.i]; if (o) A.play(m.dead ? 'broke' : 'chop', ...at(o.x, o.y, o.z)); break; }
    case 'item': g.items.set(m.o.id, m.o); view.item(m.o); break;
    case 'gone': g.items.delete(m.i); view.noItem(m.i); break;
    case 'chest': { const c = w.chests[m.i]; if (c) { c.open = true; A.play('chest', ...at(c.x, c.y, c.z)); } break; }
    case 'give': gain(m.o); break;
    case 'hurt': hurt(m); break;
    case 'dead': dead(m); break;
    case 'note': toast(m.s); break;
    case 'over': over(m); break;
  }
}
function begin(m) {
  const w = new World(m.seed); myId = m.you; view.load(w, myId);
  const b = D.busAt(m.bus, 0);
  G = { w, bus: m.bus, sch: m.storm, time: 0, timeAt: performance.now(), items: new Map(), ps: m.roster.map((r) => ({ ...r, hp: 100, sh: 0, alive: true, buf: [], x: b.x, y: b.y, z: b.z, yaw: 0, pitch: 0, mode: 0, w: 'pick', fl: 0, loud: 0 })),
    me: { x: b.x, y: b.y, z: b.z, vx: 0, vy: 0, vz: 0, yaw: Math.atan2(-m.bus.dx, -m.bus.dz), pitch: -0.35, mode: 0, ground: false }, slots: [null, null, null, null], sel: -1, cool: 0, rel: 0, eye: 1.6, slide: 0, slideCd: 0, climb: 1, lean: 0, px: 0, py: 0, heal: 0, bloom: 0, kills: 0, sent: 0, asked: new Map(), step: 0, dist: 3.8, watch: -1, lastPlace: '' };
  for (const o of m.items) { G.items.set(o.id, o); view.item(o); }
  view.bus.visible = true; view.bus.rotation.y = Math.atan2(-m.bus.dx, -m.bus.dz);
  input.fire = input.aim = input.crouch = false; $('crB').classList.remove('on'); $('feed').textContent = ''; $('floats').textContent = ''; $('big').textContent = ''; $('dead').hidden = true; $('aimB').classList.remove('on');
  drawMap(w); show('play'); hotbar(); lock(); setTimeout(() => say('降りる場所をえらぼう', touch ? 'ジャンプボタンで飛び降りる' : 'スペースキーで飛び降りる'), 300);
}
function gain(o) {
  const g = G; if (!g.ps[myId].alive) return; A.play('pick');
  const h = D.HEALS[o.k];
  if (h) {
    let s = g.slots.find((x) => x && x.k === o.k && x.n < h.max); if (s) { const n = Math.min(h.max - s.n, o.n); s.n += n; o.n -= n; }
    if (o.n > 0) { const i = g.slots.indexOf(null); if (i >= 0) { g.slots[i] = { k: o.k, r: o.r, n: o.n }; o.n = 0; } }
    if (o.n > 0) { const i = g.sel >= 0 ? g.sel : 3; link.send({ t: 'drop', o: g.slots[i] }); g.slots[i] = { k: o.k, r: o.r, n: o.n }; g.heal = g.rel = 0; }
  } else {
    let i = g.slots.indexOf(null); if (i < 0) { i = g.sel >= 0 ? g.sel : 0; link.send({ t: 'drop', o: g.slots[i] }); g.rel = g.heal = 0; }
    g.slots[i] = { k: o.k, r: o.r, n: o.n }; if (g.sel < 0 && !input.fire) select(i);
  }
  pop(D.itemName(o.k)); hotbar();
}
function hurt(m) {
  const g = G, me = g.ps[myId], q = g.ps[m.id];
  if (m.by === myId && q) { float(q, m.d, m.head, m.sh); const c = $('mark'); c.className = ''; void c.offsetWidth; c.className = m.head ? 'go head' : 'go'; A.play(m.head ? 'head' : 'hit'); view.heroes[m.id].flash = 1; view.burst(q.x, q.y + 1.2, q.z, m.sh ? '#5fd0ff' : '#ffd9a0', 5, 3, 0.2); if (m.brk) { A.play('shield'); pop('シールド破壊'); } }
  if (m.id === myId && me) {
    g.heal = 0; if (m.brk) A.play('shield'); A.play(m.how === 'storm' ? 'storm' : 'hurt'); const v = $('vig'); v.className = ''; void v.offsetWidth; v.className = m.how === 'storm' ? 'st' : m.sh ? 'sh' : 'go';
    const b = g.ps[m.by]; if (b) { const a = el('i'); $('dirs').append(a); a.w = [b.x, b.z]; aimDir(a); setTimeout(() => a.remove(), 1100); }
  }
}
function aimDir(a) { const m = G.me, r = Math.atan2(-(a.w[0] - m.x), -(a.w[1] - m.z)); a.style.transform = `rotate(${D.angDiff(m.yaw, r)}rad)`; }
function dead(m) {
  const g = G, q = g.ps[m.id], b = g.ps[m.by]; q.alive = false; view.burst(q.x, q.y + 1, q.z, SKINS[m.id].main, 30, 6, 0.5);
  const e = el('div'), nm = (p) => { const s = el('b', '', p.name); s.style.color = SKINS[p.id].main; return s; };
  if (b && b !== q) e.append(nm(b), ` ${m.how === 'storm' ? '嵐で' : D.itemName(m.how)} ▸ `, nm(q)); else e.append(nm(q), ' が嵐に飲まれた');
  $('feed').append(e); setTimeout(() => e.remove(), 7000);
  if (m.by === myId && m.id !== myId) { g.kills++; A.play('kill'); say(`${q.name} を倒した！`, `残り ${m.left} 人`); }
  if (m.id === myId) {
    const l = g.slots.filter(Boolean); link.send({ t: 'loot', l });
    g.watch = m.by >= 0 && m.by !== myId ? m.by : -1; A.play('lose'); g.slots = [null, null, null, null]; g.rank = m.rank; hotbar();
    setTimeout(() => { if (G === g && mode !== 'over') { $('deadRank').textContent = m.rank; $('deadBy').textContent = b && b !== q ? `${b.name} にやられた` : '嵐に飲まれた'; $('dead').hidden = false; $('pause').hidden = true; if (document.pointerLockElement) document.exitPointerLock(); } }, 900);
  }
}
function over(m) {
  const g = G; $('dead').hidden = $('pause').hidden = true; const win = m.win === myId; A.play(win ? 'win' : 'ui'); show('over'); g.over = true; if (m.win >= 0) g.watch = m.win;
  const my = m.list.find((p) => p.id === myId); $('oTitle').textContent = win ? '優勝！' : `${my ? my.rank : '-'}位`; $('over').classList.toggle('win', win);
  $('oSub').textContent = win ? '最後の1人になった' : m.win >= 0 ? `優勝は ${g.ps[m.win].name}` : '残ったのはCPUだけ。次は勝とう！';
  const t = $('oList'); t.textContent = ''; for (const p of m.list) { const r = el('div', p.id === myId ? 'me' : ''); r.style.setProperty('--c', SKINS[p.id].main); r.append(el('b', '', p.rank), el('span', '', p.name + (p.human ? '' : ' (CPU)')), el('em', '', `${p.kills} キル`)); t.append(r); }
  $('bAgain').hidden = !host; $('bAgain').textContent = room ? 'ロビーにもどる' : 'もう一回'; $('oWait').hidden = !!host;
}

// ---------- 画面表示 ----------
let sayT; function say(a, b) { const e = $('big'); e.textContent = ''; e.append(el('b', '', a), el('span', '', b || '')); e.className = ''; void e.offsetWidth; e.className = 'go'; clearTimeout(sayT); sayT = setTimeout(() => { e.textContent = ''; }, 3200); }
function pop(s) { const e = el('div', '', s); $('pops').append(e); while ($('pops').children.length > 4) $('pops').firstChild.remove(); setTimeout(() => e.remove(), 1600); }
function float(q, d, head, sh) { const e = el('div', head ? 'head' : sh ? 'sh' : '', d); e.p = new THREE.Vector3(q.x + (Math.random() - 0.5) * 0.6, q.y + 1.9 + Math.random() * 0.3, q.z); e.t = 0; $('floats').append(e); }
function iconFor(k) { return ICON[k] || ''; }
const sv = (p, v = '0 0 48 24') => `<svg viewBox="${v}" aria-hidden="true">${p}</svg>`;
const ICON = {
  pick: sv('<path d="M20 7 40 27" stroke="#c98a52" stroke-width="4" stroke-linecap="round"/><path d="M10 17C12 9 19 3 29 3c-5 3-12 8-19 14z" fill="#dce8f3"/>', '0 0 44 32'),
  pistol: sv('<path d="M10 6h27v6H24l-2 2h-4l-2 8h-7l3-12h-2z"/>'), smg: sv('<path d="M8 6h24v2h9v3h-9v2h-5v9h-5v-9h-4l-2 6h-5l2-7H8z"/>'),
  sg: sv('<path d="M2 11l10-4h34v3H33v4H20l-7 1-10 4z"/>'), ar: sv('<path d="M1 9h9l3-3h19v2h14v3H33v2h-5l2 8h-5l-3-8h-3l-2 6h-4l1-6-4-1-9 4z"/>'),
  sniper: sv('<path d="M1 11l10-2V8h22v1h14v2H30l-2 3h-9l-2 5h-4l1-5-12 3zM15 3h14v3H15z"/>'),
  shield: sv('<path d="M12 2l9 3v7c0 6-4 9-9 11-5-2-9-5-9-11V5z" fill="#4fcbff"/>', '0 0 24 25'), med: sv('<rect x="2" y="5" width="22" height="17" rx="4" fill="#fff"/><path d="M11 8h4v4h4v4h-4v4h-4v-4H7v-4h4z" fill="#ef4444"/>', '0 0 26 25'),
};
function hotbar() {
  const g = G, b = $('bar'); b.textContent = '';
  const add = (i, k, r, n, key) => { const e = el('button', 'it' + (g.sel === i ? ' on' : '')); if (r >= 0) e.style.setProperty('--c', D.RARITY[r].color); e.innerHTML = iconFor(k); if (n !== '') e.append(el('b', '', n)); if (!touch) e.append(el('i', '', key)); e.setAttribute('aria-label', k ? D.itemName(k) : '空き'); e.onpointerdown = (ev) => { ev.preventDefault(); ev.stopPropagation(); select(i); }; b.append(e); };
  add(-1, 'pick', -1, '', 'F'); g.slots.forEach((s, i) => add(i, s?.k, s ? s.r : -1, s ? s.n : '', i + 1));
}
function select(i) { const g = G; if (!g || !g.ps[myId].alive) return; if (i >= 0 && !g.slots[i]) return; g.sel = i; g.rel = g.heal = 0; g.cool = Math.max(g.cool, 0.18); hotbar(); A.play('reload', 0.4); }
const mapC = document.createElement('canvas'); mapC.width = mapC.height = 120;
function drawMap(w) {
  const x = mapC.getContext('2d'), im = x.createImageData(120, 120), cols = [[84, 98, 62], [102, 114, 72], [124, 130, 86], [146, 146, 104]];
  for (let j = 0; j < 120; j++) for (let i = 0; i < 120; i++) { const px = -120 + i * 2 + 1, pz = -120 + j * 2 + 1, d = Math.hypot(px, pz), h = w.height(px, pz), c = d > 104 ? [28, 62, 78] : d > 95 ? [178, 162, 128] : cols[Math.max(0, Math.min(3, Math.round(h / H)))]; im.data.set([...c, 255], (j * 120 + i) * 4); }
  x.putImageData(im, 0, 0); x.fillStyle = '#e6e9ea'; for (const h of w.houses) x.fillRect((h.cx * C + 120) / 2, (h.cz * C + 120) / 2, h.w * 2, h.d * 2);
}
function miniMap(st) {
  const cv = $('map'), x = cv.getContext('2d'), S = cv.width, k = S / 216, o = S / 2; x.setTransform(1, 0, 0, 1, 0, 0); x.imageSmoothingEnabled = true; x.drawImage(mapC, 6, 6, 108, 108, 0, 0, S, S);
  x.fillStyle = 'rgba(226,84,24,.5)'; x.beginPath(); x.rect(0, 0, S, S); x.moveTo(o + (st.x + st.r) * k, o + st.z * k); x.arc(o + st.x * k, o + st.z * k, st.r * k, 0, 7, true); x.fill('evenodd');
  x.lineWidth = 3; x.strokeStyle = '#fff'; x.beginPath(); x.arc(o + st.nx * k, o + st.nz * k, Math.max(1, st.nr * k), 0, 7); x.stroke();
  const g = G, f = g.ps[myId].alive ? g.me : g.ps[g.watch] || g.me;
  if (g.time < D.BUS_TIME) { const b = D.busAt(g.bus, g.time), a = D.busAt(g.bus, D.BUS_TIME); x.setLineDash([6, 5]); x.beginPath(); x.moveTo(o + b.x * k, o + b.z * k); x.lineTo(o + a.x * k, o + a.z * k); x.stroke(); x.setLineDash([]); }
  for (const p of g.ps) if (p.id !== myId && p.alive && performance.now() - p.loud < 1200) { x.fillStyle = '#ff3b30'; x.beginPath(); x.arc(o + p.x * k, o + p.z * k, 5, 0, 7); x.fill(); }
  x.translate(o + f.x * k, o + f.z * k); x.rotate(-f.yaw); x.fillStyle = '#ffd23f'; x.strokeStyle = '#14213d'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(0, -11); x.lineTo(8, 8); x.lineTo(0, 4); x.lineTo(-8, 8); x.closePath(); x.fill(); x.stroke();
}

// ---------- 操作 ----------
const input = { k: new Set(), fire: false, aim: false, jump: false, jx: 0, jy: 0, use: false, press: false };
const lock = () => { if (!touch && mode === 'play' && !$('cv').ownerDocument.pointerLockElement) { try { $('cv').requestPointerLock()?.catch?.(() => {}); } catch { /* 固定できなくてもクリックで再挑戦できる */ } } };
const playing = () => mode === 'play' && G && $('pause').hidden && $('dead').hidden;
function look(dx, dy, s) { const g = G; if (!g) return; g.turn = (g.turn || 0) + Math.hypot(dx, dy) * s; const z = aiming() ? (gun() && D.GUNS[gun().k].scope ? 0.3 : 0.6) : 1; g.me.yaw -= dx * s * sens * z; g.me.pitch = D.clamp(g.me.pitch - dy * s * sens * z, -1.45, 1.45); }
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && mode === 'play' && !touch && G && G.ps[myId].alive) pause(true); });
function pause(b) { $('pause').hidden = !b; input.fire = input.aim = false; input.k.clear(); if (!b) lock(); }
$('bResume').onclick = () => pause(false); $('bMenu').onclick = () => pause(true);
$('bWatch').onclick = () => { $('dead').hidden = true; toast('観戦中。メニューから抜けられるよ。'); };
if (!touch) {
  addEventListener('mousemove', (e) => { if (document.pointerLockElement && playing()) look(D.clamp(e.movementX, -250, 250), D.clamp(e.movementY, -250, 250), 0.0022); });
  $('cv').addEventListener('mousedown', (e) => { A.unlock(); if (!playing()) return; if (!document.pointerLockElement) return lock(); if (e.button === 0) { input.fire = true; input.press = true; if (!G.ps[myId].alive) watchNext(); } if (e.button === 2) input.aim = true; });
  addEventListener('mouseup', (e) => { if (e.button === 0) input.fire = false; if (e.button === 2) input.aim = false; });
  addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('wheel', (e) => { if (!playing() || !e.deltaY) return; const g = G, d = Math.sign(e.deltaY); let i = g.sel; for (let n = 0; n < 5; n++) { i += d; if (i > 3) i = -1; if (i < -1) i = 3; if (i < 0 || g.slots[i]) break; } select(i); }, { passive: true });
  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || !playing()) return; if (['Space', 'Tab'].includes(e.code)) e.preventDefault(); if (e.repeat) return; input.k.add(e.code);
    if (e.code === 'Space') input.jump = true; if (e.code === 'KeyE') input.use = true; if (e.code === 'KeyR') reload(); if (e.code === 'KeyF') select(-1); if (e.code === 'KeyC') input.crouch = !input.crouch;
    if (/^Digit[1-4]$/.test(e.code)) select(+e.code[5] - 1);
  });
  addEventListener('keyup', (e) => input.k.delete(e.code)); addEventListener('blur', () => { input.k.clear(); input.fire = input.aim = false; });
} else {
  let js = -1, lk = -1, lx = 0, ly = 0, ox = 0, oy = 0; const cv = $('cv'), st = $('stick');
  cv.addEventListener('pointerdown', (e) => {
    A.unlock(); if (mode !== 'play') return; e.preventDefault(); cv.setPointerCapture(e.pointerId);
    if (!G.ps[myId].alive) watchNext();
    if (e.clientX < innerWidth * 0.42 && js < 0) { js = e.pointerId; ox = e.clientX; oy = e.clientY; st.style.cssText = `left:${ox}px;top:${oy}px;opacity:1`; } else if (lk < 0) { lk = e.pointerId; lx = e.clientX; ly = e.clientY; }
  });
  cv.addEventListener('pointermove', (e) => {
    if (e.pointerId === js) { let x = e.clientX - ox, y = e.clientY - oy; const l = Math.hypot(x, y), m = 52; if (l > m) { x *= m / l; y *= m / l; } input.jx = x / m; input.jy = y / m; st.firstElementChild.style.transform = `translate(${x}px,${y}px)`; }
    if (e.pointerId === lk) { look(e.clientX - lx, e.clientY - ly, 0.0062); lx = e.clientX; ly = e.clientY; }
  });
  const up = (e) => { if (e.pointerId === js) { js = -1; input.jx = input.jy = 0; st.style.cssText = ''; st.firstElementChild.style.transform = ''; } if (e.pointerId === lk) lk = -1; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  const hold = (id, on, off, drag) => { const b = $(id); let p = -1, x = 0, y = 0; b.addEventListener('pointerdown', (e) => { e.preventDefault(); A.unlock(); if (!playing()) return; p = e.pointerId; b.setPointerCapture(p); x = e.clientX; y = e.clientY; b.classList.add('hold'); on(); }); if (drag) b.addEventListener('pointermove', (e) => { if (e.pointerId === p) { look(e.clientX - x, e.clientY - y, 0.0062); x = e.clientX; y = e.clientY; } }); const u = (e) => { if (e.pointerId === p) { p = -1; b.classList.remove('hold'); off?.(); } }; b.addEventListener('pointerup', u); b.addEventListener('pointercancel', u); };
  hold('fireB', () => { input.fire = input.press = true; }, () => { input.fire = false; }, true); hold('jumpB', () => { input.jump = true; }, null, true); hold('aimB', () => { input.aim = !input.aim; $('aimB').classList.toggle('on', input.aim); }, null, true); hold('relB', reload); hold('crB', () => { input.crouch = !input.crouch; }, null, true);
  addEventListener('contextmenu', (e) => e.preventDefault()); document.addEventListener('gesturestart', (e) => e.preventDefault());
}
$('use').addEventListener('pointerdown', (e) => { e.preventDefault(); input.use = true; });
function watchNext() { const g = G, a = g.ps.filter((p) => p.alive); if (a.length) g.watch = a[(a.findIndex((p) => p.id === g.watch) + 1) % a.length].id; }
const gun = () => { const g = G; const s = g.sel >= 0 ? g.slots[g.sel] : null; return s && D.GUNS[s.k] ? s : null; };
const aiming = () => input.aim && !!gun() && G.rel <= 0 && G.me.mode === 3;
function reload() { const s = G && gun(); if (s && G.rel <= 0 && s.n < D.GUNS[s.k].mag) { G.rel = D.GUNS[s.k].reload; A.play('reload'); } }

// ---------- 自分の動き ----------
const foes = () => G.ps.filter((p) => p.id !== myId);
const eye = () => [G.me.x, G.me.y + G.eye, G.me.z];
function camRay() { // 照準(画面中央)が指している点
  const g = G, d = D.lookDir(g.me.yaw, g.me.pitch), o = eye(), r = traceShot(g.w, foes(), myId, o, d, 300); return { ...r, pt: r.e };
}
const norm = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
function shoot(s) {
  const g = G, K = D.GUNS[s.k], m = g.me, o = eye(); let t = camRay().pt;
  if (assist) { // ほぼ合っていれば弾も吸い付く
    const d = D.lookDir(m.yaw, m.pitch); let best = (K.scope ? 0.02 : 0.055) * (assist > 1 ? 1 : 0.6); for (const p of foes()) { if (!p.alive || p.mode < 2) continue; const q = norm(p.x - cam.position.x, p.y + (p.fl & 8 ? 0.65 : 1.1) - cam.position.y, p.z - cam.position.z), a = Math.acos(Math.min(1, q[0] * d[0] + q[1] * d[1] + q[2] * d[2])); if (a < best && g.w.clear(...o, p.x, p.y + (p.fl & 8 ? 0.65 : 1.1), p.z)) { best = a; t = [p.x, p.y + (p.fl & 8 ? 0.65 : 1.1), p.z]; } }
  }
  const base = norm(t[0] - o[0], t[1] - o[1], t[2] - o[2]), sp = (aiming() ? K.aim : K.spread) * (1 + g.bloom) * (m.ground ? 1 : 1.6), hs = [], es = [], mz = view.hands.muzzle(new THREE.Vector3());
  for (let i = 0; i < K.pellets; i++) { const r = traceShot(g.w, foes(), myId, o, spreadDir(base, sp), K.range * 1.2); if (r.res) hs.push(r.res); es.push(r.e); view.tracer(mz, r.e, s.k); if (r.ref) view.burst(...r.e, r.ref.kind === 'b' ? '#a9afb2' : r.ref.kind === 'p' ? '#fff' : '#cdbb8d', 3, 2.5); }
  view.hands.fire(); A.play(s.k, 0.8); g.bloom = Math.min(1.4, g.bloom + 0.22); m.pitch = Math.min(1.45, m.pitch + (K.scope ? 0.035 : s.k === 'sg' ? 0.03 : 0.0055)); m.yaw += (Math.random() - 0.5) * 0.005;
  s.n--; g.cool = K.rate; link.send({ t: 'shoot', k: s.k, r: s.r, h: hs, e: es }); hotbar(); if (s.n <= 0) reload();
}
function swing() {
  const g = G, m = g.me, o = eye(), t = camRay().pt; let r = traceShot(g.w, foes(), myId, o, norm(t[0] - o[0], t[1] - o[1], t[2] - o[2]), 3.1);
  if (!r.ref || r.ref.kind === 'g') r = traceShot(g.w, foes(), myId, [m.x, m.y + 0.9, m.z], D.lookDir(m.yaw, 0), 2.6);
  g.cool = 0.48; view.hands.sw = 1; A.play('swing'); const f = r.ref, x = f && f.kind === 'p' ? { p: f.id } : f && (f.kind === 't' || f.kind === 'k') ? { k: f.kind, i: f.id } : {}; link.send({ t: 'swing', ...x });
}
// オートエイム(全機種): 見えている敵のほうへ視点を引き寄せる。0=オフ 1=よわい 2=つよい
let assist = store.get('assist', 2);
const drawAssist = () => { for (const b of $('assist').children) b.setAttribute('aria-pressed', +b.dataset.a === assist); };
for (const b of $('assist').children) b.onclick = () => { assist = +b.dataset.a; store.set('assist', assist); drawAssist(); }; drawAssist();
function autoAim(dt) {
  const g = G, m = g.me, s = gun(), turn = (g.turn || 0) / Math.max(dt, 0.001); g.turn = 0;
  if (!assist || !s || !playing() || g.over || m.mode !== 3 || !g.ps[myId].alive || g.rel > 0) return;
  const K = D.GUNS[s.k], hot = input.fire || aiming(), o = eye(), cone = (hot ? 0.34 : 0.16) * (assist > 1 ? 1 : 0.55) * (aiming() && K.scope ? 0.4 : 1); let best = cone, t = null;
  for (const p of foes()) {
    if (!p.alive || p.mode < 2) continue; const y = p.y + (p.fl & 8 ? 0.65 : 1.15), dx = p.x - o[0], dy = y - o[1], dz = p.z - o[2], l = Math.hypot(dx, dy, dz); if (l > Math.min(K.range, 160) || l < 0.5) continue;
    const ey = D.angDiff(Math.atan2(-dx, -dz), m.yaw), ep = Math.asin(dy / l) - m.pitch, a = Math.hypot(ey, ep); if (a < best && g.w.clear(...o, p.x, y, p.z)) { best = a; t = [ey, ep]; }
  }
  if (!t) return; // 自分で大きく振り向いている間は弱めて、じゃまをしない
  const k = 1 - Math.exp(-dt * (hot ? 13 : 4) * (assist > 1 ? 1 : 0.45) / (1 + turn * 0.8)); m.yaw += t[0] * k; m.pitch = D.clamp(m.pitch + t[1] * k, -1.45, 1.45);
}
// スマホ・iPad用: 照準が敵に合っている間は自動で撃つ
let auto = store.get('auto', true); $('auto').checked = auto; $('auto').onchange = () => { auto = $('auto').checked; store.set('auto', auto); };
function autoFire() {
  const s = touch && auto && playing() && G.me.mode === 3 && G.ps[myId].alive && gun(); if (!s || G.rel > 0 || G.heal > 0 || G.cool > 0) return false; const K = D.GUNS[s.k]; if (K.scope && !aiming()) return false;
  const d = D.lookDir(G.me.yaw, G.me.pitch), o = eye(), lim = K.scope ? 0.012 : 0.04; return foes().some((p) => { if (!p.alive || p.mode < 3) return false; const y = p.y + (p.fl & 8 ? 0.65 : 1.1), v = [p.x - o[0], y - o[1], p.z - o[2]], l = Math.hypot(...v), a = Math.acos(Math.min(1, (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / l)); return l < K.range * 0.9 && a < lim + 0.25 / l && G.w.clear(...o, p.x, y, p.z); });
}
let near = null;
function step(dt) {
  const g = G, m = g.me, p = g.ps[myId], w = g.w, K = input.k; if (!p.alive || g.over) { input.jump = input.use = input.press = false; return; }
  const act = playing(), fire = input.fire || input.press || autoFire(); let ix = input.jx, iz = input.jy;
  if (act && !touch) { ix = (K.has('KeyD') || K.has('ArrowRight') ? 1 : 0) - (K.has('KeyA') || K.has('ArrowLeft') ? 1 : 0); iz = (K.has('KeyS') || K.has('ArrowDown') ? 1 : 0) - (K.has('KeyW') || K.has('ArrowUp') ? 1 : 0); }
  if (!act) ix = iz = 0; const l = Math.hypot(ix, iz); if (l > 1) { ix /= l; iz /= l; } const s = Math.sin(m.yaw), c = Math.cos(m.yaw), wx = ix * c + iz * s, wz = iz * c - ix * s;
  if (m.mode === 0) {
    const t = g.time + (performance.now() - g.timeAt) / 1000, b = D.busAt(g.bus, t); m.x = b.x; m.y = b.y; m.z = b.z;
    if ((input.jump && t > 0.8) || t >= D.BUS_TIME) { m.mode = 1; m.vx = g.bus.dx * 8; m.vz = g.bus.dz * 8; m.vy = -2; A.play('glide'); }
  } else if (m.mode < 3) { const was = m.glide; if (w.airMove(m, wx, wz, dt)) { m.mode = 3; A.play('chop', 0.5); } else { m.mode = m.glide ? 2 : 1; if (m.glide && !was) A.play('glide'); } }
  else {
    const down = act && input.crouch, busy = aiming() || g.heal > 0 || g.rel > 0 || fire, wantRun = iz < -0.3 && !busy && (touch ? l > 0.92 : K.has('ShiftLeft') || K.has('ShiftRight')), hs = Math.hypot(m.vx, m.vz), wasG = m.ground;
    // スライディング: 走っている時にしゃがむと滑る。下り坂では伸びる
    g.slideCd -= dt; if (down && !g.down && hs > 6.9 && m.ground && g.slideCd <= 0) { const k = 11.5 / hs; m.vx *= k; m.vz *= k; g.slide = 1; g.slideCd = 1.6; A.play('slide'); } g.down = down;
    if (g.slide > 0) { const y1 = w.height(m.x + m.vx * 0.1, m.z + m.vz * 0.1), dn = m.ground ? (w.height(m.x, m.z) - y1) / 0.1 : 0; g.slide -= dt * (dn > 1.2 ? 0.25 : 0.95); if (!down || hs < 3.6) g.slide = 0; }
    const sliding = g.slide > 0, low = down || sliding || ((m.h || D.BODY_H) < 1.5 && !w.canStand(m)), run = wantRun && !low; m.h = low ? 1.15 : D.BODY_H; g.run = run; g.crouch = low;
    const sp = low ? 3.3 : g.heal > 0 ? 3.2 : aiming() ? 3.9 : run ? D.SPRINT : D.SPEED - 0.6, want = input.jump || (act && K.has('Space'));
    if (want && m.ground) { A.play('jump'); input.crouch = false; } m.grip = sliding ? 0.7 : 14; if (sliding) w.move(m, wx * 4, wz * 4, want, dt); else w.move(m, wx * sp, wz * sp, want, dt); if (sliding && !m.ground) g.slide = 0;
    // 壁登り: 空中で壁に向かって前進し続けると登る
    g.climbing = false; if (m.ground) g.climb = 1; else if (act && iz < -0.5 && g.climb > 0 && !low) { const d = [-s, 0, -c], hit = (y) => w.raycast(m.x, m.y + y, m.z, d[0], 0, d[2], 0.75).t < 0.74; if (hit(0.55) || hit(1.1)) { g.climb -= dt * 0.95; g.climbing = true; m.vy = Math.max(m.vy, 4.3); if ((g.step += dt * 5) > 1.4) { g.step = 0; A.play('step', 1.4); } } }
    if (m.ground && wasG && !sliding) { g.step += Math.hypot(m.vx, m.vz) * dt; if (g.step > (run ? 2.7 : 2.2)) { g.step = 0; A.play('step', low ? 0.4 : 1); } }
    g.land = !wasG && m.ground ? 1 : Math.max(0, (g.land || 0) - dt * 5);
  }
  const ey = (m.h || D.BODY_H) < 1.5 ? (g.slide > 0 ? 0.82 : 1.02) : 1.6; g.eye += (ey - g.eye) * Math.min(1, dt * 13);
  input.jump = false; g.cool -= dt; g.bloom = Math.max(0, g.bloom - dt * 1.8);
  const it = g.sel >= 0 ? g.slots[g.sel] : null, G1 = it && D.GUNS[it.k];
  if (g.rel > 0) { if (!G1) g.rel = 0; else if ((g.rel -= dt) <= 0) { it.n = G1.mag; hotbar(); A.play('reload', 0.6); } }
  if (g.heal > 0) { if (!it || !D.HEALS[it.k]) g.heal = 0; else if ((g.heal -= dt) <= 0) { link.send({ t: 'heal', k: it.k }); A.play('heal'); if (--it.n <= 0) { g.slots[g.sel] = null; g.sel = -1; } hotbar(); } }
  if (m.mode === 3) {
    if (act && fire && g.cool <= 0) {
      if (!it) swing(); else if (G1) { if (g.rel <= 0) { if (it.n > 0) shoot(it); else reload(); } }
      else if (g.heal <= 0 && input.press) { if (it.k === 'shield' ? p.sh < 100 : p.hp < 100) g.heal = D.HEALS[it.k].time; else toast(it.k === 'shield' ? 'シールドは満タン' : '体力は満タン', 1200); }
    }
    // 拾う・開ける
    near = null; let nd = 2.6; const now = performance.now(), free = g.slots.includes(null);
    for (const ch of w.chests) if (!ch.open && Math.abs(ch.y - m.y) < 1.8) { const d = Math.hypot(ch.x - m.x, ch.z - m.z); if (d < nd) { nd = d; near = { c: ch.id, s: '宝箱を開ける' }; } }
    for (const o of g.items.values()) { if (Math.abs(o.y - m.y) > 1.6) continue; const d = Math.hypot(o.x - m.x, o.z - m.z); if (d > 2.2) continue; const h = D.HEALS[o.k], room = free || (h && g.slots.some((x) => x && x.k === o.k && x.n < h.max)); if (room && d < 1.4) ask({ i: o.id }, now); else if (d < nd) { nd = d; near = { i: o.id, s: D.itemName(o.k) + (room ? 'を拾う' : 'と交換'), r: o.r }; } }
    if (input.use && near) ask(near, now);
  } else near = null;
  input.use = input.press = false;
  p.x = m.x; p.y = m.y; p.z = m.z; p.yaw = m.yaw; p.pitch = m.pitch; p.mode = m.mode; p.w = it ? it.k : 'pick'; p.fl = (aiming() ? 1 : 0) | (m.ground ? 0 : 2) | (g.heal > 0 ? 4 : 0) | (m.mode === 3 && g.crouch ? 8 : 0) | (g.slide > 0 ? 16 : 0);
  if ((g.sent += dt) > 0.05) { g.sent = 0; const r = (v) => Math.round(v * 100) / 100; link.send({ t: 'st', x: r(m.x), y: r(m.y), z: r(m.z), yaw: r(m.yaw), pitch: r(m.pitch), mode: m.mode, w: p.w, fl: p.fl }); }
}
function ask(n, now) { const k = n.c !== undefined ? 'c' + n.c : 'i' + n.i; if (now - (G.asked.get(k) || -1e9) < 700) return; G.asked.set(k, now); link.send(n.c !== undefined ? { t: 'use', c: n.c } : { t: 'use', i: n.i }); }
function remotes() {
  const t = performance.now() - 120;
  for (const p of G.ps) { if (p.id === myId || !p.buf.length) continue; const b = p.buf; while (b.length > 2 && b[1].at <= t) b.shift(); const a = b[0], n = b[1] || a, k = n === a ? 1 : D.clamp((t - a.at) / (n.at - a.at || 1), 0, 1), x = a.a, y = n.a; p.x = x[0] + (y[0] - x[0]) * k; p.y = x[1] + (y[1] - x[1]) * k; p.z = x[2] + (y[2] - x[2]) * k; p.yaw = x[3] + D.angDiff(y[3], x[3]) * k; p.pitch = x[4] + (y[4] - x[4]) * k; p.mode = y[7]; p.w = y[8]; p.fl = y[9]; }
}
function camera(dt) {
  const g = G, m = g.me, self = g.ps[myId], alive = self.alive && !g.over; if (!alive && !g.ps[g.watch]?.alive) { const a = g.ps.find((p) => p.alive); if (a) g.watch = a.id; }
  const t = alive ? m : g.ps[g.watch] || m, d = D.lookDir(m.yaw, m.pitch), bus = alive && m.mode === 0, fps = alive && !bus, it = g.sel >= 0 ? g.slots[g.sel] : null, H1 = view.hands; if (g.over) m.yaw += dt * 0.2;
  const spd = Math.hypot(m.vx, m.vz), scope = fps && aiming() && D.GUNS[gun().k].scope && H1.ads > 0.75; g.hide = fps;
  if (fps) { // 一人称
    const bob = m.ground && m.mode === 3 && g.slide <= 0 ? Math.sin(H1.t * 2) * 0.014 * Math.min(1, spd / 7) * (aiming() ? 0.2 : 1) : 0, la = (g.land || 0) * 0.05; g.ey = g.ey === undefined || Math.abs(g.ey - m.y) > 1.5 ? m.y : g.ey + (m.y - g.ey) * Math.min(1, dt * 28);
    g.lean += ((g.slide > 0 ? 0.07 : 0) - g.lean) * Math.min(1, dt * 9); cam.position.set(m.x, g.ey + g.eye + bob - la, m.z); cam.rotation.set(m.pitch, m.yaw, g.lean);
    H1.update({ k: it ? it.k : 'pick', ads: aiming(), rel: g.rel > 0 && it && D.GUNS[it.k] ? 1 - g.rel / D.GUNS[it.k].reload : 0, heal: g.heal > 0 && it && D.HEALS[it.k] ? 1 - g.heal / D.HEALS[it.k].time : 0, run: g.run && m.mode === 3, speed: spd, ground: m.ground, slide: g.slide > 0, climb: g.climbing, dx: D.angDiff(m.yaw, g.px), dy: m.pitch - g.py }, dt); g.px = m.yaw; g.py = m.pitch; H1.root.visible = m.mode === 3 && !scope;
  } else { // 輸送機・観戦・結果は外から見る
    H1.root.visible = false; const want = bus ? 20 : 3.6; g.dist += (want - g.dist) * Math.min(1, dt * 6); const py = t.y + (bus ? 2 : 1.6), back = bus ? g.dist : Math.max(0.3, Math.min(g.dist, g.w.raycast(t.x, py, t.z, -d[0], -d[1], -d[2], g.dist + 0.3).t - 0.3)); cam.position.set(t.x - d[0] * back, py - d[1] * back, t.z - d[2] * back); cam.rotation.set(m.pitch, m.yaw, 0);
  }
  const base = innerWidth < innerHeight ? 84 : 66, fov = scope ? 15 : fps && aiming() ? base - 18 : base + (fps && (g.run || g.slide > 0) ? 5 : 0); if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 14); cam.updateProjectionMatrix(); }
  $('scope').hidden = !scope; $('dot').hidden = !(fps && aiming() && H1.ads > 0.8 && !scope && ['ar', 'smg'].includes(gun()?.k)); return { hide: fps || bus, t };
}

// ---------- 毎フレーム ----------
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`, set = (id, v) => { const e = $(id); if (e.textContent !== String(v)) e.textContent = v; };
let lastStorm = '', lastYaw = 99;
function compass(yaw) { // 上部の方位
  if (Math.abs(yaw - lastYaw) < 0.002) return; lastYaw = yaw; const cv = $('comp'), x = cv.getContext('2d'), W = cv.width, deg = ((-yaw * 180 / Math.PI) % 360 + 360) % 360; x.clearRect(0, 0, W, cv.height); x.textAlign = 'center'; x.fillStyle = '#fff';
  for (let a = Math.ceil((deg - 62) / 15) * 15; a <= deg + 62; a += 15) { const k = (a - deg) / 62, n = ((a % 360) + 360) % 360, nm = { 0: '北', 45: '北東', 90: '東', 135: '南東', 180: '南', 225: '南西', 270: '西', 315: '北西' }[n], px = W / 2 + k * W / 2; x.globalAlpha = Math.max(0, 1 - k * k); x.fillRect(px - 1, 0, 2, nm ? 12 : 8); x.font = nm ? '700 24px sans-serif' : '500 18px sans-serif'; x.fillText(nm || n, px, 36); } x.globalAlpha = 1;
}
function hud(st, dt) {
  const g = G, p = g.ps[g.ps[myId].alive || g.watch < 0 ? myId : g.watch], m = g.me, it = g.sel >= 0 ? g.slots[g.sel] : null;
  $('hpF').style.width = p.hp + '%'; $('shF').style.width = p.sh + '%'; set('hpN', p.hp); set('shN', p.sh); set('alive', g.ps.filter((x) => x.alive).length); set('kills', g.kills); set('stT', fmt(Math.ceil(st.left))); set('stL', g.time < D.BUS_TIME ? '降下中' : st.moving ? '嵐が接近中' : st.i >= 4 ? '安全地帯なし' : '嵐まで'); $('stBox').classList.toggle('hot', st.moving); miniMap(st);
  const key = st.i + '' + st.moving; if (key !== lastStorm) { if (st.moving) { say('嵐が縮みはじめた', '白い円の中へ急ごう'); A.play('alarm'); } lastStorm = key; }
  const out = g.ps[myId].alive && m.mode === 3 && Math.hypot(m.x - st.x, m.z - st.z) > st.r; $('outS').hidden = !out;
  const u = $('use'); u.hidden = !near || !g.ps[myId].alive || g.over; if (near) { set('useT', near.s); u.style.setProperty('--c', near.r >= 0 ? D.RARITY[near.r].color : '#ffd23f'); }
  const jp = $('jumpTip'); jp.hidden = m.mode !== 0 || g.over; const K = it && D.GUNS[it.k]; set('ammo', K ? (g.rel > 0 ? 'リロード中' : `${it.n} / ${K.mag}`) : it ? D.itemName(it.k) : '');
  const pr = g.rel > 0 && K ? 1 - g.rel / K.reload : g.heal > 0 && it ? 1 - g.heal / D.HEALS[it.k].time : 0; $('prog').hidden = !pr; $('progF').style.width = pr * 100 + '%';
  const sp = K ? (aiming() ? K.aim : K.spread) * (1 + g.bloom) : 0.01; $('cross').style.setProperty('--g', Math.min(40, 4 + sp * innerHeight * 0.55) + 'px'); $('cross').hidden = !g.ps[myId].alive || g.over || m.mode < 3 || aiming(); $('crB').classList.toggle('on', !!g.crouch); compass(g.me.yaw);
  for (const e of [...$('floats').children]) { e.t += dt; if (e.t > 0.9) { e.remove(); continue; } const v = e.p.clone(); v.y += e.t * 0.9; v.project(cam); e.style.display = v.z > 1 ? 'none' : ''; e.style.transform = `translate(${(v.x + 1) / 2 * innerWidth}px,${(1 - v.y) / 2 * innerHeight}px) translate(-50%,-50%) scale(${1 + Math.max(0, 0.15 - e.t) * 4})`; e.style.opacity = Math.min(1, (0.9 - e.t) * 4); } for (const a of $('dirs').children) aimDir(a);
}
let prev = performance.now(), slow = 0;
function frame(n) {
  requestAnimationFrame(frame); const raw = Math.min(0.25, (n - prev) / 1000), dt = Math.min(0.05, raw), t = n / 1000; prev = n; if (!(raw > 0)) return;
  // 重い端末では解像度を自動で下げる
  if (raw > 0.03) slow++; else slow = Math.max(0, slow - 0.5); if (slow > 90 && view.ratio > 0.7) { view.ratio = Math.max(0.7, view.ratio * 0.8); view.resize(); slow = 0; }
  if (G) {
    autoAim(raw); // 撃つ処理より先に狙いを合わせる。重い端末でも効きが落ちないよう実時間で動かす
    for (let left = raw; left > 0.0001;) { const s = Math.min(1 / 50, left); step(s); left -= s; } remotes(); const c = camera(dt), now = G.time + Math.min(0.3, (performance.now() - G.timeAt) / 1000), st = D.stormAt(G.sch, now);
    for (const p of G.ps) { const h = view.heroes[p.id]; h.update(p, dt); if (p.id === myId && c.hide) h.g.visible = false; }
    const b = D.busAt(G.bus, now); view.bus.visible = now < D.BUS_TIME + 6; const ex = Math.max(0, now - D.BUS_TIME) * 13; view.bus.position.set(b.x + G.bus.dx * ex, b.y + Math.sin(t) * 0.3, b.z + G.bus.dz * ex); view.setStorm(st); hud(st, dt); view.frame(dt, t, c.t);
  } else if (spot) {
    const wide = innerWidth > innerHeight, w = view.w; view.heroes.forEach((h, i) => { const x = spot.x + (i - 1.5) * 0.98, z = spot.z + Math.abs(i - 1.5) * 0.35, on = mode !== 'lobby' || lobbyList.some((p) => p.id === i); h.update({ x, y: w.height(x, z), z, yaw: Math.PI + (i - 1.5) * 0.12 + Math.sin(t * 0.7 + i) * 0.1, pitch: Math.sin(t + i) * 0.05, mode: 3, alive: true, w: ['ar', 'pick', 'sg', 'sniper'][i], fl: 0 }, dt); h.g.scale.setScalar(on ? 1 : 0.86); });
    const off = wide ? -1.9 : 0, z = spot.z + (wide ? 5.2 : 10); cam.fov = 50; cam.updateProjectionMatrix(); cam.position.set(spot.x + off + Math.sin(t * 0.25) * 0.5, Math.max(w.height(spot.x + off, z) + 0.9, spot.y + 1.9), z); cam.lookAt(spot.x + off, spot.y + (wide ? 1.35 : -1.2), spot.z); view.setStorm(null); view.frame(dt, t, spot);
  }
}
addEventListener('resize', () => view.resize()); document.addEventListener('visibilitychange', () => { if (!document.hidden) { prev = performance.now(); A.unlock(); } });
addEventListener('beforeunload', (e) => { if (room && lobbyList.length > 1) e.preventDefault(); });
$('name').value = store.get('name', ''); const q = new URLSearchParams(location.search).get('room'); if (q) { $('joinCode').value = q.toUpperCase().slice(0, 5); document.body.classList.add('invited'); }
for (const [id, k, v, f] of [['sens', 'sens', sens, (x) => { sens = x; }], ['vol', 'vol', A.volume, A.setVolume]]) { $(id).value = v; $(id).oninput = () => { f(+$(id).value); store.set(k, +$(id).value); }; }
window.__lf = { get G() { return G; }, get host() { return host; }, input, view, select, get id() { return myId; } };
home(); requestAnimationFrame(frame);
