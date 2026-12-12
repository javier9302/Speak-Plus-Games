// The word round: one timer for everybody, and the letter-by-letter check.

import { isTypeable, emptyRound } from './players.js';
import { FREEZE_MAX_MS } from './protocol.js';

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
export function setWord(player, word, lives = 0) {
  Object.assign(player, emptyRound());
  player.lives = lives > 0 ? lives : null;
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
 * Wrong letter → it is recorded and erased (red), the kid loses a heart (when hearts
 * are on) and the keyboard freezes for a moment, longer for each mistake in a row,
 * so pressing letters at random does not pay.
 * Keys pressed while frozen are ignored.
 * @param {number} [freezeSec] base freeze after a mistake (0 = no freeze)
 * @returns {{ok:boolean, index:number, ch:string, done:boolean, out:boolean, freezeMs:number}|null}
 */
export function pressLetter(player, rawCh, freezeSec = 0, now = Date.now()) {
  if (player.status !== 'playing') return null;
  if (now < player.frozenUntil) return null;
  const ch = String(rawCh || '').toLowerCase();
  if (ch.length !== 1 || !isTypeable(ch)) return null;
  const index = nextIndex(player);
  if (index < 0) return null;
  player.keys++;
  const ok = player.word[index] === ch;
  let freezeMs = 0;
  let out = false;
  if (ok) {
    player.got[index] = true;
    player.badStreak = 0;
  } else {
    player.wrong.push(`${ch}@${index}`);
    player.badStreak++;
    if (player.lives != null) {
      player.lives = Math.max(0, player.lives - 1);
      out = player.lives === 0;
    }
    if (!out && freezeSec > 0) {
      freezeMs = Math.min(FREEZE_MAX_MS, freezeSec * 1000 * player.badStreak);
      player.frozenUntil = now + freezeMs;
    }
  }
  return { ok, index, ch, done: ok && nextIndex(player) < 0, out, freezeMs };
}

/** What the tablet may see of the word: length and fixed letters only. */
export function maskedWord(player) {
  return [...player.word].map((ch, i) => (player.got[i] ? ch : null));
}
