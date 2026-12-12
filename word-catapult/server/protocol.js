// Every message between the browsers and the server, in one place.
// All messages are JSON objects with a "t" (type) field.
//
// ── Student tablet → server ─────────────────────────────────────────
//   hello   { role: 'student', token? }   first message; with a saved token
//                                          the tablet gets its player back
//   join    { name }                       enter the game with a name
//   letter  { ch }                         one key of the on-screen keyboard
//   launch  { angle, power }               throw, when it is this kid's turn
//
// ── Teacher panel → server ──────────────────────────────────────────
//   hello        { role: 'teacher' }
//   assign       { id, word }              word for one kid ('' removes it)
//   start                                  start the word round
//   pause / resume                         freeze / continue the timer
//   skip                                   round: end it now · battle: skip this throw
//   openBattle                             results → battle
//   nextRound                              battle finished → write new words
//   launch       { angle, power }          teacher throw
//   auto                                   computer throws for whoever's turn it is
//   reset                                  new game (players and log stay)
//   settings     { duration?, castleHp? ('auto' or a number), tabletSound?,
//                  lives? (0 = off, 1–10), freeze? (0–5 s) }
//   remove       { id }                    take a kid out of the list
//   clearLog
//
// ── Server → browsers ───────────────────────────────────────────────
//   welcome   { token, id }                student: you are this player
//   needName                               student: unknown token, ask for a name
//   error     { message }
//   state     { ...view }                  full view for that browser (see game.js)
//   letter    { ok, index, ch, lives, freezeMs }   student: result of one key
//                                          (lives = hearts left, freezeMs = keyboard frozen this long)
//   shot      { side, by, points, hit, damage, durationMs }   battle animation
//
// Phases: 'setup' (lobby / writing words) → 'round' → 'results' → 'battle' → 'setup' …
//         'over' when a castle falls.

export const PHASES = ['setup', 'round', 'results', 'battle', 'over'];

export const LIMITS = {
  minDuration: 10,
  maxDuration: 180,
  minHp: 10,
  maxHp: 1000,
  maxName: 16,
  maxWord: 24,
  maxLives: 10,
  maxFreeze: 5,
};

/** The freeze grows with each wrong key in a row on the same box, up to this. */
export const FREEZE_MAX_MS = 6000;
