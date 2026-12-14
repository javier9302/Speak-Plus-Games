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
//   launch  { angle, power, at? }          throw, when it is this kid's turn; with the
//                                          power bar on, power is ignored: the server
//                                          works it out from at (let-go time, server clock,
//                                          up to 0.7 s ago); only after choosing Attack
//   action  { kind }                       on this kid's turn: 'attack' | 'shield' | 'repair'
//                                          (8 s, then Attack; see battle.turn.actions)
//   vote    { prize }                      team streak: 'super' | 'wall' (results screen)
//   block   { at }                         interception: Block pressed (or the rock tapped) at
//                                          'at' (synced server clock); once per teacher rock
//
// ── Teacher panel → server ──────────────────────────────────────────
//   hello        { role: 'teacher' }
//   assign       { id, word }              word for one kid ('' removes it)
//   start                                  start the word round
//   pause / resume                         freeze / continue the timer
//   skip                                   round: end it now · battle: skip this throw
//   openBattle                             results → battle (a streak vote tie must be decided first)
//   prize        { prize }                 decide the streak prize: 'super' | 'wall'
//   nextRound                              battle finished → write new words
//   launch       { angle, power, at? }     teacher throw (same power bar rule)
//   auto                                   computer throws for whoever's turn it is
//   reset                                  new game (players and log stay)
//   settings     { duration?, castleHp? ('auto' or a number), tabletSound?,
//                  waitStart? (0–3 s), waitStep? (0–2 s), waitMax? (0–8 s),
//                  goldMax? (send number), silverMax? (send number),
//                  zonePoints? ({zone: 0–50} or 'default'), rockMult? ({tier: 0–3} or 'default'),
//                  teacherRock? ('gold'|'silver'|'bronze'),
//                  preset? ('easy'|'normal'|'challenge': sets the throw settings below),
//                  trajectory? ('always'|'gold'|'first'|'short'|'off'), trajectoryRounds? (1–20),
//                  wind? ('off'|'light'|'strong'|'random'), osc? (power bar on/off),
//                  oscSpeed? ('slow'|'normal'|'fast'), throwTimer? (0 = off, or 5–15 s),
//                  target? ('off'|'static'|'moving'), targetPoints? (0–50),
//                  shield?, shieldBlock? (10–100 %), shieldMax? (1–3),
//                  repair?, repairPoints? (1–30), streak? (team streak prize on/off),
//                  intercept? ('off'|'easy'|'normal'|'hard'), interceptOne? / interceptTwo? (0–100 %) }
//                  trajectory changes at once; wind, power bar, timer and target from the next battle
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
//   shot      { side, by, aim, rock, points, hit, target, base, wind, mult, damage,
//               timeout, super, blocked?, blockedBy? ('shield'|'wall'), durationMs }   battle animation
//   action    { kind, by, byName, amount, id }   a kid chose Shield or Repair (animation)
//   (shot also has id, t0 = server time of the throw, and guard = {from, to} ms: the block zone)
//   blockResult { ok }                     student: was the Block press in the zone
//   intercept { id, by, byName, n, destroyed }   a kid blocked the rock in the air (animation)
//   resolve   { id, damage, blocked, blockedBy, saved, intercepted, destroyed }
//                                          final damage of a teacher rock that had a block zone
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
