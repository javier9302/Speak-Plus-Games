// Screens. The rules are in engine.js; the saved state (S) is plain data in localStorage.
import * as E from './engine.js';
import { loadData, esc, cap, fill } from './data.js';
import { portrait } from './portrait.js';
import { worldMap } from './map.js';

const KEY = 'cold-trail-v1', $ = s => document.querySelector(s);
let D, C = null, S = null, view = 'home', msg = '', level = 'starter';
let open = null;            // the place whose answer is on the table
let filter = {}, sure = null; // suspect filters; the button waiting for a second tap
let record = { caught: [], solved: 0, lost: 0 };

const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ S, record, level })); } catch { /* plays on without saving */ } };
const city = id => D.cities.find(c => c.id === id);
const suspect = id => D.suspects.suspects.find(s => s.id === id);
const photo = s => D.suspects.pictures ? `assets/suspects/${String(s.id).padStart(2, '0')}.webp` : null;
const face = (s, cls) => portrait(s, cls, photo(s));
const say = (t, o = {}) => esc(fill(t, { thing: C.thing, Thing: cap(C.thing), what: C.what, city: city(C.stops[0].city).name, ...o }));
const simple = () => C.level === 'starter';
const guide = c => `<span class="guide">${esc(c.starter.continent)}. People speak ${esc(c.starter.languages.join(' and '))}.<br><b>See:</b> ${esc(c.starter.famous)}.<br><b>Eat:</b> ${esc(c.starter.food)}.</span>`;
const closed = () => S.status !== 'open';

// ---------- home ----------
function home() {
  const ranks = [[0, 'Trainee'], [1, 'Investigator'], [4, 'Senior investigator'], [8, 'Inspector'], [14, 'Chief inspector'], [20, 'Director']];
  const n = record.caught.length, rank = ranks.filter(r => n >= r[0]).pop()[1];
  const L = E.LEVELS;
  return `<section class="home">
    <div class="home-main"><h1>Cold Trail</h1>
    <p class="lead">Twenty thieves. One of them has just left town with something that isn't theirs. You have a week, and every answer is in English.</p>
    ${S && !closed() ? `<button class="btn go wide" data-do="resume" type="button">Continue case ${esc(S.code)}</button>` : ''}
    <fieldset class="levels"><legend>Difficulty</legend>
      ${['starter', 'easy', 'hard'].map(l => `<button type="button" class="level" data-level="${l}" aria-pressed="${level === l}"><b>${L[l].name}</b>
        <span>${l === 'starter' ? `${L.starter.cities} cities. Simple English, with a guide to each city.` : l === 'easy' ? `${L.easy.cities} cities. Clear clues: one is often enough.` : `${L.hard.cities} cities. Indirect clues: put two together.`}</span></button>`).join('')}</fieldset>
    <button class="btn ${S && !closed() ? '' : 'go'} wide" data-do="new" type="button">Open a new case</button>
    <form class="code-form" id="code-form"><label for="code">Or play a case from its code</label>
      <input id="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="9" placeholder="E-K7M2P"><button class="btn" type="submit">Open</button></form>
    <p class="error" role="alert">${esc(msg)}</p>
    <p class="small">Everyone who uses the same code gets the same case. <a href="teacher.html" target="_blank" rel="noopener">Teacher sheet</a> · <a href="../index.html">All games</a></p></div>
    <aside class="wall"><h2>${rank}</h2><p>${n} of 20 caught</p><div class="faces">${D.suspects.suspects.map(s => `<div class="${record.caught.includes(s.id) ? 'got' : ''}" title="${esc(s.name)}">${face(s, 'face')}</div>`).join('')}</div></aside>
  </section>`;
}

// ---------- briefing ----------
function briefing() {
  return `<section class="paper brief"><p class="stamp">Case ${esc(C.code)} · ${E.LEVELS[C.level].name}</p><h1>${esc(cap(C.thing))}</h1>
    <p>${say(D.story.briefing[C.level])}</p>
    <ul class="costs"><li><b>${E.COST.interview} hours</b> for each interview</li><li><b>${E.COST.flight} hours</b> for each flight</li><li><b>${E.COST.warrant} hours</b> for a warrant</li><li>You sleep from 22:00 to 8:00</li></ul>
    <button class="btn go" data-go="city" type="button">Start in ${esc(city(C.stops[0].city).name)}</button></section>`;
}

// ---------- city ----------
function cityView() {
  const c = city(E.here(C, S)), places = E.placesHere(D, C, S), p = open == null ? null : places[open];
  const talk = p && E.asked(C, S, open);
  return `<section class="city"><div class="arrive">${D.cityPictures ? `<img class="banner" src="assets/cities/${c.id}.webp" width="768" height="216" alt="">` : ''}<h1>${esc(c.name)}</h1><p>${esc(simple() ? `This city is in ${c.starter.continent}. It is famous for ${c.starter.famous}.` : c.arrive)}</p>
    <h2>Who will you talk to?</h2>
    <div class="places">${places.map((x, i) => { const done = E.asked(C, S, i);
      return `<button type="button" class="place" data-place="${i}" aria-pressed="${open === i}" ${closed() && !done ? 'disabled' : ''}><b>${esc(x.name)}</b><span>${esc(cap(x.who))}</span><i>${done ? 'Read again' : `${E.COST.interview} hours`}</i></button>`; }).join('')}</div></div>
    <div class="paper answer" aria-live="polite">${talk ? `<p class="stamp">${esc(p.name)}, ${esc(c.name)}</p>
      ${p.clue.kind === 'lair' ? `<p class="said">${esc(p.clue.text)}</p>${closed() ? '' : arrestBox()}` : `<blockquote class="said">“${esc(p.clue.text)}”</blockquote><p class="who">${esc(cap(p.who))}</p>`}`
      : '<p class="empty">Nobody has said anything yet. Choose a place to ask about the thief.</p>'}</div></section>`;
}
function arrestBox() {
  const w = S.warrant && suspect(S.warrant);
  return `<p class="who">${w ? `Your warrant is for <b>${esc(w.name)}</b>.` : 'You have no warrant.'} You only get one chance.</p>
    <div class="row"><button class="btn go" data-do="arrest" type="button">${sure === 'arrest' ? 'Yes, go in now' : 'Make the arrest'}</button><button class="btn dark" data-go="files" type="button">Check the suspects</button></div>`;
}

// ---------- travel ----------
function travel() {
  const last = E.isLast(C, S), opts = last || closed() ? [] : E.flights(C, S);
  const trail = C.stops.slice(0, S.at + 1).map(s => s.city).concat(S.off || []);
  return `<section class="travel"><h1>${last ? 'The trail ends here' : S.off ? 'Nobody saw the thief here' : 'Where did the thief go?'}</h1>
    <div class="map-box">${worldMap(D, { trail, options: opts, here: E.here(C, S) })}</div>
    ${last ? '<p>The thief is still in this city. Talk to people and find the hiding place.</p>' : S.off ? `<p>${simple() ? 'This is the wrong city. Go back and read the clues again.' : 'You followed the wrong clue. Go back to where the trail was still warm.'}</p>` : ''}
    <div class="flights">${opts.map(id => { const c = city(id);
      return `<button type="button" class="flight" data-fly="${id}"><b>${esc(c.name)}</b><span>${esc(cap(c.country))}</span>${simple() && !S.off ? guide(c) : ''}<i>${sure === id ? 'Tap again to fly' : `${E.COST.flight} hours`}</i></button>`; }).join('')}</div></section>`;
}

// ---------- suspects ----------
function files() {
  const T = D.suspects.traits, O = D.suspects.options;
  const list = D.suspects.suspects.filter(s => E.TRAITS.every(t => !filter[t] || s[t] === filter[t]));
  return `<section class="files"><h1>Suspects</h1>
    <div class="filters">${E.TRAITS.map(t => `<label>${esc(T[t])}<select data-trait="${t}"><option value="">Don't know</option>${Object.entries(O[t]).map(([v, n]) => `<option value="${v}" ${filter[t] === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`).join('')}
      <p class="count"><b>${list.length}</b> ${list.length === 1 ? 'person fits' : 'people fit'}</p></div>
    ${S.warrant ? `<p class="warrant">Warrant ready for <b>${esc(suspect(S.warrant).name)}</b>. Asking for another one takes ${E.COST.warrant} more hours.</p>` : ''}
    <div class="grid">${list.map(s => `<article class="file ${S.warrant === s.id ? 'on' : ''}">${face(s, 'photo')}<div><h2>${esc(s.name)}</h2>${simple() ? `<p class="simple">${E.TRAITS.map(t => `${esc(T[t])}: <b>${esc(O[t][s[t]])}</b>`).join('<br>')}</p>` : `<p>${esc(s.bio)}</p>
      <p class="traits">${E.TRAITS.map(t => esc(O[t][s[t]])).join(' · ')}</p>`}
      ${closed() || S.warrant === s.id ? '' : `<button type="button" class="btn small-btn" data-warrant="${s.id}">${sure === 'w' + s.id ? `Yes, use ${E.COST.warrant} hours` : 'Ask for a warrant'}</button>`}</div></article>`).join('') || '<p>No suspect fits all of this. Read your notebook again: one of the answers may mean something else.</p>'}</div></section>`;
}

// ---------- notebook ----------
function notebook() {
  const groups = []; for (const l of S.log) { if (groups.at(-1)?.city !== l.city) groups.push({ city: l.city, list: [] }); groups.at(-1).list.push(l); }
  return `<section class="note"><div><h1>Notebook</h1>${groups.map(g => `<h2>${esc(city(g.city).name)}</h2>${g.list.map(l => `<p class="line"><b>${esc(l.place)}</b> ${l.kind === 'lair' ? esc(l.text) : `“${esc(l.text)}”`}</p>`).join('')}`).join('') || '<p>What people tell you is written here.</p>'}
    <p class="small">Case ${esc(C.code)}</p></div>
    <div class="paper"><label for="notes"><b>Your notes</b></label><textarea id="notes" spellcheck="false" placeholder="What do you know? What are you guessing?">${esc(S.notes)}</textarea></div></section>`;
}

// ---------- the end ----------
function end() {
  const t = suspect(C.thief), won = S.status === 'caught', w = S.warrant && suspect(S.warrant);
  const title = { caught: 'Case closed', nowarrant: 'No warrant', wrongname: 'The wrong name', late: 'Out of time' }[S.status];
  return `<section class="end"><div class="paper brief"><p class="stamp">Case ${esc(C.code)} · ${E.LEVELS[C.level].name}</p><h1>${title}</h1>
      <p>${say(D.story[S.status][C.level], { name: t.name, wrong: w?.name })}</p>
      ${won ? `<p class="who">${E.clock(S.hours).day}, ${E.clock(S.hours).time}. ${E.WEEK - S.hours} hours left, ${S.wrong} wrong ${S.wrong === 1 ? 'flight' : 'flights'}, ${S.log.length} interviews.</p>` : ''}
      <div class="row"><button class="btn go" data-do="new" type="button">Next case</button>${won ? '' : '<button class="btn dark" data-do="again" type="button">Try this case again</button>'}<button class="btn dark" data-go="notebook" type="button">Notebook</button></div></div>
    ${won ? face(t, 'mug') : ''}
    <div class="report"><h2>Your case report</h2><p>Tell your partner or write it down.</p><ol>${(simple() ? D.story.reportStarter : D.story.report).map(q => `<li>${esc(q)}</li>`).join('')}</ol></div></section>`;
}

// A line at the top of every screen when time is nearly gone.
function hurry() {
  const left = E.WEEK - S.hours;
  if (left <= 0) return `<p class="hurry"><b>No hours left.</b> You are in front of the thief, so you can still make the arrest. Go to City and open the ${esc(C.stops[S.at].places.find(p => p.clue.kind === 'lair').name.toLowerCase())}.</p>`;
  if (left < E.COST.flight) return `<p class="hurry"><b>${left} hours left.</b> There is not enough time for another flight. When the hours run out, the case ends.</p>`;
  return '';
}

// ---------- drawing and actions ----------
const VIEWS = { home, briefing, city: cityView, travel, files, notebook, end };
function render(top = false) {
  const inCase = S && view !== 'home';
  $('#bar').hidden = !inCase;
  if (inCase) {
    const t = E.clock(S.hours), left = E.WEEK - S.hours;
    $('#when').textContent = `${t.day}, ${t.time}`;
    $('#left').textContent = `${left} hours left`;
    $('#meter').style.width = `${left / E.WEEK * 100}%`;
    $('#bar').classList.toggle('late', left <= 14);
    document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-current', b.dataset.go === view ? 'page' : 'false'));
  }
  $('#main').innerHTML = (inCase && !closed() ? hurry() : '') + VIEWS[view]();
  const m = $('.map-box'); // on a phone the map is wider than the screen: start at the city you are in
  if (m) m.scrollLeft = m.scrollWidth * $('.map').dataset.x - m.clientWidth / 2;
  if (top) { scrollTo(0, 0); $('#main').focus({ preventScroll: true }); }
}
const go = v => { view = v; sure = null; msg = ''; render(true); };
const tell = t => { $('#live').textContent = t; };

function begin(code) {
  C = E.makeCase(D, code); S = E.start(code); open = null; filter = {}; level = C.level; save(); go('briefing');
}
function after() { // after every action that costs time
  sure = null;
  E.checkTime(C, S);
  if (S.status !== 'open') {
    if (S.status === 'caught') { record.solved++; if (!record.caught.includes(C.thief)) record.caught.push(C.thief); } else record.lost++;
    save(); return go('end');
  }
  save();
}
// A new code; it prefers a thief this device has not caught yet.
function freshCode() {
  let code;
  for (let i = 0; i < 80; i++) { code = E.newCode(level); if (record.caught.length >= 20 || !record.caught.includes(E.makeCase(D, code).thief)) break; }
  return code;
}

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !D) return;
  const d = b.dataset;
  if (d.go) return go(d.go === 'city' && S.status !== 'open' && view === 'notebook' ? 'end' : d.go);
  if (d.level) { level = d.level; save(); return render(); }
  if (d.do === 'new') return begin(freshCode());
  if (d.do === 'again') return begin(S.code);
  if (d.do === 'resume' && E.checkTime(C, S) !== 'open') return after(); // a case saved with no hours left
  if (d.do === 'resume') return go(S.log.length || S.at || S.hours ? 'city' : 'briefing');
  if (d.place) {
    const i = +d.place, before = S.hours; sure = null;
    if (E.interview(D, C, S, i)) open = i;
    if (S.hours !== before || closed()) after();
    if (view !== 'city') return;
    render();
    if (matchMedia('(max-width:820px)').matches) $('.answer').scrollIntoView({ block: 'start', behavior: 'smooth' });
    return;
  }
  if (d.fly) {
    if (sure !== d.fly) { sure = d.fly; return render(); }
    E.fly(C, S, d.fly); open = null; after();
    if (view !== 'end') { go('city'); tell(`You are in ${city(E.here(C, S)).name}.`); }
    return;
  }
  if (d.warrant) {
    if (sure !== 'w' + d.warrant) { sure = 'w' + d.warrant; return render(); }
    E.warrant(S, +d.warrant); after(); if (view !== 'end') render(); return;
  }
  if (d.do === 'arrest') { if (sure !== 'arrest') { sure = 'arrest'; return render(); } E.arrest(C, S); after(); }
});
document.addEventListener('change', e => { const t = e.target.dataset.trait; if (t) { filter[t] = e.target.value; sure = null; render(); document.querySelector(`[data-trait="${t}"]`).focus(); } });
document.addEventListener('input', e => { if (e.target.id === 'notes') { S.notes = e.target.value; save(); } });
document.addEventListener('submit', e => {
  e.preventDefault(); const code = E.readCode($('#code').value);
  if (!code) { msg = 'That code is not right. It looks like E-K7M2P: S, E or D, then five letters or numbers.'; return render(); }
  begin(code);
});

try {
  D = await loadData();
  try {
    const old = JSON.parse(localStorage.getItem(KEY)) || {};
    if (old.record?.caught) record = old.record;
    if (old.level) level = old.level;
    if (old.S?.code) { C = E.makeCase(D, old.S.code); S = old.S; if (S.at >= C.stops.length) throw 0; }
  } catch { C = S = null; }
  render();
} catch (err) { $('#main').innerHTML = `<p class="error">The game could not load: ${esc(err.message)}</p>`; }
