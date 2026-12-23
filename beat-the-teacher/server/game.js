// One game room: the quiz engine. No sockets here (server/index.js wires them),
// so tests can drive a room directly. The room is the only source of truth:
// screens and tablets only draw what it sends, and send taps and pad moves.
//
// Together (Bot Chase: everyone on the same question):
//   lobby → ready (tablets load the pictures, 3-2-1) → question → reveal
//   → [event: warn → active → result]  → question … → end (won | lost)
// Race (Robot Race, a mini-game with pace 'own': every child has their own questions):
//   lobby → ready → race (level 1) → [event: laser] → levelup → race (level 2) … → end
//
// Everything lives in memory: nothing is ever written to disk.

import crypto from 'node:crypto';
import { validateQuiz, buildRounds, shuffle } from '../public/shared/quiz.js';
import { AVATARS, avatarById } from '../public/shared/avatars.js';
import { getMinigame, cleanSettings } from '../minigames/index.js';

export const MAX_PLAYERS = 40;
export const TIMING = { readyMax: 20000, countdown: 3000, reveal: 6000, allAnswered: 900, lostDelay: 2600 };
const DEFAULTS = { minigame: 'robot-run', autoNext: true, tabletVoice: true, readAloud: 'listen', mode: 'all', minutes: 5, mg: {} };
// readAloud: 'listen' = only questions with no words on screen (children read the words themselves),
// 'all' = every question, 'off' = never.
// Game length: 'all' = every question once, in the JSON's order. 'timed' = play for a number of
// minutes: the questions come shuffled and repeat (with new wrong answers and new positions).
export const MINUTES = [2, 3, 5, 7, 10, 15];
// Race: right/wrong shows on the tablet this long; each level gives a bit less time per question.
export const RACE = { feedback: 1500, levelup: 3500, timeFactor: 0.85, minTime: 6, boostEvery: 3, maxBoosts: 3, boostWait: 12000 };

const cleanName = s => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);

export class Room {
  constructor({ pin, key, settings = {}, rnd = Math.random }) {
    this.pin = pin;
    this.key = key || crypto.randomBytes(16).toString('hex');
    this.rnd = rnd;
    this.seen = Date.now();
    this.players = new Map();          // id → { id, token, name, avatar, on, correct, answered, ready }
    this.banned = new Set();           // tokens of kicked players
    this.images = new Map();           // key (lowercase file name) → { id, buf, type }
    this.imageById = new Map();
    this.quiz = null;                  // the validated quiz (validateQuiz(...).quiz)
    this.report = null;
    this.settings = { ...DEFAULTS };
    this.setSettings(settings);
    this.phase = 'lobby';
    this.paused = false;
    this.clock = 0;                    // game time in ms (stops while paused)
    this.phaseEnd = Infinity;
    this.rounds = [];
    this.qi = -1;
    this.answers = new Map();          // player id → { choice, ms, correct }
    this.event = null;                 // { kind, title, stage, times }
    this.result = null;                // 'won' | 'lost'
    this.endAt = null;                 // the teacher wins after the "Oh no!" animation
    this.countdown = false;
    this.version = 0;                  // bumps on every change the clients must see
    this.listeners = { fx: () => {} };
    this.newMinigame();
  }

  // ---- helpers ------------------------------------------------------------
  changed() { this.version++; }
  get mgDef() { return getMinigame(this.settings.minigame); }
  newMinigame() {
    this.mg = this.mgDef.create({ settings: this.settings.mg, rnd: this.rnd, emit: fx => this.listeners.fx(fx) });
    for (const p of this.players.values()) { this.mg.addPlayer(p); if (!p.on) this.mg.setConnected(p.id, false); }
  }
  connected() { return [...this.players.values()].filter(p => p.on); }
  get round() { return this.rounds[this.qi] || null; }
  timeLeft() { return Number.isFinite(this.phaseEnd) ? Math.max(0, this.phaseEnd - this.clock) : null; }
  setPhase(phase, ms) {
    this.phase = phase;
    this.phaseEnd = ms === undefined || ms === null ? Infinity : this.clock + ms;
    this.changed();
  }

  setSettings(s = {}) {
    const inGame = !['lobby', 'end'].includes(this.phase);
    let switched = false;
    if (s.minigame && !inGame && getMinigame(s.minigame).id !== this.settings.minigame) { this.settings.minigame = getMinigame(s.minigame).id; switched = true; }
    if (typeof s.autoNext === 'boolean') this.settings.autoNext = s.autoNext;
    if (typeof s.tabletVoice === 'boolean') this.settings.tabletVoice = s.tabletVoice;
    if (['listen', 'all', 'off'].includes(s.readAloud)) this.settings.readAloud = s.readAloud;
    if (!inGame && ['all', 'timed'].includes(s.mode)) this.settings.mode = s.mode;
    if (!inGame && MINUTES.includes(Number(s.minutes))) this.settings.minutes = Number(s.minutes);
    const def = getMinigame(this.settings.minigame);
    const old = this.settings.mg || {};
    const next = cleanSettings(def, { ...old, ...(s.mg || {}) });
    if (inGame) for (const opt of def.settings) if (!opt.live) next[opt.key] = old[opt.key] ?? next[opt.key];  // e.g. hearts: only before starting
    this.settings.mg = next;
    if (this.mg && switched) this.newMinigame();
    else if (this.mg) this.mg.setSettings(next);
    if (inGame && this.phase === 'reveal' && typeof s.autoNext === 'boolean') this.phaseEnd = s.autoNext ? this.clock + TIMING.reveal : Infinity;
    this.changed();
  }

  // ---- players ------------------------------------------------------------
  takenAvatars() { return new Set([...this.players.values()].map(p => p.avatar)); }

  addPlayer({ name, avatar }) {
    if (this.players.size >= MAX_PLAYERS) return { error: 'full', text: 'This game is full.' };
    const a = avatarById(avatar);
    if (!a) return { error: 'avatar', text: 'Pick an animal.' };
    const taken = this.takenAvatars();
    if (taken.has(a.id) && taken.size < AVATARS.length) return { error: 'avatar', text: 'Someone has that animal. Pick another one!' };
    const p = {
      id: crypto.randomBytes(6).toString('hex'),
      token: crypto.randomBytes(16).toString('hex'),
      name: cleanName(name) || a.name, avatar: a.id, on: true, correct: 0, answered: 0, ready: false
    };
    this.players.set(p.id, p);
    this.mg.addPlayer(p);
    if (this.isRace && ['race', 'levelup', 'event', 'ready'].includes(this.phase)) this.raceJoin(p);
    this.changed();
    return { player: p };
  }

  playerByToken(token) {
    if (!token) return null;
    for (const p of this.players.values()) if (p.token === token) return p;
    return null;
  }

  setConnected(id, on) {
    const p = this.players.get(id);
    if (!p || p.on === on) return;
    p.on = on;
    this.mg.setConnected(id, on);
    if (this.isRace) {
      // A sleeping tablet's question waits for it (no time-outs while away).
      if (!on) p.offAt = this.clock;
      else if (p.offAt !== undefined) { const away = this.clock - p.offAt; if (p.q) p.qEnd += away; if (p.fb) p.fb.until += away; if (p.boostPending) p.boostUntil += away; }
    }
    // If everybody still here has answered, don't wait for the one who left.
    if (!on && this.phase === 'question') this.checkAllAnswered();
    if (!on) this.checkReady();
    this.changed();
  }

  kick(id) {
    const p = this.players.get(id);
    if (!p) return null;
    this.players.delete(id);
    this.banned.add(p.token);
    this.answers.delete(id);
    this.mg.removePlayer(id);
    if (this.phase === 'question') this.checkAllAnswered();
    this.checkReady();
    this.changed();
    return p;
  }

  // ---- quiz and images ----------------------------------------------------
  addImage(name, buf, type) {
    const key = String(name).replace(/\\/g, '/').split('/').pop().toLowerCase();
    const id = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16) + (type === 'image/webp' ? '.webp' : type === 'image/png' ? '.png' : '.jpg');
    const old = this.images.get(key);
    if (old) this.imageById.delete(old.id);
    const img = { id, key, buf, type };
    this.images.set(key, img);
    this.imageById.set(id, img);
    return img;
  }
  clearImages() { this.images.clear(); this.imageById.clear(); }
  imageUrl(key) { const img = this.images.get(key); return img ? `/img/${this.pin}/${img.id}` : null; }

  loadQuiz(json) {
    if (!['lobby', 'end'].includes(this.phase)) return { ok: false, errors: ['Stop the game before loading another quiz.'], warnings: [], missing: [], unused: [] };
    const report = validateQuiz(json, [...this.images.keys()]);
    this.report = report;
    this.quiz = report.ok ? report.quiz : null;
    if (this.phase === 'end') this.toLobby();
    this.changed();
    return report;
  }

  clearQuiz() { this.quiz = null; this.report = null; this.clearImages(); this.changed(); }

  // ---- game flow ----------------------------------------------------------
  start() {
    if (!this.quiz) return { error: 'Load a quiz first.' };
    if (!['lobby', 'end'].includes(this.phase)) return { error: 'The game is already running.' };
    this.isRace = this.mgDef.pace === 'own';
    this.level = 0;
    this.timed = !this.isRace && this.settings.mode === 'timed';
    this.gameTotal = this.timed ? this.settings.minutes * 60000 : null;
    this.gameLeft = this.gameTotal;
    this.lastCorrect = new Map();      // question number → where its right answer was last time
    this.rounds = [];
    if (this.timed) this.addDeck();
    else if (!this.isRace) this.rounds = buildRounds(this.quiz, [...this.images.keys()], this.rnd);
    this.qi = -1;
    this.answers.clear();
    this.result = null; this.endAt = null; this.event = null; this.paused = false;
    for (const p of this.players.values()) { p.correct = 0; p.answered = 0; p.ready = false; if (this.isRace) this.raceReset(p); }
    this.newMinigame();
    this.mg.start();
    this.countdown = false;
    this.setPhase('ready', TIMING.readyMax);
    this.checkReady();
    return { ok: true };
  }

  /**
   * Timed mode: every question once more, in a new random order, with new wrong answers
   * (picked again) and new positions. The same question never comes twice in a row,
   * and its right answer never stays on the same button as the last time it was shown.
   */
  addDeck() {
    let deck = shuffle(buildRounds(this.quiz, [...this.images.keys()], this.rnd), this.rnd);
    const prev = this.rounds[this.rounds.length - 1];
    if (prev && deck.length > 1 && deck[0].n === prev.n) deck.push(deck.shift());
    for (const r of deck) {
      const was = this.lastCorrect.get(r.n);
      if (was !== undefined && was === r.correct && r.options.length > 1) {
        const to = (r.correct + 1 + Math.floor(this.rnd() * (r.options.length - 1))) % r.options.length;
        [r.options[r.correct], r.options[to]] = [r.options[to], r.options[r.correct]];
        r.correct = to;
      }
      this.lastCorrect.set(r.n, r.correct);
    }
    this.rounds.push(...deck);
  }

  /** The pictures of this game, for the tablets to load before the first question. */
  preloadList() {
    // Timed games and races pick new wrong pictures every round: load them all.
    if (this.timed || this.isRace) return [...this.images.keys()].map(k => this.imageUrl(k)).filter(Boolean);
    const keys = new Set();
    for (const r of this.rounds) {
      if (r.image) keys.add(r.image);
      for (const o of r.options) if (o.image) keys.add(o.image);
    }
    return [...keys].map(k => this.imageUrl(k)).filter(Boolean);
  }

  markReady(id) {
    const p = this.players.get(id);
    if (!p || p.ready) return;
    p.ready = true;
    this.changed();
    this.checkReady();
  }
  checkReady() {
    if (this.phase !== 'ready' || this.countdown) return;
    if (this.connected().every(p => p.ready)) this.beginCountdown();
  }
  beginCountdown() {
    if (this.phase !== 'ready' || this.countdown) return;
    this.countdown = true;
    this.phaseEnd = this.clock + TIMING.countdown;
    this.changed();
  }

  startQuestion(i) {
    this.qi = i;
    this.answers.clear();
    const r = this.round;
    this.setPhase('question', r.time * 1000);
    this.qStart = this.clock;
    this.mg.onQuestionStart(r);
  }

  answer(id, qi, choice) {
    if (this.isRace) return this.raceAnswer(id, qi, choice);
    const p = this.players.get(id);
    if (!p || this.phase !== 'question' || this.paused || qi !== this.qi || this.answers.has(id)) return false;
    const r = this.round;
    if (!Number.isInteger(choice) || choice < 0 || choice >= r.options.length) return false;
    const ms = this.clock - this.qStart;
    this.answers.set(id, { choice, ms, correct: choice === r.correct });
    this.changed();
    this.checkAllAnswered();
    return true;
  }

  checkAllAnswered() {
    const here = this.connected();
    if (this.phase === 'question' && here.length && here.every(p => this.answers.has(p.id))) {
      this.phaseEnd = Math.min(this.phaseEnd, this.clock + TIMING.allAnswered);
      this.changed();
    }
  }

  reveal() {
    const r = this.round;
    const results = [];
    for (const p of this.players.values()) {
      const a = this.answers.get(p.id);
      if (!a && !p.on) continue;               // a sleeping tablet is not punished
      if (a) { p.answered++; if (a.correct) p.correct++; }
      results.push({ id: p.id, answered: !!a, correct: !!a?.correct, speed: a ? Math.max(0, 1 - a.ms / (r.time * 1000)) : 0 });
    }
    this.mg.onQuestionResult(results);
    this.setPhase('reveal', this.settings.autoNext ? TIMING.reveal : null);
  }

  /** Start a laser (or other event) from a mini-game's interlude(): one or more shots. */
  openEvent(ev) {
    this.event = { kind: ev.kind, title: ev.title, stage: 'warn', shot: 1, shots: ev.shots || 1, final: !!ev.final,
      patternName: ev.patternName || null, info: ev, times: { warn: ev.warn, active: ev.active, result: ev.result } };
    this.mg.onEvent('warn', ev);
    this.setPhase('event', ev.warn);
  }

  /** The event is over (all shots fired). */
  closeEvent() {
    const final = this.event?.final;
    this.mg.onEvent('done');
    this.event = null;
    if (!this.isRace) return this.nextQuestion();
    if (final) return this.finish(true);
    this.levelUp();
  }

  afterQuestion() {
    if (this.timed && this.gameLeft <= 0) return this.finish(true);   // time's up: no laser now
    const done = this.qi + 1, total = this.timed ? Infinity : this.rounds.length;
    const ev = this.mg.interlude(done, total);
    if (ev) return this.openEvent(ev);
    this.nextQuestion();
  }

  nextQuestion() {
    this.event = null;
    if (this.timed) {
      if (this.gameLeft <= 0) return this.finish(true);
      if (this.qi + 1 >= this.rounds.length) this.addDeck();
    } else if (this.qi + 1 >= this.rounds.length) return this.finish(true);
    this.startQuestion(this.qi + 1);
  }

  advanceEvent() {
    const e = this.event;
    if (e.stage === 'warn') { e.stage = 'active'; this.mg.onEvent('active'); this.setPhase('event', e.times.active); }
    else if (e.stage === 'active') { e.stage = 'result'; this.mg.onEvent('result'); this.setPhase('event', e.times.result); }
    else if (e.shot < e.shots) {
      // Another shot: new zones, everybody moves again.
      e.shot++; e.stage = 'warn';
      this.mg.onEvent('warn', e.info);
      this.setPhase('event', e.times.warn);
    } else this.closeEvent();
  }

  finish(won) {
    this.result = won ? 'won' : 'lost';
    this.endAt = null;
    this.event = null;
    this.mg.finish(won);
    this.setPhase('end');
  }

  /** Called ~20 times a second by the server. dt in ms. */
  tick(dt) {
    const phase = this.phase;
    if (this.paused) return;
    this.clock += dt;
    this.mg.onTick(dt / 1000, phase);
    // The game clock runs during questions, answers and events (not during "Get ready").
    // When it reaches 0 the current question still finishes, then the game ends.
    if (this.timed && this.gameLeft > 0 && ['question', 'reveal', 'event'].includes(phase) && this.endAt === null) {
      this.gameLeft = Math.max(0, this.gameLeft - dt);
      if (this.gameLeft === 0) this.changed();
    }
    if (phase === 'race' && this.endAt === null) this.raceTick();
    if (['question', 'reveal', 'event', 'race', 'levelup'].includes(phase) && this.endAt === null && this.mg.status().lost) {
      this.endAt = this.clock + TIMING.lostDelay;
      this.changed();
    }
    if (this.endAt !== null && this.clock >= this.endAt) return this.finish(false);
    if (this.endAt !== null) return;          // the "Oh no!" moment: nothing else moves on
    if (this.clock < this.phaseEnd) return;
    this.advance();
  }

  advance() {
    if (this.phase === 'ready') { if (!this.countdown) return this.beginCountdown(); return this.isRace ? this.startLevel(1) : this.startQuestion(0); }
    if (this.phase === 'levelup') return this.startLevel(this.level + 1);
    if (this.phase === 'race') return this.endLevel();            // the level clock ran out
    if (this.phase === 'question') return this.reveal();
    if (this.phase === 'reveal') return this.afterQuestion();
    if (this.phase === 'event') return this.advanceEvent();
  }

  // ---- race: every child has their own questions ----------------------------
  /** Levels are timed: everybody keeps answering until the level clock runs out (nobody waits). */
  get raceSettings() {
    const min = Number(this.settings.mg.levelMinutes) || 3;
    return { levelMs: min * 60000, levels: this.settings.mg.levels || 3 };
  }
  raceReset(p) {
    Object.assign(p, { deck: [], lastCorrect: new Map(), qn: 0, q: null, qEnd: 0, fb: null, levelDone: 0, streak: 0, boostPending: false, boostUntil: 0, boosts: 0, helped: 0, offAt: undefined });
  }
  /** A child who joins in the middle of a race starts answering straight away. */
  raceJoin(p) {
    this.raceReset(p);
    if (this.phase !== 'race') return;
    this.mg.setDone(p.id, false);
    this.raceNext(p);
  }
  /** This child's own deck: the whole quiz shuffled, refilled with new answers when it runs out. */
  raceRefill(p) {
    const deck = shuffle(buildRounds(this.quiz, [...this.images.keys()], this.rnd), this.rnd);
    if (p.q && deck.length > 1 && deck[0].n === p.q.n) deck.push(deck.shift());
    for (const r of deck) {
      const was = p.lastCorrect.get(r.n);
      if (was !== undefined && was === r.correct && r.options.length > 1) {
        const to = (r.correct + 1 + Math.floor(this.rnd() * (r.options.length - 1))) % r.options.length;
        [r.options[r.correct], r.options[to]] = [r.options[to], r.options[r.correct]];
        r.correct = to;
      }
      p.lastCorrect.set(r.n, r.correct);
    }
    p.deck = deck;
  }
  /** Seconds for a question at the current level (a bit less every level). */
  levelTime(t) { return Math.max(Math.min(t, RACE.minTime), Math.round(t * RACE.timeFactor ** (this.level - 1))); }
  raceNext(p) {
    if (!p.deck.length) this.raceRefill(p);
    p.q = p.deck.shift();
    p.qn++;
    p.qTime = this.levelTime(p.q.time);
    p.qStart = this.clock;
    p.qEnd = this.clock + p.qTime * 1000;
    p.fb = null;
  }
  startLevel(n) {
    this.level = n;
    const { levelMs } = this.raceSettings;
    this.event = null;
    for (const p of this.players.values()) {
      if (!p.deck) this.raceReset(p);
      Object.assign(p, { levelDone: 0, fb: null, boostPending: false });
      this.raceNext(p);
      this.mg.setDone(p.id, false);
    }
    this.setPhase('race', levelMs);
    this.mg.onLevelStart(n);
    this.listeners.fx({ kind: 'level', level: n, levels: this.raceSettings.levels });
  }
  raceAnswer(id, qn, choice) {
    const p = this.players.get(id);
    if (!p || this.phase !== 'race' || this.paused || this.endAt !== null || !p.q || p.fb || p.boostPending || qn !== p.qn) return false;
    if (!Number.isInteger(choice) || choice < 0 || choice >= p.q.options.length) return false;
    this.raceResolve(p, choice);
    return true;
  }
  raceResolve(p, choice) {
    const correct = choice === p.q.correct;
    p.answered++; p.levelDone++;
    if (correct) {
      p.correct++; p.streak++;
      // 3 right in a row = a boost, chosen straight away on a full-screen card (Me / Help a friend).
      if (p.streak % RACE.boostEvery === 0) { p.boostPending = true; this.listeners.fx({ kind: 'got-boost', id: p.id }); }
    } else p.streak = 0;
    const speed = Math.max(0, 1 - (this.clock - p.qStart) / (p.qTime * 1000));
    this.mg.onAnswer(p.id, { correct, speed });
    p.fb = { correct, choice, right: p.q.correct, timeout: choice === null, until: this.clock + RACE.feedback, answerWord: p.q.answerWord };
    this.changed();
  }
  raceTick() {
    for (const p of this.players.values()) {
      if (!p.on || !p.deck) continue;
      if (p.fb && this.clock >= p.fb.until) {
        if (p.boostPending) { p.q = null; p.fb = null; p.boostUntil = this.clock + RACE.boostWait; }
        else this.raceNext(p);
        this.changed();
      } else if (p.boostPending && !p.q && this.clock >= p.boostUntil) this.useBoost(p.id, false);   // nobody tapped: use it
      else if (!p.fb && p.q && this.clock >= p.qEnd) this.raceResolve(p, null);   // time's up = wrong
    }
  }
  endLevel() {
    for (const p of this.players.values()) {
      if (p.boostPending) { this.mg.boost(p.id); p.boostPending = false; }   // a boost not chosen yet still counts
      p.q = null; p.fb = null;
    }
    // After every level the Laser Room; after the last one it is the FINAL LASER, then the team wins.
    const last = this.level >= this.raceSettings.levels;
    const ev = this.mg.interlude({ final: last });
    if (ev) return this.openEvent(ev);
    if (last) return this.finish(true);
    this.levelUp();
  }
  levelUp() { this.setPhase('levelup', RACE.levelup); this.listeners.fx({ kind: 'levelup', level: this.level + 1 }); }
  /** A boost: use it myself, or give it to the friend closest to the robot. */
  useBoost(id, give) {
    const p = this.players.get(id);
    if (!p || !this.isRace || this.phase !== 'race' || this.paused || this.endAt !== null || !p.boostPending) return { ok: false };
    let to = give ? this.mg.give(id) : null;
    if (!to) to = this.mg.boost(id);
    p.boostPending = false;
    p.boosts++;
    if (give && to !== id) p.helped++;
    if (!p.q && !p.fb) this.raceNext(p);
    this.changed();
    if (!to) return { ok: false };
    return { ok: true, to, toName: this.players.get(to)?.name, toAvatar: this.players.get(to)?.avatar };
  }
  /** Who a boost would help: the friend closest to the robot (not me). */
  helpTarget(id) {
    const to = this.mg.closestOther?.(id);
    const o = to && this.players.get(to);
    return o ? { name: o.name, avatar: o.avatar } : null;
  }
  raceInfo() {
    if (!this.isRace || this.phase === 'lobby') return null;
    const { levelMs, levels } = this.raceSettings;
    return {
      level: this.level, levels, levelMs,
      left: this.phase === 'race' ? Math.round(this.timeLeft() ?? 0) : null,
      running: this.phase === 'race' && !this.paused,
      answered: this.connected().reduce((s, p) => s + (p.levelDone || 0), 0)
    };
  }

  // ---- teacher controls ---------------------------------------------------
  /** Robot Race: the teacher makes the robot slower (-1) or faster (+1) during the race. */
  changeSpeed(dir) {
    const opt = this.mgDef.settings.find(o => o.key === 'robotSpeed');
    if (!opt) return;
    const vals = opt.options.map(o => o.value);
    const i = Math.max(0, vals.indexOf(this.settings.mg.robotSpeed ?? opt.default));
    const to = vals[Math.max(0, Math.min(vals.length - 1, i + (dir > 0 ? 1 : -1)))];
    this.setSettings({ mg: { robotSpeed: to } });
  }
  pause() { if (!['lobby', 'end'].includes(this.phase) && !this.paused) { this.paused = true; this.changed(); } }
  resume() { if (this.paused) { this.paused = false; this.changed(); } }
  /** Next: skip the waiting (reveal, event, get ready). */
  next() {
    if (this.paused || this.endAt !== null) return;
    if (this.phase === 'ready') return this.countdown ? this.advance() : this.beginCountdown();
    if (this.phase === 'race') return this.endLevel();          // the teacher ends the level now
    if (this.phase === 'levelup') return this.advance();
    if (this.phase === 'question') return this.reveal();
    if (this.phase === 'reveal' || this.phase === 'event') return this.advance();
  }
  /** Skip question: go to the next one, nobody gains or loses anything. */
  skip() {
    if (this.paused || this.endAt !== null) return;
    if (this.phase === 'question' || this.phase === 'reveal') return this.nextQuestion();
    if (this.phase === 'event') return this.closeEvent();
  }
  toLobby() {
    this.phase = 'lobby'; this.paused = false; this.result = null; this.endAt = null; this.event = null;
    this.qi = -1; this.rounds = []; this.answers.clear(); this.phaseEnd = Infinity; this.countdown = false; this.timed = false; this.isRace = false; this.level = 0;
    this.newMinigame();
    this.changed();
  }

  // ---- what the clients see -----------------------------------------------
  eventInfo() {
    const e = this.event;
    return e ? { kind: e.kind, title: e.title, stage: e.stage, shot: e.shot, shots: e.shots, final: e.final, patternName: e.patternName,
      left: this.phase === 'event' ? this.timeLeft() : null, stageMs: e.times?.[e.stage] ?? null } : null;
  }

  /** Timed games: { left, total, up } in ms (up = time is over, the last question finishes). */
  gameClock() {
    if (!this.timed || this.phase === 'lobby') return null;
    return { left: Math.round(this.gameLeft), total: this.gameTotal, up: this.gameLeft <= 0, running: ['question', 'reveal', 'event'].includes(this.phase) && !this.paused };
  }

  publicQuestion() {
    const r = this.round;
    if (!r) return null;
    const reveal = this.phase !== 'question';
    return {
      qi: this.qi, n: this.qi + 1, total: this.timed ? null : this.rounds.length, type: r.type, time: r.time,
      prompt: r.prompt, speak: r.speak, image: r.image ? this.imageUrl(r.image) : null,
      options: r.options.map(o => (o.image ? { image: this.imageUrl(o.image) } : { text: o.text })),
      correct: reveal ? r.correct : undefined,
      answerWord: reveal ? r.answerWord : undefined
    };
  }

  /** For the host page and the projector screens. */
  publicState() {
    const q = ['question', 'reveal'].includes(this.phase) || (this.phase === 'event' && this.round) ? this.publicQuestion() : null;
    let counts = null;
    if (this.phase === 'reveal' && this.round) {
      counts = this.round.options.map(() => 0);
      for (const a of this.answers.values()) counts[a.choice]++;
    }
    const st = this.mg.status();
    return {
      pin: this.pin, phase: this.phase, paused: this.paused, countdown: this.countdown, oh: this.endAt !== null,
      timeLeft: this.timeLeft(), result: this.result, game: this.gameClock(), race: this.raceInfo(),
      quiz: this.quiz ? { title: this.quiz.title, voice: this.quiz.voice, questions: this.quiz.questions.length, images: this.images.size } : null,
      question: q, counts,
      answered: this.phase === 'question' ? this.answers.size : null,
      event: this.eventInfo(),
      hearts: st.hearts, maxHearts: st.maxHearts,
      settings: this.settings, minigame: this.mgDef.id,
      preload: this.phase === 'lobby' ? [] : this.preloadList(),
      players: [...this.players.values()].map(p => ({
        id: p.id, name: p.name, avatar: p.avatar, on: p.on, correct: p.correct, answeredCount: p.answered, ready: p.ready,
        answered: this.answers.has(p.id),
        ...(this.isRace ? { levelDone: p.levelDone || 0, boostPending: !!p.boostPending, boosts: p.boosts || 0, helped: p.helped || 0 } : {})
      }))
    };
  }

  /** Race: this child's own question (never its answer until they have answered). */
  racePlayerState(p) {
    const q = this.phase === 'race' && p.q ? p.q : null;
    const st = this.mg.status();
    return {
      phase: this.phase, paused: this.paused, countdown: this.countdown, oh: this.endAt !== null, race: this.raceInfo(),
      timeLeft: q && !p.fb ? Math.max(0, p.qEnd - this.clock) : null, result: this.result, game: null,
      me: { id: p.id, name: p.name, avatar: p.avatar, stars: p.correct, boosts: p.boosts || 0, streak: p.streak || 0, helped: p.helped || 0, levelDone: p.levelDone || 0,
        boostPending: this.phase === 'race' && !!p.boostPending && !p.fb,
        helpTarget: this.phase === 'race' && p.boostPending ? this.helpTarget(p.id) : null },
      voice: this.quiz?.voice || 'en-US', tabletVoice: this.settings.tabletVoice, readAloud: this.settings.readAloud,
      question: q ? {
        qi: p.qn, n: p.levelDone + 1, total: null, type: q.type, time: p.qTime,
        prompt: q.prompt, speak: q.speak, image: q.image ? this.imageUrl(q.image) : null,
        options: q.options.map(o => (o.image ? { image: this.imageUrl(o.image) } : { text: o.text }))
      } : null,
      feedback: p.fb ? { correct: p.fb.correct, timeout: p.fb.timeout, choice: p.fb.choice, right: p.fb.right, answerWord: p.fb.answerWord } : null,
      myChoice: null,
      event: this.eventInfo(),
      controls: this.phase === 'event' ? this.mg.controlsFor(p.id) : null,
      preload: this.phase === 'ready' || (this.phase !== 'lobby' && !p.ready) ? this.preloadList() : [],
      ready: p.ready,
      hearts: st.hearts, maxHearts: st.maxHearts,
      team: this.phase === 'end' ? { players: this.players.size, correct: [...this.players.values()].reduce((s, x) => s + x.correct, 0) } : null
    };
  }

  /** For one tablet: only what that child needs (never the right answer before the reveal). */
  playerState(id) {
    const p = this.players.get(id);
    if (!p) return null;
    if (this.isRace) return this.racePlayerState(p);
    const q = ['question', 'reveal'].includes(this.phase) ? this.publicQuestion() : null;
    const mine = this.answers.get(id);
    const out = {
      phase: this.phase, paused: this.paused, countdown: this.countdown, oh: this.endAt !== null,
      timeLeft: this.timeLeft(), result: this.result, game: this.gameClock(),
      me: { id: p.id, name: p.name, avatar: p.avatar, stars: p.correct },
      voice: this.quiz?.voice || 'en-US', tabletVoice: this.settings.tabletVoice, readAloud: this.settings.readAloud,
      question: q, myChoice: mine ? mine.choice : null,
      event: this.eventInfo(),
      controls: this.phase === 'event' ? this.mg.controlsFor(id) : null,
      preload: this.phase === 'ready' || (this.phase !== 'lobby' && !p.ready) ? this.preloadList() : [],
      ready: p.ready,
      hearts: this.mg.status().hearts, maxHearts: this.mg.status().maxHearts,
      team: this.phase === 'end' ? { players: this.players.size, correct: [...this.players.values()].reduce((s, x) => s + x.correct, 0) } : null
    };
    if (this.phase === 'reveal' && q) out.outcome = mine ? (mine.correct ? 'right' : 'wrong') : 'none';
    return out;
  }
}
