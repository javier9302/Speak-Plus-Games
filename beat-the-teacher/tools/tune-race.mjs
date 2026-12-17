// Balance check for Robot Race: simulates whole races with children who answer at their
// own speed and accuracy, and prints how many hearts the robot takes.
// Run: node tools/tune-race.mjs
import rr, { BOOST_EVERY } from '../minigames/robot-race.js';

function seeded(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }; }

function race({ speed, kids = 12, acc, secs = [4, 12], perLevel = 10, levels = 3, seed = 1, time = 20, help = 0.5 }) {
  const rnd = seeded(seed);
  let catches = 0;
  const mg = rr.create({ settings: { robotSpeed: speed, hearts: 99, laser: 'off' }, rnd, emit: f => { if (f.kind === 'catch') catches++; } });
  const K = [...Array(kids)].map((_, i) => ({ id: 'k' + i, pace: secs[0] + rnd() * (secs[1] - secs[0]), acc: typeof acc === 'function' ? acc(i) : acc }));
  for (const k of K) mg.addPlayer({ id: k.id, name: k.id, avatar: 'cat' });
  mg.start();
  const dt = 0.05;
  for (let L = 1; L <= levels; L++) {
    const limit = Math.max(6, Math.round(time * 0.85 ** (L - 1)));
    mg.onLevelStart(L);
    for (const k of K) { k.done = 0; k.next = 1.5 + Math.min(limit, k.pace * (0.6 + rnd() * 0.8)); k.streak = 0; mg.setDone(k.id, false); }
    let tt = 0;
    while (K.some(k => k.done < perLevel)) {
      tt += dt;
      mg.onTick(dt, 'race');
      for (const k of K) {
        if (k.done >= perLevel || tt < k.next) continue;
        const took = Math.min(limit, k.pace * (0.6 + rnd() * 0.8));
        const timeout = took >= limit;
        const right = !timeout && rnd() < k.acc;
        mg.onAnswer(k.id, { correct: right, speed: 1 - took / limit });
        k.streak = right ? k.streak + 1 : 0;
        if (right && k.streak % BOOST_EVERY === 0) { if (rnd() < help) mg.give(k.id); else mg.boost(k.id); }
        k.done++;
        if (k.done >= perLevel) mg.setDone(k.id, true);
        k.next = tt + 1.5 + Math.min(limit, k.pace * (0.6 + rnd() * 0.8));
      }
    }
  }
  return catches;
}

const cases = [['90% right', 0.9], ['75%', 0.75], ['60%', 0.6], ['50%', 0.5]];
for (const speed of ['easy', 'normal', 'hard']) {
  const row = [];
  for (const [label, acc] of cases) {
    let total = 0; const runs = 10;
    for (let s = 1; s <= runs; s++) total += race({ speed, acc, seed: s * 31 });
    row.push(`${label}: ${(total / runs).toFixed(1)}`);
  }
  console.log(speed.padEnd(7), 'hearts lost, 12 kids, 3 levels × 10 →', row.join('  '));
}
let slow = 0; for (let s = 1; s <= 10; s++) slow += race({ speed: 'normal', acc: 0.8, secs: [8, 18], seed: s * 7 });
console.log('normal, slow readers (8–18 s per answer), 80% right →', (slow / 10).toFixed(1));
let mixed = 0; for (let s = 1; s <= 10; s++) mixed += race({ speed: 'normal', acc: i => (i < 3 ? 0.4 : 0.85), seed: s * 13 });
console.log('normal, 3 struggling kids (40%) + 9 good (85%) →', (mixed / 10).toFixed(1), ' (no helping:', (() => { let m = 0; for (let s = 1; s <= 10; s++) m += race({ speed: 'normal', acc: i => (i < 3 ? 0.4 : 0.85), seed: s * 13, help: 0 }); return (m / 10).toFixed(1); })() + ')');
