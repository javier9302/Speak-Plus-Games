// Projector window: shows the room the teacher picks on the dashboard, or the join QR code.
// It uses the teacher key saved by the dashboard (same browser), so open the dashboard first.

import { $, esc, loadBrand, messageHTML, toBottom, store } from '/js/common.js';

const key = store.get('sp-cc-teacher-v1');
let state = { rooms: [], projected: null };
const typing = new Map(); // role → name (for the projected room)

loadBrand();
fetch('/join-url').then((r) => r.json()).then((j) => ($('#url').textContent = j.url.replace(/\/$/, '')));

if (!key) {
  $('#need-login').hidden = false;
} else {
  const socket = io({ auth: { kind: 'projector', key } });
  socket.on('auth-failed', () => {
    $('#need-login').hidden = false;
    $('#join-view').hidden = $('#room-view').hidden = true;
  });
  socket.on('state', (s) => {
    if (s.projected !== state.projected) typing.clear();
    state = s;
    render();
  });
  socket.on('message', ({ roomId, message }) => {
    const room = state.rooms.find((r) => r.id === roomId);
    if (!room || room.messages.some((m) => m.id === message.id)) return;
    room.messages.push(message);
    if (roomId === state.projected) {
      typing.delete(message.role);
      renderChat(room);
    }
  });
  socket.on('typing', ({ roomId, role, name, on }) => {
    if (roomId !== state.projected) return;
    if (on) typing.set(role, name);
    else typing.delete(role);
    renderTyping();
  });
}

function render() {
  const room = state.rooms.find((r) => r.id === state.projected);
  $('#join-view').hidden = !!room;
  $('#room-view').hidden = !room;
  if (!room) return;
  $('#p-name').textContent = room.name;
  $('#p-agent').textContent = room.agent ? room.agent.name : '—';
  $('#p-customer').textContent = room.customer ? room.customer.name : 'Teacher';
  $('#p-scenario').textContent = room.scenarioTitle === 'Free chat' ? 'Free chat' : `Scenario: ${room.scenarioTitle}`;
  renderChat(room);
}

function renderChat(room) {
  const chat = $('#p-chat');
  chat.innerHTML = room.messages.length
    ? room.messages.map((m) => messageHTML(m, { myRole: 'agent', names: true })).join('')
    : '<p class="chat-empty">No messages yet.</p>';
  toBottom(chat);
  renderTyping();
}

function renderTyping() {
  const who = [...typing.entries()].map(([role, name]) => `${name} (${role})`);
  $('#p-typing').innerHTML = who.length ? `${esc(who.join(', '))} is typing<span class="dots"></span>` : '';
}

// F = full screen, + / - = bigger / smaller text (remembered).
let size = store.get('sp-cc-projector-size') || 30;
document.documentElement.style.setProperty('--size', `${size}px`);
document.addEventListener('keydown', (e) => {
  if (e.key === 'f' || e.key === 'F') {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.();
  }
  if (e.key === '+' || e.key === '=' || e.key === '-') {
    size = Math.max(18, Math.min(60, size + (e.key === '-' ? -2 : 2)));
    document.documentElement.style.setProperty('--size', `${size}px`);
    store.set('sp-cc-projector-size', size);
  }
});
document.addEventListener('dblclick', () => document.documentElement.requestFullscreen?.());
