// Student phone: join with name + PIN, choose a role, chat.
//
// Surviving sleep and Wi-Fi drops:
//   - the phone keeps a token in localStorage; every (re)connection sends it,
//     and the server puts the phone back in the same room and role with the full history;
//   - messages typed while offline wait in an "outbox" and are sent after reconnecting
//     (each has a clientId, so the server never shows one twice).

import { $, esc, loadBrand, messageHTML, nearBottom, toBottom, cardBodyHTML, askConfirm, toast, clientId, store } from '/js/common.js';

const KEY = 'sp-cc-student-v1'; // { token, name }
const OUTBOX = 'sp-cc-outbox-v1'; // messages not sent yet

let saved = store.get(KEY) || {};
let view = null; // last view from the server (see studentView in server/classroom.js)
let outbox = store.get(OUTBOX) || [];
let typingTimer = null;
let typingOn = false;
const othersTyping = new Map(); // role → name

loadBrand();

// ---------- Connection ----------

// auth is a function: it runs again on every reconnection, with the latest token.
const socket = io({ auth: (cb) => cb({ kind: 'student', token: saved.token || null }) });

const conn = $('#conn');
let everConnected = false;
socket.on('connect', () => {
  everConnected = true;
  conn.hidden = true;
  if (!saved.token) show('join');
});
socket.on('disconnect', () => {
  if (everConnected) conn.hidden = false;
});
socket.io.on('reconnect_attempt', () => (conn.textContent = 'Reconnecting…'));

// After sleep, phones may wait a long time before retrying: retry as soon as the page is visible.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !socket.connected) socket.connect();
});
window.addEventListener('online', () => !socket.connected && socket.connect());

socket.on('view', (v) => {
  view = v;
  // Messages the server already has (sent just before a Wi-Fi drop) leave the outbox.
  const have = new Set(v.messages.map((m) => m.clientId).filter(Boolean));
  outbox = outbox.filter((o) => !have.has(o.clientId));
  store.set(OUTBOX, outbox);
  render();
  flushOutbox();
});

socket.on('message', (m) => {
  if (!view || !view.me.role) return;
  if (view.messages.some((x) => x.id === m.id)) return;
  view.messages.push(m);
  // My own message came back from the server: it is no longer "sending".
  outbox = outbox.filter((o) => o.clientId !== m.clientId);
  store.set(OUTBOX, outbox);
  othersTyping.delete(m.role);
  renderMessages();
  renderTyping();
});

socket.on('typing', ({ role, name, on }) => {
  if (!view || role === view.me.role) return;
  if (on) othersTyping.set(role, name);
  else othersTyping.delete(role);
  renderTyping();
});

const CLOSED_TEXT = {
  ended: 'Your teacher ended this room. Thank you!',
  removed: 'Your teacher took you out of the room. You can join again with a PIN.',
  gone: 'This room is closed. Please join again with the PIN from your teacher.',
  left: '',
};
socket.on('closed', ({ reason }) => {
  saved = { name: saved.name };
  store.set(KEY, saved);
  outbox = [];
  store.set(OUTBOX, null);
  view = null;
  const notice = $('#join-notice');
  notice.textContent = CLOSED_TEXT[reason] ?? '';
  notice.hidden = !notice.textContent;
  show('join');
});

// ---------- Screens ----------

function show(name) {
  for (const s of ['join', 'role', 'chat']) $(`#s-${s}`).hidden = s !== name;
  if (name === 'join') {
    $('#name').value = saved.name || '';
    $('#pin').value = '';
    $('#join-btn').disabled = false;
  }
}

function render() {
  if (!view) return show('join');
  if (!view.me.role) return renderRole();
  renderChat();
}

/** Role screen: show which roles are free and who took the others. */
function renderRole() {
  show('role');
  $('#role-name').textContent = view.me.name;
  $('#role-room').textContent = view.room.name;
  for (const btn of document.querySelectorAll('.role-btn')) {
    const holder = view.roles[btn.dataset.role];
    const taken = holder && !holder.me;
    btn.disabled = !!taken;
    const t = btn.querySelector('.r-taken');
    t.hidden = !taken;
    t.textContent = taken ? `Taken by ${holder.name}` : '';
  }
}

let shownCardFor = null; // remember if the student closed the card
function renderChat() {
  show('chat');
  const role = view.me.role;
  const other = role === 'agent' ? 'customer' : 'agent';
  $('#chat-head').className = `chat-head ${role}`;
  $('#you-role').textContent = role.toUpperCase();
  $('#sub-room').textContent = view.room.name;
  const holder = view.roles[other];
  $('#sub-other').textContent = holder
    ? `${holder.name} (${other})`
    : other === 'customer'
      ? 'your teacher (customer)'
      : 'nobody yet (wait for the agent)';

  // Scenario card: only this student's side.
  const card = $('#card');
  const sc = view.scenario;
  card.hidden = !sc?.card;
  if (sc?.card) {
    $('#card-title').textContent = `Your ${role} card · ${sc.title}`;
    $('#card-body').innerHTML = cardBodyHTML(role, sc.card);
    const key = `${view.room.id}:${view.room.session}:${role}:${sc.title}`;
    if (shownCardFor !== key) {
      shownCardFor = key;
      card.open = view.messages.length === 0; // open at the start, closed once the chat is going
    }
  }
  renderMessages(true);
  renderTyping();
}

function renderMessages(jump = false) {
  const chat = $('#chat');
  const stick = jump || nearBottom(chat);
  const role = view.me.role;
  const sent = new Set(view.messages.map((m) => m.clientId).filter(Boolean));
  const waiting = outbox.filter((o) => !sent.has(o.clientId) && o.roomId === view.room.id);
  if (!view.messages.length && !waiting.length) {
    chat.innerHTML = `<p class="chat-empty">${role === 'agent' ? 'Start the chat: greet the customer!' : 'Say hello to the agent and explain your problem.'}</p>`;
  } else {
    chat.innerHTML =
      view.messages.map((m) => messageHTML(m, { myRole: role })).join('') +
      waiting.map((o) => messageHTML({ ...o, role }, { myRole: role, pending: true })).join('');
  }
  if (stick) toBottom(chat);
}

function renderTyping() {
  const el = $('#typing');
  const names = [...othersTyping.entries()].map(([role, name]) => (name === 'Teacher' ? 'Your teacher' : name) + ` (${role})`);
  el.innerHTML = names.length ? `${esc(names.join(', '))} is typing<span class="dots"></span>` : '';
}

// ---------- Join ----------

$('#pin').addEventListener('input', (e) => (e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4)));

$('#join-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#name').value.trim();
  const pin = $('#pin').value.trim();
  const err = $('#join-error');
  err.hidden = true;
  if (!name) return showError(err, 'Please type your name.');
  if (pin.length !== 4) return showError(err, 'The PIN has 4 numbers.');
  if (!socket.connected) return showError(err, 'No connection. Check the Wi-Fi and try again.');
  $('#join-btn').disabled = true;
  socket.emit('join', { name, pin }, (res) => {
    $('#join-btn').disabled = false;
    if (res?.error) return showError(err, res.error);
    saved = { token: res.token, name };
    store.set(KEY, saved);
    $('#join-notice').hidden = true;
  });
});

function showError(el, text) {
  el.textContent = text;
  el.hidden = false;
}

// ---------- Role ----------

for (const btn of document.querySelectorAll('.role-btn')) {
  btn.addEventListener('click', () => {
    const err = $('#role-error');
    err.hidden = true;
    socket.emit('role', { role: btn.dataset.role }, (res) => {
      if (res?.error === 'taken') showError(err, `Sorry, ${res.takenBy} is already the ${btn.dataset.role}. Please choose the other role.`);
      else if (res?.error) showError(err, res.error);
    });
  });
}

async function leave() {
  const ok = await askConfirm({ title: 'Leave this room?', text: 'You can join again with the PIN.', ok: 'Leave', cancel: 'Stay', danger: true });
  if (ok) socket.emit('leave', {});
}
$('#role-leave').addEventListener('click', leave);
$('#chat-leave').addEventListener('click', leave);

// ---------- Send ----------

const text = $('#text');

function grow() {
  text.style.height = 'auto';
  text.style.height = Math.min(text.scrollHeight, 130) + 'px';
}

text.addEventListener('input', () => {
  grow();
  if (!typingOn && text.value.trim()) {
    typingOn = true;
    socket.emit('typing', { on: true });
  }
  clearTimeout(typingTimer);
  typingTimer = setTimeout(stopTyping, 2500);
});
// Enter sends on a computer; on phones the Send button is easier (Enter adds a new line there).
text.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) {
    e.preventDefault();
    $('#composer').requestSubmit();
  }
});

function stopTyping() {
  clearTimeout(typingTimer);
  if (typingOn) socket.emit('typing', { on: false });
  typingOn = false;
}

$('#composer').addEventListener('submit', (e) => {
  e.preventDefault();
  const value = text.value.trim();
  if (!value || !view) return;
  stopTyping();
  outbox.push({ clientId: clientId(), roomId: view.room.id, text: value, name: view.me.name, ts: Date.now() });
  store.set(OUTBOX, outbox);
  text.value = '';
  grow();
  $('#card').open = false; // the chat has started: give it the space (the card opens again with a tap)
  text.focus();
  renderMessages(true);
  flushOutbox();
});

/** Send the waiting messages (now, or after a reconnection). */
function flushOutbox() {
  if (!socket.connected || !view || !view.me.role) return;
  for (const o of outbox) {
    if (o.roomId !== view.room.id) continue;
    socket.emit('send', { text: o.text, clientId: o.clientId }, (res) => {
      if (res?.error && res.error !== 'gone') {
        toast(res.error);
        outbox = outbox.filter((x) => x.clientId !== o.clientId);
        store.set(OUTBOX, outbox);
        renderMessages();
      }
    });
  }
  // Drop messages that belong to a room this phone is no longer in.
  outbox = outbox.filter((o) => o.roomId === view.room.id);
  store.set(OUTBOX, outbox);
}

// First screen: with a token, wait for the server's view; without one, show Join.
if (!saved.token) show('join');
else {
  conn.textContent = 'Connecting…';
  conn.hidden = false;
}
