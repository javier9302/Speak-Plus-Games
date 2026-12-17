// Editing the boxes of a word: used by the server (which decides) and by the
// tablet (which shows the key at once, then the server's state replaces it).
// It never needs the word: only which boxes are locked (right letters, spaces).
//
//   box = { locked: boolean[], typed: (string|null)[], cursor: number }
//   typed[i] is the letter the kid put in an open box, not checked yet.

const open = (box, i) => i >= 0 && i < box.locked.length && !box.locked[i];

/** First open, empty box from `from` onwards (wraps round). -1 when all are full. */
export function nextEmpty(box, from = 0) {
  const n = box.locked.length;
  for (let k = 0; k < n; k++) {
    const i = (from + k) % n;
    if (open(box, i) && !box.typed[i]) return i;
  }
  return -1;
}

/** Every open box has a letter: the word can be sent. */
export function isFull(box) {
  return box.locked.every((l, i) => l || box.typed[i]);
}

/** Put a letter in the box under the cursor, then move to the next empty box. */
export function typeIn(box, ch) {
  if (!open(box, box.cursor)) box.cursor = nextEmpty(box);
  if (!open(box, box.cursor)) return false;
  box.typed[box.cursor] = ch;
  const next = nextEmpty(box, box.cursor + 1);
  if (next >= 0) box.cursor = next;
  return true;
}

/** ⌫: clear the box under the cursor, or else the last filled box before it. */
export function eraseOne(box) {
  if (open(box, box.cursor) && box.typed[box.cursor]) {
    box.typed[box.cursor] = null;
    return true;
  }
  for (let i = Math.min(box.cursor, box.locked.length) - 1; i >= 0; i--) {
    if (open(box, i) && box.typed[i]) {
      box.typed[i] = null;
      box.cursor = i;
      return true;
    }
  }
  return false;
}

/** Tap on a box: the cursor goes there (only open boxes). */
export function selectBox(box, i) {
  if (!open(box, i) || box.cursor === i) return false;
  box.cursor = i;
  return true;
}
