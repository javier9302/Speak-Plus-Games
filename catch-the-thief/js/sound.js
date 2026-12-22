// Short game sounds made with Web Audio: nothing to download. The teacher turns them off in Settings.
// Spoken words (speech.js) are separate and always on.
let ctx = null;
let on = true;

export const setSound = v => { on = !!v; };
export const soundOn = () => on;

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch { return null; }
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}
// iPads only start audio after a tap, so wake it on the first one.
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { if (on) audio(); }, { once: true, capture: true });

// One note: frequency (Hz), start (s from now), length (s), wave, volume, optional slide to another frequency.
function note(f, t = 0, len = 0.15, type = 'sine', vol = 0.18, to = null) {
  const a = audio();
  if (!a) return;
  const t0 = a.currentTime + t;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + len);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
  o.connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + len + 0.02);
}

const SOUNDS = {
  tap: () => note(660, 0, 0.06, 'triangle', 0.08),
  key: () => note(880, 0, 0.04, 'triangle', 0.05),
  right: () => { note(523, 0, 0.12, 'triangle'); note(659, 0.1, 0.12, 'triangle'); note(784, 0.2, 0.25, 'triangle'); },
  wrong: () => { note(220, 0, 0.18, 'square', 0.07, 180); note(160, 0.16, 0.25, 'square', 0.07, 120); },
  clock: () => { note(1200, 0, 0.05, 'square', 0.05); note(900, 0.12, 0.05, 'square', 0.05); },
  clue: () => { note(784, 0, 0.1, 'sine', 0.12); note(1047, 0.08, 0.3, 'sine', 0.12); },
  fly: () => note(300, 0, 0.7, 'sawtooth', 0.04, 900),
  nobody: () => { note(392, 0, 0.2, 'triangle'); note(330, 0.2, 0.35, 'triangle'); },
  flip: () => note(500, 0, 0.08, 'triangle', 0.08, 250),
  caught: () => [523, 659, 784, 1047].forEach((f, i) => note(f, i * 0.11, i === 3 ? 0.45 : 0.12, 'triangle', 0.16)),
  escaped: () => [392, 349, 311, 262].forEach((f, i) => note(f, i * 0.16, 0.2, 'triangle', 0.14)),
  win: () => [523, 659, 784, 659, 784, 1047].forEach((f, i) => note(f, i * 0.13, i === 5 ? 0.7 : 0.14, 'triangle', 0.16)),
};

export function play(name) {
  if (!on) return;
  try { SOUNDS[name]?.(); } catch { /* sound is a nice-to-have, never an error */ }
}
