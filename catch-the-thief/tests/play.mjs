// Catch the Thief: browser test on an emulated iPad (landscape, touch).
// Run: node catch-the-thief/tests/play.mjs   (needs Playwright + Chromium)
// Optional: SHOTS=dir node catch-the-thief/tests/play.mjs → screenshots.
import { createRequire } from 'node:module';
import path from 'node:path';
import { serve } from './serve.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const SHOTS = process.env.SHOTS;
const fail = m => { throw new Error(m); };
const shot = (p, n) => SHOTS && p.screenshot({ path: path.join(SHOTS, n + '.png') });

const srv = await serve();
const browser = await chromium.launch();
const errors = [];
try {
  const ctx = await browser.newContext({ ...devices['iPad (gen 7) landscape'] });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const tapKeys = async word => { for (const k of word) await p.tap(`#kb [data-k="${k}"]`); };
  // The system keyboard can only open on a real text input: there must be none, ever.
  const noSystemKeyboard = async where => {
    const n = await p.locator('input, textarea, select, [contenteditable]:not([contenteditable="false"])').count();
    if (n) fail(`${where}: ${n} real input element(s) on the page`);
    const editable = await p.evaluate(() => { const a = document.activeElement; return a.matches('input,textarea,select') || a.isContentEditable; });
    if (editable) fail(`${where}: an editable element has focus`);
  };

  await p.goto(srv.url + '/catch-the-thief/');
  await p.waitForSelector('#screen-setup:not([hidden])');
  await noSystemKeyboard('setup');
  await shot(p, 'setup');

  // Team size note matches the design table.
  const expect = { 1: '3 places in each country · 3 countries · deadline Tuesday 9 AM', 2: '4 places in each country · 3 countries · deadline Tuesday 12 PM',
    3: '3 places in each country · 4 countries · deadline Tuesday 3 PM', 4: '4 places in each country · 4 countries · deadline Tuesday 7 PM' };
  for (const n of [1, 2, 3, 4]) {
    await p.tap(`#opt-size [data-v="${n}"]`);
    if (await p.textContent('#size-note') !== expect[n]) fail(`size ${n}: ${await p.textContent('#size-note')}`);
  }
  await p.tap('#opt-size [data-v="2"]');

  // No packs → error; new word turns "New words" on.
  await p.tap('#packs-none');
  await p.tap('#to-team');
  if (!(await p.isVisible('#setup-error'))) fail('no error with all packs off');
  await p.tap('#new-word');
  await tapKeys('robot');
  await p.tap('#kb [data-k="ok"]');
  if (!(await p.textContent('#new-words')).includes('robot')) fail('new word not added');
  await p.tap('#packs-all');

  // Ask place name: ????? is only a placeholder.
  await p.tap('#opt-ask');
  await tapKeys('knock');
  await p.tap('#kb [data-k="ok"]');

  // Team names with Caps, Backspace and OK (OK jumps to the next name).
  await p.tap('#to-team');
  await p.waitForSelector('#screen-team:not([hidden])');
  await noSystemKeyboard('team');
  await p.tap('#kb [data-k="caps"]'); await p.tap('#kb [data-k="y"]'); await p.tap('#kb [data-k="caps"]');
  await tapKeys('uki');
  await p.tap('#kb [data-k="ok"]');
  await tapKeys('kex'); await p.tap('#kb [data-k="back"]'); await tapKeys('n');
  await shot(p, 'team');
  await noSystemKeyboard('typing');
  const saved = await p.evaluate(() => JSON.parse(localStorage['sp-thief-v1']).settings);
  if (saved.names.slice(0, 2).join(',') !== 'Yuki,ken') fail('names: ' + saved.names);
  if (saved.askName !== 'knock') fail('ask name: ' + saved.askName);
  if (saved.size !== 2 || saved.newWords[0] !== 'robot') fail('settings not saved');

  // Settings survive a reload; the game resumes after a reload.
  await p.reload();
  await p.waitForSelector('#screen-setup:not([hidden])');
  if (await p.getAttribute('#opt-size [data-v="2"]', 'aria-pressed') !== 'true') fail('size lost on reload');
  await p.tap('#to-team'); await p.tap('#start');
  await p.waitForSelector('#screen-game:not([hidden])');
  if (await p.textContent('#team-line') !== 'Yuki · ken') fail('team line');
  await p.reload();
  await p.waitForSelector('#screen-game:not([hidden])');

  // Reset needs a long press.
  await p.tap('#open-settings');
  const box = await p.locator('#reset').boundingBox();
  await p.mouse.move(box.x + 30, box.y + 20);
  await p.mouse.down(); await p.waitForTimeout(500); await p.mouse.up();
  if (!(await p.isVisible('#screen-game'))) fail('short press reset the game');
  await p.mouse.down(); await p.waitForTimeout(2300); await p.mouse.up();
  if (!(await p.isVisible('#screen-setup'))) fail('long press did not reset');

  // A laptop's own keyboard types into the on-screen fields too.
  await p.click('#new-word');
  await p.keyboard.type('Owl');
  await p.keyboard.press('Enter');
  if (!(await p.textContent('#new-words')).includes('Owl')) fail('physical keyboard');

  // A full case for each team size: counts from the design, every screen, no system keyboard.
  const TEAM = { 1: [3, 3], 2: [4, 3], 3: [3, 4], 4: [4, 4] }; // places per country, countries
  const DEADLINE = { 1: 24, 2: 27, 3: 30, 4: 34 };
  const C = () => p.evaluate(() => JSON.parse(localStorage['sp-thief-v1']).game.case);
  const type = async ans => {
    for (const ch of ans) if (/[a-z]/i.test(ch)) await p.tap(`#kb [data-k="${ch.toLowerCase()}"]`);
    await p.tap('#kb [data-k="ok"]');
  };
  for (const size of [1, 2, 3, 4]) {
    const level = size % 2 ? 'easy' : 'hard';
    const mode = size <= 2 ? 'board' : 'tablet';
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForSelector('#screen-setup:not([hidden])');
    await p.tap(`#opt-size [data-v="${size}"]`);
    await p.tap(`#opt-level [data-v="${level}"]`);
    await p.tap(`#opt-mode [data-v="${mode}"]`);
    await p.tap('#to-team');
    await p.tap('#start');
    await p.waitForSelector('[data-view="intro"]');
    await p.tap('[data-act="begin"]');
    let c = await C();
    if (c.deadline !== DEADLINE[size]) fail(`size ${size}: deadline ${c.deadline}`);
    if (c.countries.length !== TEAM[size][1]) fail(`size ${size}: ${c.countries.length} countries`);
    let first = true;
    for (;;) {
      c = await C();
      const k = c.countries[c.at];
      if (await p.locator('.place').count() !== TEAM[size][0]) fail(`size ${size}: places on screen`);
      if (!(await p.locator('.ask-card.locked[disabled]').count())) fail('ask place open too early');
      for (let pi = 0; pi < k.places.length; pi++) {
        const owner = await p.textContent(`[data-pi="${pi}"] .place-owner`);
        if (owner !== `Detective ${k.places[pi].owner + 1}`) fail(`owner shown: ${owner}`);
        await p.tap(`[data-act="place"][data-pi="${pi}"]`);
        await p.waitForSelector('#blanks .blank');
        await noSystemKeyboard(`size ${size} puzzle`);
        if (mode === 'board') { // board first: no keyboard until the teacher says OK
          if (await p.isVisible('#kb')) fail('board mode: keyboard open before the teacher said OK');
          if (!(await p.isVisible('[data-act="teacher-ok"]'))) fail('board mode: no "Teacher said OK" button');
          const h = (await C()).hours;
          if (SHOTS && pi === 0) await shot(p, `size${size}-board${c.at}`);
          await p.tap('[data-act="teacher-ok"]');
          if ((await C()).hours !== h) fail('board mode: "Teacher said OK" cost time');
          if (pi === 0) { await p.reload(); await p.waitForSelector('#blanks .blank'); } // stays open after a refresh
          if (await p.isVisible('[data-act="teacher-ok"]')) fail('board mode: asked twice');
        } else if (await p.locator('[data-act="teacher-ok"]').count()) fail('tablet mode shows the board step');
        if (!(await p.isVisible('#kb'))) fail('keyboard not open');
        const ans = k.places[pi].puzzle.answer;
        const boxes = await p.locator('#blanks .blank:not(.fixed)').count();
        if (boxes !== ans.replace(/[^a-z]/gi, '').length) fail(`blanks for "${ans}": ${boxes}`);
        if (first) { // one wrong answer: costs time and clears the blanks
          const before = (await C()).hours;
          await type('q'.repeat(boxes));
          await p.waitForTimeout(450);
          const after = (await C()).hours;
          if (after - before !== (size <= 2 ? 1 : 2)) fail(`size ${size}: wrong answer cost ${after - before}`);
          if (await p.locator('#blanks .blank.got').count()) fail('blanks not cleared after a wrong answer');
          if (!(await p.locator('.cost-pop').count())) fail('no time animation');
          first = false;
        }
        await type(ans.toUpperCase()); // capital letters are fine
        await p.waitForSelector('[data-view="clue"]');
        if (!(await p.isVisible('.saved-note'))) fail('clue not marked as saved in the File');
        if (SHOTS && pi === 0) await shot(p, `size${size}-clue${c.at}`);
        await p.tap('[data-act="map"]');
      }
      c = await C();
      // The ask place: locked until every place is done (checked above), one visit, +3 h. Sizes 1 and 3 use it.
      if (await p.locator('.ask-card.ready').count() !== 1) fail('ask place not open after all places');
      if (SHOTS && c.at === 0) await shot(p, `size${size}-country-done`);
      if (c.at === 0 && size % 2) {
        const h = c.hours;
        if ((await p.textContent('.ask-name')) !== '?????') fail('ask place name');
        await p.tap('[data-act="ask-place"]');
        await p.tap('[data-act="map"]'); // changed their mind: free
        if ((await C()).hours !== h) fail('backing out of the ask place cost time');
        await p.tap('[data-act="ask-place"]');
        await p.tap('[data-act="ask-yes"]');
        await p.waitForSelector('[data-view="ask"]');
        if ((await C()).hours !== h + 3) fail('ask place cost');
        if (await p.locator('.ask-questions li').count() !== 3) fail('3 starter questions');
        if (SHOTS) await shot(p, `size${size}-ask`);
        await p.tap('[data-act="map"]');
        if (!(await p.locator('.ask-card.asked[disabled]').count())) fail('ask place can be used twice');
      }
      if (c.at === c.countries.length - 1) break;
      if (await p.locator('[data-act="to-arrest"]').count()) fail('arrest before the last country');
      await p.tap('[data-act="to-travel"]');
      if (await p.locator('.option').count() !== 3) fail('3 countries to choose from');
      if (c.at === 0 && !(size % 2)) { // sizes 2 and 4: a wrong country (with the ask too, the time would run out)
        const bad = c.countries[0].options.find(o => o !== c.route[1]);
        await p.tap(`[data-act="fly"][data-id="${bad}"]`);
        await p.waitForSelector('[data-view="nobody"]');
        await p.tap('[data-act="back-travel"]');
      }
      await p.tap(`[data-act="fly"][data-id="${c.route[c.at + 1]}"]`);
    }
    await p.tap('#open-file');
    if (!(await p.locator('#file-body .file-item').count())) fail('empty Detective File');
    if (await p.locator('#file-body .trip-stop').count() !== TEAM[size][1]) fail('trip row in the File');
    if (SHOTS) await shot(p, `size${size}-file`);
    await p.tap('#close-file');
    await p.tap('[data-act="to-arrest"]');
    c = await C();
    if (await p.locator('.suspect-card').count() !== 6) fail('6 suspects');
    if (SHOTS) await shot(p, `size${size}-arrest`);
    const wrong = c.lineup.find(id => id !== c.thief);
    await p.tap(`[data-act="arrest"][data-id="${wrong}"]`);
    if (!(await p.locator(`[data-act="flip"][data-id="${wrong}"][aria-pressed="true"]`).count())) fail('wrong suspect not flipped');
    await p.reload(); // a refresh comes back to the same screen
    await p.waitForSelector('[data-view="arrest"]');
    await p.tap(`[data-act="arrest"][data-id="${c.thief}"]`);
    await p.waitForSelector('[data-view="caught"]');
    if ((await C()).result !== 'caught') fail('not caught');
  }

  // Running out of time: the thief escapes.
  await p.evaluate(() => { const s = JSON.parse(localStorage['sp-thief-v1']); s.game.case.hours = s.game.case.deadline; s.game.case.result = null; s.game.case.view = { name: 'travel' }; s.game.case.at = 0; localStorage['sp-thief-v1'] = JSON.stringify(s); });
  await p.reload();
  {
    const c = await C();
    await p.tap(`[data-act="fly"][data-id="${c.route[1]}"]`);
    await p.waitForSelector('[data-view="escaped"]');
  }

  // A whole game: 2 helper cases, each helper talks, then the boss case and the win screen.
  const G = () => p.evaluate(() => JSON.parse(localStorage['sp-thief-v1']).game);
  const solveCase = async () => { // plays a case straight through, no mistakes
    await p.waitForSelector('[data-view="intro"]');
    await p.tap('[data-act="begin"]');
    for (;;) {
      const c = await C(), k = c.countries[c.at];
      for (let pi = 0; pi < k.places.length; pi++) {
        await p.tap(`[data-act="place"][data-pi="${pi}"]`);
        await p.waitForSelector('#blanks .blank');
        await type(k.places[pi].puzzle.answer);
        await p.waitForSelector('[data-view="clue"]');
        await p.tap('[data-act="map"]');
      }
      if (c.at === c.countries.length - 1) break;
      await p.tap('[data-act="to-travel"]');
      await p.tap(`[data-act="fly"][data-id="${c.route[c.at + 1]}"]`);
    }
    await p.tap('[data-act="to-arrest"]');
  };
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForSelector('#screen-setup:not([hidden])');
  await p.tap('#opt-size [data-v="1"]');
  await p.tap('#opt-mode [data-v="tablet"]');
  await p.tap('#opt-cases [data-v="2"]');
  await p.tap('#to-team');
  await p.tap('#start');
  await p.waitForSelector('[data-view="intro"]');
  if (await p.locator('.trail-stop').count() !== 3) fail('trail: 2 helpers + the boss');
  if (!(await p.textContent('.case-no')).includes('Case 1 of 3')) fail('case number on the intro');
  const boss = (await G()).boss;
  for (let no = 1; no <= 2; no++) {
    if (no > 1 && !(await p.textContent('.case-no')).includes(`Case ${no} of 3`)) fail(`case ${no} intro`);
    await solveCase();
    let g = await G();
    if (g.case.thief === boss) fail('a helper case chased the boss');
    await p.tap(`[data-act="arrest"][data-id="${g.case.thief}"]`);
    await p.waitForSelector('[data-view="caught"]');
    await p.tap('[data-act="talk"]');
    await p.waitForSelector('[data-view="talk"]');
    g = await G();
    if (g.bossFile.length !== no) fail(`Boss File after helper ${no}: ${g.bossFile.length}`);
    if (SHOTS) await shot(p, `chain-talk${no}`);
    const next = await p.textContent('[data-act="next-case"]');
    if ((no === 2) !== next.includes('boss')) fail(`talk button: ${next}`);
    if (no === 1) { await p.reload(); await p.waitForSelector('[data-view="talk"]'); } // refresh: same screen, no second feature
    if ((await G()).bossFile.length !== no) fail('the helper talked twice');
    await p.tap('[data-act="next-case"]');
  }
  await p.waitForSelector('[data-view="intro"]');
  {
    const g = await G();
    if (!g.case.boss || g.case.thief !== boss) fail('the boss case chases the boss');
    if (g.case.hours !== 0) fail('the clock resets for the boss case');
    if (!(await p.textContent('.say-big')).startsWith('The boss stole')) fail('boss intro');
    if (await p.locator('.intro-boss .file-item').count() !== 2) fail('Boss File on the boss intro');
    if (SHOTS) await shot(p, 'chain-boss-intro');
    await solveCase();
    if (await p.locator('.arrest-clues .file-item.boss').count() !== 2) fail('Boss File beside the lineup');
    if (SHOTS) await shot(p, 'chain-boss-arrest');
    await p.tap('#open-file');
    if (await p.locator('#file-body .file-item.boss').count() !== 2) fail('Boss File in the Detective File');
    await p.tap('#close-file');
    await p.tap(`[data-act="arrest"][data-id="${boss}"]`);
    await p.waitForSelector('[data-view="won"]');
    if (await p.locator('.won-face').count() !== 3) fail('win screen: 2 helpers + the boss');
    if (SHOTS) await shot(p, 'chain-won');
    await p.reload();
    await p.waitForSelector('[data-view="won"]');
    await p.tap('[data-act="play-again"]');
    await p.waitForSelector('[data-view="intro"]');
    const g2 = await G();
    if (g2.caught.length || g2.bossFile.length || g2.won || g2.case.no !== 1) fail('Play again starts a fresh game');
    if (g2.settings.size !== 1 || g2.settings.mode !== 'tablet') fail('Play again keeps the settings');
  }

  // The teacher sheet (Settings link and hub card): the case in progress first, then every pack.
  {
    if (await p.getAttribute('#sheet-link', 'href') !== 'teacher.html') fail('Settings has no teacher sheet link');
    const sh = await ctx.newPage();
    sh.on('pageerror', e => errors.push('sheet: ' + e.message));
    await sh.goto(srv.url + '/catch-the-thief/teacher.html');
    await sh.waitForSelector('#sheet .card');
    const g = await G(), k = g.case.countries[g.case.at];
    const got = await sh.locator('#now .answer').allTextContents();
    if (got.join() !== k.places.map(x => x.puzzle.answer).join()) fail('teacher sheet: answers of the case in progress ' + got);
    const D = { puzzles: JSON.parse(await (await fetch(srv.url + '/catch-the-thief/data/puzzles.json')).text()) };
    const all = Object.values(D.puzzles.puzzles).flat().length;
    await sh.tap('[data-level="hard"]'); await sh.tap('[data-all="1"]');
    if (await sh.locator('#sheet .card').count() !== all) fail('teacher sheet: not every puzzle with all packs on Hard');
    await sh.tap('[data-all="0"]');
    if (await sh.locator('#sheet .card').count() !== 0) fail('teacher sheet: None still shows puzzles');
    await sh.close();
  }

  // The hub card opens the game.
  const hub = await ctx.newPage();
  hub.on('pageerror', e => errors.push('hub: ' + e.message));
  await hub.goto(srv.url + '/');
  await hub.click('text=Play Catch the Thief');
  await hub.waitForSelector('.screen:not([hidden])'); // setup, or the saved game
  await hub.goto(srv.url + '/');
  if (await hub.locator('a[href="catch-the-thief/teacher.html"]').count() !== 1) fail('hub card: no teacher sheet link');

  if (errors.length) fail('console errors:\n' + errors.join('\n'));
  console.log('Catch the Thief: all browser checks passed.');
} finally {
  await browser.close();
  srv.close();
}
