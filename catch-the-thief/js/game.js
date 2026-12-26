// The case screens: intro → country (places) → puzzle → clue → travel → … → arrest → caught / escaped.
// The case itself (C) lives in the saved game, so a refresh comes back to the same screen.
import * as E from './engine.js';
import * as A from './art.js';
import { Blanks } from './keyboard.js';
import { TEAM, clockText } from './rules.js';
import { speak, canSpeak } from './speech.js';
import { play } from './sound.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const listWords = a => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;

let X; // { D, G, kb, persist, nameOf, newCase }
const C = () => X.G.case;
const level = () => C().level;
const countryById = id => X.D.countries.countries.find(c => c.id === id);
const placeById = id => X.D.places.places.find(p => p.id === id);
const suspectById = id => X.D.suspects.suspects.find(s => s.id === id);

export function mount(ctx) {
  X = ctx;
  $('#stage').onclick = onClick;
  $('#open-file').onclick = () => openFile();
  $('#close-file').onclick = () => { $('#file').hidden = true; };
  render();
}

// ---------- clock ----------
function paintClock() {
  const c = C();
  const left = Math.max(0, E.hoursLeft(c));
  const pct = Math.round((left / c.deadline) * 100);
  $('#clock').innerHTML = `${level() === 'hard' ? `<span class="clock-time">${clockText(c.hours)}</span>` : ''}
    <span class="clock-bar${left <= 4 ? ' low' : ''}" role="img" aria-label="${left} hours left"><span style="width:${pct}%"></span></span>`;
}

// "+1 hour!" so the kids see why the time moved.
function costPop(h) {
  if (!h) return;
  play('clock');
  const el = document.createElement('div');
  el.className = 'cost-pop';
  el.textContent = `+${h} hour${h > 1 ? 's' : ''}!`;
  document.body.append(el);
  el.addEventListener('animationend', () => el.remove());
}

function spent(h) {
  costPop(h);
  X.persist();
  render();
}

// ---------- clues ----------
function sentence(tpl, s) {
  const he = s.gender === 'she' ? 'she' : 'he', his = s.gender === 'she' ? 'her' : 'his';
  return tpl.replaceAll('{He}', cap(he)).replaceAll('{he}', he).replaceAll('{His}', cap(his)).replaceAll('{his}', his)
    .replaceAll('{length}', s.length).replaceAll('{hair}', s.hair).replaceAll('{shirt}', s.shirt).replaceAll('{mark}', s.markText);
}

export function clueText(clue, s) {
  const T = X.D.suspects.clues;
  const v = list => list[Math.min(clue.variant || 0, list.length - 1)];
  switch (clue.feature) {
    case 'gender': return sentence(v(T.gender[s.gender]), s);
    case 'hair': return sentence(v(T.hair), s);
    case 'shirt': return sentence(v(T.shirt), s);
    case 'glasses': return sentence(v(T.glasses[s.glasses ? 'yes' : 'no']), s);
    case 'hat': return sentence(v(T.hat[s.hat]), s);
    case 'mark': return sentence(v(T.mark), s);
  }
  return '';
}

// A Boss File line in words: "The boss has red hair."
function bossText(clue, s) {
  const T = X.D.suspects.boss;
  switch (clue.feature) {
    case 'gender': return T.gender[s.gender];
    case 'hair': return sentence(T.hair, s);
    case 'shirt': return sentence(T.shirt, s);
    case 'glasses': return T.glasses[s.glasses ? 'yes' : 'no'];
    case 'hat': return T.hat[s.hat];
  }
  return '';
}

// One clue as a picture (Easy) or words (Hard). who = 'boss' for a Boss File line.
export function clueView(clue, who = 'thief') {
  const D = X.D;
  const easy = level() === 'easy';
  if (clue.type === 'flag' || clue.type === 'thing') {
    const k = countryById(clue.country), thing = E.famous(k)[clue.n] || k.thing;
    const body = clue.type === 'flag'
      ? (easy ? A.flag(k.id, 'clue-flag') : `<p class="clue-words">${esc(cap(listWords(k.flagColours)))}</p>`)
      : (easy ? A.pic(thing.pic, 'clue-pic') : `<p class="clue-words">${esc(thing.word)}</p>`);
    return { label: clue.type === 'flag' ? 'Next country: the flag' : 'Next country', kind: 'next', body };
  }
  const boss = who === 'boss';
  const s = suspectById(boss ? X.G.boss : C().thief);
  const label = boss || C().boss ? 'The boss' : 'The thief', kind = boss ? 'boss' : 'thief';
  // in the boss case the thief IS the boss, so the sentences say so
  const words = boss ? bossText(clue, s) : C().boss ? clueText(clue, s).replace(/^The thief/, 'The boss') : clueText(clue, s);
  if (!easy) return { label, kind, body: `<p class="clue-words">${esc(words)}</p>` };
  const crop = k => A.suspect(s, D, { crop: s.crops[k], cls: 'clue-crop' });
  const no = emoji => `<span class="clue-pic no-icon" aria-label="no">${emoji}</span>`;
  const again = clue.variant === 1;
  let body;
  switch (clue.feature) {
    case 'gender': body = A.person(s.gender, 'clue-person'); break;
    case 'hair': body = A.suspect(s, D, { side: 'back', crop: s.crops.hair, cls: 'clue-crop' }); break;
    case 'shirt': body = again ? A.shirtIcon(D.suspects.colours.shirt[s.shirt], 'clue-pic pic-svg') : crop('shirt'); break;
    case 'glasses': body = s.glasses ? (again ? A.pic('👓', 'clue-pic') : crop('eyes')) : no('👓'); break;
    case 'hat': body = s.hat === 'none' ? no('🧢') : again ? A.pic(s.hat === 'cap' ? '🧢' : '👒', 'clue-pic') : crop('hat'); break;
    case 'mark': body = crop('mark'); break;
  }
  return { label, kind, body };
}

// ---------- screens ----------
function render() {
  const c = C();
  paintClock();
  $('#file-btn-row').hidden = ['intro', 'caught', 'escaped', 'talk', 'won'].includes(c.view.name);
  const v = c.view;
  const html = {
    intro: introView, country: countryView, place: placeView, clue: clueScreen, travel: travelView,
    nobody: nobodyView, arrest: arrestView, caught: caughtView, escaped: escapedView,
    'ask-sure': askSureView, ask: askView, talk: talkView, won: wonView,
  }[v.name]?.() ?? '';
  const stage = $('#stage');
  const changed = stage.dataset.view !== v.name || stage.dataset.pi !== String(v.pi ?? '');
  stage.innerHTML = html;
  stage.dataset.view = v.name;
  stage.dataset.pi = String(v.pi ?? '');
  if (changed) {
    stage.classList.remove('enter'); void stage.offsetWidth; stage.classList.add('enter');
    if (lastView && lastView !== v.name) onArrive(v.name);
  }
  lastView = v.name;
  if (v.name === 'place') mountPuzzle();
  else X.kb.close();
}

function go(view) { C().view = view; X.persist(); render(); }

// Sounds and party effects when a screen first appears (not after a refresh: lastView is empty then).
let lastView = '';
function onArrive(name) {
  if (name === 'clue') play('clue');
  else if (name === 'nobody') play('nobody');
  else if (name === 'caught') { play('caught'); confetti(40); }
  else if (name === 'won') { play('win'); confetti(90); }
  else if (name === 'escaped') play('escaped');
}

// Paper confetti from the top of the screen; only decoration, removed when it lands.
const PARTY = ['#2F6FED', '#FF6B4A', '#22A06B', '#FFC83D', '#B57BFF'];
function confetti(n) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div');
  box.className = 'confetti';
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = Array.from({ length: n }, (_, i) => `<i style="left:${Math.random() * 100}%;background:${PARTY[i % PARTY.length]};
    animation-delay:${(Math.random() * 0.6).toFixed(2)}s;animation-duration:${(1.6 + Math.random() * 1.2).toFixed(2)}s;--spin:${Math.round(Math.random() * 720 - 360)}deg"></i>`).join('');
  document.body.append(box);
  setTimeout(() => box.remove(), 3600);
}

// The plane crosses the screen after a right choice of country.
function planeFly() {
  play('fly');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const el = document.createElement('div');
  el.className = 'plane-fly';
  el.setAttribute('aria-hidden', 'true');
  el.textContent = '✈️';
  document.body.append(el);
  el.addEventListener('animationend', () => el.remove());
}

function introView() {
  const st = X.D.stories, c = C();
  const say = `<p class="say-big">${esc((c.boss ? st.bossIntro : st.intro).replace('{thing}', c.story.thing))}</p>`;
  return `<div class="center-col intro${c.boss ? ' boss-intro' : ''}">
    ${trail()}
    ${c.boss ? `<div class="intro-row">${A.pic(c.story.pic, 'hero-pic')}${say}</div>` : A.pic(c.story.pic, 'hero-pic') + say}
    ${c.boss && X.G.bossFile.length ? `<div class="intro-boss"><p class="clue-label">👑 ${esc(st.bossHint || 'Boss File')}</p>${bossClues('mini')}</div>` : ''}
    <button class="btn btn-primary btn-big" data-act="begin" type="button">${esc(c.boss ? st.bossGo : st.go)}</button></div>`;
}

// The chain of cases: caught helpers' faces, "?" for the ones to come, the crown for the boss.
function trail() {
  const G = X.G, c = C();
  const stops = Array.from({ length: G.settings.cases }, (_, i) => {
    const id = G.caught[i];
    const here = !c.boss && i === G.caught.length;
    return id ? `<span class="trail-stop caught">${A.suspect(suspectById(id), X.D, { cls: 'trail-face' })}</span>`
      : `<span class="trail-stop${here ? ' here' : ''}">?</span>`;
  });
  stops.push(`<span class="trail-stop boss${c.boss ? ' here' : ''}">${G.won ? A.suspect(suspectById(G.boss), X.D, { cls: 'trail-face' }) : '👑'}</span>`);
  return `<div class="trail" aria-label="${c.boss ? 'Boss case' : `Case ${c.no}`}">${stops.join('')}</div>
    <p class="case-no">${c.boss ? 'Boss case' : `Case ${c.no} of ${E.caseCount(G)}`}</p>`;
}

function countryView() {
  const c = C(), k = E.country(c), kc = countryById(k.id);
  const done = E.countryDone(c);
  return `<div class="country-head">${A.flag(kc.id, 'head-flag')}<h1 class="country-name">${esc(kc.name)}</h1></div>
    <div class="places n${k.places.length}">${k.places.map((p, pi) => {
      const pl = placeById(p.id);
      return `<button type="button" class="place ${p.state}" data-act="place" data-pi="${pi}">
        ${A.pic(pl.pic, 'place-pic')}<span class="place-name">${esc(pl.name)}</span>
        <span class="place-owner">${esc(X.nameOf(p.owner))}</span>
        ${p.state === 'done' ? '<span class="place-done" aria-label="done">✓</span>' : ''}</button>`;
    }).join('')}</div>
    <div class="actions">${askCard()}${done ? (E.isLast(c)
      ? '<button class="btn btn-go btn-big" data-act="to-arrest" type="button">Arrest the thief!</button>'
      : '<button class="btn btn-go btn-big" data-act="to-travel" type="button">Travel ✈️</button>') : ''}</div>`;
}

// ---------- the ask place ----------
const askName = () => X.G.settings.askName || X.D.askplace.defaultName;

// Always on the map, under the teacher's name; locked until every place is done, then one visit.
function askCard() {
  const c = C(), k = E.country(c), a = X.D.askplace;
  const state = k.asked ? 'asked' : E.countryDone(c) ? 'ready' : 'locked';
  return `<button type="button" class="ask-card ${state}" data-act="ask-place" ${state === 'ready' ? '' : 'disabled'} aria-label="${esc(askName())}">
    <span class="ask-pic">${state === 'locked' ? '🔒' : esc(a.pic)}</span><span class="ask-name">${esc(askName())}</span>
    <span class="ask-cost">${state === 'asked' ? '✓' : '+3 hours'}</span></button>`;
}

function askSureView() {
  return `<div class="center-col">
    <p class="ask-big-pic">${esc(X.D.askplace.pic)}</p>
    <p class="say-big">${esc(askName())}</p>
    <p class="sub">It costs 3 hours.</p>
    <div class="row-btns"><button class="btn btn-big" data-act="map" type="button">← Back</button>
    <button class="btn btn-primary btn-big" data-act="ask-yes" type="button">Go in!</button></div></div>`;
}

function askView() {
  const a = X.D.askplace;
  return `<div class="center-col ask-screen">
    <p class="place-tag">${esc(a.pic)} ${esc(askName())}</p>
    <h1 class="say-big">${esc(a.title)}</h1>
    <ul class="ask-questions">${a.questions.map(q => `<li>${esc(q)}</li>`).join('')}</ul>
    <button class="btn btn-primary btn-big" data-act="map" type="button">Done</button></div>`;
}

function placeView() {
  const c = C(), p = E.country(c).places[c.view.pi], q = p.puzzle, pl = placeById(p.id);
  const [before, after] = (q.text || '{}').split('{}');
  const pics = q.pic ? (q.count ? `<div class="count-pics${q.count > 10 ? ' many' : ''}">${A.pic(q.pic, 'count-pic').repeat(q.count)}</div>` : A.pic(q.pic, 'puzzle-pic')) : '';
  return `<div class="place-bar"><button class="btn back-btn" data-act="map" type="button">← Map</button>
      <span class="place-tag">${A.pic(pl.pic, 'tag-pic')} ${esc(pl.name)} · ${esc(X.nameOf(p.owner))}</span></div>
    <div class="puzzle">
      ${q.ask ? `<p class="ask">${esc(q.ask)}${q.say && canSpeak() ? ` <button class="speak" data-act="speak" type="button" aria-label="Listen"><svg><use href="#i-sound"/></svg></button>` : ''}</p>`
              : q.say && canSpeak() ? `<button class="speak big" data-act="speak" type="button" aria-label="Listen"><svg><use href="#i-sound"/></svg></button>` : ''}
      ${q.time ? `<p class="time-tag">${esc(q.time)}</p>` : ''}
      ${pics}
      <div class="line">${before ? `<span class="line-text">${esc(before.trim())}</span>` : ''}<div id="blanks"></div>${after ? `<span class="line-text">${esc(after.trim())}</span>` : ''}</div>
      ${boardFirst(p) ? `<div class="board-step"><p class="board-say">✏️ Write it on your board → show the teacher</p>
        <button class="btn btn-go btn-big" data-act="teacher-ok" type="button">Teacher said OK 👍</button></div>` : ''}
    </div>`;
}

// Board mode: the keyboard stays shut until the teacher has seen the answer on the board.
const boardFirst = p => X.G.settings.mode === 'board' && !p.board;

let blanks = null;
function mountPuzzle() {
  const c = C(), pi = c.view.pi, q = E.country(c).places[pi].puzzle;
  const place = E.country(c).places[pi];
  blanks = new Blanks($('#blanks'), q.answer, {
    value: place.typed || '',
    onChange: t => { place.typed = t; X.persist(); },
    onOk: correct => {
      if (correct) {
        play('right');
        delete place.typed;
        E.answer(c, pi, true);
        $('#blanks').classList.add('right');
        X.kb.close();
        X.persist();
        setTimeout(() => go({ name: 'clue', pi }), 700);
      } else {
        const h = E.answer(c, pi, false);
        play('wrong');
        blanks.nudge();
        costPop(h);
        X.persist();
        if (c.result) return render();
        paintClock();
        setTimeout(() => blanks.clear(), 350);
      }
    },
  });
  if (boardFirst(E.country(c).places[pi])) { X.kb.close(); blanks.setActive?.(false); }
  else X.kb.open(blanks);
  if (q.say && !q.count && !q.ask?.startsWith('How many')) speak(q.say);
}

function clueScreen() {
  const c = C(), p = E.country(c).places[c.view.pi];
  const v = clueView(p.clue);
  return `<div class="center-col clue-card ${v.kind}">
    <p class="clue-label">${v.kind === 'thief' ? '🕵️' : '🧭'} ${esc(v.label)}</p>
    <div class="clue-body">${v.body}</div>
    <p class="saved-note">📁 Saved in your Detective File</p>
    <button class="btn btn-primary btn-big" data-act="map" type="button">OK</button></div>`;
}

function travelView() {
  const k = E.country(C());
  return `<div class="place-bar"><button class="btn back-btn" data-act="map" type="button">← Back</button></div>
    <h1 class="say-big">Where did the thief go?</h1>
    <div class="options">${k.options.map(id => {
      const o = countryById(id), tried = k.tried.includes(id);
      return `<button type="button" class="option${tried ? ' tried' : ''}" data-act="fly" data-id="${id}" ${tried ? 'disabled' : ''}>
        ${A.flag(id, 'opt-flag')}<span class="opt-name">${esc(o.name)}</span></button>`;
    }).join('')}</div>`;
}

function nobodyView() {
  const o = countryById(C().view.id);
  return `<div class="center-col">${A.flag(o.id, 'head-flag big')}
    <p class="say-big">Nobody saw the thief here!</p>
    <button class="btn btn-primary btn-big" data-act="back-travel" type="button">Go back</button></div>`;
}

function arrestView() {
  const c = C();
  return `<div class="arrest">
    <aside class="arrest-clues"><p class="clue-label">🕵️ The ${c.boss ? 'boss' : 'thief'}</p>${fileClues('thief', 'mini')}
      ${c.boss && X.G.bossFile.length ? `<p class="clue-label">👑 Boss File</p>${bossClues('mini')}` : ''}</aside>
    <div class="lineup">${c.lineup.map(id => {
      const s = suspectById(id), down = c.flipped.includes(id);
      return `<div class="card-slot${down ? ' down' : ''}${c.wrongArrests.includes(id) ? ' wrong' : ''}">
        <button type="button" class="suspect-card" data-act="flip" data-id="${id}" aria-pressed="${down}">
          <span class="card-front">${A.suspect(s, X.D, { cls: 'card-pic' })}<span class="card-name">${esc(s.name)}</span></span>
          <span class="card-back" data-name="${esc(s.name)}" aria-hidden="true">?</span></button>
        ${down ? '' : `<button type="button" class="btn arrest-btn" data-act="arrest" data-id="${id}">Arrest!</button>`}</div>`;
    }).join('')}</div></div>`;
}

function caughtView() {
  const c = C(), s = suspectById(c.thief);
  return `<div class="center-col win">
    <div class="caught-row">${A.suspect(s, X.D, { cls: 'hero-suspect' })}<p class="bubble">You are under arrest!</p></div>
    <p class="say-big">You caught ${esc(s.name)}!</p>
    <p class="sub">${level() === 'hard' ? `Case closed on ${clockText(c.hours)}.` : `${Math.max(0, E.hoursLeft(c))} hours left.`}</p>
    <button class="btn btn-primary btn-big" data-act="talk" type="button">Next</button></div>`;
}

// The helper talks: one boss feature for the Boss File.
function talkView() {
  const c = C(), s = suspectById(c.thief), v = clueView(c.talked, 'boss');
  const last = E.isBossCase(X.G, c.no + 1);
  return `<div class="center-col talk">
    <div class="caught-row">${A.suspect(s, X.D, { cls: 'talk-suspect' })}<p class="bubble">I know the boss!</p></div>
    <div class="clue-card boss"><p class="clue-label">👑 ${esc(v.label)}</p><div class="clue-body">${v.body}</div>
      <p class="saved-note">📁 Saved in the Boss File</p></div>
    <button class="btn btn-primary btn-big" data-act="next-case" type="button">${last ? 'Catch the boss!' : 'Next case'}</button></div>`;
}

// The end of the game: the boss is caught.
function wonView() {
  const G = X.G, b = suspectById(G.boss);
  return `<div class="center-col win won">
    <div class="caught-row"><span class="trophy" aria-hidden="true">🏆</span>${A.suspect(b, X.D, { cls: 'hero-suspect' })}<p class="bubble">You are under arrest!</p></div>
    <p class="say-big">You caught the boss!</p>
    <div class="won-row">${G.caught.map(id => `<span class="won-face">${A.suspect(suspectById(id), X.D, { cls: 'trail-face' })}</span>`).join('')}
      <span class="won-face boss">${A.suspect(b, X.D, { cls: 'trail-face' })}</span></div>
    <p class="sub">Great job, detectives!</p>
    <button class="btn btn-primary btn-big" data-act="play-again" type="button">Play again</button></div>`;
}

function escapedView() {
  return `<div class="center-col lose">${A.pic('🏃💨', 'hero-pic')}
    <p class="say-big">Oh no! The ${C().boss ? 'boss' : 'thief'} escaped!</p>
    <button class="btn btn-primary btn-big" data-act="retry" type="button">Try again</button></div>`;
}

// ---------- Detective File ----------
function fileClues(kind, size = '') {
  const c = C();
  const items = c.file.map(({ c: ci, p }) => ({ ci, place: c.countries[ci].places[p] }))
    .filter(({ place }) => (kind === 'thief') === (place.clue.type === 'thief'))
    .filter(({ place }) => kind === 'thief' || place.clue.country === c.route[c.at + 1]); // next-country clues: only for where you go now
  if (!items.length) return '<p class="sub">No clues yet.</p>';
  return `<div class="file-list ${size}">${items.map(({ ci, place }) => `<div class="file-item">${clueView(place.clue).body}
    ${size === 'mini' ? '' : `<span class="file-from">${A.flag(c.route[ci], 'from-flag')} ${esc(placeById(place.id).name)}</span>`}</div>`).join('')}</div>`;
}

function bossClues(size = '') {
  const f = X.G.bossFile;
  if (!f.length) return '<p class="sub">No boss clues yet.</p>';
  return `<div class="file-list ${size}">${f.map(cl => `<div class="file-item boss">${clueView(cl, 'boss').body}</div>`).join('')}</div>`;
}

// The trip so far: a flag for each country you reached, then "?" for the ones still to find.
function tripRow() {
  const c = C();
  return `<div class="trip">${c.route.map((id, i) => i < c.at ? `<span class="trip-stop done">${A.flag(id, 'trip-flag')}</span>`
    : i === c.at ? `<span class="trip-stop here">${A.flag(id, 'trip-flag')}<span class="trip-you">You</span></span>`
    : '<span class="trip-stop unknown">?</span>').join('<span class="trip-line">→</span>')}</div>`;
}

function openFile() {
  X.kb.close();
  const c = C();
  const found = E.thiefClues(c).filter(cl => c.file.some(f => c.countries[f.c].places[f.p].clue === cl)).length;
  $('#file-body').innerHTML = `${tripRow()}
    ${E.isLast(c) ? '' : `<h3>🧭 Next country</h3>${fileClues('next')}`}
    <h3>🕵️ The ${c.boss ? 'boss' : 'thief'} <span class="file-count">${found} / ${E.thiefClues(c).length}</span></h3>${fileClues('thief')}
    <h3>👑 Boss File <span class="file-count">${X.G.bossFile.length} / ${X.G.settings.cases}</span></h3>${bossClues()}`;
  $('#file').hidden = false;
}
$('#file')?.addEventListener('click', e => { if (e.target.id === 'file') $('#file').hidden = true; });

// ---------- taps ----------
function onClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const c = C();
  const act = b.dataset.act;
  if (act === 'begin' || act === 'map') return go({ name: 'country' });
  if (act === 'place') {
    const pi = +b.dataset.pi, p = E.country(c).places[pi];
    if (p.state === 'done') return go({ name: 'clue', pi });
    const h = E.visit(c, pi);
    c.view = c.result ? c.view : { name: 'place', pi };
    return spent(h);
  }
  if (act === 'speak') {
    const q = E.country(c).places[c.view.pi].puzzle;
    return speak(q.say);
  }
  if (act === 'teacher-ok') {
    E.teacherOk(c, c.view.pi);
    X.persist();
    return render();
  }
  if (act === 'ask-place') return E.canAsk(c) ? go({ name: 'ask-sure' }) : undefined;
  if (act === 'ask-yes') {
    const h = E.ask(c);
    if (!c.result) c.view = { name: 'ask' };
    return spent(h);
  }
  if (act === 'to-travel') return go({ name: 'travel' });
  if (act === 'back-travel') return go({ name: 'travel' });
  if (act === 'fly') {
    const r = E.travel(c, b.dataset.id);
    if (!c.result) c.view = r.ok ? { name: 'country' } : { name: 'nobody', id: b.dataset.id };
    if (r.ok) planeFly();
    return spent(r.cost);
  }
  if (act === 'to-arrest') return go({ name: 'arrest' });
  if (act === 'flip') {
    const id = +b.dataset.id;
    c.flipped = c.flipped.includes(id) ? c.flipped.filter(x => x !== id) : [...c.flipped, id];
    play('flip');
    X.persist();
    return render();
  }
  if (act === 'arrest') {
    const r = E.arrest(c, +b.dataset.id);
    if (!r.ok) play('wrong');
    if (E.bossCaught(X.G)) c.view = { name: 'won' };
    return spent(r.cost);
  }
  if (act === 'talk') {
    E.helperTalks(X.G);
    return go({ name: 'talk' });
  }
  if (act === 'next-case') {
    if (!c.talked) E.helperTalks(X.G); // never skip the Boss File line
    return X.newCase(c.no + 1);
  }
  if (act === 'play-again') return X.newGame();
  if (act === 'retry') return X.newCase(c.no);
}
