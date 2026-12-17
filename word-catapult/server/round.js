// The word round: one timer for everybody, and the letter-by-letter check.

import { isTypeable, emptyRound } from './players.js';
import { nextEmpty, isFull } from '../public/shared/spell.js';
export { typeIn, eraseOne, selectBox } from '../public/shared/spell.js';

/** Timer that can be paused. All times in ms. */
export class RoundTimer {
  constructor(durationMs, onEnd) {
    this.durationMs = durationMs;
    this.onEnd = onEnd;
    this.remainingMs = durationMs;
    this.endsAt = null;
    this.paused = false;
    this.handle = null;
  }

  start(now = Date.now()) {
    this.endsAt = now + this.remainingMs;
    this.paused = false;
    clearTimeout(this.handle);
    this.handle = setTimeout(() => this.onEnd(), this.remainingMs);
  }

  pause(now = Date.now()) {
    if (this.paused || this.endsAt == null) return;
    this.remainingMs = Math.max(0, this.endsAt - now);
    this.endsAt = null;
    this.paused = true;
    clearTimeout(this.handle);
  }

  resume(now = Date.now()) {
    if (!this.paused) return;
    this.start(now);
  }

  /** Time played so far (pauses do not count). */
  elapsed(now = Date.now()) {
    const left = this.paused ? this.remainingMs : Math.max(0, this.endsAt - now);
    return this.durationMs - left;
  }

  stop() {
    clearTimeout(this.handle);
    this.handle = null;
  }
}

/** Prepare a kid for a new round with this word. */
export function setWord(player, word) {
  const level = player.level || 'medium'; // set by the teacher with the word
  Object.assign(player, emptyRound());
  player.word = word;
  player.level = level;
  player.locked = [...word].map((ch) => !isTypeable(ch));
  player.typed = [...word].map(() => null);
  player.cursor = nextEmpty(player);
}

/**
 * The kid pressed Send. Every open box is checked at once:
 * right letters are locked (green), wrong ones are recorded and emptied.
 * After a send with mistakes the keyboard waits; the wait grows with each
 * failed send in a row: start, start + step, start + 2·step … up to max (seconds).
 * @param {{waitStart:number, waitStep:number, waitMax:number}} rules
 * @returns {{ok:boolean, wrong:{i:number, ch:string}[], waitMs:number}|null}
 */
export function submitWord(player, rules, now = Date.now()) {
  if (player.status !== 'playing' || now < player.lockedUntil || !isFull(player)) return null;
  player.sends++;
  const wrong = [];
  player.locked.forEach((isLocked, i) => {
    if (isLocked) return;
    const ch = player.typed[i];
    player.checked++;
    if (ch === player.word[i]) {
      player.locked[i] = true;
    } else {
      wrong.push({ i, ch });
      player.wrong.push({ n: player.sends, i, exp: player.word[i], got: ch });
    }
    player.typed[i] = null;
  });
  player.cursor = nextEmpty(player);
  if (!wrong.length) {
    player.failStreak = 0;
    return { ok: true, wrong, waitMs: 0 };
  }
  player.failStreak++;
  const waitMs = waitFor(player.failStreak, rules);
  player.lockedUntil = waitMs ? now + waitMs : 0;
  return { ok: false, wrong, waitMs };
}

/** Wait in ms after the n-th failed send in a row. */
export function waitFor(n, { waitStart = 0, waitStep = 0, waitMax = 0 }) {
  const sec = Math.min(waitMax, waitStart + waitStep * (n - 1));
  return Math.max(0, Math.round(sec * 1000));
}

/**
 * Medal for a word solved with this many sends.
 * goldMax: Gold up to this send; silverMax: Silver up to this send; then Bronze.
 */
export function tierFor(sends, { goldMax = 1, silverMax = 2 }) {
  if (sends <= goldMax) return 'gold';
  if (sends <= silverMax) return 'silver';
  return 'bronze';
}

/** What the tablet may see of the word: length and locked letters only. */
export function maskedWord(player) {
  return [...player.word].map((ch, i) => (player.locked[i] ? ch : null));
}
