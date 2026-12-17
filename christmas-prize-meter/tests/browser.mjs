// Full run in Chromium with both windows open.
// Usage: node tests/browser.mjs [screenshotDir]
// Needs Playwright (preinstalled in many setups, or: npm i -D playwright).
import { createRequire } from 'module';
import { execSync } from 'child_process';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

let chromium;
try { ({ chromium } = await import('playwright')); } catch {
  const g = execSync('npm root -g').toString().trim();   // fall back to a global install
  ({ chromium } = createRequire(path.join(g, 'x.js'))('playwright'));
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = process.argv[2] || null;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise(r => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;

let failed = 0, passed = 0;
const ok = (c, m) => { if (c) passed++; else { failed++; console.error('✗ ' + m); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const errors = [];
const control = await ctx.newPage();
const display = await ctx.newPage();
await display.setViewportSize({ width: 1600, height: 900 });
for (const p of [control, display]) {
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/logo\.png|404/.test(m.text())) errors.push(m.text()); });
}
await control.goto(base + '/control.html');
await display.goto(base + '/index.html');
await display.click('#soundGate');
await sleep(1200);

const S = () => control.evaluate(() => window.__control.getState());
const D = () => display.evaluate(() => window.__display.getState());
const text = (p, sel) => p.locator(sel).innerText();
const shot = async (p, name) => { if (shots) await p.screenshot({ path: path.join(shots, name + '.png') }); };
const key = async (p, k) => { await p.keyboard.press(k); await sleep(120); };

ok((await text(control, '#link')).includes('Display connected'), 'panel sees display');
ok(await display.locator('#logoText').isVisible(), 'logo slot falls back to school name');
await shot(display, '01-display-idle');

// Start session + stage 1
await key(control, 'n');
ok((await S()).phase === 'opening', 'opening');
await key(control, 'n');
let s = await S();
ok(s.phase === 'stage' && s.stage === 0 && s.status === 'running', 'stage 1 running');
ok(await control.locator('.score-btn').count() === 2, 'stage 1 shows 2 buttons');

await key(control, '1'); await key(control, '2');
await sleep(400);
ok((await D()).points === 20, 'display shows 20 after +15 +5');
ok((await text(display, '#ticker')).includes('Craft finished'), 'ticker shows last action');
// keys pressed on the display window are forwarded
await key(display, '2'); await sleep(400);
ok((await S()).points === 25, 'key in display window forwarded to panel');

// Demo mode drain
await control.click('#demoBtn');
await sleep(3400);
s = await S();
ok(s.points === 24, 'demo drain −1 after ~3 s (got ' + s.points + ')');
await shot(display, '02-display-stage1');
await shot(control, '03-control-stage1');

// Pause
await key(control, 'Space');
ok((await S()).status === 'paused', 'paused');
await sleep(3500);
ok((await S()).points === 24, 'no drain while paused');
ok(await display.locator('#pausedTag').isVisible(), 'display shows PAUSED');
await key(control, 'Space');

// Penalty + undo
await key(control, '9'); await sleep(300);
ok((await S()).points === 14, 'rule breaker −10');
ok(await display.locator('#penaltyPop').isVisible(), 'penalty pop on display');
await shot(display, '04-display-penalty');
await key(control, 'u'); await sleep(200);
ok((await S()).points === 24, 'undo penalty');
// floor
await key(control, '0'); await key(control, '0');
ok((await S()).points === 0, 'stage floor 0');
await key(control, 'u'); await key(control, 'u');

// custom amount
await control.fill('#customInput', '7'); await control.press('#customInput', 'Enter');
ok((await S()).points === 31 || (await S()).points === 30, 'custom +7');

// Clear stage 1
for (let i = 0; i < 6; i++) await key(control, '1');
s = await S();
ok(s.status === 'cleared' && s.points === 100, 'stage 1 cleared');
await sleep(2600);
ok(await display.locator('#ovClear').isVisible(), 'STAGE CLEAR overlay');
ok(await display.locator('#reward.show').isVisible(), 'gift opened, reward shown');
ok((await text(display, '#reward')).includes('Knock Dollars'), 'reward text');
await shot(display, '05-display-stage-clear');
await key(control, '1');
ok((await S()).points === 100, 'buttons locked after clear');
await sleep(3200);
ok((await S()).points === 100, 'no drain after clear');
ok((await control.locator('#nextBtn').innerText()).includes('Start Stage 2'), 'next stage button waits for teacher');
await key(control, 'h'); await sleep(300);
ok(!(await display.locator('#ovClear').isVisible()), 'overlay hidden');
ok((await text(display, '#instruction')).includes('coming soon'), 'display says next stage locked');
ok((await S()).stage === 0, 'still stage 1 until N');

// Stage 2
await key(control, 'n');
s = await S();
ok(s.stage === 1 && s.status === 'running', 'stage 2 running');
ok(await control.locator('.station').count() === 5, '5 station cards');
await key(control, '0');
ok((await S()).points === 0, 'checkpoint floor in stage 2');
const exp = [['1', 5], ['q', -2], ['2', 10], ['w', -3], ['3', 10], ['e', -3], ['4', 20], ['r', 0], ['5', 10], ['6', 5], ['7', 3], ['y', -5]];
await control.fill('#customInput', '30'); await control.press('#customInput', 'Enter');
for (const [k, v] of exp) {
  const before = (await S()).points;
  await key(control, k);
  const after = (await S()).points;
  ok(after - before === v, `station key ${k} = ${v} (got ${after - before})`);
}
await sleep(300);
ok((await text(display, '#ticker')).includes('Hanging Cups'), 'ticker shows station name');
// steal + cooldown
let before = (await S()).points;
await key(control, 'z');
ok((await S()).points === before - 3, 'steal −3');
await key(control, 'z');
ok((await S()).points === before - 3, 'steal blocked during cooldown');
ok(await control.locator('[data-act="steal:cotton"]').isDisabled(), 'steal button disabled');
ok(/⏳ \d+s/.test(await text(control, '[data-cd="cotton"]')), 'cooldown shown on button');
await shot(control, '06-control-stations');
await shot(display, '07-display-stations');
await sleep(6300);   // 60 s at ×10
ok((await text(control, '[data-cd="cotton"]')).includes('ready'), 'cooldown over');
// Santa's Password timer
await key(control, 't');
ok((await S()).timers.password.running, 'password timer running');
await control.evaluate(() => { window.__control.getState().timers.password.left = 1500; });
await sleep(800);
ok((await text(control, '[data-timer="password"]')).includes("TIME'S UP"), 'timer ended in panel');
ok(await control.locator('[data-timer="password"].done').count() === 1, 'timer card flashes');
await key(control, 'Shift+T');
ok((await S()).timers.password.left === 360000, 'shift+T resets timer');

// Refresh both windows mid-stage
const pts = (await S()).points;
await control.reload(); await display.reload(); await sleep(1500);
s = await S();
ok(s.stage === 1 && Math.abs(s.points - pts) <= 1 && s.log.length > 10, 'state restored after refresh');
ok((await D()).stage === 1, 'display restored');

// Clear stage 2, go to 3
await control.fill('#customInput', '100'); await control.press('#customInput', 'Enter');
ok((await S()).status === 'cleared', 'stage 2 cleared');
await key(control, 'n');
ok((await S()).stage === 2, 'stage 3');
for (let i = 0; i < 10; i++) await key(control, '1');
s = await S();
ok(s.status === 'cleared' && s.overlay.type === 'final', 'stage 3 final clear');
await sleep(2600);
await shot(display, '08-display-final-clear');
await key(control, 'h');
await key(control, '1'); await key(control, '1');
await sleep(400);
ok(await display.evaluate(() => document.body.classList.contains('golden')), 'golden bonus look');
ok(await display.locator('#bonusPop').isVisible(), 'bonus gift pop');
await sleep(3300);
await shot(display, '09-display-bonus');
for (let i = 0; i < 5; i++) await key(control, '1');
ok((await S()).points === 130, 'bonus capped at 130');
await key(control, '0');
ok((await S()).points === 110, 'penalty in bonus');
await shot(control, '10-control-bonus');
await key(control, 'n'); await sleep(500);
ok((await S()).phase === 'closing', 'closing');
ok(await display.locator('#ovClosing').isVisible(), 'closing screen');
await shot(display, '11-display-closing');

// Reset all with confirmation
await control.click('#resetAll');
ok(await control.locator('#modal').isVisible(), 'reset asks first');
await control.click('#modalYes'); await sleep(300);
ok((await S()).phase === 'idle', 'reset all');

ok(errors.length === 0, 'no page errors: ' + errors.join(' | '));
console.log(`${passed} passed, ${failed} failed`);
await browser.close(); server.close();
process.exit(failed ? 1 : 0);
