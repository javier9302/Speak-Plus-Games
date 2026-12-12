// The whole game state and its rules. It knows nothing about WebSockets:
// index.js gives it "clients" (objects with a send(msg) method) and passes
// their messages to handle(). That keeps the game easy to test.

import crypto from 'node:crypto';
import { Players, cleanWord, emptyRound } from './players.js';
import { RoundTimer, setWord, pressLetter, maskedWord } from './round.js';
import { Battle } from './battle.js';
import { Log } from './log.js';
import { Stats } from './stats.js';
import { LIMITS } from './protocol.js';
import { enemyOf } from '../public/shared/physics.js';

// Castle life when the teacher leaves it on "Auto": more kids = more throws per
// round, so the castles get more life. 4 kids → 100, 2 kids → 50 (minimum), 6 kids → 150.
export const LIFE_PER_KID = 25;
export const MIN_AUTO_LIFE = 50;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(n))));

export class Game {
  /**
   * @param {object} [opts]
   * @param {number} [opts.shotPauseMs] pause after a ball lands before the next turn
   * @param {string} [opts.joinUrl] address the tablets open (shown on the projector)
   * @param {string} [opts.teacherPin] when set, the teacher panel needs this PIN (online use)
   */
  constructor(opts = {}) {
    this.shotPauseMs = opts.shotPauseMs ?? 900;
    this.joinUrl = opts.joinUrl || null;
    this.teacherPin = opts.teacherPin ? String(opts.teacherPin) : null;
    this.clients = new Set();
    this.players = new Players();
    this.log = new Log();
    this.settings = { duration: 30, castleHp: 'auto', tabletSound: true, lives: 5, freeze: 1 };
    this.resetGame();
  }

  // ── Game lifecycle ────────────────────────────────────────────────

  resetGame() {
    this.timer?.stop();
    clearTimeout(this.shotHandle);
    this.phase = 'setup';
    this.roundNo = 0;
    this.timer = null;
    this.battle = null;
    this.results = null;
    this.winner = null;
    this.lastShot = null;
    this.stats = new Stats();
    this.setLife(this.lifeFor(this.players.list().length));
    for (const p of this.players.list()) Object.assign(p, emptyRound());
  }

  /** Castle life for this many kids, from the setting ('auto' or a fixed number). */
  lifeFor(kids) {
    if (this.settings.castleHp !== 'auto') return this.settings.castleHp;
    return Math.max(MIN_AUTO_LIFE, kids * LIFE_PER_KID);
  }

  setLife(hp) {
    this.castles = { team: hp, teacher: hp, max: hp };
  }

  /** True before the first throw of a game: the life can still change. */
  castlesUntouched() {
    const noThrows = this.stats.teacher.throws === 0 && [...this.stats.kids.values()].every((k) => k.throws === 0);
    return noThrows && this.castles.team === this.castles.max && this.castles.teacher === this.castles.max;
  }

  /**
   * While writing the words of the first round, keep the life in step with the
   * kids: those with a word, or everybody if no word is written yet.
   */
  refreshAutoLife() {
    if (this.phase !== 'setup' || this.roundNo !== 0 || !this.castlesUntouched()) return;
    const all = this.players.list();
    const withWord = all.filter((p) => p.word).length;
    this.setLife(this.lifeFor(withWord || all.length));
  }

  startRound() {
    if (this.phase !== 'setup') return 'You can start a round only while writing words.';
    const withWord = this.players.list().filter((p) => p.word);
    if (!withWord.length) return 'Write a word for at least one kid first.';
    this.roundNo++;
    // Auto life is fixed when the first round of a game starts, from the kids who play it.
    if (this.roundNo === 1 && this.castlesUntouched()) this.setLife(this.lifeFor(withWord.length));
    for (const p of this.players.list()) {
      if (p.word) {
        setWord(p, p.word, this.settings.lives);
        p.status = 'playing';
      } else {
        Object.assign(p, emptyRound());
        p.status = 'sitout';
      }
    }
    this.phase = 'round';
    this.timer = new RoundTimer(this.settings.duration * 1000, () => {
      this.endRound();
      this.broadcast();
    });
    this.timer.start();
    return null;
  }

  /** Called when time runs out, when the teacher skips, or when every kid is done. */
  endRound() {
    if (this.phase !== 'round') return;
    const elapsed = this.timer.elapsed();
    this.timer.stop();
    let team = 0;
    let teacher = 0;
    for (const p of this.players.list()) {
      if (p.status === 'playing') {
        p.status = 'lost';
        p.timeMs = elapsed;
      }
      if (p.status === 'won') team++;
      if (p.status === 'lost') teacher++;
      if (p.status === 'won' || p.status === 'lost') {
        this.log.add(this.roundNo, p);
        this.stats.addWord(p);
      }
    }
    this.results = {
      round: this.roundNo,
      teamShots: team,
      teacherShots: teacher,
      rows: this.players
        .list()
        .filter((p) => p.status === 'won' || p.status === 'lost')
        .map((p) => ({ id: p.id, name: p.name, word: p.word, won: p.status === 'won', outOfLives: p.outOfLives })),
    };
    this.phase = 'results';
  }

  checkRoundOver() {
    if (this.phase === 'round' && !this.players.list().some((p) => p.status === 'playing')) this.endRound();
  }

  openBattle() {
    if (this.phase !== 'results') return 'Finish the word round first.';
    // Kids throw in the order they finished their word.
    const queue = this.players
      .list()
      .filter((p) => p.status === 'won')
      .sort((a, b) => a.wonAt - b.wonAt)
      .map((p) => p.id);
    this.battle = new Battle(queue, this.results.teacherShots);
    this.lastShot = null;
    this.phase = 'battle';
    return null;
  }

  nextRound() {
    if (this.phase !== 'battle' || !this.battle?.done) return 'Finish the battle first.';
    this.phase = 'setup';
    this.battle = null;
    this.results = null;
    this.lastShot = null;
    for (const p of this.players.list()) Object.assign(p, emptyRound());
    return null;
  }

  /** Throw for the current turn. aim = {angle, power} or 'auto'. */
  fire(aim) {
    if (this.phase !== 'battle' || !this.battle) return;
    const shot = this.battle.fire(aim);
    if (!shot) return;
    this.battle.busy = true;
    const by = shot.by ? this.players.get(shot.by) : null;
    this.stats.addShot(shot, by);
    this.lastShot = { ...shot, byName: by ? by.name : 'Teacher', points: undefined };
    this.sendAll({ t: 'shot', ...shot, byName: this.lastShot.byName });
    this.broadcast();
    // Damage is applied when the ball lands on every screen.
    this.shotHandle = setTimeout(() => {
      const target = enemyOf(shot.side);
      this.castles[target] = Math.max(0, this.castles[target] - shot.damage);
      this.battle.busy = false;
      this.battle.consume();
      if (this.castles[target] <= 0) {
        this.phase = 'over';
        this.winner = shot.side;
      }
      this.broadcast();
    }, shot.durationMs + this.shotPauseMs);
  }

  // ── Messages ──────────────────────────────────────────────────────

  connect(client) {
    client.role = null;
    client.playerId = null;
    this.clients.add(client);
  }

  disconnect(client) {
    this.clients.delete(client);
    if (client.playerId) {
      this.refreshPresence(client.playerId);
      this.broadcast();
    }
  }

  refreshPresence(playerId) {
    const p = this.players.get(playerId);
    if (p) p.connected = [...this.clients].some((c) => c.playerId === playerId);
  }

  handle(client, msg) {
    if (!msg || typeof msg.t !== 'string') return;
    if (msg.t === 'hello') return this.hello(client, msg);
    if (client.role === 'student') return this.studentMessage(client, msg);
    if (client.role === 'teacher') return this.teacherMessage(client, msg);
  }

  /** True when no PIN is set (local network) or when the PIN is right. */
  pinOk(pin) {
    if (!this.teacherPin) return true;
    const a = crypto.createHash('sha256').update(String(pin ?? '')).digest();
    const b = crypto.createHash('sha256').update(this.teacherPin).digest();
    return crypto.timingSafeEqual(a, b);
  }

  hello(client, msg) {
    if (msg.role === 'teacher' && !this.pinOk(msg.pin)) {
      // A wrong PIN is answered a little later, so nobody can try many PINs quickly.
      const wrong = Boolean(msg.pin);
      setTimeout(() => client.send({ t: 'needPin', wrong }), wrong ? 1000 : 0);
      return;
    }
    if (msg.role === 'teacher' || msg.role === 'screen') {
      client.role = msg.role;
      return this.sendState(client);
    }
    client.role = 'student';
    const p = this.players.byToken(msg.token);
    if (!p) return client.send({ t: 'needName' });
    this.bind(client, p);
  }

  bind(client, player) {
    client.playerId = player.id;
    player.connected = true;
    client.send({ t: 'welcome', token: player.token, id: player.id });
    this.broadcast();
  }

  studentMessage(client, msg) {
    if (msg.t === 'join') {
      if (client.playerId) return;
      const { player, error } = this.players.join(msg.name);
      if (error) return client.send({ t: 'error', message: error });
      // A kid who got their old name back: other tablets with the old token lose it.
      for (const c of this.clients) if (c !== client && c.playerId === player.id) c.playerId = null;
      this.refreshAutoLife();
      return this.bind(client, player);
    }
    const p = this.players.get(client.playerId);
    if (!p) return;

    if (msg.t === 'letter' && this.phase === 'round' && !this.timer.paused) {
      const res = pressLetter(p, msg.ch, this.settings.freeze);
      if (!res) return;
      if (res.done) {
        p.status = 'won';
        p.timeMs = this.timer.elapsed();
        p.wonAt = Date.now();
      } else if (res.out) {
        // No hearts left: this word is over and the teacher gets the throw.
        p.status = 'lost';
        p.outOfLives = true;
        p.timeMs = this.timer.elapsed();
      }
      this.sendToPlayer(p.id, { t: 'letter', ok: res.ok, index: res.index, ch: res.ch, lives: p.lives, freezeMs: res.freezeMs });
      this.checkRoundOver();
      return this.broadcast();
    }

    if (msg.t === 'launch' && this.phase === 'battle') {
      const turn = this.battle?.turn;
      if (turn?.side === 'team' && turn.by === p.id) this.fire(msg);
    }
  }

  teacherMessage(client, msg) {
    const error = this.teacherAction(msg);
    if (error) client.send({ t: 'error', message: error });
    this.broadcast();
  }

  teacherAction(msg) {
    switch (msg.t) {
      case 'assign': {
        if (this.phase !== 'setup') return 'You can change words only before the round starts.';
        const p = this.players.get(msg.id);
        if (!p) return 'That kid is not here any more.';
        const word = cleanWord(msg.word);
        if (word === null) return `"${String(msg.word).slice(0, 30)}" can only use the letters A–Z (spaces, - and ' are OK), up to ${LIMITS.maxWord}.`;
        p.word = word;
        this.refreshAutoLife();
        return null;
      }
      case 'start':
        return this.startRound();
      case 'pause':
        if (this.phase === 'round') this.timer.pause();
        return null;
      case 'resume':
        if (this.phase === 'round') this.timer.resume();
        return null;
      case 'skip':
        if (this.phase === 'round') this.endRound();
        else if (this.phase === 'battle' && this.battle && !this.battle.busy) this.battle.consume();
        return null;
      case 'openBattle':
        return this.openBattle();
      case 'nextRound':
        return this.nextRound();
      case 'launch': {
        if (this.phase !== 'battle' || this.battle?.turn?.side !== 'teacher') return null;
        this.fire(msg);
        return null;
      }
      case 'auto':
        this.fire('auto');
        return null;
      case 'reset':
        this.resetGame();
        return null;
      case 'settings':
        return this.changeSettings(msg);
      case 'remove': {
        const p = this.players.get(msg.id);
        if (!p) return null;
        this.players.remove(p.id);
        for (const c of this.clients) {
          if (c.playerId === p.id) {
            c.playerId = null;
            c.send({ t: 'needName' });
          }
        }
        if (this.battle) {
          this.battle.teamQueue = this.battle.teamQueue.filter((id) => id !== p.id);
          if (this.battle.turn?.by === p.id && !this.battle.busy) this.battle.advance();
        }
        this.checkRoundOver();
        this.refreshAutoLife();
        return null;
      }
      case 'clearLog':
        this.log.clear();
        return null;
      default:
        return null;
    }
  }

  changeSettings(msg) {
    if (msg.duration != null) this.settings.duration = clamp(msg.duration, LIMITS.minDuration, LIMITS.maxDuration);
    if (msg.tabletSound != null) this.settings.tabletSound = Boolean(msg.tabletSound);
    // Hearts and freeze are used from the next round (a round that is on keeps its rules).
    if (msg.lives != null) this.settings.lives = Number(msg.lives) > 0 ? clamp(msg.lives, 1, LIMITS.maxLives) : 0;
    if (msg.freeze != null) this.settings.freeze = Number(msg.freeze) > 0 ? clamp(msg.freeze, 0, LIMITS.maxFreeze) : 0;
    if (msg.castleHp != null) {
      const auto = msg.castleHp === 'auto' || msg.castleHp === '' || !Number(msg.castleHp);
      this.settings.castleHp = auto ? 'auto' : clamp(msg.castleHp, LIMITS.minHp, LIMITS.maxHp);
      // Before the first throw of a game the new life is used at once; otherwise at the next reset.
      if (this.castlesUntouched() && (this.phase === 'setup' || this.phase === 'round' || this.phase === 'results')) {
        const all = this.players.list();
        this.setLife(this.lifeFor(all.filter((p) => p.word).length || all.length));
      }
    }
    return null;
  }

  // ── Views ─────────────────────────────────────────────────────────

  /** Part of the state that everybody may see. */
  common() {
    const t = this.timer;
    const b = this.battle;
    let battle = null;
    if (b) {
      const by = b.turn?.by ? this.players.get(b.turn.by) : null;
      battle = { ...b.info(), turn: b.turn ? { side: b.turn.side, by: b.turn.by, byName: by ? by.name : 'Teacher' } : null };
    }
    return {
      t: 'state',
      now: Date.now(),
      phase: this.phase,
      roundNo: this.roundNo,
      round:
        this.phase === 'round' && t
          ? { endsAt: t.endsAt, paused: t.paused, remainingMs: t.paused ? t.remainingMs : null, durationMs: t.durationMs }
          : null,
      results: this.results,
      castles: this.castles,
      battle,
      lastShot: this.lastShot,
      winner: this.winner,
      sound: this.settings.tabletSound,
      // End-of-game numbers and awards (no words in it, so every screen may have it).
      stats: this.phase === 'over' ? this.stats.summary() : null,
      names: this.players.list().map((p) => ({ name: p.name, connected: p.connected })),
    };
  }

  studentView(playerId) {
    const v = this.common();
    const p = this.players.get(playerId);
    // The word itself never goes to a tablet: only its length and the fixed letters.
    const showBoxes = p && p.word && p.status !== 'idle' && this.phase !== 'setup';
    v.you = p
      ? {
          id: p.id,
          name: p.name,
          status: p.status,
          hasWord: Boolean(p.word),
          slots: showBoxes ? maskedWord(p) : null,
          lives: p.lives,
          maxLives: this.settings.lives,
          outOfLives: p.outOfLives,
          frozenUntil: p.frozenUntil,
        }
      : null;
    return v;
  }

  teacherView() {
    const v = this.common();
    v.settings = this.settings;
    v.players = this.players.list().map((p) => ({
      id: p.id,
      name: p.name,
      connected: p.connected,
      word: p.word,
      status: p.status,
      slots: p.word && p.status !== 'idle' ? maskedWord(p) : null,
      wrong: p.wrong.map((w) => w.split('@')[0]),
      keys: p.keys,
      lives: p.lives,
      outOfLives: p.outOfLives,
    }));
    v.log = this.log.rows.slice(-200);
    v.stats = this.stats.summary();
    v.joinUrl = this.joinUrl;
    return v;
  }

  /** Projector: everybody's progress. During the round only how many boxes are done, not the letters. */
  screenView() {
    const v = this.common();
    v.joinUrl = this.joinUrl;
    v.kids = this.players.list().map((p) => {
      const slots = p.word && p.status !== 'idle' ? maskedWord(p) : null;
      return {
        id: p.id,
        name: p.name,
        connected: p.connected,
        status: p.status,
        hasWord: Boolean(p.word),
        boxes: slots ? slots.map((ch) => (ch === null ? 0 : /[a-z]/.test(ch) ? 1 : 2)) : null, // 0 empty · 1 done · 2 space
        word: this.phase !== 'round' && this.phase !== 'setup' && slots ? p.word : null,
        lives: p.lives,
        outOfLives: p.outOfLives,
      };
    });
    return v;
  }

  sendState(client) {
    if (client.role === 'teacher') client.send(this.teacherView());
    else if (client.role === 'screen') client.send(this.screenView());
    else if (client.role === 'student' && client.playerId) client.send(this.studentView(client.playerId));
  }

  broadcast() {
    // Teacher view is built once and shared by every teacher tab.
    let tv = null;
    let sv = null;
    for (const c of this.clients) {
      if (c.role === 'teacher') c.send((tv ||= this.teacherView()));
      else if (c.role === 'screen') c.send((sv ||= this.screenView()));
      else this.sendState(c);
    }
  }

  sendToPlayer(id, msg) {
    for (const c of this.clients) if (c.playerId === id) c.send(msg);
  }

  sendAll(msg) {
    for (const c of this.clients) if (c.role) c.send(msg);
  }
}
