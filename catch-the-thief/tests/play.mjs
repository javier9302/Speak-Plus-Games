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

  // The hub card opens the game.
  const hub = await ctx.newPage();
  hub.on('pageerror', e => errors.push('hub: ' + e.message));
  await hub.goto(srv.url + '/');
  await hub.click('text=Play Catch the Thief');
  await hub.waitForSelector('#screen-setup:not([hidden])');

  if (errors.length) fail('console errors:\n' + errors.join('\n'));
  console.log('Catch the Thief: all browser checks passed.');
} finally {
  await browser.close();
  srv.close();
}
