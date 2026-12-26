// Sounds made with Web Audio (no files). They only start after a tap. Without audio the game still works.
(function (root) {
  let ctx = null;
  function audio() {
    try {
      ctx = ctx || new (root.AudioContext || root.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    } catch (e) { return null; }
  }
  function tone(a, t, from, to, seconds, volume, type) {
    const o = a.createOscillator(), g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + seconds);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(volume, t + 0.05);
    g.gain.setValueAtTime(volume, t + seconds - 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    o.connect(g).connect(a.destination);
    o.start(t); o.stop(t + seconds + 0.02);
  }
  let busyUntil = 0; // one call at a time
  // shape: "UDD" = up, down, down
  function call(shape) {
    const a = audio();
    if (!a || a.currentTime < busyUntil) return;
    shape.split('').forEach((c, i) => tone(a, a.currentTime + 0.1 + i * 0.85, c === 'U' ? 280 : 720, c === 'U' ? 720 : 280, 0.6, 0.3, 'sine'));
    busyUntil = a.currentTime + 0.1 + shape.length * 0.85;
  }
  function alarm() {
    const a = audio();
    if (!a) return;
    for (let i = 0; i < 3; i++) { tone(a, a.currentTime + 0.05 + i, 620, 610, 0.4, 0.15, 'square'); tone(a, a.currentTime + 0.5 + i, 440, 430, 0.4, 0.15, 'square'); }
  }
  root.EscapeSound = { call, alarm };
})(typeof window !== 'undefined' ? window : globalThis);
