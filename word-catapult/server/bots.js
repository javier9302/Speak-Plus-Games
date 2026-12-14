// Test bots: fake kids inside the server, so the teacher can try the game
// without tablets. They use the same actions as a tablet (playerAction), type
// with some mistakes, press Send, and throw (with Auto aim) on their turn.

import crypto from 'node:crypto';
import { LIMITS } from './protocol.js';
import { isFull } from '../public/shared/spell.js';

const WORDS = ['apple', 'banana', 'cat', 'dog', 'yellow', 'school', 'pencil', 'rabbit', 'orange', 'window', 'ice cream', 'jump'];
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

export class Bots {
  constructor(game, tickMs = 400) {
    this.game = game;
    this.tickMs = tickMs;
    this.handle = null;
    this.count = 0;
    this.rnd = Math.random;
  }

  list() {
    return this.game.players.list().filter((p) => p.bot);
  }

  add() {
    if (this.list().length >= LIMITS.maxBots) return `${LIMITS.maxBots} test bots is the maximum.`;
    const { player, error } = this.game.players.join(`Bot ${++this.count}`);
    if (error) return error;
    player.bot = true;
    player.connected = true;
    player.token = crypto.randomUUID(); // never given to a tablet
    if (!this.handle) {
      this.handle = setInterval(() => this.tick(), this.tickMs);
      this.handle.unref?.();
    }
    return null;
  }

  /** Bots without a word get a random one when the round starts. */
  giveWords() {
    for (const p of this.list()) if (!p.word) p.word = WORDS[Math.floor(this.rnd() * WORDS.length)];
  }

  tick() {
    const g = this.game;
    const bots = this.list();
    if (!bots.length) {
      clearInterval(this.handle);
      this.handle = null;
      return;
    }
    if (g.phase === 'round' && !g.timer?.paused) {
      for (const p of bots) {
        if (p.status !== 'playing' || Date.now() < p.lockedUntil || this.rnd() < 0.3) continue;
        if (isFull(p)) {
          g.playerAction(p, { t: 'send' });
        } else {
          // About 1 letter in 5 is wrong.
          const right = p.word[p.cursor];
          const ch = this.rnd() < 0.8 && right ? right : LETTERS[Math.floor(this.rnd() * 26)];
          g.playerAction(p, { t: 'type', ch });
        }
      }
    }
    // Team streak: bots vote at random.
    if (g.phase === 'results') {
      for (const p of bots) if (!g.votes.has(p.id) && this.rnd() < 0.5) g.playerAction(p, { t: 'vote', prize: this.rnd() < 0.5 ? 'super' : 'wall' });
    }
    // Interception: a bot presses Block at a random moment while the teacher rock flies.
    const gd = g.guard;
    if (gd && !gd.done) {
      for (const p of bots) {
        if (gd.tries.has(p.id) || this.rnd() < 0.6) continue;
        g.tryBlock(p, Date.now());
      }
    }
    // A bot chooses an action, then throws, after a short "thinking" pause.
    const turn = g.phase === 'battle' ? g.battle?.turn : null;
    const bot = turn?.side === 'team' && !g.battle.busy ? bots.find((p) => p.id === turn.by) : null;
    if (bot) {
      bot.thinking = (bot.thinking || 0) + 1;
      if (bot.thinking >= 3) {
        bot.thinking = 0;
        if (turn.stage === 'choose') {
          const can = Object.entries(g.actionsFor(bot)).filter(([, v]) => v === 'ok').map(([k]) => k);
          g.playerAction(bot, { t: 'action', kind: can[Math.floor(this.rnd() * can.length)] });
        } else g.fire('auto');
      }
    }
  }

  stop() {
    clearInterval(this.handle);
    this.handle = null;
  }
}
