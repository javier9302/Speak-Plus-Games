// Teacher page: load the quiz (JSON + pictures), choose the mini-game and its
// settings, show how to join, start and control the game.

import { parseQuizText, validateQuiz, imageKey, IMAGE_EXT } from '/shared/quiz.js';
import { avatarById } from '/shared/avatars.js';
import { $, $$, esc, store, countdown, fmtClock, gameClock } from '/shared/ui.js';

const HOST_KEY = 'sp-btt-host-v1';          // { pin, key }: this laptop gets its room back after a reload
const SETTINGS_KEY = 'sp-btt-settings-v1';   // the teacher's options
const MAX_SIDE = 600;                        // pictures are resized to this before sending
const socket = window.io({ transports: ['websocket', 'polling'] });

let room = store.get(HOST_KEY);              // { pin, key }
let S = null;                                // last state from the server
let info = null;                             // /api/info: mini-games, limits
let settings = Object.assign({ minigame: 'robot-run', autoNext: true, tabletVoice: true, readAloud: 'listen', mode: 'all', minutes: 5, mg: {} }, store.get(SETTINGS_KEY, {}));
// Read aloud: only questions with no words on screen (default), every question, or never.
const READ_ALOUD = [['listen', 'Only when there is no word'], ['all', 'Every question'], ['off', 'Never']];
const voiceHtml = () => `<div class="setting"><span class="legend">Read aloud</span><div class="seg" data-voice="readAloud">${READ_ALOUD.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${settings.readAloud === v}">${l}</button>`).join('')}</div>
  <p class="hint">${settings.readAloud === 'listen' ? 'Only "listen" questions are read. When the word is on screen (like "play"), the children read it themselves.' : settings.readAloud === 'all' ? 'Every question is read aloud, also when the word is on screen.' : 'Nothing is read aloud. Listen questions need the voice, so leave them out of the quiz.'}</p></div>`;
const MINUTES = [2, 3, 5, 7, 10, 15];

// The quiz being prepared in this page (kept so it can be sent again if the server restarts).
const local = { quizName: null, quizText: null, json: null, files: new Map(), report: null, prepared: new Map(), loaded: false, bad: new Map() };

// ---- connection ------------------------------------------------------------
fetch('/api/info').then(r => r.json()).then(i => { info = i; drawMinigames(); }).catch(() => {});

socket.on('connect', () => {
  $('#conn').hidden = true;
  socket.emit('host:hello', room || {}, async res => {
    const fresh = !room || room.pin !== res.pin;
    room = { pin: res.pin, key: res.key };
    store.set(HOST_KEY, room);
    setJoin(res.join);
    socket.emit('host:settings', settings);
    render(res.state);
    // The server forgot the quiz (it restarted or slept): send it again from this page.
    if (!res.state.quiz && local.loaded) { local.loaded = false; await uploadQuiz(true); }
    else if (res.state.quiz && fresh) showLoaded(res.state.quiz);
  });
});
socket.on('disconnect', () => { $('#conn').hidden = false; $('#conn').textContent = 'Connection lost. Reconnecting…'; });
socket.on('state', s => render(s));
socket.on('replaced', () => { $('#conn').hidden = false; $('#conn').textContent = 'This game is open in another tab. Use that tab, or reload this one to take it back.'; });

function setJoin(j) {
  $('#qr').innerHTML = j.qr;
  $('#join-url').textContent = j.url;
  $('#join-note').textContent = j.hosted ? 'Tablets can use any internet connection.' : 'Tablets must be on the same Wi-Fi as this laptop.';
  const pick = $('#ip-pick');
  pick.hidden = j.bases.length < 2;
  $('#ip').innerHTML = j.bases.map(b => `<option ${b === j.base ? 'selected' : ''}>${esc(b)}</option>`).join('');
}
$('#ip').addEventListener('change', () => socket.emit('host:join-base', { base: $('#ip').value }, setJoin));

// ---- loading files -----------------------------------------------------------
$('#pick-files').addEventListener('click', () => $('#files').click());
$('#pick-folder').addEventListener('click', () => $('#folder').click());
$('#files').addEventListener('change', e => { addFiles([...e.target.files]); e.target.value = ''; });
$('#folder').addEventListener('change', e => { addFiles([...e.target.files]); e.target.value = ''; });

const drop = $('#drop');
['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(t => drop.addEventListener(t, () => drop.classList.remove('over')));
// Dropping on the rest of the page must not open the file in the browser.
['dragover', 'drop'].forEach(t => window.addEventListener(t, e => e.preventDefault()));
drop.addEventListener('drop', async e => {
  e.preventDefault();
  const items = [...(e.dataTransfer.items || [])];
  const entries = items.map(i => (i.webkitGetAsEntry ? i.webkitGetAsEntry() : null)).filter(Boolean);
  if (entries.length) addFiles(await readEntries(entries));
  else addFiles([...e.dataTransfer.files]);
});

/** Files from dropped folders (and their sub-folders). */
async function readEntries(entries) {
  const out = [];
  const walk = async entry => {
    if (entry.isFile) out.push(await new Promise((res, rej) => entry.file(res, rej)).catch(() => null));
    else if (entry.isDirectory) {
      const reader = entry.createReader();
      for (;;) {
        const batch = await new Promise(res => reader.readEntries(res, () => res([])));
        if (!batch.length) break;
        for (const b of batch) await walk(b);
      }
    }
  };
  for (const e of entries) await walk(e);
  return out.filter(Boolean);
}

async function addFiles(files) {
  if (S && !['lobby', 'end'].includes(S.phase)) return alertMsg('Stop the game before loading another quiz.');
  let json = null;
  for (const f of files) {
    const name = f.name;
    if (name.startsWith('.')) continue;                      // .DS_Store and friends
    if (/\.json$/i.test(name)) { if (!json || /^quiz\.json$/i.test(name)) json = f; }
    else if (IMAGE_EXT.test(name)) { local.files.set(imageKey(name), f); local.prepared.delete(imageKey(name)); local.bad.delete(imageKey(name)); }
  }
  if (json) { local.quizName = json.name; local.quizText = await json.text(); }
  local.loaded = false;
  check();
}

function check() {
  $('#loaded').hidden = true;
  if (!local.quizText && !local.files.size) { $('#report').hidden = true; $('#load-row').hidden = true; return; }
  let report;
  if (!local.quizText) report = { ok: false, errors: ['No quiz.json yet. Add it together with the pictures.'], warnings: [], missing: [], unused: [...local.files.keys()], images: {} };
  else {
    const parsed = parseQuizText(local.quizText);
    local.json = parsed.json || null;
    report = parsed.error ? { ok: false, errors: [parsed.error], warnings: [], missing: [], unused: [], images: {} } : validateQuiz(parsed.json, [...local.files.keys()]);
  }
  for (const [k, why] of local.bad) { report.errors.push(`Picture "${k}": ${why}`); report.ok = false; }
  local.report = report;
  drawReport(report);
  $('#load-row').hidden = false;
  $('#load').disabled = !report.ok;
}

function drawReport(r) {
  const used = Object.values(r.images || {});
  const usedSet = [...new Set(used)];
  const q = r.quiz;
  let html = `<div class="rep-head ${r.ok ? 'ok' : 'bad'}">${r.ok ? '✅ Ready: press “Load quiz into the game”' : '❌ Fix the red items first'}</div>`;
  if (local.quizText && q && !r.errors.some(e => e.startsWith('quiz.json is not valid'))) html += `<div class="rep-sec good"><h3>📄 ${esc(local.quizName || 'quiz.json')}: “${esc(q.title)}”, ${q.questions.length} question${q.questions.length === 1 ? '' : 's'}</h3></div>`;
  if (r.errors.length) html += `<div class="rep-sec bad"><h3>❌ Errors</h3><ul>${r.errors.map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>`;
  if (r.missing.length) html += `<div class="rep-sec bad"><h3>❌ Missing pictures (named in the JSON, not uploaded)</h3><ul>${r.missing.map(m => `<li><b>${esc(m.name)}</b> — question ${m.questions.join(', ')}</li>`).join('')}</ul><p class="hint">Drop the missing pictures here too: they are added to the others.</p></div>`;
  if (usedSet.length) html += `<div class="rep-sec good"><h3>✅ ${usedSet.length} picture${usedSet.length === 1 ? '' : 's'} OK</h3><div class="names">${usedSet.sort().map(n => `<span>${esc(n)}</span>`).join('')}</div></div>`;
  if (r.unused.length) html += `<div class="rep-sec warn"><h3>⚠️ ${r.unused.length} unused picture${r.unused.length === 1 ? '' : 's'} (fine: they become extra wrong-answer pictures)</h3><div class="names">${r.unused.map(n => `<span>${esc(n)}</span>`).join('')}</div></div>`;
  if (r.warnings.length) html += `<div class="rep-sec warn"><h3>⚠️ Notes</h3><ul>${r.warnings.map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>`;
  $('#report').innerHTML = html;
  $('#report').hidden = false;
}

$('#clear').addEventListener('click', () => {
  Object.assign(local, { quizName: null, quizText: null, json: null, report: null, loaded: false });
  local.files.clear(); local.prepared.clear(); local.bad.clear();
  socket.emit('host:clear-quiz');
  check();
  $('#progress').textContent = '';
});

$('#sample').addEventListener('click', async () => {
  const base = '/quizzes/sample-restaurant/';
  try {
    const list = await (await fetch(base + 'files.json')).json();
    const files = await Promise.all(['quiz.json', ...list].map(async n => new File([await (await fetch(base + n)).blob()], n)));
    local.files.clear(); local.prepared.clear(); local.bad.clear();
    addFiles(files);
  } catch { alertMsg('Could not load the sample quiz.'); }
});

// ---- resizing and sending ----------------------------------------------------
async function decode(file) {
  try { return await createImageBitmap(file); } catch { /* SVG, some GIFs: try an <img> */ }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
const toBlob = (canvas, type, q) => new Promise(res => canvas.toBlob(res, type, q));

async function prepare(key) {
  if (local.prepared.has(key)) return local.prepared.get(key);
  const src = await decode(local.files.get(key));
  const w0 = src.width || src.naturalWidth || MAX_SIDE, h0 = src.height || src.naturalHeight || MAX_SIDE;
  const s = Math.min(1, MAX_SIDE / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w0 * s)); c.height = Math.max(1, Math.round(h0 * s));
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0, c.width, c.height);
  let blob = await toBlob(c, 'image/webp', 0.8);
  if (!blob || blob.type !== 'image/webp') {
    // Safari can't make WebP: JPEG on white (JPEG has no transparency).
    g.globalCompositeOperation = 'destination-over';
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, c.width, c.height);
    blob = await toBlob(c, 'image/jpeg', 0.8);
  }
  if (src.close) src.close();
  local.prepared.set(key, blob);
  return blob;
}

$('#load').addEventListener('click', () => uploadQuiz(false));

async function uploadQuiz(again) {
  if (!local.report?.ok || !room) return;
  const btn = $('#load');
  btn.disabled = true;
  const keys = [...local.files.keys()];
  const prog = $('#progress');
  try {
    const del = await fetch(`/api/rooms/${room.pin}/images`, { method: 'DELETE', headers: { 'x-host-key': room.key } });
    if (!del.ok) throw new Error((await del.json().catch(() => ({}))).error || 'The server said no.');
    let done = 0;
    const queue = keys.slice();
    const worker = async () => {
      while (queue.length) {
        const k = queue.shift();
        let blob;
        try { blob = await prepare(k); } catch { local.bad.set(k, 'this picture can\'t be opened (try saving it as JPG or PNG).'); continue; }
        const res = await fetch(`/api/rooms/${room.pin}/images`, { method: 'POST', headers: { 'x-host-key': room.key, 'x-file-name': encodeURIComponent(k), 'content-type': blob.type }, body: blob });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Could not send ${k}.`);
        done++;
        prog.textContent = `${again ? 'Sending the quiz again' : 'Preparing pictures'}… ${done} / ${keys.length}`;
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    if (local.bad.size) { check(); prog.textContent = ''; return; }
    const report = await new Promise(res => socket.emit('host:quiz', { json: local.json }, res));
    if (!report.ok) { prog.textContent = 'The server found problems:'; drawReport({ ...local.report, ok: false, errors: report.errors, missing: report.missing }); return; }
    local.loaded = true;
    prog.textContent = '';
    showLoaded({ title: report.title, questions: report.count, images: keys.length });
  } catch (e) {
    prog.textContent = `❌ ${e.message}`;
  } finally {
    btn.disabled = !local.report?.ok;
  }
}

function showLoaded(q) {
  const l = $('#loaded');
  l.textContent = `✅ “${q.title}” is loaded: ${q.questions} questions, ${q.images} pictures.`;
  l.hidden = false;
}

function alertMsg(text) { $('#progress').textContent = text; $('#load-row').hidden = false; }

// ---- settings ----------------------------------------------------------------
function saveSettings() { store.set(SETTINGS_KEY, settings); socket.emit('host:settings', settings); }

function drawMinigames() {
  if (!info) return;
  const mgs = info.minigames;
  $('#mg-pick').innerHTML = mgs.map(m => `<label><input type="radio" name="mg" value="${m.id}" ${m.id === settings.minigame ? 'checked' : ''}> ${esc(m.name)}</label>`).join('');
  drawSettings();
}
$('#mg-pick').addEventListener('change', e => { settings.minigame = e.target.value; settings.mg = {}; saveSettings(); drawSettings(); });

function drawSettings() {
  if (!info) return;
  const mg = info.minigames.find(m => m.id === settings.minigame) || info.minigames[0];
  $('#mg-blurb').textContent = mg.blurb;
  const inGame = S && !['lobby', 'end'].includes(S.phase);
  const html = (live) => mg.settings.filter(s => !live || s.live).map(s => {
    const cur = settings.mg[s.key] ?? s.default;
    return `<div class="setting"><span class="legend">${esc(s.label)}</span><div class="seg" data-key="${s.key}">${s.options.map(o => `<button type="button" data-v='${JSON.stringify(o.value)}' aria-pressed="${o.value === cur}" ${inGame && !s.live ? 'disabled' : ''}>${esc(o.label)}</button>`).join('')}</div></div>`;
  }).join('');
  $('#mg-settings').innerHTML = html(false);
  // Game length: every question once, or play for N minutes (shuffled, repeating).
  const seg = (key, opts, cur) => `<div class="seg" data-len="${key}">${opts.map(([v, l]) => `<button type="button" data-v='${JSON.stringify(v)}' aria-pressed="${v === cur}" ${inGame ? 'disabled' : ''}>${esc(l)}</button>`).join('')}</div>`;
  // Race: every child answers at their own pace; levels set the length, not "Game length".
  $('#len-settings').hidden = mg.pace === 'own';
  $('#len-settings').innerHTML = `<div class="setting"><span class="legend">Game length</span>${seg('mode', [['all', 'All questions once'], ['timed', 'Play for a time']], settings.mode)}</div>` +
    (settings.mode === 'timed' ? `<div class="setting"><span class="legend">Minutes</span>${seg('minutes', MINUTES.map(m => [m, `${m} min`]), settings.minutes)}
      <p class="hint">The questions come shuffled and repeat until the time is up, with new wrong answers and new positions each time. The team wins if it still has a heart when the time runs out.</p></div>`
      : '<p class="hint">Every question once, in the order of quiz.json.</p>');
  $('#voice-settings').innerHTML = voiceHtml();
  $('#live-settings').innerHTML = html(true) + voiceHtml() +
    `<label class="switch"><input type="checkbox" data-flag="tabletVoice" ${settings.tabletVoice ? 'checked' : ''}> Tablets read aloud too (not only the projector)</label>
     <label class="switch"><input type="checkbox" data-flag="autoNext" ${settings.autoNext ? 'checked' : ''}> Go to the next question by itself</label>`;
  $('#tablet-voice').checked = settings.tabletVoice;
  $('#auto-next').checked = settings.autoNext;
}
$('#len-settings').addEventListener('click', e => {
  const b = e.target.closest('.seg button');
  if (!b || b.disabled) return;
  settings[b.parentElement.dataset.len] = JSON.parse(b.dataset.v);
  saveSettings(); drawSettings();
});
for (const box of ['#voice-settings', '#live-settings']) {
  $(box).addEventListener('click', e => {
    const b = e.target.closest('.seg[data-voice] button');
    if (!b) return;
    settings.readAloud = b.dataset.v;
    saveSettings(); drawSettings();
  });
}
for (const box of ['#mg-settings', '#live-settings']) {
  $(box).addEventListener('click', e => {
    const b = e.target.closest('.seg[data-key] button');     // mini-game settings only
    if (!b || b.disabled) return;
    settings.mg[b.parentElement.dataset.key] = JSON.parse(b.dataset.v);
    saveSettings(); drawSettings();
  });
}
$('#live-settings').addEventListener('change', e => { const f = e.target.dataset.flag; if (f) { settings[f] = e.target.checked; saveSettings(); drawSettings(); } });
$('#tablet-voice').addEventListener('change', e => { settings.tabletVoice = e.target.checked; saveSettings(); });
$('#auto-next').addEventListener('change', e => { settings.autoNext = e.target.checked; saveSettings(); });

// ---- players -----------------------------------------------------------------
function drawPlayers(list, live) {
  const ul = live ? $('#players-2') : $('#players');
  const open = ul.querySelector('.kick.sure')?.dataset.id;
  ul.innerHTML = list.map(p => {
    const a = avatarById(p.avatar);
    return `<li class="${p.on ? '' : 'off'}"><span class="dot"></span><span class="face emoji" style="--c:${a.color}">${a.emoji}</span><span class="pname">${esc(p.name)}</span>
      ${live && S.race ? `<span class="meta" title="Answers in this level">${p.levelDone}</span><span class="meta">${p.boostPending ? '🚀?' : ''}${p.boosts ? ` 🚀${p.boosts}` : ''}${p.helped ? ` 🤝${p.helped}` : ''}</span><span class="meta">⭐ ${p.correct}</span>` : ''}
      ${live && !S.race ? `<span class="ans" title="Answered">${S.phase === 'question' && p.answered ? '✓' : ''}</span><span class="meta">⭐ ${p.correct}</span>` : ''}
      <button class="kick ${open === p.id ? 'sure' : ''}" type="button" data-id="${p.id}" aria-label="Remove ${esc(p.name)}">${open === p.id ? 'Remove?' : '✕'}</button></li>`;
  }).join('');
}
for (const ul of ['#players', '#players-2']) {
  $(ul).addEventListener('click', e => {
    const b = e.target.closest('.kick');
    if (!b) return;
    if (b.classList.contains('sure')) { socket.emit('host:kick', { id: b.dataset.id }); return; }
    $$('.kick.sure').forEach(x => { x.classList.remove('sure'); x.textContent = '✕'; });
    b.classList.add('sure'); b.textContent = 'Remove?';
    setTimeout(() => { if (b.isConnected) { b.classList.remove('sure'); b.textContent = '✕'; } }, 4000);
  });
}

// ---- game controls -------------------------------------------------------------
$('#start').addEventListener('click', () => socket.emit('host:start', {}, res => { if (res?.error) $('#start-hint').textContent = res.error; }));
$('#pause').addEventListener('click', () => socket.emit(S?.paused ? 'host:resume' : 'host:pause'));
$('#next').addEventListener('click', () => socket.emit('host:next'));
$('#slower').addEventListener('click', () => socket.emit('host:speed', { dir: -1 }));
$('#faster').addEventListener('click', () => socket.emit('host:speed', { dir: 1 }));
const SPEED_NAMES = { easy: 'Easy', normal: 'Normal', hard: 'Hard', veryhard: 'Very hard', super: 'Super' };
const raceClock = gameClock();      // Robot Race: the time left in this level
setInterval(() => { const el = document.getElementById('race-left'); if (el) el.textContent = fmtClock(raceClock.get()); }, 250);
$('#skip').addEventListener('click', () => socket.emit('host:skip'));
$('#stop').addEventListener('click', e => {
  const b = e.currentTarget;
  if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = 'Stop? Click again'; setTimeout(() => { b.classList.remove('sure'); b.textContent = '■ Stop game'; }, 3000); return; }
  b.classList.remove('sure'); b.textContent = '■ Stop game';
  socket.emit('host:stop');
});
$('#again').addEventListener('click', () => socket.emit('host:again', {}));
$('#to-setup').addEventListener('click', () => socket.emit('host:stop'));
addEventListener('keydown', e => {
  if (!S || ['lobby', 'end'].includes(S.phase) || e.target.closest('input,select,textarea')) return;
  if (e.key === ' ') { e.preventDefault(); socket.emit(S.paused ? 'host:resume' : 'host:pause'); }
  if (e.key === 'ArrowRight') socket.emit('host:next');
});

const openScreen = () => window.open(`/screen?pin=${room.pin}`, 'btt-screen');
$('#open-screen').addEventListener('click', openScreen);
$('#open-screen-2').addEventListener('click', openScreen);
function projector() {
  $('#proj-frame').src = `/screen?pin=${room.pin}#key=${room.key}`;
  $('#proj').hidden = false;
  const el = $('#proj');
  if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
}
$('#proj-mode').addEventListener('click', projector);
$('#proj-mode-2').addEventListener('click', projector);
$('#proj-exit').addEventListener('click', () => {
  $('#proj').hidden = true;
  $('#proj-frame').src = 'about:blank';
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
});

// ---- render ------------------------------------------------------------------
const clock = countdown(ms => { if (S?.phase === 'question' && ms !== null && $('#secs')) $('#secs').textContent = Math.ceil(ms / 1000); });
const game = gameClock();
setInterval(() => { const el = $('#game-left'); if (el && S?.game) el.textContent = S.game.up ? 'time is up, last question' : `${fmtClock(game.get())} left`; }, 250);

function render(s) {
  const prev = S;
  S = s;
  $('#pin').textContent = s.pin;
  $('#pin-2').textContent = s.pin;
  const inGame = !['lobby'].includes(s.phase);
  $('#setup').hidden = inGame;
  $('#live').hidden = !inGame;
  $('#pcount').textContent = s.players.length;
  $('#pcount-2').textContent = s.players.length;
  $('#no-players').hidden = s.players.length > 0;
  drawPlayers(s.players, inGame);
  if (!prev || prev.phase !== s.phase) drawSettings();
  if (s.quiz && !local.loaded && !local.quizText) showLoaded(s.quiz);

  // Start button
  const start = $('#start');
  start.disabled = !s.quiz;
  $('#start-hint').textContent = !s.quiz ? 'Load a quiz first.' : s.players.length ? `${s.players.length} player${s.players.length === 1 ? '' : 's'} ready. Tablets can still join during the game.` : 'No players yet: you can still start, and tablets can join during the game.';

  if (!inGame) return;
  clock.set(s.phase === 'question' ? s.timeLeft : null, s.paused);
  game.set(s.game);
  raceClock.set(s.race && s.phase === 'race' ? s.race : null);
  const q = s.question;
  const hearts = '❤️'.repeat(Math.max(0, s.hearts)) + '🤍'.repeat(Math.max(0, s.maxHearts - s.hearts));
  let status = '', now = '';
  if (s.phase === 'ready') {
    const on = s.players.filter(p => p.on), ready = on.filter(p => p.ready).length;
    status = s.countdown ? 'Starting… 3, 2, 1' : `Tablets are loading the pictures: ${ready} / ${on.length}`;
    now = s.countdown ? '' : '<p class="hint">The game starts when every tablet is ready. Press <b>Next ▶</b> to start now.</p>';
  } else if (q && (s.phase === 'question' || s.phase === 'reveal')) {
    const answerTxt = q.correct !== undefined ? fmtOption(q.options[q.correct]) : '';   // only after the reveal
    status = `${s.game ? `⏱ <span id="game-left"></span> · Question ${q.n}` : `Question ${q.n} / ${q.total}`} · ${s.phase === 'question' ? `<span id="secs"></span> s · ${s.answered} / ${s.players.filter(p => p.on).length} answered` : 'showing the answer'}`;
    now = `<div class="qp">${q.type === 'listen-to-picture' ? `👂 (listen) “${esc(q.speak)}”` : esc(q.prompt || '')}</div>
      <div class="hint">${esc(q.type)}</div>
      ${answerTxt ? `<div class="ans-line">✓ ${answerTxt}</div>` : ''}
      <div class="hearts-line">${hearts}</div>`;
  } else if (s.phase === 'race') {
    const r = s.race;
    status = `🏁 Level ${r.level} / ${r.levels} · ⏱ <span id="race-left">${fmtClock(raceClock.get())}</span> left · ${r.answered} answers · 🤖 ${SPEED_NAMES[s.settings.mg.robotSpeed] || 'Normal'}`;
    now = `<p class="hint">Everybody answers at their own pace until the level clock runs out (nobody waits). Robot too fast or too slow? <b>🐢 Slower</b> / <b>Faster 🐇</b>. <b>End level ▶</b> ends it now.</p>
      <div class="hearts-line">${hearts}</div>`;
  } else if (s.phase === 'levelup') {
    status = `🚀 Level ${s.race.level + 1} is coming: less time per question`;
    now = `<div class="hearts-line">${hearts}</div>`;
  } else if (s.phase === 'event') {
    const e = s.event || {};
    const shot = e.shots > 1 ? ` (shot ${e.shot} of ${e.shots}${e.patternName ? ` · ${e.patternName}` : ''})` : e.patternName ? ` (${e.patternName})` : '';
    status = ({ warn: `🚨 ${e.final ? 'FINAL LASER' : 'LASER'}! The safe zones appear…`, active: '🏃 Everybody is running to a safe zone', result: '⚡ The laser fired' }[e.stage] || 'Event') + shot;
    now = `<div class="hearts-line">${hearts}</div>`;
  } else if (s.phase === 'end') {
    status = 'Game over';
    now = `<div class="hearts-line">${hearts}</div>`;
  }
  if (s.paused) status = '⏸ Paused — ' + status;
  if (s.oh) status = '🤖 Oh no! The team has no hearts left…';
  $('#status').innerHTML = status;
  $('#now').innerHTML = now;
  $('#pause').textContent = s.paused ? '▶ Resume' : '⏸ Pause';
  const playing = s.phase !== 'end';
  for (const id of ['#pause', '#next', '#skip', '#stop']) $(id).hidden = !playing;
  $('#skip').disabled = !['question', 'reveal', 'event'].includes(s.phase);
  $('#skip').hidden = !playing || !!s.race;
  $('#next').textContent = s.race && s.phase === 'race' ? 'End level ▶' : 'Next ▶';
  for (const id of ['#slower', '#faster']) $(id).hidden = !playing || !s.race;
  $('#slower').disabled = s.settings.mg.robotSpeed === 'easy';
  $('#faster').disabled = s.settings.mg.robotSpeed === 'super';
  $('#end-box').hidden = playing;
  if (!playing) $('#end-title').textContent = s.result === 'won' ? '🏆 The class beat the teacher!' : '🤖 The robot (you!) won. Try again?';
}

function fmtOption(o) { return o.image ? `<img src="${esc(o.image)}" alt="" style="height:48px;vertical-align:middle;border-radius:8px">` : esc(o.text); }

if (!socket.connected) { $('#conn').hidden = false; }
