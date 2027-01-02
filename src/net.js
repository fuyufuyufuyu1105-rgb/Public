// 友達とつなぐ部分。PeerJSの無料の仲介サーバーで相手を見つけ、あとはブラウザどうしで直接通信する。
import { Peer } from 'peerjs';

const PRE = 'last-four-v2-', CH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MSG = { 'browser-incompatible': 'このブラウザはオンライン対戦に対応していません。', 'peer-unavailable': '部屋が見つかりません。コードと、部屋主の画面が開いているかを確認してね。', network: '接続サーバーにつながりません。ネットの状態を確認してね。', 'server-error': '接続サーバーが混み合っています。少し待ってからもう一度試してね。' };
export const netError = (e) => MSG[e && e.type] || (e && e.user) || '接続できませんでした。Wi-Fiを変えると直ることがあるよ。';
const fail = (s) => Object.assign(new Error(s), { user: s });

export function openRoom(host, onLost, tries = 4) {
  const code = Array.from(crypto.getRandomValues(new Uint8Array(5)), (v) => CH[v % CH.length]).join('');
  return new Promise((ok, ng) => {
    const peer = new Peer(PRE + code), conns = new Set(); let open = false;
    const to = setTimeout(() => { if (!open) { peer.destroy(); ng(fail('接続サーバーから返事がありません。もう一度試してね。')); } }, 15000);
    peer.on('open', () => { if (open) return; open = true; clearTimeout(to); ok({ code, alive, close: () => { clearTimeout(re); peer.destroy(); } }); });
    peer.on('error', (e) => {
      if (open) return;
      clearTimeout(to); peer.destroy();
      if (e.type === 'unavailable-id' && tries) openRoom(host, onLost, tries - 1).then(ok, ng); else ng(e);
    });
    let re; peer.on('disconnected', () => { if (open && !peer.destroyed) { clearTimeout(re); re = setTimeout(() => { if (!peer.destroyed && peer.disconnected) peer.reconnect(); }, 2000); } });
    peer.on('connection', (c) => {
      const s = { c, id: -1, quiet: 0 }; conns.add(s);
      const bye = () => { if (!conns.delete(s)) return; if (s.id >= 0) host.leave(s.id); try { c.close(); } catch { /* すでに閉じている */ } };
      s.bye = bye;
      c.on('data', (m) => {
        s.quiet = 0; if (!m || typeof m !== 'object') return;
        if (m.t === 'hello' && s.id < 0) { s.id = host.join(m.name, (x) => { if (c.open) c.send(x); }); if (s.id < 0) { c.send({ t: 'full' }); setTimeout(bye, 800); } }
        else if (m.t === 'loot') host.loot(s.id, m.l); else if (s.id >= 0) host.msg(s.id, m);
      });
      c.on('close', bye); c.on('error', bye);
    });
    // 返事のない参加者を外す。自分の画面が止まっていた時間は数えない。
    const alive = (dt) => { for (const s of [...conns]) { if ((s.quiet += Math.min(dt, 0.5)) > 12) s.bye(); else if (s.id >= 0 && s.c.open && (s.pg = (s.pg || 0) + dt) > 1) { s.pg = 0; s.c.send({ t: 'ping' }); } } };
  });
}
export function joinRoom(code, name, onMsg, onClose) {
  return new Promise((ok, ng) => {
    const peer = new Peer(); let c, done = false, closed = false, last = performance.now(), iv;
    const end = (e) => { if (closed) return; closed = true; clearTimeout(to); clearInterval(iv); peer.destroy(); if (done) onClose(); else ng(e || fail('接続できませんでした。')); };
    const to = setTimeout(() => end(fail('部屋につながりませんでした。別のWi-Fiやスマホ回線だと入れることがあるよ。')), 20000);
    peer.on('error', (e) => { if (!done) end(e); });
    peer.on('open', () => {
      if (c) return; c = peer.connect(PRE + code, { reliable: true, serialization: 'json' });
      c.on('open', () => c.send({ t: 'hello', name }));
      c.on('data', (m) => {
        last = performance.now(); if (!m || typeof m !== 'object') return;
        if (m.t === 'full') return end(fail('この部屋はもう4人そろっているよ。'));
        if (m.t === 'welcome' && !done) { done = true; clearTimeout(to); let prev = performance.now(); iv = setInterval(() => { const n = performance.now(); if (n - prev > 4000) last = n; prev = n; if (n - last > 12000) end(); else if (c.open) c.send({ t: 'ping' }); }, 1000); ok({ send: (x) => { if (c.open) c.send(x); }, close: () => { closed = true; clearInterval(iv); peer.destroy(); } }); }
        if (m.t !== 'ping') onMsg(m);
      });
      c.on('close', () => end()); c.on('error', () => end());
    });
  });
}
