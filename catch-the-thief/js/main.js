// Catch the Thief: screens and flow. Rules and numbers are in rules.js, content in data/*.json.
import { loadData } from './data.js';
import { Keyboard, TextField } from './keyboard.js';
import * as store from './store.js';
import { TEAM, deadline, clockText } from './rules.js';
import { startGame, nextCase } from './engine.js';
import { probeSuspects } from './art.js';
import * as game from './game.js';
import { play, setSound } from './sound.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let D;           // content from data/*.json
let S;           // teacher settings
let G = null;    // the game in progress (null = not started)
const kb = new Keyboard($('#kb'));
kb.onKeySound = () => play('key');

function defaults() {
  return {
    size: 3, level: 'easy', mode: 'board', cases: 2,
    askName: D.askplace.defaultName,
    names: ['', '', '', ''],
    packs: Object.fromEntries(D.wordpacks.packs.map(p => [p.id, p.on !== false])),
    newWords: [],
    sound: true,
  };
}
const persist = () => { $('#save-warn').hidden = store.save({ settings: S, game: G }); };

// ---------- screens ----------
function show(id) {
  kb.close();
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
  window.scrollTo(0, 0);
}

// ---------- setup ----------
function seg(box, options, get, set) {
  box.innerHTML = options.map(([v, label]) => `<button type="button" class="seg-btn" data-v="${v}">${esc(label)}</button>`).join('');
  const paint = () => box.querySelectorAll('.seg-btn').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === String(get()))));
  box.addEventListener('click', e => {
    const b = e.target.closest('.seg-btn');
    if (!b) return;
    set(b.dataset.v);
    paint();
    persist();
    paintSetup();
  });
  paint();
}

function paintSetup() {
  const t = TEAM[S.size];
  $('#size-note').textContent = `${t.places} places in each country · ${t.countries} countries · deadline ${clockText(deadline(S.size))}`;
  $('#opt-packs').querySelectorAll('.pack').forEach(b => b.setAttribute('aria-pressed', String(!!S.packs[b.dataset.id])));
  $('#new-words').innerHTML = S.newWords.map((w, i) => `<button type="button" class="pack word" data-i="${i}" aria-label="Remove ${esc(w)}">${esc(w)} <b>×</b></button>`).join('');
}

function buildSetup() {
  seg($('#opt-size'), [[1, '1'], [2, '2'], [3, '3'], [4, '4']], () => S.size, v => { S.size = +v; });
  seg($('#opt-level'), [['easy', 'Easy'], ['hard', 'Hard']], () => S.level, v => { S.level = v; });
  seg($('#opt-mode'), [['tablet', 'Tablet only'], ['board', 'Board first, then tablet']], () => S.mode, v => { S.mode = v; });
  seg($('#opt-cases'), [1, 2, 3, 4, 5].map(n => [n, String(n)]), () => S.cases, v => { S.cases = +v; });

  const ask = new TextField($('#opt-ask'), {
    value: S.askName === D.askplace.defaultName ? '' : S.askName, max: 12, extras: '?', placeholder: D.askplace.defaultName,
    onChange: v => { S.askName = v.trim() || D.askplace.defaultName; persist(); },
    onOk: () => kb.close(),
  });
  $('#opt-ask').addEventListener('click', () => kb.open(ask));

  $('#opt-packs').innerHTML = D.wordpacks.packs.map(p => `<button type="button" class="pack" data-id="${p.id}">${esc(p.name)}</button>`).join('');
  $('#opt-packs').addEventListener('click', e => {
    const b = e.target.closest('.pack');
    if (!b) return;
    S.packs[b.dataset.id] = !S.packs[b.dataset.id];
    persist(); paintSetup();
  });
  const all = on => () => { for (const p of D.wordpacks.packs) S.packs[p.id] = on; persist(); paintSetup(); };
  $('#packs-all').addEventListener('click', all(true));
  $('#packs-none').addEventListener('click', all(false));

  const nw = new TextField($('#new-word'), {
    max: 16, extras: "-'", placeholder: '+ Add a word',
    onOk: v => {
      if (!v) return kb.close();
      if (!/[a-z]/i.test(v)) return nw.nudge();
      if (!S.newWords.some(w => w.toLowerCase() === v.toLowerCase())) S.newWords.push(v);
      S.packs.new = true;
      nw.setValue('');
      persist(); paintSetup();
    },
  });
  $('#new-word').addEventListener('click', () => kb.open(nw));
  $('#new-words').addEventListener('click', e => {
    const b = e.target.closest('.word');
    if (!b) return;
    S.newWords.splice(+b.dataset.i, 1);
    persist(); paintSetup();
  });

  $('#to-team').addEventListener('click', () => {
    const err = setupError();
    $('#setup-error').hidden = !err;
    $('#setup-error').textContent = err || '';
    if (!err) openTeam();
  });
  paintSetup();
}

// Which puzzle packs are usable with these settings.
export function activePacks() {
  return D.wordpacks.packs.filter(p => S.packs[p.id] && (p.id === 'new' ? S.newWords.length : D.puzzles.puzzles[p.id]?.length));
}
function setupError() {
  if (!activePacks().length) return 'Turn on at least one word pack (or add new words).';
  return '';
}

// ---------- team names ----------
function openTeam() {
  show('screen-team');
  const box = $('#names');
  box.innerHTML = Array.from({ length: S.size }, (_, i) =>
    `<div class="name-row"><span class="name-num">${i + 1}</span><div class="tfield big" data-i="${i}" aria-label="Name ${i + 1}"></div></div>`).join('');
  const fields = [...box.querySelectorAll('.tfield')].map(el => {
    const i = +el.dataset.i;
    const f = new TextField(el, {
      value: S.names[i] || '', max: 12, placeholder: `Detective ${i + 1}`,
      onChange: v => { S.names[i] = v.trim(); persist(); },
      onOk: () => (fields[i + 1] ? kb.open(fields[i + 1]) : kb.close()),
    });
    el.addEventListener('click', () => kb.open(f));
    return f;
  });
  if (fields[0] && !S.names[0]) kb.open(fields[0]);
}
export const nameOf = i => S.names[i] || `Detective ${i + 1}`;

$('#team-back').addEventListener('click', () => show('screen-setup'));
$('#start').addEventListener('click', () => newGame(S));

// A new game: a secret boss, then case 1. "Play again" uses the same settings and names.
function newGame(settings) {
  G = { started: Date.now(), settings: structuredClone(settings), case: null, ...startGame(D, settings) };
  G.case = nextCase(D, G, 1);
  persist();
  openGame();
}

// ---------- game ----------
function newCase(no) {
  G.case = nextCase(D, G, no);
  persist();
  game.mount(ctx());
}
const ctx = () => ({ D, G, kb, persist, nameOf: i => G.settings.names[i] || `Detective ${i + 1}`, newCase, newGame: () => newGame(G.settings) });

function openGame() {
  show('screen-game');
  $('#team-line').textContent = Array.from({ length: G.settings.size }, (_, i) => G.settings.names[i] || `Detective ${i + 1}`).join(' · ');
  try {
    game.mount(ctx());
  } catch (e) { // a saved game this version cannot draw: start fresh rather than show a blank screen
    console.warn('Saved game could not be opened', e);
    G = null;
    persist();
    show('screen-setup');
    const note = $('#resume-note');
    note.textContent = 'The saved game could not be opened. Please start a new one.';
    note.hidden = false;
    setTimeout(() => { note.hidden = true; }, 6000);
  }
}

// ---------- settings + long-press reset ----------
$('#open-settings').addEventListener('click', () => { kb.close(); paintSound(); $('#settings').hidden = false; });
function paintSound() {
  setSound(S.sound !== false);
  $('#sound-btn').setAttribute('aria-pressed', String(S.sound !== false));
  $('#sound-btn').textContent = S.sound !== false ? '🔊 Sounds: on' : '🔇 Sounds: off';
}
$('#sound-btn').addEventListener('click', () => { S.sound = S.sound === false; paintSound(); persist(); play('tap'); });
$('#close-settings').addEventListener('click', () => { $('#settings').hidden = true; if (G) game.mount(ctx()); });

const HOLD_MS = 2000;
function holdButton(btn, done) {
  let timer = 0;
  const start = e => {
    if (e.type === 'keydown' && (e.repeat || (e.key !== 'Enter' && e.key !== ' '))) return;
    e.preventDefault();
    btn.classList.add('holding');
    timer = setTimeout(() => { stop(); done(); }, HOLD_MS);
  };
  const stop = () => { clearTimeout(timer); btn.classList.remove('holding'); };
  btn.style.setProperty('--hold', HOLD_MS + 'ms');
  btn.addEventListener('pointerdown', start);
  btn.addEventListener('keydown', start);
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel', 'keyup', 'blur']) btn.addEventListener(ev, stop);
  btn.addEventListener('contextmenu', e => e.preventDefault());
}
holdButton($('#reset'), () => {
  G = null;
  persist();
  $('#settings').hidden = true;
  show('screen-setup');
});

// ---------- boot ----------
(async () => {
  try {
    D = await loadData();
  } catch (e) {
    const fileMode = location.protocol === 'file:';
    $('#boot').innerHTML = fileMode
      ? 'This game needs a web server. Open it from the online games page, or run <b>python3 -m http.server</b> in the Games folder and go to <b>http://localhost:8000</b>.'
      : `Could not load the game data. ${esc(e.message)}`;
    return;
  }
  await probeSuspects(D.suspects.suspects, D.suspects.pictures === true);
  $('#boot').hidden = true;
  const saved = store.load();
  S = { ...defaults(), ...(saved.settings || {}) };
  S.packs = { ...defaults().packs, ...(S.packs || {}) };
  G = saved.game?.case ? saved.game : null;
  paintSound();
  if (G && !G.boss) Object.assign(G, startGame(D, G.settings)); // a game saved before the boss existed
  buildSetup();
  if (G) openGame(); else show('screen-setup');
})();
