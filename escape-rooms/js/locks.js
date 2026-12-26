// Lock types. Each type checks a value here and builds its controls in the page.
// To add a type: add an entry with clean() and build().
(function (root) {
  const cleanText = v => String(v).replace(/\s+/g, '').toUpperCase();

  // Shared by "digits" and "letters": boxes to fill, our own keypad and the real keyboard.
  // (No <input>: it would open the tablet's keyboard, often with Japanese input.)
  function buildCode(rows, pattern) {
    return function (lock, ui) {
      let value = '';
      const slots = ui.el('div', { class: 'slots' + (lock.length > 6 ? ' many' : ''), role: 'status', 'aria-label': 'Your answer' });
      const open = ui.el('button', { class: 'btn btn-main', type: 'button', onclick: send }, 'Open');
      const del = ui.el('button', { class: 'btn', type: 'button', onclick: erase }, 'Delete');
      const keys = ui.el('div', { class: 'keys keys-' + lock.type }, rows.map(row =>
        ui.el('div', { class: 'keyrow' }, row.split('').map(ch =>
          ui.el('button', { class: 'key', type: 'button', onclick: () => add(ch) }, ch)))));
      let busy = false;

      function draw() {
        slots.textContent = '';
        for (let i = 0; i < lock.length; i++) {
          const slot = ui.el('span', { class: 'slot' + (i === value.length ? ' next' : '') + (lock.spaceAfter === i + 1 ? ' space' : '') }, value[i] || '\u00a0');
          if (!lock.symbols) { slots.append(slot); continue; }
          const symbol = ui.el('span', { class: 'slot-symbol' });
          symbol.innerHTML = root.EscapeViews.icon(lock.symbols[i]);
          slots.append(ui.el('span', {}, symbol, slot));
        }
        open.disabled = busy || value.length < lock.length;
        del.disabled = busy || !value;
        keys.querySelectorAll('button').forEach(b => { b.disabled = busy; });
      }
      function add(ch) { if (!busy && value.length < lock.length) { value += ch; ui.clearNote(); draw(); } }
      function erase() { if (!busy && value) { value = value.slice(0, -1); ui.clearNote(); draw(); } }
      function send() { if (!busy && value.length === lock.length) ui.submit(value); }
      draw();
      return {
        top: [slots, ui.el('div', { class: 'actions' }, del, open)],
        body: [keys],
        shakeTarget: slots,
        setBusy(b) { busy = b; draw(); },
        reset() { value = ''; draw(); },
        key(e) {
          // e.code also works when a Japanese keyboard is switched on
          const ch = /^(Digit|Numpad)\d$/.test(e.code) ? e.code.slice(-1) : /^Key[A-Z]$/.test(e.code) && e.key.length !== 1 ? e.code.slice(3) : e.key.toUpperCase();
          if (e.key === 'Backspace') { erase(); return true; }
          if (e.key === 'Enter') { send(); return true; }
          if (ch.length === 1 && pattern.test(ch)) { add(ch); return true; }
          return false;
        },
      };
    };
  }

  // The button that checks an answer in the locks without a keypad
  function sender(lock, ui, value) {
    const send = ui.el('button', { class: 'btn btn-main', type: 'button', onclick: () => ui.submit(value()) }, lock.button);
    return { send, actions: ui.el('div', { class: 'actions' }, send) };
  }

  const cleanList = v => String(v).replace(/\s+/g, '').toLowerCase().split(',').sort().join(',');

  // Grid of squares with walls. Squares are "A5"; moves are U, D, L, R.
  const STEP = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };
  const pos = square => [square.charCodeAt(0) - 65, Number(square.slice(1)) - 1];
  const square = (x, y) => String.fromCharCode(65 + x) + (y + 1);
  function mazeStep(maze, from, move) { // the next square, or null for a wall
    const [x, y] = pos(from), [dx, dy] = STEP[move], to = square(x + dx, y + dy);
    return maze.open.includes(from + '-' + to) || maze.open.includes(to + '-' + from) ? to : null;
  }
  function mazeWalk(maze, moves) { // where the moves end, or null after hitting a wall
    let at = maze.start;
    for (const m of moves) { at = STEP[m] ? mazeStep(maze, at, m) : null; if (!at) return null; }
    return at;
  }

  const TYPES = {
    digits: { clean: cleanText, build: buildCode(['12345', '67890'], /[0-9]/) },
    letters: { clean: cleanText, build: buildCode(['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'], /[A-Z]/) },

    // Pull every item in the right order. The value is "id,id,id".
    order: {
      clean: v => String(v).replace(/\s+/g, '').toLowerCase(),
      build(lock, ui) {
        let pulled = [], busy = false;
        const buttons = lock.items.map(item => ui.el('button', {
          class: 'lever', type: 'button', onclick: () => pull(item.id),
        }, ui.el('span', { class: 'lever-slot' }, ui.el('span', { class: 'lever-arm', style: 'background:' + item.color })),
        ui.el('span', { class: 'lever-name' }, item.label), ui.el('span', { class: 'lever-n' })));
        const row = ui.el('div', { class: 'levers' }, buttons);
        function draw() {
          buttons.forEach((b, i) => {
            const n = pulled.indexOf(lock.items[i].id) + 1;
            b.classList.toggle('pulled', n > 0);
            b.querySelector('.lever-n').textContent = n ? 'Pulled: ' + n : 'Not pulled';
            b.disabled = busy;
          });
        }
        function pull(id) {
          if (busy || pulled.includes(id)) return;
          pulled.push(id);
          ui.clearNote();
          draw();
          if (pulled.length === lock.items.length) ui.submit(pulled.join(','));
        }
        draw();
        return {
          top: [], body: [row], shakeTarget: row,
          setBusy(b) { busy = b; draw(); },
          reset() { pulled = []; draw(); },
          key: () => false,
        };
      },
    },

    // Clock hands in 5-minute steps. The value is "h:mm".
    clock: {
      clean: cleanText,
      build(lock, ui) {
        const [h, m] = lock.start.split(':').map(Number);
        let t = h % 12 * 60 + m, busy = false;
        const face = ui.el('div', { class: 'clock-face' });
        const read = ui.el('p', { class: 'clock-read', role: 'status' });
        const button = (label, d) => ui.el('button', { class: 'btn', type: 'button', onclick: () => move(d) }, label);
        const steps = [button('− 1 hour', -60), button('+ 1 hour', 60), button('− 5 min', -5), button('+ 5 min', 5)];
        const { send, actions } = sender(lock, ui, () => value());
        const value = () => `${Math.floor(t / 60) || 12}:${String(t % 60).padStart(2, '0')}`;
        function draw() {
          face.innerHTML = root.EscapeViews.clockSVG(value());
          read.textContent = value();
          [...steps, send].forEach(b => { b.disabled = busy; });
        }
        function move(d) { if (busy) return; t = (t + d + 720) % 720; ui.clearNote(); draw(); }
        const KEYS = { ArrowRight: 5, ArrowLeft: -5, ArrowUp: 60, ArrowDown: -60 };
        draw();
        return {
          top: [read, actions], body: [ui.el('div', { class: 'clock-set' }, face, ui.el('div', { class: 'clock-steps' }, steps))],
          shakeTarget: face,
          setBusy(b) { busy = b; draw(); },
          reset() {}, // keep the hands where they are
          key(e) {
            if (KEYS[e.key]) { move(KEYS[e.key]); return true; }
            if (e.key === 'Enter') { send.click(); return true; }
            return false;
          },
        };
      },
    },

    // Put objects in places. The value is "object:place,object:place"; the order does not matter.
    // single: true = one object in each place, and all of them must be placed.
    place: {
      clean: cleanList,
      build(lock, ui) {
        const at = Object.assign({}, ui.draft());
        let held = null, busy = false;
        const items = lock.items.map(i => ui.el('button', { class: 'choice-btn item', type: 'button', onclick: () => take(i.id) },
          ui.el('b', {}, i.label), ui.el('span')));
        const places = lock.places.map(p => ui.el('button', { class: 'choice-btn', type: 'button', onclick: () => put(p.id) },
          p.label, ...(lock.single ? [ui.el('span')] : [])));
        const { send, actions } = sender(lock, ui, () => Object.keys(at).map(i => i + ':' + at[i]).join(','));
        function draw() {
          items.forEach((b, n) => {
            const id = lock.items[n].id, p = lock.places.find(x => x.id === at[id]);
            b.setAttribute('aria-pressed', String(held === id));
            b.lastChild.textContent = held === id ? 'In your hand' : p ? '→ ' + p.label : lock.empty || 'Not hidden';
            b.classList.toggle('done', !!p);
            b.disabled = busy;
          });
          places.forEach((b, n) => {
            b.disabled = busy || !held;
            const inside = lock.single && lock.items.find(i => at[i.id] === lock.places[n].id);
            if (lock.single) b.lastChild.textContent = inside ? inside.label : '–';
          });
          send.disabled = busy || Object.keys(at).length < (lock.single ? lock.items.length : 1);
          ui.draft(at);
        }
        // Tapping an object again puts it down; tapping a hidden one takes it back
        function take(id) { delete at[id]; held = held === id ? null : id; ui.clearNote(); draw(); }
        function put(place) {
          if (lock.single) for (const id in at) if (at[id] === place) delete at[id];
          at[held] = place; held = null; ui.clearNote(); draw();
        }
        const cols = list => '--n:' + list.length;
        const body = ui.el('div', {}, ui.el('div', { class: 'choice-row', style: cols(items) }, items),
          ui.el('div', { class: 'choice-row places', style: cols(places) }, places));
        draw();
        return { top: [actions], body: [body], shakeTarget: body, setBusy(b) { busy = b; draw(); }, reset() {}, key: () => false };
      },
    },

    // One choice from each group. The value is "choice,choice".
    pick: {
      clean: cleanText,
      build(lock, ui) {
        const chosen = lock.groups.map(() => null);
        let busy = false;
        const rows = lock.groups.map((g, n) => g.options.map(o => ui.el('button', { class: 'choice-btn', type: 'button',
          onclick() { chosen[n] = o; ui.clearNote(); draw(); } }, o)));
        const { send, actions } = sender(lock, ui, () => chosen.join(','));
        function draw() {
          rows.forEach((r, n) => r.forEach((b, i) => {
            b.setAttribute('aria-pressed', String(chosen[n] === lock.groups[n].options[i]));
            b.disabled = busy;
          }));
          send.disabled = busy || chosen.includes(null);
        }
        const body = ui.el('div', {}, lock.groups.map((g, n) => ui.el('div', { role: 'group', 'aria-label': g.label },
          ui.el('p', { class: 'choice-label' }, g.label), ui.el('div', { class: 'choice-row', style: '--n:' + rows[n].length }, rows[n]))));
        draw();
        return { top: [actions], body: [body], shakeTarget: body, setBusy(b) { busy = b; draw(); }, reset() {}, key: () => false };
      },
    },

    // Switches that are on or off. The value is the list of the ones that are on.
    toggle: {
      clean: cleanList,
      build(lock, ui) {
        const on = new Set(ui.draft() || []);
        let busy = false;
        const buttons = lock.items.map(i => ui.el('button', { class: 'choice-btn item valve', type: 'button', onclick() {
          if (on.has(i)) on.delete(i); else on.add(i);
          ui.clearNote(); draw();
        } }, ui.el('b', {}, lock.itemLabel + ' ' + i), ui.el('i', { class: 'valve-wheel' }), ui.el('span')));
        const { send, actions } = sender(lock, ui, () => [...on].join(','));
        function draw() {
          buttons.forEach((b, n) => {
            const is = on.has(lock.items[n]);
            b.setAttribute('aria-pressed', String(is));
            b.lastChild.textContent = is ? lock.on : lock.off;
            b.disabled = busy;
          });
          send.disabled = busy;
          ui.draft([...on]);
        }
        const body = ui.el('div', { class: 'choice-row', style: '--n:' + buttons.length }, buttons);
        draw();
        return { top: [actions], body: [body], shakeTarget: body, setBusy(b) { busy = b; draw(); }, reset() {}, key: () => false };
      },
    },

    // Move through a grid without seeing its walls. The value is the list of moves; any way to the goal opens it.
    maze: {
      clean: cleanText,
      check: (lock, v) => mazeWalk(lock.maze, v) === lock.maze.goal,
      build(lock, ui) {
        let moves = ui.draft() || '', busy = false;
        if (!mazeWalk(lock.maze, moves)) moves = '';
        const grid = ui.el('div', { class: 'maze-grid' });
        const arrow = (m, label, sign) => ui.el('button', { class: 'btn arrow arrow-' + m, type: 'button', 'aria-label': label, onclick: () => go(m) }, sign);
        const arrows = [arrow('U', 'Up', '↑'), arrow('L', 'Left', '←'), arrow('R', 'Right', '→'), arrow('D', 'Down', '↓')];
        const body = ui.el('div', { class: 'maze-lock' }, grid, ui.el('div', { class: 'arrows' }, arrows));
        function draw() {
          grid.innerHTML = root.EscapeViews.mazeSVG(lock.maze, { drone: mazeWalk(lock.maze, moves) });
          arrows.forEach(b => { b.disabled = busy; });
        }
        function go(m) {
          if (busy) return;
          ui.clearNote();
          const to = mazeStep(lock.maze, mazeWalk(lock.maze, moves), m);
          moves = to ? moves + m : '';
          ui.draft(moves);
          draw();
          if (!to) ui.bump(lock.bump);
          else if (to === lock.maze.goal) ui.submit(moves);
        }
        const KEYS = { ArrowUp: 'U', ArrowDown: 'D', ArrowLeft: 'L', ArrowRight: 'R' };
        draw();
        return {
          top: [], body: [body], shakeTarget: grid,
          setBusy(b) { busy = b; draw(); }, reset() {},
          key(e) { if (!KEYS[e.key]) return false; go(KEYS[e.key]); return true; },
        };
      },
    },
  };

  // 'open' | 'false' (the false finish) | 'wrong'
  function check(lock, value) {
    const { clean, check: solved } = TYPES[lock.type], v = clean(value);
    if (solved) return solved(lock, v) ? 'open' : 'wrong';
    if (v === clean(lock.answer)) return 'open';
    if (lock.falseAnswer !== undefined && v === clean(lock.falseAnswer)) return 'false';
    return 'wrong';
  }

  root.EscapeLocks = { TYPES, check, mazeWalk };
})(typeof window !== 'undefined' ? window : globalThis);
