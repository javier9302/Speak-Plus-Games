// Kid's tablet. It only shows what the server sends and sends taps back.
// The word is never sent here: only how many letters it has and which ones are right.

import { connect, secondsLeft, esc } from '/shared/socket.js';
import { BattleView } from '/shared/battle-view.js';
import { unlock, play, setMuted } from '/shared/sounds.js';
import { awardsHTML, kidCardHTML, MEDALS, MEDAL_NAMES } from '/shared/stats-view.js';
import { typeIn, eraseOne, selectBox, isFull } from '/shared/spell.js';

const $ = (id) => document.getElementById(id);
const TOKEN_KEY = 'word-catapult-token';
const KEYS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

let state = null;       // last state from the server
let token = load();
let inBattle = false;   // the kid pressed "Go to battle"
let lastStatus = null;  // to play sounds once when the status changes
let lastPhase = null;
let lastTurnMine = false;
let lastShotSeen = null;
let lastTick = null;
let overShown = false;  // the end-of-game card was opened once
const view = new BattleView($('canvas'));
view.setSounds(play);
view.setClock(() => net.serverNow());

const net = connect({
  onOpen: () => net.send({ t: 'hello', role: 'student', token }),
  onMessage,
  onStatus: (online) => {
    $('net').textContent = online ? 'Online' : 'Connecting…';
    $('net').classList.toggle('off', !online);
  },
});

function load() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function save(t) {
  token = t;
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* private mode: the name still brings the kid back */
  }
}

function onMessage(msg) {
  switch (msg.t) {
    case 'needName':
      save(null);
      state = null;
      show('s-join');
      break;
    case 'welcome':
      save(msg.token);
      $('join-error').textContent = '';
      break;
    case 'error':
      $('join-error').textContent = msg.message;
      break;
    case 'checked':
      onChecked(msg);
      break;
    case 'shot':
      view.playShot(msg);
      break;
    case 'action':
      view.playAction(msg);
      break;
    case 'intercept':
      view.intercept(msg);
      break;
    case 'resolve':
      view.resolve(msg);
      break;
    case 'blockResult':
      blockSent = msg.ok ? 'ok' : 'miss';
      play(msg.ok ? 'shield' : 'bad');
      if (state) renderBlock();
      break;
    case 'state':
      state = msg;
      render();
      break;
  }
}

// ── Join ──

$('join-form').addEventListener('submit', (e) => {
  e.preventDefault();
  unlock();
  const name = $('name').value.trim();
  if (!name) {
    $('join-error').textContent = 'Please write your name.';
    return;
  }
  $('name').blur();
  net.send({ t: 'join', name });
});

// Any tap turns sound on (iPad needs a tap before playing sound).
document.addEventListener('pointerdown', unlock, { passive: true });

// ── Keyboard: type every box, then Send ──
//
// The tablet keeps its own copy of the boxes (box) so a key shows at once.
// Each edit has a number (seq); the server echoes the last number it used,
// so a state that does not know our newest key yet does not undo it.

let box = null;       // { locked, typed, cursor } shown on screen
let seq = 0;          // number of our last edit
let flash = new Map(); // box index → wrong letter, flashing red after a send
let waitTimer = null;

const kb = $('keyboard');
for (const k of KEYS) addKey(k, 'key l', () => pressKey(k));
addKey('⌫', 'key erase', pressErase, 'Delete');
addKey('Send', 'key send', pressSend);

function addKey(label, cls, fn, aria) {
  const b = document.createElement('button');
  b.className = cls;
  b.textContent = label;
  if (aria) b.setAttribute('aria-label', aria);
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); // faster than click, no double-tap zoom
    fn();
  });
  kb.appendChild(b);
  return b;
}

// A physical keyboard also works (useful for testing on a computer).
document.addEventListener('keydown', (e) => {
  if (state?.phase !== 'round' || e.metaKey || e.ctrlKey || e.altKey) return;
  if (/^[a-z]$/i.test(e.key)) pressKey(e.key);
  else if (e.key === 'Backspace') pressErase();
  else if (e.key === 'Enter') pressSend();
  else return;
  e.preventDefault();
});

// Tap on a box: the cursor goes there.
$('slots').addEventListener('pointerdown', (e) => {
  const el = e.target.closest('.slot');
  if (!el || !canEdit(false)) return;
  e.preventDefault();
  const i = [...$('slots').children].indexOf(el);
  if (selectBox(box, i)) edit({ t: 'select', i });
});

function canEdit(needKeys = true) {
  if (!state || state.phase !== 'round' || state.round?.paused || state.you?.status !== 'playing' || !box) return false;
  return !needKeys || !waiting(); // the server ignores these keys too
}

const waiting = () => net.serverNow() < (state?.you?.lockedUntil || 0);

function edit(msg) {
  seq++;
  net.send({ ...msg, seq });
  renderSlots($('slots'), state.you.slots, true);
  renderSend();
}

function pressKey(k) {
  if (canEdit() && typeIn(box, k.toLowerCase())) edit({ t: 'type', ch: k.toLowerCase() });
}

function pressErase() {
  if (canEdit() && eraseOne(box)) edit({ t: 'erase' });
}

function pressSend() {
  if (!canEdit() || !isFull(box)) return;
  seq++;
  play('send');
  net.send({ t: 'send', seq });
}

/** The server checked the word. */
function onChecked({ ok, wrong, waitMs }) {
  if (ok) return; // the new state shows the medal and the party
  play('bad');
  for (const w of wrong) flash.set(w.i, w.ch);
  setTimeout(() => play('vanish'), 450);
  setTimeout(() => {
    flash = new Map();
    if (state?.phase === 'round') renderSlots($('slots'), state.you.slots, true);
  }, 700);
  if (waitMs) showWait();
}

/** "⏳ Wait… 3" over the keyboard after a send with mistakes. */
function showWait() {
  clearInterval(waitTimer);
  const update = () => {
    const left = (state?.you?.lockedUntil || 0) - net.serverNow();
    const on = left > 0 && state?.phase === 'round' && state.you?.status === 'playing';
    $('wait').classList.toggle('hidden', !on);
    if (!on) {
      clearInterval(waitTimer);
      renderSend();
      return;
    }
    $('wait-num').textContent = Math.ceil(left / 1000);
  };
  update();
  waitTimer = setInterval(update, 100);
}

function renderSend() {
  const btn = kb.querySelector('.send');
  const ready = Boolean(box) && isFull(box) && !waiting();
  btn.disabled = !ready;
  btn.classList.toggle('ready', ready);
}

/** Take the server's boxes unless we have typed something it has not seen yet. */
function syncBox(you) {
  if (!you.slots) {
    box = null;
    return;
  }
  const fresh = !box || box.locked.length !== you.slots.length;
  if (fresh || you.seq >= seq) {
    box = { locked: you.slots.map((c) => c !== null), typed: you.typed.slice(), cursor: you.cursor };
    if (fresh) seq = Math.max(seq, you.seq);
  } else {
    // Our newer edits stay; letters the server locked meanwhile are locked here too.
    you.slots.forEach((c, i) => {
      if (c !== null) {
        box.locked[i] = true;
        box.typed[i] = null;
      }
    });
  }
}

// ── Screens ──

function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('hidden', s.id !== id);
}

function render() {
  const s = state;
  const you = s.you;
  if (!you) return show('s-join');
  setMuted(s.sound === false); // the teacher can turn tablet sounds off

  if (s.phase !== lastPhase) {
    if (s.phase === 'round') {
      play('start');
      box = null;
      flash = new Map();
    }
    if (s.phase !== 'battle' && s.phase !== 'over') inBattle = false;
    lastPhase = s.phase;
  }
  if (you.status !== lastStatus) {
    if (you.status === 'won') {
      play('win');
      play('medal');
      confetti();
    }
    if (you.status === 'lost' && lastStatus === 'playing') play('lose');
    lastStatus = you.status;
  }

  if (s.phase === 'setup') return renderWait();
  if (s.phase === 'round') {
    if (you.status === 'playing') return renderRound();
    if (you.status === 'won' || you.status === 'lost') return renderResult();
    return show('s-sitout');
  }
  if (s.phase === 'results') return you.slots ? renderResult() : renderTeamOnly();
  if (s.phase === 'battle' || s.phase === 'over') {
    // On this kid's turn the battle opens by itself (there is a choice to make).
    if (s.phase === 'battle' && (s.battle?.turn?.by === you.id || you.canBlock)) inBattle = true;
    if (inBattle || s.phase === 'over' || !you.slots) return renderBattle();
    return renderResult();
  }
}

function renderWait() {
  show('s-wait');
  $('wait-name').textContent = state.you.name;
  $('wait-msg').textContent = state.you.hasWord ? 'Listen and remember your word! 👂' : 'Listen to your teacher 👂';
  $('wait-list').innerHTML = state.names
    .map((n) => `<li class="${n.connected ? '' : 'off'}">${esc(n.name)}</li>`)
    .join('');
}

function renderSlots(container, slots, live) {
  const n = slots.length;
  // Boxes get smaller for long words so they always fit on one line.
  const size = Math.max(30, Math.min(live ? 92 : 60, Math.floor((window.innerWidth * 0.92) / n) - 10));
  container.style.setProperty('--size', size + 'px');
  container.style.setProperty('--gap', Math.max(4, Math.min(10, size / 8)) + 'px');
  if (container.children.length !== n) container.innerHTML = slots.map(() => '<div class="slot"></div>').join('');
  slots.forEach((ch, i) => {
    const el = container.children[i];
    const isGap = ch !== null && !/[a-z]/.test(ch);
    const typed = live && box && ch === null ? box.typed[i] : null;
    const bad = live && flash.has(i);
    let cls = 'slot';
    if (isGap) cls += ' gap';
    else if (ch) cls += ' ok';
    else if (bad) cls += ' bad';
    else if (typed) cls += ' typed';
    if (live && box && i === box.cursor && ch === null && !bad) cls += ' next';
    if (el.className !== cls) el.className = cls;
    const text = bad ? flash.get(i) : ch === null ? typed || '' : ch === ' ' ? '' : ch;
    if (el.textContent !== text) el.textContent = text;
  });
}

let tick = null;
function renderRound() {
  show('s-round');
  syncBox(state.you);
  renderSlots($('slots'), state.you.slots, true);
  renderSend();
  const n = state.you.sends;
  $('sends').textContent = n ? `Sent ${n} time${n === 1 ? '' : 's'}` : 'Fill every box, then Send!';
  // A Hard word is a chance, not a punishment: say there is a bonus.
  $('prompt').textContent = state.you.level === 'hard' ? '🌶️ Hard word = bonus!' : 'Spell your word!';
  $('prompt').classList.toggle('hard', state.you.level === 'hard');
  // After a reload too: the server says until when the keyboard waits.
  if (waiting()) showWait();
  $('paused').classList.toggle('hidden', !state.round?.paused);
  clearInterval(tick);
  const update = () => {
    if (!state?.round) return clearInterval(tick);
    const left = secondsLeft(state.round, net.serverNow());
    const k = (left * 1000) / state.round.durationMs;
    $('timer-bar').style.width = `${Math.max(0, Math.min(1, k)) * 100}%`;
    $('timer-bar').classList.toggle('low', left <= 5);
    const sec = Math.ceil(left);
    $('timer-num').textContent = sec;
    if (sec <= 5 && sec > 0 && sec !== lastTick && !state.round.paused) play('tick');
    lastTick = sec;
  };
  update();
  tick = setInterval(update, 250);
}

function renderResult() {
  show('s-result');
  const you = state.you;
  const won = you.status === 'won';
  $('res-title').textContent = won ? '🎉 Great job! +1 throw for your team!' : "⏰ Time's up! The teacher gets a throw.";
  const medal = $('res-medal');
  medal.classList.toggle('hidden', !won || !you.tier);
  if (won && you.tier) {
    medal.className = `res-medal ${you.tier}`;
    medal.innerHTML = `<span class="big-icon">${MEDALS[you.tier]}</span><b>${MEDAL_NAMES[you.tier]}!</b>
      <small>${you.sends === 1 ? 'Right the first time!' : `Right after ${you.sends} sends`}</small>
      ${you.fast ? '<span class="fast">⚡ Fast!</span>' : ''}
      ${you.bonus === 'tier' ? '<span class="bonus">🌶️ Hard word: medal up!</span>' : you.bonus === 'shield' ? '<span class="bonus">🌶️ Hard word: +1 🛡️ shield!</span>' : ''}`;
  }
  $('res-title').className = 'res-title ' + (won ? 'won' : 'lost');
  renderSlots($('res-slots'), you.slots, false);
  renderTeam();
}

function renderTeamOnly() {
  show('s-result');
  $('res-title').textContent = 'Round results';
  $('res-title').className = 'res-title';
  $('res-slots').innerHTML = '';
  $('res-medal').classList.add('hidden');
  renderTeam();
}

function renderTeam() {
  const r = state.results;
  $('res-team').classList.toggle('hidden', !r);
  if (r) {
    $('res-team-n').textContent = r.teamShots;
    $('res-teacher-n').textContent = r.teacherShots;
    $('res-list').innerHTML = r.rows
      .map((row) => `<li class="${row.won ? 'won' : 'lost'}">${row.won ? MEDALS[row.tier] || '✓' : '✗'} ${esc(row.name)}${row.fast ? ' ⚡' : ''}</li>`)
      .join('');
  }
  renderVote();
  const open = state.phase === 'battle' || state.phase === 'over';
  const btn = $('go-battle');
  btn.disabled = !open;
  const mine = state.battle?.turn?.by === state.you.id;
  btn.textContent = open ? (mine ? 'Your turn! Go to battle! 🎯' : 'Go to battle! ⚔️') : 'Wait for your teacher…';
}

const PRIZE_TEXT = { super: '💥 Super shot', wall: '🧱 Wall', both: '💥 Super shot + 🧱 Wall' };

/** Team streak: everybody spelled the word. The kids vote for the prize (all Gold = both). */
function renderVote() {
  const r = state.results;
  const box = $('vote');
  const on = state.phase === 'results' && r?.streak;
  box.classList.toggle('hidden', !on);
  if (!on) return;
  const v = state.votes;
  if (r.streak === 'gold') $('vote-title').textContent = `🌟 Everybody Gold! Prize: ${PRIZE_TEXT.both}!`;
  else if (r.prize) $('vote-title').textContent = `🔥 Everybody did it! Prize: ${PRIZE_TEXT[r.prize]}!`;
  else $('vote-title').textContent = state.you.vote ? '🔥 Everybody did it! Wait for the others…' : '🔥 Everybody did it! Choose a prize:';
  $('vote-btns').classList.toggle('hidden', r.streak === 'gold');
  for (const b of document.querySelectorAll('.vote-btn')) {
    const k = b.dataset.prize;
    b.disabled = Boolean(r.prize) || state.you.status !== 'won';
    b.classList.toggle('picked', state.you.vote === k);
    b.classList.toggle('win', r.prize === k);
    b.querySelector('.n').textContent = v ? `${v[k]} vote${v[k] === 1 ? '' : 's'}` : '';
  }
}

for (const b of document.querySelectorAll('.vote-btn')) {
  b.addEventListener('click', () => {
    play('vote');
    net.send({ t: 'vote', prize: b.dataset.prize });
  });
}

/** Interception: Gold and Silver kids press Block (or tap the rock) once per teacher rock. */
let blockSent = null;   // null · 'sent' · 'ok' · 'miss'
let blockFor = null;    // the teacher rock (guard id) the press is for
function renderBlock() {
  const g = state.phase === 'battle' ? state.guard : null;
  const you = state.you;
  if (g?.id !== blockFor) {
    blockFor = g?.id ?? null;
    blockSent = you.blockTry == null ? null : you.blockTry ? 'ok' : 'miss';
  }
  const show = Boolean(g && (you.canBlock || blockSent));
  const btn = $('block');
  btn.classList.toggle('hidden', !show);
  btn.disabled = Boolean(blockSent);
  btn.classList.toggle('ok', blockSent === 'ok');
  btn.textContent = blockSent === 'ok' ? '✅ Blocked!' : blockSent === 'miss' ? '❌ Missed' : blockSent ? '…' : '✋ Block!';
  view.setBlockTap(show && !blockSent ? pressBlock : null);
}

function pressBlock() {
  if (blockSent || !state?.you?.canBlock) return;
  blockSent = 'sent';
  // The press time from the synced clock: the server checks it against the block zone.
  net.send({ t: 'block', at: Math.round(net.serverNow()) });
  renderBlock();
}
$('block').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  pressBlock();
});

/** Attack / Shield / Repair on this kid's turn. Locked = needs a better medal; full = nothing to do. */
const NEEDS = { shield: '🔒 Needs 🥇', repair: '🔒 Needs 🥇 or 🥈' };
let chooseTick = null;
function renderChoose(turn) {
  const box = $('choose');
  const on = Boolean(turn?.actions);
  box.classList.toggle('hidden', !on);
  clearInterval(chooseTick);
  if (!on) return;
  for (const b of box.querySelectorAll('.act')) {
    const k = b.dataset.kind;
    const st = turn.actions[k];
    b.classList.toggle('hidden', !st); // turned off by the teacher
    b.disabled = st !== 'ok';
    const small = b.querySelector('small');
    if (k === 'repair') small.textContent = st === 'locked' ? NEEDS.repair : st === 'full' ? 'Castle is full' : 'Fix your castle';
    if (k === 'shield') small.textContent = st === 'locked' ? NEEDS.shield : st === 'full' ? 'Shields are full' : 'Stop the next teacher rock';
  }
  const update = () => {
    const left = Math.max(0, Math.ceil((turn.chooseDeadline - net.serverNow()) / 1000));
    $('choose-num').textContent = left;
  };
  update();
  chooseTick = setInterval(update, 250);
}

for (const b of document.querySelectorAll('.act')) {
  b.addEventListener('click', () => {
    if (b.disabled) return;
    $('choose').classList.add('hidden');
    net.send({ t: 'action', kind: b.dataset.kind });
  });
}

$('go-battle').addEventListener('click', () => {
  inBattle = true;
  render();
});

function renderBattle() {
  show('s-battle');
  view.setCastles(state.castles);
  view.setTurn(state.phase === 'battle' && !state.battle?.busy ? state.battle?.turn : null);
  view.setField(state.phase === 'battle' || state.phase === 'over' ? state.battle : null);
  view.setDefense(state.defense);
  const b = state.battle;
  const banner = $('banner');
  const mine = b?.turn?.side === 'team' && b.turn.by === state.you.id && !b.busy && state.phase === 'battle';
  const choosing = mine && b.turn.stage === 'choose';
  renderChoose(choosing ? b.turn : null);
  renderBlock();
  view.setAim(mine && b.turn.stage === 'aim' ? 'team' : null, (aim) => net.send({ t: 'launch', ...aim }));
  if (mine && !lastTurnMine) {
    play('turn');
    navigator.vibrate?.([120, 80, 120]); // Android tablets buzz; iPad ignores it
  }
  lastTurnMine = mine;

  banner.className = 'banner';
  if (state.phase === 'over') {
    const won = state.winner === 'team';
    banner.textContent = won ? '🏆 Your team wins! 🏆' : '🏰 The teacher wins! Try again!';
    banner.classList.add(won ? 'win' : 'lose');
    if (lastShotSeen !== 'over') {
      // Let the castle fall, then the party and the card with this kid's numbers.
      setTimeout(() => {
        play(won ? 'fanfare' : 'lose');
        view.celebrate(state.winner);
      }, 1300);
      setTimeout(() => {
        if (state.phase === 'over' && !overShown) {
          overShown = true;
          $('over-card').classList.remove('hidden');
        }
      }, 3500);
    }
    lastShotSeen = 'over';
    renderOverCard(won);
    return;
  }
  lastShotSeen = null;
  overShown = false;
  $('over-card').classList.add('hidden');
  if (!b || b.done) {
    banner.textContent = 'Battle done! Wait for new words 👂';
  } else if (b.busy && b.turn.stage === 'shield') {
    banner.textContent = `🛡️ ${b.turn.byName} made a shield!`;
  } else if (b.busy && b.turn.stage === 'repair') {
    banner.textContent = `🔧 ${b.turn.byName} repaired the castle!`;
  } else if (b.busy && state.guard && state.you.canBlock) {
    banner.textContent = '✋ Block it in the zone!';
    banner.classList.add('mine');
  } else if (b.busy) {
    banner.textContent = `${b.turn.side === 'team' ? b.turn.byName : 'Teacher'} threw! 💥`;
  } else if (choosing) {
    banner.textContent = '🤔 Your turn! Choose!';
    banner.classList.add('mine');
  } else if (mine) {
    const rock = { gold: '🥇 Big rock', silver: '🥈 Normal rock', bronze: '🥉 Small rock' }[b.turn.rock] || '';
    banner.textContent = b.turn.super ? '💥 SUPER SHOT! Pull back and let go!' : `🎯 Your turn! ${rock} · Pull back and let go!`;
    banner.classList.add('mine');
  } else if (b.turn.side === 'team' && b.turn.stage === 'choose') {
    banner.textContent = `${b.turn.byName} is choosing… 🤔`;
  } else if (b.turn.side === 'team') {
    banner.textContent = b.turn.super ? `💥 Super shot: ${b.turn.byName}!` : `${b.turn.byName}'s turn`;
  } else {
    banner.textContent = "Teacher's turn 😈";
  }
}

// ── End of the game ──

$('over-card').addEventListener('click', () => $('over-card').classList.add('hidden'));

function renderOverCard(won) {
  const st = state.stats;
  if (!st) return;
  $('over-title').textContent = won ? '🏆 We won! 🏆' : 'Good game! 👏';
  const me = st.rows.find((r) => r.id === state.you.id);
  $('my-stats').innerHTML = me
    ? `<div><b>${me.solved}/${me.words}</b>words</div>
       <div><b>${me.accuracy == null ? '–' : me.accuracy + '%'}</b>right letters</div>
       <div><b>${me.hits}/${me.throws}</b>hits</div>` + kidCardHTML(me)
    : '';
  $('over-awards').innerHTML = awardsHTML(st);
  // Highlight this kid's own awards.
  [...$('over-awards').children].forEach((el, i) => el.classList.toggle('me', st.awards[i].name === state.you.name));
}

/** Little paper pieces falling over the screen. */
function confetti() {
  const box = $('confetti');
  const colors = ['#eb5757', '#f2c94c', '#27ae60', '#2f80ed', '#9b51e0', '#f2994a'];
  for (let i = 0; i < 60; i++) {
    const p = document.createElement('i');
    p.style.left = Math.random() * 100 + 'vw';
    p.style.background = colors[i % colors.length];
    p.style.setProperty('--dx', (Math.random() - 0.5) * 200 + 'px');
    p.style.setProperty('--r', Math.random() * 900 + 'deg');
    p.style.setProperty('--t', 1.2 + Math.random() * 1.2 + 's');
    p.style.animationDelay = Math.random() * 0.3 + 's';
    box.appendChild(p);
  }
  setTimeout(() => (box.innerHTML = ''), 3000);
}
