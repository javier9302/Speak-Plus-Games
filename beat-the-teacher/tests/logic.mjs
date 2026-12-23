// Tests without a browser or network: the quiz format (validation, options),
// the game engine and Bot Chase. Run: node tests/logic.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateQuiz, buildRounds, parseQuizText, wordFromFile } from '../public/shared/quiz.js';
import { readsAloud } from '../public/shared/ui.js';
import { Room, TIMING } from '../server/game.js';
import robotRace from '../minigames/robot-race.js';
import { splitCaps, makeLayout, evaluate, collide, reachable, startSpots, patternFor, PATTERNS } from '../minigames/laser-room.js';

/** Test helper: during a Laser Room shot, put every child in a zone with free space (a class that gets it right). */
function solveRoom(room) {
  const r = room.mg._debug.room;
  if (!r || room.event?.stage !== 'active') return;
  const used = r.layout.zones.map(() => 0);
  for (const k of room.mg._debug.kids.values()) {
    if (!k.on) continue;
    const i = r.layout.zones.findIndex((z, j) => !z.cap || used[j] < z.cap);
    const z = r.layout.zones[i], a = used[i] * 2.1, d = used[i] ? Math.min(z.r * 0.35, 30) : 0;
    used[i]++;
    k.sx = z.x + Math.cos(a) * d; k.y = z.y + Math.sin(a) * d;
  }
}
/** Run a whole laser event (all shots), solving each shot unless `fail`. */
function runLaser(room, fail = false) {
  for (let i = 0; i < 4000 && room.phase === 'event'; i++) { if (!fail) solveRoom(room); room.tick(50); }
}

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0, failed = 0;
const check = (name, ok, extra = '') => { if (ok) { passed++; console.log('  ✔', name); } else { failed++; console.log('  ✘', name, extra); } };
function seeded(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }; }

const SAMPLE_DIR = path.join(ROOT, 'quizzes', 'sample-restaurant');
const sample = JSON.parse(fs.readFileSync(path.join(SAMPLE_DIR, 'quiz.json'), 'utf8'));
const sampleImages = JSON.parse(fs.readFileSync(path.join(SAMPLE_DIR, 'files.json'), 'utf8'));

console.log('Sample quiz');
{
  const r = validateQuiz(sample, sampleImages);
  check('the sample quiz is valid with its pictures', r.ok, JSON.stringify(r.errors.concat(r.missing)));
  check('it has 10 questions', r.quiz.questions.length === 10);
  check('it uses the three word types (no sentence questions)', new Set(r.quiz.questions.map(q => q.type)).size === 3 && !r.quiz.questions.some(q => q.type === 'text'));
  check('no sentences in the sample: every prompt is one word', r.quiz.questions.every(q => !q.prompt || !/\s|\?/.test(q.prompt.trim()) || q.prompt.split(' ').length <= 2));
  check('unused pictures are listed (apple, hamburger, sushi)', ['apple.jpg', 'hamburger.jpg', 'sushi.jpg'].every(n => r.unused.includes(n)));
  check('every picture on disk is in files.json', fs.readdirSync(SAMPLE_DIR).filter(f => f.endsWith('.jpg')).sort().join() === [...sampleImages].sort().join());
}

console.log('Validation');
{
  const q7 = { title: 'T', questions: [...Array(6)].map(() => ({ type: 'text', prompt: 'p', answers: ['a', 'b'], correct: 0 })).concat([{ type: 'text', prompt: 'p', answers: ['a', 'b'] }]) };
  const r = validateQuiz(q7, []);
  check('Question 7: \'correct\' is missing', r.errors.some(e => e.startsWith('Question 7:') && e.includes('"correct" is missing')), r.errors.join(' | '));

  const caseQuiz = { title: 'T', questions: [{ type: 'word-to-picture', prompt: 'Which?', answer: 'Fork.JPG' }] };
  const rc = validateQuiz(caseQuiz, ['photos/fork.jpg', 'a.png', 'b.webp', 'c.jpeg']);
  check('image names match case-insensitively (and ignore folders)', rc.ok && rc.images['Fork.JPG'] === 'fork.jpg');
  const re = validateQuiz({ title: 'T', questions: [{ type: 'word-to-picture', prompt: 'Which?', answer: 'fork' }] }, ['fork.jpg', 'a.png', 'b.png', 'c.png']);
  check('a name without extension matches fork.jpg', re.ok);

  const rm = validateQuiz({ title: 'T', questions: [{ type: 'listen-to-picture', say: 'cat', answer: 'cat.jpg' }, { type: 'picture-to-word', image: 'Cat.jpg', answer: 'cat', wrong: ['dog'] }] }, ['dog.jpg', 'x.jpg']);
  check('missing pictures are listed with their question numbers', !rm.ok && rm.missing.length === 1 && rm.missing[0].name === 'cat.jpg' && rm.missing[0].questions.join() === '1,2');
  check('unused pictures are listed', rm.unused.join() === 'dog.jpg,x.jpg');

  const bad = validateQuiz({ title: 'T', defaultTime: 3, questions: [{ type: 'quiz' }, { type: 'text', prompt: 'p', answers: ['a'], correct: 0 }, { type: 'text', prompt: 'p', answers: ['a', 'b'], correct: 5 }, { type: 'word-to-picture', prompt: 'x' }, { type: 'listen-to-picture', answer: 'a.jpg' }, { type: 'text', prompt: 'p', answers: ['a', 'b'], correct: 0, anwser: 1 }] }, ['a.jpg']);
  const has = (n, txt) => bad.errors.some(e => e.startsWith(`Question ${n}:`) && e.includes(txt));
  check('unknown type is explained', has(1, 'unknown type "quiz"'));
  check('too few answers', has(2, '2 to 4 answers'));
  check('"correct" out of range', has(3, 'from 0 to 1'));
  check('picture question without "answer"', has(4, '"answer" is missing'));
  check('listen-to-picture without "say"', has(5, '"say" is missing'));
  check('defaultTime out of range', bad.errors.some(e => e.includes('defaultTime')));
  check('a typo in a field name is a warning', bad.warnings.some(w => w.includes('Question 6') && w.includes('"anwser"')));
  check('"correct" can be the answer text', validateQuiz({ questions: [{ type: 'text', prompt: 'p', answers: ['Yes', 'No'], correct: 'no' }] }, []).quiz.questions[0].correct === 1);

  const pj = parseQuizText('{\n  "title": "x",\n  "questions": [\n    { "type": "text" }\n    { "type": "text" }\n  ]\n}');
  check('broken JSON says where (line 5)', !!pj.error && /line 5/.test(pj.error), pj.error);
  check('a file name becomes the word read aloud', wordFromFile('ice-cream.JPG') === 'ice cream');
}

console.log('Answer options');
{
  const r = validateQuiz(sample, sampleImages);
  let okFour = true, okUnique = true, okCorrect = true, okFixed = true, positions = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    const rounds = buildRounds(r.quiz, sampleImages.map(n => n.toLowerCase()), seeded(seed));
    rounds.forEach((rd, i) => {
      const q = r.quiz.questions[i];
      const keys = rd.options.map(o => o.image || o.text.toLowerCase());
      if (q.type !== 'text' && rd.options.length !== 4) okFour = false;
      if (new Set(keys).size !== keys.length) okUnique = false;
      const right = rd.options[rd.correct];
      if ((right.image || right.text) !== (q.type === 'text' ? q.answers[q.correct] : q.answer)) okCorrect = false;
      if (i === 0 && !(keys.includes('spoon.jpg') && keys.includes('chopsticks.jpg'))) okFixed = false;
      if (i === 0) positions.add(rd.correct);
    });
  }
  check('picture and word questions always have 4 options', okFour);
  check('never the same picture or word twice', okUnique);
  check('the right answer is always where "correct" says', okCorrect);
  check('"wrong" pictures are always used', okFixed);
  check('answer positions are shuffled', positions.size === 4);
  const rounds = buildRounds(r.quiz, sampleImages, seeded(3));
  check('listen-to-picture has no text to show', rounds[2].prompt === null && rounds[2].speak === 'banana');
  check('a word question has the word, and no sentence is added', rounds[0].prompt === 'fork' && rounds[0].speak === 'fork');
  const ptw = rounds.find(rd => rd.type === 'picture-to-word');
  check('picture-to-word without a prompt shows no sentence ("What is this?" is gone)', ptw.prompt === null);
  const dup = buildRounds(validateQuiz({ questions: [{ type: 'word-to-picture', prompt: 'Fork', say: 'fork', answer: 'a.jpg' }] }, ['a.jpg', 'b.jpg']).quiz, ['a.jpg', 'b.jpg'], seeded(1));
  check('prompt and "say" the same word → read once, not twice', dup[0].speak === 'fork');
  check('read aloud (default): only when no word is on screen', readsAloud({ type: 'listen-to-picture' }) && !readsAloud({ type: 'word-to-picture' }) && !readsAloud({ type: 'picture-to-word' }) && !readsAloud({ type: 'text' }));
  check('read aloud "every question" and "never"', readsAloud({ type: 'word-to-picture' }, 'all') && !readsAloud({ type: 'listen-to-picture' }, 'off'));
}

console.log('Engine: a full game');
async function play({ answerRight, hearts = 3, laserEvery = 3, players = 3, speed = 'normal', moveToZone = true }) {
  const room = new Room({ pin: '1234', rnd: seeded(7) });
  const fx = [];
  room.listeners.fx = f => fx.push(f);
  for (const n of sampleImages) room.addImage(n, Buffer.from(n), 'image/jpeg');
  const rep = room.loadQuiz(sample);
  if (!rep.ok) throw new Error('quiz not ok');
  room.setSettings({ mg: { hearts, laserEvery, robotSpeed: speed } });
  const kids = [];
  for (let i = 0; i < players; i++) kids.push(room.addPlayer({ name: 'Kid' + i, avatar: ['cat', 'dog', 'panda', 'fox'][i] }).player);
  room.start();
  for (const k of kids) room.markReady(k.id);
  const seen = { phases: new Set(), events: 0, questions: new Set() };
  for (let step = 0; step < 20000 && room.phase !== 'end'; step++) {
    room.tick(50);
    seen.phases.add(room.phase);
    if (room.phase === 'question') {
      seen.questions.add(room.qi);
      kids.forEach((k, i) => {
        if (room.answers.has(k.id)) return;
        const r = room.round;
        const right = answerRight(i, room.qi);
        room.answer(k.id, room.qi, right ? r.correct : (r.correct + 1) % r.options.length);
      });
    }
    if (room.phase === 'event' && room.event.stage === 'active' && moveToZone) {
      const z = room.mg.snapshot().zone;
      for (const k of kids) {
        const me = room.mg.snapshot().kids.find(x => x.id === k.id);
        room.mg.onInput(k.id, { x: Math.sign(z.x - me.x) * Math.min(1, Math.abs(z.x - me.x) / 40), y: Math.sign(z.y - me.y) * Math.min(1, Math.abs(z.y - me.y) / 40) });
      }
    }
    if (room.phase === 'event' && room.event.stage === 'warn') seen.events++;
  }
  return { room, fx, seen, kids };
}
{
  const g = await play({ answerRight: () => true });
  check('a class that answers right wins', g.room.phase === 'end' && g.room.result === 'won', g.room.result);
  check('it went through every question', g.seen.questions.size === 10);
  check('the laser came (every 3 questions → 3 times)', g.fx.filter(f => f.kind === 'laser-warn').length === 3);
  check('everybody in the safe zone → no heart lost', g.fx.filter(f => f.kind === 'laser-fire').every(f => !f.lostHeart) && g.room.mg.status().hearts === 3);
  check('right answers are counted per player', g.room.players.get(g.kids[0].id).correct === 10);
  const st = g.room.playerState(g.kids[0].id);
  check('the tablet sees the result at the end', st.phase === 'end' && st.result === 'won');
}
{
  const g = await play({ answerRight: () => true, moveToZone: false, laserEvery: 2, hearts: 5 });
  check('nobody moves to the safe zone → the laser costs hearts', g.fx.some(f => f.kind === 'laser-fire' && f.lostHeart));
}
{
  const g = await play({ answerRight: () => false, hearts: 1, speed: 'hard', laserEvery: 0 });
  check('a class that always answers wrong loses to the robot', g.room.phase === 'end' && g.room.result === 'lost');
  check('the robot caught someone first ("Oh no!")', g.fx.some(f => f.kind === 'catch'));
}

console.log('Engine: rules');
{
  const room = new Room({ pin: '5555', rnd: seeded(2) });
  for (const n of sampleImages) room.addImage(n, Buffer.from(n), 'image/jpeg');
  room.loadQuiz(sample);
  const a = room.addPlayer({ name: '  Ken  ', avatar: 'cat' }).player;
  check('names are trimmed', a.name === 'Ken');
  check('the same animal twice is refused', room.addPlayer({ name: 'X', avatar: 'cat' }).error === 'avatar');
  const b = room.addPlayer({ name: '', avatar: 'panda' }).player;
  check('no name → the animal\'s name', b.name === 'Panda');
  check('an unknown animal is refused', room.addPlayer({ name: 'Y', avatar: 'robot' }).error === 'avatar');
  room.setSettings({ mg: { hearts: 2 } });
  room.start();
  check('no question before the tablets load the pictures', room.phase === 'ready' && !room.countdown);
  const used = new Set(room.rounds.flatMap(r => [r.image, ...r.options.map(o => o.image)]).filter(Boolean));
  check('every picture of this game is in the preload list', room.preloadList().length === used.size && used.size >= 9);
  room.markReady(a.id);
  room.setConnected(b.id, false);
  check('a sleeping tablet doesn\'t hold the start', room.countdown === true);
  room.setConnected(b.id, true);
  for (let i = 0; i < TIMING.countdown / 50 + 2; i++) room.tick(50);
  check('then the first question', room.phase === 'question' && room.qi === 0);
  check('the hearts setting is used', room.mg.status().maxHearts === 2);
  room.setSettings({ mg: { hearts: 5 } });
  check('hearts can\'t change in the middle of a game', room.settings.mg.hearts === 2);
  room.setSettings({ mg: { robotSpeed: 'hard' } });
  check('robot speed can change in the middle of a game', room.settings.mg.robotSpeed === 'hard');
  const ps = room.playerState(a.id);
  check('the tablet never gets the right answer during the question', ps.question.correct === undefined && room.publicState().question.correct === undefined);
  check('an answer is accepted once', room.answer(a.id, 0, 1) === true && room.answer(a.id, 0, 2) === false);
  check('an answer for another question is refused', room.answer(b.id, 3, 0) === false);
  room.pause();
  const t = room.timeLeft();
  for (let i = 0; i < 40; i++) room.tick(50);
  check('pause stops the clock', room.timeLeft() === t);
  check('no answers while paused', room.answer(b.id, 0, 0) === false);
  room.resume();
  room.answer(b.id, 0, room.round.correct);
  for (let i = 0; i < TIMING.allAnswered / 50 + 2; i++) room.tick(50);
  check('everybody answered → the answer is shown early', room.phase === 'reveal');
  check('now the right answer is sent', room.publicState().question.correct === room.round.correct && room.playerState(b.id).outcome === 'right');
  check('answer counts per option', room.publicState().counts.reduce((x, y) => x + y, 0) === 2);
  room.skip();
  check('skip → next question', room.phase === 'question' && room.qi === 1);
  room.skip();
  check('skip during a question → the one after, nobody gains or loses', room.qi === 2 && room.mg.status().hearts === 2);
  const kicked = room.kick(b.id);
  check('kick removes the player', !room.players.has(b.id) && room.banned.has(kicked.token));
  room.toLobby();
  check('stop → back to the lobby with the quiz still loaded', room.phase === 'lobby' && !!room.quiz);
}

console.log('Timed mode (play for N minutes)');
{
  const room = new Room({ pin: '7777', rnd: seeded(11) });
  for (const n of sampleImages) room.addImage(n, Buffer.from(n), 'image/jpeg');
  room.loadQuiz(sample);
  room.setSettings({ mode: 'timed', minutes: 3, mg: { hearts: 5, laserEvery: 0, robotSpeed: 'easy' } });
  const k = room.addPlayer({ name: 'Ann', avatar: 'cat' }).player;
  room.start();
  room.markReady(k.id);
  check('timed: the tablets load every picture (wrong answers change every round)', room.preloadList().length === sampleImages.length);
  const shown = [];                 // { n, correct, options } in play order
  let endedMidQuestion = false, pausedOk = null, upSeen = false;
  for (let step = 0; step < 200000 && room.phase !== 'end'; step++) {
    const before = room.phase;
    room.tick(50);
    if (before === 'question' && room.phase === 'end') endedMidQuestion = true;
    if (room.gameClock()?.up && room.phase === 'question') upSeen = true;
    if (room.phase === 'question' && !room.answers.has(k.id)) {
      const r = room.round;
      shown.push({ n: r.n, correct: r.correct, options: r.options.map(o => o.image || o.text) });
      // Pause once in the middle: the game clock must stop too.
      if (shown.length === 5 && pausedOk === null) {
        room.pause(); const left = room.gameLeft;
        for (let i = 0; i < 100; i++) room.tick(50);
        pausedOk = room.gameLeft === left; room.resume();
      }
      room.answer(k.id, room.qi, r.correct);
    }
    if (room.phase === 'reveal') room.next();
  }
  const counts = {};
  for (const q of shown) counts[q.n] = (counts[q.n] || 0) + 1;
  check('timed: the game ends when the time is up, and the team wins', room.phase === 'end' && room.result === 'won');
  check('timed: the questions repeat (more than the 10 in the quiz)', shown.length > 10, shown.length);
  check('timed: every question comes once before any repeats', new Set(shown.slice(0, 10).map(q => q.n)).size === 10);
  check('timed: the order is shuffled (not the quiz order)', shown.slice(0, 10).map(q => q.n).join() !== '1,2,3,4,5,6,7,8,9,10');
  check('timed: the next round is in a different order', shown.length >= 20 && shown.slice(10, 20).map(q => q.n).join() !== shown.slice(0, 10).map(q => q.n).join());
  check('timed: never the same question twice in a row', shown.every((q, i) => i === 0 || q.n !== shown[i - 1].n));
  let samePos = 0, sameOptions = 0, repeats = 0;
  const last = new Map();
  for (const q of shown) {
    const prev = last.get(q.n);
    if (prev) { repeats++; if (prev.correct === q.correct) samePos++; if (prev.options.join() === q.options.join()) sameOptions++; }
    last.set(q.n, q);
  }
  check('timed: a repeated question never has its answer on the same button', repeats > 0 && samePos === 0, `${samePos}/${repeats}`);
  check('timed: repeated questions get new answers (order and wrong options)', sameOptions === 0, `${sameOptions}/${repeats}`);
  const pic = shown.filter(q => q.n === 5).map(q => q.options.slice().sort().join());
  check('timed: picture questions get different wrong pictures when they repeat', pic.length > 1 && new Set(pic).size > 1, pic.join(' | '));
  check('timed: the game clock stops during a pause', pausedOk === true);
  check('timed: when the time is up the last question still finishes', upSeen && !endedMidQuestion);
  check('timed: "total" is not shown (no "3 / 10")', room.publicQuestion() === null || room.publicQuestion().total === null);
}
{
  const room = new Room({ pin: '7778', rnd: seeded(3) });
  for (const n of sampleImages) room.addImage(n, Buffer.from(n), 'image/jpeg');
  room.loadQuiz(sample);
  room.setSettings({ mode: 'timed', minutes: 99 });
  check('timed: only the listed lengths are accepted', room.settings.minutes === 5);
  room.setSettings({ minutes: 2 });
  room.start();
  room.setSettings({ minutes: 10, mode: 'all' });
  check('timed: the length can\'t change in the middle of a game', room.settings.minutes === 2 && room.settings.mode === 'timed');
  room.toLobby();
  room.setSettings({ mode: 'all' });
  room.start();
  check('"All questions once" still plays the quiz order, 10 questions', room.rounds.length === 10 && room.rounds.map(r => r.n).join() === '1,2,3,4,5,6,7,8,9,10' && room.gameClock() === null);
}

console.log('Race (Robot Race: own questions, levels, boosts)');
{
  const room = new Room({ pin: '8888', rnd: seeded(21) });
  const fx = [];
  room.listeners.fx = f => fx.push(f);
  for (const n of sampleImages) room.addImage(n, Buffer.from(n), 'image/jpeg');
  room.loadQuiz(sample);
  room.setSettings({ minigame: 'robot-race', mg: { levelMinutes: 1, levels: 2, laser: 'on', hearts: 5, robotSpeed: 'easy' } });
  const ks = ['cat', 'dog', 'panda'].map(a => room.addPlayer({ name: a, avatar: a }).player);
  room.start();
  check('race: tablets load every picture', room.preloadList().length === sampleImages.length);
  for (const k of ks) room.markReady(k.id);
  for (let i = 0; i < 70; i++) room.tick(50);
  check('race: after 3-2-1, level 1 starts', room.phase === 'race' && room.level === 1);
  const firsts = ks.map(k => room.playerState(k.id).question);
  check('race: every child has their own question', firsts.every(q => q && q.options.length >= 2));
  check('race: children get different question orders', new Set(ks.map(k => k.deck.map(r => r.n).join())).size > 1);
  check('race: the tablet never gets the answer before answering', firsts.every(q => q.correct === undefined) && !JSON.stringify(room.playerState(ks[0].id).question).includes('correct'));
  check('race: the projector gets no question', room.publicState().question === null);
  const t1 = firsts[0].time;
  // Kid 0 answers right 3 times in a row → a boost.
  const answerRight = k => { const ps = room.playerState(k.id); room.answer(k.id, ps.question.qi, k.q.correct); };
  const answerWrong = k => { const ps = room.playerState(k.id); room.answer(k.id, ps.question.qi, (k.q.correct + 1) % k.q.options.length); };
  const waitFb = () => { for (let i = 0; i < 35; i++) room.tick(50); };
  const play = k => { if (k.boostPending && !k.q) room.useBoost(k.id, false); else if (k.q && !k.fb) answerRight(k); };
  answerRight(ks[0]);
  const fb = room.playerState(ks[0].id).feedback;
  check('race: right answer → feedback on the tablet', fb && fb.correct === true);
  check('race: no second answer during the feedback', room.answer(ks[0].id, room.playerState(ks[0].id).question.qi, 0) === false);
  waitFb();
  check('race: then the next question comes by itself', room.playerState(ks[0].id).question.n === 2 && !room.playerState(ks[0].id).feedback);
  answerRight(ks[0]); waitFb(); answerRight(ks[0]); waitFb();
  const bs = room.playerState(ks[0].id);
  check('race: 3 right in a row = a boost, chosen on a full-screen card (the next question waits)', ks[0].boostPending && bs.me.boostPending && !bs.question && bs.me.helpTarget?.name && fx.some(f => f.kind === 'got-boost' && f.id === ks[0].id));
  // The closest to the robot is the one who gets help.
  const snap = room.mg.snapshot();
  const closest = snap.kids.filter(k => k.id !== ks[0].id).sort((a, b) => a.gap - b.gap)[0];
  const r = room.useBoost(ks[0].id, true);
  check('race: "Help a friend" gives the boost to the runner closest to the robot', r.ok && r.to === closest.id && ks[0].helped === 1 && !ks[0].boostPending && room.playerState(ks[0].id).question);
  check('race: no boost left → nothing happens', room.useBoost(ks[0].id, false).ok === false);
  // Kid 1 answers wrong; kid 2 lets the time run out.
  answerWrong(ks[1]);
  check('race: wrong → kind feedback with the right answer', room.playerState(ks[1].id).feedback.correct === false && room.playerState(ks[1].id).feedback.right === ks[1].q.correct);
  for (let i = 0; i < (t1 * 1000) / 50 + 5; i++) room.tick(50);
  check('race: time\'s up counts as a wrong answer', ks[2].answered >= 1 && ks[2].correct === 0);
  // Finish level 1: everybody keeps answering until the level clock runs out (nobody waits).
  check('race: the level has a clock (1 minute)', room.publicState().race.levelMs === 60000 && room.publicState().race.left > 0);
  let raceTicks = 0;
  for (let g = 0; g < 3000 && room.phase === 'race'; g++) { for (const k of ks) play(k); room.tick(50); raceTicks++; }
  check('race: everybody keeps answering until the clock runs out, then the level ends', ks.every(k => k.levelDone >= 15) && raceTicks > 500 && room.phase === "event", `${ks.map(k => k.levelDone)} in ${raceTicks} ticks`);
  check('race: between levels comes the laser', room.phase === 'event' && room.event.kind === 'laser');
  check('race: the laser has 3 shots by default, and level 1 starts easy (one big zone)', room.event.shots === 3 && room.mg._debug.room.pattern === 'big');
  const heartsBefore = room.mg.status().hearts;
  runLaser(room);
  check('race: everybody in a zone for every shot → no heart lost', room.mg.status().hearts === heartsBefore);
  check('race: then "Level 2"', room.phase === 'levelup');
  for (let i = 0; i < 100 && room.phase === 'levelup'; i++) room.tick(50);
  check('race: level 2 starts', room.phase === 'race' && room.level === 2);
  const t2 = room.playerState(ks[0].id).question.time;
  check('race: less time per question in level 2', t2 < room.players.get(ks[0].id).q.time || t2 === 6 || t2 < t1, `${t1} → ${t2}`);
  // A late joiner only needs as many questions as the slowest friend has left.
  for (let k = 0; k < 2; k++) { answerRight(ks[0]); waitFb(); }
  const late = room.addPlayer({ name: 'Late', avatar: 'fox' }).player;
  check('race: a late joiner gets questions right away', !!room.playerState(late.id).question);
  // A sleeping tablet doesn't hold up the level.
  room.setConnected(late.id, false);
  for (let g = 0; g < 3000 && room.phase === 'race'; g++) { for (const k of ks) play(k); room.tick(50); }
  check('race: after the last level comes the FINAL LASER', room.phase === 'event' && room.event.final === true && room.event.title === 'FINAL LASER!');
  check('race: the laser room gets harder each level (level 2 → small zones)', room.mg._debug.room.pattern === 'zones');
  runLaser(room);
  check('race: survive the final laser with hearts left → the team wins', room.phase === 'end' && room.result === 'won');
  // The teacher can end a level early.
  room.toLobby(); room.start();
  for (const k of ks) room.markReady(k.id);
  room.setConnected(late.id, true); room.markReady(late.id);
  for (let i = 0; i < 70; i++) room.tick(50);
  // The teacher changes the robot speed during the race.
  const sp0 = room.settings.mg.robotSpeed;
  room.changeSpeed(1); room.changeSpeed(1);
  check('race: Faster 🐇 during the race', room.settings.mg.robotSpeed === 'hard' && sp0 === 'easy');
  room.changeSpeed(-1);
  check('race: Slower 🐢 during the race', room.settings.mg.robotSpeed === 'normal');
  for (let i = 0; i < 6; i++) room.changeSpeed(1);
  check('race: Faster stops at Super', room.settings.mg.robotSpeed === 'super');
  room.setSettings({ mg: { robotSpeed: 'easy' } });
  // A boost nobody taps is used by itself after a while.
  const kb = ks[0];
  kb.streak = 2; answerRight(kb);
  for (let i = 0; i < 40; i++) room.tick(50);
  const waiting = kb.boostPending && !kb.q;
  for (let i = 0; i < 260; i++) room.tick(50);
  check('race: a boost nobody chooses is used by itself after ~12 s', waiting && !kb.boostPending && !!kb.q);
  room.setSettings({ mg: { laserTime: 20 } });
  room.next();
  check('race: Next ends the level now', room.phase === 'event' || room.phase === 'levelup');
  for (let i = 0; i < 200 && room.event?.stage !== 'active'; i++) room.tick(50);
  const ev = room.publicState().event;
  check('laser: the teacher picks the seconds to run (20 s), and screens get the time left', ev.stage === 'active' && ev.stageMs === 20000 && ev.left > 19000 && ev.left <= 20000, JSON.stringify(ev));
  room.setSettings({ mg: { laserTime: 'auto' } });
  // A class that is always wrong loses to the robot.
  room.toLobby();
  room.setSettings({ mg: { hearts: 1, robotSpeed: 'hard', laser: 'off', levelMinutes: 5, levels: 5 } });
  room.start();
  for (const p of room.players.values()) room.markReady(p.id);
  for (let g = 0; g < 20000 && room.phase !== 'end'; g++) {
    for (const p of room.players.values()) if (p.on && p.q && !p.fb) answerWrong(p);
    room.tick(50);
  }
  check('race: the robot catches the closest runner and the team can lose', room.result === 'lost' && fx.some(f => f.kind === 'catch'));
}

{
  // Children always run slower than the robot: answering right (even very fast) never outruns it; only a boost does.
  const mg = robotRace.create({ settings: { robotSpeed: 'normal', hearts: 99, laser: 'off' }, rnd: seeded(3), emit: () => {} });
  mg.addPlayer({ id: 'a', name: 'A', avatar: 'cat' });
  mg.start(); mg.onLevelStart(1);
  for (let i = 0; i < 40; i++) mg.onTick(0.05, 'race');          // the robot wakes up
  const gap = () => mg.snapshot().kids[0].gap;
  const g0 = gap();
  for (let s = 0; s < 20; s++) { mg.onAnswer('a', { correct: true, speed: 1 }); for (let i = 0; i < 20; i++) mg.onTick(0.05, 'race'); }
  const g1 = gap();
  check('race: right answers (one every second, no boost) never outrun the robot', g1 < g0, `${g0} → ${g1}`);
  mg.boost('a');
  for (let i = 0; i < 40; i++) mg.onTick(0.05, 'race');
  check('race: a boost makes a child faster than the robot for a moment', gap() > g1 + 100, `${g1} → ${gap()}`);
}

console.log('Laser Room');
{
  check('zone spaces: 1 → [1], 2 → [1,1], 3 → [2,1], 4 → [2,2], 5 → [2,2,1]', [1, 2, 3, 4, 5].map(n => splitCaps(n).join('+')).join(' ') === '1 1+1 2+1 2+2 2+2+1');
  let sums = true, maxZones = 0;
  for (let n = 1; n <= 40; n++) { const c = splitCaps(n); if (c.reduce((a, b) => a + b, 0) !== n) sums = false; maxZones = Math.max(maxZones, c.length); }
  check('zone spaces always add up to the number of children, never more than 6 zones', sums && maxZones <= 6);
  check('"Harder each level": big → zones → spaces → walls → walls + spaces', [1, 2, 3, 4, 5, 6].map(i => patternFor('grow', i)).join() === 'big,zones,spaces,walls,walls-spaces,walls-spaces');
  check('a fixed style stays the same', patternFor('spaces', 4) === 'spaces');
  const R = 24;
  let fits = true, apart = true, clear = true, reach = true, started = true, sizes = true;
  for (const pattern of PATTERNS) for (const n of [1, 2, 3, 5, 8, 12, 20, 30]) for (let seed = 1; seed <= 4; seed++) {
    const rnd = seeded(seed * 97 + n);
    const L = makeLayout(pattern, n, rnd, R);
    if (L.pattern !== pattern) { fits = false; continue; }
    if (L.zones.some(z => z.x - z.r < 0 || z.x + z.r > 1000 || z.y - z.r < 0 || z.y + z.r > 560)) fits = false;
    for (const a of L.zones) for (const b of L.zones) if (a !== b && Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r) apart = false;
    for (const z of L.zones) for (const o of L.obstacles) { const nx = Math.max(o.x, Math.min(z.x, o.x + o.w)), ny = Math.max(o.y, Math.min(z.y, o.y + o.h)); if (Math.hypot(z.x - nx, z.y - ny) < z.r) clear = false; }
    const spots = startSpots(n, L, R, rnd);
    for (const p of spots) { if (L.zones.some(z => Math.hypot(p.x - z.x, p.y - z.y) < z.r)) started = false; for (const z of L.zones) if (!reachable(p, z, R, L.obstacles)) reach = false; }
    if (pattern.includes('spaces') && L.zones.reduce((a, z) => a + z.cap, 0) !== n) sizes = false;
  }
  check('every layout fits in the room (5 patterns × 1–30 children)', fits);
  check('zones never overlap', apart);
  check('walls never cover a zone', clear);
  check('children start outside the zones', started);
  check('with walls, every child can reach every zone', reach);
  check('zone spaces match the number of children', sizes);
  // The rules of a shot.
  const L = { zones: [{ x: 200, y: 200, r: 70, cap: 1 }, { x: 600, y: 300, r: 90, cap: 2 }], obstacles: [] };
  const ok = evaluate([{ id: 'a', x: 200, y: 200 }, { id: 'b', x: 600, y: 300 }, { id: 'c', x: 610, y: 310 }], L, R);
  check('everybody in a zone with space → safe', ok.safe);
  const crowded = evaluate([{ id: 'a', x: 200, y: 200 }, { id: 'b', x: 205, y: 205 }, { id: 'c', x: 600, y: 300 }], L, R);
  check('2 children in a zone for 1 → not safe (both zapped)', !crowded.safe && crowded.over.join() === '0' && crowded.crowded.length === 2);
  const out = evaluate([{ id: 'a', x: 900, y: 500 }], L, R);
  check('outside every zone → not safe', !out.safe && out.out.join() === 'a');
  const wall = [{ x: 400, y: 0, w: 30, h: 560 }];
  const p = { x: 380, y: 200 };
  for (let i = 0; i < 30; i++) { p.x += 6; collide(p, R, wall); }
  check('a wall stops a child', p.x <= 400 - R + 0.5);
}
{
  // A whole race through the Laser Room: shots that fail cost hearts; walls levels.
  const room = new Room({ pin: '9999', rnd: seeded(5) });
  for (const n of sampleImages) room.addImage(n, Buffer.from(n), 'image/jpeg');
  room.loadQuiz(sample);
  room.setSettings({ minigame: 'robot-race', mg: { levelMinutes: 1, levels: 5, laserShots: 4, hearts: 5, robotSpeed: 'easy' } });
  const ks = ['cat', 'dog', 'panda', 'fox', 'owl'].map(a => room.addPlayer({ name: a, avatar: a }).player);
  room.start();
  for (const k of ks) room.markReady(k.id);
  const seenPatterns = [], shotsSeen = [];
  let failedOnce = false;
  for (let g = 0; g < 60000 && room.phase !== 'end'; g++) {
    if (room.phase === 'race') for (const k of ks) { if (k.boostPending && !k.q) room.useBoost(k.id, false); else if (k.q && !k.fb) room.answer(k.id, room.playerState(k.id).question.qi, k.q.correct); }
    if (room.phase === 'event') {
      const r = room.mg._debug.room;
      if (r && !seenPatterns.includes(r.pattern)) seenPatterns.push(r.pattern);
      if (r && !shotsSeen.includes(`${seenPatterns.length}-${r.shot}`)) shotsSeen.push(`${seenPatterns.length}-${r.shot}`);
      // The very first shot of the game: nobody moves → that shot costs one heart.
      if (!(seenPatterns.length === 1 && r?.shot === 1)) solveRoom(room); else failedOnce = true;
    }
    room.tick(50);
  }
  check('5 levels → 5 laser rooms: big, zones, spaces, walls, walls + spaces', seenPatterns.join() === PATTERNS.join(), seenPatterns.join());
  check('4 shots in each laser room', shotsSeen.length === 20, shotsSeen.length);
  check('a failed shot costs 1 heart, good shots cost nothing', failedOnce && room.mg.status().hearts === 4 && room.result === 'won', `${room.mg.status().hearts} ${room.result}`);
  const tracked = [...room.mg._debug.kids.values()].every(k => k.trackDist !== undefined);
  check('everybody goes back to their place on the track after the room', tracked);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
