// Battle drawing on a <canvas>, used by the tablets and the teacher panel.
// It draws what the server says; the only input is the aim (drag and let go).

import { WORLD, castleZones, launchPoint, simulate, clampAim, MIN_POWER, BALL_R } from './physics.js';

const COLORS = {
  team: { flag: '#2f80ed', roof: '#1c5fbf', label: 'TEAM' },
  teacher: { flag: '#eb5757', roof: '#b83232', label: 'TEACHER' },
};
const MAX_PULL = 200; // world units of drag for full power

export class BattleView {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.castles = { team: 100, teacher: 100, max: 100 };
    this.scale = 1;
    this.ball = null;        // [x, y] while flying
    this.trail = [];
    this.effects = [];       // explosions and floating texts
    this.aim = null;         // { side, onFire, drag }
    this.shake = 0;
    this.lastHit = { team: 0, teacher: 0 }; // time of last hit, for a flash
    this.resize();
    // Also fires when a hidden screen with the canvas becomes visible.
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.bindPointer();
    const loop = () => {
      this.draw();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  resize() {
    const dpr = window.devicePixelRatio || 1;
    const w = this.canvas.clientWidth;
    if (!w) return;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round((w * WORLD.h * dpr) / WORLD.w);
    this.scale = this.canvas.width / WORLD.w;
  }

  setCastles(c) {
    if (c) this.castles = c;
  }

  /** Let the player aim. side: 'team' | 'teacher'. onFire({angle, power}). null to stop. */
  setAim(side, onFire) {
    if (!side) {
      this.aim = null;
      return;
    }
    if (this.aim && this.aim.side === side) {
      this.aim.onFire = onFire;
      return;
    }
    this.aim = { side, onFire, drag: null };
  }

  // ── Aim with drag (pointer events work with touch, pen and mouse) ──

  toWorld(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * WORLD.w, y: ((e.clientY - r.top) / r.height) * WORLD.h };
  }

  bindPointer() {
    const c = this.canvas;
    c.style.touchAction = 'none';
    c.addEventListener('pointerdown', (e) => {
      if (!this.aim || this.ball) return;
      c.setPointerCapture(e.pointerId);
      const p = this.toWorld(e);
      this.aim.drag = { start: p, cur: p };
    });
    c.addEventListener('pointermove', (e) => {
      if (this.aim?.drag) this.aim.drag.cur = this.toWorld(e);
    });
    const end = (e, cancel) => {
      const a = this.aim;
      if (!a?.drag) return;
      const shot = this.dragAim();
      a.drag = null;
      if (!cancel && shot) a.onFire(shot);
    };
    c.addEventListener('pointerup', (e) => end(e, false));
    c.addEventListener('pointercancel', (e) => end(e, true));
  }

  /** Angle and power from the current drag: pull back like a slingshot. */
  dragAim() {
    const d = this.aim?.drag;
    if (!d) return null;
    const dir = this.aim.side === 'team' ? 1 : -1;
    const px = (d.start.x - d.cur.x) * dir; // pulling backwards = forward throw
    const py = d.cur.y - d.start.y;         // pulling down = upward throw
    const len = Math.hypot(px, py);
    if (len < 15) return null;
    const angle = (Math.atan2(py, px) * 180) / Math.PI;
    return clampAim(angle, Math.max(MIN_POWER, Math.min(1, len / MAX_PULL)));
  }

  // ── Shots ──

  /** Animate a throw sent by the server. Returns a promise that ends when it lands. */
  playShot(shot, sounds) {
    return new Promise((resolve) => {
      const pts = shot.points;
      const t0 = performance.now();
      const total = Math.max(1, shot.durationMs);
      this.trail = [];
      sounds?.('throw');
      const step = (now) => {
        const k = Math.min(1, (now - t0) / total);
        const i = Math.min(pts.length - 1, Math.floor(k * (pts.length - 1)));
        this.ball = pts[i];
        if (i % 2 === 0) this.trail.push(pts[i]);
        if (k < 1) return requestAnimationFrame(step);
        this.ball = null;
        const [x, y] = pts[pts.length - 1];
        if (shot.hit) {
          const target = shot.side === 'team' ? 'teacher' : 'team';
          this.lastHit[target] = performance.now();
          this.shake = 14;
          this.effects.push({ kind: 'boom', x, y, t: performance.now() });
          this.effects.push({ kind: 'text', x, y: y - 30, text: `-${shot.damage} ${shot.hit.toUpperCase()}!`, t: performance.now() });
          sounds?.('hit');
        } else {
          this.effects.push({ kind: 'dust', x, y, t: performance.now() });
          this.effects.push({ kind: 'text', x, y: y - 30, text: 'Miss!', t: performance.now() });
          sounds?.('miss');
        }
        setTimeout(() => (this.trail = []), 700);
        resolve();
      };
      requestAnimationFrame(step);
    });
  }

  // ── Drawing ──

  draw() {
    const { ctx } = this;
    const s = this.scale;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    let sx = 0;
    if (this.shake > 0) {
      sx = (Math.random() - 0.5) * this.shake;
      this.shake *= 0.85;
      if (this.shake < 0.5) this.shake = 0;
    }
    ctx.setTransform(s, 0, 0, s, sx * s, 0);

    this.drawSky();
    this.drawCastle('team');
    this.drawCastle('teacher');
    this.drawCatapult('team');
    this.drawCatapult('teacher');
    this.drawAim();
    this.drawTrail();
    if (this.ball) this.drawBall(this.ball[0], this.ball[1]);
    this.drawEffects();
    this.drawBars();
  }

  drawSky() {
    const { ctx } = this;
    const g = ctx.createLinearGradient(0, 0, 0, WORLD.ground);
    g.addColorStop(0, '#7ec8f2');
    g.addColorStop(1, '#d4f0ff');
    ctx.fillStyle = g;
    ctx.fillRect(-20, 0, WORLD.w + 40, WORLD.ground);
    ctx.fillStyle = '#ffe066';
    ctx.beginPath();
    ctx.arc(500, 70, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    for (const [x, y, r] of [[180, 90, 22], [205, 80, 28], [235, 92, 20], [690, 120, 20], [715, 110, 26], [742, 122, 18]]) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Hills
    ctx.fillStyle = '#9ad97a';
    ctx.beginPath();
    ctx.ellipse(500, WORLD.ground + 10, 260, 70, 0, Math.PI, 0);
    ctx.fill();
    // Ground
    ctx.fillStyle = '#6cc04a';
    ctx.fillRect(-20, WORLD.ground, WORLD.w + 40, 12);
    ctx.fillStyle = '#a8794e';
    ctx.fillRect(-20, WORLD.ground + 12, WORLD.w + 40, WORLD.h - WORLD.ground);
  }

  drawCastle(side) {
    const { ctx } = this;
    const zones = castleZones(side);
    const hp = this.castles[side] / this.castles.max;
    const flash = performance.now() - this.lastHit[side] < 220;
    const stone = flash ? '#ffffff' : hp > 0 ? '#c9c3b6' : '#8d877c';
    const dark = '#9a9385';
    const fallen = hp <= 0;
    for (const z of zones) {
      let { x, y, w, h } = z;
      if (fallen && z.zone !== 'base') {
        // A fallen castle: the top parts drop down and tilt.
        y = WORLD.ground - 40 - (z.zone === 'tower' ? 20 : 0);
        h = 30;
      }
      ctx.fillStyle = stone;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = dark;
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, w, h);
      // bricks
      ctx.beginPath();
      for (let by = y + 14; by < y + h; by += 14) {
        ctx.moveTo(x, by);
        ctx.lineTo(x + w, by);
      }
      ctx.stroke();
      if (!fallen) {
        // battlements
        ctx.fillStyle = stone;
        for (let bx = x; bx < x + w - 4; bx += 16) ctx.fillRect(bx, y - 10, 10, 10);
      }
    }
    const tower = zones[0];
    if (!fallen) {
      // window, roof and flag
      ctx.fillStyle = '#3b3a36';
      ctx.fillRect(tower.x + tower.w / 2 - 7, tower.y + 22, 14, 22);
      ctx.fillStyle = COLORS[side].roof;
      ctx.beginPath();
      ctx.moveTo(tower.x - 6, tower.y - 10);
      ctx.lineTo(tower.x + tower.w / 2, tower.y - 52);
      ctx.lineTo(tower.x + tower.w + 6, tower.y - 10);
      ctx.fill();
      const fx = tower.x + tower.w / 2;
      ctx.strokeStyle = '#555';
      ctx.beginPath();
      ctx.moveTo(fx, tower.y - 52);
      ctx.lineTo(fx, tower.y - 80);
      ctx.stroke();
      ctx.fillStyle = COLORS[side].flag;
      const wave = Math.sin(performance.now() / 250) * 3;
      const d = side === 'team' ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(fx, tower.y - 80);
      ctx.lineTo(fx + 26 * d, tower.y - 73 + wave);
      ctx.lineTo(fx, tower.y - 64);
      ctx.fill();
    }
    // cracks when damaged
    ctx.strokeStyle = '#4a463f';
    ctx.lineWidth = 2.5;
    const wall = zones[1];
    if (hp < 0.7 && !fallen) this.crack(wall.x + wall.w * 0.3, wall.y + 6, 1);
    if (hp < 0.4 && !fallen) this.crack(tower.x + tower.w * 0.6, tower.y + 50, -1);
    // gate
    const base = zones[2];
    ctx.fillStyle = '#6b4a2b';
    ctx.beginPath();
    ctx.arc(base.x + base.w / 2, base.y + base.h, 18, Math.PI, 0);
    ctx.fill();
  }

  crack(x, y, d) {
    const { ctx } = this;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 8 * d, y + 12);
    ctx.lineTo(x + 2 * d, y + 22);
    ctx.lineTo(x + 12 * d, y + 34);
    ctx.stroke();
  }

  drawCatapult(side) {
    const { ctx } = this;
    const p = launchPoint(side);
    const d = side === 'team' ? 1 : -1;
    ctx.fillStyle = '#7a5230';
    ctx.fillRect(p.x - 24, WORLD.ground - 14, 48, 10);
    ctx.fillStyle = '#4b3420';
    for (const wx of [p.x - 16, p.x + 16]) {
      ctx.beginPath();
      ctx.arc(wx, WORLD.ground - 4, 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#7a5230';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p.x + 10 * d, WORLD.ground - 12);
    ctx.lineTo(p.x, p.y + 6);
    ctx.stroke();
    ctx.lineCap = 'butt';
    if (this.aim?.side === side && !this.ball && !this.aim.drag) {
      // A pulsing ball shows it is this side's turn.
      const r = BALL_R + Math.sin(performance.now() / 180) * 2;
      this.drawBall(p.x, p.y, r);
    }
  }

  drawAim() {
    const a = this.aim;
    if (!a?.drag) return;
    const shot = this.dragAim();
    const { ctx } = this;
    const p = launchPoint(a.side);
    if (!shot) return;
    // Pulled-back ball and rubber band
    const dir = a.side === 'team' ? 1 : -1;
    const rad = (shot.angle * Math.PI) / 180;
    const pull = shot.power * 60;
    const bx = p.x - Math.cos(rad) * pull * dir;
    const by = p.y + Math.sin(rad) * pull;
    ctx.strokeStyle = '#5a3d22';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(bx, by);
    ctx.stroke();
    this.drawBall(bx, by);
    // Only the start of the path is shown: kids still have to guess the end.
    const sim = simulate(a.side, shot.angle, shot.power, 0.45);
    ctx.fillStyle = 'rgba(255,255,255,.95)';
    sim.points.forEach(([x, y], i) => {
      if (i % 3) return;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
    });
    // Power meter
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.fillRect(p.x - 40, p.y + 62, 80, 10);
    ctx.fillStyle = shot.power > 0.8 ? '#eb5757' : shot.power > 0.5 ? '#f2c94c' : '#27ae60';
    ctx.fillRect(p.x - 40, p.y + 62, 80 * shot.power, 10);
  }

  drawTrail() {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(255,255,255,.6)';
    for (const [x, y] of this.trail) {
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawBall(x, y, r = BALL_R) {
    const { ctx } = this;
    ctx.fillStyle = '#3d3d3d';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.45)';
    ctx.beginPath();
    ctx.arc(x - r / 3, y - r / 3, r / 3, 0, Math.PI * 2);
    ctx.fill();
  }

  drawEffects() {
    const { ctx } = this;
    const now = performance.now();
    this.effects = this.effects.filter((e) => now - e.t < 1400);
    for (const e of this.effects) {
      const k = (now - e.t) / 1400;
      if (e.kind === 'boom') {
        ctx.fillStyle = `rgba(255,170,40,${1 - k})`;
        ctx.beginPath();
        ctx.arc(e.x, e.y, 20 + k * 60, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(255,240,120,${1 - k})`;
        ctx.beginPath();
        ctx.arc(e.x, e.y, 10 + k * 30, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.kind === 'dust') {
        ctx.fillStyle = `rgba(150,110,70,${0.8 - k * 0.8})`;
        ctx.beginPath();
        ctx.ellipse(e.x, e.y + 6, 20 + k * 40, 8 + k * 10, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.kind === 'text') {
        ctx.font = 'bold 30px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 6;
        ctx.strokeStyle = `rgba(0,0,0,${1 - k})`;
        ctx.fillStyle = `rgba(255,255,255,${1 - k})`;
        const y = e.y - k * 50;
        ctx.strokeText(e.text, e.x, y);
        ctx.fillText(e.text, e.x, y);
      }
    }
  }

  drawBars() {
    const { ctx } = this;
    for (const side of ['team', 'teacher']) {
      const hp = Math.max(0, this.castles[side]);
      const k = hp / this.castles.max;
      const w = 230;
      const x = side === 'team' ? 20 : WORLD.w - 20 - w;
      const y = 18;
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      roundRect(ctx, x - 4, y - 4, w + 8, 44, 12);
      ctx.fill();
      ctx.fillStyle = '#eee';
      roundRect(ctx, x, y + 14, w, 18, 8);
      ctx.fill();
      ctx.fillStyle = k > 0.5 ? '#27ae60' : k > 0.25 ? '#f2994a' : '#eb5757';
      if (k > 0) {
        roundRect(ctx, x, y + 14, Math.max(16, w * k), 18, 8);
        ctx.fill();
      }
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.textAlign = side === 'team' ? 'left' : 'right';
      ctx.fillText(`${COLORS[side].label}  ${hp}`, side === 'team' ? x + 4 : x + w - 4, y + 9);
    }
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
