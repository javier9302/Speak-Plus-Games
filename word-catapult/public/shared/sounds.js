// Small sound effects made with Web Audio (no sound files to download).
// iPad Safari only plays sound after a tap: call unlock() from a tap handler.

let ctx = null;
let muted = false;

export function unlock() {
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
  } catch {
    ctx = null;
  }
}

export function setMuted(m) {
  muted = m;
}

function tone(freq, start, dur, { type = 'sine', vol = 0.2, slide = 0 } = {}) {
  const t = ctx.currentTime + start;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(start, dur, vol = 0.3, freq = 800) {
  const t = ctx.currentTime + start;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  src.buffer = buf;
  f.type = 'lowpass';
  f.frequency.value = freq;
  g.gain.value = vol;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(t);
}

const SOUNDS = {
  good: () => tone(880, 0, 0.12, { type: 'triangle' }),
  bad: () => tone(180, 0, 0.18, { type: 'square', vol: 0.12, slide: -60 }),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.22, { type: 'triangle' })),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, i * 0.14, 0.25, { type: 'sine' })),
  start: () => [660, 880].forEach((f, i) => tone(f, i * 0.12, 0.15, { type: 'square', vol: 0.08 })),
  throw: () => tone(300, 0, 0.35, { type: 'sawtooth', vol: 0.06, slide: 500 }),
  hit: () => {
    noise(0, 0.45, 0.5, 600);
    tone(90, 0, 0.3, { vol: 0.3, slide: -40 });
  },
  miss: () => noise(0, 0.25, 0.25, 300),
  turn: () => [784, 988].forEach((f, i) => tone(f, i * 0.1, 0.14, { type: 'triangle' })),
  tick: () => tone(1200, 0, 0.05, { type: 'square', vol: 0.05 }),
  collapse: () => {
    noise(0, 1.2, 0.6, 400);
    tone(70, 0, 0.9, { vol: 0.35, slide: -30 });
    noise(0.35, 0.6, 0.3, 900);
  },
  shield: () => [440, 660, 880].forEach((f, i) => tone(f, i * 0.06, 0.3, { type: 'sine', vol: 0.12, slide: 120 })),
  repair: () => [523, 659, 784].forEach((f, i) => tone(f, i * 0.1, 0.12, { type: 'triangle', vol: 0.12 })),
  vote: () => tone(700, 0, 0.08, { type: 'triangle', vol: 0.1 }),
  // Send pressed: a short "whoosh up"
  send: () => tone(500, 0, 0.12, { type: 'triangle', vol: 0.12, slide: 400 }),
  // Wrong letters disappear: falling blips
  vanish: () => [600, 450, 320].forEach((f, i) => tone(f, i * 0.07, 0.09, { type: 'square', vol: 0.07, slide: -120 })),
  // A medal: bright bell
  medal: () => [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, 0.25 + i * 0.07, 0.35, { type: 'sine', vol: 0.1 })),
  // A rock blocked in the air: crack
  intercept: () => {
    noise(0, 0.18, 0.5, 2500);
    tone(880, 0, 0.2, { type: 'square', vol: 0.08, slide: -500 });
  },
  // Wind: soft blowing noise
  wind: () => {
    noise(0, 1.2, 0.18, 500);
    noise(0.4, 1, 0.12, 700);
  },
  join: () => [660, 990].forEach((f, i) => tone(f, i * 0.08, 0.1, { type: 'triangle', vol: 0.12 })),
  fanfare: () => [523, 523, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i * 0.13, 0.2, { type: 'square', vol: 0.08 })),
};

export function play(name) {
  if (muted || !ctx || ctx.state !== 'running') return;
  try {
    SOUNDS[name]?.();
  } catch {
    /* sound is optional */
  }
}
