/* =========================================================
 * battle-sfx.js — the sounds of the quiz battle on the teacher's screen (the projector).
 * Made in the browser with Web Audio: no sound files (nothing to download, no rights to worry about).
 * On or off on this device (localStorage sqlp.qbSound, on at first). Browsers start sound only
 * after a click, so the teacher's buttons call sfxUnlock().
 * The students' screens make no sound.
 * ========================================================= */
const KEY = 'sqlp.qbSound';
let ac = null, out = null, noiseBuf = null;
const last = new Map();

export const sfxOn = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch (e) { return true; } };
export function sfxSet(on) {
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (e) { /* private mode */ }
  if (!on && ac && ac.state === 'running') ac.suspend().catch(() => {});
}
function ctx() {
  if (!sfxOn() || typeof window === 'undefined') return null;
  try {
    if (!ac) {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return null;
      ac = new A(); out = ac.createGain(); out.gain.value = 0.32;
      const comp = ac.createDynamicsCompressor(); out.connect(comp); comp.connect(ac.destination);   // loud moments stay pleasant
    }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
  } catch (e) { return null; }
}
/** from a click: lets the page make sound from now on */
export function sfxUnlock() { if (sfxOn()) ctx(); }

/* ---------- the parts ---------- */
function tone(f, at, dur, { type = 'sine', vol = 0.4, to = 0, attack = 0.006, det = 0 } = {}) {
  const c = ctx(); if (!c) return;
  const t0 = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0); if (det) o.detune.value = det;
  if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + attack); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(out); o.start(t0); o.stop(t0 + dur + 0.05);
}
function noise(at, dur, { vol = 0.3, type = 'lowpass', f = 1200, to = 0, q = 0.7 } = {}) {
  const c = ctx(); if (!c) return;
  if (!noiseBuf) { noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t0 = c.currentTime + at, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
  s.buffer = noiseBuf; s.loop = true; fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t0);
  if (to) fl.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(fl); fl.connect(g); g.connect(out); s.start(t0); s.stop(t0 + dur + 0.05);
}
const notes = (fs, step, dur, o) => fs.forEach((f, i) => tone(f, i * step, dur, o));
const N = { C4: 262, E4: 330, F4: 349, Fs4: 370, G4: 392, A4: 440, B4: 494, C5: 523, D5: 587, E5: 659, G5: 784, A5: 880, B5: 988, C6: 1047, E6: 1319, G6: 1568, C7: 2093 };

/* ---------- the sounds ---------- */
export const SFX = {
  tick: () => tone(880, 0, 0.09, { type: 'square', vol: 0.16 }),                                   // 3, 2, 1
  go: () => { notes([N.C5, N.E5, N.G5], 0.07, 0.16, { type: 'triangle', vol: 0.35 }); [N.C5, N.E5, N.G5, N.C6].forEach(f => tone(f, 0.21, 0.55, { type: 'triangle', vol: 0.22 })); },
  ding: () => { tone(N.E6, 0, 0.14, { vol: 0.12 }); tone(N.E6 * 1.5, 0.01, 0.1, { vol: 0.05 }); },   // somebody got one right
  lead: () => { notes([N.G4, N.B4, N.D5, N.G5], 0.06, 0.14, { type: 'square', vol: 0.12 }); tone(N.G5, 0.24, 0.45, { type: 'triangle', vol: 0.28 }); },   // 逆転
  last: () => [0, 0.26, 0.52].forEach(t => { tone(N.B5, t, 0.11, { type: 'square', vol: 0.13 }); tone(740, t + 0.13, 0.11, { type: 'square', vol: 0.13 }); }),   // ラスト1分
  tock: () => { tone(1250, 0, 0.05, { vol: 0.22 }); noise(0, 0.03, { vol: 0.08, type: 'highpass', f: 3000 }); },   // the last 10 seconds
  tock2: () => { tone(1650, 0, 0.07, { vol: 0.28 }); noise(0, 0.03, { vol: 0.1, type: 'highpass', f: 3000 }); },   // the last 3
  end: () => { [196, 392, 588, 784].forEach((f, i) => tone(f, 0, 2.2 - i * 0.35, { vol: 0.3 / (i + 1), det: i * 4 })); noise(0, 0.25, { vol: 0.2, f: 900 }); },   // time is up (a gong)
  win: () => { notes([N.C5, N.E5, N.G5], 0.12, 0.13, { type: 'square', vol: 0.12 }); [N.C5, N.E5, N.G5, N.C6].forEach(f => tone(f, 0.4, 0.9, { type: 'triangle', vol: 0.2 })); tone(N.C6, 0.4, 0.9, { type: 'square', vol: 0.06 }); },
  lose: () => { [N.G4, N.Fs4, N.F4].forEach((f, i) => tone(f, i * 0.32, 0.3, { type: 'triangle', vol: 0.25 })); tone(N.E4, 0.96, 0.9, { type: 'triangle', vol: 0.25, to: 280 }); },
  atk: () => { tone(150, 0, 0.28, { vol: 0.5, to: 55 }); noise(0, 0.16, { vol: 0.25, f: 700 }); },   // the boss's attack lands
  boom: () => { tone(120, 0, 0.7, { vol: 0.65, to: 38 }); noise(0, 0.55, { vol: 0.4, f: 500, to: 120 }); },   // 必殺技 lands
  broke: () => { noise(0, 0.32, { vol: 0.22, type: 'highpass', f: 2500 }); notes([N.C6, N.E6, N.G6], 0.05, 0.18, { type: 'triangle', vol: 0.2 }); },   // the big attack broken
  siren: () => [0, 0.6].forEach(t => { tone(440, t, 0.3, { type: 'sawtooth', vol: 0.09, to: 880 }); tone(880, t + 0.3, 0.3, { type: 'sawtooth', vol: 0.09, to: 440 }); }),   // 必殺技 is coming
  beat: () => { tone(70, 0, 0.12, { vol: 0.55, to: 50 }); tone(70, 0.2, 0.12, { vol: 0.4, to: 50 }); },   // a heartbeat while it comes
  warn: () => { tone(220, 0, 0.18, { type: 'square', vol: 0.08 }); tone(207, 0.2, 0.3, { type: 'square', vol: 0.08 }); },   // the boss is about to attack
  skAtk: () => { noise(0, 0.22, { vol: 0.3, type: 'bandpass', f: 400, to: 2400, q: 1.2 }); tone(300, 0.18, 0.2, { vol: 0.35, to: 90 }); },
  heal: () => notes([N.C6, N.E6, N.G6, N.C7], 0.07, 0.3, { vol: 0.12 }),
  guard: () => { tone(1200, 0, 0.5, { type: 'triangle', vol: 0.14 }); tone(1206, 0, 0.5, { type: 'triangle', vol: 0.14 }); tone(600, 0, 0.3, { vol: 0.1 }); },
  rage: () => { tone(95, 0, 0.9, { type: 'sawtooth', vol: 0.16, to: 55 }); noise(0, 0.7, { vol: 0.18, f: 300 }); },
  summon: () => notes([N.G4, N.C5, N.G5, N.C6], 0.06, 0.22, { type: 'triangle', vol: 0.12 }),
  mdown: () => { noise(0, 0.2, { vol: 0.2, type: 'highpass', f: 2000 }); notes([N.E6, N.C7], 0.08, 0.18, { vol: 0.12 }); },
  seal: () => { tone(620, 0, 0.08, { type: 'square', vol: 0.1 }); tone(310, 0.09, 0.16, { type: 'square', vol: 0.1 }); },
  weak: () => { tone(880, 0, 0.12, { type: 'triangle', vol: 0.15 }); tone(1320, 0.1, 0.16, { type: 'triangle', vol: 0.15 }); },
  hero: () => notes([N.C5, N.E5, N.G5, N.C6], 0.08, 0.28, { type: 'square', vol: 0.1 }),
  charge: () => { tone(110, 0, 0.9, { type: 'sawtooth', vol: 0.1, to: 440 }); noise(0, 0.9, { vol: 0.12, type: 'bandpass', f: 300, to: 1800 }); }
};
const GAP = { ding: 180, tick: 300, tock: 300, tock2: 300, beat: 600 };
/** play a sound (nothing when off, unknown, or the same one a moment ago) */
export function sfx(name) {
  const f = SFX[name]; if (!f || !sfxOn()) return;
  const now = Date.now(); if (now - (last.get(name) || 0) < (GAP[name] || 120)) return;
  last.set(name, now);
  if (typeof window !== 'undefined' && Array.isArray(window.__sfxLog)) window.__sfxLog.push(name);   // the e2e listens here
  try { f(); } catch (e) { /* no sound: never mind */ }
}
