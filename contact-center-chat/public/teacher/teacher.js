// Teacher dashboard: all rooms live, one room full size, projector control, exports.

import { $, esc, loadBrand, messageHTML, toBottom, nearBottom, cardBodyHTML, askConfirm, toast, clientId, store } from '/js/common.js';

const KEY = 'sp-cc-teacher-v1'; // the teacher key (made by the server from the password)

let key = store.get(KEY);
let state = { rooms: [], projected: null }; // from the server (teacherView in classroom.js)
let scenarios = [];
let openRoomId = null; // room shown full size
let idleMs = 2 * 60 * 1000;
const typing = new Map(); // roomId → Map(role → name)
let socket = null;

loadBrand().then((b) => (idleMs = (b.idleMinutes || 2) * 60 * 1000));

// ---------- Login ----------

if (key) connect();
else $('#login').hidden = false;

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await fetch('/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: $('#password').value }),
  });
  if (!res.ok) {
    const err = $('#login-error');
    err.textContent = res.status === 429 ? 'Too many wrong passwords. Please wait 10 minutes.' : 'Wrong password.';
    err.hidden = false;
    return;
  }
  key = (await res.json()).key;
  store.set(KEY, key);
  connect();
});

function connect() {
  $('#login').hidden = true;
  $('#dash').hidden = false;
  socket = io({ auth: { kind: 'teacher', key } });
  socket.on('auth-failed', () => {
    store.set(KEY, null); // the password changed: log in again
    location.reload();
  });
  socket.on('connect', () => ($('#conn').hidden = true));
  socket.on('disconnect', () => ($('#conn').hidden = false));
  socket.on('scenarios', ({ list, error }) => {
    scenarios = list;
    const warn = $('#scenario-error');
    warn.hidden = !error;
    warn.textContent = error ? `scenarios.json: ${error}` : '';
  });
  socket.on('state', (s) => {
    state = s;
    renderAll();
  });
  socket.on('message', ({ roomId, message }) => {
    const room = roomById(roomId);
    if (!room || room.messages.some((m) => m.id === message.id)) return;
    room.messages.push(message);
    typing.get(roomId)?.delete(message.role);
    appendMessage(roomId, message);
  });
  socket.on('typing', ({ roomId, role, name, on }) => {
    if (!typing.has(roomId)) typing.set(roomId, new Map());
    if (on) typing.get(roomId).set(role, name);
    else typing.get(roomId).delete(role);
    renderTyping(roomId);
  });
  $('#export-all').href = `/export/all?key=${key}`;
  fetch('/join-url').then((r) => r.json()).then((j) => ($('#join-url').textContent = j.url.replace(/\/$/, '')));
}

/** Send a command to the server; show its error, if any. */
function command(name, data = {}) {
  return new Promise((resolve) => {
    socket.emit(name, data, (res) => {
      if (res?.error) toast(res.error);
      resolve(res || {});
    });
  });
}

const roomById = (id) => state.rooms.find((r) => r.id === id);

// ---------- Status: waiting / active / idle ----------

function statusOf(room) {
  if (!room.agent) return { key: 'waiting', text: 'Waiting for players' };
  const last = room.messages.length ? room.messages[room.messages.length - 1].ts : room.readyAt || room.startedAt;
  const quiet = Date.now() - last;
  if (quiet >= idleMs) return { key: 'idle', text: `Idle ${Math.floor(quiet / 60000)} min` };
  return { key: 'active', text: 'Active' };
}

// The status changes with time, not only with messages: check every 5 seconds.
setInterval(() => {
  for (const room of state.rooms) {
    const tile = document.querySelector(`.tile[data-room="${room.id}"]`);
    if (!tile) continue;
    const st = statusOf(room);
    tile.classList.toggle('idle', st.key === 'idle');
    const pill = tile.querySelector('.pill.status');
    pill.className = `pill status ${st.key}`;
    pill.textContent = st.text;
  }
  if (openRoomId && roomById(openRoomId)) $('#f-status').textContent = statusOf(roomById(openRoomId)).text;
}, 5000);

// ---------- Tiles ----------

const playerHTML = (p, fallback) =>
  p ? `<b>${esc(p.name)}</b><span class="dot${p.online ? '' : ' off'}" title="${p.online ? 'online' : 'offline'}"></span>` : fallback;

function renderAll() {
  const tiles = $('#tiles');
  $('#no-rooms').hidden = state.rooms.length > 0;
  tiles.innerHTML = state.rooms
    .map((r) => {
      const st = statusOf(r);
      const proj = state.projected === r.id;
      return `<article class="tile ${st.key === 'idle' ? 'idle' : ''} ${proj ? 'projected' : ''}" data-room="${r.id}">
  <div class="tile-head" data-open="${r.id}" title="Open full size">
    <div class="tile-title"><h2>${esc(r.name)}</h2><span class="pin">${r.pin}</span></div>
    <div class="tile-title" style="margin-top:6px;gap:6px">
      <span class="pill status ${st.key}">${st.text}</span>
      ${proj ? '<span class="pill proj">On projector</span>' : ''}
    </div>
    <div class="tile-info">
      <span>Scenario: <b>${esc(r.scenarioTitle)}</b></span>
      <span><span class="role-tag agent">Agent</span> ${playerHTML(r.agent, '— empty')}</span>
      <span><span class="role-tag customer">Customer</span> ${playerHTML(r.customer, '<b>Teacher (you)</b>')}</span>
      ${r.waiting.length ? `<span>Choosing a role: ${r.waiting.map((p) => esc(p.name)).join(', ')}</span>` : ''}
    </div>
  </div>
  <div class="chat" data-chat="${r.id}">${chatHTML(r)}</div>
  <div class="typing" data-typing="${r.id}"></div>
  <div class="tile-actions">
    <button class="btn small" data-open="${r.id}">Open</button>
    <button class="btn small ghost" data-project="${r.id}">${proj ? 'Stop projecting' : 'Project'}</button>
    <a class="btn small ghost" href="/export/room/${r.id}?key=${key}">Export</a>
  </div>
</article>`;
    })
    .join('');
  for (const el of tiles.querySelectorAll('.chat')) toBottom(el);
  for (const r of state.rooms) renderTyping(r.id);
  renderProjectorSelect();
  if (openRoomId) renderFull();
}

function chatHTML(room) {
  if (!room.messages.length) return '<p class="chat-empty">No messages yet.</p>';
  return room.messages.slice(-60).map((m) => messageHTML(m, { myRole: 'agent', names: true })).join('');
}

/** A new message: add it to the tile (and the full view) without redrawing everything. */
function appendMessage(roomId, message) {
  const room = roomById(roomId);
  const targets = [document.querySelector(`[data-chat="${roomId}"]`)];
  if (openRoomId === roomId) targets.push($('#f-chat'));
  for (const el of targets) {
    if (!el) continue;
    const stick = el.id !== 'f-chat' || nearBottom(el);
    el.querySelector('.chat-empty')?.remove();
    el.insertAdjacentHTML('beforeend', messageHTML(message, { myRole: 'agent', names: true }));
    if (stick) toBottom(el);
  }
  // The tile is no longer idle.
  const tile = document.querySelector(`.tile[data-room="${roomId}"]`);
  if (tile && room) {
    const st = statusOf(room);
    tile.classList.toggle('idle', st.key === 'idle');
    const pill = tile.querySelector('.pill.status');
    pill.className = `pill status ${st.key}`;
    pill.textContent = st.text;
  }
  renderTyping(roomId);
}

function renderTyping(roomId) {
  const who = [...(typing.get(roomId)?.entries() || [])].map(([role, name]) => `${name} (${role})`);
  const html = who.length ? `${esc(who.join(', '))} is typing<span class="dots"></span>` : '';
  const el = document.querySelector(`[data-typing="${roomId}"]`);
  if (el) el.innerHTML = html;
  if (openRoomId === roomId) $('#f-typing').innerHTML = html;
}

$('#tiles').addEventListener('click', (e) => {
  const open = e.target.closest('[data-open]');
  const project = e.target.closest('[data-project]');
  if (project) {
    const id = project.dataset.project;
    command('project', { roomId: state.projected === id ? null : id });
  } else if (open) openFull(open.dataset.open);
});

// ---------- Top bar ----------

function renderProjectorSelect() {
  const sel = $('#proj-select');
  sel.innerHTML =
    `<option value="">Join QR code</option>` +
    state.rooms.map((r) => `<option value="${r.id}">${esc(r.name)} (${r.pin})</option>`).join('');
  sel.value = state.projected || '';
}
$('#proj-select').addEventListener('change', (e) => command('project', { roomId: e.target.value || null }));

$('#new-room').addEventListener('click', newRoomDialog);

function scenarioOptions(selected) {
  return (
    `<option value="">Free chat (no scenario)</option>` +
    scenarios
      .map((s) => `<option value="${esc(s.id)}" ${s.id === selected ? 'selected' : ''}>${esc(s.title)}${s.level ? ` · ${esc(s.level)}` : ''}</option>`)
      .join('')
  );
}

async function newRoomDialog() {
  // Read scenarios.json again, in case the teacher just added one.
  const res = await command('scenarios');
  if (res.list) scenarios = res.list;
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `<form class="modal" id="new-form">
    <h2>New room</h2>
    <label class="field" for="nr-name">Room name</label>
    <input class="input" id="nr-name" maxlength="30" placeholder="Line ${state.rooms.length + 1}">
    <label class="field" for="nr-scenario">Scenario</label>
    <select class="input" id="nr-scenario">${scenarioOptions('')}</select>
    <div class="actions">
      <button class="btn ghost" type="button" data-cancel>Cancel</button>
      <button class="btn" type="submit">Create room</button>
    </div></form>`;
  document.body.append(back);
  $('#nr-name', back).focus();
  back.addEventListener('click', (e) => {
    if (e.target === back || e.target.closest('[data-cancel]')) back.remove();
  });
  $('#new-form', back).addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await command('createRoom', { name: $('#nr-name', back).value, scenarioId: $('#nr-scenario', back).value || null });
    back.remove();
    if (r.pin) toast(`Room created. PIN: ${r.pin}`);
  });
}

$('#end-all').addEventListener('click', async () => {
  if (!state.rooms.length) return toast('There are no rooms.');
  const ok = await askConfirm({
    title: 'End all rooms?',
    text: 'All students go back to the join screen. Every chat is saved in the exports folder first.',
    ok: 'End all rooms',
    danger: true,
  });
  if (!ok) return;
  const r = await command('endAll');
  if (r.ok) toast(r.saved.length ? `Saved ${r.saved.length} transcript(s) in exports/` : 'All rooms ended.');
});

$('#qr').addEventListener('click', () => {
  const big = document.createElement('div');
  big.className = 'qr-big';
  big.innerHTML = `<img src="/qr.svg" alt=""><div>${esc($('#join-url').textContent)}</div><p>Click to close</p>`;
  big.addEventListener('click', () => big.remove());
  document.body.append(big);
});

// ---------- One room, full size ----------

function openFull(id) {
  openRoomId = id;
  $('#full').hidden = false;
  $('#f-text').value = '';
  renderFull(true);
}

function closeFull() {
  stopTyping();
  openRoomId = null;
  $('#full').hidden = true;
}
$('#f-close').addEventListener('click', closeFull);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && openRoomId && !document.querySelector('.modal-back')) closeFull();
});

function renderFull(jump = false) {
  const room = roomById(openRoomId);
  if (!room) {
    closeFull(); // the room was ended
    return;
  }
  $('#f-name').textContent = room.name;
  $('#f-pin').textContent = room.pin;
  $('#f-status').textContent = statusOf(room).text;
  $('#f-project').textContent = state.projected === room.id ? 'Stop projecting' : 'Show on projector';
  $('#f-export').href = `/export/room/${room.id}?key=${key}`;

  const chat = $('#f-chat');
  const stick = jump || nearBottom(chat);
  chat.innerHTML = room.messages.length
    ? room.messages.map((m) => messageHTML(m, { myRole: 'agent', names: true })).join('')
    : '<p class="chat-empty">No messages yet.</p>';
  if (stick) toBottom(chat);
  renderTyping(room.id);

  // The teacher types only as the customer, when no student is the customer.
  const canType = !room.customer;
  const as = $('#f-as');
  as.className = `as ${canType ? 'customer' : 'off'}`;
  as.textContent = canType ? 'You are the CUSTOMER in this room. Type here:' : `${room.customer.name} is the customer. You are watching.`;
  $('#f-text').disabled = !canType;
  $('#f-send').disabled = !canType;

  // Students and their roles
  const people = [
    room.agent && { ...room.agent, role: 'agent' },
    room.customer && { ...room.customer, role: 'customer' },
    ...room.waiting.map((p) => ({ ...p, role: '' })),
  ].filter(Boolean);
  $('#f-players').innerHTML = people.length
    ? people
        .map(
          (p) => `<div class="player">
      <span class="pname">${esc(p.name)}<span class="dot${p.online ? '' : ' off'}" title="${p.online ? 'online' : 'offline'}"></span></span>
      <select class="input" data-role-for="${p.id}" aria-label="Role of ${esc(p.name)}">
        <option value="agent" ${p.role === 'agent' ? 'selected' : ''}>Agent</option>
        <option value="customer" ${p.role === 'customer' ? 'selected' : ''}>Customer</option>
        <option value="" ${!p.role ? 'selected' : ''}>No role yet</option>
      </select>
      <button class="btn small danger" data-remove="${p.id}" data-name="${esc(p.name)}">Remove</button>
    </div>`,
        )
        .join('')
    : `<p class="side-note">Nobody has joined yet. Students open the address above and type PIN <b>${room.pin}</b>.</p>`;
  if (!room.customer) $('#f-players').insertAdjacentHTML('beforeend', '<p class="side-note">No student customer: <b>you</b> are the customer.</p>');

  // Scenario select + both cards
  $('#f-scenario').innerHTML = scenarioOptions(room.scenarioId);
  const sc = scenarios.find((s) => s.id === room.scenarioId);
  $('#f-cards').innerHTML = sc
    ? `<details class="card" open><summary>Customer card</summary><div class="card-body">${cardBodyHTML('customer', sc.customer)}</div></details>
       <details class="card"><summary>Agent card</summary><div class="card-body">${cardBodyHTML('agent', sc.agent)}</div></details>`
    : '<p class="side-note">Free chat: no cards.</p>';
}

$('#f-players').addEventListener('change', (e) => {
  const sel = e.target.closest('[data-role-for]');
  if (sel) command('setRole', { studentId: sel.dataset.roleFor, role: sel.value || null });
});
$('#f-players').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-remove]');
  if (!btn) return;
  const ok = await askConfirm({ title: `Remove ${btn.dataset.name}?`, text: 'They go back to the join screen. The chat stays.', ok: 'Remove', danger: true });
  if (ok) command('removeStudent', { studentId: btn.dataset.remove });
});
$('#f-scenario').addEventListener('change', (e) => command('setScenario', { roomId: openRoomId, scenarioId: e.target.value || null }));

$('#f-project').addEventListener('click', () =>
  command('project', { roomId: state.projected === openRoomId ? null : openRoomId }),
);
$('#f-rename').addEventListener('click', async () => {
  const room = roomById(openRoomId);
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `<form class="modal"><h2>Rename room</h2>
    <input class="input" maxlength="30" value="${esc(room.name)}">
    <div class="actions"><button class="btn ghost" type="button" data-cancel>Cancel</button><button class="btn">Save</button></div></form>`;
  document.body.append(back);
  const input = back.querySelector('input');
  input.select();
  back.addEventListener('click', (e) => {
    if (e.target === back || e.target.closest('[data-cancel]')) back.remove();
  });
  back.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
    command('renameRoom', { roomId: room.id, name: input.value });
    back.remove();
  });
});
$('#f-reset').addEventListener('click', async () => {
  const ok = await askConfirm({
    title: 'Reset this chat?',
    text: 'The messages are cleared (a copy is saved in the exports folder). The PIN and the students stay.',
    ok: 'Reset chat',
    danger: true,
  });
  if (ok) {
    const r = await command('resetRoom', { roomId: openRoomId });
    if (r.saved) toast(`Saved: exports/${r.saved}`);
  }
});
$('#f-end').addEventListener('click', async () => {
  const room = roomById(openRoomId);
  const ok = await askConfirm({
    title: `End ${room.name}?`,
    text: 'The students go back to the join screen. The chat is saved in the exports folder first.',
    ok: 'End room',
    danger: true,
  });
  if (!ok) return;
  const r = await command('endRoom', { roomId: room.id });
  if (r.ok) {
    closeFull();
    toast(r.saved ? `Saved: exports/${r.saved}` : 'Room ended.');
  }
});

// Teacher typing as the customer
let typingOn = false;
let typingTimer = null;
const text = $('#f-text');
text.addEventListener('input', () => {
  if (!typingOn && text.value.trim()) {
    typingOn = true;
    socket.emit('typing', { roomId: openRoomId, on: true });
  }
  clearTimeout(typingTimer);
  typingTimer = setTimeout(stopTyping, 2500);
});
text.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $('#f-composer').requestSubmit();
  }
});
function stopTyping() {
  clearTimeout(typingTimer);
  if (typingOn && openRoomId) socket.emit('typing', { roomId: openRoomId, on: false });
  typingOn = false;
}
$('#f-composer').addEventListener('submit', async (e) => {
  e.preventDefault();
  const value = text.value.trim();
  if (!value) return;
  stopTyping();
  text.value = '';
  const r = await command('send', { roomId: openRoomId, text: value, clientId: clientId() });
  if (r.error) text.value = value; // give the text back
  text.focus();
});
