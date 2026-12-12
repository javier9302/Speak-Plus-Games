// Kid's tablet. It only shows what the server sends and sends taps back.
// The word is never sent here: only how many letters it has and which ones are right.

import { connect, secondsLeft, esc } from '/shared/socket.js';
import { BattleView } from '/shared/battle-view.js';
import { unlock, play, setMuted } from '/shared/sounds.js';
import { awardsHTML } from '/shared/stats-view.js';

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
    case 'letter':
      letterFeedback(msg);
      break;
    case 'shot':
      view.playShot(msg);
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

// ── Keyboard ──

const kb = $('keyboard');
for (const k of KEYS) {
  const b = document.createElement('button');
  b.className = 'key';
  b.textContent = k;
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); // faster than click, no double-tap zoom
    pressKey(k);
  });
  kb.appendChild(b);
}
// A physical keyboard also works (useful for testing on a computer).
document.addEventListener('keydown', (e) => {
  if (state?.phase === 'round' && /^[a-z]$/i.test(e.key) && !e.metaKey && !e.ctrlKey) pressKey(e.key);
});

function pressKey(k) {
  if (!state || state.phase !== 'round' || state.round?.paused || state.you?.status !== 'playing') return;
  if (net.serverNow() < frozenUntil) return; // the server ignores these keys too
  net.send({ t: 'letter', ch: k.toLowerCase() });
}

// ── Mistakes: hearts and the frozen keyboard ──

let frozenUntil = 0; // server time
let freezeTimer = null;
let shownLives = null;

function renderHearts(lives, max, animate) {
  const box = $('hearts');
  if (lives == null || !max) {
    box.innerHTML = '';
    shownLives = null;
    return;
  }
  if (box.children.length !== max) box.innerHTML = '<i>❤️</i>'.repeat(max);
  [...box.children].forEach((h, i) => {
    const gone = i >= lives;
    if (gone && !h.classList.contains('gone') && animate) {
      h.classList.add('lose');
      setTimeout(() => h.classList.remove('lose'), 600);
    }
    h.classList.toggle('gone', gone);
  });
  box.classList.toggle('low', lives === 1);
  shownLives = lives;
}

function freezeKeyboard(until) {
  frozenUntil = until;
  clearInterval(freezeTimer);
  const update = () => {
    const left = frozenUntil - net.serverNow();
    const on = left > 0 && state?.phase === 'round' && state.you?.status === 'playing';
    $('freeze').classList.toggle('hidden', !on);
    if (!on) return clearInterval(freezeTimer);
    $('freeze-num').textContent = Math.ceil(left / 1000);
  };
  update();
  freezeTimer = setInterval(update, 100);
}

function letterFeedback({ ok, index, ch, lives, freezeMs }) {
  if (!ok) {
    if (lives != null) renderHearts(lives, state?.you?.maxLives, true);
    if (freezeMs > 0) freezeKeyboard(net.serverNow() + freezeMs);
  }
  const el = $('slots').children[index];
  if (!el) return;
  if (ok) {
    play('good');
    el.textContent = ch;
    el.className = 'slot ok pop';
  } else {
    play('bad');
    el.textContent = ch;
    el.className = 'slot bad';
    setTimeout(() => {
      if (el.classList.contains('bad')) {
        el.className = 'slot next';
        el.textContent = '';
      }
    }, 450);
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
      shownLives = null;
      frozenUntil = 0;
    }
    if (s.phase !== 'battle' && s.phase !== 'over') inBattle = false;
    lastPhase = s.phase;
  }
  if (you.status !== lastStatus) {
    if (you.status === 'won') {
      play('win');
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
  const next = slots.findIndex((c) => c === null);
  slots.forEach((ch, i) => {
    const el = container.children[i];
    if (el.classList.contains('bad')) return; // let the red animation finish
    const isGap = ch !== null && !/[a-z]/.test(ch);
    const cls = 'slot' + (isGap ? ' gap' : ch ? ' ok' : '') + (live && i === next ? ' next' : '') + (el.classList.contains('pop') ? ' pop' : '');
    if (el.className !== cls) el.className = cls;
    const text = ch === null ? '' : ch === ' ' ? '' : ch;
    if (el.textContent !== text) el.textContent = text;
  });
}

let tick = null;
function renderRound() {
  show('s-round');
  renderSlots($('slots'), state.you.slots, true);
  renderHearts(state.you.lives, state.you.maxLives, shownLives != null);
  // After a reload the server tells how long the keyboard is still frozen.
  if (state.you.frozenUntil > net.serverNow() && state.you.frozenUntil !== frozenUntil) freezeKeyboard(state.you.frozenUntil);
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
  $('res-title').textContent = won
    ? '🎉 Great job! +1 throw for your team!'
    : you.outOfLives
      ? '💔 No more hearts! The teacher gets a throw.'
      : "⏰ Time's up! The teacher gets a throw.";
  $('res-title').className = 'res-title ' + (won ? 'won' : 'lost');
  renderSlots($('res-slots'), you.slots, false);
  renderTeam();
}

function renderTeamOnly() {
  show('s-result');
  $('res-title').textContent = 'Round results';
  $('res-title').className = 'res-title';
  $('res-slots').innerHTML = '';
  renderTeam();
}

function renderTeam() {
  const r = state.results;
  $('res-team').classList.toggle('hidden', !r);
  if (r) {
    $('res-team-n').textContent = r.teamShots;
    $('res-teacher-n').textContent = r.teacherShots;
    $('res-list').innerHTML = r.rows
      .map((row) => `<li class="${row.won ? 'won' : 'lost'}">${row.won ? '✓' : row.outOfLives ? '💔' : '✗'} ${esc(row.name)}</li>`)
      .join('');
  }
  const open = state.phase === 'battle' || state.phase === 'over';
  const btn = $('go-battle');
  btn.disabled = !open;
  const mine = state.battle?.turn?.by === state.you.id;
  btn.textContent = open ? (mine ? 'Your turn! Go to battle! 🎯' : 'Go to battle! ⚔️') : 'Wait for your teacher…';
}

$('go-battle').addEventListener('click', () => {
  inBattle = true;
  render();
});

function renderBattle() {
  show('s-battle');
  view.setCastles(state.castles);
  const b = state.battle;
  const banner = $('banner');
  const mine = b?.turn?.side === 'team' && b.turn.by === state.you.id && !b.busy && state.phase === 'battle';
  view.setAim(mine ? 'team' : null, (aim) => net.send({ t: 'launch', ...aim }));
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
  } else if (b.busy) {
    banner.textContent = `${b.turn.side === 'team' ? b.turn.byName : 'Teacher'} threw! 💥`;
  } else if (mine) {
    banner.textContent = '🎯 Your turn! Pull back and let go!';
    banner.classList.add('mine');
  } else if (b.turn.side === 'team') {
    banner.textContent = `${b.turn.byName}'s turn`;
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
       <div><b>${me.accuracy == null ? '–' : me.accuracy + '%'}</b>right keys</div>
       <div><b>${me.hits}/${me.throws}</b>hits</div>`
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
