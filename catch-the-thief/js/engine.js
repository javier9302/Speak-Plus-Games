// The case: generator, actions and checks. No DOM, so the tests run it in Node.
// Numbers come from rules.js; words, countries and suspects from data/*.json (passed in as D).
import { TEAM, COST, deadline, ownerOf } from './rules.js';

export const LINEUP = 6;
// Clue order from the design: he/she, hair colour, shirt colour first; glasses and hat next;
// the unique mark only in the last country.
export const FEATURES = ['gender', 'hair', 'shirt', 'glasses', 'hat'];
const REPEAT_ORDER = ['hair', 'shirt', 'gender', 'glasses', 'hat', 'mark'];

const pick = (a, rng) => a[Math.floor(rng() * a.length)];
export function shuffle(a, rng = Math.random) {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}
const sameColours = (a, b) => [...a.flagColours].sort().join() === [...b.flagColours].sort().join();

// ---------- puzzles ----------
export function puzzlePool(D, S) {
  const pool = {};
  for (const p of D.wordpacks.packs) {
    if (!S.packs?.[p.id]) continue;
    const items = p.id === 'new'
      ? (S.newWords || []).map(w => ({ say: w, text: '{}', answer: w, ask: 'Listen!' }))
      : (D.puzzles.puzzles[p.id] || []).filter(q => S.level === 'hard' || q.level !== 'hard');
    if (items.length) pool[p.id] = items;
  }
  return pool;
}

function puzzlePicker(D, S, rng) {
  const pool = puzzlePool(D, S);
  const used = new Set();
  return () => {
    // pick a pack first, so every pack that is on comes up about as often
    for (const pack of shuffle(Object.keys(pool), rng)) {
      const free = pool[pack].map((q, i) => i).filter(i => !used.has(pack + i));
      if (!free.length) continue;
      const i = pick(free, rng);
      used.add(pack + i);
      return { pack, ...pool[pack][i] };
    }
    used.clear(); // every puzzle used once: start again
    const pack = pick(Object.keys(pool), rng);
    return { pack, ...pick(pool[pack], rng) };
  };
}

// ---------- thief clues ----------
// Which thief feature each thief-clue slot gets, country by country.
// The boss case passes the features its own clues may use and mark = false (see bossFeatures).
export function thiefPlan(size, features = FEATURES, mark = true) {
  const t = TEAM[size];
  const queue = FEATURES.filter(f => features.includes(f));
  const given = [];
  let r = 0;
  const repeat = () => {
    const order = REPEAT_ORDER.filter(f => given.some(g => g.feature === f));
    const feature = order[r++ % order.length];
    // said the other way; a feature said many times (boss case) switches between the two ways
    return { feature, variant: given.filter(g => g.feature === feature).length % 2 };
  };
  const take = () => {
    const c = queue.length ? { feature: queue.shift(), variant: 0 } : repeat();
    given.push(c);
    return c;
  };
  const plan = [];
  for (let i = 0; i < t.countries; i++) {
    const last = i === t.countries - 1;
    if (!last) plan.push(Array.from({ length: t.places - 2 }, take));
    else if (!mark) plan.push(Array.from({ length: t.places }, take));
    else {
      const mark = { feature: 'mark', variant: 0 };
      given.push(mark);
      plan.push([mark, ...Array.from({ length: t.places - 1 }, take)]);
    }
  }
  return plan;
}

export function matches(s, clue, thief) {
  switch (clue.feature) {
    case 'gender': return s.gender === thief.gender;
    case 'hair': return s.gender === thief.gender && s.length === thief.length && s.hair === thief.hair;
    case 'shirt': return s.shirt === thief.shirt;
    case 'glasses': return s.glasses === thief.glasses;
    case 'hat': return s.hat === thief.hat;
    case 'mark': return s.mark === thief.mark;
    default: return true;
  }
}

// ---------- the boss case ----------
// The boss case must need the Boss File (design: "its thief clues plus the Boss File narrow the
// lineup down to the boss"). So it gives no unique mark, its own clues use only some features, and
// the lineup has a look-alike that fits all of them: only the Boss File tells the two apart.
// Every clue sentence says he/she, so gender is always one of the case's features.
const fitsAll = (s, feats, boss) => feats.every(f => matches(s, { feature: f }, boss));
function subsets(a) { return a.reduce((all, x) => all.concat(all.map(r => [...r, x])), [[]]); }

// The features the boss case's own clues may use, or null if no lineup can make the Boss File needed.
// Prefers features the Boss File doesn't already have, then more features; ties are random.
export function bossFeatures(D, bossId, file, rng = Math.random) {
  const sus = D.suspects.suspects, boss = sus.find(s => s.id === bossId);
  const inFile = file.map(c => c.feature);
  let best = [], score = -1;
  for (const fc of shuffle(subsets(FEATURES), rng)) {
    if (!fc.includes('gender')) continue;
    const both = [...new Set([...fc, ...inFile])];
    const others = sus.filter(s => s !== boss);
    if (others.some(s => fitsAll(s, both, boss))) continue;          // the file can't pick the boss
    if (!others.some(s => fitsAll(s, fc, boss))) continue;           // no look-alike: file not needed
    const sc = fc.filter(f => !inFile.includes(f)).length * 10 + fc.length;
    if (sc > score) { best = fc; score = sc; }
  }
  return score < 0 ? null : best;
}

// Boss order for a new game: gender last (every clue already says he/she), and every Boss File
// size the game can reach must allow a boss case that needs it.
function bossOrderFor(D, boss, cases, rng) {
  for (let i = 0; i < 100; i++) {
    const order = [...shuffle(FEATURES.filter(f => f !== 'gender'), rng), 'gender'];
    const ok = Array.from({ length: cases }, (_, k) => k + 1)
      .every(k => bossFeatures(D, boss, order.slice(0, k).map(feature => ({ feature })), rng));
    if (ok) return order;
  }
  return null;
}

// ---------- the case ----------
export function makeCase(D, S, { rng = Math.random, no = 1, thiefId = null, avoid = [], mustInLineup = [], boss = false, extraClues = [] } = {}) {
  for (let tries = 0; tries < 200; tries++) {
    // boss case: only some features in its own clues, no mark (old saves that can't do this play as before)
    const feats = boss ? bossFeatures(D, thiefId, extraClues, rng) : null;
    const C = tryCase(D, S, rng, no, thiefId, avoid, mustInLineup, feats, extraClues);
    C.boss = boss;
    if (feats) C.needsFile = true;
    if (extraClues.length) C.extraClues = extraClues;
    if (!checkCase(D, C).length) return C;
  }
  throw new Error('Could not make a case that can be solved. Check the data files.');
}

function tryCase(D, S, rng, no, thiefId, avoid, mustInLineup, feats = null, file = []) {
  const size = S.size;
  const t = TEAM[size];
  const all = D.countries.countries;
  const route = shuffle(all, rng).slice(0, t.countries).map(c => c.id);
  const sus = D.suspects.suspects;
  const thief = thiefId ? sus.find(s => s.id === thiefId) : pick(sus.filter(s => !avoid.includes(s.id)), rng);
  // Lineup: the thief plus 5 others; at least 2 of the same gender so the first clues matter.
  const others = shuffle(sus.filter(s => s.id !== thief.id), rng);
  const must = others.filter(s => mustInLineup.includes(s.id));
  const same = others.filter(s => s.gender === thief.gender && !must.includes(s));
  const rest = others.filter(s => !must.includes(s) && !same.slice(0, 2).includes(s));
  let lineup = shuffle([thief, ...must, ...same.slice(0, 2), ...rest].slice(0, LINEUP), rng).map(s => s.id);
  if (feats) {
    // 1 or 2 look-alikes that fit the case's clues but not the Boss File, then anyone the two can rule out
    const both = [...new Set([...feats, ...file.map(c => c.feature)])];
    const alike = others.filter(s => fitsAll(s, feats, thief) && !fitsAll(s, both, thief)).slice(0, 1 + Math.floor(rng() * 2));
    const fill = others.filter(s => !alike.includes(s) && !fitsAll(s, both, thief));
    lineup = shuffle([thief, ...alike, ...fill].slice(0, LINEUP), rng).map(s => s.id);
  }

  const nextPuzzle = puzzlePicker(D, S, rng);
  const plan = feats ? thiefPlan(size, feats, false) : thiefPlan(size);
  const countries = route.map((id, ci) => {
    const last = ci === route.length - 1;
    const clues = [...(last ? [] : [{ type: 'flag', country: route[ci + 1] }, { type: 'thing', country: route[ci + 1], n: Math.floor(rng() * famous(all.find(k => k.id === route[ci + 1])).length) }]),
      ...plan[ci].map(c => ({ type: 'thief', ...c }))];
    const places = shuffle(D.places.places, rng).slice(0, t.places);
    const order = shuffle(clues, rng);
    return {
      id,
      places: places.map((p, pi) => ({ id: p.id, owner: ownerOf(pi, size), puzzle: nextPuzzle(), clue: order[pi], state: 'new', tries: 0 })),
      options: last ? null : travelOptions(all, route, ci, rng),
      tried: [],
      asked: false,
    };
  });
  const story = pick(D.stories.stolen, rng);
  return {
    no, size, level: S.level, story, thief: thief.id, lineup, route, countries,
    at: 0, hours: 0, deadline: deadline(size), view: { name: 'intro' },
    flipped: [], file: [], wrongArrests: [], result: null,
  };
}

// A country's famous things: `thing` and the optional `more`. A clue says which one it shows (n).
export const famous = k => [k.thing, ...(k.more || [])];

// ---------- the game: helpers, then the boss ----------
// At the start the boss is picked in secret. Each caught helper "talks": one boss feature goes into
// the Boss File. After S.cases helpers comes the boss case. The clock resets for every case.
export function startGame(D, S, rng = Math.random) {
  for (;;) {
    const boss = pick(D.suspects.suspects, rng).id;
    const bossOrder = bossOrderFor(D, boss, S.cases || 0, rng);
    if (bossOrder) return { boss, bossOrder, bossFile: [], caught: [], won: false };
  }
}

export const isBossCase = (G, no) => no > G.settings.cases;
export const caseCount = G => G.settings.cases + 1;

export function nextCase(D, G, no, rng = Math.random) {
  if (isBossCase(G, no)) {
    return makeCase(D, G.settings, { rng, no, thiefId: G.boss, boss: true, extraClues: G.bossFile });
  }
  // a helper: never the boss, never one already caught, and not the thief you just chased
  const avoid = [G.boss, ...G.caught, ...(G.case ? [G.case.thief] : [])];
  return makeCase(D, G.settings, { rng, no, avoid });
}

// After a helper's arrest: the helper joins the caught list and tells one boss feature. Once per case.
export function helperTalks(G) {
  const C = G.case;
  if (C.result !== 'caught' || C.boss || C.talked) return C.talked || null;
  G.caught.push(C.thief);
  const feature = G.bossOrder.find(f => !G.bossFile.some(b => b.feature === f));
  C.talked = { type: 'thief', feature: feature || 'mark', variant: 0 }; // 'mark' only if there were more than 5 helpers
  if (feature) G.bossFile.push(C.talked);
  return C.talked;
}

// After the boss's arrest: the game is won.
export function bossCaught(G) {
  if (G.case.boss && G.case.result === 'caught') G.won = true;
  return G.won;
}

// 3 countries to choose from: the right one and 2 others the thief never visits.
// When it can, one of them has the same flag colours, so Hard needs both clues.
function travelOptions(all, route, ci, rng) {
  const right = all.find(c => c.id === route[ci + 1]);
  const pool = shuffle(all.filter(c => !route.includes(c.id)), rng);
  const twin = pool.find(c => sameColours(c, right));
  const decoys = [...(twin ? [twin] : []), ...pool.filter(c => c !== twin)].slice(0, 2);
  return shuffle([right, ...decoys], rng).map(c => c.id);
}

// ---------- checks (also run by the tests) ----------
export function checkCase(D, C) {
  const bad = [];
  const t = TEAM[C.size];
  const byId = id => D.countries.countries.find(c => c.id === id);
  if (C.countries.length !== t.countries) bad.push(`countries ${C.countries.length} ≠ ${t.countries}`);
  if (C.deadline !== deadline(C.size)) bad.push('deadline');
  C.countries.forEach((k, ci) => {
    const last = ci === C.countries.length - 1;
    if (k.places.length !== t.places) bad.push(`${k.id}: ${k.places.length} places`);
    const types = k.places.map(p => p.clue.type);
    const nThief = types.filter(x => x === 'thief').length;
    if (last) {
      if (nThief !== t.places) bad.push(`${k.id}: last country must give only thief clues`);
      const hasMark = k.places.some(p => p.clue.feature === 'mark');
      if (!C.needsFile && !hasMark) bad.push(`${k.id}: no mark in the last country`);
      if (C.needsFile && hasMark) bad.push(`${k.id}: the boss case gives no mark`);
    } else {
      if (!types.includes('flag') || !types.includes('thing')) bad.push(`${k.id}: needs a flag and a famous-thing clue`);
      if (nThief !== t.places - 2) bad.push(`${k.id}: ${nThief} thief clues`);
      if (k.places.some(p => p.clue.feature === 'mark')) bad.push(`${k.id}: mark before the last country`);
      if (k.places.some(p => p.clue.country && p.clue.country !== C.route[ci + 1])) bad.push(`${k.id}: clue points to the wrong country`);
      // Exactly one option matches both next-country clues, and no two options look alike.
      const right = byId(C.route[ci + 1]);
      const opts = k.options.map(byId);
      const shown = famous(right)[k.places.find(p => p.clue.type === 'thing').clue.n || 0];
      if (!k.options.includes(right.id)) bad.push(`${k.id}: the right country is not an option`);
      const fit = opts.filter(o => sameColours(o, right) && famous(o).some(x => x.word === shown?.word));
      if (!shown) bad.push(`${k.id}: the famous thing does not exist`);
      if (fit.length !== 1) bad.push(`${k.id}: ${fit.length} options fit the clues`);
      if (new Set(opts.map(o => o.id)).size !== 3) bad.push(`${k.id}: repeated option`);
      if (new Set(opts.flatMap(famous).map(x => x.word)).size !== opts.flatMap(famous).length) bad.push(`${k.id}: two options share a famous thing`);
    }
  });
  const lineup = C.lineup.map(id => D.suspects.suspects.find(s => s.id === id));
  if (lineup.length !== LINEUP || new Set(C.lineup).size !== LINEUP) bad.push('lineup size');
  if (!C.lineup.includes(C.thief)) bad.push('thief not in lineup');
  const thief = D.suspects.suspects.find(s => s.id === C.thief);
  const clues = thiefClues(C).concat(C.extraClues || []);
  const left = lineup.filter(s => clues.every(c => matches(s, c, thief)));
  if (left.length !== 1 || left[0].id !== C.thief) bad.push(`clues leave ${left.length} suspects`);
  if (C.needsFile) {
    // without the Boss File, the case's own clues (and the he/she in every sentence) must leave 2 or more
    const own = thiefClues(C).concat({ feature: 'gender' });
    if (lineup.filter(s => own.every(c => matches(s, c, thief))).length < 2) bad.push('the boss case can be solved without the Boss File');
  }
  return bad;
}

export const thiefClues = C => C.countries.flatMap(k => k.places.map(p => p.clue)).filter(c => c.type === 'thief');

// ---------- actions (each returns the hours it cost) ----------
export const country = C => C.countries[C.at];
export const isLast = C => C.at === C.countries.length - 1;
export const countryDone = C => country(C).places.every(p => p.state === 'done');
export const hoursLeft = C => C.deadline - C.hours;

function spend(C, h, { canEscape = true } = {}) {
  C.hours += h;
  if (canEscape && C.hours > C.deadline) { C.result = 'escaped'; C.view = { name: 'escaped' }; }
  return h;
}

export function visit(C, pi) {
  const p = country(C).places[pi];
  if (p.state === 'new') { p.state = 'open'; return spend(C, COST.visit); }
  return 0; // going back to a place you paid for is free
}

export function answer(C, pi, correct) {
  const p = country(C).places[pi];
  if (correct) {
    p.state = 'done';
    C.file.push({ c: C.at, p: pi });
    return 0;
  }
  p.tries++;
  return spend(C, TEAM[C.size].wrong);
}

// Travel: right country +3 h; wrong one +6 h in total and back again.
export function travel(C, id) {
  const k = country(C);
  if (id === C.route[C.at + 1]) {
    C.at++;
    spend(C, COST.travel);
    return { ok: true, cost: COST.travel };
  }
  if (!k.tried.includes(id)) k.tried.push(id);
  return { ok: false, cost: spend(C, COST.wrongCountry) };
}

// Board mode: the teacher saw the right word on the student's board, so the keyboard opens. Free.
export function teacherOk(C, pi) {
  country(C).places[pi].board = true;
  return 0;
}

// The ask place: only after every place in the country is done, once per country, +3 h.
export const canAsk = C => countryDone(C) && !country(C).asked && !C.result;
export function ask(C) {
  if (!canAsk(C)) return 0;
  country(C).asked = true;
  return spend(C, COST.ask);
}

export function arrest(C, id) {
  if (id === C.thief) { C.result = 'caught'; C.view = { name: 'caught' }; return { ok: true, cost: 0 }; }
  if (!C.flipped.includes(id)) C.flipped.push(id);
  if (!C.wrongArrests.includes(id)) C.wrongArrests.push(id);
  // Design decision: a wrong arrest costs time, but the thief does not escape.
  return { ok: false, cost: spend(C, COST.wrongArrest, { canEscape: false }) };
}
