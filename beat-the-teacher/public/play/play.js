// The child's tablet. It only shows what the server sends (the 'me' message)
// and sends taps. Identity (PIN + token) is kept in localStorage so a tablet
// that sleeps, loses Wi-Fi or reloads the page comes back as the same player.

import { AVATARS, avatarById } from '/shared/avatars.js';
import { ANSWER, shapeSvg, $, $$, esc, store, countdown, keepAwake, preloadImages, fmtClock, gameClock, readsAloud } from '/shared/ui.js';
import { speak, unlock, stopSpeaking } from '/shared/tts.js';
import { SFX, unlockAudio } from '/shared/sound.js';
import { getView } from '/minigames/index.js';

const KEY = 'sp-btt-player-v1';
const socket = window.io({ transports: ['websocket', 'polling'] });
const urlPin = (new URLSearchParams(location.search).get('pin') || '').replace(/\D/g, '').slice(0, 4);

let ident = store.get(KEY);              // { pin, token, id }
let me = null;                           // last 'me' from the server
let pending = { pin: urlPin, avatar: null };
let shownQ = null;                       // the question index on screen
let revealedQ = null;
let readySent = null;
let lastPhase = null;
let eventStage = null;
const timer = countdown(ms => drawTimer(ms));
const clock = gameClock();          // timed games: the minutes left
setInterval(() => { const ms = clock.get(); if (ms !== null && me?.question) $('#qnum').textContent = `⏱ ${fmtClock(ms)}`; }, 250);

// ---- views ---------------------------------------------------------------
function show(id) {
  for (const v of $$('.view')) v.hidden = v.id !== id;
}
function toast(text, ms = 2600) {
  const t = $('#toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast.h);
  toast.h = setTimeout(() => { t.hidden = true; }, ms);
}
const firstTap = () => { unlock(); unlockAudio(); };
document.addEventListener('pointerdown', firstTap, { capture: true });

// ---- joining -------------------------------------------------------------
function showPin(msg = '') {
  show('v-pin');
  $('#pin').value = pending.pin || '';
  $('#pin-err').textContent = msg;
}

$('#pin-form').addEventListener('submit', e => {
  e.preventDefault();
  const pin = $('#pin').value.replace(/\D/g, '');
  if (pin.length !== 4) { $('#pin-err').textContent = 'Type the 4 numbers on the big screen.'; return; }
  pending.pin = pin;
  openAvatars();
});

function openAvatars() {
  socket.emit('player:taken', { pin: pending.pin }, res => {
    if (!res || res.error) return showPin(res?.text || 'No game with that number.');
    const box = $('#avatars');
    if (!box.children.length) box.innerHTML = AVATARS.map(a => `<button class="av-btn" type="button" data-id="${a.id}" style="--c:${a.color}" aria-label="${esc(a.name)}"><span class="emoji">${a.emoji}</span></button>`).join('');
    markTaken(res.taken);
    show('v-avatar');
    // Other children are picking at the same time: keep the grid up to date.
    clearInterval(openAvatars.poll);
    openAvatars.poll = setInterval(() => {
      if ($('#v-avatar').hidden) return clearInterval(openAvatars.poll);
      socket.emit('player:taken', { pin: pending.pin }, r => { if (r?.ok) markTaken(r.taken); });
    }, 2000);
  });
}
function markTaken(list) {
  const taken = new Set(list);
  for (const b of $$('.av-btn')) b.disabled = taken.has(b.dataset.id) && taken.size < AVATARS.length;
}

$('#avatars').addEventListener('click', e => {
  const b = e.target.closest('.av-btn');
  if (!b || b.disabled) return;
  SFX.tap();
  pending.avatar = b.dataset.id;
  const a = avatarById(pending.avatar);
  const big = $('#name-avatar');
  big.textContent = a.emoji;
  big.style.setProperty('--c', a.color);
  $('#name').value = '';
  $('#name').placeholder = a.name;
  $('#name-err').textContent = '';
  show('v-name');
  speak(a.name, 'en-US');
});
$('#name-back').addEventListener('click', () => openAvatars());

$('#name-form').addEventListener('submit', e => {
  e.preventDefault();
  $('#name').blur();
  const btn = $('#join-btn');
  btn.disabled = true;
  socket.emit('player:join', { pin: pending.pin, name: $('#name').value, avatar: pending.avatar }, res => {
    btn.disabled = false;
    if (!res || res.error) {
      if (res?.error === 'avatar') { openAvatars(); return toast(res.text); }
      if (res?.error === 'pin') return showPin(res.text);
      $('#name-err').textContent = res?.text || 'Try again.';
      return;
    }
    ident = { pin: res.pin, token: res.token, id: res.id };
    store.set(KEY, ident);
    SFX.join();
    keepAwake();
    render(res.me);
  });
});

$('#leave').addEventListener('click', () => {
  socket.emit('player:leave');
  store.del(KEY);
  ident = null;
  pending.avatar = null;
  openAvatars();
});
$('#out-again').addEventListener('click', () => { pending.avatar = null; pending.pin ? openAvatars() : showPin(); });

// ---- connection ----------------------------------------------------------
socket.on('connect', () => {
  $('#offline').hidden = true;
  if (ident && (!urlPin || urlPin === ident.pin)) {
    socket.emit('player:resume', { pin: ident.pin, token: ident.token }, res => {
      if (res?.ok) { keepAwake(); return render(res.me); }
      store.del(KEY);
      ident = null;
      if (res?.error === 'kicked') return out('The teacher took you out of the game.');
      pending.pin = urlPin || pending.pin;
      pending.pin ? openAvatars() : showPin();
    });
  } else if (!me) {
    if (urlPin) openAvatars(); else showPin();
  }
});
socket.on('disconnect', () => { $('#offline').hidden = false; });
socket.on('me', m => render(m));
socket.on('kicked', () => { store.del(KEY); ident = null; me = null; out('The teacher took you out of the game.'); });
socket.on('closed', () => { store.del(KEY); ident = null; me = null; out('The game is over. See you next time!'); });
socket.on('replaced', () => { me = null; out('You opened the game in another tab.'); });
socket.on('view', v => { if (me && me.phase === 'event') drawEvent(v); });
socket.on('fx', f => {
  if (!me) return;
  if (f.kind === 'catch' && f.id === me.me.id) toast('🤖 The robot caught you! New fuel — keep going! 💪', 3200);
  if (f.kind === 'laser-warn') SFX.alarm();
  if (f.kind === 'got-boost' && f.id === me.me.id) { SFX.join();  }
  if (f.kind === 'help' && f.to === me.me.id) { SFX.right(); toast('💖 A friend gave you a boost!', 2600); }
  if (f.kind === 'level') SFX.question();
  if (f.kind === 'laser-fire') {
    const hit = f.hit.includes(me.me.id);
    hit ? SFX.zap() : SFX.safe();
  }
});

function out(msg) {
  $('#out-msg').textContent = msg;
  show('v-out');
}

// ---- rendering what the server says --------------------------------------
function render(m) {
  if (!m) return;
  me = m;
  $('#paused').hidden = !m.paused;
  timer.set(m.timeLeft, m.paused);
  clock.set(m.game);
  const av = avatarById(m.me.avatar);
  for (const el of $$('#wait-avatar,#ready-avatar,#knob,#done-avatar')) { el.textContent = av.emoji; el.style.setProperty('--c', av.color); }
  $('#wait-name').textContent = m.me.name;

  // Load the pictures as soon as the game starts (also for late joiners).
  if (m.preload && m.preload.length && readySent !== m.preload.join()) {
    readySent = m.preload.join();
    const bar = $('#loadbar span');
    preloadImages(m.preload, (d, t) => { bar.style.width = `${Math.round(d / t * 100)}%`; }).then(() => socket.emit('player:ready'));
  } else if (m.phase === 'ready' && !m.ready && (!m.preload || !m.preload.length)) socket.emit('player:ready');

  const phase = m.phase;
  if (phase !== 'event') { eventStage = null; evEnd = null; stopPad(); }
  if (phase === 'lobby') { shownQ = revealedQ = null; show('v-wait'); }
  else if (phase === 'ready') {
    shownQ = revealedQ = null;
    show('v-ready');
    $('#ready-count').hidden = !m.countdown;
    $('#loadbar').hidden = !!m.countdown;
    if (m.countdown) runCount();
  } else if (phase === 'question') {
    if (m.myChoice === null || m.myChoice === undefined) showQuestion(m);
    else showSent(m.myChoice);
  } else if (phase === 'race') {
    // Race: my own questions, one after another.
    if (m.me.boostPending) showBoost(m);
    else if (m.feedback) showRaceFeedback(m);
    else if (m.question) showQuestion(m);
  } else if (phase === 'levelup') {
    $('#level-title').textContent = `Level ${(m.race?.level || 1) + 1}!`;
    show('v-level');
  } else if (phase === 'reveal') showReveal(m);
  else if (phase === 'event') showEvent(m);
  else if (phase === 'end') showEnd(m);
  if (!(phase === 'race' && m.me?.boostPending)) boostShown = false;
  lastPhase = phase;
}

let countRun = null;
function runCount() {
  if (countRun) return;
  let n = 3;
  const el = $('#ready-count');
  const step = () => {
    if (!me || me.phase !== 'ready') { countRun = null; return; }
    el.textContent = n;
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    SFX.tick();
    n--;
    if (n > 0) countRun = setTimeout(step, 1000); else countRun = null;
  };
  step();
}

function heartsHtml(h, max) {
  let s = '';
  for (let i = 0; i < max; i++) s += `<span class="h emoji ${i < h ? '' : 'off'}">❤️</span>`;
  return s;
}

function optionHtml(o, i, tag = 'button') {
  const isPic = !!o.image;
  const inner = isPic ? `<img src="${esc(o.image)}" alt="" draggable="false">` : `<span class="txt">${esc(o.text)}</span>`;
  return `<${tag} class="ans a${i} ${isPic ? 'pic' : 'text'}" ${tag === 'button' ? `type="button" data-i="${i}"` : ''} aria-label="${ANSWER[i].name}">${shapeSvg(i, 'shape corner')}${inner}</${tag}>`;
}

function showQuestion(m) {
  const q = m.question;
  show('v-question');
  $('#qnum').textContent = m.race ? `Level ${m.race.level} · ${q.n} / ${q.total}` : q.total ? `${q.n} / ${q.total}` : `⏱ ${fmtClock(clock.get())}`;
  $('#q-hearts').innerHTML = heartsHtml(m.hearts, m.maxHearts);
  if (shownQ === q.qi) return;
  shownQ = q.qi;
  timer.total = q.time * 1000;
  const p = $('#prompt');
  if (q.type === 'listen-to-picture') {
    p.innerHTML = '<button class="listen emoji" type="button" aria-label="Listen">👂</button>';
  } else {
    p.innerHTML = (q.image ? `<img class="q-img" src="${esc(q.image)}" alt="" draggable="false">` : '') +
      (q.prompt ? `<p class="q-text">${esc(q.prompt)}</p>` : '');
  }
  const box = $('#answers');
  box.classList.remove('locked');
  box.innerHTML = q.options.map((o, i) => optionHtml(o, i)).join('');
  // Words on screen are for the children to READ: no voice and no 🔊 then (setting "Read aloud").
  const reads = readsAloud(q, m.readAloud);
  $('#say').hidden = !reads;
  if (!reads) return;
  if (m.tabletVoice) setTimeout(() => sayIt(), 250);
  else $('#say').classList.add('ping');
}

function sayIt() {
  if (!me?.question || !readsAloud(me.question, me.readAloud)) return;
  $('#say').classList.remove('ping');
  speak(me.question.speak, me.voice);
}
$('#say').addEventListener('click', () => sayIt());
$('#prompt').addEventListener('click', e => { if (e.target.closest('.listen')) sayIt(); });

$('#answers').addEventListener('click', e => {
  const b = e.target.closest('.ans');
  if (!b || !me || (me.phase !== 'question' && me.phase !== 'race') || $('#answers').classList.contains('locked')) return;
  const choice = Number(b.dataset.i);
  b.classList.add('chosen');
  $('#answers').classList.add('locked');
  SFX.tap();
  stopSpeaking();
  if (navigator.vibrate) try { navigator.vibrate(30); } catch { /* ignore */ }
  socket.emit('player:answer', { qi: me.question.qi, choice }, res => {
    if (res?.ok && me.phase === 'race') return;      // the right / wrong comes in the next 'me'
    if (res?.ok) showSent(choice);
    else { $('#answers').classList.remove('locked'); b.classList.remove('chosen'); }
  });
});

function showSent(choice) {
  const t = $('#sent-tile');
  t.className = `sent-tile a${choice}`;
  t.innerHTML = shapeSvg(choice);
  show('v-sent');
}

function drawTimer(ms) {
  if (!me || (me.phase !== 'question' && me.phase !== 'race') || !timer.total) return;
  const f = Math.max(0, Math.min(1, (ms ?? 0) / timer.total));
  $('#timer-fill').style.transform = `scaleX(${f})`;
  $('.timer').classList.toggle('low', f < 0.25);
}

/** Race: a quick right / wrong between my questions (never shaming). */
let fbShown = null;
function showRaceFeedback(m) {
  const f = m.feedback, q = m.question;
  show('v-reveal');
  const v = $('#v-reveal');
  v.className = `view center quick ${f.correct ? 'right' : f.timeout ? 'none' : 'wrong'}`;
  if (fbShown === q.qi) return;
  fbShown = q.qi;
  const cheers = ['Great!', 'Yes!', 'Super!', 'Zoom!', 'Awesome!'];
  $('#fb-emoji').textContent = f.correct ? ['🎉', '🌟', '⚡', '🥳'][q.qi % 4] : f.timeout ? '⏰' : '💪';
  $('#fb-text').textContent = f.correct ? cheers[q.qi % cheers.length] : f.timeout ? 'Time\'s up!' : 'Nice try!';
  $('#fb-sub').textContent = f.correct ? (m.me.streak % 3 === 0 && m.me.streak ? '🚀 3 in a row: a boost!' : `${3 - (m.me.streak % 3)} more for a boost 🚀`) : 'The answer is:';
  $('#fb-answer').innerHTML = f.correct ? '' : optionHtml(q.options[f.right], f.right, 'div');
  if (f.correct) SFX.right(); else SFX.wrong();
}

// The boost card fills the whole screen, so nobody skips it. After ~12 s the server uses it for me.
let boostShown = false, boostSent = false;
function showBoost(m) {
  show('v-boost');
  const mine = avatarById(m.me.avatar), friend = m.me.helpTarget && avatarById(m.me.helpTarget.avatar);
  $('#boost-me').textContent = mine ? mine.emoji : '🚀';
  $('#boost-friend').textContent = friend ? friend.emoji : '🤝';
  $('#boost-friend-name').textContent = friend ? `Help ${m.me.helpTarget.name || 'a friend'}` : 'Help a friend';
  $('#v-boost .give').hidden = !friend;
  if (boostShown) return;
  boostShown = true; boostSent = false;
  const fill = $('#boost-fill');
  fill.style.transition = 'none'; fill.style.width = '100%';
  requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.transition = 'width 12s linear'; fill.style.width = '0%'; }));
}
for (const b of $$('.boost-btn')) b.addEventListener('click', () => {
  if (!me || me.phase !== 'race' || boostSent) return;
  boostSent = true;
  const give = b.dataset.give === '1';
  SFX.tap();
  socket.emit('player:boost', { give }, res => {
    if (!res?.ok) return;
    if (give) { const a = avatarById(res.toAvatar); toast(`💖 You helped ${a ? a.emoji : ''} ${res.toName || 'a friend'}!`, 2600); SFX.safe(); }
    else { toast('🚀 Zoom!', 1400); SFX.boost(); }
  });
});

function showReveal(m) {
  const q = m.question;
  show('v-reveal');
  const v = $('#v-reveal');
  v.className = `view center ${m.outcome}`;
  if (revealedQ === q.qi) return;
  revealedQ = q.qi;
  const right = m.outcome === 'right';
  const cheers = ['Great job!', 'Yes! Super!', 'Awesome!', 'You got it!', 'Amazing!'];
  const kind = ['Nice try!', 'Good try!', 'Almost!', 'Keep going!'];
  $('#fb-emoji').textContent = right ? ['🎉', '🌟', '🚀', '🥳'][q.qi % 4] : m.outcome === 'none' ? '⏰' : '💪';
  $('#fb-text').textContent = right ? cheers[q.qi % cheers.length] : m.outcome === 'none' ? 'Time\'s up!' : kind[q.qi % kind.length];
  $('#fb-sub').textContent = right ? '⚡ Speed boost!' : 'The answer is:';
  $('#fb-answer').innerHTML = right ? '' : optionHtml(q.options[q.correct], q.correct, 'div');
  if (right) { SFX.right(); confetti(); } else SFX.wrong();
}

function confetti() {
  const bits = ['🎉', '⭐', '✨', '🎊', '💫'];
  for (let i = 0; i < 16; i++) {
    const s = document.createElement('span');
    s.className = 'confetti emoji';
    s.textContent = bits[i % bits.length];
    s.style.left = `${Math.random() * 100}vw`;
    s.style.animationDuration = `${1.6 + Math.random() * 1.4}s`;
    s.style.animationDelay = `${Math.random() * 0.4}s`;
    document.body.appendChild(s);
    setTimeout(() => s.remove(), 3600);
  }
}

// ---- laser: movement pad + little map --------------------------------------
let padOn = false, padVec = { x: 0, y: 0 }, lastSent = 0, sendTimer = 0;
function showEvent(m) {
  show('v-event');
  const stage = m.event?.stage;
  const pad = $('#pad');
  padOn = !!m.controls && stage === 'active';
  pad.classList.toggle('off', !padOn);
  evClock(m);
  const key = `${stage}-${m.event?.shot || 1}`;
  if (key !== eventStage) {
    eventStage = key;
    const e = m.event || {};
    const shots = e.shots > 1 ? ` ${e.shot}/${e.shots}` : '';
    if (stage === 'warn') { $('#ev-title').textContent = `${e.final ? 'FINAL LASER' : 'LASER'}!${shots}`; status('Get ready to run! 🏃', ''); }
    if (stage === 'active') { $('#ev-title').textContent = `RUN!${shots}`; }
    if (stage === 'result') { padOn = false; pad.classList.add('off'); centerKnob(); send(true); }
  }
}
// The seconds left to run (only while running).
let evEnd = null, evPaused = false, evLeft = 0;
function evClock(m) {
  const e = m.phase === 'event' ? m.event : null;
  evPaused = !!m.paused; evLeft = e?.left ?? 0;
  evEnd = e && e.stage === 'active' && e.left !== null ? performance.now() + evLeft : null;
  drawEvClock();
}
function drawEvClock() {
  const el = $('#ev-secs');
  if (evEnd === null) { el.hidden = true; return; }
  const sec = Math.ceil((evPaused ? evLeft : Math.max(0, evEnd - performance.now())) / 1000);
  el.hidden = false; el.textContent = sec; el.classList.toggle('low', sec <= 3);
}
setInterval(drawEvClock, 100);
function status(text, cls) { const s = $('#ev-status'); s.textContent = text; s.className = `ev-status ${cls}`; }
function drawEvent(v) {
  if (!v) return;
  getView('robot-run').drawMini($('#minimap'), v, me.me.avatar);
  const stage = String(eventStage || '').split('-')[0];
  const spaces = (v.map?.zones || []).some(z => z.cap);
  if (stage === 'result') status(v.zapped ? (v.status === 'over' ? '⚡ Too many in that zone!' : '⚡ Zap! Next time!') : '⭐ Safe! Well done!', v.zapped ? 'danger' : 'safe');
  else if (stage === 'active') {
    if (v.status === 'over') status('😮 Too many here! Find another zone!', 'danger');
    else status(v.safe ? '⭐ Safe! Stay here!' : spaces ? '👉 Find a zone with space!' : '👉 Go to a ⭐ zone!', v.safe ? 'safe' : 'danger');
  } else status(spaces ? 'Look! The number = how many fit!' : 'Look! The ⭐ zones are safe!', '');
}

const pad = $('#pad');
// The pad can be moved and resized on each tablet (some tablets are small, some children
// find the right edge hard to reach). Remembered on this tablet.
const PAD_KEY = 'sp-btt-pad-v1';
const SIDES = ['middle', 'left', 'right'], SIZES = ['s', 'm', 'l'];
const padPref = Object.assign({ side: 'middle', size: 'm' }, store.get(PAD_KEY) || {});
function applyPad() {
  const v = $('#v-event');
  for (const s of SIDES) v.classList.toggle(`side-${s}`, padPref.side === s);
  for (const s of SIZES) v.classList.toggle(`pad-${s}`, padPref.size === s);
  $('#pad-size').textContent = padPref.size.toUpperCase();
  $('#pad-side').textContent = { middle: '⬇', left: '⬅', right: '➡' }[padPref.side] || '⇆';
  store.set(PAD_KEY, padPref);
}
$('#pad-side').addEventListener('click', () => { padPref.side = SIDES[(SIDES.indexOf(padPref.side) + 1) % SIDES.length]; applyPad(); });
$('#pad-size').addEventListener('click', () => { padPref.size = SIZES[(SIZES.indexOf(padPref.size) + 1) % SIZES.length]; applyPad(); });
applyPad();
function padMove(e) {
  if (!padOn) return;
  const r = pad.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = r.width / 2 * 0.72;
  let x = (e.clientX - cx) / R, y = (e.clientY - cy) / R;
  const m = Math.hypot(x, y);
  if (m > 1) { x /= m; y /= m; }
  padVec = { x, y };
  $('#knob').style.transform = `translate(${x * R}px, ${y * R}px)`;
  send();
}
function centerKnob() { padVec = { x: 0, y: 0 }; $('#knob').style.transform = ''; }
pad.addEventListener('pointerdown', e => { if (!padOn) return; pad.setPointerCapture(e.pointerId); padMove(e); });
pad.addEventListener('pointermove', e => { if (pad.hasPointerCapture(e.pointerId)) padMove(e); });
const release = () => { centerKnob(); send(true); };
pad.addEventListener('pointerup', release);
pad.addEventListener('pointercancel', release);
// Keyboard arrows also work (handy for testing on a laptop).
const keys = new Set();
const keyVec = () => { padVec = { x: (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0), y: (keys.has('ArrowDown') ? 1 : 0) - (keys.has('ArrowUp') ? 1 : 0) }; send(true); };
addEventListener('keydown', e => { if (padOn && e.key.startsWith('Arrow')) { keys.add(e.key); keyVec(); e.preventDefault(); } });
addEventListener('keyup', e => { if (e.key.startsWith('Arrow')) { keys.delete(e.key); if (padOn) keyVec(); } });

function send(now = false) {
  const t = performance.now();
  if (!now && t - lastSent < 60) { clearTimeout(sendTimer); sendTimer = setTimeout(() => send(true), 60); return; }
  lastSent = t;
  socket.emit('player:move', padVec);
}
function stopPad() { padOn = false; keys.clear(); centerKnob(); }

// ---- the end ---------------------------------------------------------------
let endShown = null;
function showEnd(m) {
  show('v-end');
  const won = m.result === 'won';
  $('#end-emoji').textContent = won ? '🏆' : '🤖';
  $('#end-title').textContent = won ? 'You beat the teacher!' : 'The robot won this time!';
  $('#end-sub').textContent = won ? `${m.game ? 'You survived! ' : 'Team work! '}⭐ ${m.me.stars} right answers` : `Let's try again! ⭐ ${m.me.stars} right answers`;
  if (endShown !== m.result) { endShown = m.result; if (won) { SFX.win(); confetti(); setTimeout(confetti, 900); } else SFX.robotWin(); }
}
socket.on('me', m => { if (m.phase !== 'end') endShown = null; });

// Until the first connection: the PIN screen (or a "Connecting…" note for a returning tablet).
$('#offline').hidden = false;
if (!ident) showPin();
