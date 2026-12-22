// Catch the Thief, step 5 checks on an emulated iPad: sounds switch, typed letters after a refresh,
// a broken save, a browser that cannot save, reduced motion, real suspect pictures, and the close-up box page.
// Run: node catch-the-thief/tests/polish.mjs   (needs Playwright + Chromium)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { serve } from './serve.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const fail = m => { throw new Error(m); };

const srv = await serve();
const browser = await chromium.launch();
const errors = [];
const IPAD = devices['iPad (gen 7) landscape'];
const watch = (p, label, allow = () => false) => {
  p.on('pageerror', e => errors.push(`${label}: ${e.message}`));
  p.on('console', m => m.type() === 'error' && !allow(m) && errors.push(`${label}: ${m.text()}`));
};
const URL_GAME = srv.url + '/catch-the-thief/';
const store = p => p.evaluate(() => JSON.parse(localStorage['sp-thief-v1']));
const C = async p => (await store(p)).game.case;

// Setup → start with the given team size and mode; lands on the case intro.
async function start(p, { size = 1, mode = 'tablet' } = {}) {
  await p.goto(URL_GAME);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForSelector('#screen-setup:not([hidden])');
  await p.tap(`#opt-size [data-v="${size}"]`);
  await p.tap(`#opt-mode [data-v="${mode}"]`);
  await p.tap('#to-team');
  await p.tap('#start');
  await p.waitForSelector('[data-view="intro"]');
}

try {
  // ---- sounds, typed letters, effects ----
  {
    const ctx = await browser.newContext(IPAD);
    const p = await ctx.newPage();
    watch(p, 'game');
    await start(p);
    if ((await store(p)).v !== 1) fail('save has no version number');
    await p.tap('[data-act="begin"]');
    // the Settings switch for sounds is saved
    await p.tap('#open-settings');
    if ((await p.textContent('#sound-btn')).trim() !== '🔊 Sounds: on') fail('sounds on by default');
    await p.tap('#sound-btn');
    if ((await store(p)).settings.sound !== false) fail('sounds off not saved');
    if (!(await p.isHidden('#save-warn'))) fail('save warning shown while saving works');
    await p.tap('#close-settings');
    await p.reload();
    await p.waitForSelector('[data-view="country"]');
    await p.tap('#open-settings');
    if (!(await p.textContent('#sound-btn')).includes('off')) fail('sounds switch after a refresh');
    await p.tap('#sound-btn'); // back on: the rest of the test makes every sound
    await p.tap('#close-settings');

    // letters typed but not sent come back after a refresh
    let c = await C(p);
    const ans = c.countries[0].places[0].puzzle.answer.replace(/[^a-z]/gi, '');
    await p.tap('[data-act="place"][data-pi="0"]');
    await p.waitForSelector('#blanks .blank');
    for (const ch of ans.slice(0, 2)) await p.tap(`#kb [data-k="${ch.toLowerCase()}"]`);
    await p.reload();
    await p.waitForSelector('#blanks .blank');
    if (await p.locator('#blanks .blank.got').count() !== Math.min(2, ans.length)) fail('typed letters lost after a refresh');
    for (const ch of ans.slice(2)) await p.tap(`#kb [data-k="${ch.toLowerCase()}"]`);
    await p.tap('#kb [data-k="ok"]');
    await p.waitForSelector('[data-view="clue"]');
    if ((await C(p)).countries[0].places[0].typed !== undefined) fail('typed letters kept after a right answer');
    await p.tap('[data-act="map"]');

    // play to the arrest: plane on the way, confetti when caught
    for (;;) {
      c = await C(p);
      const k = c.countries[c.at];
      for (let pi = 0; pi < k.places.length; pi++) {
        if (k.places[pi].state === 'done') continue;
        await p.tap(`[data-act="place"][data-pi="${pi}"]`);
        await p.waitForSelector('#blanks .blank');
        for (const ch of k.places[pi].puzzle.answer) if (/[a-z]/i.test(ch)) await p.tap(`#kb [data-k="${ch.toLowerCase()}"]`);
        await p.tap('#kb [data-k="ok"]');
        await p.waitForSelector('[data-view="clue"]');
        await p.tap('[data-act="map"]');
      }
      if (c.at === c.countries.length - 1) break;
      await p.tap('[data-act="to-travel"]');
      await p.tap(`[data-act="fly"][data-id="${c.route[c.at + 1]}"]`);
      if (!(await p.locator('.plane-fly').count())) fail('no plane after travelling');
    }
    await p.tap('[data-act="to-arrest"]');
    c = await C(p);
    await p.tap(`[data-act="arrest"][data-id="${c.lineup.find(id => id !== c.thief)}"]`);
    await p.tap(`[data-act="arrest"][data-id="${c.thief}"]`);
    await p.waitForSelector('[data-view="caught"]');
    if (!(await p.locator('.confetti i').count())) fail('no confetti when the thief is caught');
    await p.reload(); // no party again on a refresh
    await p.waitForSelector('[data-view="caught"]');
    if (await p.locator('.confetti').count()) fail('confetti again after a refresh');
    await ctx.close();
  }

  // ---- reduced motion: no confetti, no plane ----
  {
    const ctx = await browser.newContext({ ...IPAD, reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    watch(p, 'reduced motion');
    await start(p);
    await p.evaluate(() => { const s = JSON.parse(localStorage['sp-thief-v1']); const c = s.game.case; c.view = { name: 'arrest' }; c.at = c.countries.length - 1; localStorage['sp-thief-v1'] = JSON.stringify(s); });
    await p.reload();
    await p.waitForSelector('[data-view="arrest"]');
    await p.tap(`[data-act="arrest"][data-id="${(await C(p)).thief}"]`);
    await p.waitForSelector('[data-view="caught"]');
    if (await p.locator('.confetti').count()) fail('confetti with reduced motion');
    await ctx.close();
  }

  // ---- a saved game this version cannot open: back to setup, no blank screen ----
  {
    const ctx = await browser.newContext(IPAD);
    const p = await ctx.newPage();
    watch(p, 'broken save', m => m.type() === 'warning');
    await start(p);
    await p.evaluate(() => { const s = JSON.parse(localStorage['sp-thief-v1']); s.game.case.countries = []; s.game.case.view = { name: 'country' }; localStorage['sp-thief-v1'] = JSON.stringify(s); });
    await p.reload();
    await p.waitForSelector('#screen-setup:not([hidden])');
    if (!(await p.isVisible('#resume-note'))) fail('no note about the broken save');
    if ((await store(p)).game !== null) fail('broken game still saved');
    await ctx.close();
  }

  // ---- a browser that will not save: the game plays on, Settings says so ----
  {
    const ctx = await browser.newContext(IPAD);
    await ctx.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error('QuotaExceededError'); }; });
    const p = await ctx.newPage();
    watch(p, 'no storage');
    await p.goto(URL_GAME);
    await p.waitForSelector('#screen-setup:not([hidden])');
    await p.tap('#to-team');
    await p.tap('#start');
    await p.waitForSelector('[data-view="intro"]');
    await p.tap('[data-act="begin"]');
    await p.tap('#open-settings');
    if (!(await p.isVisible('#save-warn'))) fail('no warning when the browser cannot save');
    await ctx.close();
  }

  // ---- real suspect pictures (served by the test; the repo has none yet) ----
  {
    const ctx = await browser.newContext(IPAD);
    const p = await ctx.newPage();
    // a 400×400 PNG to stand in for every photo; 12-back is "missing" and must fall back to the drawing
    await p.setContent('<div style="width:400px;height:400px;background:linear-gradient(135deg,#f80,#08f)"></div>');
    const png = await p.screenshot({ clip: { x: 0, y: 0, width: 400, height: 400 } });
    const served = new Set();
    await ctx.route('**/catch-the-thief/data/suspects.json', async r => {
      const j = JSON.parse(fs.readFileSync(new URL('../data/suspects.json', import.meta.url)));
      j.pictures = true;
      r.fulfill({ contentType: 'application/json', body: JSON.stringify(j) });
    });
    await ctx.route('**/catch-the-thief/assets/suspects/*.png', r => {
      const name = r.request().url().split('/').pop();
      if (name === '12-back.png') return r.fulfill({ status: 404, body: '' });
      served.add(name);
      r.fulfill({ contentType: 'image/png', body: png });
    });
    watch(p, 'pictures', m => m.text().includes('404'));
    await start(p);
    if (served.size !== 23) fail(`pictures asked for: ${served.size} of 23`);
    await p.evaluate(() => { const s = JSON.parse(localStorage['sp-thief-v1']); const c = s.game.case; c.view = { name: 'arrest' }; c.at = c.countries.length - 1; localStorage['sp-thief-v1'] = JSON.stringify(s); });
    await p.reload();
    await p.waitForSelector('[data-view="arrest"]');
    if (await p.locator('.suspect-card image').count() !== 6) fail('lineup cards do not use the pictures');
    // Easy close-ups crop the photo too
    const sheet = await ctx.newPage();
    watch(sheet, 'suspect sheet', m => m.text().includes('404'));
    await sheet.goto(srv.url + '/catch-the-thief/tests/suspects.html');
    await sheet.waitForSelector('#out svg');
    const imgs = await sheet.locator('#out svg image').count(), drawn = await sheet.locator('#out svg:not(:has(image))').count();
    if (imgs !== 12 * 7 - 2 || drawn !== 2) fail(`suspect sheet: ${imgs} photos, ${drawn} drawings (12-back missing → 2 drawings)`);
    await ctx.close();
  }

  // ---- the close-up box page: unchanged download = same data; a dragged box changes only that box ----
  {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true });
    const p = await ctx.newPage();
    watch(p, 'crops page');
    await p.goto(srv.url + '/catch-the-thief/tests/crops.html');
    await p.waitForSelector('#pad svg');
    const file = fs.readFileSync(new URL('../data/suspects.json', import.meta.url), 'utf8');
    const grab = async () => { const [d] = await Promise.all([p.waitForEvent('download'), p.click('#download')]); return fs.readFileSync(await d.path(), 'utf8'); };
    const same = await grab();
    if (JSON.stringify(JSON.parse(same)) !== JSON.stringify(JSON.parse(file))) fail('crops page: download without changes differs');
    if (same !== file) console.log('note: crops page download is formatted differently from data/suspects.json');
    await p.click('#who [data-i="2"]');
    await p.click('#what [data-k="shirt"]');
    const r = await p.locator('#pad').boundingBox();
    await p.mouse.move(r.x + r.width * 0.3, r.y + r.height * 0.5);
    await p.mouse.down();
    await p.mouse.move(r.x + r.width * 0.7, r.y + r.height * 0.75, { steps: 5 });
    await p.mouse.up();
    const out = JSON.parse(await grab()), orig = JSON.parse(file);
    const box = out.suspects[2].crops.shirt;
    if (Math.abs(box[0] - 0.3) > 0.01 || Math.abs(box[2] - 0.4) > 0.01) fail(`dragged box: ${box}`);
    out.suspects[2].crops.shirt = orig.suspects[2].crops.shirt;
    if (JSON.stringify(out) !== JSON.stringify(orig)) fail('crops page changed more than one box');
    await ctx.close();
  }

  if (errors.length) fail('console errors:\n' + errors.join('\n'));
  console.log('Catch the Thief: step 5 checks passed.');
} finally {
  await browser.close();
  srv.close();
}
