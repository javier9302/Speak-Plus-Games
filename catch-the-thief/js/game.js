// The case screens: intro → country (places) → puzzle → clue → travel → … → arrest → caught / escaped.
// The case itself (C) lives in the saved game, so a refresh comes back to the same screen.
import * as E from './engine.js';
import * as A from './art.js';
import { Blanks } from './keyboard.js';
import { TEAM, clockText } from './rules.js';
import { speak, canSpeak } from './speech.js';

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

// One clue as a picture (Easy) or words (Hard).
export function clueView(clue) {
  const D = X.D;
  const easy = level() === 'easy';
  if (clue.type === 'flag' || clue.type === 'thing') {
    const k = countryById(clue.country);
    const body = clue.type === 'flag'
      ? (easy ? A.flag(k.id, 'clue-flag') : `<p class="clue-words">${esc(cap(listWords(k.flagColours)))}</p>`)
      : (easy ? A.pic(k.thing.pic, 'clue-pic') : `<p class="clue-words">${esc(k.thing.word)}</p>`);
    return { label: clue.type === 'flag' ? 'Next country: the flag' : 'Next country', kind: 'next', body };
  }
  const s = suspectById(C().thief);
  if (!easy) return { label: 'The thief', kind: 'thief', body: `<p class="clue-words">${esc(clueText(clue, s))}</p>` };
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
  return { label: 'The thief', kind: 'thief', body };
}

// ---------- screens ----------
function render() {
  const c = C();
  paintClock();
  $('#file-btn-row').hidden = !['country', 'place', 'travel', 'arrest', 'nobody'].includes(c.view.name);
  const v = c.view;
  const html = {
    intro: introView, country: countryView, place: placeView, clue: clueScreen, travel: travelView,
    nobody: nobodyView, arrest: arrestView, caught: caughtView, escaped: escapedView,
  }[v.name]?.() ?? '';
  $('#stage').innerHTML = html;
  $('#stage').dataset.view = v.name;
  if (v.name === 'place') mountPuzzle();
  else X.kb.close();
}

function go(view) { C().view = view; X.persist(); render(); }

function introView() {
  const st = X.D.stories, c = C();
  return `<div class="center-col">
    <p class="case-no">Case ${c.no}</p>
    ${A.pic(c.story.pic, 'hero-pic')}
    <p class="say-big">${esc(st.intro.replace('{thing}', c.story.thing))}</p>
    <button class="btn btn-primary btn-big" data-act="begin" type="button">${esc(st.go)}</button></div>`;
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
    <div class="actions">${done ? (E.isLast(c)
      ? '<button class="btn btn-go btn-big" data-act="to-arrest" type="button">Arrest the thief!</button>'
      : '<button class="btn btn-go btn-big" data-act="to-travel" type="button">Travel ✈️</button>') : ''}</div>`;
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
    </div>`;
}

let blanks = null;
function mountPuzzle() {
  const c = C(), pi = c.view.pi, q = E.country(c).places[pi].puzzle;
  blanks = new Blanks($('#blanks'), q.answer, {
    onOk: correct => {
      if (correct) {
        E.answer(c, pi, true);
        $('#blanks').classList.add('right');
        X.kb.close();
        X.persist();
        setTimeout(() => go({ name: 'clue', pi }), 700);
      } else {
        const h = E.answer(c, pi, false);
        blanks.nudge();
        costPop(h);
        X.persist();
        if (c.result) return render();
        paintClock();
        setTimeout(() => blanks.clear(), 350);
      }
    },
  });
  X.kb.open(blanks);
  if (q.say && !q.count && !q.ask?.startsWith('How many')) speak(q.say);
}

function clueScreen() {
  const c = C(), p = E.country(c).places[c.view.pi];
  const v = clueView(p.clue);
  return `<div class="center-col clue-card ${v.kind}">
    <p class="clue-label">${v.kind === 'thief' ? '🕵️' : '🧭'} ${esc(v.label)}</p>
    <div class="clue-body">${v.body}</div>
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
    <aside class="arrest-clues"><p class="clue-label">🕵️ The thief</p>${fileClues('thief', 'mini')}</aside>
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
    <button class="btn btn-primary btn-big" data-act="next-case" type="button">Next case</button></div>`;
}

function escapedView() {
  return `<div class="center-col lose">${A.pic('🏃💨', 'hero-pic')}
    <p class="say-big">Oh no! The thief escaped!</p>
    <button class="btn btn-primary btn-big" data-act="retry" type="button">Try again</button></div>`;
}

// ---------- Detective File ----------
function fileClues(kind, size = '') {
  const c = C();
  const items = c.file.map(({ c: ci, p }) => c.countries[ci].places[p].clue)
    .filter(cl => (kind === 'thief') === (cl.type === 'thief'))
    .filter(cl => kind === 'thief' || cl.country === c.route[c.at + 1]); // next-country clues: only for where you go now
  if (!items.length) return '<p class="sub">No clues yet.</p>';
  return `<div class="file-list ${size}">${items.map(cl => `<div class="file-item">${clueView(cl).body}</div>`).join('')}</div>`;
}

function openFile() {
  X.kb.close();
  const c = C();
  $('#file-body').innerHTML = `${E.isLast(c) ? '' : `<h3>🧭 Next country</h3>${fileClues('next')}`}<h3>🕵️ The thief</h3>${fileClues('thief')}`;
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
  if (act === 'to-travel') return go({ name: 'travel' });
  if (act === 'back-travel') return go({ name: 'travel' });
  if (act === 'fly') {
    const r = E.travel(c, b.dataset.id);
    if (!c.result) c.view = r.ok ? { name: 'country' } : { name: 'nobody', id: b.dataset.id };
    return spent(r.cost);
  }
  if (act === 'to-arrest') return go({ name: 'arrest' });
  if (act === 'flip') {
    const id = +b.dataset.id;
    c.flipped = c.flipped.includes(id) ? c.flipped.filter(x => x !== id) : [...c.flipped, id];
    X.persist();
    return render();
  }
  if (act === 'arrest') {
    const r = E.arrest(c, +b.dataset.id);
    return spent(r.cost);
  }
  if (act === 'next-case') return X.newCase(c.no + 1);
  if (act === 'retry') return X.newCase(c.no);
}
