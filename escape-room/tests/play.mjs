// Escape Room: automatic playthrough test.
// Plays every game number (1–10) with two separate "phones" (Player A and
// Player B) by tapping the real buttons, including wrong answers, then
// checks hints, saving, teacher mode and that all answers differ by game.
// Run: node escape-room/tests/play.mjs   (needs Playwright + Chromium installed)
// Optional: SHOTS=dir node escape-room/tests/play.mjs  → saves screenshots there.
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const FILE = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html')).href;
const SHOTS = process.env.SHOTS;
const GAMES = 10;
const COLOR_NAMES = ['red', 'blue', 'green', 'yellow', 'orange', 'purple'];
const fail = msg => { throw new Error(msg); };

const browser = await chromium.launch();
const errors = [];
const phone = async (opts = {}) => {
  const c = await browser.newContext({ viewport: { width: 375, height: 740 }, hasTouch: true, ...opts });
  const p = await c.newPage();
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(FILE);
  return p;
};
const shot = (p, name) => SHOTS && p.waitForTimeout(350).then(() => p.screenshot({ path: path.join(SHOTS, name + '.png') }));

try {
  const playGame = async g => {
    const pa = await phone(), pb = await phone();
    const ans = await pa.evaluate(g => ({ ...SPE.answers(g), poster: null }), g);
    const start = async (p, role) => {
      await p.click(`#role${role}`); await p.click(`.num[data-n="${g}"]`); await p.click('#startBtn');
      await p.click('#overlay .back');
    };
    await start(pa, 'A'); await start(pb, 'B');
    const obj = (p, id) => p.click(`.hs[data-id="${id}"]`);
    const back = p => p.click('#overlay .back');
    const keys = async (p, code) => { for (const ch of code) await p.click(`#overlay [data-k="${ch}"]`); await p.click('#overlay [data-k="ok"]'); };
    const has = async (p, id) => (await p.$(`.item[data-i="${id}"]`)) !== null;

    // 1. Colors (a wrong try first)
    await obj(pb, 'drawer'); await pb.click('#checkLock');
    if (!(await pb.textContent('#toast')).includes('Try again')) fail('no "Try again" on a wrong answer');
    for (let s = 0; s < 4; s++) for (let k = 0; k <= COLOR_NAMES.indexOf(ans.colors[s]); k++) await pb.click(`[data-s="${s}"]`);
    await pb.click('#checkLock'); await back(pb);
    if (!(await has(pb, 'number'))) fail(`game ${g}: drawer did not open`);
    // 2. Clock
    await obj(pb, 'safe'); await keys(pb, '1111'); await keys(pb, ans.clockCode); await back(pb);
    if (!(await has(pb, 'map'))) fail(`game ${g}: safe did not open`);
    // 3. Directions (step on a broken tile first) + cabinet
    await obj(pa, 'floor');
    const [sr, sc] = ans.start;
    const off = [[sr - 1, sc], [sr, sc - 1], [sr, sc + 1]].find(([r, c]) => r >= 0 && c >= 0 && c < 5 && !ans.path.some(q => q[0] === r && q[1] === c));
    if (off) await pa.click(`.tile[data-r="${off[0]}"][data-c="${off[1]}"]`);
    for (const [r, c] of ans.path.slice(1)) await pa.click(`.tile[data-r="${r}"][data-c="${c}"]`);
    await back(pa);
    if (!(await pa.$('.hs[data-id="cabinet"]'))) fail(`game ${g}: hidden button not found`);
    await obj(pa, 'cabinet'); await keys(pa, '000'); await keys(pa, ans.drawer); await back(pa);
    if (!(await has(pa, 'poster')) || !(await has(pa, 'exitcard'))) fail(`game ${g}: cabinet did not open`);
    // 4. Symbols
    await obj(pb, 'computer'); await pb.fill('#pw', 'WRONG'); await pb.click('#pwOK');
    await pb.fill('#pw', ans.word.toLowerCase()); await pb.click('#pwOK'); await back(pb);
    if (!(await has(pb, 'exitcard'))) fail(`game ${g}: computer did not unlock`);
    await pa.click('.item[data-i="exitcard"]'); const ta = await pa.textContent('#overlay .paper'); await back(pa);
    await pb.click('.item[data-i="exitcard"]'); const tb = await pb.textContent('#overlay .paper'); await back(pb);
    if (!ta.replace(/\s/g, '').includes(ans.exitA) || !tb.replace(/\s/g, '').includes(ans.exitB)) fail(`game ${g}: wrong exit card`);
    // 5. Exit
    for (const p of [pa, pb]) {
      await obj(p, 'door'); await keys(p, ans.exit);
      if (!(await p.textContent('#win')).includes('You escaped!')) fail(`game ${g}: exit door did not open`);
    }
    if (g === 1) await shot(pa, 'win');
    console.log(`Game ${g}: both players escaped ✔`);
    await pa.context().close(); await pb.context().close();
  };
  // three games at a time
  const queue = Array.from({ length: GAMES }, (_, i) => i + 1);
  await Promise.all([0, 1, 2].map(async () => { while (queue.length) await playGame(queue.shift()); }));

  // Hints unlock after 2 minutes, progress survives a refresh, teacher PIN works.
  const p = await phone();
  await p.clock.install(); await p.reload();
  await shot(p, 'start');
  await p.click('#roleA'); await p.click('.num[data-n="2"]'); await p.click('#startBtn'); await p.click('#overlay .back');
  await shot(p, 'room-a');
  await p.click('.hs[data-id="shelf"]'); await shot(p, 'shelf'); await p.click('#overlay .back');
  await p.click('#hintBtn');
  if ((await p.$('[data-h="1"]'))) fail('hint open too early');
  await p.clock.runFor(121000);
  if (!(await p.$('[data-h="1"]'))) fail('hint did not unlock after 2 minutes');
  await p.click('#overlay .back');
  await p.reload();
  if ((await p.textContent('#continueBtn')).trim() !== 'Continue: Player A, Game 2') fail('save not found after refresh');
  await p.click('#continueBtn');
  if (!(await p.textContent('#timer')).startsWith('2:0')) fail('timer not restored');
  await p.click('#menuBtn'); await p.click('#mHome');
  await p.click('#teacherBtn'); await p.fill('#pin', '0000'); await p.click('#pinOK');
  if (await p.$('.tgame')) fail('teacher mode opened with a wrong PIN');
  await p.fill('#pin', '2468'); await p.click('#pinOK');
  if (!(await p.$('.tgame'))) fail('teacher mode did not open');
  await shot(p, 'teacher');
  console.log('Hints, saving, teacher mode ✔');

  // Dark mode: start screen + a close-up must render without errors.
  const d = await phone({ colorScheme: 'dark' });
  await shot(d, 'dark-start');
  await d.click('#roleB'); await d.click('.num[data-n="3"]'); await d.click('#startBtn'); await d.click('#overlay .back');
  await d.click('.hs[data-id="computer"]'); await shot(d, 'dark-computer');
  console.log('Dark mode ✔');

  // Every answer type must differ between game numbers; paths stay on the 5x5 floor.
  const all = await d.evaluate(() => Object.keys(SPE.GAMES).map(Number).map(g => { const a = SPE.answers(g); return { k: [a.colors.join(), a.clockCode, a.drawer, a.moves, a.word, a.exit], path: a.path }; }));
  if (all.length !== GAMES) fail(`expected ${GAMES} games, found ${all.length}`);
  for (let k = 0; k < 6; k++) if (new Set(all.map(r => r.k[k])).size !== GAMES) fail('two games share an answer (type ' + k + ')');
  all.forEach((r, i) => { const seen = new Set(r.path.map(x => x.join()));
    if (seen.size !== r.path.length || r.path.some(([y, x]) => y < 0 || y > 4 || x < 0 || x > 4)) fail('bad path in game ' + (i + 1)); });
  console.log('Answers differ between games, paths valid ✔');
  if (errors.length) fail('page errors: ' + errors.join('; '));
  console.log('ALL OK');
} finally {
  await browser.close();
}
