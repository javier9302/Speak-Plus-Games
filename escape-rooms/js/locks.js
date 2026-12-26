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
