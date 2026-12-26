// Lock types. Each type checks a value here and builds its controls in the page.
// To add a type: add an entry with clean() and build().
(function (root) {
  const cleanText = v => String(v).replace(/\s+/g, '').toUpperCase();

  // Shared by "digits" and "letters": boxes to fill, our own keypad and the real keyboard.
  // (No <input>: it would open the tablet's keyboard, often with Japanese input.)
  function buildCode(rows, pattern) {
    return function (lock, ui) {
      let value = '';
      const slots = ui.el('div', { class: 'slots', role: 'status', 'aria-label': 'Your answer' });
      const open = ui.el('button', { class: 'btn btn-main', type: 'button', onclick: send }, 'Open');
      const del = ui.el('button', { class: 'btn', type: 'button', onclick: erase }, 'Delete');
      const keys = ui.el('div', { class: 'keys keys-' + lock.type }, rows.map(row =>
        ui.el('div', { class: 'keyrow' }, row.split('').map(ch =>
          ui.el('button', { class: 'key', type: 'button', onclick: () => add(ch) }, ch)))));
      let busy = false;

      function draw() {
        slots.textContent = '';
        for (let i = 0; i < lock.length; i++) {
          slots.append(ui.el('span', { class: 'slot' + (i === value.length ? ' next' : '') }, value[i] || '\u00a0'));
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
    place: {
      clean: v => String(v).replace(/\s+/g, '').toLowerCase().split(',').sort().join(','),
      build(lock, ui) {
        const at = {};
        let held = null, busy = false;
        const items = lock.items.map(i => ui.el('button', { class: 'choice-btn item', type: 'button', onclick: () => take(i.id) },
          ui.el('b', {}, i.label), ui.el('span')));
        const places = lock.places.map(p => ui.el('button', { class: 'choice-btn', type: 'button', onclick: () => put(p.id) }, p.label));
        const { send, actions } = sender(lock, ui, () => Object.keys(at).map(i => i + ':' + at[i]).join(','));
        function draw() {
          items.forEach((b, n) => {
            const id = lock.items[n].id, p = lock.places.find(x => x.id === at[id]);
            b.setAttribute('aria-pressed', String(held === id));
            b.lastChild.textContent = held === id ? 'In your hand' : p ? '→ ' + p.label : 'Not hidden';
            b.classList.toggle('done', !!p);
            b.disabled = busy;
          });
          places.forEach(b => { b.disabled = busy || !held; });
          send.disabled = busy || !Object.keys(at).length;
        }
        // Tapping an object again puts it down; tapping a hidden one takes it back
        function take(id) { delete at[id]; held = held === id ? null : id; ui.clearNote(); draw(); }
        function put(place) { at[held] = place; held = null; ui.clearNote(); draw(); }
        const body = ui.el('div', {}, ui.el('div', { class: 'choice-row' }, items), ui.el('div', { class: 'choice-row places' }, places));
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
          ui.el('p', { class: 'choice-label' }, g.label), ui.el('div', { class: 'choice-row' }, rows[n]))));
        draw();
        return { top: [actions], body: [body], shakeTarget: body, setBusy(b) { busy = b; draw(); }, reset() {}, key: () => false };
      },
    },
  };

  // 'open' | 'false' (the false finish) | 'wrong'
  function check(lock, value) {
    const clean = TYPES[lock.type].clean, v = clean(value);
    if (v === clean(lock.answer)) return 'open';
    if (lock.falseAnswer !== undefined && v === clean(lock.falseAnswer)) return 'false';
    return 'wrong';
  }

  root.EscapeLocks = { TYPES, check };
})(typeof window !== 'undefined' ? window : globalThis);
