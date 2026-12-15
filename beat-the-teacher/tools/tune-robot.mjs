// Balance check for Robot Run: simulates whole games with kids who answer right
// with a given probability, and prints how many hearts the robot takes.
// Run: node tools/tune-robot.mjs
import rr from '../minigames/robot-run.js';

function seeded(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }; }

function game({ speed, kids, acc, questions = 10, seed = 1, qTime = 10, reveal = 5 }) {
  const rnd = seeded(seed);
  let catches = 0;
  const mg = rr.create({ settings: { robotSpeed: speed, hearts: 99, laserEvery: 0 }, rnd, emit: fx => { if (fx.kind === 'catch') catches++; } });
  for (let i = 0; i < kids; i++) mg.addPlayer({ id: 'k' + i, name: 'k' + i, avatar: 'cat' });
  mg.start();
  const dt = 0.05;
  for (let q = 0; q < questions; q++) {
    mg.onQuestionStart();
    for (let s = 0; s < qTime; s += dt) mg.onTick(dt, 'question');
    mg.onQuestionResult([...Array(kids)].map((_, i) => { const a = typeof acc === 'function' ? acc(i) : acc; const c = rnd() < a; return { id: 'k' + i, answered: true, correct: c, speed: 0.3 + rnd() * 0.6 }; }));
    for (let s = 0; s < reveal; s += dt) mg.onTick(dt, 'reveal');
  }
  return catches;
}
for (const speed of ['easy', 'normal', 'hard']) {
  const row = [];
  for (const [label, acc] of [['all right', 1], ['90%', 0.9], ['75%', 0.75], ['50%', 0.5], ['25%', 0.25]]) {
    let total = 0; const runs = 8;
    for (let s = 1; s <= runs; s++) total += game({ speed, kids: 12, acc, seed: s * 77 });
    row.push(`${label}: ${(total / runs).toFixed(1)}`);
  }
  console.log(speed.padEnd(7), 'hearts lost in 10 questions, 12 kids →', row.join('  '));
}
