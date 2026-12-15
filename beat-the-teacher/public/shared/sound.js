// Little sounds made with Web Audio (no sound files to download).
// Happy sounds are bright; "wrong" is a soft, friendly boop, never a harsh buzzer.

let ctx = null;
let muted = false;

export function unlockAudio() {
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
  } catch { ctx = null; }
}
export const setMuted = m => { muted = !!m; };

function tone(freq, start, dur, { type = 'sine', vol = 0.18, slide = 0 } = {}) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + start;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t); o.stop(t + dur + 0.05);
}
function noise(start, dur, vol = 0.12) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + start;
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter();
  f.type = 'bandpass'; f.frequency.value = 1800;
  s.buffer = buf; g.gain.value = vol;
  s.connect(f).connect(g).connect(ctx.destination);
  s.start(t);
}

export const SFX = {
  tap: () => tone(660, 0, 0.08, { type: 'triangle', vol: 0.12 }),
  join: () => { tone(523, 0, 0.12, { type: 'triangle' }); tone(784, 0.1, 0.18, { type: 'triangle' }); },
  right: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.22, { type: 'triangle', vol: 0.2 })),
  wrong: () => { tone(392, 0, 0.22, { type: 'sine', vol: 0.15 }); tone(330, 0.18, 0.3, { type: 'sine', vol: 0.15 }); },
  tick: () => tone(1200, 0, 0.04, { type: 'square', vol: 0.05 }),
  question: () => { tone(587, 0, 0.12, { type: 'triangle' }); tone(880, 0.12, 0.2, { type: 'triangle' }); },
  boost: () => tone(300, 0, 0.35, { type: 'sawtooth', vol: 0.06, slide: 900 }),
  catch: () => { tone(500, 0, 0.25, { type: 'square', vol: 0.08, slide: -300 }); tone(260, 0.25, 0.45, { type: 'square', vol: 0.08, slide: -150 }); },
  alarm: () => { for (let i = 0; i < 4; i++) { tone(880, i * 0.36, 0.16, { type: 'square', vol: 0.07 }); tone(660, i * 0.36 + 0.18, 0.16, { type: 'square', vol: 0.07 }); } },
  zap: () => { noise(0, 0.6, 0.2); tone(1400, 0, 0.6, { type: 'sawtooth', vol: 0.08, slide: -1200 }); },
  safe: () => [659, 784, 988].forEach((f, i) => tone(f, i * 0.1, 0.2, { type: 'triangle' })),
  win: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.14, 0.3, { type: 'triangle', vol: 0.22 })),
  robotWin: () => [196, 233, 196, 175, 196, 262].forEach((f, i) => tone(f, i * 0.2, 0.22, { type: 'square', vol: 0.08 })),
  wake: () => { tone(180, 0, 0.3, { type: 'sawtooth', vol: 0.07, slide: 200 }); tone(400, 0.3, 0.2, { type: 'square', vol: 0.06 }); }
};
