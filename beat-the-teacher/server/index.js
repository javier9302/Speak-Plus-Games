// Beat the Teacher – Bot Chase: the game server. Run with: npm start
//
// One Node process serves the three pages and runs every game room in memory
// (quizzes and pictures too: nothing is written to disk, so it works on
// Render's free plan, whose disk is wiped on every restart).
//
//   /host     the teacher's laptop: load the quiz, settings, controls
//   /screen   the projector / TV
//   /play     the children's tablets (QR code or 4-digit PIN)
//   /prompt   the prompt maker: builds a prompt for an AI chat to write quiz.json, and checks the answer
//
// Socket.io messages (client → server, most with an answer callback):
//   host:hello {pin?, key?}          open a room, or take back this laptop's room → {pin, key, join}
//   host:quiz {json}                 check and load quiz.json (pictures are POSTed first) → report
//   host:settings {…} · host:start · host:next · host:skip · host:pause · host:resume · host:speed {dir}
//   host:stop · host:again · host:kick {id} · host:clear-quiz · host:join-base {base}
//   screen:watch {pin}               a projector screen follows a room
//   player:join {pin, name, avatar} → {token, id} · player:resume {pin, token}
//   player:ready · player:answer {qi, choice} · player:move {x, y} · player:leave
//   player:boost {give}              race only: use a boost, or give it to the friend closest to the robot
// Server → client:
//   state (host, screens) · me (one tablet) · arena (screens, ~15/s)
//   view (tablets during the laser, ~10/s) · fx (one-off effects) · kicked · closed
//
// Settings (environment): PORT (default 3000), PUBLIC_URL (the address tablets use
// when the server is on the internet; on Render, RENDER_EXTERNAL_URL is used).

import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import QRCode from 'qrcode';
import { Room, MAX_PLAYERS } from './game.js';
import { describe as describeMinigames } from '../minigames/index.js';
import { LIMITS } from '../public/shared/quiz.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const ROOM_TTL_MS = 6 * 3600 * 1000;           // a room nobody uses is forgotten after 6 hours
const MAX_ROOMS = 50;
const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024;      // after resizing in the browser they are ~30–80 KB
const MAX_ROOM_BYTES = 60 * 1024 * 1024;
const TICK_MS = 50;
const IMAGE_TYPES = ['image/webp', 'image/jpeg', 'image/png'];

/** IPv4 addresses of this computer on the local network, Wi-Fi-like ones first. */
export function lanAddresses() {
  const found = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      if (/^(docker|br-|veth|utun|awdl|llw|bridge|vmnet|vboxnet)/i.test(name)) continue;
      found.push(a.address);
    }
  }
  const rank = ip => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : ip.startsWith('172.') ? 2 : 3);
  return [...new Set(found)].sort((a, b) => rank(a) - rank(b));
}

export async function createServer({
  port = Number(process.env.PORT || 3000),
  publicUrl = process.env.PUBLIC_URL ?? process.env.RENDER_EXTERNAL_URL ?? '',
  quiet = false
} = {}) {
  publicUrl = String(publicUrl || '').replace(/\/+$/, '');
  const rooms = new Map();          // pin → Room
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  const server = http.createServer(app);
  const io = new Server(server, { maxHttpBufferSize: 1e6, pingInterval: 10000, pingTimeout: 15000 });

  // The addresses tablets can use to reach this server.
  const joinBases = () => {
    if (publicUrl) return [publicUrl];
    const p = server.address().port;
    const ips = lanAddresses();
    return ips.length ? ips.map(ip => `http://${ip}:${p}`) : [`http://localhost:${p}`];
  };
  async function joinInfo(room) {
    const bases = joinBases();
    const base = bases.includes(room.joinBase) ? room.joinBase : bases[0];
    const url = `${base}/play?pin=${room.pin}`;
    const qr = await QRCode.toString(url, { type: 'svg', margin: 1, color: { dark: '#1F2F5C', light: '#FFFFFF' } });
    return { url, base, bases, short: `${base.replace(/^https?:\/\//, '')}/play`, qr, hosted: !!publicUrl };
  }

  // ---- pages and files ----------------------------------------------------
  const page = name => (req, res) => res.sendFile(path.join(PUBLIC, name, 'index.html'), { headers: { 'cache-control': 'no-cache' } });
  app.get('/', (req, res) => res.redirect('/host'));
  app.get(['/host', '/host/'], page('host'));
  app.get(['/screen', '/screen/'], page('screen'));
  app.get(['/prompt', '/prompt/'], page('prompt'));     // the prompt maker: write a quiz with an AI
  app.get(['/play', '/play/', '/join'], (req, res, next) => (req.path === '/join' ? res.redirect('/play' + (req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '')) : page('play')(req, res, next)));
  app.get('/health', (req, res) => res.type('text').send('ok'));
  app.use(express.static(PUBLIC, { index: false, setHeaders: res => res.setHeader('cache-control', 'no-cache') }));
  // The sample quiz (read-only), for the "Try the sample quiz" button.
  app.use('/quizzes', express.static(path.join(ROOT, 'quizzes'), { index: false }));

  app.get('/api/info', (req, res) => {
    res.set('cache-control', 'no-store').json({ hosted: !!publicUrl, bases: joinBases(), minigames: describeMinigames(), limits: LIMITS, maxPlayers: MAX_PLAYERS });
  });

  // Pictures: the host page resizes them and POSTs them one by one (raw body).
  app.post('/api/rooms/:pin/images', express.raw({ type: () => true, limit: MAX_IMAGE_BYTES }), (req, res) => {
    const room = rooms.get(req.params.pin);
    if (!room || req.get('x-host-key') !== room.key) return res.status(403).json({ error: 'Not your room. Reload the page.' });
    if (!['lobby', 'end'].includes(room.phase)) return res.status(409).json({ error: 'Stop the game before loading pictures.' });
    const name = decodeURIComponent(req.get('x-file-name') || '').slice(0, 200);
    const type = (req.get('content-type') || '').split(';')[0];
    if (!name || !IMAGE_TYPES.includes(type) || !Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'Not a picture.' });
    if (room.images.size >= LIMITS.maxImages) return res.status(413).json({ error: `Too many pictures (max ${LIMITS.maxImages}).` });
    let total = 0;
    for (const img of room.images.values()) total += img.buf.length;
    if (total + req.body.length > MAX_ROOM_BYTES) return res.status(413).json({ error: 'The pictures are too big in total.' });
    const img = room.addImage(name, Buffer.from(req.body), type);
    room.seen = Date.now();
    res.json({ key: img.key, id: img.id });
  });
  app.delete('/api/rooms/:pin/images', (req, res) => {
    const room = rooms.get(req.params.pin);
    if (!room || req.get('x-host-key') !== room.key) return res.status(403).json({ error: 'Not your room.' });
    if (!['lobby', 'end'].includes(room.phase)) return res.status(409).json({ error: 'Stop the game first.' });
    room.clearImages();
    res.json({ ok: true });
  });
  app.get('/img/:pin/:id', (req, res) => {
    const img = rooms.get(req.params.pin)?.imageById.get(req.params.id);
    if (!img) return res.status(404).end();
    res.set({ 'content-type': img.type, 'cache-control': 'public, max-age=86400, immutable' }).send(img.buf);
  });

  app.use((req, res) => res.status(404).type('text').send('Not found'));

  // ---- rooms --------------------------------------------------------------
  function newPin() {
    for (let i = 0; i < 2000; i++) {
      const pin = String(crypto.randomInt(1000, 10000));
      if (!rooms.has(pin)) return pin;
    }
    throw new Error('No free PIN.');
  }

  function openRoom(pin, key) {
    if (rooms.size >= MAX_ROOMS) {
      // Forget the room nobody has used for the longest time.
      const oldest = [...rooms.values()].sort((a, b) => a.seen - b.seen)[0];
      closeRoom(oldest);
    }
    const room = new Room({ pin, key });
    room.lastSent = { state: '', players: new Map() };
    room.listeners.fx = fx => io.to(`r${room.pin}`).emit('fx', fx);
    rooms.set(pin, room);
    return room;
  }
  function closeRoom(room) {
    io.to(`r${room.pin}`).emit('closed');
    io.in(`r${room.pin}`).disconnectSockets(true);
    rooms.delete(room.pin);
  }

  // Send what changed: the full state to host and screens, each tablet its own view.
  function flush(room, force = false) {
    if (!force && room.flushed === room.version) return;
    room.flushed = room.version;
    const state = room.publicState();
    io.to(`h${room.pin}`).to(`s${room.pin}`).emit('state', state);
    for (const p of room.players.values()) {
      if (!p.socket) continue;
      const me = room.playerState(p.id);
      const { timeLeft, game, ...rest } = me;
      const sig = JSON.stringify({ ...rest, race: rest.race && { ...rest.race, left: 0 }, event: rest.event && { ...rest.event, left: 0 } }) + (game ? game.up : '');
      if (!force && room.lastSent.players.get(p.id) === sig) continue;
      room.lastSent.players.set(p.id, sig);
      io.to(p.socket).emit('me', me);
    }
  }

  let last = performance.now(), frame = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    const dt = Math.min(200, now - last);
    last = now;
    frame++;
    for (const room of rooms.values()) {
      room.tick(dt);
      flush(room);
      const watched = io.sockets.adapter.rooms.get(`s${room.pin}`)?.size;
      if (watched && frame % 3 === 0) io.to(`s${room.pin}`).volatile.emit('arena', room.mg.snapshot());
      if (room.phase === 'event' && frame % 2 === 0) {
        for (const p of room.players.values()) if (p.socket) io.to(p.socket).volatile.emit('view', room.mg.playerView(p.id));
      }
    }
    if (frame % 600 === 0) {          // every 30 s: forget rooms nobody uses
      const t = Date.now();
      for (const room of [...rooms.values()]) {
        const busy = io.sockets.adapter.rooms.get(`r${room.pin}`)?.size;
        if (busy) room.seen = t;
        else if (t - room.seen > ROOM_TTL_MS) closeRoom(room);
      }
    }
  }, TICK_MS);

  // ---- sockets ------------------------------------------------------------
  io.on('connection', socket => {
    let role = null, room = null, player = null;
    const ack = cb => (typeof cb === 'function' ? cb : () => {});
    const isHost = () => role === 'host' && room && rooms.get(room.pin) === room;

    socket.on('host:hello', async (m = {}, cb) => {
      cb = ack(cb);
      const pin = String(m.pin || ''), key = String(m.key || '');
      let r = rooms.get(pin);
      if (r && r.key !== key) r = null;
      // After a server restart (Render sleeps), the laptop gets its old PIN back if it's free.
      if (!r && /^\d{4}$/.test(pin) && /^[a-f0-9]{32}$/.test(key) && !rooms.has(pin)) r = openRoom(pin, key);
      if (!r) r = openRoom(newPin());
      if (r.hostSocket && r.hostSocket !== socket.id) io.to(r.hostSocket).emit('replaced');
      r.hostSocket = socket.id;
      role = 'host'; room = r;
      socket.join([`h${r.pin}`, `r${r.pin}`]);
      r.seen = Date.now();
      cb({ pin: r.pin, key: r.key, join: await joinInfo(r), state: r.publicState(), report: r.report && strip(r.report) });
    });

    socket.on('host:join-base', async (m = {}, cb) => {
      if (!isHost()) return;
      room.joinBase = String(m.base || '');
      const join = await joinInfo(room);
      ack(cb)(join);
      io.to(`s${room.pin}`).emit('join', join);
    });

    socket.on('host:quiz', (m = {}, cb) => {
      if (!isHost()) return ack(cb)({ ok: false, errors: ['Reload the page.'] });
      const report = room.loadQuiz(m.json);
      ack(cb)(strip(report));
    });
    socket.on('host:clear-quiz', () => { if (isHost() && ['lobby', 'end'].includes(room.phase)) room.clearQuiz(); });
    socket.on('host:settings', (m = {}) => { if (isHost()) room.setSettings(m); });
    socket.on('host:start', (m, cb) => { if (isHost()) ack(cb)(room.start()); });
    socket.on('host:again', (m, cb) => { if (isHost()) { room.toLobby(); ack(cb)(room.start()); } });
    socket.on('host:next', () => { if (isHost()) room.next(); });
    socket.on('host:skip', () => { if (isHost()) room.skip(); });
    socket.on('host:pause', () => { if (isHost()) room.pause(); });
    socket.on('host:resume', () => { if (isHost()) room.resume(); });
    socket.on('host:speed', (m = {}) => { if (isHost()) room.changeSpeed(Number(m.dir)); });
    socket.on('host:stop', () => { if (isHost()) room.toLobby(); });
    socket.on('host:kick', (m = {}) => {
      if (!isHost()) return;
      const p = room.kick(String(m.id));
      if (p?.socket) { io.to(p.socket).emit('kicked'); io.in(p.socket).socketsLeave([`r${room.pin}`, `p${room.pin}`]); }
    });

    socket.on('screen:watch', async (m = {}, cb) => {
      cb = ack(cb);
      const r = rooms.get(String(m.pin || ''));
      if (!r) return cb({ error: 'No game with that PIN. Open the screen from the teacher page.' });
      role = 'screen'; room = r;
      socket.join([`s${r.pin}`, `r${r.pin}`]);
      cb({ ok: true, join: await joinInfo(r), state: r.publicState(), minigames: describeMinigames() });
    });

    // The projector page opened from /host carries the teacher's key: it can use the main controls.
    socket.on('screen:control', (m = {}) => {
      const r = rooms.get(String(m.pin || ''));
      if (!r || String(m.key || '') !== r.key) return;
      const act = String(m.action);
      if (act === 'again') { r.toLobby(); r.start(); }
      else if (['pause', 'resume', 'next', 'skip'].includes(act)) r[act]();
      else if (act === 'faster' || act === 'slower') r.changeSpeed(act === 'faster' ? 1 : -1);
    });

    function attach(r, p) {
      role = 'player'; room = r; player = p;
      if (p.socket && p.socket !== socket.id) io.to(p.socket).emit('replaced');
      p.socket = socket.id;
      socket.join([`r${r.pin}`, `p${r.pin}`]);
      r.setConnected(p.id, true);
      r.lastSent.players.delete(p.id);
      r.seen = Date.now();
    }

    socket.on('player:join', (m = {}, cb) => {
      cb = ack(cb);
      if (role === 'player' && room.players.get(player.id) === player) return cb({ error: 'already', text: 'Already in a game.' });
      if (role === 'host' || role === 'screen') return cb({ error: 'already', text: 'This page is not a tablet page.' });
      const r = rooms.get(String(m.pin || '').trim());
      if (!r) return cb({ error: 'pin', text: 'No game with that number. Check the big screen!' });
      const out = r.addPlayer({ name: m.name, avatar: m.avatar });
      if (out.error) return cb(out);
      attach(r, out.player);
      cb({ ok: true, pin: r.pin, token: out.player.token, id: out.player.id, me: r.playerState(out.player.id) });
      flush(r, false);
    });

    socket.on('player:resume', (m = {}, cb) => {
      cb = ack(cb);
      const r = rooms.get(String(m.pin || ''));
      if (!r) return cb({ error: 'gone' });
      if (r.banned.has(String(m.token))) return cb({ error: 'kicked' });
      const p = r.playerByToken(String(m.token || ''));
      if (!p) return cb({ error: 'gone' });
      attach(r, p);
      cb({ ok: true, pin: r.pin, id: p.id, me: r.playerState(p.id) });
    });

    socket.on('player:taken', (m = {}, cb) => {
      const r = rooms.get(String(m.pin || '').trim());
      ack(cb)(r ? { ok: true, taken: [...r.takenAvatars()] } : { error: 'pin', text: 'No game with that number. Check the big screen!' });
    });

    socket.on('player:ready', () => { if (role === 'player' && room.players.get(player.id) === player) room.markReady(player.id); });
    socket.on('player:answer', (m = {}, cb) => {
      if (role !== 'player' || room.players.get(player.id) !== player) return ack(cb)({ ok: false });
      ack(cb)({ ok: room.answer(player.id, Number(m.qi), Number(m.choice)) });
    });
    // Race: a boost, for me ({give: false}) or for the friend closest to the robot ({give: true}).
    socket.on('player:boost', (m = {}, cb) => {
      if (role !== 'player' || room.players.get(player.id) !== player) return ack(cb)({ ok: false });
      ack(cb)(room.useBoost(player.id, !!m.give));
    });
    socket.on('player:move', (m = {}) => { if (role === 'player' && room.players.get(player.id) === player) room.mg.onInput(player.id, m); });
    socket.on('player:leave', () => {
      if (role !== 'player') return;
      room.kick(player.id);
      role = null; player = null;
    });

    socket.on('disconnect', () => {
      if (role === 'player' && player && player.socket === socket.id) {
        player.socket = null;
        room.setConnected(player.id, false);
      }
      if (role === 'host' && room && room.hostSocket === socket.id) room.hostSocket = null;
    });
  });

  // The report without the cleaned quiz (the host has the JSON already).
  function strip(report) { const { quiz, images, imageKeys, ...rest } = report; return { ...rest, title: quiz?.title, count: quiz?.questions?.length || 0 }; }

  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, resolve); });

  if (!quiet) {
    const p = server.address().port;
    console.log('\n  BEAT THE TEACHER – ROBOT RUN\n');
    if (publicUrl) console.log(`  Online at:  ${publicUrl}/host`);
    else {
      console.log(`  Teacher page (open on this laptop):  http://localhost:${p}/host`);
      const ips = lanAddresses();
      if (ips.length) console.log(`  Tablets join at:                     http://${ips[0]}:${p}/play   (same Wi-Fi)`);
      else console.log('  No network found: tablets can\'t join. Connect this computer to Wi-Fi.');
    }
    console.log('\n  Press Ctrl+C to stop.\n');
  }

  return {
    port: server.address().port, rooms, io,
    close: () => new Promise(r => { clearInterval(timer); io.close(); server.close(() => r()); })
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  createServer().catch(e => {
    if (e.code === 'EADDRINUSE') console.error(`\nPort ${process.env.PORT || 3000} is already in use. Close the other copy, or run:  PORT=3001 npm start\n`);
    else console.error(e);
    process.exit(1);
  });
}
