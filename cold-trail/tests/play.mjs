// node cold-trail/tests/play.mjs — plays whole cases in Chromium on a laptop, a tablet and a phone. SHOTS=dir saves pictures.
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import * as E from '../js/engine.js';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), SHOTS = process.env.SHOTS;
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' };
const srv = http.createServer((q, r) => { let p = new URL(q.url, 'http://x').pathname; if (p.endsWith('/')) p += 'index.html';
  fs.readFile(path.join(ROOT, path.normalize(p)), (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': TYPE[path.extname(p)] || 'application/octet-stream' }); r.end(e ? '' : b); }); });
await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
const URL0 = process.env.LIVE || `http://127.0.0.1:${srv.address().port}`;
const rd = n => JSON.parse(fs.readFileSync(path.join(ROOT, 'cold-trail/data', n + '.json')));
const D = { cities: rd('cities').cities, facts: rd('facts').facts, suspects: rd('suspects'), story: rd('story') };
const b = await chromium.launch(), errors = [], fail = m => { throw new Error(m); };
try {
  await Promise.all([['laptop', { viewport: { width: 1366, height: 768 } }, 'E-K7M2P'], ['starter', devices['iPhone 13'], 'S-K7M2P'], ['starter2', { viewport: { width: 1280, height: 760 } }, 'S-ABCDE'], ['tablet', devices['iPad (gen 7) landscape'], 'D-QW9XZ'], ['phone', devices['iPhone 13'], 'E-H3LLR']].map(async ([name, opt, code]) => {
    const real = code, C = E.makeCase(D, real), x = await b.newContext(opt), p = await x.newPage();
    p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && !/fonts\.g/.test(m.location().url) && errors.push(m.text()));
    const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(600); await p.screenshot({ path: `${SHOTS}/${name}-${n}.png` }); } };
    const fits = async n => { if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) fail(`${name}: ${n} is wider than the screen`); };
    const dump = async e => { console.log(name, await p.evaluate(() => [localStorage['cold-trail-v1'].slice(0, 200), document.querySelector('#main').innerText.slice(0, 300)])); throw e; };
    const S = () => p.evaluate(() => JSON.parse(localStorage['cold-trail-v1']).S);
    await p.goto(URL0 + '/cold-trail/'); await p.waitForSelector('.home'); await shot('home'); await fits('home');
    await p.fill('#code', 'nope'); await p.click('#code-form button'); if (!(await p.textContent('.error')).includes('not right')) fail('bad code accepted');
    await p.fill('#code', real.toLowerCase()); await p.click('#code-form button');
    await p.waitForSelector('.brief'); await shot('brief'); await fits('briefing'); await p.click('.brief [data-go=city]');
    for (let i = 0; i < C.stops.length; i++) {
      for (let k = 0; k < 3; k++) { await p.click(`[data-place="${k}"]`).catch(dump); if (!(await p.textContent('.said')).includes(C.stops[i].places[k].clue.text)) fail('wrong answer shown'); }
      if (!i) { await shot('city'); await fits('city'); const h = (await S()).hours; await p.click('[data-place="0"]'); if ((await S()).hours !== h) fail('reading again costs time'); }
      if (i === C.stops.length - 1) break;
      const fly = async id => { await p.click('[data-go=travel]'); await p.click(`[data-fly=${id}]`); await p.click(`[data-fly=${id}]`); await p.waitForSelector('.city'); };
      if (!i) { // a wrong flight, a reload, and back
        await p.click('[data-go=travel]'); await shot('travel'); await fits('travel');
        await fly(C.stops[0].options.find(o => o !== C.stops[1].city)); if (!(await S()).off) fail('wrong city');
        await p.reload(); await p.click('[data-do=resume]');
        if (C.level !== 'hard') await p.click('[data-place="1"]'); // on Difficult the perfect tour has no hours to spare
        await fly(C.stops[0].city);
      }
      await fly(C.stops[i + 1].city);
      if (i === 2) { await p.click('[data-go=travel]'); await shot('travel3'); await p.click('[data-go=city]'); }
    }
    await p.click('[data-go=notebook]'); await p.fill('#notes', 'Red hair & <b>gloves</b>?'); await shot('notebook'); await fits('notebook');
    await p.click('[data-go=files]'); await shot('files'); await fits('suspects');
    const t = D.suspects.suspects.find(s => s.id === C.thief);
    for (const s of C.stops) for (const q of s.places) if (q.clue.trait) await p.selectOption(`[data-trait=${q.clue.trait}]`, t[q.clue.trait]);
    if (await p.locator('.file').count() !== 1) fail('the clues do not leave one suspect');
    await p.click('[data-warrant]'); await p.click('[data-warrant]'); await p.click('[data-go=city]');
    const lair = C.stops.at(-1).places.findIndex(q => q.clue.kind === 'lair'); await p.click(`[data-place="${lair}"]`); await shot('lair');
    await p.click('[data-do=arrest]'); await p.click('[data-do=arrest]'); await p.waitForSelector('.end'); await shot('end'); await fits('end');
    if (!(await p.textContent('.end h1')).includes('Case closed')) fail('not caught');
    await p.reload(); await p.waitForSelector('.home'); if (await p.locator('.faces .got').count() !== 1) fail('the caught thief is not on the wall');
    await p.route('**/world.json', async r => { await new Promise(k => setTimeout(k, 1500)); r.continue(); }); // slow data: the button must still work
    await p.goto(URL0 + '/cold-trail/teacher.html'); await p.fill('#code', real); await p.click('#ask button'); await p.waitForSelector('.stop');
    if (!(await p.textContent('#out')).includes(`The thief is ${t.name}`)) fail('teacher sheet'); await shot('teacher'); await fits('teacher sheet');
    await x.close();
  }));
  const h = await b.newPage(); await h.goto(URL0 + '/'); await h.click('text=Play Cold Trail'); await h.waitForSelector('.home');
  if (errors.length) fail('console errors: ' + errors.join('\n'));
  console.log('Cold Trail: whole cases played on laptop, tablet and phone. All good.');
} finally { await b.close(); srv.close(); }
