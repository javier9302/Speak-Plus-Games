// Tablet layouts at many screen sizes: the question, the boost card and the Laser Room pad
// must fit on screen (nothing cut off), and the pad can be moved and resized on the tablet.
// Run: node tests/tablet-sizes.mjs   (needs Playwright + Chromium)
// Optional: SHOTS=dir node tests/tablet-sizes.mjs → screenshots.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createServer } from '../server/index.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const SHOTS = process.env.SHOTS;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, extra = '') => { if (ok) { passed++; console.log('  ✔', name); } else { failed++; console.log('  ✘', name, extra); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms, what) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return; await sleep(100); } throw new Error('timeout: ' + what); };

// Real tablets, with some room taken by the browser bars.
const SIZES = {
  'ipad-land': { width: 1180, height: 740 }, 'ipad-port': { width: 820, height: 1100 },
  'ipad-mini-land': { width: 1133, height: 680 }, 'android-land': { width: 1280, height: 700 },
  'small-land': { width: 960, height: 540 }, 'fire7-land': { width: 1024, height: 520 }, 'small-port': { width: 600, height: 900 }
};

const app = await createServer({ port: 0, publicUrl: '', quiet: true });
const base = `http://127.0.0.1:${app.port}`;
const browser = await chromium.launch();
const errors = [];
async function open(url, viewport, name) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${name}: ${e.message}`));
  await page.goto(base + url);
  return page;
}
/** Is this element entirely on screen? */
const inside = (page, sel) => page.evaluate(s => {
  const el = document.querySelector(s);
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
}, sel);

try {
  const host = await open('/host', { width: 1280, height: 1000 }, 'host');
  await host.waitForFunction(() => /^\d{4}$/.test(document.querySelector('#pin').textContent));
  const pin = await host.textContent('#pin');
  await host.click('#sample');
  await host.waitForFunction(() => document.querySelector('#report').textContent.includes('Ready'));
  await host.click('#load');
  await host.waitForSelector('#loaded:not([hidden])', { timeout: 20000 });
  await host.click('#mg-pick input[value="robot-race"]');
  await sleep(300);
  const room = app.rooms.get(pin);
  const screen = await open(`/screen?pin=${pin}`, { width: 1600, height: 900 }, 'screen');
  await screen.click('#gate-btn');
  const avatars = ['cat', 'dog', 'panda', 'fox', 'owl', 'frog', 'lion'];
  const kids = [];
  for (const [i, [name, vp]] of Object.entries(SIZES).entries()) {
    const page = await open(`/play?pin=${pin}`, vp, name);
    await page.click(`.av-btn[data-id="${avatars[i]}"]`);
    await page.click('#join-btn');
    await page.waitForSelector('#v-wait:not([hidden])');
    kids.push({ name, page, avatar: avatars[i] });
  }
  await host.click('#start');
  await waitFor(() => room.phase === 'race', 20000, 'race');
  for (const k of kids) await k.page.waitForSelector('#v-question:not([hidden]) .ans');
  await sleep(500);
  console.log('Question');
  for (const k of kids) {
    const ok = await k.page.evaluate(() => [...document.querySelectorAll('#answers .ans')].every(a => { const r = a.getBoundingClientRect(); return r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1; }));
    check(`${k.name}: every answer fits on screen`, ok);
    if (SHOTS) await k.page.screenshot({ path: path.join(SHOTS, `q-${k.name}.png`) });
  }
  // A boost for everybody.
  for (const p of room.players.values()) { p.boostPending = true; p.q = null; p.fb = null; p.boostUntil = room.clock + 60000; }
  room.changed();
  console.log('Boost card');
  for (const k of kids) {
    await k.page.waitForSelector('#v-boost:not([hidden])');
    await sleep(600);
    check(`${k.name}: both boost buttons fit on screen`, await inside(k.page, '#v-boost .use') && await inside(k.page, '#v-boost .give'));
    if (SHOTS) await k.page.screenshot({ path: path.join(SHOTS, `b-${k.name}.png`) });
  }
  for (const p of room.players.values()) room.useBoost(p.id, false);
  // The Laser Room.
  room.next();
  await waitFor(() => room.phase === 'event' && room.event?.stage === 'active', 20000, 'laser');
  await sleep(600);
  console.log('Laser Room pad');
  for (const k of kids) {
    check(`${k.name}: the pad and the map fit on screen`, await inside(k.page, '#pad') && await inside(k.page, '#minimap') && await inside(k.page, '#pad-size'));
    if (SHOTS) await k.page.screenshot({ path: path.join(SHOTS, `pad-${k.name}.png`) });
  }
  check('laser countdown on the tablets', await kids[0].page.evaluate(() => { const e = document.querySelector('#ev-secs'); return !e.hidden && Number(e.textContent) > 0; }));
  check('laser countdown on the projector', await screen.evaluate(() => { const e = document.querySelector('#laser-count'); return !e.hidden && Number(document.querySelector('#laser-secs').textContent) > 0; }));
  if (SHOTS) await screen.screenshot({ path: path.join(SHOTS, 'screen-laser-count.png') });
  const k0 = kids.find(k => k.name === 'android-land');
  const box = async () => k0.page.evaluate(() => { const r = document.querySelector('#pad').getBoundingClientRect(); return { x: r.left + r.width / 2, w: r.width }; });
  const mid = await box();
  check('the pad starts in the middle', Math.abs(mid.x - 640) < 80, JSON.stringify(mid));
  await k0.page.click('#pad-side');
  const left = await box();
  check('⇆ moves the pad to the left', left.x < 400, JSON.stringify(left));
  await k0.page.click('#pad-side');
  const right = await box();
  check('⇆ again moves it to the right', right.x > 880, JSON.stringify(right));
  await k0.page.click('#pad-size');
  const big = await box();
  check('the size button makes the pad bigger, and it still fits', big.w > right.w && await inside(k0.page, '#pad'), `${right.w} → ${big.w}`);
  if (SHOTS) await k0.page.screenshot({ path: path.join(SHOTS, 'pad-right-big.png') });
  await k0.page.click('#pad-size');
  const small = await box();
  check('… and smaller again', small.w < right.w, `${right.w} → ${small.w}`);
  await k0.page.reload();
  await k0.page.waitForSelector('#v-event:not([hidden])');
  check('the tablet remembers where its pad goes', await k0.page.evaluate(() => document.querySelector('#v-event').classList.contains('side-right') && document.querySelector('#v-event').classList.contains('pad-s')));
} catch (e) {
  failed++;
  console.log('  ✘', e.message.split('\n').slice(0, 3).join(' | '));
} finally {
  check('no errors in any page', errors.length === 0, '\n     ' + errors.slice(0, 10).join('\n     '));
  await browser.close();
  await app.close();
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
