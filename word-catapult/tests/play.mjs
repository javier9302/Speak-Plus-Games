// Plays a whole game with a fake teacher and fake tablets over real WebSockets.
//   npm test
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startServer } from '../server/index.js';
import { simulate } from '../public/shared/physics.js';
import { setWord, pressLetter } from '../server/round.js';

const app = await startServer({ port: 0, quiet: true, gameOptions: { shotPauseMs: 20 } });
const URL = `ws://localhost:${app.port}/ws`;
let passed = 0;
const ok = (name) => {
  passed++;
  console.log('  ✓', name);
};

/** A fake browser: keeps every message and can wait for one. */
class Client {
  constructor() {
    this.msgs = [];
    this.waiters = [];
  }
  open() {
    return new Promise((resolve) => {
      this.ws = new WebSocket(URL);
      this.ws.on('open', resolve);
      this.ws.on('message', (d) => {
        const m = JSON.parse(d.toString());
        this.msgs.push(m);
        if (m.t === 'state') this.state = m;
        this.waiters = this.waiters.filter((w) => !w(m));
      });
    });
  }
  send(m) {
    this.ws.send(JSON.stringify(m));
  }
  /** Wait for a message that matches (also looks at the last state already received). */
  wait(pred, label = 'message') {
    if (this.state && pred(this.state)) return Promise.resolve(this.state);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for ' + label)), 4000);
      this.waiters.push((m) => {
        if (!pred(m)) return false;
        clearTimeout(timer);
        resolve(m);
        return true;
      });
    });
  }
  next(pred, label) {
    // Only messages that arrive from now on.
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for ' + label)), 4000);
      this.waiters.push((m) => {
        if (!pred(m)) return false;
        clearTimeout(timer);
        resolve(m);
        return true;
      });
    });
  }
  close() {
    this.ws.close();
  }
}

async function teacher() {
  const c = new Client();
  await c.open();
  c.send({ t: 'hello', role: 'teacher' });
  await c.wait((m) => m.t === 'state', 'teacher state');
  return c;
}

async function kid(name) {
  const c = new Client();
  await c.open();
  c.send({ t: 'hello', role: 'student', token: null });
  await c.next((m) => m.t === 'needName', 'needName');
  c.send({ t: 'join', name });
  const w = await c.next((m) => m.t === 'welcome', 'welcome');
  c.token = w.token;
  c.id = w.id;
  await c.wait((m) => m.t === 'state' && m.you, 'kid state');
  return c;
}

async function type(c, letters) {
  for (const ch of letters) {
    c.send({ t: 'letter', ch });
    await c.next((m) => m.t === 'letter', 'letter result');
  }
}

/** Find an aim that hits the enemy castle (any zone) / that misses. */
function findAim(side, wantHit) {
  for (let angle = 20; angle <= 70; angle += 1) {
    for (let power = 0.3; power <= 1; power += 0.01) {
      const s = simulate(side, angle, power);
      if (Boolean(s.hit) === wantHit && (!wantHit || s.hit.zone === 'tower')) return { angle, power };
    }
  }
  throw new Error('no aim found');
}

try {
  console.log('Word Catapult — game test');
  const T = await teacher();
  const aiko = await kid('Aiko');
  const ben = await kid('Ben');
  const chika = await kid('Chika');
  const kenji = await kid('Kenji');
  await T.wait((m) => m.players?.length === 4, '4 kids');
  ok('4 kids join, teacher sees them');

  // Same name while the first one is online → refused.
  const dup = new Client();
  await dup.open();
  dup.send({ t: 'hello', role: 'student' });
  await dup.next((m) => m.t === 'needName');
  dup.send({ t: 'join', name: 'aiko' });
  const err = await dup.next((m) => m.t === 'error', 'dup error');
  assert.match(err.message, /already/);
  dup.close();
  ok('duplicate name refused');

  // Words
  T.send({ t: 'assign', id: aiko.id, word: 'Play' });
  T.send({ t: 'assign', id: ben.id, word: 'fly' });
  T.send({ t: 'assign', id: chika.id, word: 'ice cream' });
  T.send({ t: 'assign', id: kenji.id, word: 'café' });
  const bad = await T.next((m) => m.t === 'error', 'invalid word');
  assert.match(bad.message, /A–Z/);
  await T.wait((m) => m.players?.find((p) => p.id === chika.id)?.word === 'ice cream', 'words');
  T.send({ t: 'assign', id: aiko.id, word: 'play' }); // correction before the start
  ok('teacher assigns words, invalid word refused');

  // Auto castle life: 25 per kid who has a word (Kenji's word was refused → 3 kids).
  const life = await T.wait((m) => m.castles?.max === 75, 'auto life 75');
  assert.equal(life.settings.castleHp, 'auto');
  ok('castle life on Auto: 25 per kid with a word');

  // Start
  T.send({ t: 'start' });
  await aiko.wait((m) => m.phase === 'round', 'round');
  const aikoView = JSON.stringify(aiko.state);
  assert.ok(!/"play"|"p","l"/.test(aikoView), 'the word must never reach the tablet: ' + aikoView);
  assert.deepEqual(aiko.state.you.slots, [null, null, null, null]);
  await chika.wait((m) => m.phase === 'round');
  assert.deepEqual(chika.state.you.slots, [null, null, null, ' ', null, null, null, null, null]);
  await kenji.wait((m) => m.phase === 'round');
  assert.equal(kenji.state.you.status, 'sitout');
  assert.equal(kenji.state.you.slots, null);
  ok('round starts: tablets get only empty boxes, kid without word sits out');

  // Projector screen: progress only, never the words during the round.
  const screen = new Client();
  await screen.open();
  screen.send({ t: 'hello', role: 'screen' });
  const sc = await screen.wait((m) => m.t === 'state' && m.kids, 'screen state');
  assert.ok(!/"play"|"fly"|ice cream/.test(JSON.stringify(sc)), 'no words on the projector during the round');
  assert.deepEqual(sc.kids.find((k) => k.name === 'Chika').boxes, [0, 0, 0, 2, 0, 0, 0, 0, 0]);
  assert.match(sc.joinUrl || 'http://x', /^http:\/\//);
  ok('projector gets progress boxes, no words');

  // Aiko: one wrong letter, then the word.
  aiko.send({ t: 'letter', ch: 'P' });
  assert.equal((await aiko.next((m) => m.t === 'letter')).ok, true);
  aiko.send({ t: 'letter', ch: 'x' });
  const wrong = await aiko.next((m) => m.t === 'letter');
  assert.deepEqual([wrong.ok, wrong.index], [false, 1]);
  // Default rules: 5 hearts, 1 s freeze after a mistake. Keys while frozen are ignored.
  assert.deepEqual([wrong.lives, wrong.freezeMs], [4, 1000]);
  aiko.send({ t: 'letter', ch: 'l' });
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(aiko.msgs.filter((m) => m.t === 'letter').length, 2, 'key during the freeze is ignored');
  ok('a mistake costs a heart and freezes the keyboard');
  await new Promise((r) => setTimeout(r, 1000));
  await type(aiko, 'lay');
  await aiko.wait((m) => m.you?.status === 'won', 'aiko won');
  ok('letter by letter: right letters stay, wrong ones are erased, word complete = won');

  // Ben: types "f", loses the connection, comes back with his token.
  await type(ben, 'f');
  ben.close();
  await T.wait((m) => m.players?.find((p) => p.id === ben.id)?.connected === false, 'ben offline');
  const ben2 = new Client();
  await ben2.open();
  ben2.send({ t: 'hello', role: 'student', token: ben.token });
  const st = await ben2.wait((m) => m.t === 'state' && m.you, 'ben back');
  assert.equal(st.you.name, 'Ben');
  assert.deepEqual(st.you.slots, ['f', null, null]);
  await type(ben2, 'ly');
  await ben2.wait((m) => m.you?.status === 'won');
  ok('reconnection keeps name and letters');

  // Pause blocks typing
  T.send({ t: 'pause' });
  await chika.wait((m) => m.round?.paused === true, 'paused');
  chika.send({ t: 'letter', ch: 'i' });
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(chika.msgs.filter((m) => m.t === 'letter').length, 0);
  T.send({ t: 'resume' });
  await chika.wait((m) => m.round && !m.round.paused, 'resumed');
  await type(chika, 'ic');
  ok('pause stops typing, resume continues');

  // Time is up for Chika
  app.game.timer.stop();
  app.game.timer.onEnd();
  const res = await T.wait((m) => m.phase === 'results', 'results');
  assert.equal(res.results.teamShots, 2);
  assert.equal(res.results.teacherShots, 1);
  const ch = await chika.wait((m) => m.phase === 'results');
  assert.equal(ch.you.status, 'lost');
  assert.deepEqual(ch.you.slots.slice(0, 2), ['i', 'c'], "kept the right letters");
  ok('time up: 2 throws for the team, 1 for the teacher, letters kept');

  // Log
  const csv = await (await fetch(`http://localhost:${app.port}/teacher/log.csv`)).text();
  assert.match(csv, /Aiko,play,X,1,5,/);
  assert.match(csv, /Chika,ice cream,,0,2,.*,no/);
  assert.ok(!csv.includes('Kenji'), 'kid without word is not in the log');
  ok('CSV record: wrong letters, keys, time, solved');

  // Battle: Aiko (first to finish), teacher, Ben
  T.send({ t: 'openBattle' });
  let s = await aiko.wait((m) => m.phase === 'battle', 'battle');
  assert.equal(s.battle.turn.by, aiko.id);
  ben2.send({ t: 'launch', angle: 45, power: 0.8 }); // not his turn
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(ben2.msgs.filter((m) => m.t === 'shot').length, 0);
  ok('battle opens, only the kid on turn can throw');

  const hp0 = s.castles.teacher;
  aiko.send({ t: 'launch', ...findAim('team', true) });
  const shot = await T.next((m) => m.t === 'shot', 'shot');
  assert.equal(shot.side, 'team');
  assert.equal(shot.hit, 'tower');
  assert.ok(shot.points.length > 10);
  s = await T.wait((m) => m.phase === 'battle' && m.battle.turn?.side === 'teacher' && !m.battle.busy, 'teacher turn');
  assert.equal(s.castles.teacher, hp0 - 10);
  ok('kid throw: server simulates, tower hit = 10 damage');

  T.send({ t: 'launch', ...findAim('teacher', false) });
  await T.next((m) => m.t === 'shot' && m.side === 'teacher');
  s = await T.wait((m) => m.battle?.turn?.by === ben.id && !m.battle.busy, 'ben turn');
  assert.equal(s.castles.team, s.castles.max);
  ben2.send({ t: 'launch', angle: 45, power: 0.2 });
  await T.next((m) => m.t === 'shot' && m.side === 'team');
  s = await T.wait((m) => m.battle?.done, 'battle done');
  ok('turns alternate (kid, teacher, kid) and the battle ends with no throws left');

  // Statistics of this game
  const st1 = s.stats;
  const a = st1.rows.find((r) => r.name === 'Aiko');
  assert.deepEqual([a.words, a.solved, a.wrong, a.throws, a.hits, a.damage, a.accuracy], [1, 1, 1, 1, 1, 10, 80]);
  assert.deepEqual(st1.confusions[0], { pair: 'l→x', count: 1 });
  assert.deepEqual([st1.teacher.throws, st1.teacher.hits], [1, 0]);
  assert.ok(st1.awards.some((w) => w.title === 'Castle Crusher' && w.name === 'Aiko'));
  const sc2 = await screen.wait((m) => m.phase === 'battle' && m.battle?.done, 'screen battle');
  assert.equal(sc2.kids.find((k) => k.name === 'Aiko').word, 'play', 'words are shown after the round');
  const statsCsv = await (await fetch(`http://localhost:${app.port}/teacher/stats.csv`)).text();
  assert.match(statsCsv, /Aiko,1,1,80,/);
  assert.match(statsCsv, /l→x,1/);
  ok('stats: words, accuracy, throws, damage, letter mix-ups, awards, stats CSV');

  T.send({ t: 'nextRound' });
  s = await T.wait((m) => m.phase === 'setup' && m.roundNo === 1, 'next round');
  assert.ok(s.players.every((p) => p.word === ''));
  ok('next round: rows are empty for new words');

  // A castle falls → game over
  T.send({ t: 'reset' });
  T.send({ t: 'settings', castleHp: 10 });
  s = await T.wait((m) => m.castles?.max === 10 && m.phase === 'setup', 'hp 10');
  assert.equal(s.settings.castleHp, 10);
  T.send({ t: 'assign', id: aiko.id, word: 'a' });
  await T.wait((m) => m.players?.find((p) => p.id === aiko.id)?.word === 'a');
  T.send({ t: 'start' });
  await aiko.wait((m) => m.phase === 'round');
  await type(aiko, 'a');
  await T.wait((m) => m.phase === 'results', 'auto end when everyone is done');
  T.send({ t: 'openBattle' });
  await aiko.wait((m) => m.phase === 'battle');
  aiko.send({ t: 'launch', ...findAim('team', true) });
  s = await T.wait((m) => m.phase === 'over', 'over');
  assert.equal(s.winner, 'team');
  assert.equal(s.castles.teacher, 0);
  ok('round ends early when all are done; castle at 0 = game over');
  const end = await aiko.wait((m) => m.phase === 'over' && m.stats, 'stats on tablet');
  assert.equal(end.stats.rows.find((r) => r.name === 'Aiko').solved, 1, 'new game = new stats');
  ok('game over: every screen gets the end-of-game stats');

  T.send({ t: 'settings', tabletSound: false });
  await aiko.wait((m) => m.sound === false, 'tablet sound off');
  ok('teacher can turn tablet sounds off');

  // No hearts left: the word is over and the teacher gets the throw.
  T.send({ t: 'settings', lives: 3, freeze: 0 });
  T.send({ t: 'reset' });
  T.send({ t: 'assign', id: aiko.id, word: 'cat' });
  await T.wait((m) => m.phase === 'setup' && m.settings.lives === 3 && m.players?.find((p) => p.id === aiko.id)?.word === 'cat');
  T.send({ t: 'start' });
  await aiko.wait((m) => m.phase === 'round' && m.you?.lives === 3, 'round with 3 hearts');
  await type(aiko, 'cxyz'); // c right, x y z wrong; no freeze, so all count
  const out = await T.wait((m) => m.phase === 'results', 'out of hearts ends the round');
  assert.equal(out.results.teacherShots, 1);
  assert.equal(out.results.rows[0].outOfLives, true);
  const av = await aiko.wait((m) => m.phase === 'results');
  assert.deepEqual([av.you.status, av.you.outOfLives, av.you.lives], ['lost', true, 0]);
  ok('no hearts left = word lost, teacher gets the throw');

  // The freeze grows with each mistake in a row, up to 6 s; a right letter resets it.
  const fake = { status: 'playing' };
  setWord(fake, 'dog', 0);
  fake.status = 'playing';
  const r1 = pressLetter(fake, 'x', 2, 0);
  const r2 = pressLetter(fake, 'y', 2, 2000);
  const r3 = pressLetter(fake, 'z', 2, 6000);
  assert.deepEqual([r1.freezeMs, r2.freezeMs, r3.freezeMs], [2000, 4000, 6000]);
  assert.equal(pressLetter(fake, 'd', 2, 7000), null, 'still frozen');
  assert.equal(pressLetter(fake, 'd', 2, 12000).ok, true);
  assert.equal(pressLetter(fake, 'q', 2, 12000).freezeMs, 2000);
  assert.equal(fake.lives, null, 'hearts off');
  ok('freeze grows with mistakes in a row, hearts can be off');
  T.send({ t: 'settings', lives: 5, freeze: 1 });

  // Remove a kid
  T.send({ t: 'remove', id: kenji.id });
  await kenji.next((m) => m.t === 'needName', 'kenji removed');
  ok('teacher can remove a kid');

  // Online mode (Render): teacher PIN and public address.
  const online = await startServer({ port: 0, quiet: true, teacherPin: '4321', publicUrl: 'https://wc.example.com/' });
  try {
    const base = `http://localhost:${online.port}`;
    const t2 = new Client();
    await new Promise((resolve) => {
      t2.ws = new WebSocket(`ws://localhost:${online.port}/ws`);
      t2.ws.on('open', resolve);
      t2.ws.on('message', (d) => {
        const m = JSON.parse(d.toString());
        t2.msgs.push(m);
        if (m.t === 'state') t2.state = m;
        t2.waiters = t2.waiters.filter((w) => !w(m));
      });
    });
    t2.send({ t: 'hello', role: 'teacher' });
    assert.equal((await t2.next((m) => m.t === 'needPin', 'pin asked')).wrong, false);
    t2.send({ t: 'hello', role: 'teacher', pin: '1111' });
    assert.equal((await t2.next((m) => m.t === 'needPin', 'wrong pin')).wrong, true);
    t2.send({ t: 'start' }); // not a teacher yet: ignored
    t2.send({ t: 'hello', role: 'teacher', pin: '4321' });
    const st2 = await t2.next((m) => m.t === 'state', 'teacher state with pin');
    assert.equal(st2.joinUrl, 'https://wc.example.com');
    assert.equal(st2.phase, 'setup');
    assert.equal((await fetch(`${base}/teacher/log.csv`)).status, 403);
    assert.equal((await fetch(`${base}/teacher/stats.csv?pin=0000`)).status, 403);
    assert.equal((await fetch(`${base}/teacher/log.csv?pin=4321`)).status, 200);
    assert.equal(await (await fetch(`${base}/health`)).text(), 'ok');
    t2.close();
    ok('online: teacher PIN for the panel and the CSV files, public address in the QR, /health');
  } finally {
    await online.close();
  }

  console.log(`\nAll ${passed} checks passed.`);
} catch (e) {
  console.error('\n✗ FAILED:', e.message);
  console.error(e.stack);
  process.exitCode = 1;
} finally {
  await app.close();
  process.exit(process.exitCode || 0);
}
