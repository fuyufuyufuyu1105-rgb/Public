// 効果音はすべてその場で合成する(音声ファイルなし)
let ac, out, nb; export let volume = 0.6;
export function unlock() {
  if (!ac) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ac = new A(); out = ac.createGain(); out.gain.value = volume; const c = ac.createDynamicsCompressor(); out.connect(c); c.connect(ac.destination); nb = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  if (ac.state !== 'running') ac.resume().catch(() => {});
}
export function setVolume(v) { volume = v; if (out) out.gain.value = v; }
const env = (v, t, d, pan) => { const g = ac.createGain(); g.gain.setValueAtTime(Math.max(0.0001, v), t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(out); } else g.connect(out); return g; };
function noise(v, d, f, type, at, pan, f2) { const t = ac.currentTime + at, s = ac.createBufferSource(), q = ac.createBiquadFilter(); s.buffer = nb; q.type = type; q.frequency.setValueAtTime(f, t); if (f2) q.frequency.exponentialRampToValueAtTime(f2, t + d); s.connect(q); q.connect(env(v, t, d, pan)); s.start(t, Math.random() * 0.5, d + 0.05); }
function tone(v, d, f, f2, type = 'sine', at = 0, pan = 0) { const t = ac.currentTime + at, o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d); o.connect(env(v, t, d, pan)); o.start(t); o.stop(t + d + 0.05); }
const S = {
  pistol: (v, p) => { noise(v * 0.7, 0.13, 2600, 'lowpass', 0, p, 500); tone(v * 0.5, 0.08, 320, 90, 'square', 0, p); },
  smg: (v, p) => { noise(v * 0.5, 0.08, 3400, 'lowpass', 0, p, 800); tone(v * 0.3, 0.05, 380, 130, 'square', 0, p); },
  ar: (v, p) => { noise(v * 0.8, 0.17, 2200, 'lowpass', 0, p, 350); tone(v * 0.55, 0.1, 230, 60, 'square', 0, p); },
  sg: (v, p) => { noise(v * 1.1, 0.34, 1700, 'lowpass', 0, p, 180); tone(v * 0.8, 0.18, 150, 40, 'sawtooth', 0, p); },
  sniper: (v, p) => { noise(v * 1.1, 0.6, 2800, 'lowpass', 0, p, 140); tone(v * 0.9, 0.25, 190, 35, 'sawtooth', 0, p); },
  swing: (v, p) => noise(v * 0.3, 0.16, 700, 'bandpass', 0, p, 2000),
  chop: (v, p) => { tone(v * 0.5, 0.09, 210, 90, 'triangle', 0, p); noise(v * 0.4, 0.08, 1400, 'bandpass', 0, p); },
  broke: (v, p) => { noise(v * 0.8, 0.35, 900, 'lowpass', 0, p, 150); for (let i = 0; i < 3; i++) tone(v * 0.25, 0.07, 260 - i * 50, 90, 'triangle', i * 0.06, p); },
  hit: (v) => tone(v * 0.35, 0.06, 900, 700, 'triangle'),
  head: (v) => { tone(v * 0.4, 0.07, 1300, 1700, 'triangle'); tone(v * 0.3, 0.12, 2100, 2300, 'sine', 0.04); },
  shield: (v) => { noise(v * 0.7, 0.3, 5200, 'highpass', 0, 0, 2600); [2400, 1900, 3100].forEach((f, i) => tone(v * 0.2, 0.2, f, f * 0.7, 'triangle', i * 0.03)); }, slide: (v, p) => noise(v * 0.35, 0.55, 900, 'bandpass', 0, p, 300),
  hurt: (v) => { tone(v * 0.5, 0.14, 190, 80, 'sawtooth'); noise(v * 0.3, 0.1, 500, 'lowpass', 0); },
  storm: (v) => noise(v * 0.4, 0.5, 400, 'bandpass', 0, 0, 1400),
  reload: (v) => { noise(v * 0.25, 0.04, 2500, 'bandpass', 0); noise(v * 0.3, 0.05, 1800, 'bandpass', 0.22); }, empty: (v) => tone(v * 0.2, 0.03, 1200, 900, 'square'),
  pick: (v) => { tone(v * 0.25, 0.08, 520, 780); tone(v * 0.25, 0.1, 780, 1040, 'sine', 0.06); },
  chest: (v, p) => [523, 659, 784, 1047].forEach((f, i) => tone(v * 0.25, 0.28, f, f, 'triangle', i * 0.07, p)),
  heal: (v) => [440, 660, 880].forEach((f, i) => tone(v * 0.25, 0.2, f, f * 1.1, 'sine', i * 0.08)),
  kill: (v) => [660, 880, 1320].forEach((f, i) => tone(v * 0.3, 0.16, f, f, 'triangle', i * 0.08)),
  step: (v, p) => noise(v * 0.16, 0.06, 420, 'lowpass', 0, p), jump: (v) => tone(v * 0.12, 0.1, 260, 420),
  glide: (v) => noise(v * 0.4, 0.5, 300, 'bandpass', 0, 0, 1200), alarm: (v) => { for (let i = 0; i < 3; i++) tone(v * 0.25, 0.22, 620, 440, 'triangle', i * 0.3); },
  win: (v) => [523, 523, 523, 698, 880, 784, 880, 1047].forEach((f, i) => tone(v * 0.3, i === 7 ? 0.9 : 0.2, f, f, 'triangle', [0, 0.13, 0.26, 0.39, 0.6, 0.8, 0.93, 1.06][i])),
  lose: (v) => [440, 392, 330, 262].forEach((f, i) => tone(v * 0.25, 0.35, f, f * 0.98, 'triangle', i * 0.2)), ui: (v) => tone(v * 0.2, 0.06, 600, 820, 'triangle'),
};
export function play(n, v = 1, pan = 0) { if (!ac || ac.state !== 'running' || v < 0.02 || !S[n]) return; S[n](v, Math.max(-0.8, Math.min(0.8, pan))); }
