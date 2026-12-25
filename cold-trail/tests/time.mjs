// node cold-trail/tests/time.mjs — what the player sees when the week runs out.
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import * as E from '../js/engine.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' };
const srv = http.createServer((q, r) => { let p = new URL(q.url, 'http://x').pathname; if (p.endsWith('/')) p += 'index.html';
  fs.readFile(path.join(ROOT, path.normalize(p)), (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': TYPE[path.extname(p)] || 'application/octet-stream' }); r.end(e ? '' : b); }); });
await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
const URL0 = process.env.LIVE || `http://127.0.0.1:${srv.address().port}`;
const rd = n => JSON.parse(fs.readFileSync(path.join(ROOT, 'cold-trail/data', n + '.json')));
const D = { cities: rd('cities').cities, facts: rd('facts').facts, suspects: rd('suspects'), story: rd('story') };
const b = await chromium.launch(); let bad = 0;
const code = 'E-K7M2P', C = E.makeCase(D, code), last = C.stops.length - 1, lair = C.stops[last].places.findIndex(p => p.clue.kind === 'lair');
const inLair = h => { const S = E.start(code); S.at = last; S.hours = h - 2; E.interview(D, C, S, lair); return S; };
const at = (h, more = {}) => Object.assign(E.start(code), { hours: h }, more);
const tap = s => async p => { await p.click(s); };
const twice = s => async p => { await p.click(s); await p.click(s); };
const CASES = [
  ['an interview uses the last hours', at(90), tap('[data-place="0"]'), /Out of time/],
  ['an interview does not fit', at(91), tap('[data-place="0"]'), /Out of time/],
  ['a flight uses the last hours', at(86), async p => { await p.click('[data-go=travel]'); await twice('.flight >> nth=0')(p); }, /Out of time/],
  ['a flight does not fit', at(88), async p => { await p.click('[data-go=travel]'); await twice('.flight >> nth=0')(p); }, /Out of time/],
  ['a warrant uses the last hours', at(90), async p => { await p.click('[data-go=files]'); await twice('[data-warrant="1"]')(p); }, /Out of time/],
  ['a case saved with 0 hours is opened again', at(92), null, /Out of time/],
  ['no time for another flight', at(88), async p => {}, /not enough time for another flight/i],
  ['0 hours, but in front of the thief', inLair(92), tap(`[data-place="${lair}"]`), /No hours left[\s\S]*Make the arrest/],
  ['...and the arrest still works', { ...inLair(92), warrant: C.thief }, async p => { await p.click(`[data-place="${lair}"]`); await twice('[data-do=arrest]')(p); }, /Case closed/],
];
try {
  await Promise.all(CASES.map(async ([name, S, act, want]) => {
    const x = await b.newContext({ viewport: { width: 1280, height: 760 } }), p = await x.newPage(); p.setDefaultTimeout(6000);
    try {
      await p.goto(URL0 + '/cold-trail/'); await p.waitForSelector('.home');
      await p.evaluate(S => localStorage.setItem('cold-trail-v1', JSON.stringify({ S, record: { caught: [], solved: 0, lost: 0 }, level: 'easy' })), S);
      await p.reload(); await p.click('[data-do=resume]'); if (act) await act(p);
      await p.waitForTimeout(150); const t = await p.innerText('#main');
      if (!want.test(t)) throw new Error('the player sees: ' + t.replace(/\s+/g, ' ').slice(0, 110));
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/time-${CASES.findIndex(c => c[0] === name)}.png` });
      console.log('ok  ', name);
    } catch (e) { bad++; console.log('FAIL', name, '|', e.message.split('\n')[0]); }
    await x.close();
  }));
} finally { await b.close(); srv.close(); }
if (bad) process.exit(1); console.log('Cold Trail: running out of time is always explained.');
