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
  await host.page.waitForSelector('#mg-settings .seg[data-key="levelMinutes"]');
  check('the teacher can pick Robot Race', true);
  check('"Game length" is hidden for the race (levels set the length)', await host.page.locator('#len-settings').isHidden());
  await host.page.click('#mg-settings .seg[data-key="levelMinutes"] button:has-text("1")');
  await host.page.click('#mg-settings .seg[data-key="levels"] button:has-text("3")');
  await host.page.click('#mg-settings .seg[data-key="laserShots"] button:has-text("2")');
  await host.page.click('#mg-settings .seg[data-key="robotSpeed"] button:has-text("Easy")');
  await host.page.click('#mg-settings .seg[data-key="hearts"] button:has-text("5")');
  await sleep(200);
  const room = app.rooms.get(pin);
  check('race settings reach the server', room.settings.minigame === 'robot-race' && room.settings.mg.levelMinutes === 1 && room.settings.mg.levels === 3 && room.settings.mg.laserShots === 2);
  room.settings.mg.levelMinutes = 0.4;      // the test: 24-second levels instead of 1 minute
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
  check('the projector shows the track, no question', await screen.page.locator('#qpanel').isHidden() && /Level 1 \/ 3/.test(await screen.page.textContent('#qcount')));
  await shot(screen.page, 'r02-screen-track');
  await shot(kids[0].page, 'r03-tablet-question');

  console.log('Race');
  const shotsSeen = [];
  let sawFinal = false, capsShot = false;
  let laserLost = 0, helped = false, boostCard = false, speedTried = false, laser = false, level2Time = null, level1Time = player('Cat').qTime / player('Cat').q.time;   // share of the question's own time
  for (let guard = 0; guard < 2500 && room.phase !== 'end'; guard++) {
    if (room.phase === 'race' && !room.paused) {
      for (const k of kids) {
        const p = player(k.name);
        if (!p.q || p.fb) continue;
        const visible = await k.page.locator('#v-question:not([hidden]) #answers .ans').count();
        if (!visible || (await k.page.locator('#answers.locked').count())) continue;
        // Cat answers right (gets boosts), Panda right, Dog wrong on every 2nd question.
        const right = p.q.correct;
        const choice = k.name === 'Dog' && p.answered % 2 === 0 ? (right + 1) % p.q.options.length : right;
        await k.page.locator('#answers .ans').nth(choice).click().catch(() => {});
      }
      // The boost card fills the screen: Cat helps the friend closest to the robot, the others use it.
      for (const k of kids) {
        if (!(await k.page.locator('#v-boost:not([hidden])').count())) continue;
        if (k.name === 'Cat' && !helped) {
          boostCard = !(await k.page.locator('#v-boost .give').isHidden()) && /Help /.test(await k.page.textContent('#boost-friend-name'));
          await shot(k.page, 'r04-tablet-boost');
          await k.page.click('#v-boost .give', { timeout: 2000 });
          await waitFor(() => player('Cat').helped === 1, 4000, 'help');
          helped = true;
          await sleep(500);
          await shot(screen.page, 'r05-screen-help');
        } else await k.page.click('#v-boost .use', { timeout: 800 }).catch(() => {});
      }
      // The teacher makes the robot faster, then slower again.
      if (!speedTried && room.level === 1) {
        await host.page.click('#faster');
        await waitFor(() => room.settings.mg.robotSpeed === 'normal', 3000, 'faster');
        await host.page.click('#slower');
        await waitFor(() => room.settings.mg.robotSpeed === 'easy', 3000, 'slower');
        speedTried = true;
      }
      if (room.level === 2 && level2Time === null && player('Cat').q) level2Time = player('Cat').qTime / player('Cat').q.time;
    }
    if (room.phase === 'event' && room.event.stage === 'active') {
      laser = true;
      const rm = room.mg._debug.room;
      const tag = `${rm.pattern}-${rm.shot}`;
      if (!shotsSeen.includes(tag)) shotsSeen.push(tag);
      if (room.event.final) sawFinal = true;
      // Each child picks the nearest zone that still has space (like a class sharing out).
      const snap0 = room.mg.snapshot();
      const used = snap0.zones.map(() => 0), goal = new Map();
      for (const k of kids) {
        const me = snap0.kids.find(x => x.name === k.name);
        const order = snap0.zones.map((z, i) => i).sort((a, b) => Math.hypot(snap0.zones[a].x - me.x, snap0.zones[a].y - me.y) - Math.hypot(snap0.zones[b].x - me.x, snap0.zones[b].y - me.y));
        const i = order.find(j => !snap0.zones[j].cap || used[j] < snap0.zones[j].cap);
        const z = snap0.zones[i], a = used[i] * 2.1, d = used[i] ? Math.min(z.r * 0.4, 34) : 0;
        used[i]++;
        goal.set(k.name, { x: z.x + Math.cos(a) * d, y: z.y + Math.sin(a) * d });
      }
      if (snap0.zones.some(z => z.cap) && !capsShot) { capsShot = true; await sleep(300); await shot(screen.page, 'r11-screen-room-spaces-warn'); }
      const heartsBefore = room.mg.status().hearts;
      const until = Date.now() + 12000;
      while (Date.now() < until && room.event?.stage === 'active') {
        const snap = room.mg.snapshot();
        for (const k of kids) {
          const me = snap.kids.find(x => x.name === k.name);
          const target = goal.get(k.name);
          const dx = target.x - me.x, dy = target.y - me.y;
          for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) await k.page.keyboard.up(key);
          if (Math.hypot(dx, dy) > 20) {
            if (Math.abs(dx) > 15) await k.page.keyboard.down(dx > 0 ? 'ArrowRight' : 'ArrowLeft');
            if (Math.abs(dy) > 15) await k.page.keyboard.down(dy > 0 ? 'ArrowDown' : 'ArrowUp');
          }
        }
        await sleep(150);
      }
      for (const k of kids) for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) await k.page.keyboard.up(key);
      await shot(screen.page, rm.pattern === 'big' ? 'r06-screen-laser-room' : `r06-screen-laser-${rm.pattern}`);
      if (rm.pattern === 'spaces') await shot(kids[0].page, 'r12-tablet-room-spaces');
      await waitFor(() => room.event?.stage !== 'active', 15000, 'shot fired');
      await sleep(300);
      laserLost += heartsBefore - room.mg.status().hearts;
      if (rm.pattern === 'spaces') await shot(screen.page, 'r13-screen-room-fired');
    }
    if (room.phase === 'levelup') { await kids[1].page.waitForSelector('#v-level:not([hidden])'); await shot(screen.page, 'r07-screen-levelup'); await shot(kids[1].page, 'r08-tablet-levelup'); await waitFor(() => room.phase !== 'levelup', 8000, 'levelup'); }
    await sleep(80);
  }
  console.log('     Cat:', JSON.stringify({ a: player('Cat').answered, c: player('Cat').correct, b: player('Cat').boosts, h: player('Cat').helped }));
  check('taps on the tablets count (Cat answered everything right)', player('Cat').correct === player('Cat').answered && player('Cat').answered >= 10);
  check('the boost card fills the tablet and names the friend to help', boostCard);
  check('a tablet shared a boost with a friend ("Help a friend")', helped);
  check('the teacher changed the robot speed during the race (🐇 then 🐢)', speedTried);
  check('the laser came between level 1 and 2', laser);
  check('Laser Room: 2 shots each, harder each level (big → small zones → zones with spaces)', shotsSeen.join() === 'big-1,big-2,zones-1,zones-2,spaces-1,spaces-2', shotsSeen.join());
  check('after the last level came the FINAL LASER', sawFinal);
  check('children who share out the zones keep all their hearts in the Laser Room', laserLost === 0, `${laserLost} lost in the laser, ${room.mg.status().hearts} left`);
  check('level 2 gave less time per question (85 %)', level1Time === 1 && level2Time !== null && level2Time < 0.95, `${level1Time} → ${level2Time}`);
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
