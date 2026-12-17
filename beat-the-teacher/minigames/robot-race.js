// Robot Race: every child answers their own questions at their own pace on the
// tablet, and everybody runs along a track on the projector. The teacher's big
// robot chases from behind and goes for whoever is CLOSEST to it.
//
//   Running   everybody runs a little slower than the robot: answering keeps you ahead.
//   Right     a dash forward (bigger for a fast answer).
//   Wrong     or time's up: slowed down for a moment (never stopped).
//   Boost     every 3 right answers in a row: "Use it" (a big dash) or "Help a friend"
//             (the dash goes to the friend closest to the robot).
//   Caught    the robot reaches the closest runner → the TEAM loses 1 heart, the robot
//             is knocked back and waits a moment ("Oh no!").
//   Level     when everyone has answered N questions, everybody stops, the LASER comes
//             (run to the safe zone with the tablet's joystick), then the next level:
//             a faster robot and less time per question.
//
// The quiz engine (server/game.js) runs the questions; this file only moves the runners.
// World units: the visible window is W × H; `dist` is how far along the track.

export const W = 1000, H = 560;
const KID_R = 24, BOT_R = 70;
const TOP = 70, BOTTOM = H - 40;              // the running lanes
const SCREEN_BOT = 150;                        // where the robot sits on the screen
const MAX_LEAD = 820;                          // nobody runs off the right edge
const START_GAP = 380;

// Balance (checked with tools/tune-race.mjs): robot speed per level, kids run a bit slower.
const LEVELS = {
  easy:   { speed: 32, perLevel: 0.07 },
  normal: { speed: 40, perLevel: 0.08 },
  hard:   { speed: 48, perLevel: 0.10 }
};
const KID_BASE = 0.92;                         // × robot speed, when not dashing
const DASH = { right: 95, fast: 30, boost: 260, rate: 320 };   // units; rate = extra units per second while dashing
const SLOW = { ms: 3000, mult: 0.2 };
const CATCH = { knock: 230, frozen: 1.6, shield: 2.2 };
const LASER_SPEED = 240;
export const BOOST_EVERY = 3, MAX_BOOSTS = 3;

export default {
  id: 'robot-race',
  name: 'Robot Race',
  pace: 'own',                                 // every child gets their own questions
  blurb: 'Everybody answers their own questions at their own speed and runs along a track. The robot chases from behind and goes for whoever is closest. 3 right answers in a row = a boost: use it, or help a friend! After every level, the laser comes, then the next level is faster.',
  settings: [
    { key: 'robotSpeed', label: 'Robot speed', live: true, default: 'normal',
      options: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }, { value: 'hard', label: 'Hard' }] },
    { key: 'hearts', label: 'Team hearts', live: false, default: 3,
      options: [1, 2, 3, 4, 5].map(n => ({ value: n, label: String(n) })) },
    { key: 'perLevel', label: 'Questions per level (each child)', live: false, default: 10,
      options: [5, 8, 10, 15].map(n => ({ value: n, label: String(n) })) },
    { key: 'levels', label: 'Levels', live: false, default: 3,
      options: [1, 2, 3, 4, 5].map(n => ({ value: n, label: String(n) })) },
    { key: 'laser', label: 'Laser between levels', live: true, default: 'on',
      options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] }
  ],
  create
};

function create({ settings, emit = () => {}, rnd = Math.random }) {
  let S = { ...settings };
  const kids = new Map();
  const bot = { dist: 0, y: H / 2, mode: 'sleep', frozen: 0 };
  let cam = 0;
  let hearts = S.hearts, maxHearts = S.hearts;
  let t = 0, level = 1;
  let zone = null, laserStage = null, ended = null;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const live = () => [...kids.values()].filter(k => k.on);
  const lv = () => LEVELS[S.robotSpeed] || LEVELS.normal;
  const robotSpeed = () => lv().speed * (1 + lv().perLevel * (level - 1));
  const laneFor = i => TOP + ((i * 0.618034) % 1) * (BOTTOM - TOP);   // spread lanes evenly
  let laneSeq = 0;

  /** The runner closest to the robot (the one it goes for). */
  function closest(except) {
    let best = null;
    for (const k of live()) if (k !== except && (!best || k.dist < best.dist)) best = k;
    return best;
  }

  function place(k, gap) {
    k.dist = bot.dist + gap;
    k.shield = t + 2.5;
  }

  return {
    pace: 'own',
    addPlayer(p) {
      if (kids.has(p.id)) return this.setConnected(p.id, true);
      const k = { id: p.id, name: p.name, avatar: p.avatar, on: true, dist: 0, y: laneFor(laneSeq++), lane: 0, dash: 0, slow: 0, shield: 0, done: false, zapped: 0, input: { x: 0, y: 0 }, sx: 0, step: rnd() * 6 };
      k.lane = k.y;
      place(k, START_GAP - 40 + rnd() * 80);
      kids.set(p.id, k);
    },
    removePlayer(id) { kids.delete(id); },
    setConnected(id, on) {
      const k = kids.get(id);
      if (!k || k.on === on) return;
      k.on = on;
      // Back after a sleep: put them safely behind the pack's middle, not in the robot's mouth.
      if (on && k.dist < bot.dist + 200) place(k, 260);
    },
    setSettings(s) { S = { ...S, ...s }; },

    start() {
      hearts = maxHearts = S.hearts;
      level = 1; ended = null; zone = null; laserStage = null;
      bot.dist = 0; bot.mode = 'sleep'; bot.frozen = 0; cam = bot.dist - SCREEN_BOT;
      for (const k of kids.values()) { place(k, START_GAP - 40 + rnd() * 80); Object.assign(k, { dash: 0, slow: 0, done: false, zapped: 0 }); }
    },

    onLevelStart(n) {
      level = n;
      for (const k of kids.values()) k.done = false;
      bot.mode = 'frozen'; bot.frozen = t + 1.5;
      emit({ kind: 'wake' });
    },

    /** One child answered (or ran out of time). speed: 1 = instant, 0 = at the buzzer. */
    onAnswer(id, { correct, speed = 0.5 }) {
      const k = kids.get(id);
      if (!k) return;
      if (correct) { k.dash += DASH.right + DASH.fast * clamp(speed, 0, 1); k.slow = 0; }
      else k.slow = t + SLOW.ms / 1000;
      emit({ kind: correct ? 'zoom' : 'oops', id });
    },

    /** A child finished this level's questions: they keep pace with the robot until the others finish. */
    setDone(id, done) { const k = kids.get(id); if (k) k.done = done; },

    /** "Use it": a big dash for me. */
    boost(id) {
      const k = kids.get(id);
      if (!k) return null;
      k.dash += DASH.boost; k.slow = 0;
      emit({ kind: 'boost', id });
      return id;
    },
    /** "Help a friend": the dash goes to the runner closest to the robot (not me). */
    give(fromId) {
      const from = kids.get(fromId);
      const to = closest(from);
      if (!from || !to) return null;
      to.dash += DASH.boost; to.slow = 0; to.shield = Math.max(to.shield, t + 1.5);
      emit({ kind: 'help', from: fromId, to: to.id });
      return to.id;
    },

    onTick(dt, phase) {
      t += dt;
      if (ended) { bot.dist += (ended === 'lost' ? 0 : 0); return; }
      if (phase === 'event' && laserStage) {
        // Laser: everybody moves on the visible screen with the joystick.
        if (laserStage !== 'active') return;
        for (const k of live()) {
          const m = Math.hypot(k.input.x, k.input.y);
          if (m < 0.15) continue;
          const s = Math.min(1, m);
          k.sx = clamp(k.sx + (k.input.x / m) * s * LASER_SPEED * dt, KID_R, W - KID_R);
          k.y = clamp(k.y + (k.input.y / m) * s * LASER_SPEED * dt, KID_R, H - KID_R);
        }
        // Runners gently push each other apart, so nobody hides behind a friend.
        const l = live();
        for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
          const a = l[i], b = l[j], dx = b.sx - a.sx, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01, min = KID_R * 2.6;
          if (d >= min) continue;
          const push = Math.min(min - d, 120 * dt) / 2;
          a.sx = clamp(a.sx - dx / d * push, KID_R, W - KID_R); a.y = clamp(a.y - dy / d * push, KID_R, H - KID_R);
          b.sx = clamp(b.sx + dx / d * push, KID_R, W - KID_R); b.y = clamp(b.y + dy / d * push, KID_R, H - KID_R);
        }
        return;
      }
      if (phase !== 'race') {
        // Waiting (get ready, level up): everybody jogs on the spot.
        cam += ((bot.dist - SCREEN_BOT) - cam) * Math.min(1, dt * 3);
        return;
      }
      const vR = robotSpeed();
      if (bot.frozen <= t) { bot.mode = 'chase'; bot.dist += vR * dt; }
      for (const k of kids.values()) {
        if (!k.on) continue;
        let v = k.done ? vR : vR * KID_BASE;
        if (k.slow > t) v *= SLOW.mult;
        if (k.dash > 0) { const d = Math.min(k.dash, DASH.rate * dt); k.dash -= d; k.dist += d; }
        k.dist += v * dt;
        k.dist = Math.min(k.dist, bot.dist + MAX_LEAD);
        k.y += (k.lane - k.y) * Math.min(1, dt * 2);
        k.step += dt * (k.dash > 0 ? 18 : 10);
      }
      cam += ((bot.dist - SCREEN_BOT) - cam) * Math.min(1, dt * 4);
      // The robot goes for the closest runner.
      const c = closest();
      if (c && bot.mode === 'chase' && c.shield <= t && bot.dist + BOT_R * 0.55 >= c.dist) {
        hearts = Math.max(0, hearts - 1);
        emit({ kind: 'catch', id: c.id, hearts });
        bot.mode = 'frozen'; bot.frozen = t + CATCH.frozen;
        bot.dist -= CATCH.knock;
        for (const k of live()) k.shield = Math.max(k.shield, t + CATCH.shield);
        c.dash += 120;
      }
    },

    /** Between levels: the laser (the engine asks; null = no event). */
    interlude() {
      if (S.laser === 'off' || ended || !live().length) return null;
      return { kind: 'laser', title: 'LASER!', warn: 3500, active: 8000, result: 3500 };
    },

    onEvent(stage) {
      laserStage = stage;
      if (stage === 'warn') {
        // Freeze the race; everybody gets screen coordinates for the joystick.
        for (const k of kids.values()) { k.sx = clamp(k.dist - cam, KID_R, W - KID_R); k.input = { x: 0, y: 0 }; k.zapped = 0; k.dash = 0; k.slow = 0; }
        const n = Math.max(1, live().length);
        const r = clamp(Math.sqrt(n) * KID_R * 2.6, 95, 190);
        // Away from the robot (left) and from where most runners are.
        const avg = live().reduce((s, k) => s + k.sx, 0) / n || W / 2;
        let best = null;
        for (let i = 0; i < 30; i++) {
          const z = { x: 330 + r + rnd() * (W - 360 - 2 * r), y: r + 20 + rnd() * (H - 2 * r - 40), r };
          const d = Math.abs(z.x - avg);
          if (d > 160 && d < 500) { best = z; break; }
          if (!best) best = z;
        }
        zone = best;
        bot.mode = 'charge';
        emit({ kind: 'laser-warn', zone });
      } else if (stage === 'active') emit({ kind: 'laser-go' });
      else if (stage === 'result') {
        const hit = live().filter(k => Math.hypot(k.sx - zone.x, k.y - zone.y) > zone.r - KID_R * 0.4);
        for (const k of hit) k.zapped = t + 3;
        if (hit.length) hearts = Math.max(0, hearts - 1);
        bot.mode = 'fire';
        emit({ kind: 'laser-fire', hit: hit.map(k => k.id), safe: live().length - hit.length, hearts, lostHeart: hit.length > 0 });
      } else {
        // Back to the race: screen position becomes track position again.
        for (const k of kids.values()) { k.dist = cam + k.sx; k.lane = clamp(k.y, TOP, BOTTOM); k.shield = t + 2; }
        laserStage = null; zone = null;
        bot.mode = 'frozen'; bot.frozen = t + 1.2;
      }
    },

    onInput(id, input) {
      const k = kids.get(id);
      if (!k || laserStage !== 'active') return;
      k.input = { x: clamp(Number(input?.x) || 0, -1, 1), y: clamp(Number(input?.y) || 0, -1, 1) };
    },
    controlsFor() { return laserStage === 'warn' || laserStage === 'active' ? { type: 'pad' } : null; },

    finish(won) {
      ended = won ? 'won' : 'lost';
      bot.mode = won ? 'sad' : 'dance';
      laserStage = null; zone = null;
    },
    status() { return { hearts, maxHearts, lost: hearts <= 0 }; },

    snapshot() {
      const c = closest();
      const lasering = !!laserStage;
      return {
        view: 'track', w: W, h: H, kidR: KID_R, botR: BOT_R, cam: Math.round(cam), level, ended,
        hearts, maxHearts, zone, laser: laserStage,
        bot: { x: Math.round(bot.dist - cam), y: Math.round(bot.y), mode: bot.frozen > t && bot.mode === 'frozen' ? 'frozen' : bot.mode },
        kids: [...kids.values()].map(k => ({
          id: k.id, name: k.name, avatar: k.avatar, on: k.on, done: k.done,
          x: Math.round(lasering ? k.sx : k.dist - cam), y: Math.round(k.y),
          gap: Math.round(k.dist - bot.dist), dash: k.dash > 0, slow: k.slow > t, shield: k.shield > t, zapped: k.zapped > t,
          target: !lasering && c === k, safe: zone ? Math.hypot(k.sx - zone.x, k.y - zone.y) <= zone.r - KID_R * 0.4 : undefined
        }))
      };
    },

    playerView(id) {
      const k = kids.get(id);
      if (!k) return null;
      const c = closest();
      const view = { gap: Math.round(k.dist - bot.dist), danger: c === k && k.dist - bot.dist < 260 };
      if (laserStage) {
        view.map = { w: W, h: H, zone, me: { x: Math.round(k.sx), y: Math.round(k.y) }, bot: { x: Math.round(bot.dist - cam), y: Math.round(bot.y) },
          others: live().filter(o => o !== k).map(o => [Math.round(o.sx), Math.round(o.y)]) };
        view.safe = zone ? Math.hypot(k.sx - zone.x, k.y - zone.y) <= zone.r - KID_R * 0.4 : false;
        view.zapped = k.zapped > t;
      }
      return view;
    },

    _debug: { kids, bot, get hearts() { return hearts; } }
  };
}
