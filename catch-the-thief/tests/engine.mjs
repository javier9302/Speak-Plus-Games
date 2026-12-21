// Catch the Thief: rules test in Node (no browser).
// Run: node catch-the-thief/tests/engine.mjs
// Makes thousands of cases for every team size and level, checks each one can be solved
// (exactly one right country, exactly one suspect left) and plays it through.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkData } from '../js/data.js';
import { TEAM, COST, deadline, clockText } from '../js/rules.js';
import * as E from '../js/engine.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const D = Object.fromEntries(['countries', 'places', 'wordpacks', 'puzzles', 'suspects', 'askplace', 'stories']
  .map(f => [f, JSON.parse(fs.readFileSync(path.join(DIR, f + '.json'), 'utf8'))]));
checkData(D);
const fail = m => { throw new Error(m); };
const eq = (a, b, m) => { if (a !== b) fail(`${m}: got ${a}, expected ${b}`); };

// Design tables
const DEADLINE = { 1: 'Tuesday 9 AM', 2: 'Tuesday 12 PM', 3: 'Tuesday 3 PM', 4: 'Tuesday 7 PM' };
for (const n of [1, 2, 3, 4]) eq(clockText(deadline(n)), DEADLINE[n], `deadline size ${n}`);
eq(clockText(0), 'Monday 9 AM', 'start');
eq(clockText(5), 'Monday 2 PM', 'clock');

// Seeded random so a failure can be repeated
let seed = 1;
const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const packsOn = Object.fromEntries(D.wordpacks.packs.map(p => [p.id, true]));

let cases = 0;
for (const size of [1, 2, 3, 4]) for (const level of ['easy', 'hard']) for (let i = 0; i < 1500; i++) {
  const S = { size, level, packs: packsOn, newWords: i % 3 ? [] : ['robot'] };
  const C = E.makeCase(D, S, { rng });
  const bad = E.checkCase(D, C);
  if (bad.length) fail(`size ${size} ${level}: ${bad.join('; ')}`);
  const t = TEAM[size];
  eq(C.countries.length, t.countries, 'countries');
  for (const k of C.countries) eq(k.places.length, t.places, 'places');
  // Every place has an owner in the team, and each student has the right number of places.
  const per = Array(size).fill(0);
  for (const k of C.countries) for (const p of k.places) per[p.owner]++;
  for (const n of per) eq(n, t.places / size * t.countries, 'places per student');
  if (level === 'easy' && C.countries.some(k => k.places.some(p => p.puzzle.level === 'hard'))) fail('hard puzzle in Easy');
  // Thief clue counts per country (design: 3 places → 1, 4 → 2, last → 3 or 4)
  C.countries.forEach((k, ci) => {
    const n = k.places.filter(p => p.clue.type === 'thief').length;
    eq(n, ci === C.countries.length - 1 ? t.places : t.places - 2, 'thief clues');
  });
  // Clue order: the first thief clues are gender, hair, shirt
  // (places are shuffled inside a country, so sort each country's clues before comparing)
  const rank = f => E.FEATURES.indexOf(f);
  const order = C.countries.flatMap(k => k.places.map(p => p.clue).filter(c => c.type === 'thief' && c.variant === 0 && c.feature !== 'mark')
    .map(c => c.feature).sort((a, b) => rank(a) - rank(b)));
  const want = E.FEATURES.slice(0, order.length);
  if (order.join() !== want.join()) fail('clue order ' + order);
  // Play it perfectly: visit everything, answer right, travel right, arrest the thief.
  for (;;) {
    E.country(C).places.forEach((p, pi) => { E.visit(C, pi); E.answer(C, pi, true); });
    if (E.isLast(C)) break;
    if (!E.travel(C, C.route[C.at + 1]).ok) fail('right country refused');
  }
  eq(C.hours, t.countries * t.places + (t.countries - 1) * COST.travel, 'hours for a perfect case');
  if (C.hours > C.deadline) fail('a perfect case runs out of time');
  if (!E.arrest(C, C.thief).ok || C.result !== 'caught') fail('arrest');
  cases++;
}

// Costs: wrong answer, wrong country, wrong arrest, escape
{
  const C = E.makeCase(D, { size: 3, level: 'easy', packs: packsOn }, { rng });
  eq(E.visit(C, 0), 1, 'visit'); eq(E.visit(C, 0), 0, 'second visit free');
  eq(E.answer(C, 0, false), 2, 'wrong answer size 3');
  const wrong = E.country(C).options.find(o => o !== C.route[1]);
  eq(E.travel(C, wrong).cost, 6, 'wrong country'); eq(C.at, 0, 'stayed');
  const bad = C.lineup.find(id => id !== C.thief);
  eq(E.arrest(C, bad).cost, 3, 'wrong arrest');
  if (!C.flipped.includes(bad)) fail('wrong suspect not flipped');
  eq(C.hours, 12, 'hours');
  C.hours = C.deadline; E.arrest(C, C.lineup.find(id => id !== C.thief && id !== bad));
  eq(C.result, null, 'a wrong arrest never lets the thief escape');
  C.hours = C.deadline; E.answer(C, 0, false);
  eq(C.result, 'escaped', 'past the deadline');
  const C1 = E.makeCase(D, { size: 1, level: 'easy', packs: packsOn }, { rng });
  E.visit(C1, 0); eq(E.answer(C1, 0, false), 1, 'wrong answer size 1');
}

// Board mode and the ask place
{
  const C = E.makeCase(D, { size: 2, level: 'easy', packs: packsOn }, { rng });
  eq(E.teacherOk(C, 0), 0, '"Teacher said OK" is free'); eq(E.country(C).places[0].board, true, 'board step remembered');
  eq(E.ask(C), 0, 'ask place locked before the places are done'); eq(E.country(C).asked, false, 'not asked');
  E.country(C).places.forEach((p, pi) => { E.visit(C, pi); E.answer(C, pi, true); });
  const h = C.hours;
  eq(E.canAsk(C), true, 'ask place open'); eq(E.ask(C), 3, 'ask place +3 h'); eq(C.hours, h + 3, 'hours after asking');
  eq(E.ask(C), 0, 'one visit per country'); eq(C.hours, h + 3, 'second ask free and refused');
  E.travel(C, C.route[1]);
  eq(E.country(C).asked, false, 'new country: ask place again');
  E.country(C).places.forEach((p, pi) => { E.visit(C, pi); E.answer(C, pi, true); });
  C.hours = C.deadline - 1; E.ask(C);
  eq(C.result, 'escaped', 'the ask place can run out the clock');
}
console.log(`Catch the Thief engine: ${cases} cases made, checked and played. All good.`);
