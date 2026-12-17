// Projector screen: shows the class what is happening. It never shows a word
// during the round (only how many boxes each kid has filled).

import { connect, secondsLeft, esc } from '/shared/socket.js';
import { BattleView } from '/shared/battle-view.js';
import { unlock, play } from '/shared/sounds.js';
import { medalHTML, awardsHTML, statsRowsHTML } from '/shared/stats-view.js';

const ROCK_TEXT = { gold: '🥇 Big rock', silver: '🥈 Normal rock', bronze: '🥉 Small rock', giant: '💥 SUPER SHOT · Giant rock' };
const PRIZE_TEXT = { super: '💥 Super shot', wall: '🧱 Wall', both: '💥 Super shot + 🧱 Wall' };
const $ = (id) => document.getElementById(id);
let state = null;
let lastPhase = null;
let lastWinner = null;
let lastNames = new Set();
let lastTick = null;
const view = new BattleView($('canvas'));
view.setSounds(play);
view.setClock(() => net.serverNow());

const net = connect({
  onOpen: () => net.send({ t: 'hello', role: 'screen' }),
  onMessage(msg) {
    if (msg.t === 'state') {
      state = msg;
      render();
    } else if (msg.t === 'shot') {
      view.playShot(msg);
    } else if (msg.t === 'action') {
      view.playAction(msg);
    } else if (msg.t === 'intercept') {
      view.intercept(msg);
    } else if (msg.t === 'resolve') {
      view.resolve(msg);
    }
  },
  onStatus: (online) => {
    $('net').textContent = online ? 'Online' : 'Connecting…';
    $('net').classList.toggle('off', !online);
  },
});

// Browsers play sound only after a click on the page.
$('sound-btn').onclick = () => {
  unlock();
  play('join');
  $('sound-btn').classList.add('hidden');
};

function show(id) {
  for (const v of document.querySelectorAll('.view')) v.classList.toggle('hidden', v.id !== id);
}

function render() {
  const s = state;
  if (s.phase !== lastPhase) {
    if (s.phase === 'round') play('start');
    if (s.phase === 'results') play('win');
    lastPhase = s.phase;
  }
  $('head-info').textContent = s.roundNo ? `Round ${s.roundNo}` : '';
  view.setCastles(s.castles);
  view.setTurn(s.phase === 'battle' && !s.battle?.busy ? s.battle?.turn : null);
  view.setField(s.phase === 'battle' || s.phase === 'over' ? s.battle : null);
  view.setDefense(s.defense);

  if (s.phase === 'setup') return renderLobby();
  if (s.phase === 'round') return renderRound();
  if (s.phase === 'results') return renderResults();
  return renderBattle();
}

function renderLobby() {
  show('v-lobby');
  const url = state.joinUrl || location.origin;
  $('join-url').textContent = url.replace(/^https?:\/\//, '');
  if (!$('qr').src) $('qr').src = '/qr.svg';
  const names = new Set(state.kids.map((k) => k.name));
  for (const n of names) if (!lastNames.has(n)) play('join');
  lastNames = names;
  $('lobby-kids').innerHTML = state.kids
    .map((k) => `<li class="${k.connected ? '' : 'off'}">${esc(k.name)}${k.hasWord ? ' ✏️' : ''}</li>`)
    .join('');
}

function kidCard(k, showWord) {
  const label = {
    playing: 'Spelling…',
    won: '+1 throw for the team!',
    lost: "⏰ Time's up",
    sitout: 'Watching',
    idle: 'Joined late',
  }[k.status];
  // Boxes only: right (green), typed but not sent (light), empty. Never letters.
  const boxes = k.boxes ? `<div class="boxes">${k.boxes.map((b) => `<i class="${['', 'on', 'gap', 'typed'][b]}"></i>`).join('')}</div>` : '';
  return `<div class="kid-card ${k.status}">
    <div class="kname">${esc(k.name)}${k.level === 'hard' ? ' 🌶️' : ''}</div>
    ${showWord && k.word ? `<div class="kword">${esc(k.word)}</div>` : boxes}
    ${k.status === 'won' ? `<div class="kmedal">${medalHTML(k)}${k.bonus === 'tier' ? ' <small>⬆️ Hard word</small>' : k.bonus === 'shield' ? ' <small>+🛡️</small>' : ''}</div>` : ''}
    <div class="kstate">${label || ''}${k.status === 'playing' && k.sends ? ` · sent ${k.sends}×` : ''}</div>
  </div>`;
}

let tick = null;
function renderRound() {
  show('v-round');
  $('round-kids').innerHTML = state.kids
    .filter((k) => k.status !== 'idle')
    .map((k) => kidCard(k, false))
    .join('');
  clearInterval(tick);
  const update = () => {
    if (!state?.round) return clearInterval(tick);
    const left = secondsLeft(state.round, net.serverNow());
    $('timer-bar').style.width = `${Math.min(1, (left * 1000) / state.round.durationMs) * 100}%`;
    $('timer-bar').classList.toggle('low', left <= 5);
    const sec = Math.ceil(left);
    $('timer-num').textContent = state.round.paused ? `⏸ ${sec}` : sec;
    if (sec <= 5 && sec > 0 && sec !== lastTick && !state.round.paused) play('tick');
    lastTick = sec;
  };
  update();
  tick = setInterval(update, 250);
}

function renderResults() {
  show('v-results');
  const r = state.results;
  $('res-team').textContent = r.teamShots;
  $('res-teacher').textContent = r.teacherShots;
  const st = $('res-streak');
  st.classList.toggle('hidden', !r.streak);
  if (r.streak === 'gold') st.textContent = `🌟 Everybody Gold! Prize: ${PRIZE_TEXT.both}!`;
  else if (r.streak && r.prize) st.textContent = `🔥 Everybody did it! Prize: ${PRIZE_TEXT[r.prize]}!`;
  else if (r.streak) {
    const v = state.votes || { super: 0, wall: 0, voters: 0 };
    st.textContent = `🔥 Everybody did it! Vote on your tablet: 💥 Super shot ${v.super} · 🧱 Wall ${v.wall}`;
  }
  $('res-kids').innerHTML = state.kids
    .filter((k) => k.status === 'won' || k.status === 'lost')
    .map((k) => kidCard(k, true))
    .join('');
}

function renderBattle() {
  show('v-battle');
  const b = state.battle;
  const banner = $('banner');
  banner.className = 'banner';
  const over = state.phase === 'over';
  $('final').classList.toggle('hidden', !over);
  document.querySelector('.battle-wrap').classList.toggle('over', over);
  if (over) {
    banner.textContent = state.winner === 'team' ? '🏆 The kids win! 🏆' : '🏰 The teacher wins!';
    banner.classList.add('win');
    if (lastWinner !== state.winner) {
      // Let the castle fall first, then the party.
      setTimeout(() => {
        view.celebrate(state.winner);
        play('fanfare');
      }, 1300);
    }
    lastWinner = state.winner;
    $('awards').innerHTML = awardsHTML(state.stats);
    $('stats-rows').innerHTML = statsRowsHTML(state.stats);
    return;
  }
  lastWinner = null;
  if (!b || b.done) banner.textContent = 'Battle done! New words are coming…';
  else if (b.busy && b.turn.stage === 'shield') banner.textContent = `🛡️ ${b.turn.byName} made a shield!`;
  else if (b.busy && b.turn.stage === 'repair') banner.textContent = `🔧 ${b.turn.byName} repaired the castle!`;
  else if (b.busy) banner.textContent = `💥 ${b.turn.byName}!`;
  else if (b.turn.side === 'team' && b.turn.stage === 'choose') {
    banner.textContent = `🤔 ${b.turn.byName} is choosing: ⚔️ Attack · 🛡️ Shield · 🔧 Repair`;
    banner.classList.add('team');
  } else if (b.turn.side === 'team') {
    banner.textContent = `🎯 ${b.turn.byName}'s turn · ${ROCK_TEXT[b.turn.rock] || ''} · Team ${b.teamLeft} · Teacher ${b.teacherLeft}`;
    banner.classList.add('team');
  } else {
    banner.textContent = `😈 Teacher's turn · ${ROCK_TEXT[b.turn.rock] || ''} · Team ${b.teamLeft} · Teacher ${b.teacherLeft}`;
    banner.classList.add('teacher');
  }
}
