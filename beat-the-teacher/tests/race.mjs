// Robot Race in a real browser: /host picks Robot Race, /screen shows the track,
// 3 tablets answer their OWN questions at their own pace, a boost is shared with
// a friend, the laser comes between levels, level 2 has less time, the team wins.
// Run: node tests/race.mjs        (needs Playwright + Chromium)
// Optional: SHOTS=dir node tests/race.mjs → screenshots.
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
const errors = [];
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };

const app = await createServer({ port: 0, publicUrl: '', quiet: true });
const base = `http://127.0.0.1:${app.port}`;
const browser = await chromium.launch();
async function open(url, viewport, name) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${name}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|net::ERR/.test(m.text())) errors.push(`${name} console: ${m.text()}`); });
  await page.goto(base + url);
  return { ctx, page };
}
const waitFor = async (fn, ms, what) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return; await sleep(100); } throw new Error('timeout: ' + what); };

try {
  console.log('Setup');
  const host = await open('/host', { width: 1280, height: 1000 }, 'host');
  await host.page.waitForFunction(() => /^\d{4}$/.test(document.querySelector('#pin').textContent));
  const pin = await host.page.textContent('#pin');
  await host.page.click('#sample');
  await host.page.waitForFunction(() => document.querySelector('#report').textContent.includes('Ready'));
  await host.page.click('#load');
  await host.page.waitForSelector('#loaded:not([hidden])', { timeout: 20000 });
  await host.page.click('#mg-pick input[value="robot-race"]');
  await host.page.waitForSelector('#mg-settings .seg[data-key="perLevel"]');
  check('the teacher can pick Robot Race', true);
  check('"Game length" is hidden for the race (levels set the length)', await host.page.locator('#len-settings').isHidden());
  await host.page.click('#mg-settings .seg[data-key="perLevel"] button:has-text("5")');
  await host.page.click('#mg-settings .seg[data-key="levels"] button:has-text("2")');
  await host.page.click('#mg-settings .seg[data-key="robotSpeed"] button:has-text("Easy")');
  await sleep(200);
  const room = app.rooms.get(pin);
  check('race settings reach the server', room.settings.minigame === 'robot-race' && room.settings.mg.perLevel === 5 && room.settings.mg.levels === 2);
  await shot(host.page, 'r01-host-race-settings');

  const screen = await open(`/screen?pin=${pin}`, { width: 1600, height: 900 }, 'screen');
  await screen.page.click('#gate-btn');
  const kids = [];
  for (const [i, a] of ['cat', 'panda', 'dog'].entries()) {
    const k = await open(`/play?pin=${pin}`, i === 1 ? { width: 1180, height: 820 } : { width: 820, height: 1180 }, a);
    await k.page.click(`.av-btn[data-id="${a}"]`);
    await k.page.click('#join-btn');
    await k.page.waitForSelector('#v-wait:not([hidden])');
    kids.push({ ...k, name: { cat: 'Cat', panda: 'Panda', dog: 'Dog' }[a] });
  }
  await host.page.click('#start');
  await waitFor(() => room.phase === 'race', 20000, 'race start');
  check('level 1 starts after 3-2-1', room.level === 1);
  for (const k of kids) await k.page.waitForSelector('#v-question:not([hidden]) .ans');
  const player = name => [...room.players.values()].find(p => p.name === name);
  const qs = kids.map(k => player(k.name).q.n);
  check('the tablets show questions (each child has their own deck)', new Set(kids.map(k => player(k.name).deck.map(r => r.n).join())).size > 1, qs.join());
  await sleep(1200);
  check('the projector shows the track, no question', await screen.page.locator('#qpanel').isHidden() && /Level 1 \/ 2/.test(await screen.page.textContent('#qcount')));
  await shot(screen.page, 'r02-screen-track');
  await shot(kids[0].page, 'r03-tablet-question');

  console.log('Race');
  let helped = false, laser = false, level2Time = null, level1Time = player('Cat').qTime;
  for (let guard = 0; guard < 2500 && room.phase !== 'end'; guard++) {
    if (room.phase === 'race' && !room.paused) {
      for (const k of kids) {
        const p = player(k.name);
        if (!p.q || p.fb || p.done) continue;
        const visible = await k.page.locator('#v-question:not([hidden]) #answers .ans').count();
        if (!visible || (await k.page.locator('#answers.locked').count())) continue;
        // Cat answers right (gets boosts), Panda right, Dog wrong on every 2nd question.
        const right = p.q.correct;
        const choice = k.name === 'Dog' && p.answered % 2 === 0 ? (right + 1) % p.q.options.length : right;
        await k.page.locator('#answers .ans').nth(choice).click().catch(() => {});
      }
      // Cat shares a boost with the friend closest to the robot.
      if (!helped && player('Cat').boosts > 0) {
        const btn = kids[0].page.locator('#boostbar:not([hidden]) .give, #boostbar-done:not([hidden]) .give').first();
        if (await btn.count()) {
          await shot(kids[0].page, 'r04-tablet-boost');
          await btn.click();
          await waitFor(() => player('Cat').helped === 1, 4000, 'help');
          helped = true;
          await sleep(500);
          await shot(screen.page, 'r05-screen-help');
        }
      }
      if (room.level === 2 && level2Time === null) level2Time = player('Cat').qTime;
    }
    if (room.phase === 'event' && room.event.stage === 'active') {
      laser = true;
      const until = Date.now() + 7000;
      while (Date.now() < until && room.event?.stage === 'active') {
        const snap = room.mg.snapshot();
        for (const k of kids) {
          const me = snap.kids.find(x => x.name === k.name);
          const dx = snap.zone.x - me.x, dy = snap.zone.y - me.y;
          for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) await k.page.keyboard.up(key);
          if (Math.hypot(dx, dy) > 20) {
            if (Math.abs(dx) > 15) await k.page.keyboard.down(dx > 0 ? 'ArrowRight' : 'ArrowLeft');
            if (Math.abs(dy) > 15) await k.page.keyboard.down(dy > 0 ? 'ArrowDown' : 'ArrowUp');
          }
        }
        await sleep(150);
      }
      for (const k of kids) for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) await k.page.keyboard.up(key);
      await shot(screen.page, 'r06-screen-laser');
    }
    if (room.phase === 'levelup') { await kids[1].page.waitForSelector('#v-level:not([hidden])'); await shot(screen.page, 'r07-screen-levelup'); await shot(kids[1].page, 'r08-tablet-levelup'); await waitFor(() => room.phase !== 'levelup', 8000, 'levelup'); }
    if (room.phase === 'race' && player('Panda').done && !player('Dog').done) {
      if (await kids[1].page.locator('#v-done:not([hidden])').count()) await shot(kids[1].page, 'r09-tablet-done');
    }
    await sleep(80);
  }
  console.log('     Cat:', JSON.stringify({ a: player('Cat').answered, c: player('Cat').correct, b: player('Cat').boosts, h: player('Cat').helped }));
  check('taps on the tablets count (Cat answered everything right)', player('Cat').correct === player('Cat').answered && player('Cat').answered >= 10);
  check('a tablet shared a boost with a friend ("Help a friend")', helped);
  check('the laser came between level 1 and 2', laser);
  check('level 2 gave less time per question', level2Time !== null && level2Time < level1Time, `${level1Time} → ${level2Time}`);
  check('after the last level the team wins', room.result === 'won', room.result);
  await screen.page.waitForSelector('#end.won:not([hidden])');
  await kids[2].page.waitForSelector('#v-end:not([hidden])');
  check('screen and tablets: "You beat the teacher!"', (await kids[2].page.textContent('#end-title')) === 'You beat the teacher!');
  await sleep(500);
  await shot(screen.page, 'r10-screen-win');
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
