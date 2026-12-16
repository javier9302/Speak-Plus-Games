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
import { enemyOf, ZONE_POINTS, ROCKS, oscPower, oscPeriod, TARGET_SPOTS, guardWindow, GUARD_WIDTH } from '../public/shared/physics.js';

// Castle life when the teacher leaves it on "Auto": more kids = more throws per
// round, so the castles get more life. 4 kids → 100, 2 kids → 50 (minimum), 6 kids → 150.
export const LIFE_PER_KID = 25;
export const MIN_AUTO_LIFE = 50;

// Auto life also looks at how hard throwing is and at defense: when the kids hit less
// (no guide, wind, power bar) or throw less (Shield / Repair use a throw), a game would
// last longer, so the castles get less life. Easy throwing = 1. Estimated, not measured:
// the teacher can always type a number instead.
const LIFE_FACTORS = {
  trajectory: { always: 1, gold: 0.95, first: 0.95, short: 0.9, off: 0.85 },
  wind: { off: 1, light: 0.95, strong: 0.85, random: 0.9 },
  osc: { false: 1, true: 0.9 },
  defense: 0.9, // Shield or Repair on
};
export const LEVELS = ['easy', 'medium', 'hard'];
const HARD_BONUS = ['tier', 'shield'];
const TIER_UP = { bronze: 'silver', silver: 'gold' };

// Defense: on their turn a kid chooses Attack, Shield (Gold) or Repair (Gold, Silver).
export const ACTION_SECONDS = 8;   // no choice in time = Attack
export const WALL_BLOCKS = 2;      // the streak wall stops this many teacher rocks
export const ACTIONS = ['attack', 'shield', 'repair'];
const ACTION_NAMES = { attack: 'Attack', shield: 'Shield', repair: 'Repair' };
const PRIZES = ['super', 'wall'];

// Interception: while a teacher rock flies, Gold and Silver kids may press Block once.
// A press counts when the rock is in the block zone (± BLOCK_TOLERANCE ms for the screen
// and the network). The tablet animates the rock and stamps the press with the same
// synced clock, so a clock error cancels out.
export const BLOCK_TOLERANCE = 100;
const INTERCEPTS = ['off', 'easy', 'normal', 'hard'];

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(n))));
const clampHalf = (n, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(n) * 2) / 2 || 0));

/**
 * Throw difficulty presets.
 *   trajectory: always · gold (only kids with Gold or Fast) · first (first N rounds) · short · off
 *   wind: off · light · strong · random   (a new wind each battle)
 *   osc: power bar goes up and down by itself; oscSpeed: slow · normal · fast
 *   throwTimer: seconds to throw (0 = no limit); target: off · static · moving
 */
export const PRESETS = {
  easy: { trajectory: 'always', wind: 'off', osc: false, oscSpeed: 'slow', throwTimer: 0, target: 'off' },
  normal: { trajectory: 'gold', wind: 'light', osc: true, oscSpeed: 'slow', throwTimer: 10, target: 'off' },
  challenge: { trajectory: 'off', wind: 'random', osc: true, oscSpeed: 'normal', throwTimer: 6, target: 'moving' },
};
function presetValues(name) {
  return { ...PRESETS[name] };
}
const TRAJECTORIES = ['always', 'gold', 'first', 'short', 'off'];
const WINDS = ['off', 'light', 'strong', 'random'];
const TARGETS = ['off', 'static', 'moving'];
const OSC_SPEEDS = ['slow', 'normal', 'fast'];

/** Wind for a new battle: -3..3 (sign = direction). */
export function pickWind(mode, rnd = Math.random) {
  const level = { off: 0, light: 1, strong: 2 + Math.floor(rnd() * 2), random: Math.floor(rnd() * 4) }[mode] || 0;
  return level && rnd() < 0.5 ? -level : level;
}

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
  // Word difficulty (set per word in the panel). A Hard word moves the medal one step up
  // (Gold → Gold + Fast) or gives an extra shield. easyNoGold: an Easy word right at the
  // first Send is Silver, not Gold.
  hardBonus: 'tier',
  easyNoGold: false,
  // Rocks & zones: points per castle zone, damage × per rock (from the medal),
  // and the rock the teacher throws.
  zonePoints: { ...ZONE_POINTS },
  rockMult: { gold: ROCKS.gold.mult, silver: ROCKS.silver.mult, bronze: ROCKS.bronze.mult },
  teacherRock: 'silver',
  // Throw difficulty (default = the "Normal" preset). The trajectory guide changes at
  // once; the rest from the next battle.
  ...presetValues('normal'),
  trajectoryRounds: 3,  // for trajectory 'first': the guide shows in rounds 1..N
  targetPoints: 15,     // bonus for the golden target
  // Defense (from the next turn): Shield blocks shieldBlock % of the next teacher rock
  // that hits the castle; up to shieldMax shields. Repair gives repairPoints life.
  shield: true,
  shieldBlock: 100,
  shieldMax: 2,
  repair: true,
  repairPoints: 8,
  // Team streak: everybody spells their word → Super shot or Wall (vote); all Gold → both.
  streak: true,
  // Interception (optional): off · easy · normal · hard = width of the block zone.
  // One kid blocks interceptOne % of the damage, two or more kids interceptTwo %.
  intercept: 'off',
  interceptOne: 50,
  interceptTwo: 100,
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
    this.secondMs = opts.secondMs ?? 1000; // length of one "second" of the throw timer (tests make it short)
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
    clearTimeout(this.guardHandle);
    clearTimeout(this.turnHandle);
    this.phase = 'setup';
    this.roundNo = 0;
    this.timer = null;
    this.battle = null;
    this.results = null;
    this.winner = null;
    this.lastShot = null;
    this.lastAction = null;
    this.guard = null;           // the teacher rock that can be blocked now
    this.shotId = 0;
    this.votes = new Map();      // kid id → 'super' | 'wall' (team streak vote)
    this.superCount = 0;         // Super shots so far: the thrower goes round the team
    // Shields and the streak wall stay until the end of the next battle.
    this.defense = { shields: [], wall: null }; // shields: [{round, by}], wall: {count, round}
    this.stats = new Stats();
    this.setLife(this.lifeFor(this.players.list().length));
    for (const p of this.players.list()) Object.assign(p, emptyRound());
  }

  /** Castle life for this many kids, from the setting ('auto' or a fixed number). */
  lifeFor(kids) {
    if (this.settings.castleHp !== 'auto') return this.settings.castleHp;
    return this.autoLife(kids).life;
  }

  /** The Auto life and how it was worked out (shown in the panel). */
  autoLife(kids) {
    const st = this.settings;
    const parts = {
      throwing: LIFE_FACTORS.trajectory[st.trajectory] * LIFE_FACTORS.wind[st.wind] * LIFE_FACTORS.osc[String(Boolean(st.osc))],
      defense: st.shield || st.repair ? LIFE_FACTORS.defense : 1,
    };
    const factor = parts.throwing * parts.defense;
    const min = Math.round((MIN_AUTO_LIFE * factor) / 5) * 5;
    const life = Math.max(min, Math.round((kids * LIFE_PER_KID * factor) / 5) * 5);
    return { kids, perKid: LIFE_PER_KID, throwing: Math.round(parts.throwing * 100) / 100, defense: parts.defense, life };
  }

  /** Kids the Auto life counts now: those with a word, or everybody before any word. */
  lifeKids() {
    const all = this.players.list();
    if (this.roundNo >= 1) return all.filter((p) => p.status !== 'idle' && p.status !== 'sitout').length || all.length;
    return all.filter((p) => p.word).length || all.length;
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
    this.setLife(this.lifeFor(this.lifeKids()));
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
        this.stats.addWord(p, this.roundNo);
        for (const sh of this.defense.shields) if (sh.by === p.id && sh.round === this.roundNo && !sh.row) sh.row = p.logRow;
      }
    }
    this.results = {
      round: this.roundNo,
      teamShots: team,
      teacherShots: teacher,
      rows: this.players
        .list()
        .filter((p) => p.status === 'won' || p.status === 'lost')
        .map((p) => ({ id: p.id, name: p.name, word: p.word, won: p.status === 'won', tier: p.tier, fast: p.fast, sends: p.sends, level: p.level, bonus: p.bonus })),
      ...this.streakFor(),
    };
    this.votes = new Map();
    this.phase = 'results';
  }

  /**
   * Team streak: every kid who played and is still connected spelled the word.
   * 'gold' (everybody Gold) gives both prizes; 'all' lets the team vote.
   */
  streakFor() {
    if (!this.settings.streak) return { streak: null, prize: null };
    const played = this.players.list().filter((p) => p.status === 'won' || (p.status === 'lost' && p.connected));
    if (!played.length || played.some((p) => p.status !== 'won')) return { streak: null, prize: null };
    if (played.every((p) => p.tier === 'gold')) return { streak: 'gold', prize: 'both' };
    return { streak: 'all', prize: null };
  }

  /** Kids who vote for the streak prize: those who spelled their word and are here. */
  voters() {
    return this.players.list().filter((p) => p.status === 'won' && p.connected);
  }

  /** The prize with the most votes, or null on a tie (the teacher decides). */
  votedPrize() {
    const n = { super: 0, wall: 0 };
    for (const v of this.votes.values()) n[v]++;
    return n.super > n.wall ? 'super' : n.wall > n.super ? 'wall' : null;
  }

  vote(p, choice) {
    const r = this.results;
    if (this.phase !== 'results' || r?.streak !== 'all' || r.prize || !PRIZES.includes(choice)) return;
    if (p.status !== 'won') return;
    this.votes.set(p.id, choice);
    // Everybody voted: the most votes wins (a tie waits for the teacher).
    if (this.voters().every((k) => this.votes.has(k.id))) r.prize = this.votedPrize();
  }

  checkRoundOver() {
    if (this.phase === 'round' && !this.players.list().some((p) => p.status === 'playing')) this.endRound();
  }

  openBattle() {
    if (this.phase !== 'results') return 'Finish the word round first.';
    const r = this.results;
    if (r.streak === 'all' && !r.prize) {
      r.prize = this.votedPrize();
      if (!r.prize) return 'The vote is a tie: choose Super shot or Wall.';
    }
    // Kids throw in the order they finished their word.
    const winners = this.players
      .list()
      .filter((p) => p.status === 'won')
      .sort((a, b) => a.wonAt - b.wonAt);
    const queue = winners.map((p) => p.id);
    if (r.prize === 'super' || r.prize === 'both') {
      // The Super shot goes first; the kids take turns to throw it (in the order they joined).
      const order = this.players.list().filter((p) => p.status === 'won');
      const by = order[this.superCount++ % order.length];
      queue.unshift({ by: by.id, rock: 'giant', super: true });
    }
    if (r.prize === 'wall' || r.prize === 'both') {
      this.defense.wall = { count: (this.defense.wall?.count || 0) + WALL_BLOCKS, round: this.roundNo };
    }
    const st = this.settings;
    this.battle = new Battle(queue, this.results.teacherShots, {
      zonePoints: { ...st.zonePoints },
      rockMult: { ...st.rockMult },
      wind: pickWind(st.wind),
      target: st.target === 'off' ? null : { mode: st.target, spot: Math.floor(Math.random() * TARGET_SPOTS.length), t0: Date.now() },
      targetPoints: st.targetPoints,
    });
    // Power bar and throw timer are fixed for the whole battle too.
    this.battle.osc = st.osc ? st.oscSpeed : null;
    this.battle.throwTimer = st.throwTimer;
    this.lastShot = null;
    this.lastAction = null;
    this.phase = 'battle';
    this.startTurn();
    return null;
  }

  /**
   * A turn is ready (nobody is throwing): remember when it started (the power bar
   * moves from this moment) and, with the throw timer on, throw for a kid who waits too long.
   */
  startTurn() {
    clearTimeout(this.turnHandle);
    const b = this.battle;
    if (this.phase !== 'battle' || !b?.turn || b.busy) return;
    b.turnAt = Date.now();
    b.deadline = null;
    b.chooseDeadline = null;
    const p = b.turn.side === 'team' ? this.players.get(b.turn.by) : null;
    // A kid first chooses what to do (not for the Super shot, and only if Shield or Repair is on).
    if (p && !b.turn.super && (this.settings.shield || this.settings.repair)) {
      b.turn.stage = 'choose';
      b.chooseDeadline = b.turnAt + ACTION_SECONDS * this.secondMs;
      const turn = b.turn;
      this.turnHandle = setTimeout(() => {
        if (this.battle !== b || b.turn !== turn || b.busy || turn.stage !== 'choose') return;
        this.chooseAction(p, 'attack', { auto: true });
        this.broadcast();
      }, ACTION_SECONDS * this.secondMs);
      return;
    }
    this.beginAim();
  }

  /** The player now aims: the power bar and the throw timer start. */
  beginAim() {
    clearTimeout(this.turnHandle);
    const b = this.battle;
    b.turn.stage = 'aim';
    b.turnAt = Date.now();
    b.deadline = null;
    b.chooseDeadline = null;
    if (b.throwTimer > 0 && b.turn.side === 'team') {
      b.deadline = b.turnAt + b.throwTimer * this.secondMs;
      const turn = b.turn;
      this.turnHandle = setTimeout(() => {
        if (this.battle !== b || b.turn !== turn || b.busy) return;
        // Too slow: the rock goes by itself, with little power (it will probably miss).
        this.fire({ angle: 45, power: 0.22 }, { timeout: true });
        this.broadcast();
      }, b.throwTimer * this.secondMs);
    }
  }

  /**
   * What each action is for this kid now: 'ok', 'locked' (needs a better medal),
   * 'full' (no room: shields at the maximum, or castle at full life). Missing = turned off.
   */
  actionsFor(p) {
    const st = this.settings;
    const out = { attack: 'ok' };
    if (st.shield) out.shield = p.tier !== 'gold' ? 'locked' : this.defense.shields.length >= st.shieldMax ? 'full' : 'ok';
    if (st.repair) out.repair = p.tier !== 'gold' && p.tier !== 'silver' ? 'locked' : this.castles.team >= this.castles.max ? 'full' : 'ok';
    return out;
  }

  /** A kid's choice on their turn. Attack → aim; Shield / Repair use the turn at once. */
  chooseAction(p, kind, { auto = false } = {}) {
    const b = this.battle;
    if (this.phase !== 'battle' || !b || b.busy || b.turn?.by !== p.id || b.turn.stage !== 'choose') return;
    if (!ACTIONS.includes(kind) || this.actionsFor(p)[kind] !== 'ok') return;
    if (p.logRow) p.logRow.action = ACTION_NAMES[kind] + (auto ? ' (auto)' : '');
    this.stats.addAction(p, kind);
    b.turn.chose = true;
    if (kind === 'attack') return this.beginAim();
    clearTimeout(this.turnHandle);
    let amount = 0;
    if (kind === 'shield') {
      // The record row goes with the shield: the blocked damage is written there later.
      this.defense.shields.push({ round: this.roundNo, by: p.id, row: p.logRow });
      this.stats.addShield(p);
    } else {
      amount = Math.min(this.settings.repairPoints, this.castles.max - this.castles.team);
      this.castles.team += amount;
      this.stats.addRepair(p, amount);
      if (p.logRow) p.logRow.repaired = amount;
    }
    this.lastAction = { kind, by: p.id, byName: p.name, amount, id: (this.lastAction?.id || 0) + 1 };
    this.sendAll({ t: 'action', ...this.lastAction });
    // A short pause so everybody sees the shield or the repair, then the next turn.
    b.busy = true;
    b.turn.stage = kind;
    this.shotHandle = setTimeout(() => {
      if (this.battle !== b) return;
      b.busy = false;
      b.consume();
      this.startTurn();
      this.broadcast();
    }, this.shotPauseMs + 600);
  }

  /** Full up-and-down time of the power bar for this turn, or null when it is off. */
  oscPeriodFor(turn) {
    return this.battle?.osc && turn ? oscPeriod(this.battle.osc, this.rockFor(turn)) : null;
  }

  /** Trajectory guide for a turn: 'full', 'short' or 'none'. Changes as soon as the teacher changes it. */
  guideFor(turn) {
    if (!turn) return 'none';
    switch (this.settings.trajectory) {
      case 'always':
        return 'full';
      case 'short':
        return 'short';
      case 'first':
        return this.roundNo <= this.settings.trajectoryRounds ? 'full' : 'none';
      case 'gold': {
        const p = turn.side === 'team' ? this.players.get(turn.by) : null;
        return p && (p.tier === 'gold' || p.fast) ? 'full' : 'none';
      }
      default:
        return 'none';
    }
  }

  nextRound() {
    if (this.phase !== 'battle' || !this.battle?.done) return 'Finish the battle first.';
    clearTimeout(this.turnHandle);
    // Shields and the wall made before this battle are gone; new ones stay for the next battle.
    const d = this.defense;
    d.shields = d.shields.filter((sh) => sh.round >= this.roundNo);
    if (d.wall && d.wall.round < this.roundNo) d.wall = null;
    this.phase = 'setup';
    this.battle = null;
    this.results = null;
    this.lastShot = null;
    for (const p of this.players.list()) Object.assign(p, emptyRound());
    return null;
  }

  /**
   * Throw for the current turn. aim = {angle, power, at?} or 'auto'.
   * With the power bar on, the power comes from the bar at the moment the player let go
   * (aim.at, server time): the server works it out, it never trusts a power from a tablet.
   */
  fire(aim, { timeout = false } = {}) {
    if (this.phase !== 'battle' || !this.battle || this.battle.busy || !this.battle.turn) return;
    const b = this.battle;
    const now = Date.now();
    if (aim !== 'auto' && !timeout && b.osc) {
      // Let-go time: a little in the past is fine (network), never in the future.
      let at = Number(aim?.at);
      if (!Number.isFinite(at) || at > now || at < now - 700) at = now;
      aim = { angle: aim?.angle, power: oscPower(at - b.turnAt, this.oscPeriodFor(b.turn)) };
    }
    clearTimeout(this.turnHandle);
    const isSuper = Boolean(b.turn.super);
    const shot = b.fire(aim, this.rockFor(b.turn), now);
    if (!shot) return;
    shot.id = ++this.shotId;
    shot.t0 = now; // server time of the throw: every screen animates from it
    shot.timeout = timeout;
    shot.super = isSuper;
    // A teacher rock may cross the block zone: the kids can press Block, and the damage
    // (interception, then the wall or a shield) is decided when the zone closes.
    const win = shot.side === 'teacher' && this.settings.intercept !== 'off' && this.blockers().length
      ? guardWindow(shot.points, GUARD_WIDTH[this.settings.intercept]) : null;
    if (win) {
      shot.guard = win;
      this.guard = { shot, from: now + win.from, to: now + win.to, tries: new Map(), hits: [], done: false };
      const g = this.guard;
      this.guardHandle = setTimeout(() => this.resolveGuard(g), win.to + BLOCK_TOLERANCE + 200);
    } else if (shot.side === 'teacher') this.block(shot);
    this.battle.busy = true;
    const by = shot.by ? this.players.get(shot.by) : null;
    if (!win) this.stats.addShot(shot, by, this.roundNo);
    if (by?.logRow) {
      const zone = (shot.hit || 'miss') + (shot.target ? ' + target' : '') + (shot.timeout ? ' (too slow)' : '');
      if (isSuper) by.logRow.superShot = `${zone} ${shot.damage}`;
      else Object.assign(by.logRow, { rock: shot.rock, zone, damage: shot.damage });
      if (!isSuper && !by.logRow.action) by.logRow.action = ACTION_NAMES.attack;
    }
    // A throw without a choice (defense off, or Auto throw) is an Attack too.
    if (by && !isSuper && !b.turn.chose) this.stats.addAction(by, 'attack');
    this.lastShot = { ...shot, byName: by ? by.name : 'Teacher', points: undefined };
    this.sendAll({ t: 'shot', ...shot, byName: this.lastShot.byName });
    this.broadcast();
    // Damage is applied when the ball lands on every screen.
    this.shotHandle = setTimeout(() => {
      if (this.guard?.shot === shot) this.resolveGuard(this.guard);
      const target = enemyOf(shot.side);
      this.castles[target] = Math.max(0, this.castles[target] - shot.damage);
      this.battle.busy = false;
      this.battle.consume();
      if (this.castles[target] <= 0) {
        this.phase = 'over';
        this.winner = shot.side;
      }
      this.startTurn();
      this.broadcast();
    }, shot.durationMs + this.shotPauseMs);
  }

  /**
   * A teacher rock that hits the castle (not "So close") meets the wall first, then a shield.
   * The wall stops it all; a shield stops shieldBlock % of it. Changes shot.damage.
   */
  block(shot) {
    const d = this.defense;
    if (!shot.hit || shot.hit === 'near' || shot.damage <= 0) return;
    if (d.wall?.count > 0) {
      shot.blocked = shot.damage;
      shot.blockedBy = 'wall';
      if (--d.wall.count <= 0) d.wall = null;
      this.stats.addBlocked(null, shot.blocked);
    } else if (d.shields.length) {
      const sh = d.shields.shift();
      shot.blocked = Math.round((shot.damage * this.settings.shieldBlock) / 100);
      shot.blockedBy = 'shield';
      // Credit the kid who made the shield (stats, and the record row of that round).
      this.stats.addBlocked(this.players.get(sh.by), shot.blocked);
      if (sh.row) sh.row.blocked = (Number(sh.row.blocked) || 0) + shot.blocked;
    } else return;
    shot.damage -= shot.blocked;
  }

  /**
   * Word difficulty. Easy (if the teacher wants): no Gold at the first Send.
   * Hard: the medal goes one step up (Gold → Gold + Fast), or the team gets an extra shield
   * (it may go over the maximum: it is the kid's reward).
   */
  applyLevel(p) {
    const st = this.settings;
    if (p.level === 'easy' && st.easyNoGold && p.tier === 'gold') {
      p.tier = 'silver';
      p.fast = false;
    }
    if (p.level !== 'hard') return;
    if (st.hardBonus === 'shield' && st.shield) {
      this.defense.shields.push({ round: this.roundNo, by: p.id, row: null, bonus: true });
      this.stats.addShield(p);
      p.bonus = 'shield';
    } else {
      if (p.tier === 'gold') p.fast = true;
      else p.tier = TIER_UP[p.tier] || p.tier;
      p.bonus = 'tier';
    }
  }

  /** Kids who may block a teacher rock this round: Gold or Silver, and here. */
  blockers() {
    return this.players.list().filter((p) => p.status === 'won' && (p.tier === 'gold' || p.tier === 'silver') && p.connected);
  }

  /** A kid pressed Block (or tapped the rock). One try per teacher rock. */
  tryBlock(p, at) {
    const g = this.guard;
    if (!g || g.done || g.tries.has(p.id) || !this.blockers().includes(p)) return;
    const now = Date.now();
    // The press time comes from the tablet's synced clock: a little in the past is fine.
    let t = Number(at);
    if (!Number.isFinite(t) || t > now + 150 || t < now - 700) t = now;
    const ok = t >= g.from - BLOCK_TOLERANCE && t <= g.to + BLOCK_TOLERANCE;
    g.tries.set(p.id, ok);
    this.stats.addAirTry(p, ok);
    if (p.logRow) {
      p.logRow.airTries = (p.logRow.airTries || 0) + 1;
      if (ok) p.logRow.airBlocks = (p.logRow.airBlocks || 0) + 1;
    }
    this.sendToPlayer(p.id, { t: 'blockResult', ok });
    if (ok) {
      g.hits.push(p.id);
      const cut = g.hits.length >= 2 ? this.settings.interceptTwo : this.settings.interceptOne;
      this.sendAll({ t: 'intercept', id: g.shot.id, by: p.id, byName: p.name, n: g.hits.length, destroyed: cut >= 100 });
    }
    this.broadcast();
  }

  /** The block zone is closed: interception cuts the damage, then the wall or a shield. */
  resolveGuard(g) {
    if (g.done) return;
    g.done = true;
    clearTimeout(this.guardHandle);
    const shot = g.shot;
    const n = g.hits.length;
    if (n) {
      const cut = n >= 2 ? this.settings.interceptTwo : this.settings.interceptOne;
      shot.saved = Math.round((shot.damage * cut) / 100);
      shot.damage -= shot.saved;
      shot.intercepted = n;
      shot.destroyed = cut >= 100;
      // The damage stopped is shared by the kids who blocked it.
      for (const id of g.hits) {
        const p = this.players.get(id);
        const share = Math.round(shot.saved / n);
        if (p) this.stats.addBlocked(p, share);
        if (p?.logRow) p.logRow.blocked = (Number(p.logRow.blocked) || 0) + share;
      }
    }
    this.block(shot);
    this.stats.addShot(shot, null, this.roundNo);
    if (this.lastShot?.id === shot.id) Object.assign(this.lastShot, { damage: shot.damage, blocked: shot.blocked, blockedBy: shot.blockedBy, saved: shot.saved, intercepted: shot.intercepted });
    this.sendAll({ t: 'resolve', id: shot.id, damage: shot.damage, blocked: shot.blocked || 0, blockedBy: shot.blockedBy || null, saved: shot.saved || 0, intercepted: n, destroyed: Boolean(shot.destroyed) });
    if (this.guard === g) this.guard = null;
    this.broadcast();
  }

  /** Rock for a turn: a kid throws the rock of their medal, the teacher the chosen one. */
  rockFor(turn) {
    if (!turn) return null;
    if (turn.rock) return turn.rock;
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
          this.applyLevel(p);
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
      if (turn?.side === 'team' && turn.by === p.id && turn.stage === 'aim') this.fire(msg);
    } else if (msg.t === 'action') {
      this.chooseAction(p, msg.kind);
      this.broadcast();
    } else if (msg.t === 'block') {
      this.tryBlock(p, msg.at);
    } else if (msg.t === 'vote') {
      this.vote(p, msg.prize);
      this.broadcast();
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
        if (LEVELS.includes(msg.level)) p.level = msg.level;
        this.refreshAutoLife();
        return null;
      }
      case 'level': {
        // Word difficulty, next to each word in the panel.
        if (this.phase !== 'setup') return 'You can change words only before the round starts.';
        const p = this.players.get(msg.id);
        if (p && LEVELS.includes(msg.level)) p.level = msg.level;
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
        else if (this.phase === 'battle' && this.battle && !this.battle.busy) {
          this.battle.consume();
          this.startTurn();
        }
        return null;
      case 'openBattle':
        return this.openBattle();
      case 'prize':
        // The teacher decides the streak prize (on a tie, or at any time).
        if (this.phase === 'results' && this.results?.streak === 'all' && PRIZES.includes(msg.prize)) this.results.prize = msg.prize;
        return null;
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
          this.battle.removeKid(p.id);
          if (this.battle.turn?.by === p.id && !this.battle.busy) {
            this.battle.advance();
            this.startTurn();
          }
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
    if (HARD_BONUS.includes(msg.hardBonus)) this.settings.hardBonus = msg.hardBonus;
    if (msg.easyNoGold != null) this.settings.easyNoGold = Boolean(msg.easyNoGold);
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
    // Throw difficulty. A preset sets several at once; single settings can follow it.
    if (PRESETS[msg.preset]) Object.assign(this.settings, presetValues(msg.preset));
    if (TRAJECTORIES.includes(msg.trajectory)) this.settings.trajectory = msg.trajectory;
    if (msg.trajectoryRounds != null) this.settings.trajectoryRounds = clamp(msg.trajectoryRounds, 1, 20);
    if (WINDS.includes(msg.wind)) this.settings.wind = msg.wind;
    if (msg.osc != null) this.settings.osc = Boolean(msg.osc);
    if (OSC_SPEEDS.includes(msg.oscSpeed)) this.settings.oscSpeed = msg.oscSpeed;
    if (msg.throwTimer != null) this.settings.throwTimer = Number(msg.throwTimer) > 0 ? clamp(msg.throwTimer, 5, 15) : 0;
    if (TARGETS.includes(msg.target)) this.settings.target = msg.target;
    if (msg.targetPoints != null) this.settings.targetPoints = clamp(msg.targetPoints, 0, 50);
    // Defense: from the next turn.
    if (msg.shield != null) this.settings.shield = Boolean(msg.shield);
    if (msg.shieldBlock != null) this.settings.shieldBlock = Math.min(100, Math.max(10, Math.round(Number(msg.shieldBlock) / 5) * 5 || 10));
    if (msg.shieldMax != null) this.settings.shieldMax = clamp(msg.shieldMax, 1, 3);
    if (msg.repair != null) this.settings.repair = Boolean(msg.repair);
    if (msg.repairPoints != null) this.settings.repairPoints = clamp(msg.repairPoints, 1, 30);
    if (msg.streak != null) this.settings.streak = Boolean(msg.streak);
    // Interception: from the next teacher throw.
    if (INTERCEPTS.includes(msg.intercept)) this.settings.intercept = msg.intercept;
    if (msg.interceptOne != null) this.settings.interceptOne = Math.min(100, Math.max(0, Math.round(Number(msg.interceptOne) / 5) * 5 || 0));
    if (msg.interceptTwo != null) this.settings.interceptTwo = Math.min(100, Math.max(0, Math.round(Number(msg.interceptTwo) / 5) * 5 || 0));
    if (msg.castleHp != null) {
      const auto = msg.castleHp === 'auto' || msg.castleHp === '' || !Number(msg.castleHp);
      this.settings.castleHp = auto ? 'auto' : clamp(msg.castleHp, LIMITS.minHp, LIMITS.maxHp);
    }
    // Before the first throw of a game a new life (fixed, or Auto after a throw or defense
    // setting changed) is used at once; otherwise from the next New game.
    if (this.roundNo <= 1 && this.castlesUntouched() && ['setup', 'round', 'results'].includes(this.phase)) {
      const life = this.lifeFor(this.lifeKids());
      if (life !== this.castles.max) this.setLife(life);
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
        turn: b.turn
          ? {
              side: b.turn.side,
              by: b.turn.by,
              byName: by ? by.name : 'Teacher',
              rock: this.rockFor(b.turn),
              guide: this.guideFor(b.turn), // trajectory guide for whoever throws
              at: b.turnAt,                 // turn start (the power bar moves from here)
              oscMs: this.oscPeriodFor(b.turn),
              deadline: b.deadline,         // throw timer, or null
              stage: b.turn.stage,          // 'choose' → 'aim' (or 'shield' / 'repair')
              chooseDeadline: b.chooseDeadline,
              super: Boolean(b.turn.super), // the giant streak rock
              actions: by && b.turn.stage === 'choose' ? this.actionsFor(by) : null,
            }
          : null,
        wind: b.wind,
        target: b.target,
        targetPoints: b.targetPoints,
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
      lastAction: this.lastAction,
      defense: { shields: this.defense.shields.length, wall: this.defense.wall?.count || 0 },
      // Block zone of the teacher rock in the air (server times), and how many kids blocked it.
      guard: this.guard && !this.guard.done ? { id: this.guard.shot.id, from: this.guard.from, to: this.guard.to, hits: this.guard.hits.length } : null,
      votes: this.results?.streak === 'all' ? this.voteCounts() : null,
      sound: this.settings.tabletSound,
      // End-of-game numbers and awards (no words in it, so every screen may have it).
      stats: this.phase === 'over' ? this.stats.summary() : null,
      names: this.players.list().map((p) => ({ name: p.name, connected: p.connected })),
    };
  }

  voteCounts() {
    const n = { super: 0, wall: 0, voters: this.voters().length };
    for (const v of this.votes.values()) n[v]++;
    return n;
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
          vote: this.votes.get(p.id) || null,
          level: p.word ? p.level : null,
          bonus: p.bonus,
          // Interception: may this kid press Block now, and what happened to the press.
          canBlock: Boolean(this.guard && !this.guard.done && this.blockers().includes(p)),
          blockTry: this.guard && this.guard.tries.has(p.id) ? this.guard.tries.get(p.id) : null,
        }
      : null;
    return v;
  }

  teacherView() {
    const v = this.common();
    v.settings = this.settings;
    v.autoLife = this.autoLife(this.lifeKids());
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
      level: p.level,
      bonus: p.bonus,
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
        level: p.word ? p.level : null,
        bonus: p.bonus,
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
