// Battle drawing on a <canvas>, used by the tablets, the teacher panel and the projector.
// It draws what the server says; the only input is the aim (drag and let go).
// Effects (rocks, smoke, collapse, confetti) are only for show: they never change the game.

import { WORLD, castleZones, castleBlocks, launchPoint, simulate, clampAim, MIN_POWER, ROCKS, ZONE_LABELS, oscPower, targetPos, DT } from './physics.js';

const COLORS = {
  team: { flag: '#2f80ed', roof: '#1c5fbf', label: 'TEAM' },
  teacher: { flag: '#eb5757', roof: '#b83232', label: 'TEACHER' },
};
const MAX_PULL = 200;      // world units of drag for full power
const HOLES = 12;          // damage holes drawn when a castle is at 0 life
const FALL_MS = 1400;      // collapse animation
const GRAVITY_FX = 900;    // gravity for rocks and confetti (looks better than the real one)
const SIDES = ['team', 'teacher'];
// Outline of each rock: gold (big), silver (normal), bronze (small).
const ROCK_RIM = { gold: '#f2b705', silver: '#b8c2cf', bronze: '#c0743a', giant: '#b06cff' };
const SHIELD_RGB = '120,200,255';
const BIG_ZONES = new Set(['flag', 'window']);
const rockR = (rock) => (ROCKS[rock] || ROCKS.silver).r;

export class BattleView {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.castles = null;     // { team, teacher, max } from the server
    this.shown = null;       // life shown in the bars (slides towards the real value)
    this.fallAt = { team: null, teacher: null }; // time the castle started to fall
    this.scale = 1;
    this.ball = null;        // [x, y] while flying
    this.ballRock = 'silver';
    this.turn = null;        // { side, rock, guide, at, oscMs, deadline } whose catapult is loaded
    this.field = { wind: 0, target: null }; // this battle's wind and golden target
    this.defense = { shields: 0, wall: 0 };  // the team's shields and streak wall
    this.current = null;     // the shot in the air (with its block zone)
    this.cracks = 0;         // kids who blocked the rock in the air
    this.broken = false;     // the rock broke in the air
    this.blockTap = null;    // tablet: tapping the flying rock = Block
    this.clock = () => Date.now(); // server time (set by the page)
    this.effects = [];       // rings and floating texts
    this.particles = [];     // rocks, smoke, dirt, confetti
    this.aim = null;         // { side, onFire, drag }
    this.shake = 0;
    this.lastHit = { team: 0, teacher: 0 };
    this.holes = { team: makeHoles('team'), teacher: makeHoles('teacher') };
    this.sounds = null;
    this.resize();
    // Also fires when a hidden screen with the canvas becomes visible.
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.bindPointer();
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.update(dt);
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

  /** Sound player: (name) => void. Optional. */
  setSounds(fn) {
    this.sounds = fn;
  }

  /** New life values from the server. A castle that reaches 0 now falls with an animation. */
  setCastles(c) {
    if (!c) return;
    const first = !this.castles;
    for (const side of SIDES) {
      const was = this.castles ? this.castles[side] : null;
      if (c[side] > 0) this.fallAt[side] = null;
      else if (first || was <= 0) this.fallAt[side] ??= -1e9; // already down when the page opened
      else if (this.fallAt[side] == null) this.collapse(side);
    }
    if (first || c.max !== this.castles.max) this.shown = { team: c.team, teacher: c.teacher };
    this.castles = c;
  }

  collapse(side) {
    this.fallAt[side] = performance.now();
    this.shake = 26;
    this.sounds?.('collapse');
    const [tower, wall] = castleBlocks(side);
    for (let i = 0; i < 30; i++) {
      const z = i % 2 ? tower : wall;
      this.rock(z.x + Math.random() * z.w, z.y + Math.random() * z.h, (Math.random() - 0.5) * 300, -Math.random() * 300);
    }
    for (let i = 0; i < 14; i++) this.smoke(wall.x + Math.random() * wall.w, WORLD.ground - Math.random() * 60, 1.6);
  }

  /** Confetti over the winning side. */
  celebrate(side) {
    const cx = side === 'teacher' ? WORLD.w * 0.75 : WORLD.w * 0.25;
    const colors = ['#eb5757', '#f2c94c', '#27ae60', '#2f80ed', '#9b51e0', '#f2994a'];
    for (let i = 0; i < 160; i++) {
      this.particles.push({
        kind: 'confetti',
        x: cx + (Math.random() - 0.5) * 500,
        y: -20 - Math.random() * 300,
        vx: (Math.random() - 0.5) * 60,
        vy: 40 + Math.random() * 80,
        rot: Math.random() * 6,
        vr: (Math.random() - 0.5) * 10,
        size: 6 + Math.random() * 6,
        color: colors[i % colors.length],
        life: 6,
      });
    }
  }

  /** Whose turn it is (state.battle.turn): rock, guide, power bar, throw timer. */
  setTurn(turn) {
    if (!turn) this.turn = null;
    // While the kid chooses an action: no power bar, and the timer counts the choice.
    else if (turn.stage === 'choose') this.turn = { ...turn, rock: turn.rock || 'silver', oscMs: null, deadline: turn.chooseDeadline, choosing: true };
    else this.turn = { ...turn, rock: turn.rock || 'silver' };
  }

  /** The team's shields and streak wall (state.defense). */
  setDefense(d) {
    this.defense = d || { shields: 0, wall: 0 };
  }

  /** Tablet: a tap on the flying rock calls fn (Block). null to stop. */
  setBlockTap(fn) {
    this.blockTap = fn;
  }

  /** A kid blocked the rock in the air (server "intercept"): it cracks, or breaks. */
  intercept(msg) {
    if (!this.current || msg.id !== this.current.id || !this.ball) return;
    const [x, y] = this.ball;
    const now = performance.now();
    this.cracks = msg.n;
    const n = msg.destroyed ? 40 : 16;
    for (let i = 0; i < n; i++) this.rock(x, y, (Math.random() - 0.5) * 420, -Math.random() * 320, i % 3 ? '#6b6b6b' : '#c9f0ff');
    for (let i = 0; i < 4; i++) this.smoke(x, y, 1, false, '200,230,255');
    this.effects.push({ kind: 'ring', x, y, t: now, gold: true });
    this.effects.push({ kind: 'text', x, y: y - 40, text: msg.destroyed ? `💥 Broken! ✋ ${msg.byName}` : `✋ ${msg.byName}!`, t: now, big: true });
    if (msg.destroyed) this.broken = true;
    this.shake = 8;
    this.sounds?.('intercept');
  }

  /** The final damage of the rock in the air (server "resolve"), before it lands. */
  resolve(msg) {
    if (this.current && msg.id === this.current.id) Object.assign(this.current, msg);
  }

  /** A kid chose Shield or Repair (the server's "action" message). */
  playAction(a) {
    const c = teamCastle();
    const now = performance.now();
    if (a.kind === 'shield') {
      this.effects.push({ kind: 'dome', t: now });
      this.effects.push({ kind: 'text', x: c.cx, y: c.top - 10, text: '🛡 Shield!', t: now, big: true });
      this.sounds?.('shield');
    } else if (a.kind === 'repair') {
      for (let i = 0; i < 30; i++) {
        this.particles.push({ kind: 'confetti', x: c.x0 + Math.random() * (c.x1 - c.x0), y: WORLD.ground - Math.random() * 160, vx: (Math.random() - 0.5) * 30, vy: -40 - Math.random() * 60, rot: 0, vr: 0, size: 5 + Math.random() * 4, color: i % 2 ? '#6fe39a' : '#ffffff', life: 1.4 });
      }
      this.effects.push({ kind: 'text', x: c.cx, y: c.top + 40, text: `🔧 +${a.amount} life`, t: now, big: true });
      this.sounds?.('repair');
    }
  }

  /** Wind and golden target of this battle (state.battle), or null between battles. */
  setField(battle) {
    this.field = { wind: battle?.wind || 0, target: battle?.target || null };
  }

  /** Function that gives the server time (net.serverNow), for the power bar, target and timer. */
  setClock(fn) {
    this.clock = fn;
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
      // Tablet: tap the teacher's rock in the air to block it.
      if (this.blockTap && this.ball) {
        const p = this.toWorld(e);
        if (Math.hypot(p.x - this.ball[0], p.y - this.ball[1]) < 80) this.blockTap();
        return;
      }
      if (!this.aim || this.ball) return;
      c.setPointerCapture(e.pointerId);
      const p = this.toWorld(e);
      this.aim.drag = { start: p, cur: p };
    });
    c.addEventListener('pointermove', (e) => {
      if (this.aim?.drag) this.aim.drag.cur = this.toWorld(e);
    });
    const end = (cancel) => {
      const a = this.aim;
      if (!a?.drag) return;
      const shot = this.dragAim();
      a.drag = null;
      // "at" = the moment of letting go: with the power bar on, the server works out the power from it.
      if (!cancel && shot) a.onFire({ ...shot, at: Math.round(this.clock()) });
    };
    c.addEventListener('pointerup', () => end(false));
    c.addEventListener('pointercancel', () => end(true));
  }

  /** Angle and power from the current drag: pull back like a slingshot. */
  dragAim() {
    const d = this.aim?.drag;
    if (!d) return null;
    const dir = this.aim.side === 'team' ? 1 : -1;
    const px = (d.start.x - d.cur.x) * dir; // pulling backwards = forward throw
    const py = d.cur.y - d.start.y; // pulling down = upward throw
    const len = Math.hypot(px, py);
    if (len < 15) return null;
    const angle = (Math.atan2(py, px) * 180) / Math.PI;
    // Power bar on: the drag only gives the direction; the power is the bar's.
    const osc = this.oscNow();
    return clampAim(angle, osc ?? Math.max(MIN_POWER, Math.min(1, len / MAX_PULL)));
  }

  /** Power on the moving bar right now, or null when the bar is off. */
  oscNow() {
    const t = this.turn;
    if (!t?.oscMs || t.side !== this.aim?.side) return null;
    return oscPower(this.clock() - t.at, t.oscMs);
  }

  // ── Shots ──

  /** Animate a throw sent by the server. Returns a promise that ends when it lands. */
  playShot(shot, sounds = this.sounds) {
    return new Promise((resolve) => {
      const pts = shot.points;
      // Animate from the server's throw time: every screen shows the rock at the same place
      // (that matters for the block zone). A late message starts a little into the flight.
      const late = shot.t0 ? Math.max(0, Math.min(600, this.clock() - shot.t0)) : 0;
      const t0 = performance.now() - late;
      const total = Math.max(1, shot.durationMs);
      this.current = shot;
      this.cracks = 0;
      this.broken = false;
      sounds?.('throw');
      if (shot.wind) sounds?.('wind');
      this.ballRock = shot.rock || 'silver';
      if (shot.timeout) {
        const lp = launchPoint(shot.side);
        this.effects.push({ kind: 'text', x: lp.x, y: lp.y - 60, text: 'Too slow!', t: performance.now() });
      }
      let lastI = 0;
      const step = (now) => {
        const k = Math.min(1, (now - t0) / total);
        const i = Math.min(pts.length - 1, Math.floor(k * (pts.length - 1)));
        this.ball = pts[i];
        if (i !== lastI && i % 2 === 0) this.smoke(pts[i][0], pts[i][1], 0.7, true);
        lastI = i;
        if (k < 1) return requestAnimationFrame(step);
        this.ball = null;
        if (!shot.destroyed) this.impact(shot, pts[pts.length - 1], sounds);
        this.current = null;
        resolve();
      };
      requestAnimationFrame(step);
    });
  }

  impact(shot, [x, y], sounds) {
    const now = performance.now();
    const big = BIG_ZONES.has(shot.hit);
    if (shot.saved) this.effects.push({ kind: 'text', x: Math.max(150, x), y: Math.max(120, y - 75), text: `✋ −${shot.saved}`, t: now });
    if (shot.blocked) {
      // The team's wall or shield stopped the teacher's rock (all of it or a part).
      const wall = shot.blockedBy === 'wall';
      this.effects.push({ kind: wall ? 'wallFlash' : 'dome', t: now });
      this.effects.push({ kind: 'text', x: Math.max(150, x), y: Math.max(120, y - 30), text: wall ? `🧱 Wall! −${shot.blocked}` : `🛡 Blocked −${shot.blocked}`, t: now, big: true });
      for (let i = 0; i < 14; i++) this.rock(x, y, (Math.random() - 0.5) * 300, -Math.random() * 300, '#bfe6ff');
      sounds?.('shield');
      if (!shot.damage) return;
    }
    if (shot.hit && shot.hit !== 'near') {
      const target = shot.side === 'team' ? 'teacher' : 'team';
      this.lastHit[target] = now;
      this.shake = big ? 20 : shot.hit === 'tower' ? 16 : 11;
      this.effects.push({ kind: 'ring', x, y, t: now, gold: big });
      const dir = shot.side === 'team' ? 1 : -1;
      const n = Math.round(10 + rockR(shot.rock) * 0.8);
      for (let i = 0; i < n; i++) this.rock(x, y, (Math.random() * 260 + 40) * dir * (Math.random() < 0.25 ? -1 : 1), -Math.random() * 380 - 60);
      for (let i = 0; i < 6; i++) this.smoke(x + (Math.random() - 0.5) * 30, y + (Math.random() - 0.5) * 30, 1.2);
      if (shot.target) {
        // Golden target: a burst of gold and a bigger text.
        this.effects.push({ kind: 'ring', x, y, t: now, gold: true });
        for (let i = 0; i < 40; i++) {
          this.particles.push({ kind: 'confetti', x, y, vx: (Math.random() - 0.5) * 300, vy: -Math.random() * 260, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10, size: 5 + Math.random() * 4, color: i % 2 ? '#f2c94c' : '#fff3b0', life: 1.8 });
        }
        this.effects.push({ kind: 'text', x, y: y - 30, text: `🎯 Bullseye! +${shot.damage}`, t: now, big: true });
      } else {
        this.effects.push({ kind: 'text', x, y: y - 30, text: `${ZONE_LABELS[shot.hit]}! +${shot.damage}`, t: now, big });
      }
      sounds?.('hit');
    } else if (shot.hit === 'near') {
      for (let i = 0; i < 8; i++) this.rock(x, y, (Math.random() - 0.5) * 200, -Math.random() * 220, '#8a6440');
      for (let i = 0; i < 3; i++) this.smoke(x + (Math.random() - 0.5) * 30, y, 1, false, '150,110,70');
      this.effects.push({ kind: 'text', x, y: y - 30, text: `So close! +${shot.damage}`, t: now });
      sounds?.('miss');
    } else {
      for (let i = 0; i < 10; i++) this.rock(x, y, (Math.random() - 0.5) * 240, -Math.random() * 260, '#8a6440');
      for (let i = 0; i < 3; i++) this.smoke(x + (Math.random() - 0.5) * 30, y, 1, false, '150,110,70');
      this.effects.push({ kind: 'text', x, y: y - 30, text: 'Miss!', t: now });
      sounds?.('miss');
    }
  }

  rock(x, y, vx, vy, color) {
    const stones = ['#c9c3b6', '#aaa395', '#8d877c'];
    this.particles.push({
      kind: 'rock',
      x,
      y,
      vx,
      vy,
      rot: Math.random() * 6,
      vr: (Math.random() - 0.5) * 12,
      size: 4 + Math.random() * 7,
      color: color || stones[Math.floor(Math.random() * stones.length)],
      life: 2.2 + Math.random(),
    });
  }

  smoke(x, y, life = 1, small = false, rgb = '120,120,120') {
    this.particles.push({ kind: 'smoke', x, y, vx: (Math.random() - 0.5) * 20, vy: -20 - Math.random() * 20, size: small ? 4 : 12, life, max: life, rgb });
  }

  // ── Animation ──

  update(dt) {
    if (this.castles && this.shown) {
      for (const side of SIDES) this.shown[side] += (this.castles[side] - this.shown[side]) * Math.min(1, dt * 4);
    }
    for (const p of this.particles) {
      p.life -= dt;
      if (p.kind === 'smoke') {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.size += dt * 20;
        continue;
      }
      if (p.kind === 'confetti') {
        p.vx += Math.sin(p.life * 3 + p.rot) * 30 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        continue;
      }
      p.vy += GRAVITY_FX * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.y > WORLD.ground - p.size / 2) {
        // bounce, then lie on the grass
        p.y = WORLD.ground - p.size / 2;
        p.vy *= -0.3;
        p.vx *= 0.6;
        p.vr *= 0.5;
      }
    }
    this.particles = this.particles.filter((p) => p.life > 0 && p.y < WORLD.h + 40);
  }

  // ── Drawing ──

  draw() {
    const { ctx } = this;
    const s = this.scale;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    let sx = 0;
    let sy = 0;
    if (this.shake > 0) {
      sx = (Math.random() - 0.5) * this.shake;
      sy = (Math.random() - 0.5) * this.shake * 0.4;
      this.shake *= 0.86;
      if (this.shake < 0.5) this.shake = 0;
    }
    ctx.setTransform(s, 0, 0, s, sx * s, sy * s);

    this.drawSky();
    for (const side of SIDES) this.drawCastle(side);
    this.drawDefense();
    this.drawTarget();
    this.drawWind();
    for (const side of SIDES) this.drawCatapult(side);
    this.drawTimer();
    this.drawAim();
    this.drawGuard();
    this.drawParticles('smoke');
    if (this.ball && !this.broken) this.drawBall(this.ball[0], this.ball[1], rockR(this.ballRock) * (this.cracks ? 0.75 : 1), this.ballRock, this.cracks);
    this.drawParticles('rock');
    this.drawEffects();
    this.drawBars();
    this.drawParticles('confetti');
  }

  drawSky() {
    const { ctx } = this;
    const g = ctx.createLinearGradient(0, 0, 0, WORLD.ground);
    g.addColorStop(0, '#7ec8f2');
    g.addColorStop(1, '#d4f0ff');
    ctx.fillStyle = g;
    ctx.fillRect(-20, -20, WORLD.w + 40, WORLD.ground + 20);
    ctx.fillStyle = '#ffe066';
    ctx.beginPath();
    ctx.arc(500, 70, 34, 0, Math.PI * 2);
    ctx.fill();
    // Clouds drift slowly.
    const drift = (performance.now() / 120) % (WORLD.w + 200);
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    for (const [x0, y, r] of [[180, 90, 22], [205, 80, 28], [235, 92, 20], [690, 120, 20], [715, 110, 26], [742, 122, 18]]) {
      const x = ((x0 + drift) % (WORLD.w + 200)) - 100;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#9ad97a';
    ctx.beginPath();
    ctx.ellipse(500, WORLD.ground + 10, 260, 70, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#6cc04a';
    ctx.fillRect(-20, WORLD.ground, WORLD.w + 40, 12);
    ctx.fillStyle = '#a8794e';
    ctx.fillRect(-20, WORLD.ground + 12, WORLD.w + 40, WORLD.h - WORLD.ground + 20);
  }

  drawCastle(side) {
    const { ctx } = this;
    const [tower, wall, base] = castleBlocks(side);
    const zones = castleZones(side);
    const door = zones.find((z) => z.zone === 'door');
    const win = zones.find((z) => z.zone === 'window');
    const life = this.castles ? this.castles[side] / this.castles.max : 1;
    const flash = performance.now() - this.lastHit[side] < 200;
    const fallAt = this.fallAt[side];
    const fall = fallAt == null ? 0 : Math.min(1, (performance.now() - fallAt) / FALL_MS);
    const d = side === 'team' ? 1 : -1;

    // Base always stands.
    this.block(base, flash);
    this.drawHoles(side, [base], life);

    if (fall < 1) {
      // Wall and tower: they slide down and tip over while falling.
      const e = fall * fall;
      for (const [z, tilt] of [[wall, 0.15], [tower, 0.7]]) {
        const drop = e * (base.y - z.y - z.h * 0.3);
        ctx.save();
        ctx.globalAlpha = 1 - e * 0.8;
        ctx.translate(z.x + z.w / 2, z.y + z.h + drop);
        ctx.rotate(-e * tilt * d);
        ctx.translate(-(z.x + z.w / 2), -(z.y + z.h));
        this.block(z, flash);
        if (z === tower) this.towerTop(side, tower, win);
        if (z === wall) this.gate(door, side);
        this.drawHoles(side, [z], life);
        ctx.restore();
      }
      if (!fall) {
        ctx.strokeStyle = '#4a463f';
        ctx.lineWidth = 2.5;
        if (life < 0.7) this.crack(wall.x + wall.w * 0.3, wall.y + 6, 1);
        if (life < 0.4) this.crack(tower.x + tower.w * 0.6, tower.y + 50, -1);
      }
    }
    if (fall > 0) this.rubble(side, base, fall);
  }

  /** Wooden gate in the wall, on the side that faces the enemy (the "Door" zone). */
  gate(door, side) {
    const { ctx } = this;
    const x = door.x + 2;
    const w = door.w - 4;
    const top = door.y + w / 2;
    ctx.fillStyle = '#6b4a2b';
    ctx.beginPath();
    ctx.moveTo(x, door.y + door.h);
    ctx.lineTo(x, top);
    ctx.arc(x + w / 2, top, w / 2, Math.PI, 0);
    ctx.lineTo(x + w, door.y + door.h);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#3f2a17';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const k of [0.33, 0.66]) {
      ctx.moveTo(x + w * k, top - 4);
      ctx.lineTo(x + w * k, door.y + door.h);
    }
    ctx.stroke();
    ctx.fillStyle = '#e0b54a';
    ctx.beginPath();
    ctx.arc(side === 'team' ? x + w * 0.2 : x + w * 0.8, door.y + door.h * 0.65, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  block(z, flash) {
    const { ctx } = this;
    const stone = flash ? '#ffffff' : '#c9c3b6';
    ctx.fillStyle = stone;
    ctx.fillRect(z.x, z.y, z.w, z.h);
    ctx.strokeStyle = '#9a9385';
    ctx.lineWidth = 2;
    ctx.strokeRect(z.x, z.y, z.w, z.h);
    ctx.beginPath();
    for (let by = z.y + 14, row = 0; by < z.y + z.h; by += 14, row++) {
      ctx.moveTo(z.x, by);
      ctx.lineTo(z.x + z.w, by);
      // vertical joints, offset every other row
      for (let bx = z.x + (row % 2 ? 14 : 28); bx < z.x + z.w; bx += 28) {
        ctx.moveTo(bx, by - 14);
        ctx.lineTo(bx, by);
      }
    }
    ctx.stroke();
    ctx.fillStyle = stone;
    for (let bx = z.x; bx < z.x + z.w - 4; bx += 16) ctx.fillRect(bx, z.y - 10, 10, 10);
  }

  towerTop(side, tower, win) {
    const { ctx } = this;
    // Window (the "Window" zone), near the side that faces the enemy.
    ctx.fillStyle = '#3b3a36';
    ctx.beginPath();
    ctx.moveTo(win.x + 3, win.y + win.h);
    ctx.lineTo(win.x + 3, win.y + 6);
    ctx.arc(win.x + win.w / 2, win.y + 6, win.w / 2 - 3, Math.PI, 0);
    ctx.lineTo(win.x + win.w - 3, win.y + win.h);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,214,102,.35)';
    ctx.fillRect(win.x + 5, win.y + win.h - 8, win.w - 10, 5);
    ctx.fillStyle = COLORS[side].roof;
    ctx.beginPath();
    ctx.moveTo(tower.x - 6, tower.y - 10);
    ctx.lineTo(tower.x + tower.w / 2, tower.y - 52);
    ctx.lineTo(tower.x + tower.w + 6, tower.y - 10);
    ctx.fill();
    const fx = tower.x + tower.w / 2;
    ctx.strokeStyle = '#555';
    ctx.lineWidth = 2;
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

  /** Dark holes in the stones: more holes as the castle loses life. */
  drawHoles(side, zones, life) {
    const { ctx } = this;
    const n = Math.round((1 - Math.max(0, life)) * HOLES);
    ctx.fillStyle = '#5c574e';
    for (const h of this.holes[side].slice(0, n)) {
      const z = zones.find((q) => q.zone === h.zone);
      if (!z) continue;
      const x = z.x + h.rx * z.w;
      const y = z.y + h.ry * z.h;
      ctx.beginPath();
      h.shape.forEach(([ax, ay], i) => (i ? ctx.lineTo(x + ax, y + ay) : ctx.moveTo(x + ax, y + ay)));
      ctx.closePath();
      ctx.fill();
    }
  }

  /** Pile of stones on the base after the castle falls. */
  rubble(side, base, fall) {
    const { ctx } = this;
    const k = Math.min(1, fall * 1.5);
    const seed = side === 'team' ? 3 : 7;
    for (let i = 0; i < 22; i++) {
      const r = rand(seed + i);
      const x = base.x + 10 + r * (base.w - 20);
      const h = (1 - Math.abs(r - 0.5) * 2) * 40 * k;
      const y = base.y - h + rand(seed * 11 + i) * 10;
      const s = 8 + rand(seed * 5 + i) * 10;
      ctx.fillStyle = ['#c9c3b6', '#aaa395', '#8d877c'][i % 3];
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rand(seed * 3 + i) * 3);
      ctx.fillRect(-s / 2, -s / 2, s, s * 0.7);
      ctx.restore();
    }
    // Broken stump of the tower with a torn flag.
    if (k >= 1) {
      const fx = base.x + base.w / 2 + (side === 'team' ? -20 : 20);
      ctx.strokeStyle = '#555';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(fx, base.y - 20);
      ctx.lineTo(fx + 8, base.y - 50);
      ctx.stroke();
      ctx.fillStyle = COLORS[side].flag;
      ctx.beginPath();
      ctx.moveTo(fx + 8, base.y - 50);
      ctx.lineTo(fx + 22, base.y - 40);
      ctx.lineTo(fx + 6, base.y - 38);
      ctx.fill();
    }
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
    const loaded = this.turn?.side === side && !this.ball && !this.aim?.drag;
    if (loaded && this.aim?.side !== side) this.drawBall(p.x, p.y, rockR(this.turn.rock), this.turn.rock);
    if (this.aim?.side === side && !this.ball && !this.aim.drag) {
      // A pulsing ball and ring show it is this side's turn.
      const t = performance.now() / 180;
      const rock = this.turn?.rock || 'silver';
      this.drawBall(p.x, p.y, rockR(rock) + Math.sin(t) * 2, rock);
      ctx.strokeStyle = `rgba(242,153,74,${0.5 + Math.sin(t) * 0.3})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 26 + Math.sin(t) * 4, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  drawAim() {
    const a = this.aim;
    const { ctx } = this;
    if (!a) return;
    const p = launchPoint(a.side);
    const osc = this.oscNow();
    // The moving power bar is shown during the whole turn, so the kid can watch its rhythm.
    if (!a.drag) {
      if (osc != null && !this.ball) this.powerBar(p, osc);
      return;
    }
    const shot = this.dragAim();
    if (!shot) {
      if (osc != null) this.powerBar(p, osc);
      return;
    }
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
    const rock = this.turn?.rock || 'silver';
    this.drawBall(bx, by, rockR(rock), rock);
    // Trajectory guide (the teacher decides): the whole path, only its start, or nothing.
    // Without the guide an arrow still shows the direction.
    const guide = this.turn?.guide || 'short';
    if (guide === 'none') {
      const len = 50;
      ctx.strokeStyle = 'rgba(255,255,255,.9)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + Math.cos(rad) * len * dir, p.y - Math.sin(rad) * len);
      ctx.stroke();
    } else {
      const sim = simulate(a.side, shot.angle, shot.power, {
        limit: guide === 'full' ? 6 : 0.45,
        r: rockR(rock),
        wind: this.field.wind,
      });
      ctx.fillStyle = 'rgba(255,255,255,.95)';
      sim.points.forEach(([x, y], i) => {
        if (i % 3) return;
        ctx.beginPath();
        ctx.arc(x, y, guide === 'full' ? 3 : 4, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    this.powerBar(p, shot.power);
  }

  powerBar(p, power) {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.fillRect(p.x - 40, p.y + 62, 80, 10);
    ctx.fillStyle = power > 0.8 ? '#eb5757' : power > 0.5 ? '#f2c94c' : '#27ae60';
    ctx.fillRect(p.x - 40, p.y + 62, 80 * power, 10);
  }

  /** Windsock and arrows at the top: which way and how strong (0–3). */
  drawWind() {
    const w = this.field.wind;
    if (!this.field || (w === 0 && !this.turn)) return;
    const { ctx } = this;
    const x = WORLD.w / 2;
    const y = 50;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    roundRect(ctx, x - 90, y - 26, 180, 52, 14);
    ctx.fill();
    ctx.font = '900 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#2b2d42';
    if (!w) {
      ctx.fillText('No wind', x, y + 6);
      ctx.restore();
      return;
    }
    const d = Math.sign(w);
    const lvl = Math.abs(w);
    // Pole and a striped sock that points where the wind blows (it flaps a little).
    const px = x - 60 * d;
    ctx.strokeStyle = '#555';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(px, y + 20);
    ctx.lineTo(px, y - 18);
    ctx.stroke();
    const len = 30 + lvl * 10;
    const droop = (3 - lvl) * 5 + Math.sin(performance.now() / 180) * 2;
    for (let i = 0; i < 4; i++) {
      const k0 = i / 4;
      const k1 = (i + 1) / 4;
      ctx.fillStyle = i % 2 ? '#fff' : '#eb5757';
      ctx.beginPath();
      ctx.moveTo(px + d * len * k0, y - 16 + droop * k0 - 8 * (1 - k0 * 0.5));
      ctx.lineTo(px + d * len * k1, y - 16 + droop * k1 - 8 * (1 - k1 * 0.5));
      ctx.lineTo(px + d * len * k1, y - 16 + droop * k1 + 8 * (1 - k1 * 0.5));
      ctx.lineTo(px + d * len * k0, y - 16 + droop * k0 + 8 * (1 - k0 * 0.5));
      ctx.fill();
    }
    ctx.fillStyle = '#2b2d42';
    ctx.fillText(`Wind ${(d > 0 ? '→' : '←').repeat(lvl)}`, x + 22 * d, y + 18);
    ctx.restore();
  }

  /** Golden target on the teacher's castle (static or moving). */
  drawTarget() {
    const t = this.field.target;
    if (!t || this.fallAt.teacher != null) return;
    const g = targetPos(t, this.clock());
    const { ctx } = this;
    const pulse = 1 + Math.sin(performance.now() / 200) * 0.12;
    ctx.save();
    ctx.shadowColor = 'rgba(255,215,0,.9)';
    ctx.shadowBlur = 12;
    for (const [rr, c] of [[g.r * pulse, '#f2b705'], [g.r * 0.68, '#fff'], [g.r * 0.36, '#eb5757']]) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(g.x, g.y, rr, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  /** Throw timer: seconds left above the catapult of the kid who must throw. */
  /** Shields: domes of light over the team castle (outline only). Wall: a bar of light in front of it. */
  drawDefense() {
    const { ctx } = this;
    const c = teamCastle();
    const pulse = 0.75 + Math.sin(performance.now() / 300) * 0.25;
    ctx.save();
    for (let i = 0; i < this.defense.shields; i++) {
      const rx = (c.x1 - c.x0) / 2 + 22 + i * 16;
      const ry = WORLD.ground - c.top + 12 + i * 16;
      ctx.beginPath();
      ctx.ellipse(c.cx, WORLD.ground, rx, ry, 0, Math.PI, 2 * Math.PI);
      ctx.fillStyle = `rgba(${SHIELD_RGB},0.07)`;
      ctx.fill();
      ctx.strokeStyle = `rgba(${SHIELD_RGB},${0.9 * pulse})`;
      ctx.lineWidth = 4;
      ctx.setLineDash(i ? [12, 8] : []);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if (this.defense.wall > 0) {
      const x = c.x1 + 34;
      const h = 190;
      ctx.fillStyle = `rgba(255,214,102,0.12)`;
      ctx.fillRect(x - 8, WORLD.ground - h, 16, h);
      ctx.strokeStyle = `rgba(255,214,102,${0.95 * pulse})`;
      ctx.lineWidth = 4;
      ctx.strokeRect(x - 8, WORLD.ground - h, 16, h);
      ctx.font = '900 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(0,0,0,.55)';
      ctx.fillStyle = '#fff';
      const label = `🧱×${this.defense.wall}`;
      ctx.strokeText(label, x, WORLD.ground - h - 10);
      ctx.fillText(label, x, WORLD.ground - h - 10);
    }
    ctx.restore();
  }

  drawTimer() {
    const t = this.turn;
    if (!t?.deadline || this.ball) return;
    const left = Math.max(0, (t.deadline - this.clock()) / 1000);
    const p = launchPoint(t.side);
    const { ctx } = this;
    ctx.save();
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(0,0,0,.6)';
    ctx.fillStyle = left <= 3 ? '#ff6b6b' : '#fff';
    const text = `${t.choosing ? '🤔' : '⏱'} ${Math.ceil(left)}`;
    ctx.strokeText(text, p.x, p.y - 44);
    ctx.fillText(text, p.x, p.y - 44);
    ctx.restore();
  }

  /** Block zone: the band of sky where the kids can block the teacher's rock. */
  drawGuard() {
    const sh = this.current;
    if (!sh?.guard || !this.ball || this.broken) return;
    const pts = sh.points;
    const at = (ms) => pts[Math.min(pts.length - 1, Math.max(0, Math.round(ms / 1000 / DT)))][0];
    const xa = at(sh.guard.from);
    const xb = at(sh.guard.to);
    const x0 = Math.min(xa, xb);
    const w = Math.max(24, Math.abs(xa - xb));
    const inside = this.ball[0] >= x0 && this.ball[0] <= x0 + w;
    const { ctx } = this;
    ctx.save();
    ctx.fillStyle = inside ? 'rgba(39,174,96,0.32)' : 'rgba(255,255,255,0.18)';
    ctx.fillRect(x0, 70, w, WORLD.ground - 70);
    ctx.setLineDash([10, 8]);
    ctx.lineWidth = 4;
    ctx.strokeStyle = inside ? '#27ae60' : 'rgba(255,255,255,0.9)';
    ctx.strokeRect(x0, 70, w, WORLD.ground - 70);
    ctx.setLineDash([]);
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(0,0,0,.5)';
    ctx.fillStyle = '#fff';
    const label = inside ? '✋ NOW!' : '✋ Block zone';
    ctx.strokeText(label, x0 + w / 2, 96);
    ctx.fillText(label, x0 + w / 2, 96);
    ctx.restore();
  }

  drawBall(x, y, r = ROCKS.silver.r, rock = 'silver', cracks = 0) {
    const { ctx } = this;
    ctx.fillStyle = '#3d3d3d';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    // Coloured rim: gold, silver or bronze rock.
    ctx.strokeStyle = ROCK_RIM[rock] || ROCK_RIM.silver;
    ctx.lineWidth = rock === 'giant' ? 6 : rock === 'gold' ? 4 : 3;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.45)';
    ctx.beginPath();
    ctx.arc(x - r / 3, y - r / 3, r / 3, 0, Math.PI * 2);
    ctx.fill();
    if (cracks) {
      // A blocked rock flies on cracked and smaller.
      ctx.strokeStyle = '#c9f0ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - r, y - r / 3);
      ctx.lineTo(x, y + r / 4);
      ctx.lineTo(x + r * 0.8, y - r / 2);
      ctx.stroke();
    }
  }

  drawParticles(kind) {
    const { ctx } = this;
    for (const p of this.particles) {
      if (p.kind !== kind) continue;
      if (kind === 'smoke') {
        ctx.fillStyle = `rgba(${p.rgb},${Math.max(0, (p.life / p.max) * 0.45)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.save();
      ctx.globalAlpha = Math.min(1, p.life / 0.6);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (kind === 'confetti') ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      else ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.8);
      ctx.restore();
    }
  }

  drawEffects() {
    const { ctx } = this;
    const now = performance.now();
    this.effects = this.effects.filter((e) => now - e.t < 1400);
    for (const e of this.effects) {
      const k = (now - e.t) / 1400;
      if (e.kind === 'ring') {
        ctx.fillStyle = e.gold ? `rgba(255,215,0,${Math.max(0, 1 - k * 2)})` : `rgba(255,170,40,${Math.max(0, 1 - k * 2)})`;
        ctx.beginPath();
        ctx.arc(e.x, e.y, 20 + k * 60, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(255,240,120,${1 - k})`;
        ctx.lineWidth = 6 * (1 - k);
        ctx.beginPath();
        ctx.arc(e.x, e.y, 30 + k * 110, 0, Math.PI * 2);
        ctx.stroke();
      } else if (e.kind === 'dome' || e.kind === 'wallFlash') {
        const c = teamCastle();
        ctx.fillStyle = e.kind === 'dome' ? `rgba(${SHIELD_RGB},${0.45 * (1 - k)})` : `rgba(255,214,102,${0.5 * (1 - k)})`;
        ctx.beginPath();
        if (e.kind === 'dome') ctx.ellipse(c.cx, WORLD.ground, (c.x1 - c.x0) / 2 + 22 + k * 30, WORLD.ground - c.top + 12 + k * 30, 0, Math.PI, 2 * Math.PI);
        else ctx.rect(c.x1 + 20, WORLD.ground - 200, 28, 200);
        ctx.fill();
      } else if (e.kind === 'text') {
        const size = e.big ? 40 : 30;
        const pop = k < 0.15 ? 0.6 + (k / 0.15) * 0.4 : 1;
        ctx.font = `900 ${Math.round(size * pop)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 7;
        ctx.strokeStyle = `rgba(0,0,0,${1 - k})`;
        ctx.fillStyle = e.big ? `rgba(255,224,102,${1 - k})` : `rgba(255,255,255,${1 - k})`;
        const y = e.y - k * 50;
        ctx.strokeText(e.text, e.x, y);
        ctx.fillText(e.text, e.x, y);
      }
    }
  }

  drawBars() {
    if (!this.castles) return;
    const { ctx } = this;
    for (const side of SIDES) {
      const hp = Math.max(0, this.castles[side]);
      const k = Math.max(0, this.shown[side]) / this.castles.max;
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
      if (k > 0.005) {
        roundRect(ctx, side === 'team' ? x : x + w - Math.max(16, w * k), y + 14, Math.max(16, w * k), 18, 8);
        ctx.fill();
      }
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.textAlign = side === 'team' ? 'left' : 'right';
      ctx.fillText(`${COLORS[side].label}  ${hp}`, side === 'team' ? x + 4 : x + w - 4, y + 9);
    }
  }
}

/** Outline of the team castle (for shields and the wall). */
function teamCastle() {
  const bs = castleBlocks('team');
  const x0 = Math.min(...bs.map((b) => b.x));
  const x1 = Math.max(...bs.map((b) => b.x + b.w));
  const top = Math.min(...bs.map((b) => b.y)) - 80; // roof and flag
  return { x0, x1, cx: (x0 + x1) / 2, top };
}

/** Repeatable pseudo-random number in [0, 1) from an integer. */
function rand(n) {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** Positions and shapes of the damage holes of one castle (always the same). */
function makeHoles(side) {
  const seed = side === 'team' ? 101 : 202;
  const zones = ['wall', 'tower', 'base', 'wall', 'tower', 'wall', 'base', 'tower', 'wall', 'base', 'wall', 'tower'];
  return zones.map((zone, i) => {
    const r = 5 + rand(seed + i * 7) * 6;
    const shape = [];
    for (let a = 0; a < 7; a++) {
      const ang = (a / 7) * Math.PI * 2;
      const rr = r * (0.6 + rand(seed + i * 13 + a) * 0.5);
      shape.push([Math.cos(ang) * rr, Math.sin(ang) * rr]);
    }
    return { zone, rx: 0.15 + rand(seed + i) * 0.7, ry: 0.2 + rand(seed + i * 3) * 0.6, shape };
  });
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
