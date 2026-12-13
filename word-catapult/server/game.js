// The whole game state and its rules. It knows nothing about WebSockets:
// index.js gives it "clients" (objects with a send(msg) method) and passes
// their messages to handle(). That keeps the game easy to test.

import crypto from 'node:crypto';
import { Players, cleanWord, emptyRound } from './players.js';
import { RoundTimer, setWord, submitWord, tierFor, maskedWord, typeIn, eraseOne, selectBox } from './round.js';
import { Bots } from './bots.js';
import { Battle } from './battle.js';
import { Log } from './log.js';
import { Stats } from './stats.js';
import { LIMITS } from './protocol.js';
import { enemyOf, ZONE_POINTS, ROCKS } from '../public/shared/physics.js';

// Castle life when the teacher leaves it on "Auto": more kids = more throws per
// round, so the castles get more life. 4 kids → 100, 2 kids → 50 (minimum), 6 kids → 150.
export const LIFE_PER_KID = 25;
export const MIN_AUTO_LIFE = 50;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(n))));
const clampHalf = (n, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(n) * 2) / 2 || 0));

/**
 * Teacher settings and their defaults.
 * Spelling: after a send with mistakes the keyboard waits waitStart s, +waitStep s
 * for each failed send in a row, up to waitMax s (all 0 = no wait).
 * Rewards: Gold when solved by send goldMax, Silver by send silverMax, then Bronze.
 */
export const DEFAULT_SETTINGS = {
  duration: 30,
  castleHp: 'auto',
  tabletSound: true,
  waitStart: 1,
  waitStep: 1,
  waitMax: 5,
  goldMax: 1,
  silverMax: 2,
  // Rocks & zones: points per castle zone, damage × per rock (from the medal),
  // and the rock the teacher throws.
  zonePoints: { ...ZONE_POINTS },
  rockMult: { gold: ROCKS.gold.mult, silver: ROCKS.silver.mult, bronze: ROCKS.bronze.mult },
  teacherRock: 'silver',
};

/** A fresh copy of the defaults (the objects inside are copied too). */
export function defaultSettings() {
  return { ...DEFAULT_SETTINGS, zonePoints: { ...ZONE_POINTS }, rockMult: { ...DEFAULT_SETTINGS.rockMult } };
}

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
    this.settings = defaultSettings();
    this.bots = new Bots(this, opts.botTickMs);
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
    this.bots.giveWords();
    for (const p of this.players.list()) p.logRow = null;
    const withWord = this.players.list().filter((p) => p.word);
    if (!withWord.length) return 'Write a word for at least one kid first.';
    this.roundNo++;
    // Auto life is fixed when the first round of a game starts, from the kids who play it.
    if (this.roundNo === 1 && this.castlesUntouched()) this.setLife(this.lifeFor(withWord.length));
    for (const p of this.players.list()) {
      if (p.word) {
        setWord(p, p.word);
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
        p.logRow = this.log.add(this.roundNo, p); // the throw is added to it in the battle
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
        .map((p) => ({ id: p.id, name: p.name, word: p.word, won: p.status === 'won', tier: p.tier, fast: p.fast, sends: p.sends })),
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
    this.battle = new Battle(queue, this.results.teacherShots, {
      zonePoints: { ...this.settings.zonePoints },
      rockMult: { ...this.settings.rockMult },
    });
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
    const shot = this.battle.fire(aim, this.rockFor(this.battle.turn));
    if (!shot) return;
    this.battle.busy = true;
    const by = shot.by ? this.players.get(shot.by) : null;
    this.stats.addShot(shot, by, this.roundNo);
    if (by?.logRow) Object.assign(by.logRow, { rock: shot.rock, zone: shot.hit || 'miss', damage: shot.damage });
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

  /** Rock for a turn: a kid throws the rock of their medal, the teacher the chosen one. */
  rockFor(turn) {
    if (!turn) return null;
    if (turn.side === 'teacher') return this.settings.teacherRock;
    return this.players.get(turn.by)?.tier || 'silver';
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
    if (p) this.playerAction(p, msg);
  }

  /** What a kid does: from their tablet, or from a test bot. */
  playerAction(p, msg) {
    if (this.phase === 'round' && !this.timer.paused && p.status === 'playing') {
      // The tablet numbers its edits; its own screen ignores states older than its last edit.
      if (Number.isInteger(msg.seq)) p.seq = Math.max(p.seq, msg.seq);
      const waiting = Date.now() < p.lockedUntil;
      let changed = false;
      if (msg.t === 'type' && !waiting) {
        const ch = String(msg.ch || '').toLowerCase();
        if (/^[a-z]$/.test(ch)) {
          changed = typeIn(p, ch);
          if (changed) p.keys++;
        }
      } else if (msg.t === 'erase' && !waiting) {
        changed = eraseOne(p);
      } else if (msg.t === 'select') {
        changed = selectBox(p, Number(msg.i));
      } else if (msg.t === 'send') {
        const res = submitWord(p, this.settings);
        if (!res) return this.sendToPlayer(p.id, this.studentView(p.id));
        if (res.ok) {
          p.status = 'won';
          p.timeMs = this.timer.elapsed();
          p.wonAt = Date.now();
          p.tier = tierFor(p.sends, this.settings);
          p.fast = p.tier === 'gold' && p.timeMs < this.timer.durationMs / 2;
        }
        this.sendToPlayer(p.id, { t: 'checked', ok: res.ok, wrong: res.wrong, waitMs: res.waitMs, tier: p.tier, fast: p.fast });
        this.checkRoundOver();
        return this.broadcast();
      }
      // An edit that did nothing still gets the state back, so the tablet corrects itself.
      if (changed) this.broadcast();
      else this.sendToPlayer(p.id, this.studentView(p.id));
      return;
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
      case 'addBot': {
        const error = this.bots.add();
        if (!error) this.refreshAutoLife();
        return error;
      }
      default:
        return null;
    }
  }

  changeSettings(msg) {
    if (msg.duration != null) this.settings.duration = clamp(msg.duration, LIMITS.minDuration, LIMITS.maxDuration);
    if (msg.tabletSound != null) this.settings.tabletSound = Boolean(msg.tabletSound);
    // Spelling and reward rules count from the next send / the next word.
    if (msg.waitStart != null) this.settings.waitStart = clampHalf(msg.waitStart, 0, 3);
    if (msg.waitStep != null) this.settings.waitStep = clampHalf(msg.waitStep, 0, 2);
    if (msg.waitMax != null) this.settings.waitMax = clampHalf(msg.waitMax, 0, 8);
    if (msg.goldMax != null) this.settings.goldMax = clamp(msg.goldMax, 1, 5);
    if (msg.silverMax != null) this.settings.silverMax = clamp(msg.silverMax, 1, 10);
    if (this.settings.silverMax < this.settings.goldMax) this.settings.silverMax = this.settings.goldMax;
    // Rocks & zones: used from the next battle.
    if (msg.zonePoints === 'default') this.settings.zonePoints = { ...ZONE_POINTS };
    else if (msg.zonePoints && typeof msg.zonePoints === 'object') {
      for (const z of Object.keys(ZONE_POINTS)) {
        if (msg.zonePoints[z] != null) this.settings.zonePoints[z] = clamp(msg.zonePoints[z], 0, 50);
      }
    }
    if (msg.rockMult === 'default') this.settings.rockMult = { ...DEFAULT_SETTINGS.rockMult };
    else if (msg.rockMult && typeof msg.rockMult === 'object') {
      for (const r of Object.keys(ROCKS)) {
        const v = Number(msg.rockMult[r]);
        if (msg.rockMult[r] != null && Number.isFinite(v)) this.settings.rockMult[r] = Math.min(3, Math.max(0, Math.round(v * 10) / 10));
      }
    }
    if (ROCKS[msg.teacherRock]) this.settings.teacherRock = msg.teacherRock;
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
      battle = {
        ...b.info(),
        turn: b.turn ? { side: b.turn.side, by: b.turn.by, byName: by ? by.name : 'Teacher', rock: this.rockFor(b.turn) } : null,
      };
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
          // The kid's own letters (not checked yet) and cursor: so a reload keeps them.
          typed: showBoxes ? p.typed : null,
          cursor: p.cursor,
          seq: p.seq,
          sends: p.sends,
          lockedUntil: p.lockedUntil,
          tier: p.tier,
          fast: p.fast,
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
      bot: Boolean(p.bot),
      typed: p.word && p.status !== 'idle' ? p.typed : null,
      wrong: p.wrong,
      keys: p.keys,
      sends: p.sends,
      lockedUntil: p.lockedUntil,
      tier: p.tier,
      fast: p.fast,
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
        // 0 empty · 1 right (locked) · 2 space · 3 typed, not sent yet. Never the letters.
        boxes: slots ? slots.map((ch, i) => (ch === null ? (p.typed[i] ? 3 : 0) : /[a-z]/.test(ch) ? 1 : 2)) : null,
        word: this.phase !== 'round' && this.phase !== 'setup' && slots ? p.word : null,
        bot: Boolean(p.bot),
        sends: p.sends,
        tier: p.tier,
        fast: p.fast,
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
