// Rules of every room: progress, reveals, lock results, hints and saving. No DOM and no room text.
// What is visible is always worked out from the list of opened locks, so a saved game cannot break.
(function (root) {
  const REST_MS = 20000, WRONG_LIMIT = 3;
  const FALSE_TEXT = 'Click... but it does not open. Something is missing.';

  const newState = () => ({ v: 1, startedAt: 0, finishedAt: 0, introSeen: false, endSeen: false,
    solved: [], fresh: [], drafts: {}, tries: {}, hints: {}, wrong: 0 });

  // Saving: one entry per room and player. The game still works if storage is blocked.
  const keyFor = (roomId, player) => `escape-rooms-v1-${roomId}-${player}`;
  function load(roomId, player) {
    try {
      const s = JSON.parse(localStorage.getItem(keyFor(roomId, player)));
      if (s && s.v === 1 && Array.isArray(s.solved)) return Object.assign(newState(), s);
    } catch (e) { /* storage blocked or broken: start fresh */ }
    return newState();
  }
  function save(roomId, player, state) {
    try { localStorage.setItem(keyFor(roomId, player), JSON.stringify(state)); return true; } catch (e) { return false; }
  }
  function clear(roomId, player) {
    try { localStorage.removeItem(keyFor(roomId, player)); return true; } catch (e) { return false; }
  }

  const lockOf = (screen, id) => screen.locks.find(l => l.id === id);
  const isSolved = (state, id) => state.solved.includes(id);

  // State of one object: 'hidden', or a key of object.states
  function objectState(screen, state, object) {
    let now = object.start;
    for (const lock of screen.locks) {
      if (!isSolved(state, lock.id)) continue;
      if (lock.reveal && lock.reveal.includes(object.id)) now = Object.keys(object.states)[0];
      if (lock.set && lock.set[object.id]) now = lock.set[object.id];
    }
    return now;
  }

  // The lock a tap on this object opens now, or null
  function activeLock(screen, state, object) {
    const now = objectState(screen, state, object);
    if (now === 'hidden' || !object.lock || object.states[now].noLock || isSolved(state, object.lock)) return null;
    return lockOf(screen, object.lock);
  }

  // Puzzle number of the first closed lock on this screen, or 0 when all are open
  function currentPuzzle(screen, state) {
    const next = screen.locks.find(l => !isSolved(state, l.id));
    return next ? next.puzzle : 0;
  }

  const restLeft = (state, lockId, now) => {
    const t = state.tries[lockId];
    return t && t.restUntil ? Math.min(REST_MS, Math.max(0, t.restUntil - now)) : 0;
  };

  // Try an answer. Returns { result: 'open' | 'false' | 'wrong' | 'notice' | 'resting', text? }
  function submit(screen, state, lockId, value, now) {
    if (isSolved(state, lockId)) return { result: 'open' };
    if (restLeft(state, lockId, now)) return { result: 'resting' };
    const lock = lockOf(screen, lockId);
    if (lock.notices && lock.notices[value]) return { result: 'notice', text: lock.notices[value] }; // not counted as wrong
    const result = root.EscapeLocks.check(lock, value);
    const t = state.tries[lockId] = state.tries[lockId] || { row: 0, restUntil: 0 };
    if (result === 'false') return { result, text: lock.falseText || FALSE_TEXT }; // not counted as wrong
    if (result === 'wrong') {
      state.wrong++;
      if (++t.row >= WRONG_LIMIT) { t.row = 0; t.restUntil = now + REST_MS; }
      return { result };
    }
    state.solved.push(lockId);
    if (lock.reveal) state.fresh.push(...lock.reveal);
    if (screen.locks.every(l => isSolved(state, l.id))) state.finishedAt = now;
    return { result };
  }

  // Open the next hint of a puzzle. Returns how many are open now.
  function openHint(room, state, puzzle) {
    state.hints[puzzle] = Math.min((state.hints[puzzle] || 0) + 1, room.hints[puzzle].length);
    return state.hints[puzzle];
  }
  const hintsOpened = state => Object.values(state.hints).reduce((a, b) => a + b, 0);

  root.EscapeEngine = { REST_MS, WRONG_LIMIT, FALSE_TEXT, newState, keyFor, load, save, clear, lockOf, isSolved,
    objectState, activeLock, currentPuzzle, restLeft, submit, openHint, hintsOpened };
})(typeof window !== 'undefined' ? window : globalThis);
