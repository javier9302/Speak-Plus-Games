// Robot Race: drawing only (the rules run on the server, in minigames/robot-race.js).
// A running track that scrolls with the race, every child's animal running with
// little legs, and the teacher's BIG robot rolling after them. Same client
// interface as robot-run.js: createView(canvas) → { snapshot, fx, destroy }, drawMini.

import { avatarById } from '../shared/avatars.js';
import { drawMini } from './robot-run.js';
import { createFx, lightning, grabArm } from './fx.js';
export { drawMini };

export const labels = {
  intro: 'Answer your questions to run! Help the friend closest to the robot!',
  eventWarn: 'LASER! Run to the safe zone!',
  eventSafe: 'You\'re safe!',
  eventMove: 'Move to the green circle!'
};

const ease = (a, b, k) => a + (b - a) * k;
const EMOJI = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",system-ui';

export function createView(canvas) {
  const g = canvas.getContext('2d');
  let snap = null, raf = 0, last = performance.now();
  let cam = 0;
  const kids = new Map();
  const bot = { x: 150, y: 280, init: false };
  const effects = [];
  const puffs = [];                     // robot exhaust and dust
  let flash = null;
  const P = createFx();                 // particles and screen shake (looks only)
  let grab = null;                      // the robot's arm reaching the runner it caught
  let nextConfetti = 0;
  // Scenery: hills and trees placed along the track (repeat forever).
  const hills = [...Array(8)].map((_, i) => ({ x: i * 420 + Math.random() * 200, h: 90 + Math.random() * 90, w: 300 + Math.random() * 200 }));
  const trees = [...Array(10)].map((_, i) => ({ x: i * 260 + Math.random() * 120, s: 0.8 + Math.random() * 0.5, kind: i % 3 }));

  function resize() {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  function snapshot(s) {
    snap = s;
    const seen = new Set();
    for (const k of s.kids) {
      seen.add(k.id);
      const d = kids.get(k.id);
      if (!d) kids.set(k.id, { ...k, dx: k.x, dy: k.y, step: Math.random() * 6 });
      else Object.assign(d, k);
    }
    for (const id of kids.keys()) if (!seen.has(id)) kids.delete(id);
    if (!bot.init) { bot.x = s.bot.x; bot.y = s.bot.y; cam = s.cam; bot.init = true; }
  }

  function fx(f) {
    const now = performance.now();
    const at = id => kids.get(id);
    const k = at(f.id);
    if (f.kind === 'catch') {
      effects.push({ kind: 'catch', id: f.id, x: k?.dx ?? bot.x + 60, y: k?.dy ?? bot.y, born: now, life: 2400 });
      grab = { born: now, id: f.id, sparked: false };
      if (k) k.spinUntil = now + 1100;
    }
    else if (f.kind === 'zoom') { effects.push({ kind: 'text', id: f.id, text: '⚡', born: now, life: 900, color: '#1B7F4B' }); if (k) P.burst(k.dx, k.dy, { kind: 'star', n: 6, speed: 150, size: 7, life: 0.6 }); }
    else if (f.kind === 'oops') { effects.push({ kind: 'text', id: f.id, text: '💦', born: now, life: 900 }); if (k) P.burst(k.dx, k.dy + 20, { kind: 'dust', n: 5, speed: 70, size: 8, colors: ['#9C7A55'], life: 0.6 }); }
    else if (f.kind === 'boost') { effects.push({ kind: 'text', id: f.id, text: '🚀 Boost!', born: now, life: 1600, color: '#E8483B' }); if (k) { P.burst(k.dx, k.dy, { kind: 'spark', n: 18, speed: 260, size: 6 }); k.rocketUntil = now + 1800; } }
    else if (f.kind === 'got-boost') { effects.push({ kind: 'text', id: f.id, text: '🚀', born: now, life: 1200 }); if (k) P.burst(k.dx, k.dy - 20, { kind: 'star', n: 12, speed: 200, size: 9 }); }
    else if (f.kind === 'help') {
      effects.push({ kind: 'help', from: f.from, to: f.to, born: now, life: 2200 });
      const to = at(f.to);
      if (to) { setTimeout(() => { P.burst(to.dx, to.dy, { kind: 'heart', n: 8, speed: 160, size: 8, life: 1 }); P.burst(to.dx, to.dy, { kind: 'sparkle', n: 14, speed: 200, size: 8 }); }, 650); to.rocketUntil = now + 2200; }
    }
    else if (f.kind === 'level') { for (let i = 0; i < 5; i++) P.burst(100 + i * 200, -10, { kind: 'confetti', n: 18, speed: 200, size: 12, life: 2.2, gravity: 220 }); }
    else if (f.kind === 'wake') { P.burst(bot.x, bot.y - (snap?.botR || 70) * 2, { kind: 'spark', n: 14, speed: 180, size: 5 }); P.shake(5, 300); }
    else if (f.kind === 'laser-fire') {
      flash = { born: now, zones: (snap?.zones || []).filter((z, i) => !f.over.includes(i)) };
      P.shake(f.lostHeart ? 12 : 6, 500);
      for (const id of f.hit) { const h = at(id); if (h) P.burst(h.dx, h.dy, { kind: 'spark', n: 22, speed: 320, size: 6, life: 0.7 }); }
      if (!f.lostHeart) for (const z of snap?.zones || []) P.burst(z.x, z.y, { kind: 'star', n: 10, speed: 180, size: 9 });
    }
  }

  function draw(now) {
    raf = requestAnimationFrame(draw);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const cw = canvas.width, ch = canvas.height;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cw, ch);
    if (!snap) return;
    const W = snap.w, H = snap.h;
    const scale = Math.min(cw / W, ch / H);
    const sh = P.offset(now);
    g.setTransform(scale, 0, 0, scale, (cw - W * scale) / 2 + sh.x * scale, (ch - H * scale) / 2 + sh.y * scale);
    const t = now / 1000;
    const k = 1 - Math.exp(-dt * 10);
    if (snap.view === 'room') return drawRoom(now, t, k, dt);
    cam = ease(cam, snap.cam, k);
    const running = !snap.laser && !snap.ended && snap.bot.mode !== 'sleep';

    // ---- scenery (parallax) ----
    g.save();
    roundRect(g, 0, 0, W, H, 26); g.clip();
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#BFE2FF'); sky.addColorStop(1, '#EAF6FF');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.fillStyle = '#FFF6C9'; g.beginPath(); g.arc(860, 60, 34, 0, 7); g.fill();
    for (const c of [[150, 50], [520, 34], [760, 70]]) cloud(g, wrap(c[0] - cam * 0.05, W + 200) - 100, c[1]);
    for (const hl of hills) {
      const x = wrap(hl.x - cam * 0.25, 3360) - 300;
      g.fillStyle = '#A8D69A';
      g.beginPath(); g.ellipse(x, 140, hl.w / 2, hl.h, 0, Math.PI, 0); g.fill();
    }
    for (const tr of trees) {
      const x = wrap(tr.x - cam * 0.5, 2600) - 100;
      tree(g, x, 120, tr.s, tr.kind);
    }
    // track
    const top = 40, bottom = H;
    g.fillStyle = '#E9A86A'; g.fillRect(0, top + 22, W, bottom - top);
    g.fillStyle = '#D9935A';
    for (let i = 0; i < 9; i++) g.fillRect(0, top + 40 + i * 58, W, 3);
    // moving markers on the track (so it feels like running)
    g.fillStyle = 'rgba(255,255,255,.7)';
    const off = ((cam % 120) + 120) % 120;
    for (let x = -off; x < W; x += 120) for (const y of [top + 70, top + 300]) g.fillRect(x, y, 50, 5);
    // grass edge
    g.fillStyle = '#7CC26B'; g.fillRect(0, top + 12, W, 14);
    g.restore();
    g.lineWidth = 8; g.strokeStyle = '#6FAF5B'; roundRect(g, 4, 4, W - 8, H - 8, 24); g.stroke();

    // ---- safe zone (laser) ----
    if (snap.zone) {
      const z = snap.zone, p = 1 + Math.sin(t * 6) * 0.03;
      g.save();
      g.fillStyle = 'rgba(46,158,91,.4)'; g.beginPath(); g.arc(z.x, z.y, z.r * p, 0, 7); g.fill();
      g.setLineDash([18, 12]); g.lineDashOffset = -t * 40; g.lineWidth = 8; g.strokeStyle = '#FFFFFF'; g.stroke();
      g.restore();
      g.font = '700 30px Lexend, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = 'rgba(255,255,255,.95)'; g.fillText('⭐ SAFE ⭐', z.x, z.y - z.r + 34);
    }

    // ---- runners and robot, back to front ----
    bot.x = ease(bot.x, snap.bot.x, k); bot.y = ease(bot.y, snap.bot.y, k);
    if (running && Math.random() < dt * 8) puffs.push({ x: bot.x - snap.botR * 0.9, y: bot.y + snap.botR * 0.2, r: 10, born: now });
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i], a = (now - p.born) / 1200;
      if (a > 1) { puffs.splice(i, 1); continue; }
      g.fillStyle = `rgba(120,120,130,${0.35 * (1 - a)})`;
      g.beginPath(); g.arc(p.x - a * 60, p.y - a * 30, p.r + a * 22, 0, 7); g.fill();
    }
    const list = [...kids.values()];
    for (const d of list) {
      d.dx = ease(d.dx, d.x, k); d.dy = ease(d.dy, d.y, k); d.step += dt * (d.dash ? 20 : running ? 11 : 3);
      // Dust at the feet when dashing, rocket sparkles after a boost.
      if (d.dash && running && Math.random() < dt * 14) P.burst(d.dx - 14, d.dy + snap.kidR * 1.1, { kind: 'dust', n: 2, speed: 60, size: 8, life: 0.5 });
      if (d.rocketUntil > now) { P.trail(d.dx - snap.kidR * 1.2, d.dy + 4, 'spark', '#FFB347'); P.trail(d.dx - snap.kidR * 1.4, d.dy, 'sparkle'); }
    }
    if (snap.ended === 'won' && now > nextConfetti) { nextConfetti = now + 260; P.burst(60 + Math.random() * (W - 120), -10, { kind: 'confetti', n: 14, speed: 160, size: 12, life: 2.2, gravity: 220 }); }
    if (snap.ended === 'lost' && Math.random() < dt * 3) P.burst(bot.x, bot.y - snap.botR * 1.6, { kind: 'sparkle', n: 3, speed: 120, size: 8, life: 0.8 });
    if (snap.bot.mode === 'chase' && running && Math.random() < dt * 6) P.burst(bot.x - snap.botR * 0.6, bot.y + snap.botR * 1.25, { kind: 'dust', n: 3, speed: 70, size: 12, life: 0.7 });
    list.sort((a, b) => a.dy - b.dy);
    let botDone = false;
    for (const d of list) {
      if (!botDone && d.dy > bot.y + snap.botR * 0.6) { drawRobot(g, bot.x, bot.y, snap.bot.mode, snap.botR, t, running); botDone = true; }
      drawRunner(g, d, snap.kidR, t, snap, running);
    }
    if (!botDone) drawRobot(g, bot.x, bot.y, snap.bot.mode, snap.botR, t, running);

    // ---- the robot's grab: arm, electric claw, sparks, shake ----
    if (grab) {
      const ga = (now - grab.born) / 1000, kid = kids.get(grab.id);
      if (ga > 0.9 || !kid) grab = null;
      else {
        const reach = ga < 0.25 ? 1 - (1 - ga / 0.25) ** 3 : ga < 0.5 ? 1 : Math.max(0, 1 - (ga - 0.5) / 0.35);
        const sx = bot.x + snap.botR * 0.85, sy = bot.y - snap.botR * 0.1;
        grabArm(g, sx, sy, kid.dx, kid.dy, reach, t);
        if (reach > 0.85) lightning(g, sx + (kid.dx - sx) * reach, sy + (kid.dy - sy) * reach, kid.dx + Math.sin(t * 30) * 10, kid.dy - 12, t, { width: 4 });
        if (!grab.sparked && ga >= 0.25) { grab.sparked = true; P.burst(kid.dx, kid.dy, { kind: 'spark', n: 26, speed: 340, size: 7 }); P.shake(14, 450); }
      }
    }
    P.update(dt);
    P.draw(g);

    // ---- laser beam ----
    if (flash) {
      const age = (now - flash.born) / 1000;
      if (age > 1.4) flash = null;
      else {
        const a = age < 0.15 ? age / 0.15 : Math.max(0, 1 - (age - 0.15) / 1.2);
        g.save();
        g.fillStyle = `rgba(232,72,59,${0.55 * a})`;
        g.beginPath(); g.rect(0, 0, W, H);
        if (flash.zone) { g.moveTo(flash.zone.x + flash.zone.r, flash.zone.y); g.arc(flash.zone.x, flash.zone.y, flash.zone.r, 0, Math.PI * 2, true); }
        g.fill('evenodd');
        g.restore();
      }
    }

    // ---- effects ----
    for (let i = effects.length - 1; i >= 0; i--) {
      const e = effects[i], age = now - e.born;
      if (age > e.life) { effects.splice(i, 1); continue; }
      const p = age / e.life;
      if (e.kind === 'catch') {
        const d = kids.get(e.id);
        const x = d ? d.dx : e.x, y = (d ? d.dy : e.y) - 80 - p * 20;
        g.save(); g.globalAlpha = p > 0.8 ? (1 - p) * 5 : 1;
        g.fillStyle = '#FFFFFF'; g.strokeStyle = '#1F2F5C'; g.lineWidth = 4;
        roundRect(g, x - 90, y - 34, 180, 64, 22); g.fill(); g.stroke();
        g.fillStyle = '#E8483B'; g.font = '700 34px Lexend, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('Oh no!', x, y - 2);
        g.restore();
      } else if (e.kind === 'text') {
        const d = kids.get(e.id);
        if (!d) continue;
        g.save(); g.globalAlpha = 1 - p;
        g.font = `700 26px Lexend, system-ui, ${EMOJI}`; g.textAlign = 'center';
        g.lineWidth = 6; g.strokeStyle = '#FFFFFF'; g.strokeText(e.text, d.dx, d.dy - 56 - p * 40);
        g.fillStyle = e.color || '#1F2F5C'; g.fillText(e.text, d.dx, d.dy - 56 - p * 40);
        g.restore();
      } else if (e.kind === 'help') {
        const a = kids.get(e.from), b = kids.get(e.to);
        if (!a || !b) continue;
        // A heart flies from the helper to the friend.
        const q = Math.min(1, p * 1.6);
        const x = ease(a.dx, b.dx, q), y = ease(a.dy, b.dy, q) - Math.sin(q * Math.PI) * 90;
        g.save(); g.globalAlpha = p > 0.85 ? (1 - p) * 6 : 1;
        g.font = `40px ${EMOJI}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('💖', x, y);
        if (q >= 1) {
          const av1 = avatarById(a.avatar), av2 = avatarById(b.avatar);
          const msg = `${av1?.emoji || ''} helped ${av2?.emoji || ''}!`;
          g.font = `700 30px Lexend, system-ui, ${EMOJI}`;
          const w = g.measureText(msg).width + 30;
          g.fillStyle = '#2E9E5B'; roundRect(g, b.dx - w / 2, b.dy - 120, w, 50, 25); g.fill();
          g.fillStyle = '#FFFFFF'; g.fillText(msg, b.dx, b.dy - 95);
        }
        g.restore();
      }
    }
  }
  /** The Laser Room: no robot, no track. Zones (with how many fit), walls, lasers on the walls. */
  function drawRoom(now, t, k, dt) {
    const W = snap.w, H = snap.h;
    g.save();
    roundRect(g, 0, 0, W, H, 26); g.clip();
    g.fillStyle = '#211C3F'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(122,108,194,.25)'; g.lineWidth = 2;
    for (let x = 40; x < W; x += 40) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (let y = 40; y < H; y += 40) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    // laser emitters along the walls, charging
    const charge = snap.laser === 'active' ? 0.5 + 0.5 * Math.sin(t * 8) : snap.laser === 'warn' ? 0.3 : 0.15;
    // Energy flowing into the emitters while the laser charges.
    if (snap.laser === 'active' || snap.laser === 'warn') for (let i = 0; i < 2; i++) {
      const top = Math.random() < 0.5, ex = 60 + Math.floor(Math.random() * 9) * 110;
      P.charge(top ? ex : (Math.random() < 0.5 ? 8 : W - 8), top ? (Math.random() < 0.5 ? 8 : H - 8) : 70 + Math.floor(Math.random() * 5) * 110, 70);
    }
    for (let x = 60; x < W; x += 110) for (const y of [8, H - 8]) { g.fillStyle = `rgba(255,90,80,${0.35 + charge * 0.6})`; g.beginPath(); g.arc(x, y, 9 + charge * 5, 0, 7); g.fill(); }
    for (let y = 70; y < H; y += 110) for (const x of [8, W - 8]) { g.fillStyle = `rgba(255,90,80,${0.35 + charge * 0.6})`; g.beginPath(); g.arc(x, y, 9 + charge * 5, 0, 7); g.fill(); }
    g.restore();
    g.lineWidth = 8; g.strokeStyle = '#7A6CC2'; roundRect(g, 4, 4, W - 8, H - 8, 24); g.stroke();
    // zones
    for (const z of snap.zones || []) {
      const p = 1 + Math.sin(t * 6) * 0.03, full = z.cap && z.count >= z.cap;
      g.save();
      g.fillStyle = z.over ? `rgba(232,72,59,${0.45 + 0.2 * Math.sin(t * 12)})` : full ? 'rgba(242,183,5,.4)' : 'rgba(46,158,91,.45)';
      g.beginPath(); g.arc(z.x, z.y, z.r * p, 0, 7); g.fill();
      g.setLineDash([16, 10]); g.lineDashOffset = -t * 40; g.lineWidth = 6; g.strokeStyle = '#FFFFFF'; g.stroke();
      g.restore();
      g.textAlign = 'center'; g.textBaseline = 'middle';
      if (z.cap) {
        g.font = '700 30px Lexend, system-ui'; g.fillStyle = 'rgba(255,255,255,.9)';
        g.fillText(String(z.cap), z.x, z.y - z.r + 26);
        for (let i = 0; i < z.cap; i++) { g.fillStyle = i < z.count ? '#FFFFFF' : 'rgba(255,255,255,.3)'; g.beginPath(); g.arc(z.x - (z.cap - 1) * 9 + i * 18, z.y + z.r - 18, 6, 0, 7); g.fill(); }
        if (z.over) { g.font = '700 22px Lexend, system-ui'; g.fillStyle = '#FFFFFF'; g.fillText('Too many!', z.x, z.y + z.r + 20); }
      } else { g.font = '700 24px Lexend, system-ui'; g.fillStyle = 'rgba(255,255,255,.9)'; g.fillText('⭐ SAFE ⭐', z.x, z.y - z.r + 26); }
    }
    // walls
    for (const o of snap.obstacles || []) {
      g.fillStyle = '#9C95C4'; roundRect(g, o.x, o.y, o.w, o.h, 8); g.fill();
      g.save(); roundRect(g, o.x, o.y, o.w, o.h, 8); g.clip();
      g.strokeStyle = 'rgba(31,47,92,.35)'; g.lineWidth = 8;
      for (let i = -o.h; i < o.w + o.h; i += 22) { g.beginPath(); g.moveTo(o.x + i, o.y); g.lineTo(o.x + i - o.h, o.y + o.h); g.stroke(); }
      g.restore();
    }
    // children
    const list = [...kids.values()];
    for (const d of list) { d.dx = ease(d.dx, d.x, k); d.dy = ease(d.dy, d.y, k); d.step += 0.05; }
    list.sort((a, b) => a.dy - b.dy);
    for (const d of list) drawRunner(g, { ...d, target: false }, snap.kidR, t, { ...snap, laser: snap.laser }, snap.laser === 'active');
    // laser flash: red everywhere except the zones that were safe
    if (flash) {
      const age = (now - flash.born) / 1000;
      if (age > 1.4) flash = null;
      else {
        const a = age < 0.15 ? age / 0.15 : Math.max(0, 1 - (age - 0.15) / 1.2);
        g.save();
        g.fillStyle = `rgba(232,72,59,${0.6 * a})`;
        g.beginPath(); g.rect(0, 0, W, H);
        for (const z of flash.zones) { g.moveTo(z.x + z.r, z.y); g.arc(z.x, z.y, z.r, 0, Math.PI * 2, true); }
        g.fill('evenodd');
        // Beams sweeping across the room from the walls.
        for (let i = 0; i < 6; i++) {
          const y0 = 70 + i * 90, y1 = (40 + i * 95 + Math.sin(age * 6 + i) * 120 + H) % H;
          g.strokeStyle = `rgba(255,120,110,${a * 0.8})`; g.lineWidth = 16;
          g.beginPath(); g.moveTo(i % 2 ? 0 : W, y0); g.lineTo(i % 2 ? W : 0, y1); g.stroke();
          g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = 5;
          g.beginPath(); g.moveTo(i % 2 ? 0 : W, y0); g.lineTo(i % 2 ? W : 0, y1); g.stroke();
        }
        g.restore();
      }
    }
    P.update(dt);
    P.draw(g);
  }

  raf = requestAnimationFrame(draw);
  return { snapshot, fx, destroy() { cancelAnimationFrame(raf); ro.disconnect(); } };
}

const wrap = (x, span) => ((x % span) + span) % span;

function cloud(g, x, y) {
  g.fillStyle = 'rgba(255,255,255,.9)';
  for (const [dx, dy, r] of [[0, 0, 22], [24, -10, 28], [52, 0, 22], [26, 8, 24]]) { g.beginPath(); g.arc(x + dx, y + dy, r, 0, 7); g.fill(); }
}
function tree(g, x, y, s, kind) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.fillStyle = '#8D6748'; g.fillRect(-5, -10, 10, 30);
  g.fillStyle = kind === 0 ? '#5DB25A' : kind === 1 ? '#4FA06B' : '#F49AC1';
  g.beginPath(); g.arc(0, -24, 24, 0, 7); g.arc(-14, -12, 16, 0, 7); g.arc(14, -12, 16, 0, 7); g.fill();
  g.restore();
}

function drawRunner(g, d, R, t, snap, running) {
  const av = avatarById(d.avatar) || { emoji: '🙂', color: '#DDD' };
  const moving = running && d.on && !d.done;
  const bob = moving ? Math.abs(Math.sin(d.step)) * 7 : 0;
  const x = d.dx, y = d.dy - bob;
  g.save();
  if (!d.on) g.globalAlpha = 0.3;
  // Squash and stretch with each step, lean forward when dashing, spin when the robot grabs.
  const now = performance.now();
  const spin = d.spinUntil > now ? (d.spinUntil - now) / 1100 * Math.PI * 4 : 0;
  const sq = moving ? 1 + (Math.abs(Math.sin(d.step)) - 0.5) * 0.12 : 1;
  g.translate(x, d.dy); g.rotate((d.dash ? 0.18 : 0) + spin); g.scale(1 / sq, sq); g.translate(-x, -d.dy);
  // shadow
  g.fillStyle = 'rgba(0,0,0,.15)';
  g.beginPath(); g.ellipse(x, d.dy + R * 1.15, R * 0.9, R * 0.3, 0, 0, 7); g.fill();
  // dust when dashing
  if (d.dash) for (let i = 1; i <= 3; i++) { g.fillStyle = `rgba(255,255,255,${0.55 - i * 0.15})`; g.beginPath(); g.arc(x - i * 18, d.dy + R * 0.9, 8 + i * 3, 0, 7); g.fill(); }
  if (d.slow) { g.fillStyle = 'rgba(120,85,50,.5)'; g.beginPath(); g.ellipse(x, d.dy + R * 1.0, R * 1.3, R * 0.4, 0, 0, 7); g.fill(); }
  // legs
  g.strokeStyle = '#1F2F5C'; g.lineWidth = 5; g.lineCap = 'round';
  const sw = moving ? Math.sin(d.step) * 10 : 0;
  g.beginPath(); g.moveTo(x - 6, y + R * 0.7); g.lineTo(x - 6 + sw, y + R * 1.15);
  g.moveTo(x + 6, y + R * 0.7); g.lineTo(x + 6 - sw, y + R * 1.15); g.stroke();
  // body
  const danger = d.target && !snap.laser;
  g.fillStyle = d.zapped ? '#555' : av.color;
  g.strokeStyle = danger ? '#E8483B' : d.safe === false ? '#E8483B' : '#1F2F5C';
  g.lineWidth = danger ? 5 : 3;
  g.beginPath(); g.arc(x, y, R, 0, 7); g.fill(); g.stroke();
  if (d.shield) { g.strokeStyle = `rgba(157,180,224,${0.5 + Math.sin(t * 8) * 0.3})`; g.lineWidth = 4; g.beginPath(); g.arc(x, y, R + 7, 0, 7); g.stroke(); }
  g.font = `${Math.round(R * 1.25)}px ${EMOJI}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(av.emoji, x, y + 2);
  if (danger && Math.sin(t * 8) > -0.3) { g.font = `700 28px Lexend, system-ui`; g.fillStyle = '#E8483B'; g.fillText('!', x + R * 0.9, y - R * 1.0); }
  if (d.done) { g.font = `22px ${EMOJI}`; g.fillText('⭐', x + R * 0.9, y - R * 0.9); }
  if (d.zapped) { g.font = `26px ${EMOJI}`; g.fillText('⚡', x + R * 0.8, y - R * 0.8); }
  // name
  const fs = Math.round(R * 0.62);
  g.font = `700 ${fs}px Lexend, system-ui, sans-serif`;
  const w = g.measureText(d.name).width + fs;
  g.fillStyle = 'rgba(255,255,255,.92)';
  roundRect(g, x - w / 2, d.dy + R * 1.3, w, fs * 1.45, fs * 0.72); g.fill();
  g.fillStyle = '#1F2F5C'; g.textBaseline = 'middle';
  g.fillText(d.name, x, d.dy + R * 1.3 + fs * 0.75);
  g.restore();
}

/** The teacher's big robot: treads rolling, arms pumping, eyes that glow. */
function drawRobot(g, x, y, mode, R, t, running) {
  g.save();
  let bob = 0, rot = 0;
  let sq = 1;
  if (mode === 'chase' && running) { bob = -Math.abs(Math.sin(t * 8)) * 7; rot = 0.06 + Math.sin(t * 8) * 0.035; sq = 1 + Math.sin(t * 16) * 0.045; }
  if (mode === 'charge') { rot = Math.sin(t * 40) * 0.02; sq = 1 + Math.sin(t * 25) * 0.03; }
  if (mode === 'dance') { bob = -Math.abs(Math.sin(t * 6)) * 26; rot = Math.sin(t * 6) * 0.3; }
  if (mode === 'sad') rot = 0.35;
  if (mode === 'frozen') rot = Math.sin(t * 20) * 0.05;
  g.translate(x, y + bob);
  g.rotate(rot);
  g.scale(1 / sq, sq);
  const u = R / 70;                          // all sizes relative to the robot's radius
  g.scale(u, u);
  // shadow
  g.fillStyle = 'rgba(0,0,0,.18)';
  g.beginPath(); g.ellipse(0, 92 - bob / u, 85, 18, 0, 0, 7); g.fill();
  // treads
  g.fillStyle = '#1F2F5C'; roundRect(g, -80, 50, 160, 40, 20); g.fill();
  g.fillStyle = '#9DB4E0';
  const roll = running && mode === 'chase' ? (t * 60) % 26 : 0;
  for (let i = -3; i <= 3; i++) { const wx = i * 26 + roll; if (wx > -72 && wx < 72) { g.beginPath(); g.arc(wx, 70, 7, 0, 7); g.fill(); } }
  // arms (pump while chasing)
  const swing = mode === 'chase' && running ? Math.sin(t * 10) * 0.6 : mode === 'dance' ? Math.sin(t * 6) * 1.2 : 0.2;
  for (const side of [-1, 1]) {
    g.save(); g.translate(side * 62, -10); g.rotate(side * swing + side * 0.3);
    g.fillStyle = '#AEBBD0'; g.strokeStyle = '#1F2F5C'; g.lineWidth = 5;
    roundRect(g, -9, 0, 18, 55, 9); g.fill(); g.stroke();
    g.fillStyle = '#E8483B'; g.beginPath(); g.arc(0, 60, 12, 0, 7); g.fill();
    g.restore();
  }
  // body
  g.fillStyle = '#C3CDDB'; g.strokeStyle = '#1F2F5C'; g.lineWidth = 6;
  roundRect(g, -58, -25, 116, 80, 18); g.fill(); g.stroke();
  g.fillStyle = '#1F2F5C'; roundRect(g, -30, -8, 60, 26, 8); g.fill();
  for (let i = 0; i < 4; i++) { g.fillStyle = Math.sin(t * 5 + i) > 0 ? '#F2B705' : '#2E9E5B'; g.beginPath(); g.arc(-18 + i * 12, 5, 4, 0, 7); g.fill(); }
  // head
  g.fillStyle = '#D9E1EC';
  roundRect(g, -52, -110, 104, 80, 22); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(0, -110); g.lineTo(0, -138); g.stroke();
  g.fillStyle = Math.sin(t * (mode === 'chase' ? 12 : 3)) > 0 ? '#E8483B' : '#F7A59E';
  g.beginPath(); g.arc(0, -144, 10, 0, 7); g.fill();
  // face screen
  g.fillStyle = '#1F2F5C'; roundRect(g, -40, -100, 80, 58, 14); g.fill();
  g.lineCap = 'round';
  if (mode === 'sleep') {
    g.strokeStyle = '#9DB4E0'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(-26, -72); g.lineTo(-10, -72); g.moveTo(10, -72); g.lineTo(26, -72); g.stroke();
    g.fillStyle = '#1F2F5C'; g.font = '700 30px Lexend, system-ui'; g.textAlign = 'center';
    g.fillText('Z', 70, -120 - (t * 20 % 24)); g.fillText('z', 95, -150 - (t * 14 % 20));
  } else if (mode === 'frozen') {
    g.strokeStyle = '#FFFFFF'; g.lineWidth = 5;
    for (const sx of [-18, 18]) { g.beginPath(); g.moveTo(sx - 8, -80); g.lineTo(sx + 8, -64); g.moveTo(sx + 8, -80); g.lineTo(sx - 8, -64); g.stroke(); }
    g.font = `26px ${EMOJI}`; g.textAlign = 'center';
    for (let i = 0; i < 3; i++) g.fillText('⭐', Math.cos(t * 5 + i * 2.1) * 60, -150 + Math.sin(t * 5 + i * 2.1) * 10);
  } else if (mode === 'sad') {
    g.strokeStyle = '#9DB4E0'; g.lineWidth = 5;
    g.beginPath(); g.arc(-18, -66, 9, Math.PI * 1.1, Math.PI * 1.9); g.arc(18, -66, 9, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
  } else {
    const glow = mode === 'chase' || mode === 'charge';
    if (glow) { g.shadowColor = '#FF6B5E'; g.shadowBlur = 18; }
    g.fillStyle = glow ? '#FF6B5E' : '#9DB4E0';
    g.beginPath(); g.arc(-18 + 4, -74, 10, 0, 7); g.arc(18 + 4, -74, 10, 0, 7); g.fill();
    g.shadowBlur = 0;
    g.strokeStyle = '#FFFFFF'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(-32, -92); g.lineTo(-8, -85); g.moveTo(32, -92); g.lineTo(8, -85); g.stroke();
    g.beginPath();
    if (mode === 'dance') g.arc(0, -58, 10, 0.1 * Math.PI, 0.9 * Math.PI);
    else { g.moveTo(-12, -52); g.lineTo(12, -52); }
    g.stroke();
    if (mode === 'dance') { g.font = `32px ${EMOJI}`; g.textAlign = 'center'; g.fillText('🎵', -95, -120 + Math.sin(t * 6) * 12); g.fillText('🎶', 95, -100 + Math.cos(t * 6) * 12); }
  }
  if (mode === 'charge' || mode === 'fire') {
    const c = mode === 'charge' ? 0.5 + Math.sin(t * 10) * 0.5 : 1;
    g.fillStyle = `rgba(232,72,59,${0.3 + c * 0.5})`; g.beginPath(); g.arc(0, -144, 16 + c * 22, 0, 7); g.fill();
  }
  g.restore();
  // label
  g.save();
  g.font = '700 18px Lexend, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const label = 'Teacher Bot', w = g.measureText(label).width + 20;
  g.fillStyle = '#1F2F5C'; roundRect(g, x - w / 2, y + R * 1.42, w, 28, 14); g.fill();
  g.fillStyle = '#F7F4EE'; g.fillText(label, x, y + R * 1.42 + 14.5);
  g.restore();
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
