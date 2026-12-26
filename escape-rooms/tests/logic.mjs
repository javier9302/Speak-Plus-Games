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
      const size = v => v.replace(/ /g, '').length;
      if (l.length) assert.equal(size(l.answer), l.length);
      if (l.length && l.falseAnswer) assert.equal(size(l.falseAnswer), l.length);
    }
  });
  test(`${name}: every hidden object is revealed by a lock on its own screen, and all locks can be reached`, () => {
    const ids = new Set(screen.objects.map(o => o.id));
    assert.equal(ids.size, screen.objects.length);
    for (const l of screen.locks) {
      for (const id of [...(l.reveal || []), ...Object.keys(l.set || {})]) assert.ok(ids.has(id), `${l.id} → ${id}`);
      for (const [id, st] of Object.entries(l.set || {})) assert.ok(st === 'hidden' || screen.objects.find(o => o.id === id).states[st]);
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
    for (const o of screen.objects.filter(o => o.start === 'hidden')) assert.notEqual(E.objectState(screen, s, o), 'hidden', o.id);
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
    const clues = p => r.players[p].objects.flatMap(o => Object.values(o.states)).filter(s => s.view && !s.same && s.view.type !== 'ending').map(s => JSON.stringify(s.view));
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

// ---------- Room 2 ----------
{
  const { A, B } = rooms[2].players;
  const obj = (p, id) => p.objects.find(o => o.id === id);
  const view = (p, id, st) => (obj(p, id).states[st] || Object.values(obj(p, id).states)[0]).view;
  const lock = (p, id) => p.locks.find(l => l.id === id);

  test('2.1 exactly the three listed things are different', () => {
    const list = view(A, 'list').text.split('\n').map(l => l.split(/\s+/));
    const inB = n => view(B, n === 'wallpaper' ? 'wall' : n);
    const different = list.filter(([, n]) => JSON.stringify(view(A, n)) !== JSON.stringify(inB(n))).map(([i]) => i).join('');
    assert.equal(list.length, 6);
    assert.equal(different, lock(A, 'box').answer);
    assert.equal(different, lock(B, 'box').answer);
  });
  test('both rooms have the same layout', () => {
    for (const id of ['clock', 'painting', 'mirror', 'window', 'lamp', 'bed', 'sink', 'stove', 'box', 'door']) {
      const at = p => ['x', 'y', 'w', 'h'].map(k => obj(p, id)[k]).join();
      assert.equal(at(A), at(B), id);
    }
  });
  test('2.2 the newspaper time is the false finish, and 15 minutes more is the answer', () => {
    const real = 8 * 60 + 75 + 25, time = t => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    assert.equal(time(real), lock(A, 'clock').falseAnswer);
    assert.equal(time(real + 15), lock(A, 'clock').answer);
    assert.match(view(B, 'clock').tag, /15 minutes fast/);
  });
  test('2.3 the pictures give the numbers in the same places', () => {
    const pics = view(A, 'wallpaper').rows.flat(), nums = view(B, 'wall').rows.flat();
    assert.equal(new Set(pics).size, 12);
    assert.equal(nums.length, 12);
    for (const p of pics) assert.ok(V.ICONS[p], p);
    assert.equal(view(A, 'picturecard').rows[0].map(p => nums[pics.indexOf(p)]).join(''), lock(B, 'board').answer);
  });
  test('2.4 only the right places open it, in any order; the glove must stay', () => {
    const l = lock(A, 'hide'), go = v => Locks.check(l, v);
    assert.equal(go('photograph:mirror,ring:sink,coin:lamp'), 'open');
    for (const v of ['', 'ring:sink,coin:lamp', l.answer + ',glove:bed', 'ring:sink,coin:window,photograph:mirror']) assert.equal(go(v), 'wrong', v);
  });
  test('2.5 the clues have exactly one solution', () => {
    const l = lock(B, 'phone'), [guests, numbers] = l.groups.map(g => g.options), found = [];
    for (const r of permutations(numbers)) for (const d of permutations(['tea', 'coffee', 'milk', 'wine'])) {
      const room = n => r[guests.indexOf(n)], drink = n => d[guests.indexOf(n)], inRoom = n => d[r.indexOf(n)];
      if (drink('Dr Moss') === 'milk' && !['tea', 'coffee'].includes(drink('Lady Finch')) && +room('Miss Vale') > +room('Dr Moss')
        && inRoom('311') === 'tea' && inRoom('315') === 'wine') found.push(`${guests[d.indexOf('coffee')]}, ${r[d.indexOf('coffee')]}`);
    }
    assert.deepEqual(found, [l.answer]);
  });
  test('2.6 the teeth give the false finish, and one more line on the old half gives the answer', () => {
    const a = view(A, 'key').teeth, b = view(B, 'key').teeth;
    for (const p of [A, B]) {
      assert.equal([...a, ...b].join(''), lock(p, 'door').falseAnswer);
      assert.equal([...a, ...b.map(n => n + 1)].join(''), lock(p, 'door').answer);
    }
  });
  test('the menu, title and intro do not tell the secret', () => {
    for (const p of [A, B]) assert.doesNotMatch([rooms[2].name, p.place, p.intro].join(' '), /19\d\d|today|year|same|past/i);
  });
}

// ---------- Room 3 ----------
{
  const { A, B } = rooms[3].players;
  const obj = (p, id) => p.objects.find(o => o.id === id);
  const view = (p, id, st) => (obj(p, id).states[st] || Object.values(obj(p, id).states)[0]).view;
  const lock = (p, id) => p.locks.find(l => l.id === id);

  test('3.1 the rear view reversed gives the answer; not reversed gives the false finish', () => {
    const symbols = view(A, 'camera').symbols, heights = view(B, 'camera').heights, order = lock(A, 'power').symbols;
    const code = h => order.map(s => h[symbols.indexOf(s)]).join('');
    assert.equal(lock(B, 'power').symbols, undefined);
    for (const p of [A, B]) {
      assert.equal(code([...heights].reverse()), lock(p, 'power').answer);
      assert.equal(code(heights), lock(p, 'power').falseAnswer);
    }
  });
  test('3.2 the maze is the drawing in the spec, and its shortest path has 12 moves', () => {
    const maze = lock(B, 'drone').maze;
    const drawing = `
+---+---+---+---+---+
|   |             X |
+   +---+   +---+---+
|       |           |
+---+   +   +---+   +
|   |   |   |       |
+   +   +---+   +   +
|   |           |   |
+   +---+---+---+   +
| S                 |
+---+---+---+---+---+`.trim().split('\n');
    const open = [];
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
      const n = (a, b) => 'ABCDE'[a] + (b + 1);
      if (x < 4 && drawing[y * 2 + 1][x * 4 + 4] === ' ') open.push(n(x, y) + '-' + n(x + 1, y));
      if (y < 4 && drawing[y * 2 + 2][x * 4 + 2] === ' ') open.push(n(x, y) + '-' + n(x, y + 1));
    }
    assert.deepEqual([...maze.open].sort(), open.sort());
    assert.equal(view(A, 'map', 'on').maze, maze);
    let paths = [''], goal = [];
    const seen = new Set([maze.start]);
    while (!goal.length) {
      paths = paths.flatMap(p => [...'UDLR'].map(m => p + m)).filter(p => Locks.mazeWalk(maze, p));
      goal = paths.filter(p => Locks.mazeWalk(maze, p) === maze.goal);
      paths = paths.filter(p => { const a = Locks.mazeWalk(maze, p); return !seen.has(a) && seen.add(a); });
    }
    assert.deepEqual(goal, [lock(B, 'drone').answer]);
    assert.equal(goal[0].length, 12);
    assert.equal(Locks.mazeWalk(maze, 'UUU'), null);
  });
  test('3.3 the messages have exactly one solution', () => {
    const says = { // what each message claims; true = safe
      'Valve 1 is safe.': v => v[1], 'Exactly three valves are safe.': v => v.filter(Boolean).length === 3,
      'Valves 2 and 3 are both safe.': v => v[2] && v[3], 'If valve 1 is dangerous, valve 3 is safe.': v => v[1] || v[3],
      'Valve 4 is dangerous.': v => !v[4],
    };
    const messages = [...view(A, 'mara', 'on').items, ...view(B, 'mara', 'on').items].filter(m => says[m.text]);
    assert.equal(messages.length, 5);
    const found = [];
    for (let n = 0; n < 32; n++) {
      const v = [false, ...[0, 1, 2, 3, 4].map(b => !!(n >> b & 1))];
      if (messages.every(m => !!says[m.text](v) === (m.gap === undefined))) found.push([1, 2, 3, 4, 5].filter(i => v[i]).join());
    }
    assert.deepEqual(found, [lock(A, 'valves').answer]);
    const gap = (p, id, st) => view(p, id, st).items.map(m => m.gap !== undefined);
    assert.deepEqual(gap(B, 'mara', 'on'), [true, false, true]);
    assert.deepEqual([gap(A, 'lastmessage'), gap(B, 'lastmessage'), gap(B, 'mara', 'fixed')], [[true], [true], [false]]);
    assert.deepEqual(view(B, 'oldmessages'), view(B, 'mara', 'on'));
  });
  test('3.4 the calls and depths give the freezer word', () => {
    const animals = view(B, 'animals').items;
    assert.equal(new Set(Object.values(animals)).size, 6);
    const depth = c => Number(c.depth.replace(/\D/g, ''));
    const word = [...view(A, 'radio').calls].sort((a, b) => depth(b) - depth(a)).map(c => Object.keys(animals).find(n => animals[n] === c.shape)[0]).join('');
    assert.equal(word, lock(B, 'freezer').answer);
  });
  test('3.5 back 3 gives the answer and back 5 gives the false finish', () => {
    const [, hour, code] = view(A, 'radio').message.match(/(\d\d):00\. ([A-Z ]+)\./);
    const back = n => code.replace(/[A-Z]/g, c => String.fromCharCode(65 + (c.charCodeAt(0) - 65 - n + 26) % 26));
    assert.equal(back(hour - 2), lock(A, 'panel').answer);
    assert.equal(back(+hour), lock(A, 'panel').falseAnswer);
  });
  test('3.6 the chips have exactly one solution', () => {
    const l = lock(B, 'rack');
    const ok = permutations(l.items.map(i => i.id)).filter(o => {
      const n = c => o.indexOf(c) + 1;
      return n('shell') % 2 === 0 && n('coral') !== 1 && n('coral') !== 5 && n('pearl') > n('anchor')
        && Math.abs(n('anchor') - n('shell')) === 2 && Math.abs(n('pearl') - n('shell')) !== 1;
    });
    assert.equal(ok.length, 1);
    assert.equal(Locks.check(l, ok[0].map((c, i) => c + ':' + (i + 1)).join(',')), 'open');
  });
  test('3.7 there is only one way within 13 minutes', () => {
    const { ways, rooms: places } = view(A, 'plan'), found = [];
    assert.equal(ways.length, 11);
    const go = (at, minutes, path) => {
      if (at === 'Pods' && path.includes('Store')) found.push([path.slice(1).map(r => r[0]).join(''), minutes]);
      for (const [a, b, m] of ways) for (const [x, y] of [[a, b], [b, a]]) {
        if (x !== at || y === 'Pump Room' || minutes + m > 13 || [x, y].sort().join() === 'Pods,Store') continue;
        go(y, minutes + m, [...path, y]);
      }
    };
    go('Lab', 0, ['Lab']);
    assert.equal(Object.keys(places).length, 7);
    assert.deepEqual(found, [[lock(A, 'route').answer, 12]]);
    assert.equal(lock(B, 'route').answer, lock(A, 'route').answer);
  });
  test('3.8 each code is on the other screen; your own code is not a wrong answer', () => {
    assert.equal(view(A, 'podbuttons').code, lock(B, 'podlock').answer);
    assert.equal(view(B, 'podbuttons').code, lock(A, 'podlock').answer);
    const s = E.newState(), result = E.submit(A, s, 'podlock', view(A, 'podbuttons').code, 0);
    assert.equal(result.result, 'notice');
    assert.equal(result.text, 'This code is for your friend.');
    assert.equal(s.wrong, 0);
  });
  test('the menu, intro and hints 1 and 2 do not explain the rings', () => {
    assert.doesNotMatch([rooms[3].name, A.intro, B.intro, ...rooms[3].hints[1], ...rooms[3].hints[2]].join(' '), /ring|gap|false|lie|lying/i);
  });
}

console.log(`\n${count} tests passed`);
