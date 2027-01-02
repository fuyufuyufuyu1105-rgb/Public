// 質感用の画像をその場で計算して作る(画像ファイルなし)。すべて継ぎ目なく並べられる。
import * as THREE from 'three';
import { rng } from './world.js';

function layer(N, P, seed, out, amp, PY = P) { // 周期つきノイズを足し込む
  const r = rng(seed), g = new Float32Array(P * PY); for (let i = 0; i < g.length; i++) g[i] = r() - 0.5;
  for (let y = 0; y < N; y++) {
    const v = y * PY / N, j = Math.floor(v), fy = v - j, sy = fy * fy * (3 - 2 * fy), a = j * P, b = ((j + 1) % PY) * P;
    for (let x = 0; x < N; x++) { const u = x * P / N, i = Math.floor(u), f = u - i, s = f * f * (3 - 2 * f), k = (i + 1) % P, t = g[a + i] + (g[a + k] - g[a + i]) * s, w = g[b + i] + (g[b + k] - g[b + i]) * s; out[y * N + x] += (t + (w - t) * sy) * 2 * amp; }
  }
  return out;
}
function fbm(N, P, oct, seed, gain = 0.5, PY = P) { const o = new Float32Array(N * N); let a = 1, m = 0; for (let i = 0; i < oct && P <= N; i++) { layer(N, P, seed + i * 17, o, a, PY); m += a; a *= gain; P *= 2; PY *= 2; } for (let i = 0; i < o.length; i++) o[i] /= m * 0.6; return o; }
const tex = (d, N, srgb) => { const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
function make(N, bump, fn) { // fn(i,x,y) -> [r,g,b,高さ,粗さ]
  const c = new Uint8Array(N * N * 4), n = new Uint8Array(N * N * 4), r = new Uint8Array(N * N * 4), h = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, v = fn(i, x, y), k = i * 4; c[k] = Math.max(0, Math.min(255, v[0])); c[k + 1] = Math.max(0, Math.min(255, v[1])); c[k + 2] = Math.max(0, Math.min(255, v[2])); c[k + 3] = 255; h[i] = v[3]; r[k] = r[k + 1] = Math.max(0, Math.min(255, v[4] * 255)); r[k + 3] = 255; }
  const s = bump * N / 512;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, dx = (h[y * N + (x + N - 1) % N] - h[y * N + (x + 1) % N]) * s, dy = (h[((y + N - 1) % N) * N + x] - h[((y + 1) % N) * N + x]) * s, l = 127 / Math.sqrt(dx * dx + dy * dy + 1), k = i * 4; n[k] = 128 + dx * l; n[k + 1] = 128 + dy * l; n[k + 2] = 128 + l; n[k + 3] = 255; }
  return { map: tex(c, N, true), normalMap: tex(n, N), roughnessMap: tex(r, N) };
}
function card(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); draw(x, w, h); // 透明部分の色をにじませて、遠くの白フチを防ぐ
  const im = x.getImageData(0, 0, w, h), d = im.data; let R = 0, G = 0, B = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { R += d[i]; G += d[i + 1]; B += d[i + 2]; n++; } for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 128) { d[i] = R / n; d[i + 1] = G / n; d[i + 2] = B / n; d[i + 3] = 0; } else d[i + 3] = 255;
  const t = new THREE.DataTexture(new Uint8Array(d.buffer), w, h); t.flipY = true; t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; }

let cache;
export function textures(low) {
  if (cache) return cache; const N = low ? 256 : 512, T = {}, mix = (a, b, k) => a + (b - a) * k, cl = (v) => Math.min(1, Math.max(0, v));
  { const a = fbm(N, 4, 6, 1), b = fbm(N, 32, 4, 2, 0.8), c = fbm(N, 8, 3, 3); T.grass = make(N, 5, (i) => { const k = cl(0.5 + a[i] * 0.8), d = b[i] * 24, e = cl(c[i] * 1.6 - 0.2); return [mix(mix(70, 104, k), 124, e) + d, mix(mix(88, 112, k), 106, e) + d, mix(mix(42, 54, k), 72, e) + d * 0.7, a[i] * 0.4 + b[i] * 0.7, 0.95]; }); }
  { const a = fbm(N, 4, 7, 11, 0.6), b = fbm(N, 6, 5, 12), c = fbm(N, 3, 5, 13, 0.5, 9); T.rock = make(N, 9, (i) => { const r = Math.abs(b[i]), h = a[i] * 0.6 + Math.min(r * 3, 0.5) + c[i] * 0.5, v = 118 + a[i] * 46 - (r < 0.05 ? (0.05 - r) * 900 : 0), w = cl(c[i]) * 16; return [v + w, v * 0.965 + w * 0.6, v * 0.91, h, 0.9]; }); }
  { const a = fbm(N, 8, 6, 21, 0.65), b = fbm(N, 2, 3, 22, 0.5, 10); T.sand = make(N, 3.5, (i) => { const v = a[i] * 22 + b[i] * 10; return [196 + v, 176 + v, 138 + v, a[i] * 0.5 + b[i], 0.96]; }); }
  { const a = fbm(N, 4, 7, 31, 0.6), b = fbm(N, 2, 5, 32), s = fbm(N, 16, 4, 33, 0.5, 2), p = fbm(N, 32, 3, 34); T.concrete = make(N, 2.6, (i) => { const st = cl(s[i] * 1.5), v = 190 + a[i] * 26 + b[i] * 26 - st * 30, h = p[i] > 0.62 ? -0.7 : 0; return [v + h * 30, v * 0.985 + h * 30, v * 0.95 + h * 30, a[i] * 0.35 + h, 0.86 + b[i] * 0.1]; }); }
  { const g = fbm(N, 4, 5, 41, 0.62, 64), b = fbm(N, 3, 4, 42), pr = [0.1, -0.2, 0.25, -0.05]; T.wood = make(N, 4, (i, x, y) => { const q = y * 4 / N, j = Math.floor(q), e = Math.min(q - j, 1 - q + j), gap = e < 0.018 ? 1 : 0, v = 0.5 + g[i] * 0.42 + b[i] * 0.2 + pr[j], nail = Math.abs(x / N - 0.04) < 0.008 && Math.abs(e - 0.25) < 0.03 ? 1 : 0, d = 1 - gap * 0.8 - nail * 0.55; return [mix(112, 184, v) * d, mix(82, 144, v) * d, mix(54, 102, v) * d, g[i] * 0.45 - gap * 2, 0.78 + g[i] * 0.1]; }); }
  { const g = fbm(N, 24, 4, 51, 0.6, 5), b = fbm(N, 6, 5, 52); T.bark = make(N, 9, (i) => { const r = Math.abs(g[i]), v = 62 + Math.min(1, r * 2.4) * 56 + b[i] * 18; return [v * 1.1, v * 0.94, v * 0.76, Math.min(r * 3, 1) + b[i] * 0.2, 0.95]; }); }
  { const a = fbm(N, 8, 6, 61, 0.7), b = fbm(N, 4, 4, 62); T.surf = make(N, 1.2, (i) => { const v = 232 + a[i] * 22 + b[i] * 14; return [v, v, v, a[i] * 0.3, 0.9 + a[i] * 0.22]; }); }
  { const a = fbm(N, 5, 6, 71, 0.55), b = fbm(N, 9, 5, 72, 0.5); T.water = make(N, 7, (i) => [255, 255, 255, a[i] * 0.7 + Math.abs(b[i]) * 0.6, 1]).normalMap; }
  const r = rng(99), leaf = (x, px, py, l, a, c) => { x.save(); x.translate(px, py); x.rotate(a); x.fillStyle = c; x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(l * 0.5, -l * 0.36, l, 0); x.quadraticCurveTo(l * 0.5, l * 0.36, 0, 0); x.fill(); x.strokeStyle = 'rgba(210,225,140,.25)'; x.beginPath(); x.moveTo(0, 0); x.lineTo(l * 0.9, 0); x.stroke(); x.restore(); };
  T.leaf = card(256, 256, (x, w) => { for (let b = 0; b < 9; b++) { const a = b * 0.698 + r() * 0.3; x.strokeStyle = '#4e4630'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(w / 2, w / 2); x.lineTo(w / 2 + Math.cos(a) * 92, w / 2 + Math.sin(a) * 92); x.stroke(); } for (let i = 0; i < 250; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 98, v = 0.6 + r() * 0.6; leaf(x, w / 2 + Math.cos(a) * d, w / 2 + Math.sin(a) * d, 15 + r() * 13, a + (r() - 0.5) * 2.4, `rgb(${84 * v + 12 | 0},${112 * v + 12 | 0},${44 * v | 0})`); } });
  T.pine = card(256, 128, (x, w, h) => { x.strokeStyle = '#4b3a28'; x.lineWidth = 4; x.beginPath(); x.moveTo(0, h / 2); x.lineTo(w - 12, h / 2); x.stroke(); for (let k = 0; k < 1500; k++) { const u = r(), tw = (k % 15) / 15, s = k % 2 ? 1 : -1, bl = (1 - tw * 0.82) * 54, bx = tw * (w - 26), px = bx + u * bl * 0.72, py = h / 2 + s * u * bl, v = 0.55 + r() * 0.65, a = s * 0.9 + (r() - 0.5) * 2.2; x.strokeStyle = `rgb(${52 * v + 8 | 0},${84 * v + 8 | 0},${50 * v + 4 | 0})`; x.lineWidth = 1.7; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * 13, py + Math.sin(a) * 13); x.stroke(); } });
  T.blade = card(128, 128, (x, w, h) => { for (let i = 0; i < 34; i++) { const b = 10 + r() * (w - 20), l = h * (0.45 + r() * 0.5), d = (r() - 0.5) * 46, t = 2.2 + r() * 2.2, v = 0.7 + r() * 0.6, g = x.createLinearGradient(0, h, 0, h - l), dry = r() < 0.25; g.addColorStop(0, `rgb(${52 * v | 0},${64 * v | 0},${30 * v | 0})`); g.addColorStop(1, dry ? `rgb(${168 * v | 0},${156 * v | 0},${92 * v | 0})` : `rgb(${116 * v | 0},${134 * v | 0},${62 * v | 0})`); x.fillStyle = g; x.beginPath(); x.moveTo(b - t, h); x.quadraticCurveTo(b + d * 0.2, h - l * 0.6, b + d, h - l); x.quadraticCurveTo(b + d * 0.3 + t, h - l * 0.55, b + t, h); x.fill(); } });
  { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, '#fff'); g.addColorStop(0.18, '#ffe6a8'); g.addColorStop(0.5, 'rgba(255,140,40,.35)'); g.addColorStop(1, 'rgba(255,90,0,0)'); x.translate(64, 64); for (let i = 0; i < 7; i++) { x.rotate(0.9); x.fillStyle = g; x.beginPath(); x.moveTo(-9, 0); x.lineTo(0, -62 + (i % 3) * 14); x.lineTo(9, 0); x.fill(); } x.translate(-64, -64); x.fillStyle = g; x.globalAlpha = 0.7; x.fillRect(24, 24, 80, 80); T.flash = new THREE.CanvasTexture(c); T.flash.colorSpace = THREE.SRGBColorSpace; }
  return (cache = T);
}
