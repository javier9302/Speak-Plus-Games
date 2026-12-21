// Bot Chase: drawing only (the rules run on the server, in minigames/robot-run.js).
//
// Client interface of a mini-game (public/minigames/<id>.js):
//   createView(canvas, { avatars }) → { snapshot(s), fx(f), destroy() }
//       draws the server's snapshot() on the projector, ~60 fps, smoothing the moves
//   drawMini(canvas, view, me)  the tablet's little map during an event (optional)
//   labels                      words the pages show for this mini-game

import { avatarById } from '../shared/avatars.js';
import { createFx, lightning, grabArm } from './fx.js';

export const labels = {
  intro: 'Answer right to fill your battery and run from the robot!',
  eventWarn: 'LASER! Run to the safe zone!',
  eventSafe: 'You\'re safe!',
  eventMove: 'Move to the green circle!'
};

const ease = (a, b, k) => a + (b - a) * k;
const lerpAngle = (a, b, k) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; };

export function createView(canvas) {
  const g = canvas.getContext('2d');
  let snap = null;
  const kids = new Map();             // id → drawn state (smoothed)
  const bot = { x: 0, y: 0, a: Math.PI, init: false };
  const effects = [];                 // { kind, x, y, born, text, id }
  let flash = null;                   // laser beam { born, zone }
  const P = createFx();               // particles and screen shake (looks only)
  let grab = null;                    // the robot's grab after a catch (drawn where it was)
  let nextDust = 0, nextConfetti = 0;
  let scale = 1, ox = 0, oy = 0, last = performance.now(), raf = 0;
  const deco = [];
  for (let i = 0; i < 40; i++) deco.push({ x: Math.random(), y: Math.random(), r: 3 + Math.random() * 5, c: ['#FFF7AE', '#FFD6E0', '#FFFFFF', '#C7F0BD'][i % 4] });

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
      if (!d) kids.set(k.id, { ...k, dx: k.x, dy: k.y, da: k.a, bob: Math.random() * 6 });
      else Object.assign(d, k);
    }
    for (const id of kids.keys()) if (!seen.has(id)) kids.delete(id);
    if (!bot.init) { bot.x = s.bot.x; bot.y = s.bot.y; bot.init = true; }
    // The robot teleports back to its side after a catch: don't slide across the arena.
    if (Math.hypot(s.bot.x - bot.x, s.bot.y - bot.y) > 250) { bot.x = s.bot.x; bot.y = s.bot.y; }
  }

  function fx(f) {
    const now = performance.now();
    if (f.kind === 'catch') {
      effects.push({ kind: 'catch', x: f.x, y: f.y, born: now, life: 2400 });
      // The robot reaches out from where it is now (the server already sent it back to its side).
      grab = { born: now, fx: bot.x, fy: bot.y, fa: bot.a, kx: f.x, ky: f.y, id: f.id, sparked: false, poofed: false };
      const k = kids.get(f.id); if (k) k.spinUntil = now + 1100;
    } else if (f.kind === 'dodge') {
      const k = kids.get(f.id);
      if (k) { effects.push({ kind: 'text', text: 'Whoosh!', id: f.id, born: now, life: 900 }); P.burst(k.dx, k.dy + 10, { kind: 'dust', n: 10, speed: 120, size: 10, life: 0.6 }); }
    } else if (f.kind === 'results') {
      for (const id of f.boost) { effects.push({ kind: 'text', text: '⚡ Zoom!', id, born: now, life: 1600, color: '#1B7F4B' }); const k = kids.get(id); if (k) P.burst(k.dx, k.dy, { kind: 'star', n: 10, speed: 200, size: 9, life: 0.8 }); }
      for (const id of f.stuck) { effects.push({ kind: 'text', text: '💤', id, born: now, life: 1600 }); const k = kids.get(id); if (k) P.burst(k.dx, k.dy + 14, { kind: 'dust', n: 8, speed: 90, size: 9, colors: ['#9C7A55'], life: 0.7 }); }
    } else if (f.kind === 'laser-fire') {
      flash = { born: now, zone: snap?.zone, hit: new Set(f.hit) };
      P.shake(f.hit.length ? 12 : 6, 500);
      for (const id of f.hit) { const k = kids.get(id); if (k) P.burst(k.dx, k.dy, { kind: 'spark', n: 22, speed: 320, size: 6, life: 0.7 }); }
    } else if (f.kind === 'wake') { P.burst(bot.x, bot.y - (snap?.botR || 36) * 1.55, { kind: 'spark', n: 14, speed: 180, size: 5 }); P.shake(4, 250); }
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
    scale = Math.min(cw / W, ch / H);
    ox = (cw - W * scale) / 2; oy = (ch - H * scale) / 2;
    const sh = P.offset(now);
    g.setTransform(scale, 0, 0, scale, ox + sh.x * scale, oy + sh.y * scale);
    const t = now / 1000;
    const k = 1 - Math.exp(-dt * 12);

    // Field
    g.fillStyle = '#BFE3A5';
    roundRect(g, 0, 0, W, H, 28); g.fill();
    g.save(); roundRect(g, 0, 0, W, H, 28); g.clip();
    g.fillStyle = '#B2DA96';
    for (let x = 0; x < W; x += 80) for (let y = 0; y < H; y += 80) if (((x + y) / 80) % 2 === 0) g.fillRect(x, y, 80, 80);
    for (const d of deco) { g.fillStyle = d.c; g.beginPath(); g.arc(d.x * W, d.y * H, d.r, 0, 7); g.fill(); }
    g.restore();
    g.lineWidth = 10; g.strokeStyle = '#6FAF5B';
    roundRect(g, 5, 5, W - 10, H - 10, 24); g.stroke();

    // Safe zone
    if (snap.zone) {
      const z = snap.zone;
      const pulse = 1 + Math.sin(t * 6) * 0.03;
      g.save();
      g.fillStyle = 'rgba(46,158,91,.35)';
      g.beginPath(); g.arc(z.x, z.y, z.r * pulse, 0, 7); g.fill();
      g.setLineDash([18, 12]); g.lineDashOffset = -t * 40;
      g.lineWidth = 8; g.strokeStyle = '#FFFFFF';
      g.stroke();
      g.restore();
      g.font = '700 30px Lexend, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = 'rgba(255,255,255,.9)';
      g.fillText('⭐ SAFE ⭐', z.x, z.y - z.r + 34);
    }

    // Robot (smoothed)
    const sb = snap.bot;
    const px = bot.x, py = bot.y;
    bot.x = ease(bot.x, sb.x, k); bot.y = ease(bot.y, sb.y, k); bot.a = lerpAngle(bot.a, sb.a, k);
    const botMoving = Math.hypot(bot.x - px, bot.y - py) / Math.max(dt, 0.001) > 15;
    // Dust from the treads while it stomps after someone.
    if (sb.mode === 'chase' && botMoving && now > nextDust) {
      nextDust = now + 140;
      P.burst(bot.x - Math.cos(bot.a) * snap.botR, bot.y + snap.botR * 0.8, { kind: 'dust', n: 3, speed: 60, size: 10, life: 0.7 });
    }
    // Charging the laser: energy pulled into the antenna.
    if (sb.mode === 'charge') P.charge(bot.x, bot.y - snap.botR * 1.55, 140);

    // Avatars, back to front
    const list = [...kids.values()].sort((a, b) => a.dy - b.dy);
    for (const d of list) {
      const ox0 = d.dx, oy0 = d.dy;
      d.dx = ease(d.dx, d.x, k); d.dy = ease(d.dy, d.y, k); d.da = lerpAngle(d.da, d.a, k);
      d.vx = (d.dx - ox0) / Math.max(dt, 0.001); d.vy = (d.dy - oy0) / Math.max(dt, 0.001);
      if (d.boost && d.on) P.trail(d.dx - Math.cos(d.da) * 20, d.dy - Math.sin(d.da) * 20, 'sparkle');
      if (d.stuck && d.on && Math.random() < dt * 4) P.burst(d.dx, d.dy + 16, { kind: 'dust', n: 2, speed: 50, size: 7, colors: ['#9C7A55'], life: 0.5 });
    }
    // The end: confetti when the class wins.
    if (snap.ended === 'won' && now > nextConfetti) { nextConfetti = now + 260; P.burst(60 + Math.random() * (W - 120), -10, { kind: 'confetti', n: 14, speed: 160, size: 12, life: 2.2, gravity: 220 }); }
    if (snap.ended === 'lost' && Math.random() < dt * 3) P.burst(bot.x, bot.y - snap.botR, { kind: 'sparkle', n: 3, speed: 120, size: 8, life: 0.8 });
    // On a small arena (the split question layout) draw avatars bigger than their real size.
    const cssScale = scale / Math.min(2, window.devicePixelRatio || 1);
    const big = Math.max(1, Math.min(1.5, 0.95 / cssScale));
    // During a grab the robot is drawn where it caught the child; it reappears (puff!) on its side after.
    const ga = grab ? (now - grab.born) / 1000 : 0;
    if (grab && ga > 1.15) grab = null;
    const drawBotNow = () => {
      if (grab && ga < 0.85) return drawGrab();
      if (grab && !grab.poofed) { grab.poofed = true; for (const [x, y] of [[grab.fx, grab.fy], [bot.x, bot.y]]) P.burst(x, y, { kind: 'smoke', n: 14, speed: 140, size: 22, life: 0.8 }); }
      g.save();
      if (grab) g.globalAlpha = Math.min(1, (ga - 0.85) / 0.3);
      drawRobot(g, bot.x, bot.y, bot.a, sb.mode, snap.botR * big * (sb.mode === 'dance' ? 2 : 1), t, snap.laser, botMoving);
      g.restore();
    };
    function drawGrab() {
      const kid = kids.get(grab.id);
      const tx = kid ? kid.dx : grab.kx, ty = kid ? kid.dy : grab.ky;
      const a = Math.atan2(ty - grab.fy, tx - grab.fx);
      drawRobot(g, grab.fx, grab.fy, a, 'chase', snap.botR * big, t, null, false);
      const reach = ga < 0.3 ? 1 - (1 - ga / 0.3) ** 3 : ga < 0.55 ? 1 : Math.max(0, 1 - (ga - 0.55) / 0.3);
      const sx = grab.fx + Math.cos(a) * snap.botR * big * 0.8, sy = grab.fy - snap.botR * big * 0.1 + Math.sin(a) * snap.botR * big * 0.8;
      grabArm(g, sx, sy, tx, ty, reach, t);
      if (reach > 0.85) lightning(g, sx + (tx - sx) * reach, sy + (ty - sy) * reach, tx + Math.sin(t * 30) * 10, ty - 10, t, { width: 4 });
      if (!grab.sparked && ga >= 0.3) { grab.sparked = true; P.burst(tx, ty, { kind: 'spark', n: 26, speed: 340, size: 7 }); P.shake(14, 450); }
    }
    let botDrawn = false;
    for (const d of list) {
      if (!botDrawn && d.dy > bot.y) { drawBotNow(); botDrawn = true; }
      drawKid(g, d, snap.kidR * big, t, snap);
    }
    if (!botDrawn) drawBotNow();

    // Laser beam: everything red except the safe zone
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
        // Sweeping beams from the robot's antenna.
        const hx = bot.x, hy = bot.y - snap.botR * 1.55;
        for (let b = 0; b < 3; b++) {
          const ang = -Math.PI / 2 + (b - 1) * 1.1 + Math.sin(age * 5 + b) * 0.9;
          g.strokeStyle = `rgba(255,120,110,${a * 0.8})`; g.lineWidth = 18; g.lineCap = 'round';
          g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx + Math.cos(ang) * 1400, hy + Math.sin(ang) * 1400); g.stroke();
          g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = 6;
          g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx + Math.cos(ang) * 1400, hy + Math.sin(ang) * 1400); g.stroke();
        }
        g.restore();
      }
    }

    // Particles above everything on the field.
    P.update(dt);
    P.draw(g);

    // Effects
    for (let i = effects.length - 1; i >= 0; i--) {
      const e = effects[i];
      const age = now - e.born;
      if (age > e.life) { effects.splice(i, 1); continue; }
      const p = age / e.life;
      if (e.kind === 'catch') {
        const bx = e.x, by = e.y - 70 - p * 20;
        g.save(); g.globalAlpha = p > 0.8 ? (1 - p) * 5 : 1;
        g.fillStyle = '#FFFFFF'; g.strokeStyle = '#1F2F5C'; g.lineWidth = 4;
        roundRect(g, bx - 90, by - 34, 180, 64, 22); g.fill(); g.stroke();
        g.fillStyle = '#E8483B'; g.font = '700 34px Lexend, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('Oh no!', bx, by - 2);
        for (let s = 0; s < 8; s++) {
          const ang = s / 8 * Math.PI * 2 + p * 3, r = 40 + p * 90;
          g.font = '28px system-ui'; g.fillText('⭐', e.x + Math.cos(ang) * r, e.y + Math.sin(ang) * r);
        }
        g.restore();
      } else if (e.kind === 'text') {
        const d = kids.get(e.id);
        if (!d) continue;
        g.save(); g.globalAlpha = 1 - p;
        g.font = '700 26px Lexend, system-ui, sans-serif'; g.textAlign = 'center';
        g.lineWidth = 6; g.strokeStyle = '#FFFFFF'; g.strokeText(e.text, d.dx, d.dy - 52 - p * 40);
        g.fillStyle = e.color || '#1F2F5C'; g.fillText(e.text, d.dx, d.dy - 52 - p * 40);
        g.restore();
      }
    }
  }
  raf = requestAnimationFrame(draw);

  return { snapshot, fx, destroy() { cancelAnimationFrame(raf); ro.disconnect(); } };
}

function drawKid(g, d, R, t, snap) {
  const av = avatarById(d.avatar) || { emoji: '🙂', color: '#DDD' };
  let x = d.dx, y = d.dy;
  if (d.stuck) x += Math.sin(t * 30) * 2;
  if (snap.ended === 'won') y -= Math.abs(Math.sin(t * 6 + d.bob)) * 18;
  // Running: a little hop, squash and stretch, and a lean the way they go.
  const speed = Math.hypot(d.vx || 0, d.vy || 0);
  const run = d.on && !d.stuck ? Math.min(1, speed / 120) : 0;
  const hop = Math.abs(Math.sin(t * 13 + d.bob));
  y -= hop * 5 * run;
  g.save();
  if (!d.on) g.globalAlpha = 0.35;
  const now = performance.now();
  const spin = d.spinUntil > now ? (d.spinUntil - now) / 1100 * Math.PI * 4 : 0;
  const lean = Math.max(-0.25, Math.min(0.25, (d.vx || 0) / 700));
  const sq = 1 + (hop - 0.5) * 0.12 * run;
  g.translate(x, y); g.rotate(lean + spin); g.scale(1 / sq, sq); g.translate(-x, -y);
  // shadow
  g.fillStyle = 'rgba(0,0,0,.15)';
  g.beginPath(); g.ellipse(x, d.dy + R * 0.85, R * 0.9, R * 0.35, 0, 0, 7); g.fill();
  // boost trail
  if (d.boost) {
    for (let i = 1; i <= 3; i++) {
      g.fillStyle = `rgba(255,255,255,${0.5 - i * 0.13})`;
      g.beginPath(); g.arc(x - Math.cos(d.da) * i * 16, y - Math.sin(d.da) * i * 16, R * (1 - i * 0.15), 0, 7); g.fill();
    }
  }
  if (d.stuck) { g.fillStyle = 'rgba(120,85,50,.55)'; g.beginPath(); g.ellipse(x, d.dy + R * 0.7, R * 1.4, R * 0.5, 0, 0, 7); g.fill(); }
  // body
  g.fillStyle = d.zapped ? '#555' : av.color;
  g.strokeStyle = d.safe === false ? '#E8483B' : '#1F2F5C';
  g.lineWidth = d.safe === false ? 5 : 3;
  g.beginPath(); g.arc(x, y, R, 0, 7); g.fill(); g.stroke();
  if (d.shield) { g.strokeStyle = `rgba(157,180,224,${0.5 + Math.sin(t * 8) * 0.3})`; g.lineWidth = 4; g.beginPath(); g.arc(x, y, R + 7, 0, 7); g.stroke(); }
  g.font = `${Math.round(R * 1.25)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",system-ui`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(av.emoji, x, y + 2);
  if (d.zapped) { g.font = '26px system-ui'; g.fillText('⚡', x + R * 0.8, y - R * 0.8); }
  if (!d.on) { g.font = '700 18px Lexend, system-ui'; g.fillStyle = '#1F2F5C'; g.fillText('zzz', x + R, y - R); }
  // battery (fuel)
  if (snap.laser === null || snap.laser === undefined) {
    const bw = 30, bh = 12, bx = x - bw / 2, by = y - R - 20;
    g.fillStyle = '#FFFFFF'; g.strokeStyle = '#1F2F5C'; g.lineWidth = 2;
    roundRect(g, bx, by, bw, bh, 3); g.fill(); g.stroke();
    g.fillStyle = '#1F2F5C'; g.fillRect(bx + bw, by + 3, 3, bh - 6);
    const f = Math.max(0, Math.min(1, d.fuel));
    g.fillStyle = f > 0.5 ? '#2E9E5B' : f > 0.2 ? '#F2B705' : '#E8483B';
    if (f < 0.2 && Math.sin(t * 10) < 0) g.fillStyle = '#FFFFFF';
    g.fillRect(bx + 2, by + 2, (bw - 4) * Math.max(0.08, f), bh - 4);
  }
  // name
  const fs = Math.round(R * 0.66);
  g.font = `700 ${fs}px Lexend, system-ui, sans-serif`;
  const w = g.measureText(d.name).width + fs;
  g.fillStyle = 'rgba(255,255,255,.92)';
  roundRect(g, x - w / 2, y + R + 4, w, fs * 1.45, fs * 0.72); g.fill();
  g.fillStyle = '#1F2F5C'; g.textBaseline = 'middle';
  g.fillText(d.name, x, y + R + 4 + fs * 0.75);
  g.restore();
}

function drawRobot(g, x, y, a, mode, R, t, laser, moving = true) {
  g.save();
  let bob = 0, rot = 0, sq = 1;
  if (mode === 'dance') { bob = -Math.abs(Math.sin(t * 7)) * 22; rot = Math.sin(t * 7) * 0.35; sq = 1 + Math.sin(t * 14) * 0.06; }
  if (mode === 'chase' && moving) { bob = -Math.abs(Math.sin(t * 9)) * 6; rot = Math.cos(a) * 0.08 + Math.sin(t * 9) * 0.03; sq = 1 + Math.sin(t * 18) * 0.05; }
  if (mode === 'charge') { rot = Math.sin(t * 40) * 0.02; sq = 1 + Math.sin(t * 25) * 0.03; }
  if (mode === 'sad') rot = 0.5;
  g.translate(x, y + bob);
  g.rotate(rot);
  g.scale(1 / sq, sq);
  // shadow
  g.fillStyle = 'rgba(0,0,0,.18)';
  g.beginPath(); g.ellipse(0, R * 1.05 - bob, R * 1.1, R * 0.35, 0, 0, 7); g.fill();
  // treads
  g.fillStyle = '#1F2F5C';
  roundRect(g, -R * 1.05, R * 0.55, R * 2.1, R * 0.45, 10); g.fill();
  g.fillStyle = '#9DB4E0';
  for (let i = -2; i <= 2; i++) { g.beginPath(); g.arc(i * R * 0.38 + ((t * 30) % 8) * (mode === 'chase' ? 1 : 0), R * 0.77, 4, 0, 7); g.fill(); }
  // body
  g.fillStyle = '#C3CDDB'; g.strokeStyle = '#1F2F5C'; g.lineWidth = 4;
  roundRect(g, -R * 0.85, -R * 0.2, R * 1.7, R * 0.85, 12); g.fill(); g.stroke();
  g.fillStyle = '#E8483B'; g.beginPath(); g.arc(0, R * 0.22, R * 0.14, 0, 7); g.fill();
  // head
  g.fillStyle = '#D9E1EC';
  roundRect(g, -R * 0.75, -R * 1.15, R * 1.5, R * 1.0, 16); g.fill(); g.stroke();
  // antenna
  g.beginPath(); g.moveTo(0, -R * 1.15); g.lineTo(0, -R * 1.5); g.stroke();
  const on = Math.sin(t * (mode === 'chase' || mode === 'charge' ? 12 : 3)) > 0;
  g.fillStyle = on ? '#E8483B' : '#F7A59E';
  g.beginPath(); g.arc(0, -R * 1.55, 7, 0, 7); g.fill();
  // screen face
  g.fillStyle = '#1F2F5C';
  roundRect(g, -R * 0.6, -R * 1.02, R * 1.2, R * 0.72, 10); g.fill();
  const lx = Math.cos(a) * 5, ly = Math.sin(a) * 3;
  g.strokeStyle = '#FFFFFF'; g.fillStyle = mode === 'chase' || mode === 'charge' ? '#FF6B5E' : '#9DB4E0'; g.lineWidth = 4; g.lineCap = 'round';
  const ex = R * 0.27, ey = -R * 0.68;
  if (mode === 'sleep') {
    g.beginPath(); g.moveTo(-ex - 9, ey); g.lineTo(-ex + 9, ey); g.moveTo(ex - 9, ey); g.lineTo(ex + 9, ey); g.stroke();
    g.fillStyle = '#1F2F5C'; g.font = '700 22px Lexend, system-ui'; g.textAlign = 'center';
    g.fillText('Z', R * 0.9, -R * 1.3 - (t * 20 % 20)); g.fillText('z', R * 1.25, -R * 1.6 - (t * 14 % 16));
  } else if (mode === 'frozen') {
    for (const sx of [-ex, ex]) { g.beginPath(); g.moveTo(sx - 7, ey - 7); g.lineTo(sx + 7, ey + 7); g.moveTo(sx + 7, ey - 7); g.lineTo(sx - 7, ey + 7); g.stroke(); }
    g.font = '20px system-ui'; g.textAlign = 'center';
    for (let i = 0; i < 3; i++) g.fillText('⭐', Math.cos(t * 5 + i * 2.1) * R * 0.8, -R * 1.45 + Math.sin(t * 5 + i * 2.1) * 8);
  } else if (mode === 'sad') {
    g.beginPath(); g.arc(-ex, ey + 6, 8, Math.PI * 1.1, Math.PI * 1.9); g.arc(ex, ey + 6, 8, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
    g.fillStyle = '#9DB4E0'; g.beginPath(); g.arc(-ex, ey + 16 + (t * 30 % 14), 3.5, 0, 7); g.fill();
  } else {
    // angry-ish eyes that look where it goes
    g.beginPath(); g.arc(-ex + lx, ey + ly, 8, 0, 7); g.arc(ex + lx, ey + ly, 8, 0, 7); g.fill();
    g.beginPath(); g.moveTo(-ex - 11, ey - 14); g.lineTo(-ex + 7, ey - 9); g.moveTo(ex + 11, ey - 14); g.lineTo(ex - 7, ey - 9); g.stroke();
    if (mode === 'dance') { g.fillStyle = '#1F2F5C'; g.font = '26px system-ui'; g.textAlign = 'center'; g.fillText('🎵', -R * 1.3, -R * 1.2 + Math.sin(t * 6) * 10); g.fillText('🎶', R * 1.3, -R * 1.0 + Math.cos(t * 6) * 10); }
  }
  // mouth
  g.strokeStyle = '#FFFFFF'; g.lineWidth = 3;
  g.beginPath();
  if (mode === 'dance') g.arc(0, -R * 0.5, 9, 0.1 * Math.PI, 0.9 * Math.PI);
  else { g.moveTo(-10, -R * 0.42); g.lineTo(10, -R * 0.42); }
  g.stroke();
  // laser cannon charging
  if (mode === 'charge' || (mode === 'fire' && laser === 'result')) {
    const c = mode === 'charge' ? (0.5 + Math.sin(t * 10) * 0.5) : 1;
    g.fillStyle = `rgba(232,72,59,${0.35 + c * 0.5})`;
    g.beginPath(); g.arc(0, -R * 1.55, 12 + c * 14, 0, 7); g.fill();
  }
  g.restore();
  // label
  g.save();
  g.font = '700 15px Lexend, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const label = 'Teacher Bot';
  const w = g.measureText(label).width + 16;
  g.fillStyle = '#1F2F5C';
  roundRect(g, x - w / 2, y + R + 12, w, 24, 12); g.fill();
  g.fillStyle = '#F7F4EE'; g.fillText(label, x, y + R + 24.5);
  g.restore();
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

/** The tablet's little map during the laser: safe zone(s) (with how many fit), walls, me (big), the others (dots). */
export function drawMini(canvas, view, me) {
  const g = canvas.getContext('2d');
  const r = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(r.width * dpr)) { canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr); }
  const m = view?.map;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, canvas.width, canvas.height);
  if (!m) return;
  const s = Math.min(canvas.width / m.w, canvas.height / m.h);
  g.setTransform(s, 0, 0, s, (canvas.width - m.w * s) / 2, (canvas.height - m.h * s) / 2);
  const t = performance.now() / 1000;
  const roomView = !!m.zones;                       // Robot Race's Laser Room
  g.fillStyle = roomView ? '#2B2550' : '#BFE3A5'; roundRect(g, 0, 0, m.w, m.h, 30); g.fill();
  g.lineWidth = 10; g.strokeStyle = roomView ? '#7A6CC2' : '#6FAF5B'; roundRect(g, 5, 5, m.w - 10, m.h - 10, 26); g.stroke();
  const zones = m.zones || (m.zone ? [{ ...m.zone, cap: null }] : []);
  const EM = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",system-ui';
  for (const z of zones) {
    const full = z.cap && z.count >= z.cap;
    g.fillStyle = z.over ? 'rgba(232,72,59,.55)' : full ? 'rgba(242,183,5,.45)' : 'rgba(46,158,91,.5)';
    g.beginPath(); g.arc(z.x, z.y, z.r, 0, 7); g.fill();
    g.lineWidth = 10; g.strokeStyle = '#FFFFFF'; g.setLineDash([24, 14]); g.stroke(); g.setLineDash([]);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (z.cap) {
      // How many fit: a big number, and a dot for each friend already inside.
      g.font = '700 64px Lexend, system-ui'; g.fillStyle = '#FFFFFF'; g.fillText(String(z.cap), z.x, z.y - 8);
      for (let i = 0; i < z.cap; i++) { g.fillStyle = i < z.count ? '#FFFFFF' : 'rgba(255,255,255,.3)'; g.beginPath(); g.arc(z.x - (z.cap - 1) * 11 + i * 22, z.y + 36, 8, 0, 7); g.fill(); }
    } else { g.font = `60px ${EM}`; g.fillText('⭐', z.x, z.y); }
  }
  for (const o of m.obstacles || []) { g.fillStyle = '#A9A3C9'; roundRect(g, o.x, o.y, o.w, o.h, 10); g.fill(); }
  g.fillStyle = roomView ? 'rgba(255,255,255,.45)' : 'rgba(31,47,92,.35)';
  for (const [x, y] of m.others) { g.beginPath(); g.arc(x, y, 14, 0, 7); g.fill(); }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (m.bot) { g.font = `64px ${EM}`; g.fillText('🤖', m.bot.x, m.bot.y); }
  const av = avatarById(me) || { emoji: '🙂', color: '#FFF' };
  // An arrow to the nearest zone that still has space, when I'm not safe.
  if (zones.length && !view.safe) {
    const open = zones.filter(z => !z.cap || z.count < z.cap);
    const pick = (open.length ? open : zones).reduce((b, z) => (Math.hypot(z.x - m.me.x, z.y - m.me.y) < Math.hypot(b.x - m.me.x, b.y - m.me.y) ? z : b));
    const dx = pick.x - m.me.x, dy = pick.y - m.me.y, d = Math.hypot(dx, dy) || 1;
    if (d > pick.r * 0.6) {
      const ax = m.me.x + dx / d * 80, ay = m.me.y + dy / d * 80;
      g.strokeStyle = '#E8483B'; g.lineWidth = 12; g.lineCap = 'round';
      g.beginPath(); g.moveTo(m.me.x + dx / d * 45, m.me.y + dy / d * 45); g.lineTo(ax, ay); g.stroke();
      const an = Math.atan2(dy, dx);
      g.fillStyle = '#E8483B'; g.beginPath();
      g.moveTo(ax + Math.cos(an) * 22, ay + Math.sin(an) * 22);
      g.lineTo(ax + Math.cos(an + 2.3) * 20, ay + Math.sin(an + 2.3) * 20);
      g.lineTo(ax + Math.cos(an - 2.3) * 20, ay + Math.sin(an - 2.3) * 20); g.fill();
    }
  }
  g.strokeStyle = view.safe ? '#2E9E5B' : '#E8483B'; g.lineWidth = 8;
  g.fillStyle = av.color;
  g.beginPath(); g.arc(m.me.x, m.me.y, 38 + Math.sin(t * 6) * 3, 0, 7); g.fill(); g.stroke();
  g.font = `50px ${EM}`;
  g.fillText(av.emoji, m.me.x, m.me.y + 3);
}
