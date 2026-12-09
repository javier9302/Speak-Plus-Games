// The word round: one timer for everybody, and the letter-by-letter check.

import { isTypeable, emptyRound } from './players.js';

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
  Object.assign(player, emptyRound());
  player.word = word;
  player.got = [...word].map((ch) => !isTypeable(ch));
}

/** Index of the next letter the kid has to type, or -1 when the word is complete. */
export function nextIndex(player) {
  return player.got.indexOf(false);
}

/**
 * One key from the kid's keyboard.
 * Right letter in the next empty box → it stays (green).
 * Wrong letter → it is recorded and erased (red), the kid tries again.
 * @returns {{ok:boolean, index:number, ch:string, done:boolean}|null}
 */
export function pressLetter(player, rawCh) {
  if (player.status !== 'playing') return null;
  const ch = String(rawCh || '').toLowerCase();
  if (ch.length !== 1 || !isTypeable(ch)) return null;
  const index = nextIndex(player);
  if (index < 0) return null;
  player.keys++;
  const ok = player.word[index] === ch;
  if (ok) player.got[index] = true;
  else player.wrong.push(`${ch}@${index}`);
  return { ok, index, ch, done: ok && nextIndex(player) < 0 };
}

/** What the tablet may see of the word: length and fixed letters only. */
export function maskedWord(player) {
  return [...player.word].map((ch, i) => (player.got[i] ? ch : null));
}
