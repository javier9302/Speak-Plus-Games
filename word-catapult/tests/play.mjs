// Plays a whole game with a fake teacher and fake tablets over real WebSockets.
//   npm test
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startServer } from '../server/index.js';
import { simulate, ROCKS, ZONES, damageFor } from '../public/shared/physics.js';
import { waitFor, tierFor } from '../server/round.js';

const app = await startServer({ port: 0, quiet: true, gameOptions: { shotPauseMs: 20, botTickMs: 15 } });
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
  wait(pred, label = 'message', ms = 4000) {
    if (this.state && pred(this.state)) return Promise.resolve(this.state);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for ' + label)), ms);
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

/** Type letters into the boxes (no Send). Waits until the server has them. */
async function type(c, letters) {
  c.seq = c.seq || 0;
  for (const ch of letters) c.send({ t: 'type', ch, seq: ++c.seq });
  const want = c.seq;
  await c.wait((m) => m.t === 'state' && m.you?.seq >= want, 'typed');
}

/** Type letters, press Send, return the server's check. */
async function spell(c, letters) {
  await type(c, letters);
  const res = c.next((m) => m.t === 'checked', 'checked');
  c.send({ t: 'send', seq: ++c.seq });
  return res;
}

/** Find an aim that hits this zone of the enemy castle (false = a clean miss), for a rock radius. */
function findAim(side, zone, r = ROCKS.silver.r) {
  for (let angle = 15; angle <= 80; angle += 0.5) {
    for (let power = 0.3; power <= 1; power += 0.005) {
      const s = simulate(side, angle, power, undefined, r);
      if (zone === false ? !s.hit : s.hit?.zone === zone) return { angle, power };
    }
  }
  throw new Error('no aim found for ' + zone);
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

  // Aiko: types the whole word with one mistake, sends, then fixes it.
  const first = await spell(aiko, 'pxay');
  assert.equal(first.ok, false);
  assert.deepEqual(first.wrong, [{ i: 1, ch: 'x' }]);
  assert.equal(first.waitMs, 1000, 'default wait after the first wrong send: 1 s');
  let av = await aiko.wait((m) => m.you?.sends === 1, 'after send');
  assert.deepEqual(av.you.slots, ['p', null, 'a', 'y'], 'right letters stay, the wrong one is emptied');
  assert.equal(av.you.cursor, 1, 'cursor on the first empty box');
  ok('Send checks the whole word: right letters lock, wrong ones are emptied');
  aiko.send({ t: 'type', ch: 'l', seq: ++aiko.seq });
  av = await aiko.next((m) => m.t === 'state', 'ignored key');
  assert.equal(av.you.typed[1], null, 'keys are ignored while the keyboard waits');
  await new Promise((r) => setTimeout(r, 1000));
  const second = await spell(aiko, 'l');
  assert.equal(second.ok, true);
  assert.deepEqual([second.tier, second.fast], ['silver', false]);
  await aiko.wait((m) => m.you?.status === 'won' && m.you.tier === 'silver', 'aiko won');
  ok('wait after a wrong send, then right on the 2nd send = Silver');

  // Ben: types "f", loses the connection, comes back with his token.
  await type(ben, 'f');
  ben.close();
  await T.wait((m) => m.players?.find((p) => p.id === ben.id)?.connected === false, 'ben offline');
  const ben2 = new Client();
  await ben2.open();
  ben2.send({ t: 'hello', role: 'student', token: ben.token });
  const st = await ben2.wait((m) => m.t === 'state' && m.you, 'ben back');
  assert.equal(st.you.name, 'Ben');
  assert.deepEqual(st.you.typed, ['f', null, null], 'typed letters survive a reload');
  assert.equal(st.you.cursor, 1);
  ben2.seq = st.you.seq;
  const benRes = await spell(ben2, 'ly');
  assert.deepEqual([benRes.ok, benRes.tier, benRes.fast], [true, 'gold', true]);
  ok('reconnection keeps name and typed letters; right first time and quick = Gold ⚡ Fast');

  // Erase and tap on a box
  await type(chika, 'iz');
  chika.send({ t: 'erase', seq: ++chika.seq });
  let cv = await chika.wait((m) => m.you?.seq === chika.seq, 'erased');
  assert.deepEqual(cv.you.typed.slice(0, 2), ['i', null]);
  chika.send({ t: 'select', i: 0, seq: ++chika.seq });
  cv = await chika.wait((m) => m.you?.seq === chika.seq && m.you.cursor === 0, 'selected');
  chika.send({ t: 'send', seq: ++chika.seq }); // not full: nothing happens
  cv = await chika.next((m) => m.t === 'state', 'not full');
  assert.equal(cv.you.sends, 0, 'Send needs every box');
  ok('⌫ clears a box, a tap moves the cursor, Send needs every box');

  // Pause blocks typing
  T.send({ t: 'pause' });
  await chika.wait((m) => m.round?.paused === true, 'paused');
  chika.send({ t: 'type', ch: 'q', seq: ++chika.seq });
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(app.game.players.get(chika.id).typed[0], 'i');
  T.send({ t: 'resume' });
  await chika.wait((m) => m.round && !m.round.paused, 'resumed');
  ok('pause stops typing, resume continues');

  // Chika: one wrong letter, then time is up.
  chika.send({ t: 'select', i: 1, seq: ++chika.seq });
  const chk = await spell(chika, 'cxcream');
  assert.deepEqual(chk.wrong, [{ i: 2, ch: 'x' }]);
  app.game.timer.stop();
  app.game.timer.onEnd();
  const res = await T.wait((m) => m.phase === 'results', 'results');
  assert.equal(res.results.teamShots, 2);
  assert.equal(res.results.teacherShots, 1);
  assert.deepEqual(res.results.rows.map((r) => r.tier), ['silver', 'gold', null]);
  const ch = await chika.wait((m) => m.phase === 'results');
  assert.equal(ch.you.status, 'lost');
  assert.deepEqual(ch.you.slots, ['i', 'c', null, ' ', 'c', 'r', 'e', 'a', 'm'], 'kept the right letters');
  ok('time up: 2 throws for the team, 1 for the teacher, letters kept, medals in the results');

  // Log
  const csv = await (await fetch(`http://localhost:${app.port}/teacher/log.csv`)).text();
  assert.match(csv, /Aiko,play,2,\(1\) pos 2: L→X,1,5,[\d.]+,Silver,no,yes/);
  assert.match(csv, /Ben,fly,1,,0,3,[\d.]+,Gold,yes,yes/);
  assert.match(csv, /Chika,ice cream,1,\(1\) pos 3: E→X,1,\d+,[\d.]+,Timeout,no,no/);
  assert.ok(!csv.includes('Kenji'), 'kid without word is not in the log');
  ok('CSV record: sends, wrong letters by send and position, keys, time, medal, fast');

  // Battle: Aiko (first to finish), teacher, Ben
  T.send({ t: 'openBattle' });
  let s = await aiko.wait((m) => m.phase === 'battle', 'battle');
  assert.equal(s.battle.turn.by, aiko.id);
  ben2.send({ t: 'launch', angle: 45, power: 0.8 }); // not his turn
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(ben2.msgs.filter((m) => m.t === 'shot').length, 0);
  ok('battle opens, only the kid on turn can throw');

  const hp0 = s.castles.teacher;
  assert.equal(s.battle.turn.rock, 'silver', 'Aiko has Silver: normal rock');
  aiko.send({ t: 'launch', ...findAim('team', 'tower') });
  const shot = await T.next((m) => m.t === 'shot', 'shot');
  assert.equal(shot.side, 'team');
  assert.deepEqual([shot.hit, shot.rock, shot.base, shot.damage], ['tower', 'silver', 10, 10]);
  assert.ok(shot.points.length > 10);
  s = await T.wait((m) => m.phase === 'battle' && m.battle.turn?.side === 'teacher' && !m.battle.busy, 'teacher turn');
  assert.equal(s.castles.teacher, hp0 - 10);
  ok('kid throw: server simulates, Silver = normal rock, tower hit = 10 damage');

  T.send({ t: 'launch', ...findAim('teacher', false) });
  await T.next((m) => m.t === 'shot' && m.side === 'teacher');
  s = await T.wait((m) => m.battle?.turn?.by === ben.id && !m.battle.busy, 'ben turn');
  assert.equal(s.castles.team, s.castles.max);
  assert.equal(s.battle.turn.rock, 'gold');
  ben2.send({ t: 'launch', ...findAim('team', 'flag', ROCKS.gold.r) });
  const flag = await T.next((m) => m.t === 'shot' && m.side === 'team');
  assert.deepEqual([flag.hit, flag.rock, flag.base, flag.damage], ['flag', 'gold', 15, 23], 'flag 15 × 1.5 (big rock)');
  s = await T.wait((m) => m.battle?.done, 'battle done');
  assert.equal(s.castles.teacher, hp0 - 10 - 23);
  ok('turns alternate (kid, teacher, kid); Gold = big rock ×1.5: flag 15 → 23');

  // Statistics of this game
  const st1 = s.stats;
  const a = st1.rows.find((r) => r.name === 'Aiko');
  assert.deepEqual([a.words, a.solved, a.wrong, a.throws, a.hits, a.damage, a.accuracy], [1, 1, 1, 1, 1, 10, 80]);
  assert.deepEqual(st1.confusions, [{ pair: 'e→x', count: 1 }, { pair: 'l→x', count: 1 }]);
  assert.deepEqual([st1.teacher.throws, st1.teacher.hits], [1, 0]);
  // Ben (Gold) is the Super Speller, so Castle Crusher goes to the next kid: awards are shared out.
  assert.ok(st1.awards.some((w) => w.title === 'Super Speller' && w.name === 'Ben'));
  assert.ok(st1.awards.some((w) => w.title === 'Castle Crusher' && w.name === 'Aiko'));
  assert.deepEqual(st1.rows.find((r) => r.name === 'Ben').zones, { flag: 1 });
  const sc2 = await screen.wait((m) => m.phase === 'battle' && m.battle?.done, 'screen battle');
  assert.equal(sc2.kids.find((k) => k.name === 'Aiko').word, 'play', 'words are shown after the round');
  const statsCsv = await (await fetch(`http://localhost:${app.port}/teacher/stats.csv`)).text();
  assert.match(statsCsv, /Aiko,1,1,0,1,0,0,2,80,/);
  assert.match(statsCsv, /l→x,1/);
  assert.match(statsCsv, /throws\r\nround,name,rock,zone_hit,zone_points,damage\r\n1,Aiko,silver,tower,10,10\r\n1,Teacher,silver,miss,0,0\r\n1,Ben,gold,flag,15,23/);
  const csv2 = await (await fetch(`http://localhost:${app.port}/teacher/log.csv`)).text();
  assert.match(csv2, /Aiko,play,.*,Silver,no,yes,Normal \(silver\),tower,10/);
  assert.match(csv2, /Ben,fly,.*,Gold,yes,yes,Big \(gold\),flag,23/);
  assert.match(csv2, /Chika,ice cream,.*,Timeout,no,no,,,/);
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
  await spell(aiko, 'a');
  await T.wait((m) => m.phase === 'results', 'auto end when everyone is done');
  T.send({ t: 'openBattle' });
  await aiko.wait((m) => m.phase === 'battle');
  aiko.send({ t: 'launch', ...findAim('team', 'tower', ROCKS.gold.r) });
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

  // Rules: the wait grows after each wrong send in a row; medals by number of sends.
  const rules = { waitStart: 1, waitStep: 1, waitMax: 5 };
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((n) => waitFor(n, rules)), [1000, 2000, 3000, 4000, 5000, 5000]);
  assert.equal(waitFor(3, { waitStart: 0, waitStep: 0, waitMax: 0 }), 0, 'all 0 = no wait');
  assert.deepEqual([1, 2, 3, 7].map((n) => tierFor(n, { goldMax: 1, silverMax: 2 })), ['gold', 'silver', 'bronze', 'bronze']);
  assert.equal(tierFor(3, { goldMax: 1, silverMax: 3 }), 'silver');
  T.send({ t: 'settings', goldMax: 2, silverMax: 1, waitStart: 9, waitMax: 2.5 });
  s = await T.wait((m) => m.settings?.goldMax === 2, 'settings');
  assert.deepEqual([s.settings.silverMax, s.settings.waitStart, s.settings.waitMax], [2, 3, 2.5], 'settings are checked');
  T.send({ t: 'settings', goldMax: 1, silverMax: 2, waitStart: 1, waitMax: 5 });
  ok('wait grows to the maximum, medal thresholds and settings checks');

  // Rocks & zones: every zone can be hit by every rock; damage = points × rock; settings.
  for (const [rock, R] of Object.entries(ROCKS)) for (const z of ZONES) findAim('team', z, R.r);
  assert.deepEqual([damageFor(15, 1.5), damageFor(10, 1), damageFor(4, 0.6), damageFor(1, 0.6), damageFor(0, 1.5)], [23, 10, 2, 1, 0]);
  T.send({ t: 'settings', zonePoints: { flag: 99, door: 3 }, rockMult: { gold: 2.04, bronze: -1 }, teacherRock: 'gold' });
  s = await T.wait((m) => m.settings?.zonePoints.door === 3, 'zone settings');
  assert.deepEqual([s.settings.zonePoints.flag, s.settings.rockMult.gold, s.settings.rockMult.bronze, s.settings.teacherRock], [50, 2, 0, 'gold']);
  T.send({ t: 'settings', zonePoints: 'default', rockMult: 'default', teacherRock: 'silver' });
  s = await T.wait((m) => m.settings?.zonePoints.door === 8, 'reset to default');
  assert.deepEqual(s.settings.rockMult, { gold: 1.5, silver: 1, bronze: 0.6 });
  ok('every zone can be hit by every rock; damage = points × rock; zone settings and Reset to default');

  // Test bots: they spell, send and throw on their own.
  T.send({ t: 'reset' });
  T.send({ t: 'settings', castleHp: 'auto', waitStart: 0, waitStep: 0, waitMax: 0 });
  T.send({ t: 'addBot' });
  s = await T.wait((m) => m.players?.some((p) => p.bot), 'bot joined');
  const bot = s.players.find((p) => p.bot);
  assert.equal(bot.name, 'Bot 1');
  T.send({ t: 'start' }); // only the bot has a word (New game emptied the others)
  s = await T.wait((m) => m.phase === 'round', 'bot round');
  assert.ok(s.players.find((p) => p.id === bot.id).word, 'a bot gets a word');
  s = await T.wait((m) => m.phase === 'results' && m.results.rows.some((r) => r.id === bot.id && r.won), 'bot spells its word', 8000);
  T.send({ t: 'openBattle' });
  s = await T.wait((m) => m.phase === 'battle' && (m.battle?.done || m.battle?.teamLeft === 0), 'bot throws');
  assert.equal(app.game.stats.kids.get(bot.id).throws, 1);
  T.send({ t: 'remove', id: bot.id });
  await T.wait((m) => !m.players.some((p) => p.bot), 'bot removed');
  ok('test bots spell (with mistakes), send and throw');
  T.send({ t: 'settings', waitStart: 1, waitStep: 1, waitMax: 5 });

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
