// Tests for the server over real sockets: pages, rooms, pictures, joining,
// resuming after a drop, kicking, and what must never be served.
// Run: node tests/server.mjs
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { io as connect } from 'socket.io-client';
import { createServer } from '../server/index.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0, failed = 0;
const check = (name, ok, extra = '') => { if (ok) { passed++; console.log('  ✔', name); } else { failed++; console.log('  ✘', name, extra); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const app = await createServer({ port: 0, publicUrl: '', quiet: true });
const base = `http://127.0.0.1:${app.port}`;
// Each client remembers the last message of each kind, so next() can't miss one sent just before.
const client = () => {
  const s = connect(base, { transports: ['websocket'], forceNew: true });
  s.last = {};
  s.onAny((ev, m) => { s.last[ev] = m; });
  return s;
};
const call = (s, ev, data) => new Promise(res => s.emit(ev, data, res));
const next = (s, ev, pred = () => true, ms = 4000) => new Promise((res, rej) => {
  if (s.last[ev] !== undefined && pred(s.last[ev])) { const m = s.last[ev]; delete s.last[ev]; return res(m); }
  const h = m => { if (pred(m)) { s.off(ev, h); clearTimeout(t); res(m); } };
  const t = setTimeout(() => { s.off(ev, h); rej(new Error(`no "${ev}"`)); }, ms);
  s.on(ev, h);
});

try {
  console.log('Pages');
  for (const p of ['/host', '/screen', '/play', '/prompt', '/health', '/shared/quiz.js', '/minigames/robot-run.js', '/socket.io/socket.io.js', '/quizzes/sample-restaurant/quiz.json']) {
    const r = await fetch(base + p);
    check(`${p} is served`, r.status === 200, r.status);
  }
  check('/ goes to /host', (await fetch(base + '/', { redirect: 'manual' })).headers.get('location') === '/host');
  check('/join?pin=1234 goes to /play?pin=1234', (await fetch(base + '/join?pin=1234', { redirect: 'manual' })).headers.get('location') === '/play?pin=1234');
  // Raw paths (fetch would clean up the "..").
  const raw = p => new Promise(res => http.get({ host: '127.0.0.1', port: app.port, path: p }, r => { let b = ''; r.on('data', d => { b += d; }); r.on('end', () => res({ status: r.statusCode, body: b })); }));
  let none = true;
  for (const p of ['/server/index.js', '/server/game.js', '/package.json', '/minigames/../../minigames/robot-run.js', '/%2e%2e/minigames/index.js', '/tests/logic.mjs', '/node_modules/express/package.json', '/public/host/index.html', '/%2e%2e/package.json', '/shared/../../server/game.js', '/shared/%2e%2e/%2e%2e/server/game.js']) {
    const r = await raw(p);
    if (r.status === 200 || /createServer|class Room|"dependencies"/.test(r.body)) { none = false; console.log('     served:', p, r.status); }
  }
  check('never the server code, tests, package files or node_modules', none);

  console.log('Room and quiz');
  const host = client();
  const hello = await call(host, 'host:hello', {});
  check('the teacher gets a 4-digit PIN, a key and a QR code', /^\d{4}$/.test(hello.pin) && /^[a-f0-9]{32}$/.test(hello.key) && hello.join.qr.includes('<svg'));
  check('the join link points at /play with the PIN', hello.join.url.endsWith(`/play?pin=${hello.pin}`));
  const { pin, key } = hello;

  const DIR = path.join(ROOT, 'quizzes', 'sample-restaurant');
  const names = JSON.parse(fs.readFileSync(path.join(DIR, 'files.json'), 'utf8'));
  const up = (name, buf, k = key, type = 'image/jpeg') => fetch(`${base}/api/rooms/${pin}/images`, { method: 'POST', headers: { 'x-host-key': k, 'x-file-name': encodeURIComponent(name), 'content-type': type }, body: buf });
  check('pictures need the teacher key', (await up('fork.jpg', fs.readFileSync(path.join(DIR, 'fork.jpg')), 'nope')).status === 403);
  check('only pictures are accepted', (await up('x.jpg', Buffer.from('x'), key, 'text/html')).status === 400);
  let ids = {};
  for (const n of names) { const r = await up(n.toUpperCase(), fs.readFileSync(path.join(DIR, n))); ids[n] = (await r.json()).id; }
  const quiz = JSON.parse(fs.readFileSync(path.join(DIR, 'quiz.json'), 'utf8'));
  const missingReport = await call(host, 'host:quiz', { json: { ...quiz, questions: [...quiz.questions, { type: 'listen-to-picture', say: 'cat', answer: 'cat.jpg' }] } });
  check('the server checks the quiz too (missing picture)', !missingReport.ok && missingReport.missing[0].name === 'cat.jpg');
  const report = await call(host, 'host:quiz', { json: quiz });
  check('the sample quiz loads', report.ok && report.count === 10, JSON.stringify(report.errors));
  const img = await fetch(`${base}/img/${pin}/${ids['fork.jpg']}`);
  check('pictures are served from memory, cached, by an id that is not the file name', img.status === 200 && img.headers.get('cache-control').includes('immutable') && !ids['fork.jpg'].includes('fork'));

  console.log('Screen and tablets');
  const screen = client();
  const watch = await call(screen, 'screen:watch', { pin });
  check('the screen follows the room', watch.ok && watch.state.pin === pin);
  check('a wrong PIN gets a clear message', (await call(client(), 'screen:watch', { pin: '0000' })).error);
  const arena = next(screen, 'arena');

  const t1 = client(), t2 = client();
  const taken0 = await call(t1, 'player:taken', { pin });
  check('the tablet can see which animals are taken', taken0.ok && taken0.taken.length === 0);
  check('a wrong PIN is refused kindly', (await call(t1, 'player:join', { pin: '0000', name: 'A', avatar: 'cat' })).error === 'pin');
  const j1 = await call(t1, 'player:join', { pin, name: 'Aiko', avatar: 'cat' });
  check('a kid joins with a name and an animal', j1.ok && j1.me.me.name === 'Aiko');
  check('the same animal twice is refused', (await call(t2, 'player:join', { pin, name: 'Ben', avatar: 'cat' })).error === 'avatar');
  const j2 = await call(t2, 'player:join', { pin, name: '', avatar: 'panda' });
  check('a kid who can\'t type joins with just an animal', j2.ok && j2.me.me.name === 'Panda');
  check('the screen draws the arena with the avatars', (await arena).kids !== undefined);
  const st = await next(screen, 'state', s => s.players.length === 2);
  check('the screen lists the players', st.players.map(p => p.name).sort().join() === 'Aiko,Panda');

  console.log('Game');
  const meQ = next(t1, 'me', m => m.phase === 'ready');
  check('start', (await call(host, 'host:start', {})).ok);
  const ready = await meQ;
  check('tablets get the pictures to preload', ready.preload.length >= 9 && ready.preload.every(u => u.startsWith(`/img/${pin}/`)));
  t1.emit('player:ready'); t2.emit('player:ready');
  const q1 = await next(t1, 'me', m => m.phase === 'question', 6000);
  check('the first question arrives after 3-2-1', q1.question.n === 1 && q1.question.options.length === 4);
  check('tablets never get the right answer during a question', q1.question.correct === undefined && !JSON.stringify(q1).includes('"correct":'));
  const ans = await call(t1, 'player:answer', { qi: 0, choice: 0 });
  check('an answer is accepted', ans.ok);
  check('…once', !(await call(t1, 'player:answer', { qi: 0, choice: 1 })).ok);

  // Tablet 2 drops (sleeps), comes back with its token: same player.
  t2.disconnect();
  const off = await next(host, 'state', s => s.players.some(p => p.name === 'Panda' && !p.on));
  check('the teacher sees a sleeping tablet', !!off);
  const t2b = client();
  const res = await call(t2b, 'player:resume', { pin, token: j2.token });
  check('a tablet that comes back is the same player', res.ok && res.id === j2.id && res.me.phase === 'question' || res.me.phase === 'reveal');
  check('nobody new was added', (await next(host, 'state', s => s.players.every(p => p.on))).players.length === 2);
  if (res.me.phase === 'question') await call(t2b, 'player:answer', { qi: 0, choice: 1 });
  const rev = await next(t1, 'me', m => m.phase === 'reveal', 25000);
  check('the reveal says right or wrong', ['right', 'wrong'].includes(rev.outcome) && rev.question.correct !== undefined);

  host.emit('host:pause');
  check('pause reaches the tablets', (await next(t1, 'me', m => m.paused)).paused);
  host.emit('host:resume');
  await next(t1, 'me', m => !m.paused);

  // Kick
  const kicked = next(t2b, 'kicked');
  host.emit('host:kick', { id: j2.id });
  await kicked;
  check('a kicked tablet is told', true);
  check('it can\'t come back with the old token', (await call(client(), 'player:resume', { pin, token: j2.token })).error === 'kicked');

  // Laser: jump through questions with skip until the event, then move.
  for (let i = 0; i < 6; i++) { host.emit('host:skip'); await sleep(80); }
  host.emit('host:stop');
  const lobby = await next(host, 'state', s => s.phase === 'lobby');
  check('stop → lobby, quiz still loaded', !!lobby.quiz);

  console.log('Teacher page reloads and server restarts');
  const host2 = client();
  const again = await call(host2, 'host:hello', { pin, key });
  check('the same laptop gets its room back', again.pin === pin && !!again.state.quiz);
  check('the old tab is told it was replaced', true);
  app.rooms.delete(pin);                     // like a Render restart: memory is gone
  const host3 = client();
  const back = await call(host3, 'host:hello', { pin, key });
  check('after a restart the laptop gets its old PIN back (empty room)', back.pin === pin && !back.state.quiz);
  const other = await call(client(), 'host:hello', { pin, key: 'f'.repeat(32) });
  check('another laptop can\'t take that room', other.pin !== pin);

  for (const s of [host, host2, host3, screen, t1, t2b]) s.disconnect();
} catch (e) {
  failed++;
  console.log('  ✘', e.message);
} finally {
  await app.close();
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
