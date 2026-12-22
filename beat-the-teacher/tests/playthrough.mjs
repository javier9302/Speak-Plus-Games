// Full game in a real browser: /host, /screen and 3 tablets (/play), the sample
// quiz loaded through the file picker, a whole game with a laser event, a tablet
// that loses Wi-Fi and one that reloads, the end screen and "Try again?".
// Run: node tests/playthrough.mjs      (needs Playwright + Chromium)
// Optional: SHOTS=dir node tests/playthrough.mjs → screenshots of every page.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createServer } from '../server/index.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAMPLE = path.join(ROOT, 'quizzes', 'sample-restaurant');
const SHOTS = process.env.SHOTS;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

let passed = 0, failed = 0;
const check = (name, ok, extra = '') => { if (ok) { passed++; console.log('  ✔', name); } else { failed++; console.log('  ✘', name, extra); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = [];
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };

const app = await createServer({ port: 0, publicUrl: '', quiet: true });
const base = `http://127.0.0.1:${app.port}`;
const browser = await chromium.launch();

async function open(url, viewport, name, extra = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: !!extra.touch, ...extra.ctx });
  // Record what the page reads aloud (instead of really speaking).
  await ctx.addInitScript(() => {
    window.__spoken = [];
    if (window.speechSynthesis) window.speechSynthesis.speak = u => { window.__spoken.push(String(u.text)); };
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${name}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_INTERNET_DISCONNECTED|net::ERR/.test(m.text())) errors.push(`${name} console: ${m.text()}`); });
  await page.goto(base + url);
  return { ctx, page, name };
}
const visible = (page, sel) => page.locator(sel).isVisible();
const waitFor = async (fn, ms = 15000, what = '') => {
  const t = Date.now();
  while (Date.now() - t < ms) { if (await fn()) return true; await sleep(100); }
  throw new Error(`timeout: ${what}`);
};

try {
  console.log('Teacher page: load the quiz');
  const host = await open('/host', { width: 1280, height: 900 }, 'host');
  await host.page.waitForFunction(() => /^\d{4}$/.test(document.querySelector('#pin').textContent));
  const pin = await host.page.textContent('#pin');
  check('the teacher page gets a PIN', /^\d{4}$/.test(pin));
  const qr = await host.page.locator('#qr svg').count();
  check('and shows the QR code', qr === 1);

  const images = JSON.parse(fs.readFileSync(path.join(SAMPLE, 'files.json'), 'utf8'));
  // First without banana.jpg: the panel must say it's missing.
  await host.page.setInputFiles('#files', [path.join(SAMPLE, 'quiz.json'), ...images.filter(n => n !== 'banana.jpg').map(n => path.join(SAMPLE, n))]);
  await host.page.waitForSelector('#report:not([hidden])');
  const rep1 = await host.page.textContent('#report');
  check('validation: ❌ missing picture banana.jpg (question 3)', rep1.includes('Missing pictures') && rep1.includes('banana.jpg') && rep1.includes('question 3'));
  check('validation: ⚠️ unused pictures listed', rep1.includes('unused picture') && rep1.includes('sushi.jpg'));
  check('Load is blocked while something is missing', await host.page.locator('#load').isDisabled());
  await shot(host.page, '01-host-missing');
  // Then add the missing picture (added to the others, like a second drop).
  await host.page.setInputFiles('#files', [path.join(SAMPLE, 'banana.jpg')]);
  await host.page.waitForFunction(() => document.querySelector('#report').textContent.includes('Ready'));
  check('validation: ✅ ready once banana.jpg is added', !(await host.page.locator('#load').isDisabled()));
  await host.page.click('#load');
  await host.page.waitForSelector('#loaded:not([hidden])', { timeout: 20000 });
  check('the quiz is loaded (pictures resized and sent)', (await host.page.textContent('#loaded')).includes('10 questions'));
  const room = app.rooms.get(pin);
  const sizes = [...room.images.values()].map(i => i.buf.length);
  check('pictures arrive resized as WebP (≤ 600 px)', [...room.images.values()].every(i => i.type === 'image/webp') && Math.max(...sizes) < 60000, JSON.stringify(sizes));
  // Settings: easy robot, 3 hearts, laser every 3
  await host.page.click('#mg-settings .seg[data-key="robotSpeed"] button:has-text("Easy")');
  await sleep(200);
  check('settings reach the server', room.settings.mg.robotSpeed === 'easy' && room.settings.mg.laserEvery === 3 && room.settings.mg.hearts === 3);
  await shot(host.page, '02-host-ready');

  console.log('Projector screen');
  const screen = await open(`/screen?pin=${pin}`, { width: 1600, height: 900 }, 'screen');
  await screen.page.click('#gate-btn');
  await screen.page.waitForFunction(p => document.querySelector('#pin').textContent === p, pin);
  check('the screen shows the PIN and the QR code', await screen.page.locator('#qr svg').count() === 1);

  console.log('Three tablets join');
  const kids = [
    await open(`/play?pin=${pin}`, { width: 820, height: 1180 }, 'aiko', { touch: true }),
    await open('/play', { width: 1180, height: 820 }, 'panda', { touch: true }),
    await open(`/play?pin=${pin}`, { width: 390, height: 844 }, 'ken', { touch: true })
  ];
  // Kid 1: QR (PIN already in the link) → cat → name
  await kids[0].page.click('.av-btn[data-id="cat"]');
  await kids[0].page.fill('#name', 'Aiko');
  await kids[0].page.click('#join-btn');
  // Kid 2: types the PIN, picks the panda, no name
  await kids[1].page.fill('#pin', pin);
  await kids[1].page.click('#pin-form button');
  await kids[1].page.click('.av-btn[data-id="panda"]');
  await kids[1].page.click('#join-btn');
  // Kid 3: cat is taken → dog
  await kids[2].page.waitForSelector('.av-btn[data-id="dog"]');
  // Ken's tablet opened the animals before Aiko took the cat: the grid refreshes by itself.
  const catGone = await kids[2].page.waitForFunction(() => document.querySelector('.av-btn[data-id="cat"]').disabled, null, { timeout: 5000 }).then(() => true, () => false);
  check('a taken animal can\'t be picked (the grid refreshes)', catGone);
  await kids[2].page.click('.av-btn[data-id="dog"]');
  await kids[2].page.fill('#name', 'Ken');
  await kids[2].page.click('#join-btn');
  for (const k of kids) await k.page.waitForSelector('#v-wait:not([hidden])');
  check('all three tablets are in', true);
  check('the no-name kid is called Panda', (await kids[1].page.textContent('#wait-name')) === 'Panda');
  await host.page.waitForFunction(() => document.querySelector('#pcount').textContent === '3');
  await screen.page.waitForFunction(() => document.querySelector('#players-count').textContent.startsWith('3'));
  check('teacher and screen see 3 players', true);
  await shot(screen.page, '03-screen-lobby');
  await shot(kids[0].page, '04-tablet-wait');

  console.log('Play');
  await host.page.click('#start');
  await kids[0].page.waitForSelector('#v-question:not([hidden])', { timeout: 20000 });
  check('pictures preloaded, 3-2-1, first question on the tablets', true);

  let lasers = 0, reconnected = false, reloaded = false, sawRight = false, sawWrong = false, padMoved = false;
  const answered = new Set();
  for (let guard = 0; guard < 3000; guard++) {
    const r = app.rooms.get(pin);
    if (process.env.DEBUG && (r.phase + r.qi) !== globalThis.lastP) { globalThis.lastP = r.phase + r.qi; console.log('     >', r.phase, r.qi, r.event?.stage || ''); }
    if (r.phase === 'end') break;
    if (r.phase === 'question' && !r.paused && !answered.has(r.qi)) {
      answered.add(r.qi);
      const qi = r.qi;
      if (process.env.DEBUG) console.log('     question', qi, Math.round(r.timeLeft()));
      if (qi === 0) {
        await shot(screen.page, '05-screen-question'); await shot(kids[0].page, '06-tablet-question'); await shot(kids[1].page, '06b-tablet-question-landscape');
        // "fork" is written on screen: the children read it, nobody reads it for them.
        await sleep(1200);
        const said = [...await screen.page.evaluate(() => window.__spoken), ...await kids[0].page.evaluate(() => window.__spoken)].join(' | ');
        check('word on screen ("fork"): not read aloud on the projector or the tablet', !/fork/i.test(said), said);
        check('word on screen: no 🔊 button on the projector or the tablet', await screen.page.locator('#say').isHidden() && await kids[0].page.locator('#say').isHidden());
      }
      if (qi === 2) {
        await sleep(1200);
        check('listen question (no word on screen): "banana" is read aloud on the projector and the tablet', (await screen.page.evaluate(() => window.__spoken)).includes('banana') && (await kids[0].page.evaluate(() => window.__spoken)).includes('banana'));
        check('listen question: the 🔊 button is there to hear it again', await screen.page.locator('#say').isVisible() && await kids[0].page.locator('#say').isVisible());
        check('listen-to-picture: no text on the tablet', (await kids[0].page.locator('#prompt .q-text').count()) === 0);
        check('listen-to-picture: no text on the screen', !(await screen.page.textContent('#qtext')).match(/[a-z]/i));
      }
      // Kid 2 loses Wi-Fi on question 2 and comes back.
      if (qi === 1) {
        await kids[1].ctx.setOffline(true);
        await kids[1].page.waitForSelector('#offline:not([hidden])', { timeout: 15000 });
        await host.page.waitForFunction(() => document.querySelector('#players-2 .off') !== null, null, { timeout: 15000 });
        await sleep(500);
        await kids[1].ctx.setOffline(false);
        await kids[1].page.waitForSelector('#offline', { state: 'hidden', timeout: 20000 });
        reconnected = true;
      }
      // Kid 3's page reloads (tablet slept and the browser reloaded) on question 4.
      if (qi === 3) { await kids[2].page.reload(); reloaded = true; }
      for (let i = 0; i < kids.length; i++) {
        const k = kids[i];
        const rr = app.rooms.get(pin);
        if (rr.phase !== 'question' || rr.qi !== qi) break;
        await k.page.waitForSelector('#v-question:not([hidden]) .ans', { timeout: 15000 });
        // Aiko and Panda answer right; Ken answers wrong on even questions.
        const right = rr.round.correct;
        const choice = i === 2 && qi % 2 === 0 ? (right + 1) % rr.round.options.length : right;
        await k.page.locator('#answers .ans').nth(choice).click();
      }
      await kids[0].page.waitForSelector('#v-reveal:not([hidden]), #v-sent:not([hidden])', { timeout: 15000 });
      continue;
    }
    if (r.phase === 'reveal') {
      const rq = r.qi;                       // r is live: remember which reveal this is
      const cls = await kids[2].page.getAttribute('#v-reveal', 'class').catch(() => '');
      if (cls?.includes('right')) sawRight = true;
      if (cls?.includes('wrong')) { sawWrong = true; if (!fs.existsSync(path.join(SHOTS || '.', '08-tablet-wrong.png'))) await shot(kids[2].page, '08-tablet-wrong'); }
      if (rq === 0) { await sleep(400); await shot(screen.page, '07-screen-reveal'); await shot(kids[0].page, '07b-tablet-right'); }
      // "Next ▶" skips the wait (only while this same reveal still has time left)
      if (rq % 2 === 1 && r.phase === 'reveal' && r.qi === rq && r.timeLeft() > 2000) await host.page.click('#next').catch(() => {});
      while (r.phase === 'reveal' && r.qi === rq) await sleep(100);
      await sleep(300);
      continue;
    }
    if (r.phase === 'event' && r.event.stage === 'active') {
      lasers++;
      // Everybody runs to the safe zone: Aiko with the touch pad, the others with the arrow keys.
      const until = Date.now() + 7000;
      while (Date.now() < until && app.rooms.get(pin).event?.stage === 'active') {
        const snap = app.rooms.get(pin).mg.snapshot();
        const z = snap.zone;
        for (let i = 0; i < kids.length; i++) {
          const me = snap.kids.find(k => k.name === ['Aiko', 'Panda', 'Ken'][i]);
          if (!me) continue;
          const dx = z.x - me.x, dy = z.y - me.y, d = Math.hypot(dx, dy);
          const p = kids[i].page;
          if (i === 0) {
            const box = await p.locator('#pad').boundingBox();
            const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
            if (d > 20) { await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + dx / d * box.width * 0.3, cy + dy / d * box.width * 0.3); padMoved = true; }
            else await p.mouse.up();
          } else {
            for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) await p.keyboard.up(key);
            if (d > 20) {
              if (Math.abs(dx) > 15) await p.keyboard.down(dx > 0 ? 'ArrowRight' : 'ArrowLeft');
              if (Math.abs(dy) > 15) await p.keyboard.down(dy > 0 ? 'ArrowDown' : 'ArrowUp');
            }
          }
        }
        if (lasers === 1 && !fs.existsSync(path.join(SHOTS || '.', '09-screen-laser.png'))) { await shot(screen.page, '09-screen-laser'); await shot(kids[0].page, '10-tablet-pad'); }
        await sleep(150);
      }
      await kids[0].page.mouse.up();
      for (const k of kids.slice(1)) for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) await k.page.keyboard.up(key);
      await waitFor(() => app.rooms.get(pin).event?.stage !== 'active', 15000, 'laser end');
      await sleep(400);
      if (lasers === 1) await shot(screen.page, '11-screen-laser-fired');
      continue;
    }
    await sleep(100);
  }

  const r = app.rooms.get(pin);
  check('the game reached the end', r.phase === 'end', r.phase);
  console.log('     players:', [...r.players.values()].map(p => `${p.name}:${p.answered}:${p.on}`).join(' '));
  check('a tablet that lost Wi-Fi came back as the same player', reconnected && r.players.size === 3 && [...r.players.values()].find(p => p.name === 'Panda').answered >= 9);
  check('a tablet that reloaded came back as the same player', reloaded && [...r.players.values()].find(p => p.name === 'Ken').answered >= 9);
  check('there were laser events (3 in 10 questions)', lasers === 3, lasers);
  check('the touch pad moved an avatar', padMoved);
  check('tablets showed happy and kind feedback', sawRight && sawWrong);
  check('the team survived: you beat the teacher', r.result === 'won', `${r.result} hearts ${r.mg.status().hearts}`);
  await screen.page.waitForSelector('#end:not([hidden])');
  check('screen: "You beat the teacher!"', (await screen.page.textContent('#end-title')) === 'You beat the teacher!');
  await kids[1].page.waitForSelector('#v-end:not([hidden])');
  check('tablets: "You beat the teacher!"', (await kids[1].page.textContent('#end-title')) === 'You beat the teacher!');
  await sleep(600);
  await shot(screen.page, '12-screen-win');
  await shot(kids[1].page, '13-tablet-win');
  await host.page.waitForSelector('#end-box:not([hidden])');
  await shot(host.page, '14-host-end');

  console.log('Try again, pause, kick');
  await host.page.click('#again');
  await kids[0].page.waitForSelector('#v-question:not([hidden]), #v-ready:not([hidden])', { timeout: 20000 });
  check('"Try again?" starts a new game with the same players', app.rooms.get(pin).phase !== 'end' && app.rooms.get(pin).players.size === 3);
  await waitFor(() => app.rooms.get(pin).phase === 'question', 20000, 'question after try again');
  await host.page.click('#pause');
  await kids[2].page.waitForSelector('#paused:not([hidden])');
  await screen.page.waitForSelector('#paused:not([hidden])');
  check('pause shows on the screen and the tablets', true);
  await shot(host.page, '15-host-live');
  await host.page.click('#pause');
  await kids[2].page.waitForSelector('#paused', { state: 'hidden' });
  // Kick Ken (two clicks: ✕ then "Remove?")
  const kenRow = host.page.locator('#players-2 li', { hasText: 'Ken' });
  await kenRow.locator('.kick').click();
  await kenRow.locator('.kick.sure').click();
  await kids[2].page.waitForSelector('#v-out:not([hidden])');
  check('kick: the tablet is told and the player is gone', app.rooms.get(pin).players.size === 2);
  // Projector mode inside the teacher page
  await host.page.click('#proj-mode-2');
  const frame = host.page.frameLocator('#proj-frame');
  await frame.locator('#gate-btn').click();
  await frame.locator('#ctl').waitFor();
  check('projector mode: the screen with teacher controls in the teacher page', await frame.locator('#ctl').isVisible());
  await frame.locator('[data-act="pause"]').click();
  await waitFor(() => app.rooms.get(pin).paused, 5000, 'pause from projector');
  check('projector mode controls work (pause)', app.rooms.get(pin).paused);
  await shot(host.page, '16-host-projector-mode');
  await host.page.click('#proj-exit');

  // A game the robot wins (1 heart, hard, everybody wrong) → robot dance and "Try again?"
  console.log('The robot wins');
  await host.page.click('#stop'); await host.page.click('#stop');
  await waitFor(() => app.rooms.get(pin).phase === 'lobby', 5000, 'lobby');
  await host.page.click('#mg-settings .seg[data-key="hearts"] button:has-text("1")');
  await host.page.click('#mg-settings .seg[data-key="robotSpeed"] button:has-text("Hard")');
  await host.page.click('#mg-settings .seg[data-key="laserEvery"] button:has-text("Every 2")');
  await sleep(200);
  await host.page.click('#start');
  for (let guard = 0; guard < 2000 && app.rooms.get(pin).phase !== 'end'; guard++) {
    const rr = app.rooms.get(pin);
    if (rr.phase === 'question' && !rr.paused) for (const [i, k] of kids.slice(0, 2).entries()) {
      const p = [...rr.players.values()][i];
      if (p && !rr.answers.has(p.id)) rr.answer(p.id, rr.qi, (rr.round.correct + 1) % rr.round.options.length);
    }
    if (rr.phase === 'reveal') rr.next();
    await sleep(100);
  }
  check('the robot can win', app.rooms.get(pin).result === 'lost');
  await screen.page.waitForSelector('#end.lost:not([hidden])');
  check('screen: "The robot wins!"', (await screen.page.textContent('#end-title')) === 'The robot wins!');
  await sleep(500);
  await shot(screen.page, '17-screen-robot-wins');
  await host.page.waitForSelector('#end-box:not([hidden])');
  check('teacher page offers "Try again?"', await host.page.locator('#again').isVisible());

  // Play for a time: the teacher picks 2 minutes; questions shuffle and repeat.
  console.log('Play for a time');
  await host.page.click('#to-setup');
  await waitFor(() => app.rooms.get(pin).phase === 'lobby', 5000, 'lobby');
  await host.page.click('#mg-settings .seg[data-key="hearts"] button:has-text("5")');
  await host.page.click('#mg-settings .seg[data-key="robotSpeed"] button:has-text("Easy")');
  await host.page.click('#mg-settings .seg[data-key="laserEvery"] button:has-text("Off")');
  await host.page.click('#len-settings button:has-text("Play for a time")');
  await host.page.click('#len-settings button:has-text("2 min")');
  await sleep(200);
  check('the teacher can choose "Play for a time" and the minutes', app.rooms.get(pin).settings.mode === 'timed' && app.rooms.get(pin).settings.minutes === 2);
  await shot(host.page, '18-host-timed-setting');
  await host.page.click('#start');
  await waitFor(() => app.rooms.get(pin).phase === 'question', 20000, 'timed question');
  await sleep(600);
  check('screen shows the minutes left', /⏱ [12]:\d\d · Question 1/.test(await screen.page.textContent('#qcount')), await screen.page.textContent('#qcount'));
  await kids[0].page.waitForSelector('#v-question:not([hidden])');
  check('tablets show the minutes left', /⏱ [12]:\d\d/.test(await kids[0].page.textContent('#qnum')));
  check('teacher page shows the minutes left', /left · Question 1/.test(await host.page.textContent('#status')));
  await shot(screen.page, '19-screen-timed');
  // Answer through the deck (fast) until questions repeat, then let the clock run out.
  const seenN = [];
  for (let guard = 0; guard < 4000 && app.rooms.get(pin).phase !== 'end'; guard++) {
    const rr = app.rooms.get(pin);
    if (rr.phase === 'question' && !rr.paused) {
      if (seenN[seenN.length - 1] !== rr.qi) seenN.push(rr.qi);
      if (seenN.length === 13) rr.gameLeft = 1500;           // jump to the end of the 2 minutes
      for (const p of rr.players.values()) if (!rr.answers.has(p.id)) rr.answer(p.id, rr.qi, rr.round.correct);
    }
    if (rr.phase === 'reveal') rr.next();
    await sleep(60);
  }
  const tr = app.rooms.get(pin);
  check('timed game: questions repeated, then the time ran out and the team won', seenN.length > 10 && tr.result === 'won');
  await screen.page.waitForSelector('#end.won:not([hidden])');
  check('screen: "The team survived 2 minutes"', (await screen.page.textContent('#end-sub')).includes('survived 2 minutes'));
  await shot(screen.page, '20-screen-timed-win');
} catch (e) {
  failed++;
  console.log('  ✘', e.message);
} finally {
  check('no errors in any page', errors.length === 0, '\n     ' + errors.slice(0, 10).join('\n     '));
  await browser.close();
  await app.close();
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
