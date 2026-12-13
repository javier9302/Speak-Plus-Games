// Every message between the browsers and the server, in one place.
// All messages are JSON objects with a "t" (type) field.
//
// ── Student tablet → server ─────────────────────────────────────────
//   hello   { role: 'student', token? }   first message; with a saved token
//                                          the tablet gets its player back
//   join    { name }                       enter the game with a name
//   type    { ch, seq }                    a letter in the box under the cursor
//   erase   { seq }                        ⌫: clear a box
//   select  { i, seq }                     tap on a box: the cursor goes there
//   send    { seq }                        check the whole word (all boxes full)
//                                          seq numbers the tablet's edits (see studentView)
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
//                  waitStart? (0–3 s), waitStep? (0–2 s), waitMax? (0–8 s),
//                  goldMax? (send number), silverMax? (send number) }
//   remove       { id }                    take a kid out of the list
//   clearLog
//   addBot                                 a fake kid that types (with mistakes) and throws, for testing
//
// ── Server → browsers ───────────────────────────────────────────────
//   welcome   { token, id }                student: you are this player
//   needName                               student: unknown token, ask for a name
//   error     { message }
//   state     { ...view }                  full view for that browser (see game.js)
//   checked   { ok, wrong: [{i, ch}], waitMs, tier, fast }   student: result of a send
//                                          (wrong boxes flash red and are emptied;
//                                           the keyboard waits waitMs)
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
  maxBots: 6,
};

/** Medals for a solved word (by number of sends; see settings goldMax / silverMax). */
export const TIERS = ['gold', 'silver', 'bronze'];
