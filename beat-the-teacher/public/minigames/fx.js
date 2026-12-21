// Visual effects drawn in code, shared by the mini-games' projector views:
// particles (sparks, stars, dust, smoke, confetti, sparkles), lightning and
// screen shake. Only looks: nothing here changes the game.
// Respects "reduce motion": no shake and fewer particles.

const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const MAX = reduced ? 120 : 420;
const CONFETTI = ['#E8483B', '#2F6FDB', '#F2B705', '#2E9E5B', '#9DB4E0', '#FF8FB1'];
const PALETTES = { confetti: CONFETTI, spark: ['#FFE066', '#FFFFFF', '#FFB347'], smoke: ['#B8B0A0'], dust: ['#D8C8A8'], star: ['#FFE066'], sparkle: ['#FFF6B0'], heart: ['#FF8FB1'] };

export function createFx() {
  const parts = [];
  let shakeAmp = 0, shakeUntil = 0, shakeStart = 0;
  const rand = (a, b) => a + Math.random() * (b - a);

  function add(p) { if (parts.length < MAX) parts.push(p); }

  return {
    /** A burst of particles. kind: spark | star | dust | smoke | confetti | sparkle | heart */
    burst(x, y, { kind = 'spark', n = 12, speed = 220, life = 0.8, size = 6, colors, gravity, up = 0 } = {}) {
      const count = reduced ? Math.ceil(n / 3) : n;
      const palette = colors || PALETTES[kind] || PALETTES.star;
      for (let i = 0; i < count; i++) {
        const a = rand(0, Math.PI * 2), v = rand(speed * 0.35, speed);
        add({
          kind, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, born: 0, life: rand(life * 0.6, life), size: rand(size * 0.6, size),
          color: palette[i % palette.length],
          g: gravity ?? (kind === 'confetti' ? 260 : kind === 'spark' ? 200 : kind === 'smoke' || kind === 'dust' ? -30 : 0),
          rot: rand(0, 6), vr: rand(-8, 8)
        });
      }
    },
    /** One particle that stays near (x, y), e.g. a sparkle trail behind a fast runner. */
    trail(x, y, kind = 'sparkle', color) {
      if (reduced && Math.random() < 0.6) return;
      add({ kind, x: x + rand(-6, 6), y: y + rand(-6, 6), vx: rand(-30, 30), vy: rand(-40, 10), born: 0, life: rand(0.35, 0.7), size: rand(3, 7), color: color || '#FFF6B0', g: 0, rot: 0, vr: 0 });
    },
    /** Particles pulled toward (x, y): the laser charging up. */
    charge(x, y, radius = 120, color = '#FF6B5E') {
      if (reduced && Math.random() < 0.7) return;
      const a = rand(0, Math.PI * 2), d = rand(radius * 0.6, radius);
      const sx = x + Math.cos(a) * d, sy = y + Math.sin(a) * d, life = rand(0.35, 0.6);
      add({ kind: 'spark', x: sx, y: sy, vx: (x - sx) / life, vy: (y - sy) / life, born: 0, life, size: rand(3, 5), color, g: 0, rot: 0, vr: 0 });
    },
    shake(amp = 10, ms = 400) {
      if (reduced) return;
      shakeAmp = Math.max(shakeAmp * (performance.now() < shakeUntil ? 1 : 0), amp);
      shakeStart = performance.now(); shakeUntil = shakeStart + ms;
    },
    /** Current shake offset (call once per frame). */
    offset(now) {
      if (now >= shakeUntil) return { x: 0, y: 0 };
      const k = 1 - (now - shakeStart) / (shakeUntil - shakeStart);
      return { x: Math.sin(now * 0.09) * shakeAmp * k, y: Math.cos(now * 0.11) * shakeAmp * k * 0.7 };
    },
    update(dt) {
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.born += dt;
        if (p.born >= p.life) { parts.splice(i, 1); continue; }
        p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        if (p.kind === 'smoke' || p.kind === 'dust') { p.vx *= 0.96; p.vy *= 0.96; }
      }
    },
    draw(g) {
      for (const p of parts) {
        const k = 1 - p.born / p.life;
        g.save();
        g.globalAlpha = Math.max(0, Math.min(1, k * 1.4));
        g.translate(p.x, p.y);
        if (p.kind === 'confetti') { g.rotate(p.rot); g.fillStyle = p.color; g.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); }
        else if (p.kind === 'smoke' || p.kind === 'dust') { g.fillStyle = p.color; g.globalAlpha *= 0.55; g.beginPath(); g.arc(0, 0, p.size * (1.6 - k * 0.6), 0, 7); g.fill(); }
        else if (p.kind === 'star' || p.kind === 'sparkle') {
          g.rotate(p.rot); g.fillStyle = p.color;
          const r = p.size * (p.kind === 'sparkle' ? k : 1);
          g.beginPath();
          for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * 0.38 : r; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
          g.closePath(); g.fill();
        } else if (p.kind === 'heart') { g.font = `${Math.round(p.size * 3)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('💖', 0, 0); }
        else { g.fillStyle = p.color; g.beginPath(); g.arc(0, 0, p.size * k, 0, 7); g.fill(); }
        g.restore();
      }
    },
    get count() { return parts.length; }
  };
}

/** A crackling lightning bolt from (x1, y1) to (x2, y2). */
export function lightning(g, x1, y1, x2, y2, t, { color = '#7FE7FF', width = 5, segs = 9 } = {}) {
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
  for (const [w, c, a] of [[width * 3, color, 0.25], [width, color, 0.9], [Math.max(1, width / 2.5), '#FFFFFF', 1]]) {
    g.save();
    g.globalAlpha = a; g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(x1, y1);
    for (let i = 1; i < segs; i++) {
      const u = i / segs, j = Math.sin(t * 40 + i * 7.3) * Math.sin(t * 23 + i * 3.1) * Math.min(26, len * 0.12);
      g.lineTo(x1 + dx * u + nx * j, y1 + dy * u + ny * j);
    }
    g.lineTo(x2, y2); g.stroke();
    g.restore();
  }
}

/** The robot's grabbing arm with an electric claw, from (x1, y1) reaching (x2, y2). reach: 0–1. */
export function grabArm(g, x1, y1, x2, y2, reach, t) {
  const ex = x1 + (x2 - x1) * reach, ey = y1 + (y2 - y1) * reach;
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = '#1F2F5C'; g.lineWidth = 22; g.beginPath(); g.moveTo(x1, y1); g.lineTo(ex, ey); g.stroke();
  g.strokeStyle = '#AEBBD0'; g.lineWidth = 14; g.beginPath(); g.moveTo(x1, y1); g.lineTo(ex, ey); g.stroke();
  // segments on the arm
  g.fillStyle = '#1F2F5C';
  for (let i = 1; i < 4; i++) { g.beginPath(); g.arc(x1 + (ex - x1) * i / 4, y1 + (ey - y1) * i / 4, 6, 0, 7); g.fill(); }
  // claw
  const a = Math.atan2(y2 - y1, x2 - x1), open = 0.5 + 0.3 * Math.sin(t * 20);
  g.translate(ex, ey); g.rotate(a);
  g.fillStyle = '#E8483B'; g.beginPath(); g.arc(0, 0, 13, 0, 7); g.fill();
  g.strokeStyle = '#1F2F5C'; g.lineWidth = 7;
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(6, 0); g.lineTo(26 * Math.cos(open * s), 26 * Math.sin(open * s)); g.lineTo(34, s * 4); g.stroke(); }
  g.restore();
}
