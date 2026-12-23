// The projector / TV. Draws the server's state; with the teacher's key (#key=… in
// the address, added by /host) it also shows a small control bar.

import { avatarById } from '/shared/avatars.js';
import { shapeSvg, $, esc, countdown, fmtClock, gameClock, readsAloud } from '/shared/ui.js';
import { speak, unlock, stopSpeaking } from '/shared/tts.js';
import { SFX, unlockAudio } from '/shared/sound.js';
import { getView } from '/minigames/index.js';

const params = new URLSearchParams(location.search);
let pin = (params.get('pin') || '').replace(/\D/g, '');
const key = new URLSearchParams(location.hash.slice(1)).get('key') || '';
const socket = window.io({ transports: ['websocket', 'polling'] });
let S = null;                 // last state
let view = null;              // the mini-game's drawing
let shownQ = null, revealedQ = null, lastHearts = null, lastPhase = null, lastStage = null, endSpoken = null;
let started = params.get('sound') === 'off';
const clock = countdown(ms => drawClock(ms));
const game = gameClock();           // timed games: the minutes left
const raceClock = gameClock();      // Robot Race: the time left in this level
setInterval(() => { if (S && (S.game || S.race) && S.phase !== 'lobby' && S.phase !== 'end') $('#qcount').textContent = qcountText(S); }, 250);
function qcountText(s) {
  if (s.race) { const left = raceClock.get(); return `Level ${Math.max(1, s.race.level)} / ${s.race.levels}${s.phase === 'race' && left !== null ? ` · ⏱ ${fmtClock(left)}` : ''}`; }
  if (s.game) return `⏱ ${fmtClock(game.get())}${s.game.up ? ' · Last question!' : ''}${s.question ? ` · Question ${s.question.n}` : ''}`;
  return s.question ? `Question ${s.question.n} / ${s.question.total}` : '';
}

// ---- start: one click for sound ------------------------------------------
function begin() {
  started = true;
  unlock(); unlockAudio();
  $('#gate').hidden = true;
  if (!pin) $('#pin-gate').hidden = false;
  else watch();
}
$('#gate-btn').addEventListener('click', begin);
$('#pin-form').addEventListener('submit', e => {
  e.preventDefault();
  pin = $('#pin-in').value.replace(/\D/g, '');
  watch();
});
if (started) begin(); else $('#gate').hidden = false;

function watch() {
  if (!pin || !socket.connected) return;
  socket.emit('screen:watch', { pin }, res => {
    if (!res || res.error) {
      $('#pin-gate').hidden = false;
      $('#pin-err').textContent = res?.error || 'No game with that PIN.';
      return;
    }
    $('#pin-gate').hidden = true;
    history.replaceState(null, '', `/screen?pin=${pin}${params.get('sound') ? '&sound=' + params.get('sound') : ''}${location.hash}`);
    setJoin(res.join);
    render(res.state);
  });
}
socket.on('connect', () => { $('#offline').hidden = true; if (started) watch(); });
socket.on('disconnect', () => { $('#offline').hidden = false; });
socket.on('state', s => render(s));
socket.on('join', j => setJoin(j));
socket.on('closed', () => { $('#pin-gate').hidden = false; $('#pin-err').textContent = 'That game was closed.'; });
socket.on('arena', snap => { ensureView(); view.snapshot(snap); });
socket.on('fx', f => {
  ensureView();
  view.fx(f);
  if (f.kind === 'catch') { SFX.catch(); redFlash(); speak('Oh no!', voice()); }
  else if (f.kind === 'wake') SFX.wake();
  else if (f.kind === 'results' && f.boost.length) SFX.boost();
  else if (f.kind === 'laser-warn') {
    SFX.alarm();
    const spaces = (f.zones || []).some(z => z.cap), walls = (f.obstacles || []).length > 0;
    speak(spaces ? 'Laser! Find a zone with space!' : walls ? 'Laser! Watch out for the walls!' : 'Laser! Run to the safe zone!', voice());
  }
  else if (f.kind === 'help') SFX.safe();
  else if (f.kind === 'boost') SFX.boost();
  else if (f.kind === 'level') {
    // Race: a new level starts.
    banner(`🏁 Level ${f.level}: GO!`, 'good');
    SFX.question();
    speak(`Level ${f.level}. Go!`, voice());
    setTimeout(() => { if (S?.phase === 'race' && !S.oh) banner(null); }, 2500);
  }
  else if (f.kind === 'laser-fire') {
    SFX.zap();
    const out = (f.out || f.hit).length, crowded = (f.over || []).length;
    banner(!f.lostHeart ? '⭐ Everybody is safe! ⭐'
      : crowded && !out ? '⚡ Zap! Too many in one zone!'
      : crowded ? `⚡ Zap! Too many in a zone, and ${out} outside!`
      : `⚡ Zap! ${out === 1 ? 'One friend was' : out + ' friends were'} outside!`, f.lostHeart ? '' : 'good');
    if (f.lostHeart) redFlash(); else setTimeout(() => SFX.safe(), 500);
  }
});

const voice = () => S?.quiz?.voice || 'en-US';
let viewId = null;
function ensureView() {
  const id = S?.minigame || 'robot-run';
  if (view && viewId === id) return;
  if (view) view.destroy();
  viewId = id;
  view = getView(id).createView($('#arena'));
}
function setJoin(j) {
  if (!j) return;
  $('#qr').innerHTML = j.qr;
  $('#join-url').textContent = j.short;
}

// ---- render ----------------------------------------------------------------
function render(s) {
  S = s;
  ensureView();
  const phase = s.phase;
  // Race: the questions are on the tablets, so the track fills the screen.
  const grid = phase === 'lobby' ? 'ph-lobby' : phase === 'event' ? 'ph-event' : phase === 'end' ? 'ph-end' : s.race ? 'ph-event' : 'ph-game';
  $('#screen').className = grid;
  $('#join').hidden = phase !== 'lobby';
  $('#qpanel').hidden = grid !== 'ph-game';
  $('#tiles').hidden = grid !== 'ph-game';
  $('#paused').hidden = !s.paused;
  $('#pin').textContent = s.pin;
  $('#quiz-title').textContent = s.quiz ? s.quiz.title : 'Beat the Teacher';
  const n = s.players.length;
  $('#players-count').textContent = n ? `${n} ${n === 1 ? 'player is' : 'players are'} in! 🎉` : 'Waiting for players…';
  game.set(s.game);
  raceClock.set(s.race && s.phase === 'race' ? s.race : null);
  $('#qcount').textContent = grid === 'ph-lobby' || phase === 'end' ? '' : qcountText(s);
  if (phase === 'levelup' && lastPhase !== 'levelup') {
    banner(`🚀 Level ${s.race.level + 1}: less time! 🚀`, 'calm');
    SFX.win();
    speak(`Great! Level ${s.race.level + 1}. Faster!`, voice());
  }
  drawHearts(s);
  clock.set(phase === 'question' ? s.timeLeft : null, s.paused);
  $('#clock').hidden = phase !== 'question';

  // Teacher controls (only with the key)
  $('#ctl').hidden = !key;
  $('#ctl-pause').textContent = s.paused ? '▶ Resume' : '⏸ Pause';
  $('#ctl-again').hidden = phase !== 'end';
  for (const id of ['#ctl-slower', '#ctl-faster']) $(id).hidden = !s.race || phase === 'end';
  $('#ctl-skip').hidden = !!s.race;

  if (phase !== 'ready') $('#count').hidden = true;
  if (phase === 'lobby') { shownQ = revealedQ = null; banner(null); endSpoken = null; }
  if (phase === 'ready') readyView(s);
  if (phase === 'question') questionView(s);
  if (phase === 'reveal') { if (shownQ !== s.question.qi) questionView(s); revealView(s); }
  if (phase === 'event') eventView(s);
  else lastStage = null;
  laserClock(s);
  if (phase === 'end') endView(s); else $('#end').hidden = true;
  if (s.oh && phase !== 'end') banner('Oh no! 🤖', '');
  else if (phase === 'question' || phase === 'reveal' || phase === 'lobby') banner(null);
  lastPhase = phase;
}

function drawHearts(s) {
  const h = $('#hearts');
  if (s.phase === 'lobby' && !s.maxHearts) { h.innerHTML = ''; return; }
  let html = '';
  for (let i = 0; i < s.maxHearts; i++) html += `<span class="h emoji ${i < s.hearts ? '' : 'off'} ${lastHearts !== null && i === s.hearts && s.hearts < lastHearts ? 'lose' : ''}">❤️</span>`;
  h.innerHTML = html;
  lastHearts = s.phase === 'lobby' ? null : s.hearts;
}

let countTimer = null;
function readyView(s) {
  shownQ = revealedQ = null;
  $('#qtext').textContent = 'Get ready!';
  $('#qimg-wrap').hidden = true;
  $('#tiles').innerHTML = '';
  const ready = s.players.filter(p => p.on && p.ready).length, on = s.players.filter(p => p.on).length;
  $('#who').innerHTML = `<div class="who-n">Loading pictures… ${ready} / ${on} tablets ready</div>`;
  if (s.countdown && !countTimer) {
    let n = 3;
    $('#count').hidden = false;
    $('#count-sub').textContent = s.quiz?.title || 'Get ready!';
    const step = () => {
      if (S.phase !== 'ready') { $('#count').hidden = true; countTimer = null; return; }
      $('#count-n').textContent = n;
      $('#count-n').classList.remove('pop'); void $('#count-n').offsetWidth; $('#count-n').classList.add('pop');
      SFX.tick();
      n--;
      countTimer = n > 0 ? setTimeout(step, 1000) : null;
    };
    step();
  }
}

function tileHtml(o, i) {
  const pic = !!o.image;
  return `<div class="tile a${i} ${pic ? 'pic' : 'text'}">${shapeSvg(i, 'shape corner')}${pic ? `<img src="${esc(o.image)}" alt="">` : `<span class="txt">${esc(o.text)}</span>`}</div>`;
}

function questionView(s) {
  const q = s.question;
  if (shownQ !== q.qi) {
    shownQ = q.qi;
    revealedQ = null;
    const listen = q.type === 'listen-to-picture';
    $('#qpanel').classList.toggle('listen', listen);
    $('#qtext').innerHTML = listen ? '<span class="emoji">👂</span>' : esc(q.prompt || '');
    $('#qimg-wrap').hidden = !q.image;
    if (q.image) $('#qimg').src = q.image;
    const tiles = $('#tiles');
    tiles.className = `tiles n${q.options.length}`;
    tiles.innerHTML = q.options.map(tileHtml).join('');
    SFX.question();
    const reads = readsAloud(q, S.settings?.readAloud);
    $('#say').hidden = !reads;
    if (reads) setTimeout(() => speak(q.speak, voice()), 400);
  }
  if (s.phase === 'question') {
    const on = s.players.filter(p => p.on);
    $('#who').innerHTML = on.map(p => { const a = avatarById(p.avatar); return `<span class="emoji ${p.answered ? 'done' : ''}" style="--c:${a.color}" title="${esc(p.name)}">${a.emoji}</span>`; }).join('') +
      `<div class="who-n">${s.answered} / ${on.length} answered</div>`;
  }
}
$('#say').addEventListener('click', () => { if (S?.question && readsAloud(S.question, S.settings?.readAloud)) speak(S.question.speak, voice()); });

function revealView(s) {
  const q = s.question;
  if (revealedQ === q.qi) return;
  revealedQ = q.qi;
  const tiles = [...$('#tiles').children];
  tiles.forEach((t, i) => {
    t.classList.toggle('right', i === q.correct);
    t.classList.toggle('dim', i !== q.correct);
    if (i === q.correct) t.insertAdjacentHTML('beforeend', '<span class="tick">✓</span>');
    if (s.counts) t.insertAdjacentHTML('beforeend', `<span class="n">${s.counts[i]}</span>`);
  });
  const total = s.counts ? s.counts.reduce((a, b) => a + b, 0) : 0;
  const right = s.counts ? s.counts[q.correct] : 0;
  $('#who').innerHTML = `<div class="who-n" style="font-size:3.4vmin;color:var(--fg)">${total ? (right === total ? `⭐ Everybody got it! ⭐` : `⭐ ${right} of ${total} got it!`) : 'The answer is…'}</div>`;
  stopSpeaking();
  // The answer is read only for questions that are read aloud (the children read the others).
  if (readsAloud(q, S.settings?.readAloud)) setTimeout(() => speak(q.answerWord, voice()), 300);
}

// Laser countdown: the server sends the time left in this stage; the projector counts down.
let laserEnd = null, laserStage = null, laserPaused = false, laserLeft = 0, lastSec = null;
function laserClock(s) {
  const e = s.phase === 'event' ? s.event : null;
  laserStage = e && (e.stage === 'warn' || e.stage === 'active') && e.left !== null ? e.stage : null;
  laserPaused = !!s.paused;
  laserLeft = e?.left ?? 0;
  laserEnd = laserStage ? performance.now() + laserLeft : null;
  drawLaserClock();
}
function drawLaserClock() {
  const el = $('#laser-count');
  if (!laserStage) { el.hidden = true; lastSec = null; return; }
  const ms = laserPaused ? laserLeft : Math.max(0, laserEnd - performance.now());
  const sec = Math.ceil(ms / 1000);
  el.hidden = false;
  el.classList.toggle('warn', laserStage === 'warn');
  el.classList.toggle('low', laserStage === 'active' && sec <= 3);
  $('#laser-secs').textContent = laserStage === 'warn' ? 'Ready…' : String(sec);
  if (laserStage === 'active' && sec !== lastSec && sec <= 3 && sec > 0 && started) SFX.tick();
  lastSec = sec;
}
setInterval(drawLaserClock, 100);
function eventView(s) {
  const e = s.event || {}, stage = e.stage;
  const key = `${stage}-${e.shot || 1}`;
  if (key === lastStage) return;
  lastStage = key;
  const shot = e.shots > 1 ? ` Shot ${e.shot} of ${e.shots}` : '';
  const what = e.patternName ? ` · ${e.patternName}` : '';
  const spaces = /spaces/i.test(e.patternName || '');
  if (stage === 'warn') banner(`🚨 ${e.final ? 'FINAL LASER' : 'LASER'}!${shot}${what}`, 'flash');
  else if (stage === 'active') banner(spaces ? '🏃 Find a zone with space!' : '🏃 RUN to a ⭐ zone!', 'calm');
}

function banner(text, cls = '') {
  const b = $('#banner');
  if (!text) { b.hidden = true; return; }
  if (b.textContent === text && !b.hidden) return;
  b.textContent = text;
  b.className = `banner ${cls}`;
  b.hidden = false;
}

function redFlash() {
  const d = document.createElement('div');
  d.className = 'flash-heart';
  document.body.appendChild(d);
  setTimeout(() => d.remove(), 1000);
}

function endView(s) {
  const won = s.result === 'won';
  const e = $('#end');
  e.hidden = false;
  e.className = `overlay end ${won ? 'won' : 'lost'}`;
  $('#end-emoji').textContent = won ? '🏆' : '🤖';
  $('#end-title').textContent = won ? 'You beat the teacher!' : 'The robot wins!';
  const total = s.players.reduce((a, p) => a + p.correct, 0);
  $('#end-sub').textContent = won
    ? `The team survived ${s.game ? `${Math.round(s.game.total / 60000)} minutes ` : ''}with ${s.hearts} ${s.hearts === 1 ? 'heart' : 'hearts'} left · ⭐ ${total} right answers`
    : `Try again? · ⭐ ${total} right answers`;
  $('#team').innerHTML = s.players.map(p => { const a = avatarById(p.avatar); return `<div class="kid"><div class="face emoji" style="--c:${a.color}">${a.emoji}</div><div class="kname">${esc(p.name)}</div><div class="stars">⭐ ${p.correct}</div></div>`; }).join('');
  if (endSpoken !== s.result) {
    endSpoken = s.result;
    banner(null);
    if (won) { SFX.win(); speak('You beat the teacher! Great job, everybody!', voice()); }
    else { SFX.robotWin(); speak('The robot wins! Try again?', voice()); }
  }
}

function drawClock(ms) {
  if (!S || S.phase !== 'question' || ms === null || !S.question) return;
  const total = S.question.time * 1000;
  const f = Math.max(0, Math.min(1, ms / total));
  $('#clock-fg').style.strokeDashoffset = String(119.4 * (1 - f));
  $('#clock-n').textContent = Math.ceil(ms / 1000);
  $('#clock').classList.toggle('low', f < 0.25);
}

// ---- teacher controls (projector mode) -------------------------------------
$('#ctl').addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  let act = b.dataset.act;
  if (act === 'pause' && S?.paused) act = 'resume';
  socket.emit('screen:control', { pin, key, action: act });
});
