// Teacher sheet: every puzzle with its answer, grouped by word pack, plus the puzzles of the case
// in progress on this tablet (read from the saved game). Read-only: it never changes the save.
import { loadData } from './data.js';
import { load } from './store.js';
import { pic } from './art.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let D, saved, view;

// One puzzle as the kids see it (picture, question, sentence) and its answer.
export function card(q, where = '') {
  const [before, after] = (q.text || '{}').split('{}');
  const pics = q.pic ? (q.count ? `<span class="count">${pic(q.pic, 'pic')}<b>× ${q.count}</b></span>` : pic(q.pic, 'pic')) : '';
  // listening puzzles: the tablet reads q.say aloud
  const said = !q.say || q.say === q.ask ? '' : q.say === (q.text || '{}').replace('{}', q.answer) ? '<p class="say">🔊 The tablet reads it aloud.</p>' : `<p class="say">🔊 “${esc(q.say)}”</p>`;
  return `<div class="card">${where ? `<p class="where">${where}</p>` : ''}
    ${q.ask ? `<p class="ask">${esc(q.ask)}</p>` : ''}
    ${q.time ? `<p class="time">${esc(q.time)}</p>` : ''}
    ${pics ? `<div class="pics">${pics}</div>` : ''}
    ${said}
    <p class="line">${esc(before.trim())} <span class="blank">___</span> ${esc(after.trim())}</p>
    <p class="answer">${esc(q.answer)}</p>${q.level === 'hard' ? '<span class="tag">Hard</span>' : ''}</div>`;
}

function packList(id) {
  if (id === 'new') return (view.newWords || []).map(w => ({ say: w, text: '{}', answer: w, ask: 'Listen!' }));
  return (D.puzzles.puzzles[id] || []).filter(q => view.level === 'hard' || q.level !== 'hard');
}

// The case on this tablet right now: every place of the current country, with its owner.
function nowSection() {
  const g = saved.game, c = g?.case;
  if (!c || c.result || !c.countries?.[c.at]) return '';
  const k = c.countries[c.at], country = D.countries.countries.find(x => x.id === k.id);
  const name = i => g.settings?.names?.[i] || `Detective ${i + 1}`;
  const cards = k.places.map(p => {
    const pl = D.places.places.find(x => x.id === p.id) || { name: p.id, pic: '' };
    const done = p.state === 'done' ? ' <span class="done">✓ done</span>' : '';
    return card(p.puzzle, `${pic(pl.pic, 'tag-pic')} ${esc(pl.name)} · ${esc(name(p.owner))}${done}`);
  }).join('');
  return `<h2>📍 Now on this tablet: ${esc(country?.name || k.id)} <span>(case ${c.no})</span></h2>
    <div class="grid">${cards}</div>`;
}

function paint() {
  $('#level').innerHTML = [['easy', 'Easy'], ['hard', 'Hard']].map(([v, t]) =>
    `<button type="button" class="pack" data-level="${v}" aria-pressed="${view.level === v}">${t}</button>`).join('');
  $('#level-note').textContent = view.level === 'hard' ? 'Hard adds the Alphabet and other harder puzzles.' : '';
  const packs = D.wordpacks.packs.filter(p => p.id !== 'new' || view.newWords.length);
  $('#packs').innerHTML = packs.map(p =>
    `<button type="button" class="pack" data-pack="${p.id}" aria-pressed="${!!view.packs[p.id]}">${esc(p.name)}</button>`).join('')
    + '<button type="button" class="pack ghost" data-all="1">All</button><button type="button" class="pack ghost" data-all="0">None</button>';
  const shown = packs.filter(p => view.packs[p.id]).map(p => ({ p, list: packList(p.id) })).filter(x => x.list.length);
  $('#sheet').innerHTML = shown.length
    ? shown.map(({ p, list }) => `<section class="pack-sec"><h2>${esc(p.name)} <span>${list.length}</span></h2>
        <div class="grid">${list.map(q => card(q)).join('')}</div></section>`).join('')
    : '<p class="hint">No word packs chosen.</p>';
}

async function start() {
  try { D = await loadData(); } catch (e) {
    $('#error').hidden = false;
    $('#error').textContent = location.protocol === 'file:' ? 'Open this page through a server (the web site or python3 -m http.server).' : `Could not load the game data: ${e.message}`;
    return;
  }
  saved = load();
  const S = saved.game?.settings || saved.settings;
  view = {
    level: S?.level || 'hard',
    packs: S?.packs ? { ...S.packs } : Object.fromEntries(D.wordpacks.packs.map(p => [p.id, true])),
    newWords: S?.newWords || [],
  };
  $('#from-tablet').hidden = !S;
  const now = nowSection();
  $('#now').hidden = !now;
  $('#now').innerHTML = now;
  paint();
  document.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.level) view.level = b.dataset.level;
    else if (b.dataset.pack) view.packs[b.dataset.pack] = !view.packs[b.dataset.pack];
    else if (b.dataset.all) for (const p of D.wordpacks.packs) view.packs[p.id] = b.dataset.all === '1';
    else return;
    paint();
  });
  $('#print').addEventListener('click', () => print());
}
start();
