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
//   Level     when everyone has answered N questions, everybody stops and goes to the
//             LASER ROOM (minigames/laser-room.js): 1–4 shots, each with new safe zones
//             (sometimes with a number = how many fit, sometimes with walls). Then the
//             next level: a faster robot and less time per question. After the last
//             level comes the FINAL LASER, then "You beat the teacher!".
//
// The quiz engine (server/game.js) runs the questions; this file only moves the runners.
// World units: the visible window is W × H; `dist` is how far along the track.

import { makeLayout, startSpots, evaluate, collide, patternFor, PATTERNS, PATTERN_NAMES, MOVE_MS } from './laser-room.js';

export const W = 1000, H = 560;
const KID_R = 24, BOT_R = 70;
const TOP = 70, BOTTOM = H - 40;              // the running lanes
const SCREEN_BOT = 150;                        // where the robot sits on the screen
const MAX_LEAD = 820;                          // nobody runs off the right edge
const START_GAP = 380;

// Balance (checked with tools/tune-race.mjs): robot speed per level, kids run a bit slower.
// The teacher can change it during the race (🐢 / 🐇 buttons).
export const LEVELS = {
  easy:     { speed: 32, perLevel: 0.07, label: 'Easy' },
  normal:   { speed: 40, perLevel: 0.08, label: 'Normal' },
  hard:     { speed: 48, perLevel: 0.10, label: 'Hard' },
  veryhard: { speed: 58, perLevel: 0.10, label: 'Very hard' },
  super:    { speed: 70, perLevel: 0.10, label: 'Super' }
};
export const SPEEDS = Object.keys(LEVELS);
// Children ALWAYS run a bit slower than the robot. Right answers don't speed you up (they only
// end a slow-down); wrong answers slow you down. Only a BOOST (3 right in a row) makes you faster
// than the robot, for about 2 seconds. Boost size is in "seconds of robot running".
const KID_BASE = 0.93;                         // × robot speed, when not boosting
const DASH = { boost: 6.5, rate: 3.5 };        // rate = extra × robot speed while boosting
const SLOW = { ms: 3000, mult: 0.2 };
const CATCH = { knock: 230, frozen: 1.6, shield: 2.2 };
const LASER_SPEED = 240;
export const BOOST_EVERY = 3, MAX_BOOSTS = 3;

export default {
  id: 'robot-race',
  name: 'Robot Race',
  pace: 'own',                                 // every child gets their own questions
  blurb: 'Everybody answers their own questions at their own speed and runs along a track. The robot chases from behind and goes for whoever is closest. 3 right answers in a row = a boost: use it, or help a friend! After every level everybody goes to the LASER ROOM (a few shots: get into the safe zones, sometimes with a number = how many fit, sometimes with walls), then the next level is faster.',
  settings: [
    { key: 'robotSpeed', label: 'Robot speed', live: true, default: 'normal',
      options: SPEEDS.map(v => ({ value: v, label: LEVELS[v].label })) },
    { key: 'hearts', label: 'Team hearts', live: false, default: 3,
      options: [1, 2, 3, 4, 5].map(n => ({ value: n, label: String(n) })) },
    { key: 'levelMinutes', label: 'Minutes per level', live: false, default: 3,
      options: [1, 2, 3, 4, 5, 7].map(n => ({ value: n, label: String(n) })) },
    { key: 'levels', label: 'Levels', live: false, default: 3,
      options: [1, 2, 3, 4, 5].map(n => ({ value: n, label: String(n) })) },
    { key: 'laser', label: 'Laser room after each level', live: true, default: 'on',
      options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] },
    { key: 'laserShots', label: 'Laser shots each time', live: true, default: 3,
      options: [1, 2, 3, 4].map(n => ({ value: n, label: String(n) })) },
    { key: 'laserTime', label: 'Laser: seconds to run to a zone', live: true, default: 'auto',
      options: [{ value: 'auto', label: 'Auto' }, ...[5, 8, 10, 15, 20, 30].map(n => ({ value: n, label: `${n} s` }))] },
    { key: 'laserStyle', label: 'Laser room', live: true, default: 'grow',
      options: [{ value: 'grow', label: 'Harder each level' }, ...PATTERNS.map(p => ({ value: p, label: PATTERN_NAMES[p] }))] }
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
  let laserStage = null, ended = null;
  let room = null;                 // the Laser Room: { pattern, shot, shots, layout, final }
  let lasers = 0;                  // laser rooms so far this game (the "grow" style uses it)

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
      // Joining while everybody is in the Laser Room: start in a free spot there.
      if (room) { const [sp] = startSpots(1, room.layout, KID_R, rnd); k.sx = sp.x; k.y = sp.y; k.trackDist = k.dist; k.trackLane = k.lane; }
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
      level = 1; ended = null; room = null; laserStage = null; lasers = 0;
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
      if (correct) k.slow = 0;              // right: no speed-up (only a boost makes you faster than the robot)
      else k.slow = t + SLOW.ms / 1000;
      emit({ kind: correct ? 'zoom' : 'oops', id });
    },

    /** A child finished this level's questions: they keep pace with the robot until the others finish. */
    setDone(id, done) { const k = kids.get(id); if (k) k.done = done; },

    /** Who "Help a friend" would help right now. */
    closestOther(id) { return closest(kids.get(id))?.id || null; },
    /** "Use it": a big dash for me. */
    boost(id) {
      const k = kids.get(id);
      if (!k) return null;
      k.dash += robotSpeed() * DASH.boost; k.slow = 0;
      emit({ kind: 'boost', id });
      return id;
    },
    /** "Help a friend": the dash goes to the runner closest to the robot (not me). */
    give(fromId) {
      const from = kids.get(fromId);
      const to = closest(from);
      if (!from || !to) return null;
      to.dash += robotSpeed() * DASH.boost; to.slow = 0; to.shield = Math.max(to.shield, t + 1.5);
      emit({ kind: 'help', from: fromId, to: to.id });
      return to.id;
    },

    onTick(dt, phase) {
      t += dt;
      if (ended) { bot.dist += (ended === 'lost' ? 0 : 0); return; }
      if (phase === 'event' && room) {
        // Laser Room: everybody moves with the joystick; walls stop them.
        if (laserStage !== 'active') return;
        const walls = room.layout.obstacles;
        for (const k of live()) {
          const m = Math.hypot(k.input.x, k.input.y);
          if (m < 0.15) continue;
          const s = Math.min(1, m);
          const p = { x: k.sx + (k.input.x / m) * s * LASER_SPEED * dt, y: k.y + (k.input.y / m) * s * LASER_SPEED * dt };
          collide(p, KID_R, walls);
          k.sx = p.x; k.y = p.y;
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
        for (const k of l) { const p = { x: k.sx, y: k.y }; collide(p, KID_R, walls); k.sx = p.x; k.y = p.y; }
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
        if (k.dash > 0) { const d = Math.min(k.dash, DASH.rate * vR * dt); k.dash -= d; k.dist += d; }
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

    /** After a level: the Laser Room (the engine asks; null = no laser). final = after the last level. */
    interlude({ final = false } = {}) {
      if (S.laser === 'off' || ended || !live().length) return null;
      const pattern = patternFor(S.laserStyle || 'grow', lasers + 1);
      return { kind: 'laser', title: final ? 'FINAL LASER!' : 'LASER!', final, pattern, patternName: PATTERN_NAMES[pattern],
        shots: S.laserShots || 3, warn: 4000, active: Number(S.laserTime) > 0 ? S.laserTime * 1000 : MOVE_MS[pattern], result: 3000 };
    },

    /** The engine moves the laser on: 'warn' (a new shot) → 'active' → 'result' → … → 'done'. */
    onEvent(stage, info = {}) {
      laserStage = stage;
      if (stage === 'warn') {
        if (!room) {
          // Into the Laser Room: remember everybody's place on the track for later.
          lasers++;
          const pattern = info.pattern || patternFor(S.laserStyle || 'grow', lasers);
          room = { pattern, shot: 0, shots: info.shots || 1, final: !!info.final, layout: null };
          for (const k of kids.values()) { k.trackDist = k.dist; k.trackLane = k.lane; k.dash = 0; k.slow = 0; }
          room.layout = makeLayout(pattern, live().length, rnd, KID_R);
          const spots = startSpots(kids.size, room.layout, KID_R, rnd);
          [...kids.values()].forEach((k, i) => { k.sx = spots[i].x; k.y = spots[i].y; });
        } else {
          // Next shot: new zones (and walls); everybody starts from where they stand.
          room.layout = makeLayout(room.pattern, live().length, rnd, KID_R, live().map(k => ({ x: k.sx, y: k.y })));
          for (const k of kids.values()) { const p = { x: k.sx, y: k.y }; collide(p, KID_R, room.layout.obstacles); k.sx = p.x; k.y = p.y; }
        }
        room.shot++;
        room.result = null;
        for (const k of kids.values()) { k.input = { x: 0, y: 0 }; k.zapped = 0; }
        bot.mode = 'charge';
        emit({ kind: 'laser-warn', shot: room.shot, shots: room.shots, pattern: room.pattern, zones: room.layout.zones, obstacles: room.layout.obstacles });
      } else if (stage === 'active') emit({ kind: 'laser-go', shot: room.shot });
      else if (stage === 'result') {
        const ev = evaluate(live().map(k => ({ id: k.id, x: k.sx, y: k.y })), room.layout, KID_R);
        for (const id of ev.hit) kids.get(id).zapped = t + 3;
        if (!ev.safe) hearts = Math.max(0, hearts - 1);
        room.result = ev;
        bot.mode = 'fire';
        emit({ kind: 'laser-fire', shot: room.shot, shots: room.shots, hit: ev.hit, out: ev.out, crowded: ev.crowded, over: ev.over,
          safe: live().length - ev.hit.length, hearts, lostHeart: !ev.safe });
      } else {
        // Out of the room: everybody back to their own place on the track.
        for (const k of kids.values()) {
          if (k.trackDist !== undefined) { k.dist = k.trackDist; k.lane = k.trackLane; k.y = k.trackLane; }
          k.shield = t + 2.5; k.zapped = 0;
        }
        laserStage = null; room = null;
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
      laserStage = null; room = null;
    },
    status() { return { hearts, maxHearts, lost: hearts <= 0 }; },

    snapshot() {
      const c = closest();
      if (room) {
        // The Laser Room: no robot, no track.
        const here = live().map(k => ({ id: k.id, x: k.sx, y: k.y }));
        const ev = room.result || evaluate(here, room.layout, KID_R);
        return {
          view: 'room', w: W, h: H, kidR: KID_R, level, ended, hearts, maxHearts, laser: laserStage,
          room: { pattern: room.pattern, name: PATTERN_NAMES[room.pattern], shot: room.shot, shots: room.shots, final: room.final },
          zones: room.layout.zones.map((z, i) => ({ ...z, count: ev.counts[i], over: ev.over.includes(i) })),
          obstacles: room.layout.obstacles,
          bot: { mode: bot.mode },
          kids: [...kids.values()].map(k => ({
            id: k.id, name: k.name, avatar: k.avatar, on: k.on, x: Math.round(k.sx), y: Math.round(k.y),
            zapped: k.zapped > t, safe: k.on ? ev.where.get(k.id) >= 0 && !ev.over.includes(ev.where.get(k.id)) : undefined
          }))
        };
      }
      return {
        view: 'track', w: W, h: H, kidR: KID_R, botR: BOT_R, cam: Math.round(cam), level, ended,
        hearts, maxHearts, zone: null, laser: null,
        bot: { x: Math.round(bot.dist - cam), y: Math.round(bot.y), mode: bot.frozen > t && bot.mode === 'frozen' ? 'frozen' : bot.mode },
        kids: [...kids.values()].map(k => ({
          id: k.id, name: k.name, avatar: k.avatar, on: k.on, done: k.done,
          x: Math.round(k.dist - cam), y: Math.round(k.y),
          gap: Math.round(k.dist - bot.dist), dash: k.dash > 0, slow: k.slow > t, shield: k.shield > t, zapped: false,
          target: c === k
        }))
      };
    },

    playerView(id) {
      const k = kids.get(id);
      if (!k) return null;
      const c = closest();
      const view = { gap: Math.round(k.dist - bot.dist), danger: c === k && k.dist - bot.dist < 260 };
      if (room) {
        const ev = room.result || evaluate(live().map(o => ({ id: o.id, x: o.sx, y: o.y })), room.layout, KID_R);
        const i = ev.where.get(k.id) ?? -1;
        view.map = { w: W, h: H, me: { x: Math.round(k.sx), y: Math.round(k.y) },
          zones: room.layout.zones.map((z, j) => ({ x: z.x, y: z.y, r: z.r, cap: z.cap, count: ev.counts[j], over: ev.over.includes(j) })),
          obstacles: room.layout.obstacles,
          others: live().filter(o => o !== k).map(o => [Math.round(o.sx), Math.round(o.y)]) };
        view.status = i < 0 ? 'out' : ev.over.includes(i) ? 'over' : 'safe';
        view.safe = view.status === 'safe';
        view.zapped = k.zapped > t;
        view.shot = room.shot; view.shots = room.shots; view.pattern = room.pattern;
      }
      return view;
    },

    _debug: { kids, bot, get hearts() { return hearts; }, get room() { return room; } }
  };
}
