// Teacher panel: write a word for each kid, run the round, run the battle.

import { connect, secondsLeft, esc } from '/shared/socket.js';
import { BattleView } from '/shared/battle-view.js';
import { ZONES, ZONE_LABELS } from '/shared/physics.js';
import { unlock, play, setMuted } from '/shared/sounds.js';
import { awardsHTML, statsRowsHTML, medalHTML, MEDALS, ZONE_ICONS } from '/shared/stats-view.js';

const $ = (id) => document.getElementById(id);
const PHASE_NAMES = { setup: 'Write words', round: 'Spelling!', results: 'Results', battle: 'Battle', over: 'Game over' };

let state = null;
let lastPhase = null;
let lastWinner = null;
const view = new BattleView($('canvas'));
view.setSounds(play);
view.setClock(() => net.serverNow());

// The teacher's own sound switch is remembered on this computer.
const MY_SOUND_KEY = 'word-catapult-teacher-sound';
let mySound = true;
try {
  mySound = localStorage.getItem(MY_SOUND_KEY) !== 'off';
} catch {
  /* ignore */
}
setMuted(!mySound);
$('set-my-sound').checked = mySound;
$('set-my-sound').onchange = (e) => {
  mySound = e.target.checked;
  setMuted(!mySound);
  try {
    localStorage.setItem(MY_SOUND_KEY, mySound ? 'on' : 'off');
  } catch {
    /* ignore */
  }
};

// Online the server asks for a PIN; it is remembered in this browser.
const PIN_KEY = 'word-catapult-pin';
let pin = '';
try {
  pin = localStorage.getItem(PIN_KEY) || '';
} catch {
  /* ignore */
}

const net = connect({
  onOpen: () => net.send({ t: 'hello', role: 'teacher', pin }),
  onMessage,
  onStatus: (online) => {
    $('net').textContent = online ? 'Online' : 'Connecting…';
    $('net').classList.toggle('off', !online);
  },
});

const send = (t, extra = {}) => net.send({ t, ...extra });

$('pin-form').addEventListener('submit', (e) => {
  e.preventDefault();
  pin = $('pin').value.trim();
  try {
    localStorage.setItem(PIN_KEY, pin);
  } catch {
    /* ignore */
  }
  $('pin-error').textContent = 'Checking…';
  net.send({ t: 'hello', role: 'teacher', pin });
});

// The CSV links carry the PIN (the server checks it before sending the file).
function csvLinks() {
  const q = pin ? `?pin=${encodeURIComponent(pin)}` : '';
  $('csv').href = `/teacher/log.csv${q}`;
  $('stats-csv').href = `/teacher/stats.csv${q}`;
}
document.addEventListener('pointerdown', unlock, { passive: true });
document.addEventListener('keydown', unlock);

function onMessage(msg) {
  if (msg.t === 'needPin') {
    $('pin-box').classList.remove('hidden');
    $('pin-error').textContent = msg.wrong ? 'Wrong PIN. Try again.' : '';
    $('pin').value = '';
    $('pin').focus();
  } else if (msg.t === 'state') {
    $('pin-box').classList.add('hidden');
    state = msg;
    render();
  } else if (msg.t === 'action') {
    view.playAction(msg);
  } else if (msg.t === 'intercept') {
    view.intercept(msg);
  } else if (msg.t === 'resolve') {
    view.resolve(msg);
  } else if (msg.t === 'shot') {
    view.playShot(msg);
  } else if (msg.t === 'error') {
    toast(msg.message);
  }
}

let toastTimer = null;
function toast(text) {
  let el = document.querySelector('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 3500);
}

// ── Controls ──

$('btn-start').onclick = () => send('start');
$('btn-pause').onclick = () => send(state?.round?.paused ? 'resume' : 'pause');
$('btn-skip').onclick = () => send('skip');
$('btn-battle').onclick = () => send('openBattle');
$('btn-next').onclick = () => send('nextRound');
$('btn-auto').onclick = () => send('auto');
$('btn-skip-throw').onclick = () => send('skip');
$('set-duration').onchange = (e) => send('settings', { duration: Number(e.target.value) });
// Typing a life always means "Fixed" (also from Auto).
$('set-hp').onchange = (e) => send('settings', { castleHp: Number(e.target.value) });
$('set-hard-bonus').onchange = (e) => send('settings', { hardBonus: e.target.value });
$('set-easy-no-gold').onchange = (e) => send('settings', { easyNoGold: e.target.checked });
$('set-hp-mode').onchange = (e) =>
  send('settings', { castleHp: e.target.value === 'auto' ? 'auto' : Number($('set-hp').value) || state.castles.max });
$('set-tablet-sound').onchange = (e) => send('settings', { tabletSound: e.target.checked });
const numSetting = (id, key) => ($(id).onchange = (e) => send('settings', { [key]: Number(e.target.value) }));
numSetting('set-wait-start', 'waitStart');
numSetting('set-wait-step', 'waitStep');
numSetting('set-wait-max', 'waitMax');
numSetting('set-gold', 'goldMax');
numSetting('set-silver', 'silverMax');
$('btn-bot').onclick = () => send('addBot');

// Rocks & zones: one number per zone, one multiplier per rock.
$('zone-points').innerHTML = ZONES.map(
  (z) => `<label title="${ZONE_LABELS[z]}">${ZONE_ICONS[z]} ${ZONE_LABELS[z]} <input id="zp-${z}" type="number" min="0" max="50" step="1" /></label>`,
).join('');
for (const z of ZONES) $(`zp-${z}`).onchange = (e) => send('settings', { zonePoints: { [z]: Number(e.target.value) } });
$('btn-zones-default').onclick = () => send('settings', { zonePoints: 'default', rockMult: 'default', teacherRock: 'silver' });
for (const r of ['gold', 'silver', 'bronze']) $(`rm-${r}`).onchange = (e) => send('settings', { rockMult: { [r]: Number(e.target.value) } });
$('set-teacher-rock').onchange = (e) => send('settings', { teacherRock: e.target.value });

// Throw difficulty
const PRESETS = {
  easy: { trajectory: 'always', wind: 'off', osc: false, oscSpeed: 'slow', throwTimer: 0, target: 'off' },
  normal: { trajectory: 'gold', wind: 'light', osc: true, oscSpeed: 'slow', throwTimer: 10, target: 'off' },
  challenge: { trajectory: 'off', wind: 'random', osc: true, oscSpeed: 'normal', throwTimer: 6, target: 'moving' },
};
for (const b of document.querySelectorAll('.preset')) b.onclick = () => send('settings', { preset: b.dataset.preset });
$('set-trajectory').onchange = (e) => send('settings', { trajectory: e.target.value });
numSetting('set-trajectory-rounds', 'trajectoryRounds');
$('set-wind').onchange = (e) => send('settings', { wind: e.target.value });
$('set-osc').onchange = (e) => send('settings', { osc: e.target.checked });
$('set-osc-speed').onchange = (e) => send('settings', { oscSpeed: e.target.value });
numSetting('set-throw-timer', 'throwTimer');
$('set-target').onchange = (e) => send('settings', { target: e.target.value });
numSetting('set-target-points', 'targetPoints');

// Defense
$('set-shield').onchange = (e) => send('settings', { shield: e.target.checked });
numSetting('set-shield-block', 'shieldBlock');
numSetting('set-shield-max', 'shieldMax');
$('set-repair').onchange = (e) => send('settings', { repair: e.target.checked });
numSetting('set-repair-points', 'repairPoints');
$('set-streak').onchange = (e) => send('settings', { streak: e.target.checked });
$('set-intercept').onchange = (e) => send('settings', { intercept: e.target.value });
numSetting('set-intercept-one', 'interceptOne');
numSetting('set-intercept-two', 'interceptTwo');

// The settings card can be folded away; remembered on this computer.
const SETTINGS_KEY = 'word-catapult-settings-open';
function showSettings(open) {
  $('settings').classList.toggle('hidden', !open);
  $('btn-settings').setAttribute('aria-expanded', String(open));
  try {
    localStorage.setItem(SETTINGS_KEY, open ? 'open' : 'closed');
  } catch {
    /* ignore */
  }
}
let settingsOpen = true;
try {
  settingsOpen = localStorage.getItem(SETTINGS_KEY) !== 'closed';
} catch {
  /* ignore */
}
showSettings(settingsOpen);
$('btn-settings').onclick = () => showSettings($('settings').classList.contains('hidden'));

// Dangerous buttons ask for a second click instead of a popup.
function confirmButton(btn, action) {
  const label = btn.textContent;
  let armed = null;
  btn.onclick = () => {
    if (armed) {
      clearTimeout(armed);
      armed = null;
      btn.textContent = label;
      action();
      return;
    }
    btn.textContent = 'Sure? Click again';
    armed = setTimeout(() => {
      armed = null;
      btn.textContent = label;
    }, 3000);
  };
}
confirmButton($('btn-reset'), () => send('reset'));
confirmButton($('btn-clear-log'), () => send('clearLog'));

// ── Kids table ──

const rowEls = new Map(); // player id → { tr, input, ... }

function makeRow(p) {
  const tr = document.createElement('tr');
  tr.innerHTML = `
    <td class="name"><span class="dot"></span><span class="n"></span></td>
    <td><span class="badge"></span></td>
    <td><div class="word-cell"><input class="word-input" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="24" />
      <select class="level" title="Word difficulty. Hard = a bonus for the kid.">
        <option value="easy">Easy</option>
        <option value="medium">Medium</option>
        <option value="hard">🌶️ Hard</option>
      </select></div></td>
    <td class="live"><div class="slots"></div><div class="wrong"></div></td>
    <td><button class="remove" title="Remove this kid">✕</button></td>`;
  const input = tr.querySelector('input');
  const level = tr.querySelector('.level');
  level.addEventListener('change', () => send('level', { id: tr.dataset.id, level: level.value }));
  const assign = () => {
    const word = input.value.trim();
    const p = state?.players.find((x) => x.id === tr.dataset.id);
    if (p && p.word !== word.toLowerCase()) send('assign', { id: tr.dataset.id, word });
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      assign();
      focusNext(input);
    }
  });
  input.addEventListener('change', assign); // Tab or click elsewhere
  const removeBtn = tr.querySelector('.remove');
  confirmButton(removeBtn, () => send('remove', { id: tr.dataset.id }));
  removeBtn.textContent = '✕';
  return { tr, input, level };
}

function focusNext(input) {
  const inputs = [...document.querySelectorAll('.word-input:not(:disabled)')];
  const next = inputs[inputs.indexOf(input) + 1];
  if (next) next.focus();
  else input.blur();
}

function statusLabel(p, phase) {
  if (phase === 'setup') return p.word ? ['ready', 'Ready'] : ['', 'No word'];
  return (
    {
      playing: ['playing', p.sends ? `Spelling… · ${p.sends} sent` : 'Spelling…'],
      won: ['won', `${MEDALS[p.tier] || '✓'} Done${p.fast ? ' ⚡' : ''}`],
      lost: ['lost', "✗ Time's up"],
      sitout: ['', 'Watching'],
      idle: ['', 'Joined late'],
    }[p.status] || ['', p.status]
  );
}

/** One line per send with mistakes: "Send 1: pos 2 D→B · pos 4 A→E" (expected→typed). */
function wrongLines(wrong) {
  const bySend = new Map();
  for (const w of wrong || []) {
    if (!bySend.has(w.n)) bySend.set(w.n, []);
    bySend.get(w.n).push(`pos ${w.i + 1} ${w.exp.toUpperCase()}→${w.got.toUpperCase()}`);
  }
  return [...bySend].map(([n, list]) => `<div>Send ${n}: ${esc(list.join(' · '))}</div>`).join('');
}

function renderRows() {
  const tbody = $('rows');
  const seen = new Set();
  const editable = state.phase === 'setup';
  state.players.forEach((p, index) => {
    seen.add(p.id);
    let r = rowEls.get(p.id);
    if (!r) {
      r = makeRow(p);
      r.tr.dataset.id = p.id;
      rowEls.set(p.id, r);
    }
    // Keep the server order, but only move a row when needed:
    // moving it would take the focus away from the word the teacher is typing.
    if (tbody.children[index] !== r.tr) tbody.insertBefore(r.tr, tbody.children[index] || null);
    r.tr.classList.toggle('off', !p.connected);
    r.tr.querySelector('.dot').classList.toggle('off', !p.connected);
    r.tr.querySelector('.dot').title = p.connected ? 'Online' : 'Offline';
    r.tr.querySelector('.n').innerHTML = esc(p.name) + (p.bot ? '<span class="bot-tag">🤖</span>' : '');
    const [cls, label] = statusLabel(p, state.phase);
    const badge = r.tr.querySelector('.badge');
    badge.className = 'badge ' + cls;
    badge.textContent = label;
    // Never overwrite what the teacher is typing.
    if (document.activeElement !== r.input) r.input.value = p.word;
    r.input.disabled = !editable;
    if (document.activeElement !== r.level) r.level.value = p.level || 'medium';
    r.level.disabled = !editable;
    r.level.classList.toggle('hard', p.level === 'hard');
    r.input.classList.toggle('saved', Boolean(p.word) && r.input.value.trim().toLowerCase() === p.word);
    const slots = r.tr.querySelector('.slots');
    // Green = right (locked) · grey = typed, not sent yet.
    slots.innerHTML = p.slots
      ? p.slots
          .map((ch, i) => {
            const typed = ch === null && p.typed?.[i];
            const cls = ch === ' ' ? 'gap' : ch ? 'ok' : typed ? 'typed' : '';
            return `<div class="slot ${cls}">${esc(ch || typed || '')}</div>`;
          })
          .join('')
      : '';
    const waitLeft = state.phase === 'round' && p.status === 'playing' ? p.lockedUntil - net.serverNow() : 0;
    r.tr.querySelector('.wrong').innerHTML =
      wrongLines(p.wrong) + (waitLeft > 0 ? '<div class="wait">⏳ waiting after a wrong Send</div>' : '');
  });
  for (const [id, r] of rowEls) {
    if (!seen.has(id)) {
      r.tr.remove();
      rowEls.delete(id);
    }
  }
  $('no-kids').classList.toggle('hidden', state.players.length > 0);
  const online = state.players.filter((p) => p.connected).length;
  $('kid-count').textContent = state.players.length ? `${online} online / ${state.players.length}` : '';
}

// ── Render ──

let tick = null;
function render() {
  const s = state;
  $('phase').textContent = PHASE_NAMES[s.phase] || s.phase;
  $('round-no').textContent = s.roundNo ? `Round ${s.roundNo}` : '';

  if (s.phase !== lastPhase) {
    if (s.phase === 'setup' && lastPhase !== null) {
      // New words: start typing in the first row.
      setTimeout(() => document.querySelector('.word-input:not(:disabled)')?.focus(), 50);
    }
    if (s.phase === 'round') play('start');
    lastPhase = s.phase;
  }

  // Buttons for this phase
  const b = s.battle;
  $('btn-start').disabled = s.phase !== 'setup';
  $('btn-pause').disabled = s.phase !== 'round';
  $('btn-pause').textContent = s.round?.paused ? '▶ Resume' : '⏸ Pause';
  $('btn-skip').disabled = s.phase !== 'round';
  $('btn-skip').title = 'End the round now';
  $('btn-battle').disabled = s.phase !== 'results';
  $('btn-next').disabled = !(s.phase === 'battle' && b?.done);
  const canThrow = s.phase === 'battle' && b?.turn && !b.busy;
  $('btn-auto').disabled = !canThrow;
  $('btn-skip-throw').disabled = !canThrow;

  if (document.activeElement !== $('set-duration')) $('set-duration').value = s.settings.duration;
  // Castle life: "Auto" shows the life it chose (read-only); "Fixed" lets the teacher type it.
  const auto = s.settings.castleHp === 'auto';
  $('set-hp-mode').value = auto ? 'auto' : 'fixed';
  if (document.activeElement !== $('set-hp')) $('set-hp').value = auto ? s.castles.max : s.settings.castleHp;
  // How Auto works it out: kids × 25 × throw difficulty × defense.
  const al = s.autoLife;
  $('auto-life').textContent = al
    ? `${auto ? 'Auto' : 'Auto would be'}: ${al.kids} kid${al.kids === 1 ? '' : 's'} × ${al.perKid}${al.throwing !== 1 ? ` × ${al.throwing} (throwing)` : ''}${al.defense !== 1 ? ` × ${al.defense} (defense)` : ''} = ${al.life}` +
      (auto && al.life !== s.castles.max ? ` · this game: ${s.castles.max}` : '')
    : '';
  $('set-hard-bonus').value = s.settings.hardBonus;
  $('set-easy-no-gold').checked = s.settings.easyNoGold;

  $('set-tablet-sound').checked = s.settings.tabletSound;
  const setNum = (id, v) => {
    if (document.activeElement !== $(id)) $(id).value = v;
  };
  setNum('set-wait-start', s.settings.waitStart);
  setNum('set-wait-step', s.settings.waitStep);
  setNum('set-wait-max', s.settings.waitMax);
  setNum('set-gold', s.settings.goldMax);
  setNum('set-silver', s.settings.silverMax);
  for (const z of ZONES) setNum(`zp-${z}`, s.settings.zonePoints[z]);
  for (const r of ['gold', 'silver', 'bronze']) setNum(`rm-${r}`, s.settings.rockMult[r]);
  $('set-teacher-rock').value = s.settings.teacherRock;
  const st = s.settings;
  $('set-trajectory').value = st.trajectory;
  setNum('set-trajectory-rounds', st.trajectoryRounds);
  $('trajectory-rounds-label').classList.toggle('hidden', st.trajectory !== 'first');
  $('set-wind').value = st.wind;
  $('set-osc').checked = st.osc;
  $('set-osc-speed').value = st.oscSpeed;
  $('set-osc-speed').disabled = !st.osc;
  $('set-throw-timer').value = String(st.throwTimer);
  $('set-target').value = st.target;
  setNum('set-target-points', st.targetPoints);
  $('set-shield').checked = st.shield;
  $('set-shield-block').value = String(st.shieldBlock);
  $('set-shield-block').disabled = !st.shield;
  setNum('set-shield-max', st.shieldMax);
  $('set-shield-max').disabled = !st.shield;
  $('set-repair').checked = st.repair;
  setNum('set-repair-points', st.repairPoints);
  $('set-repair-points').disabled = !st.repair;
  $('set-streak').checked = st.streak;
  $('set-intercept').value = st.intercept;
  $('set-intercept-one').value = String(st.interceptOne);
  $('set-intercept-two').value = String(st.interceptTwo);
  for (const id of ['set-intercept-one', 'set-intercept-two']) $(id).disabled = st.intercept === 'off';
  // The preset button lights up while the settings match it.
  for (const b of document.querySelectorAll('.preset')) {
    const pr = PRESETS[b.dataset.preset];
    b.classList.toggle('on', Object.keys(pr).every((k) => st[k] === pr[k] || (k === 'oscSpeed' && !st.osc && !pr.osc)));
  }
  $('join-url').textContent = (s.joinUrl || location.origin).replace(/^https?:\/\//, '');

  csvLinks();
  $('hint').textContent = hint(s);
  renderRows();
  renderClock();
  renderBattle();
  renderResults();
  renderLog();
  renderStats();
}

function renderStats() {
  const st = state.stats;
  $('t-awards').innerHTML = awardsHTML(st);
  $('t-stats').innerHTML = st.rows.length ? statsRowsHTML(st) : '<tr><td colspan="9" class="empty">No words yet in this game.</td></tr>';
  $('t-mixups').innerHTML = st.confusions.length
    ? st.confusions.map((c) => `<li>${esc(c.pair)} <small>×${c.count}</small></li>`).join('')
    : '<li class="empty" style="background:none">None yet 🎉</li>';
}

function hint(s) {
  switch (s.phase) {
    case 'setup':
      return s.players.length
        ? 'Say each word to the kid and type it in their row (Enter or Tab). Then press Start round.'
        : 'Waiting for kids to join…';
    case 'round':
      return s.round?.paused ? 'Paused. Kids cannot type.' : 'Kids are spelling. Letters appear live.';
    case 'results':
      if (s.results?.streak === 'all' && !s.results.prize) return 'Everybody spelled it! The kids vote for the prize on their tablets (on a tie, you decide). Then press Open battle.';
      return 'Round finished. Press Open battle when you are ready.';
    case 'battle':
      if (b(s)?.done) return 'No throws left. Press Next round to write new words.';
      if (s.battle?.turn?.stage === 'choose') return 'A kid is choosing Attack, Shield or Repair on their tablet (8 s, then Attack).';
      return s.battle?.turn?.side === 'teacher'
        ? 'Your turn: drag back on the battle picture and let go, or press Auto throw.'
        : 'A kid is throwing from their tablet. If they are away, use Auto throw or Skip throw.';
    case 'over':
      return s.winner === 'team' ? 'The kids won! Press New game to play again.' : 'You won! Press New game to play again.';
    default:
      return '';
  }
}
const b = (s) => s.battle;

function renderClock() {
  const clock = $('clock');
  clearInterval(tick);
  if (state.phase !== 'round' || !state.round) {
    clock.classList.add('hidden');
    return;
  }
  clock.classList.remove('hidden');
  const update = () => {
    if (!state.round) return clearInterval(tick);
    const left = secondsLeft(state.round, net.serverNow());
    clock.textContent = Math.ceil(left);
    clock.classList.toggle('low', left <= 5);
  };
  update();
  tick = setInterval(update, 250);
}

function renderBattle() {
  view.setCastles(state.castles);
  view.setTurn(state.phase === 'battle' && !state.battle?.busy ? state.battle?.turn : null);
  view.setField(state.phase === 'battle' || state.phase === 'over' ? state.battle : null);
  view.setDefense(state.defense);
  const bt = state.battle;
  const turn = $('turn');
  turn.className = 'turn';
  const mine = state.phase === 'battle' && bt?.turn?.side === 'teacher' && !bt.busy;
  view.setAim(mine ? 'teacher' : null, (aim) => send('launch', aim));
  if (state.phase === 'over' && lastWinner !== state.winner) setTimeout(() => view.celebrate(state.winner), 1300);
  lastWinner = state.phase === 'over' ? state.winner : null;
  if (state.phase === 'over') {
    turn.textContent = state.winner === 'team' ? '🏆 Kids win!' : '🏰 Teacher wins!';
  } else if (!bt) {
    turn.textContent = state.phase === 'battle' ? '' : 'Opens after the word round';
  } else if (bt.done) {
    turn.textContent = 'No throws left';
  } else {
    const rock = { gold: '🥇 big rock', silver: '🥈 normal rock', bronze: '🥉 small rock', giant: '💥 SUPER SHOT, giant rock' }[bt.turn.rock] || '';
    let who = (bt.turn.side === 'teacher' ? 'Your turn (teacher)' : `${bt.turn.byName}'s turn`) + ` · ${rock}`;
    if (bt.turn.stage === 'choose') who = `${bt.turn.byName} is choosing (Attack / Shield / Repair)…`;
    const doing = { shield: `🛡️ ${bt.turn.byName} made a shield`, repair: `🔧 ${bt.turn.byName} repaired the castle` }[bt.turn.stage] || '💥 Flying…';
    const d = state.defense;
    const def = (d?.shields ? ` · 🛡️ ${d.shields}` : '') + (d?.wall ? ` · 🧱 ${d.wall}` : '');
    turn.textContent = `${bt.busy ? doing : who} · Team ${bt.teamLeft} left · Teacher ${bt.teacherLeft} left${def}`;
    if (mine) turn.classList.add('mine');
  }
}

function renderResults() {
  const r = state.results;
  const el = $('results');
  if (!r || (state.phase !== 'results' && state.phase !== 'battle')) {
    el.innerHTML = '';
    return;
  }
  el.innerHTML = `
    <div class="counts">
      <span style="background:var(--blue)">Team: ${r.teamShots} throw${r.teamShots === 1 ? '' : 's'}</span>
      <span style="background:var(--red)">Teacher: ${r.teacherShots} throw${r.teacherShots === 1 ? '' : 's'}</span>
    </div>
    <div>${r.rows.map((x) => `${x.won ? medalHTML(x) : '✗ Time’s up'} ${esc(x.name)} <small>(${esc(x.word)}${x.level === 'hard' ? ' 🌶️' : x.level === 'easy' ? ' · easy' : ''}${x.won ? `, ${x.sends} send${x.sends === 1 ? '' : 's'}` : ''})${BONUS_TEXT[x.bonus] ? ` ${BONUS_TEXT[x.bonus]}` : ''}</small>`).join(' · ')}</div>
    ${streakHTML(r)}`;
}

const PRIZE_TEXT = { super: '💥 Super shot', wall: '🧱 Wall', both: '💥 Super shot + 🧱 Wall' };
const BONUS_TEXT = { tier: '⬆️ medal up', shield: '🛡️ extra shield' };

/** Team streak: the prize, or the votes so far with buttons to decide (needed on a tie). */
function streakHTML(r) {
  if (!r.streak) return '';
  if (r.prize) return `<div class="streak">🔥 Everybody spelled it${r.streak === 'gold' ? ' with Gold' : ''}! Prize: <b>${PRIZE_TEXT[r.prize]}</b></div>`;
  const v = state.votes || { super: 0, wall: 0, voters: 0 };
  const open = state.phase === 'results';
  return `<div class="streak">🔥 Everybody spelled it! The kids vote: 💥 Super shot <b>${v.super}</b> · 🧱 Wall <b>${v.wall}</b>
    <small>(${v.super + v.wall} of ${v.voters})</small>
    ${open ? `<span class="decide">You decide: <button class="secondary small" data-prize="super">💥 Super shot</button> <button class="secondary small" data-prize="wall">🧱 Wall</button></span>` : ''}</div>`;
}

$('results').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-prize]');
  if (b) send('prize', { prize: b.dataset.prize });
});

/** "🛡️ Shield −10", "🔧 Repair +8", "⚔️ Attack (auto)". */
function actionText(r) {
  const air = r.airTries ? ` <small>✋ ${r.airBlocks}/${r.airTries} in the air</small>` : '';
  if (!r.action) return air || '–';
  const icon = { Attack: '⚔️', Shield: '🛡️', Repair: '🔧' }[r.action.split(' ')[0]] || '';
  const extra = r.blocked ? ` −${r.blocked}` : r.repaired ? ` +${r.repaired}` : '';
  return `${icon} ${esc(r.action)}${extra}${air}`;
}

function renderLog() {
  $('log-rows').innerHTML = state.log
    .slice()
    .reverse()
    .map(
      (r) => `<tr>
        <td>${r.round}</td>
        <td>${esc(r.name)}</td>
        <td><b>${esc(r.word)}</b>${r.level === 'hard' ? ' 🌶️' : r.level === 'easy' ? ' <small>easy</small>' : ''}${r.bonus ? ` <small>${esc(r.bonus)}</small>` : ''}</td>
        <td>${r.sends}</td>
        <td>${esc(r.wrong) || '–'}</td>
        <td>${r.keys}</td>
        <td>${r.seconds === '' ? '' : r.seconds + ' s'}</td>
        <td class="${r.solved ? 'yes' : 'no'}">${r.solved ? `${MEDALS[r.tier.toLowerCase()]} ${r.tier}${r.fast ? ' ⚡' : ''}` : 'Timeout'}</td>
        <td>${actionText(r)}</td>
        <td>${r.zone ? `${MEDALS[r.rock] || ''} ${r.zone === 'miss' ? 'Miss' : esc(ZONE_LABELS[r.zone] || r.zone)} · ${r.damage}` : '–'}${r.superShot ? ` <small>💥 super: ${esc(r.superShot)}</small>` : ''}</td>
      </tr>`,
    )
    .join('');
}
