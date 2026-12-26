// The play page: draws the scene, close-ups, locks, hints and the ending. No room text here.
(function () {
  const E = window.EscapeEngine, L = window.EscapeLocks, V = window.EscapeViews;
  const q = new URLSearchParams(location.search);
  const room = (window.ESCAPE_ROOMS || {})[q.get('room')];
  const player = q.get('player');
  const screen = room && room.players[player];
  if (!screen) { location.replace('index.html'); return; }

  const $ = id => document.getElementById(id);
  const scene = $('scene'), overlay = $('overlay'), dialog = $('dialog');
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let state = E.load(room.id, player);
  const save = () => E.save(room.id, player, state);
  const byId = id => screen.objects.find(o => o.id === id);

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const k in attrs || {}) {
      if (k.startsWith('on')) n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k]);
    }
    n.append(...kids.flat(2));
    return n;
  }

  // ---------- Scene ----------
  function fit() {
    const box = $('stage').getBoundingClientRect();
    const k = Math.min(box.width / 1600, box.height / 900);
    scene.style.transform = `translate(${(box.width - 1600 * k) / 2}px, ${(box.height - 900 * k) / 2}px) scale(${k})`;
  }
  window.addEventListener('resize', fit);

  // Grey box with a label, or the picture of this state if the data has one
  function fill(node, st) {
    node.textContent = '';
    const label = el('span', { class: 'obj-label' }, V.words(st.label));
    if (!st.image) { node.append(label); return; }
    node.classList.add('has-image');
    node.append(el('img', { src: st.image, alt: V.words(st.label), draggable: 'false',
      onerror() { node.classList.remove('has-image'); this.replaceWith(label); } }));
  }

  const shownStates = {};
  function render(animate) {
    const active = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.id : null;
    scene.textContent = '';
    for (const o of screen.objects) {
      const name = E.objectState(screen, state, o);
      if (name === 'hidden') continue;
      const st = o.states[name], usable = st.view || E.activeLock(screen, state, o);
      const isNew = state.fresh.includes(o.id);
      const n = usable ? el('button', { type: 'button', onclick: () => openObject(o.id) }) : el('div');
      n.className = ['obj', st.big && 'big', st.labelAt === 'bottom' && 'label-bottom', isNew && 'fresh',
        animate && st.enter && shownStates[o.id] !== name && !calm() && 'enter-' + st.enter].filter(Boolean).join(' ');
      n.dataset.id = o.id;
      n.style.cssText = `left:${o.x}px;top:${o.y}px;width:${o.w}px;height:${o.h}px;--tilt:${st.tilt || 0}deg`;
      fill(n, st);
      if (isNew) n.append(el('span', { class: 'new-badge' }, 'New'));
      scene.append(n);
      shownStates[o.id] = name;
      if (o.id === active) n.focus({ preventScroll: true });
    }
    blinking = screen.objects.filter(o => o.blink && o.states.on).map(o => ({ o, last: null }));
    const p = E.currentPuzzle(screen, state);
    $('puzzle').textContent = p ? 'Puzzle ' + p : 'Door open';
  }

  // One clock for everything that moves: the lamp in the scene and the open close-up show the same moment
  let blinking = [], ticker = null;
  function tick() {
    const t = Date.now() - (state.startedAt || 0);
    for (const b of blinking) {
      const on = V.blinkOn(b.o.blink, t);
      if (on === b.last) continue;
      b.last = on;
      const n = scene.querySelector(`[data-id="${b.o.id}"]`);
      if (!n) continue;
      const st = b.o.states[on ? 'on' : 'off'];
      n.classList.toggle('lit', on);
      const img = n.querySelector('img');
      if (img && st.image) { if (img.getAttribute('src') !== st.image) img.setAttribute('src', st.image); }
    }
    if (ticker) ticker(t);
  }
  setInterval(tick, 50);

  function sceneEffect(name) {
    if (!name || calm()) return;
    scene.parentNode.classList.add('fx-' + name);
    setTimeout(() => scene.parentNode.classList.remove('fx-' + name), 1400);
  }

  let toastTimer;
  function toast(text) {
    $('toast').textContent = text;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 5000);
  }

  // ---------- Dialog (one at a time) ----------
  let dlg = null; // { onClose, key, returnTo, stay }
  function openDialog(title, content, opts = {}) {
    closeDialog();
    dlg = Object.assign({ returnTo: document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.id : null }, opts);
    scene.style.visibility = opts.stay ? 'hidden' : ''; // nothing to read before the game starts
    dialog.className = 'dialog ' + (opts.cls || '');
    dialog.textContent = '';
    const head = el('div', { class: 'dialog-head' }, el('h2', { id: 'dialog-title' }, V.words(title)));
    if (!opts.stay) head.append(el('button', { class: 'btn close', type: 'button', onclick: closeDialog }, 'Close'));
    dialog.append(head, ...[content].flat(2));
    overlay.hidden = false;
    dialog.scrollTop = 0;
    dialog.focus({ preventScroll: true });
  }
  function closeDialog() {
    if (!dlg) return;
    const old = dlg;
    dlg = null; ticker = null;
    scene.style.visibility = '';
    overlay.hidden = true;
    dialog.textContent = '';
    const back = old.returnTo && scene.querySelector(`button[data-id="${old.returnTo}"]`);
    if (back) back.focus({ preventScroll: true });
    if (old.onClose) old.onClose();
  }
  overlay.addEventListener('click', e => { if (e.target === overlay && dlg && !dlg.stay) closeDialog(); });
  document.addEventListener('keydown', e => {
    if (!dlg || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape' && !dlg.stay) { closeDialog(); return; }
    if (e.key === 'Tab') {
      const f = [...dialog.querySelectorAll('button:not(:disabled), a[href]')];
      if (!f.length) { e.preventDefault(); return; }
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
      return;
    }
    if (e.key === 'Enter' && document.activeElement !== dialog && dialog.contains(document.activeElement)) return; // presses that button
    if (dlg.key && dlg.key(e)) e.preventDefault();
  });
  // A tap must not move the focus to a key: after it, Enter still means "Open"
  dialog.addEventListener('mousedown', e => { if (e.target.closest('.key, .actions .btn')) e.preventDefault(); });

  // ---------- Close-ups and locks ----------
  function openObject(id) {
    const o = byId(id);
    if (state.fresh.includes(id)) { state.fresh = state.fresh.filter(x => x !== id); save(); render(); }
    const lock = E.activeLock(screen, state, o);
    if (lock) { openLock(lock); return; }
    const st = o.states[E.objectState(screen, state, o)];
    if (!st.view) return;
    if (st.view.type === 'ending') { showEnding(); return; }
    const box = el('div', { class: 'view view-' + st.view.type });
    const move = V.VIEWS[st.view.type](st.view, box, o, { el, draft: draftOf(o.id), sound: window.EscapeSound });
    openDialog(st.big ? '' : st.label, box, { cls: 'closeup' });
    ticker = move || null;
    tick();
  }

  // What the player did but did not send yet (drone, chips, wheel): it survives a refresh
  const draftOf = id => value => {
    if (value === undefined) return state.drafts[id];
    const before = JSON.stringify(state.drafts[id]), after = JSON.stringify(value);
    if (before !== after) { state.drafts[id] = JSON.parse(after); save(); }
    return value;
  };

  function openLock(lock) {
    const dial = el('div', { class: 'dial', 'aria-hidden': 'true' }, el('span'));
    const note = el('p', { class: 'note', 'aria-live': 'polite' });
    let controls, restTimer, done = false;
    const clearNote = () => { note.textContent = ''; note.className = 'note'; };

    // Play a CSS animation again from the start
    const play = (node, cls, ms) => {
      node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls);
      setTimeout(() => node.classList.remove(cls), ms);
    };

    function rest() {
      const left = E.restLeft(state, lock.id, Date.now());
      clearInterval(restTimer);
      if (!left) return;
      controls.setBusy(true);
      const show = () => {
        const ms = E.restLeft(state, lock.id, Date.now());
        if (!ms) { clearInterval(restTimer); clearNote(); controls.setBusy(false); return; }
        const text = 'The lock is resting: ' + Math.ceil(ms / 1000);
        if (note.textContent !== text) { note.textContent = text; note.className = 'note resting'; }
      };
      show();
      restTimer = setInterval(show, 200);
    }

    function submit(value) {
      if (done) return;
      const r = E.submit(screen, state, lock.id, value, Date.now());
      save();
      if (r.result === 'open') {
        done = true;
        controls.setBusy(true);
        dial.classList.add('opened');
        note.textContent = 'Open!';
        note.className = 'note opened';
        setTimeout(() => { if (dlg && dlg.lock === lock) closeDialog(); }, 1300);
      } else if (r.result === 'false') {
        // The false finish: a slow half-turn that springs back, and a message that stays
        controls.setBusy(true);
        play(dial, 'half', 1700);
        play(dialog, 'false-finish', 1700);
        note.textContent = r.text;
        note.className = 'note false';
        setTimeout(() => { if (!E.restLeft(state, lock.id, Date.now())) { controls.setBusy(false); controls.reset(); } }, 1700);
      } else if (r.result === 'notice') {
        note.textContent = r.text;
        note.className = 'note notice';
        controls.reset();
      } else if (r.result === 'wrong') {
        play(controls.shakeTarget, 'wrong', 450);
        controls.setBusy(true);
        setTimeout(() => { controls.setBusy(false); controls.reset(); rest(); }, 450);
      }
    }

    // Something went wrong on the way, but it is not a wrong answer
    function bump(text) { play(controls.shakeTarget, 'wrong', 450); note.textContent = text; note.className = 'note notice'; }

    controls = L.TYPES[lock.type].build(lock, { el, submit, clearNote, bump, draft: draftOf(lock.id) });
    openDialog(lock.title, [
      el('div', { class: 'lock-top' }, dial, lock.button ? el('p', { class: 'prompt-in' }, lock.prompt) : '', controls.top),
      note, controls.body,
    ], {
      cls: 'lock lock-' + lock.type, lock,
      key: e => !done && controls.key(e),
      onClose() { clearInterval(restTimer); if (done) afterOpen(lock); },
    });
    if (!lock.button) dialog.querySelector('h2').after(el('p', { class: 'prompt' }, lock.prompt));
    rest();
  }

  function afterOpen(lock) {
    render(true);
    sceneEffect(lock.effect);
    if (lock.message) toast(lock.message);
    if (state.finishedAt) setTimeout(endWhenFree, lock.effect ? 4000 : 400);
  }
  // Give the player time to see what changed, and never cover a close-up that is open
  function endWhenFree() { if (dlg) setTimeout(endWhenFree, 600); else if (!state.endSeen) showEnding(); }

  // ---------- Ending ----------
  function showEnding() {
    state.endSeen = true; save();
    const s = Math.round((state.finishedAt - state.startedAt) / 1000);
    const fact = (name, value) => el('div', {}, el('dt', {}, name), el('dd', {}, String(value)));
    // A newspaper headline that changes while the player reads it
    const news = screen.endingNews, headline = news && el('p', { class: 'headline', 'aria-live': 'polite' }, news.before);
    if (news) setTimeout(() => { headline.classList.add('changed'); headline.textContent = news.after; }, 2800);
    openDialog('You are out!', [
      screen.ending ? el('p', { class: 'story' }, screen.ending) : '',
      headline || '',
      screen.partnerMayBeLocked ? el('p', { class: 'stay' }, 'Your door is open. Stay and help your friend.') : '',
      el('dl', { class: 'stats' },
        fact('Time', `${Math.floor(s / 60)} min ${s % 60} s`),
        fact('Hints opened', E.hintsOpened(state)), fact('Wrong answers', state.wrong)),
    ], { cls: 'ending' });
  }

  // ---------- Help my friend ----------
  function helpMenu() {
    openDialog('Help my friend', [
      el('p', { class: 'prompt' }, 'Which puzzle number is your friend working on?'),
      el('div', { class: 'choices' }, Object.keys(room.hints).map(n =>
        el('button', { class: 'btn choice', type: 'button', onclick: () => showHints(n, true) }, n))),
    ], { cls: 'help' });
  }
  function showHints(n, first) {
    if (first && !state.hints[n]) { E.openHint(room, state, n); save(); }
    const open = state.hints[n], all = room.hints[n];
    openDialog('Puzzle ' + n, [
      el('p', { class: 'prompt' }, 'Do not show your screen. Explain the hint to your friend.'),
      el('ol', { class: 'hints' }, all.slice(0, open).map(h => el('li', {}, h))),
      el('div', { class: 'row' },
        el('button', { class: 'btn', type: 'button', onclick: helpMenu }, 'Back'),
        open < all.length ? el('button', { class: 'btn btn-main', type: 'button', onclick() { E.openHint(room, state, n); save(); showHints(n); } }, 'Open hint ' + (open + 1)) : ''),
    ], { cls: 'help' });
  }

  function askRestart() {
    openDialog('Start again?', [
      el('p', { class: 'prompt' }, 'You will lose your progress on this device.'),
      el('div', { class: 'row' },
        el('button', { class: 'btn btn-main', type: 'button', onclick: closeDialog }, 'No, keep playing'),
        el('button', { class: 'btn', type: 'button', onclick() { E.clear(room.id, player); state = E.newState(); begin(); } }, 'Yes, start again')),
    ], { cls: 'help' });
  }

  // ---------- Start ----------
  function begin() {
    closeDialog();
    for (const k in shownStates) delete shownStates[k];
    render();
    if (!state.startedAt) showRules();
    else if (!state.introSeen) showIntro();
    else if (state.finishedAt && !state.endSeen) showEnding();
  }
  function showRules() {
    openDialog(`${room.name}: Player ${player}`, [
      el('ol', { class: 'rules' }, ['Do not show your screen.', 'Describe what you see.', 'Ask questions.'].map(r => el('li', {}, r))),
      el('div', { class: 'row' },
        el('a', { class: 'btn', href: 'index.html' }, 'Back'),
        el('button', { class: 'btn btn-main', type: 'button', onclick() { state.startedAt = Date.now(); save(); showIntro(); } }, 'Start')),
    ], { cls: 'start', stay: true });
  }
  function showIntro() {
    openDialog(screen.place, [
      el('p', { class: 'story' }, screen.intro),
      el('div', { class: 'row' }, el('button', { class: 'btn btn-main', type: 'button', onclick() { state.introSeen = true; save(); closeDialog(); } }, 'Look around')),
    ], { cls: 'start', stay: true });
  }

  $('who').textContent = `Player ${player}`;
  $('help').addEventListener('click', helpMenu);
  $('again').addEventListener('click', askRestart);
  // The teacher page can reset this room in another tab
  window.addEventListener('storage', e => { if (e.key === E.keyFor(room.id, player) && !e.newValue) { state = E.newState(); begin(); } });
  document.title = room.name + ': Player ' + player;
  fit();
  begin();
})();
