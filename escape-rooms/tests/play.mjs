// Plays every finished room from start to end on both pages, opened as files and offline.
// Run: node escape-rooms/tests/play.mjs   (needs Playwright + Chromium)
// The parts do not depend on each other. One part only: add its name, for example room2-phone or extras.
// Optional: SHOTS=dir saves screenshots there.
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '..')).href + '/';
const SHOTS = process.env.SHOTS;
const PARTS = process.argv.length > 2 ? process.argv.slice(2) : ['room1-tablet', 'room1-laptop', 'room1-phone', 'room2-tablet', 'room2-laptop', 'room2-phone', 'extras'];
const SIZES = { tablet: [1024, 768], laptop: [1366, 768], phone: [667, 375] };

const browser = await chromium.launch();
const problems = [];

async function open(size, url, extra = {}) {
  const c = await browser.newContext({ viewport: { width: SIZES[size][0], height: SIZES[size][1] }, hasTouch: true, ...extra });
  await c.addInitScript(() => { window.clockShift = 0; const now = Date.now; Date.now = () => now() + window.clockShift; });
  const p = await c.newPage();
  p.setDefaultTimeout(5000);
  p.on('pageerror', e => problems.push(e.message));
  p.on('console', m => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
  p.on('request', r => { if (!/^(file|data):/.test(r.url())) problems.push('request: ' + r.url()); });
  await p.goto(base + url);
  await c.setOffline(true);
  p.size = size;
  return p;
}
const shot = async (p, name) => {
  await checkSizes(p, name);
  if (SHOTS) { await p.waitForTimeout(150); await p.screenshot({ path: path.join(SHOTS, `${p.size}-${name}.png`) }); }
};
// Touch targets of 44 px, nothing outside the window, dialogs without scrolling
async function checkSizes(p, name) {
  const bad = await p.evaluate(() => {
    const out = [], dlg = !document.getElementById('overlay').hidden;
    for (const b of document.querySelectorAll(dlg ? '#dialog button, #dialog a' : 'button, a')) {
      const r = b.getBoundingClientRect();
      if (!r.width) continue;
      if (Math.min(r.width, r.height) < 43.5) out.push(`${b.textContent} is ${Math.round(r.width)}×${Math.round(r.height)}`);
      if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(b.textContent + ' is outside');
    }
    for (const o of dlg ? [] : document.querySelectorAll('.obj')) {
      if (o.firstChild.offsetWidth > o.clientWidth || o.firstChild.offsetHeight > o.clientHeight) out.push('label too big: ' + o.textContent);
    }
    const d = document.getElementById('dialog');
    const texts = dlg ? [...d.querySelectorAll('h2, .prompt, .prompt-in, .note, .clock-read, button')].filter(n => n.textContent).map(n => { const g = document.createRange(); g.selectNodeContents(n); return [n.textContent, n.matches('button') ? n.getBoundingClientRect() : g.getBoundingClientRect()]; }) : [];
    texts.forEach(([t, r], i) => texts.slice(i + 1).forEach(([u, q]) => {
      if (r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1) out.push(`"${t}" is on top of "${u}"`);
    }));
    if (dlg && d.scrollHeight > d.clientHeight + 1) out.push(`dialog scrolls (${d.scrollHeight} > ${d.clientHeight})`);
    if (dlg && d.scrollWidth > d.clientWidth + 1) out.push('dialog too wide');
    return out;
  });
  if (bad.length) problems.push(`${p.size} ${name}: ${bad.join('; ')}`);
}
const tap = (p, id) => p.click(`.obj[data-id="${id}"]`);
const close = p => p.click('#dialog .close');
const text = (p, sel) => p.textContent(sel);
const has = async (p, id) => (await p.$(`.obj[data-id="${id}"]`)) !== null;
const type = async (p, s, keyboard) => {
  if (keyboard) { await p.keyboard.type(s); await p.keyboard.press('Enter'); return; }
  for (const ch of s) await p.click(`.key:text-is("${ch}")`);
  await p.click('.actions .btn-main');
};
const closed = p => p.waitForSelector('#overlay', { state: 'hidden' });
const reload = async p => { await p.context().setOffline(false); await p.reload(); await p.context().setOffline(true); };
async function start(p, name) {
  await shot(p, name + '-rules');
  assert.equal(await p.locator('.rules li').count(), 3);
  await p.click('text=Start >> nth=-1');
  await shot(p, name + '-intro');
  await p.click('text=Look around');
  await shot(p, name + '-scene');
}

async function playRoom1(size, keyboard) {
  const a = await open(size, 'play.html?room=1&player=A'), b = await open(size, 'play.html?room=1&player=B');
  await start(a, 'A'); await start(b, 'B');
  assert.equal(await text(a, '#puzzle'), 'Puzzle 1');
  assert.equal(await text(b, '#puzzle'), 'Puzzle 2');
  for (const id of ['ticket', 'poster', 'sign', 'lamp', 'door']) { await tap(a, id); await shot(a, 'A-' + id); await close(a); }
  for (const id of ['suitcases', 'map', 'plate']) { await tap(b, id); await shot(b, 'B-' + id); await close(b); }

  // 1.1 with wrong answers, the rest, and a refresh during the rest
  await tap(a, 'drawer');
  await shot(a, 'A-lock');
  for (let i = 0; i < 3; i++) {
    await type(a, '123', keyboard);
    assert.ok(await a.$('.slots.wrong'), 'wrong answer shakes');
    assert.equal(await a.$('.dial.half'), null);
    if (i < 2) { assert.equal(await text(a, '.note'), ''); await a.waitForTimeout(550); }
  }
  await a.waitForSelector('.note.resting');
  await shot(a, 'A-resting');
  await reload(a);
  await tap(a, 'drawer');
  assert.match(await text(a, '.note'), /resting: (20|1\d)/);
  await a.evaluate(() => { window.clockShift = 21000; });
  await a.waitForSelector('.note:not(.resting)', { state: 'attached' });
  await type(a, '469', keyboard);
  await closed(a);
  assert.ok(await has(a, 'travelcard'));
  await shot(a, 'A-after-drawer');
  await reload(a);
  assert.ok(await has(a, 'travelcard'), 'progress is saved');
  await tap(a, 'travelcard'); await shot(a, 'A-travelcard'); await close(a);

  // 1.2 false finish
  await tap(b, 'trunk');
  await type(b, 'SCHOOL', keyboard);
  assert.ok(await b.$('.dial.half'), 'half-turn');
  assert.equal(await b.$('.slots.wrong'), null);
  assert.equal(await text(b, '.note.false'), 'Click... but it does not open. Something is missing.');
  await b.waitForTimeout(700);
  await shot(b, 'B-false-finish');
  await b.waitForSelector('.actions .btn-main:disabled');
  await b.waitForTimeout(1200);
  assert.ok(await b.$('.note.false'), 'the message stays');
  await type(b, keyboard ? 'garden' : 'GARDEN', keyboard);
  await closed(b);
  for (const id of ['coat', 'lampcard', 'notebook']) { await tap(b, id); await shot(b, 'B-' + id); await close(b); }

  // 1.3
  await tap(a, 'panel'); await type(a, '6274', keyboard); await closed(a);
  // 1.4 levers: wrong order resets them
  const pull = async names => { for (const n of names) await a.click(`.lever:has(.lever-name:text-is("${n}"))`); };
  await tap(a, 'levers');
  await pull(['Red', 'Black', 'White', 'Blue']);
  await a.waitForTimeout(600);
  assert.equal(await a.locator('.lever.pulled').count(), 0);
  await pull(['Black', 'Blue']);
  await shot(a, 'A-levers');
  await pull(['White', 'Red']);
  await closed(a);
  await a.waitForTimeout(1500);
  assert.equal(await text(a, '#toast'), 'The train brakes and stops.');
  await shot(a, 'A-after-brake');
  await tap(a, 'gauge'); await shot(a, 'A-gauge'); await close(a);
  await tap(a, 'door');
  await type(a, '29', keyboard);
  assert.equal(await text(a, '.note.false'), 'Click... but it does not open. Ask your friend to look again.');
  await a.waitForTimeout(1900);

  await tap(b, 'door'); await type(b, '508', keyboard); await closed(b);
  assert.equal(await text(b, '.obj[data-id="plate"]'), '6');
  await b.waitForTimeout(3000);
  await shot(b, 'B-plate-loose');
  await b.waitForSelector('.dialog.ending');
  assert.match(await text(b, '#dialog'), /Stay and help your friend/);
  await shot(b, 'B-ending');
  await close(b);
  await tap(b, 'plate'); await shot(b, 'B-plate-close'); await close(b);
  await tap(b, 'map'); await close(b);

  await type(a, '26', keyboard);
  await a.waitForSelector('.dialog.ending');
  await shot(a, 'A-ending');
  assert.match(await text(a, '#dialog'), /Wrong answers4/);
  await reload(a);
  assert.equal(await text(a, '#puzzle'), 'Door open');

  // Hints and start again
  await b.click('#help'); await shot(b, 'B-help');
  await b.click('.choice:text-is("4")');
  assert.equal(await b.locator('.hints li').count(), 1);
  await b.click('text=Open hint 2'); await b.click('text=Open hint 3');
  await shot(b, 'B-hints');
  assert.equal(await b.locator('.hints li').count(), 3);
  await b.keyboard.press('Escape');
  await b.click('#again'); await b.click('text=No, keep playing');
  assert.equal(await text(b, '#puzzle'), 'Door open');
  await b.click('#again'); await shot(b, 'B-again'); await b.click('text=Yes, start again');
  assert.equal(await b.locator('.rules li').count(), 3);
  assert.equal(await has(b, 'coat'), false);
  await a.context().close(); await b.context().close();
  console.log('ok  room 1 at', size, keyboard ? '(keyboard)' : '(touch)');
}

async function extras() {
  // A whole lock with the keyboard only
  const k = await open('laptop', 'play.html?room=1&player=A');
  for (let i = 0; i < 2; i++) { await k.keyboard.press(i ? 'Tab' : 'Shift+Tab'); await k.keyboard.press('Enter'); }
  await k.focus('[data-id="drawer"]'); await k.keyboard.press('Enter');
  await k.keyboard.type('469'); await k.keyboard.press('Enter'); await closed(k);
  assert.equal(await text(k, '#puzzle'), 'Puzzle 3');
  console.log('ok  keyboard only');

  // The lamp in the scene really follows long short long
  await k.evaluate(() => { const s = JSON.parse(localStorage['escape-rooms-v1-1-A']); s.startedAt = Date.now() + 1500; localStorage['escape-rooms-v1-1-A'] = JSON.stringify(s); });
  await reload(k);
  const seen = await k.evaluate(() => new Promise(done => {
    const lit = () => document.querySelector('[data-id="lamp"]').classList.contains('lit'), out = [];
    let last = lit(), since = performance.now();
    const i = setInterval(() => { if (lit() === last) return; const n = performance.now(); if (last) out.push(n - since > 1000 ? 'L' : 'S'); last = !last; since = n; if (out.length === 6) { clearInterval(i); done(out.join('')); } }, 20);
  }));
  assert.ok('LSLSSLLLSSLL'.repeat(2).includes(seen), seen);
  console.log('ok  lamp:', seen);

  // Menu, teacher page (same browser, second tab) and reset
  const m = await k.context().newPage();
  await k.context().setOffline(false);
  await m.setViewportSize({ width: 1024, height: 768 });
  await m.goto(base + 'index.html');
  assert.equal(await m.$('a[href*="teacher"]'), null);
  await m.click('.card >> nth=0'); await m.click('text=Player B >> nth=-1');
  assert.match(m.url(), /play\.html\?room=1&player=B$/);
  await m.goto(base + 'teacher.html');
  const t = await text(m, 'body');
  for (const x of ['469', 'GARDEN', 'SCHOOL', '6274', 'Black, Blue, White, Red', '508', '26', '29', '9:55', 'Ring → Sink', 'Miss Vale, 314', '413362']) assert.ok(t.includes(x), x);
  if (SHOTS) await m.screenshot({ path: path.join(SHOTS, 'teacher.png'), fullPage: true });
  await m.click('text=Reset the whole room >> nth=0'); await m.click('text=Tap again to reset');
  await k.waitForSelector('.rules');
  console.log('ok  menu, teacher page and reset');

  // Storage blocked: the game still works. Reduced motion: false finish is still clear.
  const s = await open('tablet', 'play.html?room=1&player=B', { reducedMotion: 'reduce' });
  await s.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('blocked'); }; });
  await s.click('text=Start >> nth=-1'); await s.click('text=Look around');
  await tap(s, 'trunk'); await type(s, 'SCHOOL', true); await s.waitForTimeout(300);
  await shot(s, 'reduced-false'); await s.waitForTimeout(1600);
  await type(s, 'GARDEN', true); await closed(s);
  assert.ok(await has(s, 'coat'));
  console.log('ok  storage blocked and reduced motion');

  // Phone held vertically
  const v = await open('phone', 'play.html?room=1&player=A');
  await v.setViewportSize({ width: 375, height: 667 });
  assert.ok(await v.isVisible('#rotate'));
  console.log('ok  rotate message');
}

async function playRoom2(size, keyboard) {
  const a = await open(size, 'play.html?room=2&player=A'), b = await open(size, 'play.html?room=2&player=B');
  const look = async (p, who, ids) => { for (const id of ids) { await tap(p, id); await shot(p, `r2-${who}-${id}`); await close(p); } };
  const send = p => p.click('.actions .btn-main');
  const choose = (p, t) => p.click(`.choice-btn:has-text("${t}")`);
  await start(a, 'r2-A'); await start(b, 'r2-B');
  await look(a, 'A', ['wallpaper', 'clock', 'painting', 'mirror', 'window', 'list', 'advert', 'bed', 'wardrobe']);
  await look(b, 'B', ['wall', 'clock', 'window', 'question', 'phone', 'newspaper']);

  // 2.1 on both screens
  for (const p of [a, b]) { assert.equal(await text(p, '#puzzle'), 'Puzzle 1'); await tap(p, 'box'); await type(p, '125', keyboard); await closed(p); }
  assert.equal(await text(b, '#puzzle'), 'Puzzle 3');
  const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  assert.ok((await text(b, '.obj[data-id="phone"]')).includes(today));
  await shot(b, 'r2-B-after-box');
  await look(a, 'A', ['calendar']); await look(b, 'B', ['phone', 'newspaper']);

  // 2.2: 9:40 is the false finish
  await tap(a, 'clock');
  const step = async (t, key, n) => { for (let i = 0; i < n; i++) await (keyboard ? a.keyboard.press(key) : a.click(`.clock-steps >> text="${t}"`)); };
  await step('− 1 hour', 'ArrowDown', 2); await step('− 5 min', 'ArrowLeft', 4);
  assert.equal(await text(a, '.clock-read'), '9:40');
  await (keyboard ? a.keyboard.press('Enter') : send(a));
  assert.ok(await a.$('.dial.half'));
  await a.waitForTimeout(600); await shot(a, 'r2-A-clock-false'); await a.waitForTimeout(1300);
  assert.equal(await text(a, '.clock-read'), '9:40', 'the hands stay');
  await step('+ 5 min', 'ArrowRight', 3);
  await (keyboard ? a.keyboard.press('Enter') : send(a)); await closed(a);
  await look(a, 'A', ['clock', 'picturecard']);

  // 2.3
  await tap(b, 'board'); await type(b, '5623', keyboard); await closed(b);
  await reload(b);
  await look(b, 'B', ['repairbook', 'photo', 'notes']);

  // 2.4: a wrong place, then take it back
  await tap(a, 'glove');
  const hide = async (thing, place) => { await choose(a, thing); await choose(a, place); };
  await hide('Ring', 'Sink'); await hide('Coin', 'Lamp'); await hide('Photograph', 'Mirror'); await hide('Glove', 'Bed');
  await shot(a, 'r2-A-hide');
  await send(a); assert.ok(await a.$('.wrong')); await a.waitForTimeout(600);
  await choose(a, 'Glove'); await choose(a, 'Glove');
  await send(a); await closed(a);
  assert.equal(await has(a, 'ring'), false);
  assert.ok(await has(a, 'glove'));
  await look(a, 'A', ['guestlist', 'key', 'wardrobe']);
  assert.equal(await text(a, '#puzzle'), 'Puzzle 6');

  // 2.5
  await tap(b, 'phone');
  assert.ok((await text(b, '#dialog h2')).includes(today));
  await choose(b, 'Mr Crane'); await choose(b, '314'); await shot(b, 'r2-B-phone-lock');
  await send(b); await b.waitForTimeout(600);
  await choose(b, 'Miss Vale'); await send(b); await closed(b);
  await look(b, 'B', ['recording', 'key']);
  await shot(b, 'r2-B-all'); await shot(a, 'r2-A-all');

  // 2.6 on both screens
  for (const [p, who] of [[a, 'A'], [b, 'B']]) {
    await tap(p, 'door'); await type(p, '413251', keyboard);
    assert.ok(await p.$('.note.false')); await p.waitForTimeout(1900);
    await type(p, '413362', keyboard);
    await p.waitForSelector('.dialog.ending'); await shot(p, `r2-${who}-ending`);
    assert.match(await text(p, '#dialog'), /Stay and help your friend/);
  }
  assert.equal(await text(b, '.headline'), 'GUEST VANISHES FROM ROOM 313.');
  await b.waitForSelector('.headline.changed'); await b.waitForTimeout(1300);
  assert.equal(await text(b, '.headline'), 'GUEST WALKS OUT OF ROOM 313 AT 9:40, LAUGHING.');
  await shot(b, 'r2-B-ending-changed');
  await close(b); await look(b, 'B', ['newspaper']);
  await b.click('#help'); assert.equal(await b.locator('.choice').count(), 6); await shot(b, 'r2-B-help');
  await a.context().close(); await b.context().close();
  console.log('ok  room 2 at', size, keyboard ? '(keyboard)' : '(touch)');
}

const RUN = { extras };
for (const size in SIZES) {
  RUN['room1-' + size] = () => playRoom1(size, size === 'laptop');
  RUN['room2-' + size] = () => playRoom2(size, size === 'laptop');
}
const results = await Promise.allSettled(PARTS.map(name => RUN[name]()));
await browser.close();
results.forEach((r, i) => { if (r.status === 'rejected') problems.push(`${PARTS[i]}: ${r.reason.stack}`); });
if (problems.length) { console.log('PROBLEMS\n' + [...new Set(problems)].join('\n')); process.exit(1); }
console.log('\nAll good: no console errors, no network requests');
