// node tests/browser-test.mjs [outDir] — plays a session in Chromium (iPad size)
// with google.script.run wired to the fake sheet from harness.mjs.
import fs from 'fs';
import { createRequire } from 'module';
import { makeEnv } from './harness.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const dir = new URL('..', import.meta.url).pathname;
const out = process.argv[2] || null;

const env = makeEnv();
env.api.setup();
env.addUser({ code: 'kid01', pin: '0123', display_name: 'Sunny', level: 5, daily_new: 3, active: true });
env.api.importSeed();

let offline = false;
const html = fs.readFileSync(dir + 'index.html', 'utf8')
  .replace("<?!= include('css') ?>", fs.readFileSync(dir + 'css.html', 'utf8'))
  .replace("<?!= include('js') ?>", `<script>
    window.google = { script: { run: { withSuccessHandler: ok => ({ withFailureHandler: fail => new Proxy({}, {
      get: (_, fn) => (...args) => window.gsr(fn, JSON.stringify(args)).then(r => {
        const v = JSON.parse(r); v && v.__error ? fail(new Error(v.__error)) : ok(v);
      }) }) }) } } };
  </script>` + fs.readFileSync(dir + 'js.html', 'utf8'));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 820, height: 1180 }, hasTouch: true });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.exposeFunction('gsr', (fn, args) => {
  if (offline) return JSON.stringify({ __error: 'NetworkError: offline' });
  try { return JSON.stringify(env.api[fn](...JSON.parse(args))); }
  catch (e) { return JSON.stringify({ __error: e.message }); }
});
await page.route('https://local.test/', r => r.fulfill({ contentType: 'text/html', body: html }));
await page.goto('https://local.test/');
const shot = async name => out && page.screenshot({ path: `${out}/${name}.png` });
const check = (cond, msg) => { if (!cond) throw new Error('FAILED: ' + msg); console.log('ok -', msg); };

// Login
await page.fill('#login-code', 'kid01');
await page.fill('#login-pin', '1111');
await page.click('#login-form button');
await page.waitForFunction(() => document.querySelector('#login-error').textContent);
check(/not right/.test(await page.textContent('#login-error')), 'wrong PIN is refused');
await shot('1-login');
await page.fill('#login-pin', '0123');
await page.click('#login-form button');
await page.waitForSelector('#screen-card:not([hidden])');
check(await page.textContent('#word') === 'I', 'first card is the first Words row');
await shot('2-card-read');

// Small touch targets?
const small = await page.$$eval('button', bs => bs.filter(b => b.offsetParent && (b.offsetHeight < 64)).map(b => b.textContent.trim()));
check(small.length === 0, 'all visible buttons are at least 64px tall ' + JSON.stringify(small));

// Card 1: green / green, Japanese shown, Next
await page.click('#step-read [data-answer=green]');
await page.waitForSelector('#step-meaning:not([hidden])');
await shot('3-card-meaning');
await page.click('#step-meaning [data-answer=green]');
await page.waitForSelector('#meaning:not([hidden])');
check(await page.textContent('#meaning') === 'わたしは', 'Japanese meaning shown after the answer');
await shot('4-card-feedback');
await page.click('#next');

// Card 2 while offline: queued, indicator shows it
offline = true;
await page.click('#step-read [data-answer=yellow]');
await page.click('#step-meaning [data-answer=green]');
await page.waitForFunction(() => document.querySelector('#sync').classList.contains('off'));
check(/1 waiting/.test(await page.textContent('#sync')), 'offline answer is queued');
await shot('5-offline');
await page.click('#next');

// Card 3 still offline, then back online
await page.click('#step-read [data-answer=coral]');
await page.click('#step-meaning [data-answer=coral]');
offline = false;
await page.evaluate(() => window.dispatchEvent(new Event('online')));
await page.waitForFunction(() => !document.querySelector('#sync').classList.contains('off') && /Saved/.test(document.querySelector('#sync').textContent));
check(env.api.readTable('Reviews').length === 3, 'queued answers were sent');
check(JSON.stringify(env.api.readTable('Reviews').map(r => r.word_id)) === '["e5-0001","e5-0002","e5-0003"]', 'answers saved in order');
await page.click('#next');
await page.waitForSelector('#screen-done:not([hidden])');
await shot('6-done');

// Japanese UI
await page.click('.lang [data-lang=ja]');
check((await page.textContent('#screen-done h1')).includes('おしまい'), 'language switch on the done screen');
await shot('7-done-ja');

// Parents: a short tap only shows a hint; press and hold opens it
const link = await page.$('#screen-done .parents-link');
const box = await link.boundingBox();
await page.mouse.move(box.x + 10, box.y + 10);
await page.mouse.down(); await page.waitForTimeout(1400); await page.mouse.up();
await page.waitForSelector('#screen-parent:not([hidden]) .stats');
const parentText = await page.textContent('#parent-body');
check(/意味はわかるが読めない/.test(parentText) && /yellow|ou|e_e|ee|sight|short/.test(parentText), 'parent screen in Japanese with phonics groups');
await shot('8-parent-ja');

// Reload keeps the login and today's finished session
await page.reload();
await page.waitForSelector('#screen-done:not([hidden])');
check(true, 'reload stays logged in');

// Landscape card
await page.setViewportSize({ width: 1180, height: 820 });
await page.click('.lang [data-lang=en]');
env.api.writeRow('Users', { daily_new: 5 }, 2);
const hold = async sel => { const b = await (await page.$(sel)).boundingBox(); await page.mouse.move(b.x + 10, b.y + 10); await page.mouse.down(); await page.waitForTimeout(1400); await page.mouse.up(); };
await hold('#screen-done .parents-link');
await page.waitForSelector('#screen-parent:not([hidden])');
await page.click('#restart');
await page.waitForSelector('#screen-card:not([hidden])');
check(await page.textContent('#word') === 'he', 'practice again gives the next new words');
await shot('9-landscape');
const fits = await page.$eval('.answers', el => el.getBoundingClientRect().bottom <= window.innerHeight);
check(fits, 'answer buttons fit on a landscape iPad');

// Logout
await hold('#screen-card .parents-link');
await page.waitForSelector('#screen-parent:not([hidden])');
await page.click('#logout');
await page.waitForSelector('#screen-login:not([hidden])');
check(true, 'logout returns to the login screen');

check(errors.length === 0, 'no page errors ' + errors.join('; '));
await browser.close();
console.log('browser-test: all checks passed');
