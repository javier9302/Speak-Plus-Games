// Plays a whole game with a fake teacher and fake tablets over real WebSockets.
//   npm test
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startServer } from '../server/index.js';
import { simulate, ROCKS, ZONES, damageFor, oscPower, targetPos, TARGET_SPOTS, guardWindow, GUARD_WIDTH } from '../public/shared/physics.js';
import { pickWind, PRESETS } from '../server/game.js';
import { waitFor, tierFor } from '../server/round.js';
import { Stats } from '../server/stats.js';

const app = await startServer({ port: 0, quiet: true, gameOptions: { shotPauseMs: 20, botTickMs: 15, secondMs: 300 } });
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
      const s = simulate(side, angle, power, { r });
      if (zone === false ? !s.hit : s.hit?.zone === zone) return { angle, power };
    }
  }
  throw new Error('no aim found for ' + zone);
}

try {
  console.log('Word Catapult — game test');
  const T = await teacher();
  assert.equal(T.state.settings.trajectory, 'gold', 'default throw difficulty = Normal preset');
  assert.equal(T.state.settings.osc, true);
  // The first part of the test throws exactly where it wants: Easy (no wind, no power bar).
  // Defense (Shield / Repair, team streak) is tested on its own below.
  assert.equal(T.state.settings.shield, true, 'defense is on by default');
  T.send({ t: 'settings', preset: 'easy', shield: false, repair: false, streak: false });
  await T.wait((m) => m.settings?.osc === false && m.settings.wind === 'off' && !m.settings.shield, 'easy preset');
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
  ben2.id = ben.id;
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
  assert.match(csv, /Aiko,play,medium,,2,\(1\) pos 2: L→X,1,5,[\d.]+,Silver,no,yes/);
  assert.match(csv, /Ben,fly,medium,,1,,0,3,[\d.]+,Gold,yes,yes/);
  assert.match(csv, /Chika,ice cream,medium,,1,\(1\) pos 3: E→X,1,\d+,[\d.]+,Timeout,no,no/);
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
  assert.ok(st1.awards.some((w) => w.title === 'Castle Crusher' && w.name === 'Aiko'));
  assert.ok(st1.awards.some((w) => w.title === 'Sharp Eye' && w.name === 'Ben'), 'flag hit = Sharp Eye (Ben already has one, but nobody else hit the flag)');
  assert.ok(st1.awards.some((w) => w.title === 'Castle Crusher' && w.name === 'Aiko'));
  assert.deepEqual(st1.rows.find((r) => r.name === 'Ben').zones, { flag: 1 });
  const sc2 = await screen.wait((m) => m.phase === 'battle' && m.battle?.done, 'screen battle');
  assert.equal(sc2.kids.find((k) => k.name === 'Aiko').word, 'play', 'words are shown after the round');
  const statsCsv = await (await fetch(`http://localhost:${app.port}/teacher/stats.csv`)).text();
  assert.match(statsCsv, /Aiko,1,1,0,1,0,0,0,2,80,/);
  assert.match(statsCsv, /l→x,1/);
  assert.match(statsCsv, /throws\r\nround,name,rock,zone_hit,golden_target,points,damage,wind,too_slow,blocked,blocked_in_air\r\n1,Aiko,silver,tower,no,10,10,0,no,,\r\n1,Teacher,silver,miss,no,0,0,0,no,,\r\n1,Ben,gold,flag,no,15,23,0,no,,/);
  const csv2 = await (await fetch(`http://localhost:${app.port}/teacher/log.csv`)).text();
  assert.match(csv2, /Aiko,play,.*,Silver,no,yes,Attack,Normal \(silver\),tower,10/);
  assert.match(csv2, /Ben,fly,.*,Gold,yes,yes,Attack,Big \(gold\),flag,23/);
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

  // ── Throw difficulty ──
  // Wind: off / light (1) / strong (2–3) / random (0–3), either direction; it pushes the rock.
  for (let i = 0; i < 40; i++) {
    assert.equal(pickWind('off'), 0);
    assert.equal(Math.abs(pickWind('light')), 1);
    assert.ok([2, 3].includes(Math.abs(pickWind('strong'))));
    assert.ok(Math.abs(pickWind('random')) <= 3);
  }
  const calm = simulate('team', 45, 0.5).end.x;
  assert.ok(simulate('team', 45, 0.5, { wind: 3 }).end.x > calm + 40 && simulate('team', 45, 0.5, { wind: -3 }).end.x < calm - 40);
  // Power bar: up and down between MIN_POWER and 1.
  assert.equal(oscPower(0, 2000), 0.15);
  assert.equal(oscPower(1000, 2000), 1);
  assert.equal(oscPower(2000, 2000), 0.15);
  // Moving target stays on the castle and moves.
  const tg = { mode: 'moving', t0: 0 };
  assert.notDeepEqual(targetPos(tg, 0), targetPos(tg, 2000));
  for (let ms = 0; ms < 9000; ms += 500) assert.ok(targetPos(tg, ms).x > 800 && targetPos(tg, ms).y < 440);
  ok('wind, moving power bar and golden target: the rules');

  // Battle A: power bar, throw timer, strong wind, golden target, guide line.
  T.send({ t: 'reset' });
  T.send({ t: 'settings', castleHp: 500, trajectory: 'first', trajectoryRounds: 1, wind: 'strong', osc: true, oscSpeed: 'slow', throwTimer: 5, target: 'static' });
  T.send({ t: 'assign', id: aiko.id, word: 'a' });
  T.send({ t: 'assign', id: ben.id, word: 'b' });
  await T.wait((m) => m.phase === 'setup' && m.players.filter((p) => p.word).length === 2 && m.settings.throwTimer === 5, 'battle A setup');
  T.send({ t: 'start' });
  await aiko.wait((m) => m.phase === 'round');
  await spell(aiko, 'a');
  await spell(ben2, 'b');
  await T.wait((m) => m.phase === 'results', 'battle A results');
  T.send({ t: 'openBattle' });
  s = await aiko.wait((m) => m.phase === 'battle' && m.battle?.turn?.by === aiko.id, 'battle A');
  let bt = s.battle;
  assert.ok([2, 3].includes(Math.abs(bt.wind)), 'strong wind');
  assert.equal(bt.target.mode, 'static');
  assert.equal(bt.turn.guide, 'full', 'first rounds: round 1 has the guide');
  assert.equal(bt.turn.oscMs, 2400 * 1.5, 'Gold: slow bar is even slower');
  assert.equal(bt.turn.deadline - bt.turn.at, 5 * 300, 'throw timer');
  T.send({ t: 'settings', trajectory: 'off' });
  s = await aiko.wait((m) => m.battle?.turn?.guide === 'none', 'guide off at once');
  T.send({ t: 'settings', trajectory: 'gold' });
  s = await aiko.wait((m) => m.battle?.turn?.guide === 'full', 'gold kid sees the guide');
  ok('battle fields: wind, target, guide (changes at once), power bar period, throw timer');
  // Aiko lets go: the server works out the power from the let-go time and the bar.
  // (The tablet sends power 0.1: it is not trusted.)
  const letGo = Date.now() - 5;
  aiko.send({ t: 'launch', angle: 50, power: 0.1, at: letGo });
  const oscShot = await T.next((m) => m.t === 'shot', 'osc shot');
  assert.ok(Math.abs(oscShot.aim.power - oscPower(letGo - bt.turn.at, bt.turn.oscMs)) < 1e-9, 'power from the bar at the let-go time');
  assert.notEqual(oscShot.aim.power, 0.1);
  assert.equal(oscShot.wind, bt.wind);
  ok('moving power bar: the server decides the power from the let-go time');
  // Ben does not throw: the throw timer throws for him, weak.
  const slow = await T.next((m) => m.t === 'shot' && m.side === 'team', 'too slow');
  assert.equal(slow.timeout, true);
  assert.equal(slow.aim.power, 0.22);
  await T.wait((m) => m.battle?.done, 'battle A done');
  ok('throw timer: too slow = the rock goes by itself, weak');

  // Battle B: no wind, no bar; Aiko hits the golden target.
  T.send({ t: 'settings', wind: 'off', osc: false, throwTimer: 0, target: 'static' });
  T.send({ t: 'nextRound' });
  await T.wait((m) => m.phase === 'setup' && m.roundNo === 1, 'round 2 setup');
  T.send({ t: 'assign', id: aiko.id, word: 'a' });
  await T.wait((m) => m.players.find((p) => p.id === aiko.id).word === 'a');
  T.send({ t: 'start' });
  await aiko.wait((m) => m.phase === 'round' && m.roundNo === 2);
  await spell(aiko, 'a');
  await T.wait((m) => m.phase === 'results', 'battle B results');
  T.send({ t: 'openBattle' });
  s = await aiko.wait((m) => m.phase === 'battle' && m.battle?.turn?.by === aiko.id, 'battle B');
  bt = s.battle;
  assert.deepEqual([bt.wind, bt.turn.oscMs, bt.turn.deadline], [0, null, null]);
  const g = targetPos(bt.target, Date.now());
  let tAim = null;
  for (let angle = 15; angle <= 80 && !tAim; angle += 0.5) {
    for (let power = 0.3; power <= 1; power += 0.004) {
      const sim = simulate('team', angle, power, { r: ROCKS.gold.r, targetAt: () => g });
      if (sim.hit?.target) {
        tAim = { angle, power };
        break;
      }
    }
  }
  assert.ok(tAim, 'the target can be hit');
  aiko.send({ t: 'launch', ...tAim });
  const bull = await T.next((m) => m.t === 'shot', 'target shot');
  assert.equal(bull.target, true);
  assert.equal(bull.damage, damageFor(app.game.settings.zonePoints[bull.hit] + 15, 1.5), 'zone points + 15 bonus, × big rock');
  ok('golden target: zone points + bonus, × rock');
  await T.wait((m) => m.battle?.done, 'battle B done');
  const statsCsv3 = await (await fetch(`http://localhost:${app.port}/teacher/stats.csv`)).text();
  assert.match(statsCsv3, /\r\n1,Ben,gold,\w+,no,\d+,\d+,'?-?[23],yes,,\r\n/, 'throws list: wind, too slow');
  assert.match(statsCsv3, /\r\n2,Aiko,gold,\w+,yes,\d+,\d+,0,no,,\r\n/, 'throws list: golden target');
  // Presets
  T.send({ t: 'settings', preset: 'challenge' });
  s = await T.wait((m) => m.settings.trajectory === 'off', 'challenge');
  for (const [k, v] of Object.entries(PRESETS.challenge)) assert.equal(s.settings[k], v);
  T.send({ t: 'settings', preset: 'easy', castleHp: 'auto' });
  await T.wait((m) => m.settings.trajectory === 'always', 'easy');
  ok('presets set several settings at once');

  // ── Defense: Shield, Repair, team streak ──
  /** One word round: each [client, letters...] sends its tries; skip ends it if someone is left. */
  async function playRound(words, skip = false) {
    for (const [c] of words) T.send({ t: 'assign', id: c.id, word: c.word });
    await T.wait((m) => m.phase === 'setup' && words.every(([c]) => m.players.find((p) => p.id === c.id)?.word === c.word), 'words set');
    T.send({ t: 'start' });
    for (const [c, ...tries] of words) {
      await c.wait((m) => m.phase === 'round' && m.you?.status === 'playing', 'round on');
      for (const t of tries) await spell(c, t);
    }
    if (skip) T.send({ t: 'skip' });
    return T.wait((m) => m.phase === 'results', 'results');
  }
  const chooseTurn = (c) => c.wait((m) => m.battle?.turn?.by === c.id && m.battle.turn.stage === 'choose' && !m.battle.busy, 'choose ' + c.id);
  T.send({ t: 'reset' });
  T.send({ t: 'settings', castleHp: 200, shield: true, repair: true, streak: true, shieldBlock: 33, shieldMax: 9, repairPoints: 0, waitStart: 0, waitStep: 0, waitMax: 0 });
  s = await T.wait((m) => m.settings.shield && m.settings.repairPoints === 1, 'defense on');
  assert.deepEqual([s.settings.shieldBlock, s.settings.shieldMax, s.settings.repairPoints], [35, 3, 1], 'defense settings are checked');
  T.send({ t: 'settings', shieldBlock: 50, shieldMax: 2, repairPoints: 8 });
  await T.wait((m) => m.settings.shieldBlock === 50 && m.settings.shieldMax === 2 && m.settings.repairPoints === 8);
  aiko.word = 'a';
  ben2.word = 'b';
  chika.word = 'c';
  // Round 1: Aiko Gold, Ben Silver, Chika runs out of time → no streak, the teacher gets 1 throw.
  s = await playRound([[aiko, 'a'], [ben2, 'x', 'b'], [chika]], true);
  assert.equal(s.results.streak, null, 'not everybody spelled the word: no streak');
  T.send({ t: 'openBattle' });
  s = await chooseTurn(aiko);
  assert.deepEqual(s.battle.turn.actions, { attack: 'ok', shield: 'ok', repair: 'full' }, 'Gold: all actions; castle full: no repair');
  assert.ok(s.battle.turn.chooseDeadline - s.battle.turn.at === 8 * 300, '8 s to choose');
  aiko.send({ t: 'launch', angle: 45, power: 0.5 }); // must choose first: ignored
  aiko.send({ t: 'action', kind: 'shield' });
  const act = await T.next((m) => m.t === 'action', 'shield action');
  assert.deepEqual([act.kind, act.byName], ['shield', 'Aiko']);
  s = await T.wait((m) => m.battle?.turn?.side === 'teacher' && !m.battle.busy, 'teacher turn');
  assert.equal(s.defense.shields, 1);
  assert.equal(app.game.stats.kids.get(aiko.id).throws, 0, 'a shield uses the turn: no throw');
  T.send({ t: 'launch', ...findAim('teacher', 'tower') });
  const hit = await T.next((m) => m.t === 'shot', 'teacher shot');
  const towerPts = app.game.settings.zonePoints.tower;
  assert.deepEqual([hit.blocked, hit.blockedBy, hit.damage], [Math.round(towerPts / 2), 'shield', towerPts - Math.round(towerPts / 2)], 'shield 50 %');
  s = await chooseTurn(ben2);
  assert.equal(s.defense.shields, 0, 'the shield is used up');
  assert.equal(s.castles.team, 200 - hit.damage);
  assert.deepEqual(s.battle.turn.actions, { attack: 'ok', shield: 'locked', repair: 'ok' }, 'Silver: no shield');
  ben2.send({ t: 'action', kind: 'shield' }); // locked: ignored
  ben2.send({ t: 'action', kind: 'repair' });
  s = await T.wait((m) => m.battle?.done, 'battle 1 done');
  assert.equal(s.castles.team, 200, 'repair +8, but never above the maximum');
  const rows1 = app.game.log.rows.filter((r) => r.round === 1);
  const rowOf = (rows, name) => rows.findLast((r) => r.name === name);
  assert.deepEqual([rowOf(rows1, 'Aiko').action, rowOf(rows1, 'Aiko').blocked], ['Shield', hit.blocked]);
  assert.deepEqual([rowOf(rows1, 'Ben').action, rowOf(rows1, 'Ben').repaired], ['Repair', hit.damage]);
  ok('choose an action: Shield (Gold) blocks part of the next teacher hit, Repair (Silver) up to full life, locked actions refused');

  // Round 2: everybody spells it, not all Gold → the team votes.
  T.send({ t: 'nextRound' });
  s = await playRound([[aiko, 'a'], [ben2, 'b'], [chika, 'x', 'c']]);
  assert.equal(s.results.streak, 'all');
  aiko.send({ t: 'vote', prize: 'super' });
  ben2.send({ t: 'vote', prize: 'wall' });
  s = await T.wait((m) => m.votes?.super === 1 && m.votes.wall === 1, 'votes');
  assert.equal(s.votes.voters, 3);
  assert.equal(s.results.prize, null);
  const tie = T.next((m) => m.t === 'error', 'tie error');
  T.send({ t: 'openBattle' });
  assert.match((await tie).message, /tie/);
  chika.send({ t: 'vote', prize: 'super' });
  s = await T.wait((m) => m.results?.prize === 'super', 'vote decided');
  assert.equal(aiko.state.you.vote, 'super');
  T.send({ t: 'openBattle' });
  s = await aiko.wait((m) => m.battle?.turn?.super, 'super shot turn');
  assert.deepEqual([s.battle.turn.by, s.battle.turn.rock, s.battle.turn.stage], [aiko.id, 'giant', 'aim'], 'Super shot: no choice, giant rock');
  assert.equal(s.battle.teamLeft, 4);
  aiko.send({ t: 'launch', ...findAim('team', 'wall', ROCKS.giant.r) });
  const sup = await T.next((m) => m.t === 'shot', 'super shot');
  assert.deepEqual([sup.rock, sup.super, sup.damage], ['giant', true, damageFor(app.game.settings.zonePoints.wall, 2)]);
  // Aiko's own turn: she does not choose → Attack after 8 s.
  s = await aiko.wait((m) => m.battle?.turn?.by === aiko.id && !m.battle.turn.super && m.battle.turn.stage === 'aim' && !m.battle.busy, 'auto attack', 5000);
  aiko.send({ t: 'launch', ...findAim('team', false) });
  await chooseTurn(ben2);
  T.send({ t: 'skip' });
  await chooseTurn(chika);
  T.send({ t: 'skip' });
  s = await T.wait((m) => m.battle?.done, 'battle 2 done');
  const rows2 = app.game.log.rows.filter((r) => r.round === 2);
  assert.equal(rowOf(rows2, 'Aiko').action, 'Attack (auto)');
  assert.match(rowOf(rows2, 'Aiko').superShot, /^wall \d+$/);
  ok('team streak: vote (tie waits for the teacher), Super shot first with the giant rock ×2; no choice in 8 s = Attack');

  // Round 3: everybody Gold → both prizes: the next Super shot goes to the next kid, and a wall.
  T.send({ t: 'nextRound' });
  s = await playRound([[aiko, 'a'], [ben2, 'b'], [chika, 'c']]);
  assert.deepEqual([s.results.streak, s.results.prize], ['gold', 'both']);
  T.send({ t: 'openBattle' });
  s = await ben2.wait((m) => m.battle?.turn?.super, 'super shot 2');
  assert.equal(s.battle.turn.by, ben2.id, 'Super shot takes turns');
  assert.equal(s.defense.wall, 2);
  for (let i = 0; i < 4; i++) {
    await T.wait((m) => m.battle && !m.battle.busy, 'not busy');
    T.send({ t: 'skip' });
  }
  s = await T.wait((m) => m.battle?.done, 'battle 3 done');
  // Round 4: Chika runs out of time; the wall from round 3 stops the teacher's hit.
  T.send({ t: 'nextRound' });
  s = await T.wait((m) => m.phase === 'setup', 'setup 4');
  assert.equal(s.defense.wall, 2, 'the wall stays for the next battle');
  s = await playRound([[aiko, 'a'], [ben2, 'b'], [chika]], true);
  T.send({ t: 'openBattle' });
  await chooseTurn(aiko);
  aiko.send({ t: 'action', kind: 'shield' });
  await T.wait((m) => m.battle?.turn?.side === 'teacher' && !m.battle.busy, 'teacher turn 4');
  T.send({ t: 'launch', ...findAim('teacher', 'tower') });
  const walled = await T.next((m) => m.t === 'shot', 'teacher shot 4');
  assert.deepEqual([walled.blockedBy, walled.damage, walled.blocked], ['wall', 0, towerPts], 'the wall stops it all, before a shield');
  s = await chooseTurn(ben2);
  assert.deepEqual(s.defense, { shields: 1, wall: 1 });
  T.send({ t: 'skip' });
  await T.wait((m) => m.battle?.done, 'battle 4 done');
  T.send({ t: 'nextRound' });
  s = await T.wait((m) => m.phase === 'setup', 'setup 5');
  assert.deepEqual(s.defense, { shields: 1, wall: 0 }, 'old wall gone after its 2nd battle; the new shield stays');
  ok('all Gold = Super shot and a wall; the wall stops 2 teacher hits and lasts until the end of the next battle');

  const csv4 = await (await fetch(`http://localhost:${app.port}/teacher/log.csv`)).text();
  assert.ok(csv4.split('\r\n')[0].endsWith('solved,action,rock,zone_hit,damage,super_shot,damage_blocked,life_repaired,blocks_in_air'));
  assert.match(csv4, /,Aiko,a,.*,Shield,,,,,5,,\r\n/);
  assert.match(csv4, /,Ben,b,.*,Repair,,,,,,5,\r\n/);
  const stats4 = app.game.stats.summary();
  const aStats = stats4.rows.find((r) => r.name === 'Aiko');
  assert.deepEqual([aStats.shields, aStats.blocked], [2, 5]);
  assert.equal(stats4.rows.find((r) => r.name === 'Ben').repaired, 5);
  assert.equal(stats4.team.blocked, 5 + towerPts, 'team: shields + wall');
  const statsCsv4 = await (await fetch(`http://localhost:${app.port}/teacher/stats.csv`)).text();
  assert.match(statsCsv4, /shields,damage_blocked,life_repaired,air_blocks,air_tries\r\n/);
  assert.match(statsCsv4, /\r\nTeam wall,(,){16}\d+,\r\n/);
  assert.match(statsCsv4, /,5 \(shield\),\r\n/);
  ok('record and stats: action, damage blocked, life repaired, shields');
  T.send({ t: 'reset' });

  // ── Interception: Block the teacher's rock in the air ──
  // A lobbed teacher throw at the kids' tower.
  let towerAim = null;
  for (let power = 0.5; power <= 1 && !towerAim; power += 0.005) if (simulate('teacher', 50, power).hit?.zone === 'tower') towerAim = { angle: 50, power };
  const towerPath = simulate('teacher', towerAim.angle, towerAim.power).points;
  const w = guardWindow(towerPath, GUARD_WIDTH.easy);
  assert.ok(w && w.to - w.from <= GUARD_WIDTH.easy && w.to <= (towerPath.length - 1) * (1000 / 60) - 449, 'window closes before the rock lands');
  assert.ok(guardWindow(towerPath, GUARD_WIDTH.hard).to - guardWindow(towerPath, GUARD_WIDTH.hard).from < w.to - w.from, 'Hard = narrower');
  assert.equal(guardWindow(simulate('teacher', 80, 0.3).points, 450), null, 'a short throw never reaches the zone');
  T.send({ t: 'settings', castleHp: 200, shield: false, repair: false, streak: false, intercept: 'easy', interceptOne: 52, interceptTwo: 100 });
  s = await T.wait((m) => m.settings.intercept === 'easy' && !m.settings.shield && m.settings.interceptOne === 50, 'intercept on');
  kenji.word = 'k';
  // Round 1: Aiko Gold, Ben Silver, Chika Bronze, Kenji runs out of time → 1 teacher throw.
  s = await playRound([[aiko, 'a'], [ben2, 'x', 'b'], [chika, 'x', 'x', 'c'], [kenji]], true);
  T.send({ t: 'openBattle' });
  await T.wait((m) => m.battle?.turn?.by === aiko.id && !m.battle.busy, 'aiko turn');
  T.send({ t: 'skip' });
  await T.wait((m) => m.battle?.turn?.side === 'teacher' && !m.battle.busy, 'teacher turn');
  const tShot = T.next((m) => m.t === 'shot', 'teacher shot');
  T.send({ t: 'launch', ...towerAim });
  let sh = await tShot;
  assert.ok(sh.guard && sh.t0, 'the rock has a block zone');
  s = await aiko.wait((m) => m.t === 'state' && m.guard?.id === sh.id, 'guard on the tablet');
  assert.equal(s.you.canBlock, true);
  assert.equal((await chika.wait((m) => m.t === 'state' && m.guard)).you.canBlock, false, 'Bronze cannot block');
  chika.send({ t: 'block', at: Date.now() });
  const early = ben2.next((m) => m.t === 'blockResult', 'ben block');
  ben2.send({ t: 'block', at: Date.now() }); // far too early
  assert.equal((await early).ok, false);
  await new Promise((r) => setTimeout(r, Math.max(0, sh.t0 + sh.guard.from + 60 - Date.now())));
  const good = aiko.next((m) => m.t === 'blockResult', 'aiko block');
  const icp = T.next((m) => m.t === 'intercept', 'intercept');
  aiko.send({ t: 'block', at: Date.now() });
  assert.equal((await good).ok, true);
  assert.deepEqual([(await icp).n, (await icp).destroyed, (await icp).byName], [1, false, 'Aiko']);
  aiko.send({ t: 'block', at: Date.now() }); // one try per rock
  const res1 = await T.next((m) => m.t === 'resolve', 'resolve');
  assert.deepEqual([res1.saved, res1.damage, res1.intercepted], [5, 5, 1], 'one kid: 50 %');
  s = await T.wait((m) => m.battle?.turn?.by === ben2.id && !m.battle.busy, 'landed');
  assert.equal(s.castles.team, 195);
  assert.equal(app.game.guard, null);
  T.send({ t: 'skip' });
  await T.wait((m) => m.battle?.turn?.by === chika.id && !m.battle.busy);
  T.send({ t: 'skip' });
  await T.wait((m) => m.battle?.done, 'battle done');
  const air = app.game.stats.summary().rows;
  assert.deepEqual([air.find((r) => r.name === 'Aiko').airBlocks, air.find((r) => r.name === 'Ben').airTries, air.find((r) => r.name === 'Chika').airTries], [1, 1, 0]);
  ok('interception: Gold/Silver press Block once while the rock is in the zone; one kid = 50 % less');

  // Round 2: two kids block → the rock breaks (100 %).
  T.send({ t: 'nextRound' });
  s = await playRound([[aiko, 'a'], [ben2, 'b'], [chika]], true);
  T.send({ t: 'openBattle' });
  await T.wait((m) => m.battle?.turn?.by === aiko.id && !m.battle.busy);
  T.send({ t: 'skip' });
  await T.wait((m) => m.battle?.turn?.side === 'teacher' && !m.battle.busy);
  const tShot2 = T.next((m) => m.t === 'shot', 'teacher shot 2');
  T.send({ t: 'launch', ...towerAim });
  sh = await tShot2;
  await new Promise((r) => setTimeout(r, Math.max(0, sh.t0 + sh.guard.from + 40 - Date.now())));
  const twoHits = T.next((m) => m.t === 'intercept' && m.n === 2, 'second block');
  aiko.send({ t: 'block', at: Date.now() });
  ben2.send({ t: 'block', at: Date.now() });
  assert.equal((await twoHits).destroyed, true);
  const res2 = await T.next((m) => m.t === 'resolve', 'resolve 2');
  assert.deepEqual([res2.damage, res2.saved, res2.destroyed], [0, towerPts, true], 'two kids: the rock breaks');
  s = await T.wait((m) => m.battle?.turn?.by === ben2.id && !m.battle.busy, 'landed 2');
  assert.equal(s.castles.team, 195);
  const csv5 = await (await fetch(`http://localhost:${app.port}/teacher/log.csv`)).text();
  assert.match(csv5, /,Aiko,a,.*,1 of 1\r\n/);
  assert.match(csv5, /,Ben,b,.*,0 of 1\r\n/);
  const st5 = await (await fetch(`http://localhost:${app.port}/teacher/stats.csv`)).text();
  assert.match(st5, /,5 \(1 kid\)\r\n/);
  assert.match(st5, /,10 \(2 kids\)\r\n/);
  ok('two kids block = the rock breaks in the air; record and stats show the blocks');
  T.send({ t: 'settings', intercept: 'off', shield: true, repair: true, streak: true });
  T.send({ t: 'reset' });

  // ── Word difficulty, Auto life ──
  T.send({ t: 'settings', preset: 'easy', shield: false, repair: false, streak: false, castleHp: 'auto', easyNoGold: true, hardBonus: 'tier', waitStart: 0, waitStep: 0, waitMax: 0 });
  await T.wait((m) => m.settings.easyNoGold && !m.settings.shield && m.settings.trajectory === 'always', 'level settings');
  for (const [c, w, lv] of [[aiko, 'a', 'hard'], [ben2, 'b', 'hard'], [chika, 'c', 'easy'], [kenji, 'k', 'hard']]) {
    c.word = w;
    T.send({ t: 'assign', id: c.id, word: w, level: lv });
  }
  T.send({ t: 'level', id: ben2.id, level: 'hard' });
  s = await T.wait((m) => m.phase === 'setup' && m.players.filter((p) => p.word).length === 4 && m.players.find((p) => p.id === chika.id).level === 'easy', 'levels set');
  assert.equal(s.castles.max, 100, 'Auto, easy throwing, no defense: 25 per kid');
  assert.deepEqual([s.autoLife.kids, s.autoLife.throwing, s.autoLife.defense, s.autoLife.life], [4, 1, 1, 100]);
  s = await playRound([[aiko, 'a'], [ben2, 'x', 'b'], [chika, 'c'], [kenji, 'x', 'x', 'k']]);
  const lv = (c) => s.results.rows.find((r) => r.id === c.id);
  assert.deepEqual([lv(aiko).tier, lv(aiko).fast, lv(aiko).bonus], ['gold', true, 'tier'], 'Hard + Gold = Gold + Fast');
  assert.deepEqual([lv(ben2).tier, lv(ben2).bonus], ['gold', 'tier'], 'Hard: Silver → Gold');
  assert.deepEqual([lv(kenji).tier, lv(kenji).bonus], ['silver', 'tier'], 'Hard: Bronze → Silver');
  assert.deepEqual([lv(chika).tier, lv(chika).bonus], ['silver', null], 'Easy at the first Send: Silver (setting on)');
  assert.equal(chika.state.you.level, 'easy');
  const csv6 = await (await fetch(`http://localhost:${app.port}/teacher/log.csv`)).text();
  assert.match(csv6, /,Aiko,a,hard,medal up,1,/);
  assert.match(csv6, /,Chika,c,easy,,1,/);
  ok('word difficulty: Hard moves the medal up (Gold → Fast), Easy gives no Gold at the first Send');
  // Auto life follows the throw difficulty and defense until the first throw.
  T.send({ t: 'settings', preset: 'normal', shield: true });
  s = await T.wait((m) => m.settings.shield && m.settings.osc, 'normal + defense');
  const f = 0.95 * 0.95 * 0.9 * 0.9;
  assert.equal(s.castles.max, Math.round((4 * 25 * f) / 5) * 5, 'Normal throwing + defense: less life');
  assert.equal(s.autoLife.life, s.castles.max);
  T.send({ t: 'settings', castleHp: 120 });
  s = await T.wait((m) => m.castles.max === 120, 'typed life');
  T.send({ t: 'settings', castleHp: 'auto' });
  await T.wait((m) => m.settings.castleHp === 'auto');
  ok('Auto life: kids × 25 × throw difficulty × defense, shown in the panel; a typed number wins');
  // Hard bonus = an extra shield (even over the maximum).
  T.send({ t: 'reset' });
  T.send({ t: 'settings', hardBonus: 'shield', shieldMax: 1, preset: 'easy' });
  await T.wait((m) => m.phase === 'setup' && m.settings.hardBonus === 'shield' && m.settings.shieldMax === 1);
  for (const c of [aiko, ben2]) T.send({ t: 'assign', id: c.id, word: c.word, level: 'hard' });
  s = await playRound([[aiko, 'a'], [ben2, 'x', 'b']]);
  assert.deepEqual([lv(aiko).tier, lv(aiko).bonus, lv(ben2).tier], ['gold', 'shield', 'silver'], 'shield bonus: the medal stays');
  assert.equal(s.defense.shields, 2, 'two Hard words = two shields, over the maximum');
  ok('Hard word bonus can be an extra shield instead');
  T.send({ t: 'settings', hardBonus: 'tier', easyNoGold: false, shieldMax: 2 });
  T.send({ t: 'reset' });

  // ── Awards (shared out) and each kid's end card ──
  {
    const st = new Stats();
    const word = (id, name, tier, sends, fast = false, wrong = []) =>
      st.addWord({ id, name, status: 'won', tier, sends, fast, keys: 3, checked: 3, wrong, timeMs: fast ? 2000 : 9000, level: 'medium' }, 1);
    for (let i = 0; i < 3; i++) word('a', 'Ann', 'gold', 1);
    word('b', 'Ben', 'gold', 1, true);
    word('b', 'Ben', 'gold', 1, true);
    word('c', 'Cara', 'silver', 2, false, [{ n: 1, i: 0, exp: 'b', got: 'd' }]);
    word('d', 'Dan', 'bronze', 3);
    st.addBlocked({ id: 'c', name: 'Cara' }, 10);
    st.addAction({ id: 'c', name: 'Cara' }, 'shield');
    st.addShot({ side: 'team', hit: 'flag', damage: 20, rock: 'bronze' }, { id: 'd', name: 'Dan' }, 1);
    const sum = st.summary();
    const got = Object.fromEntries(sum.awards.map((w) => [w.title, w.name]));
    assert.deepEqual(got, { 'Super Speller': 'Ann', 'First Try': 'Ben', 'Castle Crusher': 'Dan', 'Sharp Eye': 'Dan', Guardian: 'Cara' });
    const cara = sum.rows.find((r) => r.name === 'Cara');
    assert.deepEqual(cara.rounds, [{ round: 1, tier: 'silver', fast: false, level: 'medium', bonus: null }]);
    assert.deepEqual([cara.actions.shield, cara.mixups], [1, [{ pair: 'b→d', count: 1 }]]);
    assert.equal(sum.rows.find((r) => r.name === 'Ben').firstBest, 2);
  }
  ok('awards: Super Speller, First Try, Castle Crusher, Sharp Eye, Guardian… shared out; end card data per kid');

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
  if (s.results.streak === 'all') T.send({ t: 'prize', prize: 'wall' }); // the teacher can always decide
  T.send({ t: 'openBattle' });
  s = await T.wait((m) => m.phase === 'battle' && m.battle?.done, 'bot plays its turns', 8000);
  assert.ok(app.game.log.rows.at(-1).action, 'the bot chose an action');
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
