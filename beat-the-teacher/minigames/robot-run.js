// Bot Chase: the whole class is one team. The teacher's robot chases the
// children's avatars around an arena while they answer the quiz.
//
//   Fuel      every avatar has fuel (0–1) that slowly runs out. Fuel = speed.
//   Right     fuel up (more for a fast answer) + a speed boost that pushes the avatar away.
//   Wrong     or no answer: the avatar is stuck for a moment and loses a little fuel.
//   Caught    the robot touches any avatar → the TEAM loses 1 heart, the robot goes back
//             to the far side and waits a moment ("Oh no!").
//   Laser     every few questions: a safe zone appears, tablets become movement pads, and
//             everybody runs there. Anyone outside when it fires → the team loses 1 heart.
//
// Only a VULNERABLE avatar can be caught: stuck (wrong or no answer) or tired
// (fuel almost empty, shown with a low battery). If the robot touches an avatar
// with fuel, the avatar dodges with a dash. So hearts depend on answers, not luck.
//
// The server simulates everything (the screens only draw); see minigames/index.js
// for the interface. World units: the arena is W × H.

export const W = 1000, H = 560;
const KID_R = 24, BOT_R = 36;

// Difficulty: robot speed (units per second) and how fast fuel runs out.
// Balance checked with tools/tune-robot.mjs (12 kids, 10 questions).
const LEVELS = {
  easy:   { speed: 85,  decay: 0.005, wrong: -0.14, tired: 0.1 },
  normal: { speed: 110, decay: 0.005, wrong: -0.15, tired: 0.1 },
  hard:   { speed: 130, decay: 0.007, wrong: -0.18, tired: 0.15 }
};
const FUEL = {
  start: 0.6,
  right: 0.2,            // + up to rightFast more for an instant answer
  rightFast: 0.2,
  rescued: 0.5           // after being caught
};
const KID_SPEED = fuel => 0.75 + 0.7 * fuel;  // × robot speed
const BOOST = { mult: 1.7, ms: 2600 };
const STUCK = { wrong: 2600, none: 3000, mult: 0.1 };
const DODGE = { mult: 2.2, ms: 900 };
const CALM = 340;                              // robot farther than this: kids just wander
const LASER_SPEED = 240;                       // pad movement, units per second

// Spots an avatar can flee to (a grid over the arena, away from the walls).
const GRID = [];
for (let gx = 0; gx < 13; gx++) for (let gy = 0; gy < 7; gy++) GRID.push({ x: 70 + gx * ((W - 140) / 12), y: 60 + gy * ((H - 120) / 6) });
// Shortest distance from point p to the segment a→b.
function segmentDist(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
  const u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(a.x + u * dx - p.x, a.y + u * dy - p.y);
}

export default {
  id: 'robot-run',
  name: 'Bot Chase',
  blurb: 'The class is one team. Right answers are fuel: run away from the teacher\'s robot! If it catches anyone, the team loses a heart. Sometimes it fires a LASER: everybody runs to the safe zone.',
  settings: [
    { key: 'robotSpeed', label: 'Robot speed', live: true, default: 'normal',
      options: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }, { value: 'hard', label: 'Hard' }] },
    { key: 'hearts', label: 'Team hearts', live: false, default: 3,
      options: [1, 2, 3, 4, 5].map(n => ({ value: n, label: String(n) })) },
    { key: 'laserEvery', label: 'Laser', live: true, default: 3,
      options: [{ value: 0, label: 'Off' }, { value: 2, label: 'Every 2 questions' }, { value: 3, label: 'Every 3' }, { value: 4, label: 'Every 4' }, { value: 5, label: 'Every 5' }] },
    { key: 'laserTime', label: 'Laser: seconds to run to a zone', live: true, default: 'auto',
      options: [{ value: 'auto', label: 'Auto' }, ...[5, 8, 10, 15, 20, 30].map(n => ({ value: n, label: `${n} s` }))] },
  ],
  create
};

function create({ settings, emit = () => {}, rnd = Math.random }) {
  let S = { ...settings };
  const kids = new Map();      // id → avatar state
  const bot = { x: W - 60, y: H / 2, a: Math.PI, mode: 'sleep', target: null, retarget: 0, frozen: 0 };
  let hearts = S.hearts, maxHearts = S.hearts;
  let t = 0;                   // game clock, seconds
  let zone = null;             // { x, y, r } during the laser
  let laserStage = null;       // 'warn' | 'active' | 'result'
  let ended = null;            // 'won' | 'lost'

  const level = () => LEVELS[S.robotSpeed] || LEVELS.normal;
  const robotSpeed = () => level().speed;
  const live = () => [...kids.values()].filter(k => k.on);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const angleDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  const turn = (a, to, max) => { const d = angleDiff(a, to); return angleDiff(0, a + clamp(d, -max, max)); };

  function spawnPoint() {
    // Left part of the arena, away from the robot's corner, not on top of another avatar.
    for (let i = 0; i < 40; i++) {
      const p = { x: 60 + rnd() * (W * 0.45), y: 50 + rnd() * (H - 100) };
      if ([...kids.values()].every(k => dist(k, p) > KID_R * 2.4) && dist(p, bot) > 300) return p;
    }
    return { x: 60 + rnd() * 300, y: 50 + rnd() * (H - 100) };
  }

  function resetRobot(awayFrom) {
    // The far side: the arena corner/edge farthest from the avatars (or from a point).
    const ref = awayFrom || centroid();
    const spots = [{ x: 60, y: 60 }, { x: W - 60, y: 60 }, { x: 60, y: H - 60 }, { x: W - 60, y: H - 60 }, { x: 60, y: H / 2 }, { x: W - 60, y: H / 2 }];
    const best = spots.reduce((b, s) => (dist(s, ref) > dist(b, ref) ? s : b));
    bot.x = best.x; bot.y = best.y;
    bot.a = Math.atan2(ref.y - bot.y, ref.x - bot.x);
    bot.target = null; bot.retarget = 0;
  }
  function centroid() {
    const l = live();
    if (!l.length) return { x: W / 2, y: H / 2 };
    return { x: l.reduce((s, k) => s + k.x, 0) / l.length, y: l.reduce((s, k) => s + k.y, 0) / l.length };
  }

  // ---- kids ---------------------------------------------------------------
  function kidSpeed(k) {
    let v = robotSpeed() * KID_SPEED(k.fuel);
    if (k.boost > t) v *= BOOST.mult;
    if (k.dodge > t) v *= DODGE.mult;
    if (k.stuck > t) v *= STUCK.mult;
    return v;
  }

  function steerKid(k, dt) {
    const d = dist(k, bot);
    const chasing = bot.mode === 'chase';
    let want;
    if (!chasing || d > CALM) {
      // Wander: drift toward a random point, gently.
      if (!k.goal || dist(k, k.goal) < 30 || k.goalUntil < t) {
        k.goal = { x: 70 + rnd() * (W - 140), y: 60 + rnd() * (H - 120) };
        k.goalUntil = t + 3 + rnd() * 3;
      }
      want = Math.atan2(k.goal.y - k.y, k.goal.x - k.x);
      k.a = turn(k.a, want, 3 * dt);
      return 0.45;
    }
    // Flee: every few tenths of a second, pick the spot this avatar reaches much sooner
    // than the robot (and not by running past it), then run there. Looking for open
    // space instead of "straight away from the robot" keeps avatars out of corners.
    if (!k.flee || k.fleeUntil < t || dist(k, k.flee) < 40) {
      const vk = Math.max(1, kidSpeed(k)), vb = robotSpeed();
      let best = null, bestScore = -Infinity;
      for (const p of GRID) {
        const dk = dist(k, p), ratio = vb / vk;
        // Safety along the way: at each point of the run, how far is the robot when the avatar gets there?
        let margin = Infinity;
        for (let i = 1; i <= 5; i++) {
          const u = i / 5, q = { x: k.x + (p.x - k.x) * u, y: k.y + (p.y - k.y) * u };
          margin = Math.min(margin, dist(bot, q) - dk * u * ratio);
        }
        let s = margin < 110 ? margin - 1000 : Math.min(margin, 400) * 0.6 + Math.min(dk, 450) * 0.5;
        for (const o of kids.values()) if (o !== k && o.on && o.flee && dist(o.flee, p) < 50) s -= 40;  // spread out
        if (k.flee && dist(k.flee, p) < 60) s += 60;                 // keep the plan, no jitter
        if (s > bestScore) { bestScore = s; best = p; }
      }
      k.flee = best;
      k.fleeUntil = t + 0.35;
    }
    k.a = turn(k.a, Math.atan2(k.flee.y - k.y, k.flee.x - k.x), 8 * dt);
    return 1;
  }

  function moveKid(k, dt, factor) {
    const v = kidSpeed(k) * factor;
    k.x = clamp(k.x + Math.cos(k.a) * v * dt, KID_R, W - KID_R);
    k.y = clamp(k.y + Math.sin(k.a) * v * dt, KID_R, H - KID_R);
  }
  // Avatars gently push each other apart, so names don't pile up.
  function spread(dt) {
    const l = live();
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      const a = l[i], b = l[j];
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01, min = KID_R * 2.6;
      if (d >= min) continue;
      const push = Math.min(min - d, 120 * dt) / 2;
      a.x = clamp(a.x - dx / d * push, KID_R, W - KID_R); a.y = clamp(a.y - dy / d * push, KID_R, H - KID_R);
      b.x = clamp(b.x + dx / d * push, KID_R, W - KID_R); b.y = clamp(b.y + dy / d * push, KID_R, H - KID_R);
    }
  }

  // ---- robot --------------------------------------------------------------
  const vulnerable = k => k.on && k.shield <= t && k.fuel < level().tired;

  function pickTarget() {
    // The nearest vulnerable avatar; if nobody is, the one with the least fuel (it can't catch them).
    let best = null, bestScore = Infinity;
    for (const k of live()) {
      if (k.shield > t) continue;
      const score = dist(k, bot) * (vulnerable(k) ? 1 : 3) + (vulnerable(k) ? 0 : k.fuel * 400);
      if (score < bestScore) { bestScore = score; best = k; }
    }
    bot.target = best ? best.id : null;
    bot.retarget = t + 0.8;
  }

  function moveRobot(dt) {
    if (bot.frozen > t) return;
    if (bot.mode === 'frozen') bot.mode = 'chase';
    if (bot.mode !== 'chase') return;
    if (!bot.target || bot.retarget < t || !kids.get(bot.target)?.on) pickTarget();
    const k = kids.get(bot.target);
    if (!k) return;
    const lead = Math.min(0.6, dist(k, bot) / 300);
    const kv = kidSpeed(k);
    const px = k.x + Math.cos(k.a) * kv * lead, py = k.y + Math.sin(k.a) * kv * lead;
    bot.a = turn(bot.a, Math.atan2(py - bot.y, px - bot.x), 3.2 * dt);
    bot.x = clamp(bot.x + Math.cos(bot.a) * robotSpeed() * dt, BOT_R, W - BOT_R);
    bot.y = clamp(bot.y + Math.sin(bot.a) * robotSpeed() * dt, BOT_R, H - BOT_R);
  }

  function checkCatch() {
    if (bot.mode !== 'chase' || bot.frozen > t) return;
    for (const k of live()) {
      if (k.shield > t || dist(k, bot) >= KID_R + BOT_R - 6) continue;
      if (!vulnerable(k)) {
        // Dodge! A dash away from the robot.
        if (k.dodge > t) continue;
        k.dodge = t + DODGE.ms / 1000;
        k.a = Math.atan2(k.y - bot.y, k.x - bot.x) + (rnd() - 0.5);
        emit({ kind: 'dodge', id: k.id });
        continue;
      }
      {
        loseHeart();
        k.shield = t + 4; k.fuel = Math.max(k.fuel, FUEL.rescued); k.stuck = 0;
        for (const o of live()) o.shield = Math.max(o.shield, t + 2.5);
        emit({ kind: 'catch', id: k.id, x: k.x, y: k.y, hearts });
        bot.mode = 'frozen';
        bot.frozen = t + 2.4;
        resetRobot(k);
        return;
      }
    }
  }

  function loseHeart() {
    hearts = Math.max(0, hearts - 1);
  }

  // ---- interface ----------------------------------------------------------
  return {
    addPlayer(p) {
      if (kids.has(p.id)) return this.setConnected(p.id, true);
      const s = spawnPoint();
      kids.set(p.id, { id: p.id, name: p.name, avatar: p.avatar, x: s.x, y: s.y, a: rnd() * 6.28, fuel: FUEL.start, boost: 0, stuck: 0, shield: t + 3, on: true, zapped: 0, input: { x: 0, y: 0 } });
    },
    removePlayer(id) { kids.delete(id); if (bot.target === id) bot.target = null; },
    setConnected(id, on) {
      const k = kids.get(id);
      if (!k) return;
      k.on = on;
      if (on) k.shield = Math.max(k.shield, t + 3);
    },
    setSettings(s) { S = { ...S, ...s }; },

    start() {
      hearts = maxHearts = S.hearts;
      ended = null; zone = null; laserStage = null;
      for (const k of kids.values()) { Object.assign(k, spawnPoint(), { fuel: FUEL.start, boost: 0, stuck: 0, shield: t + 3, zapped: 0 }); }
      bot.mode = 'sleep';
      resetRobot();
    },

    onQuestionStart() {
      if (ended) return;
      if (bot.mode === 'sleep') { bot.mode = 'frozen'; bot.frozen = t + 1.5; emit({ kind: 'wake' }); }
    },

    onQuestionResult(results) {
      for (const r of results) {
        const k = kids.get(r.id);
        if (!k) continue;
        if (r.correct) {
          k.fuel = clamp(k.fuel + FUEL.right + FUEL.rightFast * clamp(r.speed, 0, 1), 0, 1);
          k.boost = t + (BOOST.ms / 1000) * (0.7 + 0.6 * clamp(r.speed, 0, 1));
          k.stuck = 0;
          // The push: point away from the robot right now.
          k.a = Math.atan2(k.y - bot.y, k.x - bot.x);
        } else if (r.answered) {
          k.fuel = clamp(k.fuel + level().wrong, 0, 1);
          k.stuck = t + STUCK.wrong / 1000;
        } else if (k.on) {
          k.fuel = clamp(k.fuel + level().wrong, 0, 1);
          k.stuck = t + STUCK.none / 1000;
        }
      }
      emit({ kind: 'results', boost: results.filter(r => r.correct).map(r => r.id), stuck: results.filter(r => !r.correct).map(r => r.id) });
    },

    onTick(dt, phase) {
      t += dt;
      if (ended) {
        for (const k of kids.values()) if (ended === 'won') { k.y += Math.sin(t * 8 + k.x) * 1.2; }
        return;
      }
      if (phase === 'event' && laserStage) {
        for (const k of kids.values()) {
          if (!k.on || laserStage !== 'active') continue;
          const m = Math.hypot(k.input.x, k.input.y);
          if (m > 0.15) {
            const s = Math.min(1, m);
            k.a = Math.atan2(k.input.y, k.input.x);
            k.x = clamp(k.x + (k.input.x / m) * s * LASER_SPEED * dt, KID_R, W - KID_R);
            k.y = clamp(k.y + (k.input.y / m) * s * LASER_SPEED * dt, KID_R, H - KID_R);
          }
        }
        if (laserStage === 'active') spread(dt);
        return;
      }
      const running = phase === 'question' || phase === 'reveal';
      for (const k of kids.values()) {
        if (!k.on) continue;
        if (running) k.fuel = clamp(k.fuel - level().decay * dt, 0, 1);
        const f = steerKid(k, dt);
        moveKid(k, dt, running ? f : 0.35);
      }
      spread(dt);
      if (running) { moveRobot(dt); checkCatch(); }
    },

    interlude(done, total) {
      if (!S.laserEvery || ended) return null;
      if (done % S.laserEvery !== 0 || done >= total) return null;
      if (!live().length) return null;
      return { kind: 'laser', title: 'LASER!', warn: 3500, active: Number(S.laserTime) > 0 ? S.laserTime * 1000 : 8000, result: 3500 };
    },

    onEvent(stage) {
      laserStage = stage;
      if (stage === 'warn') {
        const n = Math.max(1, live().length);
        const r = clamp(Math.sqrt(n) * KID_R * 2.6, 95, 190);
        // Somewhere not too close to where the class is now, so everybody has to move a bit.
        const c = centroid();
        let best = null;
        for (let i = 0; i < 30; i++) {
          const z = { x: r + 20 + rnd() * (W - 2 * r - 40), y: r + 20 + rnd() * (H - 2 * r - 40), r };
          const d = dist(z, c);
          if (d > 180 && d < 600) { best = z; break; }
          if (!best || Math.abs(d - 350) < Math.abs(dist(best, c) - 350)) best = z;
        }
        zone = best;
        bot.mode = 'charge';
        resetRobot(zone);
        for (const k of kids.values()) { k.input = { x: 0, y: 0 }; k.zapped = 0; k.boost = 0; k.stuck = 0; }
        emit({ kind: 'laser-warn', zone });
      } else if (stage === 'active') {
        emit({ kind: 'laser-go' });
      } else if (stage === 'result') {
        const hit = live().filter(k => dist(k, zone) > zone.r - KID_R * 0.4);
        for (const k of hit) k.zapped = t + 3;
        if (hit.length) loseHeart();
        bot.mode = 'fire';
        emit({ kind: 'laser-fire', hit: hit.map(k => k.id), safe: live().length - hit.length, hearts, lostHeart: hit.length > 0 });
      } else if (stage === null || stage === 'done') {
        laserStage = null;
        zone = null;
        bot.mode = 'frozen'; bot.frozen = t + 1.2;
        for (const k of live()) k.shield = Math.max(k.shield, t + 2);
        resetRobot();
      }
    },

    onInput(id, input) {
      const k = kids.get(id);
      if (!k || laserStage !== 'active') return;
      const x = clamp(Number(input?.x) || 0, -1, 1), y = clamp(Number(input?.y) || 0, -1, 1);
      k.input = { x, y };
    },

    controlsFor() { return laserStage === 'warn' || laserStage === 'active' ? { type: 'pad' } : null; },

    finish(won) {
      ended = won ? 'won' : 'lost';
      bot.mode = won ? 'sad' : 'dance';
      if (!won) { bot.x = W / 2; bot.y = H * 0.32; }
      laserStage = null; zone = null;
    },

    status() { return { hearts, maxHearts, lost: hearts <= 0 }; },

    snapshot() {
      return {
        w: W, h: H, kidR: KID_R, botR: BOT_R, t: Math.round(t * 1000),
        hearts, maxHearts, zone, laser: laserStage, ended,
        bot: { x: Math.round(bot.x), y: Math.round(bot.y), a: +bot.a.toFixed(2), mode: bot.frozen > t && bot.mode === 'frozen' ? 'frozen' : bot.mode },
        kids: [...kids.values()].map(k => ({
          id: k.id, name: k.name, avatar: k.avatar, x: Math.round(k.x), y: Math.round(k.y), a: +k.a.toFixed(2), on: k.on,
          fuel: +k.fuel.toFixed(2), boost: k.boost > t, stuck: k.stuck > t, shield: k.shield > t, zapped: k.zapped > t,
          safe: zone ? dist(k, zone) <= zone.r - KID_R * 0.4 : undefined
        }))
      };
    },

    playerView(id) {
      const k = kids.get(id);
      if (!k) return null;
      const view = { fuel: +k.fuel.toFixed(2) };
      if (laserStage) {
        view.map = { w: W, h: H, zone, me: { x: Math.round(k.x), y: Math.round(k.y) }, bot: { x: Math.round(bot.x), y: Math.round(bot.y) },
          others: [...kids.values()].filter(o => o.id !== id && o.on).map(o => [Math.round(o.x), Math.round(o.y)]) };
        view.safe = zone ? dist(k, zone) <= zone.r - KID_R * 0.4 : false;
        view.zapped = k.zapped > t;
      }
      return view;
    },

    // For tests and the tuning tool.
    _debug: { kids, bot, get hearts() { return hearts; }, set hearts(v) { hearts = v; } }
  };
}
