// Cold Trail: the rules. No DOM here, so tests/engine.mjs can play thousands of cases in Node.
// makeCase(D, code) always builds the same case from the same code.
export const LEVELS = {
  starter: { name: 'Starter', cities: 4, options: 3, traits: 3 },
  easy: { name: 'Easy', cities: 5, options: 4, traits: 4 },
  hard: { name: 'Difficult', cities: 7, options: 5, traits: 3 },
};
export const COST = { interview: 2, flight: 6, warrant: 2 };
export const TRAITS = ['hair', 'accessory', 'hobby', 'food'];

// The week: Monday 9:00 to Sunday 17:00. Detectives work until 22:00 and start again at 8:00.
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const LEN = [13, 14, 14, 14, 14, 14, 9];
export const WEEK = LEN.reduce((a, b) => a + b); // 92 working hours
export function clock(hours) {
  let d = 0, h = Math.min(hours, WEEK);
  while (d < 6 && h >= LEN[d]) h -= LEN[d++];
  return { day: DAYS[d], time: `${(d ? 8 : 9) + h}:00` };
}

const LETTER = { starter: 'S', easy: 'E', hard: 'D' };
const TEXT = { easy: 0, hard: 1, starter: 2 }; // place of each level in the suspects' clue texts

// ---------- case codes: S, E or D (level) + 5 characters without look-alikes ----------
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newCode(level, rnd = Math.random) {
  return LETTER[level] + '-' + Array.from({ length: 5 }, () => ABC[Math.floor(rnd() * ABC.length)]).join('');
}
export function readCode(text) {
  const t = String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^[SED][A-HJ-NP-Z2-9]{5}$/.test(t) ? `${t[0]}-${t.slice(1)}` : null;
}
export const levelOf = code => Object.keys(LETTER).find(l => LETTER[l] === code[0]);

function rngFrom(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { // mulberry32
    h = (h + 0x6D2B79F5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (a, r) => a[Math.floor(r() * a.length)];
function shuffle(a, r) {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}

// ---------- the clues to the next city ----------
// Easy: two direct clues; each one alone is enough.
function easyStep(D, target, free, n, r) {
  const texts = shuffle(target.easy, r).slice(0, 2);
  return { options: [target.id, ...shuffle(free, r).slice(0, n - 1)], clues: texts.map(text => ({ kind: 'city', text, why: 'Direct clue' })) };
}
// Starter: two of three simple clues (famous thing, food, continent + language). The flight cards show the same facts,
// so the case is solved by reading. Two destinations never share a continent and a language.
export const sameTongue = (a, b) => a.starter.continent === b.starter.continent && a.starter.languages.some(l => b.starter.languages.includes(l));
function starterStep(D, target, free, n, r) {
  const g = target.starter, options = [target];
  for (const id of shuffle(free, r)) {
    const c = D.cities.find(x => x.id === id);
    if (options.length < n && !options.some(o => sameTongue(o, c))) options.push(c);
  }
  if (options.length < n) return null;
  const all = [[g.clues[0], `Famous for: ${g.famous}`], [g.clues[1], `Food: ${g.food}`],
    [`The next city is in ${g.continent}. People there speak ${g.languages.join(' and ')}.`, `${g.continent}, ${g.languages.join(' and ')}`]];
  return { options: options.map(o => o.id), clues: shuffle(all, r).slice(0, 2).map(([text, why]) => ({ kind: 'city', text, why })) };
}
// Difficult: two facts, never used before in this case. Every other destination fits one of them at most.
function hardStep(D, target, free, n, r, used) {
  const mine = shuffle(D.facts.filter(f => f.cities.includes(target.id) && !used.has(f.id)), r);
  for (let i = 0; i < mine.length; i++) for (let j = i + 1; j < mine.length; j++) {
    const [a, b] = [mine[i], mine[j]];
    const sure = shuffle(free, r).filter(c => !a.unsure.includes(c) && !b.unsure.includes(c));
    const A = sure.filter(c => a.cities.includes(c) && !b.cities.includes(c));
    const B = sure.filter(c => b.cities.includes(c) && !a.cities.includes(c));
    const none = sure.filter(c => !a.cities.includes(c) && !b.cities.includes(c));
    if (!A.length || !B.length) continue;
    const others = [A[0], B[0], ...shuffle([...A.slice(1, 2), ...B.slice(1, 2)], r), ...none].slice(0, n - 1);
    if (others.length < n - 1) continue;
    used.add(a.id).add(b.id);
    return { options: [target.id, ...others], clues: [a, b].map(f => ({ kind: 'city', fact: f.id, text: pick(f.text, r), why: f.why })) };
  }
  return null;
}

export function makeCase(D, code) {
  const level = levelOf(code), L = LEVELS[level];
  for (let tryNo = 0; tryNo < 200; tryNo++) {
    const C = build(D, code, level, L, rngFrom(`${code}/${tryNo}`));
    if (C) return C;
  }
  throw new Error(`No case for the code ${code}. Check facts.json.`);
}

function build(D, code, level, L, r) {
  const route = shuffle(D.cities, r).slice(0, L.cities);
  const thief = pick(D.suspects.suspects, r);
  const free = D.cities.map(c => c.id).filter(id => !route.some(c => c.id === id));
  // which cities on the way give a suspect clue, and which trait
  const traitAt = {};
  const at = shuffle(route.slice(0, -1).map((_, i) => i), r).slice(0, L.traits);
  shuffle(TRAITS, r).slice(0, L.traits).forEach((t, i) => { traitAt[at[i]] = t; });
  const quiet = shuffle(D.story.nothing, r);
  const stops = [], used = new Set();
  for (let i = 0; i < route.length; i++) {
    const places = shuffle(D.story.places, r).slice(0, 3).map(([id, name, who]) => ({ id, name, who }));
    const openers = shuffle(D.story.opener[level], r);
    let clues, options = [];
    if (i === route.length - 1) {
      const lair = Math.floor(r() * 3), near = shuffle(D.story.near[level], r);
      let k = 0;
      clues = places.map((p, pi) => pi === lair ? { kind: 'lair', text: D.story.found[level] }
        : { kind: 'near', text: near[k++].replace('{place}', places[lair].name.toLowerCase()) });
    } else {
      const step = { starter: starterStep, easy: easyStep, hard: hardStep }[level](D, route[i + 1], free, L.options, r, used);
      if (!step) return null;
      options = shuffle(step.options, r);
      const t = traitAt[i];
      const third = t ? { kind: 'trait', trait: t, text: pick(D.suspects.clues[t][thief[t]][TEXT[level]], r), why: `${D.suspects.traits[t]}: ${D.suspects.options[t][thief[t]]}` }
        : { kind: 'nothing', text: quiet.pop() };
      clues = shuffle([...step.clues, third], r);
      clues.forEach((c, k) => { if (c.kind !== 'nothing') c.text = `${openers[k]} ${c.text}`; });
    }
    stops.push({ city: route[i].id, options, places: places.map((p, k) => ({ ...p, clue: clues[k] })) });
  }
  const [thing, what] = pick(D.story.thefts, r);
  return { code, level, thing, what, thief: thief.id, stops };
}

// ---------- playing: S is plain data and is saved after every action ----------
export const start = code => ({ code, at: 0, off: null, hours: 0, seen: {}, log: [], warrant: null, status: 'open', wrong: 0, notes: '' });
export const here = (C, S) => S.off || C.stops[S.at].city;
export const isLast = (C, S) => !S.off && S.at === C.stops.length - 1;
const open = S => { if (S.status !== 'open') throw new Error('The case is closed'); };

function spend(S, h) {
  S.hours += h;
  if (S.hours > WEEK) { S.hours = WEEK; S.status = 'late'; return false; }
  return true;
}

// The three places of the city you are in. In a wrong city nobody has seen the thief.
export function placesHere(D, C, S) {
  if (!S.off) return C.stops[S.at].places;
  const r = rngFrom(`${C.code}/${S.off}`);
  const lines = shuffle(D.story.cold[C.level], r);
  return shuffle(D.story.places, r).slice(0, 3).map(([id, name, who], i) => ({ id, name, who, clue: { kind: 'cold', text: lines[i] } }));
}
const key = (C, S, i) => `${S.off ? 'x' : S.at}:${here(C, S)}:${i}`;
export const asked = (C, S, i) => !!S.seen[key(C, S, i)];

export function interview(D, C, S, i) {
  const p = placesHere(D, C, S)[i];
  if (asked(C, S, i)) return p; // reading it again is free
  open(S);
  if (!spend(S, COST.interview)) return null;
  S.seen[key(C, S, i)] = true;
  S.log.push({ city: here(C, S), place: p.name, who: p.who, text: p.clue.text, kind: p.clue.kind });
  return p;
}

// Where you can fly: the options of this stop, or back to the trail from a wrong city.
export const flights = (C, S) => S.off ? [C.stops[S.at].city] : C.stops[S.at].options;

export function fly(C, S, id) {
  open(S);
  if (!flights(C, S).includes(id)) throw new Error('No flight to ' + id);
  if (!spend(S, COST.flight)) return false;
  if (S.off) S.off = null;
  else if (id === C.stops[S.at + 1].city) S.at++;
  else { S.off = id; S.wrong++; }
  return true;
}

export function warrant(S, suspect) {
  open(S);
  if (S.warrant === suspect) return true;
  if (!spend(S, COST.warrant)) return false;
  S.warrant = suspect;
  return true;
}

export function lairFound(C, S) {
  return isLast(C, S) && C.stops[S.at].places.some((p, i) => p.clue.kind === 'lair' && asked(C, S, i));
}
// The week ends as soon as no hours are left, unless the player is already in front of the thief: an arrest is free.
export function checkTime(C, S) {
  if (S.status === 'open' && S.hours >= WEEK && !lairFound(C, S)) S.status = 'late';
  return S.status;
}
export function arrest(C, S) {
  open(S);
  if (!lairFound(C, S)) throw new Error('Nobody to arrest here');
  S.status = !S.warrant ? 'nowarrant' : S.warrant === C.thief ? 'caught' : 'wrongname';
  return S.status;
}

// ---------- checks (tests and the teacher sheet use them) ----------
export function checkCase(D, C) {
  const bad = [], L = LEVELS[C.level], fact = id => D.facts.find(f => f.id === id);
  if (C.stops.length !== L.cities || new Set(C.stops.map(s => s.city)).size !== L.cities) bad.push('route');
  const traits = [];
  C.stops.forEach((s, i) => {
    if (s.places.length !== 3) bad.push('places');
    if (i === C.stops.length - 1) { if (s.places.filter(p => p.clue.kind === 'lair').length !== 1) bad.push('lair'); return; }
    const next = C.stops[i + 1].city, kinds = s.places.map(p => p.clue.kind);
    if (kinds.filter(k => k === 'city').length !== 2) bad.push('2 city clues');
    if (s.options.length !== L.options || new Set(s.options).size !== L.options || !s.options.includes(next)) bad.push('options');
    if (s.options.some(o => o !== next && C.stops.some(x => x.city === o))) bad.push('an option is on the route');
    s.places.forEach(p => p.clue.trait && traits.push(p.clue.trait));
    if (C.level === 'starter') {
      const o = s.options.map(id => D.cities.find(c => c.id === id));
      if (o.some((a, x) => o.some((b, y) => x < y && sameTongue(a, b)))) bad.push('two options share a language');
    }
    if (C.level === 'hard') {
      const [a, b] = s.places.filter(p => p.clue.fact).map(p => fact(p.clue.fact));
      const fits = f => s.options.filter(o => f.cities.includes(o));
      if (s.options.some(o => a.unsure.includes(o) || b.unsure.includes(o))) bad.push('an arguable option');
      if (fits(a).length < 2 || fits(b).length < 2) bad.push('one difficult clue is enough');
      const both = fits(a).filter(o => b.cities.includes(o));
      if (both.length !== 1 || both[0] !== next) bad.push('the two clues do not give one city');
    }
  });
  if (new Set(traits).size !== L.traits || traits.length !== L.traits) bad.push('suspect clues');
  const facts = C.stops.flatMap(s => s.places.map(p => p.clue.fact).filter(Boolean));
  if (new Set(facts).size !== facts.length) bad.push('a fact is repeated');
  const t = D.suspects.suspects.find(s => s.id === C.thief);
  if (D.suspects.suspects.filter(s => traits.every(k => s[k] === t[k])).length !== 1) bad.push('the clues do not give one suspect');
  return bad;
}
