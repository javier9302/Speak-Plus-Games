// Rules test (no browser): node tests/unit.mjs
// Checks rooms, PINs, roles, messages, reconnect tokens, transcripts and the zip file.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Classroom } from '../server/classroom.js';
import { renderTranscript, transcriptFileName } from '../server/transcript.js';
import { makeZip } from '../server/zip.js';
import { loadConfig } from '../server/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const scenarios = JSON.parse(fs.readFileSync(path.join(here, '..', 'scenarios.json'), 'utf8')).scenarios;
let passed = 0;
const test = (name, fn) => {
  fn();
  passed++;
  console.log('  ✓', name);
};

test('scenarios.json has the 10 starter scenarios, each with both cards', () => {
  assert.equal(scenarios.length, 10);
  for (const s of scenarios) {
    assert.ok(s.id && s.title, s.id);
    for (const k of ['who', 'problem', 'want', 'complication']) assert.ok(s.customer[k], `${s.id} customer.${k}`);
    assert.ok(s.agent.company && s.agent.policies.length);
    assert.ok(s.agent.phrases.length >= 5 && s.agent.phrases.length <= 8, `${s.id} has ${s.agent.phrases.length} phrases`);
  }
});

test('config.json reads', () => {
  const c = loadConfig();
  assert.ok(c.teacherPassword && c.port && c.brand.colors.primary);
});

let t = 1_000_000;
const cls = new Classroom({ getScenarios: () => scenarios, now: () => t });

test('rooms get unique 4-digit PINs and default names', () => {
  const rooms = Array.from({ length: 50 }, () => cls.createRoom({}));
  assert.equal(new Set(rooms.map((r) => r.pin)).size, 50);
  for (const r of rooms) assert.match(r.pin, /^\d{4}$/);
  assert.equal(rooms[0].name, 'Line 1');
  for (const r of rooms) cls.endRoom(r.id);
});

const room = cls.createRoom({ name: 'Line A', scenarioId: 'late-delivery' });

test('join needs a name and a correct PIN', () => {
  assert.ok(cls.join({ name: '', pin: room.pin }).error);
  assert.ok(cls.join({ name: 'Ken', pin: '0000' === room.pin ? '0001' : '0000' }).error);
});

const ken = cls.join({ name: 'Ken', pin: room.pin }).student;
const aya = cls.join({ name: 'Aya', pin: room.pin }).student;
const sho = cls.join({ name: 'Sho', pin: room.pin }).student;

test('one agent and one customer per room; a taken role says who has it', () => {
  assert.ok(cls.pickRole(ken.id, 'agent').ok);
  const r = cls.pickRole(aya.id, 'agent');
  assert.equal(r.error, 'taken');
  assert.equal(r.takenBy, 'Ken');
  assert.ok(cls.pickRole(aya.id, 'customer').ok);
  assert.equal(cls.pickRole(sho.id, 'customer').error, 'taken');
});

test('each side sees only its own scenario card', () => {
  const kv = cls.studentView(ken);
  const av = cls.studentView(aya);
  assert.equal(kv.scenario.card.role, 'agent');
  assert.ok(kv.scenario.card.company && !kv.scenario.card.problem);
  assert.equal(av.scenario.card.role, 'customer');
  assert.ok(av.scenario.card.problem && !av.scenario.card.company);
  assert.equal(cls.studentView(sho).scenario.card, null); // no role yet
});

test('messages: roles, teacher only when there is no student customer, no doubles', () => {
  t += 1000;
  const m = cls.addMessage({ roomId: room.id, studentId: ken.id, text: '  Hello!  ', clientId: 'c1' });
  assert.equal(m.message.text, 'Hello!');
  assert.equal(m.message.role, 'agent');
  assert.ok(cls.addMessage({ roomId: room.id, studentId: ken.id, text: 'Hello!', clientId: 'c1' }).duplicate);
  assert.ok(cls.addMessage({ roomId: room.id, studentId: sho.id, text: 'hi' }).error); // no role
  assert.ok(cls.addMessage({ roomId: room.id, studentId: null, text: 'hi' }).error); // Aya is customer
  assert.equal(room.messages.length, 1);
});

test('teacher sets roles: the student who had the role goes back to "choose"', () => {
  const r = cls.setRole(sho.id, 'customer');
  assert.equal(r.moved, aya.id);
  assert.equal(cls.roleOf(sho), 'customer');
  assert.equal(cls.roleOf(aya), null);
});

test('removing the customer makes the teacher the customer', () => {
  cls.removeStudent(sho.id);
  assert.equal(cls.byToken(sho.token), null);
  const m = cls.addMessage({ roomId: room.id, studentId: null, text: 'My shoes are late.' });
  assert.equal(m.message.role, 'customer');
  assert.equal(m.message.teacher, true);
});

test('reconnect: the token finds the same student, role and history', () => {
  const back = cls.byToken(ken.token);
  assert.equal(back.id, ken.id);
  const v = cls.studentView(back);
  assert.equal(v.me.role, 'agent');
  assert.equal(v.messages.length, 2);
});

test('state survives a save and load (server restart)', () => {
  const copy = new Classroom({ getScenarios: () => scenarios, now: () => t });
  copy.load(JSON.parse(JSON.stringify(cls)));
  assert.equal(copy.studentView(copy.byToken(ken.token)).messages.length, 2);
});

test('reset keeps PIN and players, archives the old chat', () => {
  const pin = room.pin;
  const r = cls.resetRoom(room.id);
  assert.equal(r.snapshot.messages.length, 2);
  assert.equal(room.pin, pin);
  assert.equal(room.messages.length, 0);
  assert.equal(room.session, 2);
  assert.equal(cls.roleOf(ken), 'agent');
});

test('transcript: header facts, messages, no filled backgrounds', () => {
  cls.addMessage({ roomId: room.id, studentId: ken.id, text: 'Thank you for contacting <QuickBox>' });
  const snap = cls.snapshot(room);
  const html = renderTranscript(snap, loadConfig().brand, null);
  assert.match(html, /Speak Plus/);
  assert.match(html, /Line A/);
  assert.match(html, /Late delivery/);
  assert.match(html, /Ken/);
  assert.match(html, /&lt;QuickBox&gt;/); // text is escaped
  // Ink rule: the only "background" allowed is "background: none".
  const bgs = html.match(/background(-color)?\s*:[^;"}]*/g) || [];
  for (const b of bgs) assert.match(b, /:\s*none/, `filled background found: ${b}`);
  assert.match(transcriptFileName(snap), /^\d{4}-\d{2}-\d{2}_Line-A_PIN\d{4}_part2\.html$/);
});

test('end room: students are out, chat archived', () => {
  const r = cls.endRoom(room.id);
  assert.deepEqual(r.studentIds.sort(), [aya.id, ken.id].sort());
  assert.equal(cls.byToken(ken.token), null);
  assert.equal(cls.archive.length, 2);
});

test('zip file has the right structure', () => {
  const zip = makeZip([{ name: 'a.html', data: '<p>a</p>' }, { name: 'b.html', data: 'bb' }]);
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  assert.equal(zip.readUInt32LE(zip.length - 22), 0x06054b50);
  assert.equal(zip.readUInt16LE(zip.length - 22 + 10), 2);
});

console.log(`\n${passed} tests passed.`);
