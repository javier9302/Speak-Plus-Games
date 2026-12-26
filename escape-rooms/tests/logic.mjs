// Logic tests with plain Node, no packages: node escape-rooms/tests/logic.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = fs.readdirSync(path.join(dir, 'js/rooms')).filter(f => f.endsWith('.js')).sort().map(f => 'js/rooms/' + f);
globalThis.window = {}; // the game files are classic scripts that fill window
for (const f of [...files, 'js/locks.js', 'js/engine.js', 'js/views.js']) vm.runInThisContext(fs.readFileSync(path.join(dir, f), 'utf8'), { filename: f });
const { ESCAPE_ROOMS: rooms, EscapeLocks: Locks, EscapeEngine: E, EscapeViews: V } = window;

let count = 0;
const test = (name, fn) => { fn(); count++; console.log('ok  ' + name); };
const permutations = a => a.length < 2 ? [a] : a.flatMap((x, i) => permutations([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p]));
const screens = Object.values(rooms).flatMap(r => Object.entries(r.players).map(([p, screen]) => ({ r, p, screen, name: `room ${r.id} ${p}` })));

// ---------- Every room ----------
for (const { r, screen, name } of screens) {
  test(`${name}: answers open, false finishes half-turn, others are wrong`, () => {
    for (const l of screen.locks) {
      assert.equal(Locks.check(l, l.answer), 'open');
      assert.equal(Locks.check(l, ' ' + l.answer.toLowerCase().split('').join(' ')), 'open');
      if (l.falseAnswer !== undefined) assert.equal(Locks.check(l, l.falseAnswer), 'false');
      assert.equal(Locks.check(l, '000'), 'wrong');
      if (l.length) assert.equal(l.answer.length, l.length);
      if (l.length && l.falseAnswer) assert.equal(l.falseAnswer.length, l.length);
    }
  });
  test(`${name}: every hidden object is revealed by a lock on its own screen, and all locks can be reached`, () => {
    const ids = new Set(screen.objects.map(o => o.id));
    assert.equal(ids.size, screen.objects.length);
    for (const l of screen.locks) {
      for (const id of [...(l.reveal || []), ...Object.keys(l.set || {})]) assert.ok(ids.has(id), `${l.id} → ${id}`);
      for (const [id, st] of Object.entries(l.set || {})) assert.ok(screen.objects.find(o => o.id === id).states[st]);
    }
    const s = E.newState();
    for (let i = 0; i < screen.locks.length; i++) {
      const o = screen.objects.find(o => E.activeLock(screen, s, o));
      assert.ok(o, 'no lock can be opened');
      const l = E.lockOf(screen, o.lock);
      assert.equal(E.submit(screen, s, l.id, l.answer, 1000).result, 'open');
    }
    assert.equal(s.finishedAt, 1000);
    assert.equal(E.currentPuzzle(screen, s), 0);
    for (const o of screen.objects) assert.notEqual(E.objectState(screen, s, o), 'hidden', o.id);
  });
  test(`${name}: every puzzle has three hints, objects fit the scene and can be touched on a phone`, () => {
    for (const l of screen.locks) assert.equal(r.hints[l.puzzle].length, 3);
    for (const o of screen.objects) {
      assert.ok(o.x >= 0 && o.y >= 0 && o.x + o.w <= 1600 && o.y + o.h <= 900, o.id);
      assert.ok(Math.min(o.w, o.h) >= 130, o.id + ' is too small');
    }
    const decor = screen.objects.filter(o => o.start !== 'hidden' && !o.lock && !Object.values(o.states).some(s => s.view));
    assert.ok(decor.length >= 2);
  });
}

test('the two players never see the same clue', () => {
  for (const r of Object.values(rooms)) {
    const clues = p => r.players[p].objects.flatMap(o => Object.values(o.states)).filter(s => s.view && s.view.type !== 'ending').map(s => JSON.stringify(s.view));
    const a = new Set(clues('A'));
    assert.deepEqual(clues('B').filter(c => a.has(c)), []);
  }
});

test('engine and pages contain no answers', () => {
  const code = ['js/engine.js', 'js/locks.js', 'js/views.js', 'js/game.js', 'play.html', 'index.html', 'teacher.html'].map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
  for (const { screen } of screens) for (const l of screen.locks) for (const a of [l.answer, l.falseAnswer]) if (a && a.length > 2) assert.ok(!code.includes(a), a);
});

test('three wrong answers in a row: the lock rests 20 seconds; a false finish does not count', () => {
  const screen = { objects: [], locks: [{ id: 'x', puzzle: 1, type: 'digits', length: 2, answer: '11', falseAnswer: '22' }] };
  const s = E.newState(), go = (v, t) => E.submit(screen, s, 'x', v, t).result;
  assert.deepEqual([go('33', 0), go('33', 1), go('22', 2), go('22', 3)], ['wrong', 'wrong', 'false', 'false']);
  assert.equal(E.restLeft(s, 'x', 3), 0);
  assert.equal(go('33', 4), 'wrong');
  assert.equal(E.restLeft(s, 'x', 4), 20000);
  assert.equal(go('11', 20003), 'resting');
  assert.equal(go('33', 20004), 'wrong');
  assert.equal(E.restLeft(s, 'x', 20005), 0);
  assert.equal(go('11', 20006), 'open');
  assert.equal(s.wrong, 4);
});

test('hints open one at a time and stop at three', () => {
  const s = E.newState();
  assert.deepEqual([1, 2, 3, 4].map(() => E.openHint(rooms[1], s, 1)), [1, 2, 3, 3]);
  assert.equal(E.hintsOpened(s), 3);
});

// ---------- Room 1 ----------
{
  const { A, B } = rooms[1].players;
  const view = (p, id, st) => { const o = p.objects.find(o => o.id === id); return (o.states[st] || Object.values(o.states)[0]).view; };
  const lock = (p, id) => p.locks.find(l => l.id === id);

  test('1.1 the ticket gives the drawer code, and each suitcase is different', () => {
    const key = s => [s.sticker, s.straps, s.handle].join();
    const cases = view(B, 'suitcases').items;
    assert.equal(new Set(cases.map(key)).size, 6);
    assert.equal(view(A, 'ticket').items.map(t => cases.find(c => key(c) === key(t)).tag).join(''), lock(A, 'drawer').answer);
  });
  test('1.2 south at the top gives the answer; north at the top gives the false finish', () => {
    const m = view(B, 'map');
    const walk = (north, east) => {
      const stop = m.main[m.main.indexOf('Harbour') + 3 * north];
      const line = m.cross.find(l => l.includes(stop));
      return line[line.indexOf(stop) + 2 * east].toUpperCase();
    };
    assert.equal(walk(1, -1), lock(B, 'trunk').answer);
    assert.equal(walk(-1, 1), lock(B, 'trunk').falseAnswer);
  });
  test('1.3 the lamp gives the panel code and flashes slower than 2 per second', () => {
    const { codes } = view(B, 'lampcard'), pattern = A.objects.find(o => o.id === 'lamp').blink;
    assert.equal(new Set(Object.values(codes)).size, 8);
    assert.equal(pattern.split(' ').map(g => codes[g]).join(''), lock(A, 'panel').answer);
    const steps = V.blinkSteps(pattern);
    for (let i = 0; i < steps.length; i += 2) assert.ok(steps[i].ms + steps[i + 1].ms > 500);
  });
  test('1.4 the notebook has exactly one solution; gauge and car numbers match', () => {
    const l = lock(A, 'levers');
    const ok = permutations(l.items.map(i => i.id)).filter(o => {
      const n = c => o.indexOf(c);
      return n('red') === 3 && n('blue') !== 0 && n('white') === n('blue') + 1 && n('black') < n('blue');
    });
    assert.deepEqual(ok, [l.answer.split(',')]);
    assert.equal(view(A, 'gauge').values.join(''), lock(B, 'door').answer);
    assert.equal(V.gaugeAt([5, 0, 8], 0), 5);
    const car = view(A, 'sign').digit;
    assert.equal(car + view(B, 'plate', 'loose').digit, lock(A, 'door').answer);
    assert.equal(car + view(B, 'plate', 'fixed').digit, lock(A, 'door').falseAnswer);
  });
}

console.log(`\n${count} tests passed`);
