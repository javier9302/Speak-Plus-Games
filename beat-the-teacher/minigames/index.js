// Mini-games: what happens on the projector while the class answers the quiz.
// The quiz engine (server/game.js) runs the questions; a mini-game only reacts.
// To add one (for example Castle Siege): write minigames/<id>.js with the
// interface below, add it to MINIGAMES, and write its drawing code in
// public/minigames/<id>.js (see the interface at the top of that folder's robot-run.js).
//
// Server side (this folder), a module exports:
//   id, name, blurb                 shown on /host when picking a mini-game
//   pace                            'together' (default: everyone on the same question) or 'own'
//                                   (every child answers their own questions; see robot-race.js:
//                                   onLevelStart, onAnswer, setDone, boost, give instead of
//                                   onQuestionStart / onQuestionResult)
//   settings: [{ key, label, options: [{ value, label }], default, live }]
//                                   the teacher's options; live = can change mid-game
//   create({ settings, emit }) →    an instance for one game. emit(fx) sends a one-off
//                                   effect ({ kind, … }) to the screens and tablets.
// An instance has:
//   addPlayer(p) · removePlayer(id) · setConnected(id, on) · setSettings(s)
//   start()                         the game begins (also after "Try again")
//   onQuestionStart(round)          a question is shown
//   onQuestionResult(results)       [{ id, answered, correct, speed }] speed: 1 = instant, 0 = at the buzzer
//   onTick(dt, phase)               ~20 times a second; dt in seconds. phase: lobby|ready|question|reveal|event|end
//   interlude(done, total)          after a question: null, or { kind, title, warn, active, result } (ms)
//                                   to run a special event (Robot Run: the laser) before the next one
//   onEvent(stage)                  the event moves on: 'warn' → 'active' → 'result'
//   onInput(id, input)              a tablet's movement pad during an event: { x, y } from -1 to 1
//   controlsFor(id)                 null, or { type: 'pad' } when the tablet should show the pad
//   snapshot()                      everything the screen draws (sent ~15 times a second)
//   playerView(id)                  the little the tablet needs (its own position, the safe zone…)
//   status()                        { hearts, maxHearts, lost } — lost = the teacher wins now

import robotRun from './robot-run.js';
import robotRace from './robot-race.js';

export const MINIGAMES = [robotRun, robotRace];
export const getMinigame = id => MINIGAMES.find(m => m.id === id) || MINIGAMES[0];

/** The settings with defaults filled in and unknown values dropped. */
export function cleanSettings(mg, given = {}) {
  const out = {};
  for (const s of mg.settings) {
    const v = given[s.key];
    out[s.key] = s.options.some(o => o.value === v) ? v : s.default;
  }
  return out;
}

/** What /host needs to draw the picker. */
export const describe = () => MINIGAMES.map(m => ({ id: m.id, name: m.name, blurb: m.blurb, pace: m.pace || 'together', settings: m.settings }));
