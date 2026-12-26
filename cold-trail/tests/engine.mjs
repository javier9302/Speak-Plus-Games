// node cold-trail/tests/engine.mjs — content checks, then thousands of cases made, checked and played.
import fs from 'node:fs';
import * as E from '../js/engine.js';
const rd = n => JSON.parse(fs.readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const D = { cities: rd('cities').cities, facts: rd('facts').facts, suspects: rd('suspects'), story: rd('story') };
const fail = m => { console.error('FAIL', m); process.exit(1); };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${m}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };

// Content
eq(D.cities.length, 40, 'cities'); eq(D.suspects.suspects.length, 20, 'suspects');
const bare = c => c.country.replace(/^the /, '');
for (const c of D.cities) {
  eq(c.easy.length, 4, c.id + ' easy clues');
  eq(c.starter.clues.length, 2, c.id + ' starter clues');
  for (const t of c.starter.clues) { if (t.split(/[.!?] /).some(x => x.split(' ').length > 18)) fail(`${c.id} starter clue is too long: ${t}`); if (t.includes(c.name)) fail(`${c.id} names itself: ${t}`); }
  for (const t of [...c.easy, c.arrive]) for (const w of [c.name, bare(c)]) if (t.toLowerCase().includes(w.toLowerCase())) fail(`${c.id} names itself: ${t}`);
}
const ids = D.cities.map(c => c.id);
for (const f of D.facts) {
  if (f.cities.length < 2) fail(f.id + ' fits only one city');
  for (const c of [...f.cities, ...f.unsure]) if (!ids.includes(c)) fail(`${f.id}: ${c}?`);
  for (const t of f.text) for (const c of D.cities) if (new RegExp(`\\b(${c.name}|${bare(c)})\\b`, 'i').test(t)) fail(`${f.id} names ${c.name}`);
}
for (const t of E.TRAITS) {
  const n = {}; for (const s of D.suspects.suspects) n[s[t]] = (n[s[t]] || 0) + 1;
  eq(Object.keys(n).sort(), Object.keys(D.suspects.options[t]).sort(), t); eq(Object.values(n), [5, 5, 5, 5], t + ' five times each');
}
const share = (a, b) => E.TRAITS.filter(t => a[t] === b[t]).length;
for (const a of D.suspects.suspects) for (const b of D.suspects.suspects) if (a !== b && share(a, b) > 2) fail(`${a.name} and ${b.name} share 3 traits`);

// The week
eq(E.WEEK, 92, 'hours'); eq(E.clock(0), { day: 'Monday', time: '9:00' }, 'start'); eq(E.clock(13), { day: 'Tuesday', time: '8:00' }, 'night');
eq(E.clock(92), { day: 'Sunday', time: '17:00' }, 'end');
eq(E.readCode(' e k7m2p '), 'E-K7M2P', 'code'); eq(E.readCode('X-12345'), null, 'bad code'); eq(E.levelOf(E.readCode('s-abcde')), 'starter', 'starter code');

for (const [k, v] of Object.entries(D.story)) if (v.easy && !v.starter) fail(`story.${k} has no starter text`);
// The same codes must keep giving the same cases: teachers have already handed them out.
eq(E.makeCase(D, 'E-K7M2P').stops.map(s => s.city), ['seo', 'kat', 'mar', 'ban', 'mon'], 'E-K7M2P'); eq(E.makeCase(D, 'D-QW9XZ').thief, 7, 'D-QW9XZ');
// Cases
const visits = {}, thieves = {}; let most = { starter: 0, easy: 0, hard: 0 };
for (let n = 0; n < 12000; n++) {
  const level = ['starter', 'easy', 'hard'][n % 3], code = E.newCode(level), C = E.makeCase(D, code);
  const bad = E.checkCase(D, C); if (bad.length) fail(code + ' ' + bad.join('; '));
  if (n % 40 === 0) eq(E.makeCase(D, code), C, 'same code, same case');
  C.stops.forEach(s => { visits[s.city] = (visits[s.city] || 0) + 1; }); thieves[C.thief] = 1;
  // Play it perfectly, asking everybody: it must fit in the week with room for the promised mistakes.
  const S = E.start(code);
  const spare = { starter: 3, easy: 2, hard: 1 }[level];
  for (let i = 0; i < C.stops.length; i++) {
    for (const p of [0, 1, 2]) if (!E.interview(D, C, S, p)) fail(code + ' too late');
    if (i < spare) {
      E.fly(C, S, C.stops[i].options.find(o => o !== C.stops[i + 1].city));
      if (!S.off || E.placesHere(D, C, S).some(p => p.clue.kind !== 'cold')) fail('wrong city');
      E.fly(C, S, C.stops[i].city); if (S.off) fail('back on the trail');
    }
    if (i < C.stops.length - 1) E.fly(C, S, C.stops[i + 1].city);
  }
  eq(E.lairFound(C, S), true, 'lair'); E.warrant(S, C.thief);
  most[level] = Math.max(most[level], S.hours);
  eq(E.arrest(C, S), 'caught', code);
  eq(S.wrong, spare, 'wrong flights');
}
eq(Object.keys(visits).length, 40, 'every city is used'); eq(Object.keys(thieves).length, 20, 'every suspect is used');
// Losing
{
  const code = E.newCode('easy'), C = E.makeCase(D, code), end = w => { const S = E.start(code); S.at = 4; [0, 1, 2].forEach(i => E.interview(D, C, S, i)); if (w) E.warrant(S, w); return E.arrest(C, S); };
  eq(end(null), 'nowarrant', 'no warrant'); eq(end(C.thief % 20 + 1), 'wrongname', 'wrong name');
  const S = E.start(code); S.hours = 91; E.interview(D, C, S, 0); eq(S.status, 'late', 'time up');
  const Z = E.start(code); Z.hours = 90; E.interview(D, C, Z, 0); eq(Z.hours, 92, '0 hours left'); eq(E.checkTime(C, Z), 'late', 'the case ends at 0 hours');
  const L = E.start(code); L.at = 4; L.hours = 86; [0, 1, 2].forEach(i => E.interview(D, C, L, i)); eq(E.checkTime(C, L), 'open', 'an arrest is possible at 0 hours');
  let threw = false; try { E.fly(C, S, C.stops[0].options[0]); } catch { threw = true; } eq(threw, true, 'closed case');
}
console.log(`Cold Trail engine: 12000 cases made, checked and solved. Longest with every interview and the spare mistakes: Starter ${most.starter} h, Easy ${most.easy} h, Difficult ${most.hard} h of ${E.WEEK}.`);
