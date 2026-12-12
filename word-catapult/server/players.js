// Kids in the game. Each tablet keeps a random token in localStorage; with it
// the server gives back the same player after a reload or a lost connection.

import crypto from 'node:crypto';
import { LIMITS } from './protocol.js';

export function cleanName(name) {
  return String(name || '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, LIMITS.maxName);
}

export class Players {
  constructor() {
    this.byId = new Map();
    this.nextId = 1;
  }

  list() {
    return [...this.byId.values()].sort((a, b) => a.joinedAt - b.joinedAt);
  }

  get(id) {
    return this.byId.get(id) || null;
  }

  byToken(token) {
    if (!token) return null;
    return this.list().find((p) => p.token === token) || null;
  }

  byName(name) {
    const n = name.toLowerCase();
    return this.list().find((p) => p.name.toLowerCase() === n) || null;
  }

  /**
   * Add a kid. If the name belongs to a kid who is offline, that kid is given
   * back (a tablet that lost its token, e.g. private browsing).
   * @returns {{player?: object, error?: string}}
   */
  join(rawName) {
    const name = cleanName(rawName);
    if (!name) return { error: 'Please write your name.' };
    const same = this.byName(name);
    if (same) {
      if (same.connected) return { error: 'That name is already here. Try another one.' };
      same.token = crypto.randomUUID();
      return { player: same };
    }
    const player = {
      id: 'p' + this.nextId++,
      token: crypto.randomUUID(),
      name,
      joinedAt: Date.now() + this.nextId / 1000,
      connected: false,
      ...emptyRound(),
    };
    this.byId.set(player.id, player);
    return { player };
  }

  remove(id) {
    return this.byId.delete(id);
  }
}

/** Per-round fields of a player. */
export function emptyRound() {
  return {
    word: '',        // target, lower case
    got: [],         // got[i] === true when letter i is fixed (non-letters start fixed)
    status: 'idle',  // idle · playing · won · lost · sitout
    wrong: [],       // wrong keys this round, e.g. ['b@2'] = "b" at position 2
    keys: 0,         // keys pressed this round
    timeMs: null,    // time used when the round ended for this kid
    wonAt: null,
    lives: null,     // hearts left this round (null = mistakes do not cost hearts)
    outOfLives: false, // lost because the hearts ran out (not the timer)
    badStreak: 0,    // wrong keys in a row on the same box
    frozenUntil: 0,  // Date.now() until which the keyboard is frozen after a mistake
  };
}

/** Letters that the kid has to type: a–z. Spaces, hyphens and apostrophes are given. */
export const isTypeable = (ch) => ch >= 'a' && ch <= 'z';

/** Clean a word written by the teacher. Returns '' when empty, null when invalid. */
export function cleanWord(raw) {
  const w = String(raw || '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!w) return '';
  if (w.length > LIMITS.maxWord) return null;
  if (!/^[a-z' -]+$/.test(w)) return null;
  if (![...w].some(isTypeable)) return null;
  return w;
}
