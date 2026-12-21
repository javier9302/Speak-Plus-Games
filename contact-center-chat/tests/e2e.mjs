// Full class in real browser windows (Chromium + Playwright): node tests/e2e.mjs [screenshot folder]
//
//   - teacher dashboard: log in, create two rooms
//   - room 1: an agent phone and a customer phone; a third phone finds both roles taken
//   - room 2: an agent phone, and the teacher is the customer
//   - typing indicator, projector window, reload a phone, Wi-Fi drop with a message typed offline
//   - export one room, export all (zip), end a room: files in exports/
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
// Playwright is not a dependency of the app (the class doesn't need it): install it once to run this test.
const { chromium, devices } = createRequire(import.meta.url)('playwright');
import { startServer, loadConfig } from '../server/index.js';

const shots = process.argv[2] || null;
if (shots) fs.mkdirSync(shots, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-chat-'));
const config = loadConfig();
const app = await startServer({ config, port: 0, quiet: true, dataDir: path.join(tmp, 'data'), exportsDir: path.join(tmp, 'exports') });
const base = `http://localhost:${app.port}`;
const browser = await chromium.launch();
let step = 0;
const ok = (text) => console.log(`  ✓ ${++step}. ${text}`);
const shot = async (page, name) => shots && page.screenshot({ path: path.join(shots, `${name}.png`) });

try {
  // ---------- Teacher ----------
  const teacherCtx = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: shots ? 2 : 1, acceptDownloads: true });
  const teacher = await teacherCtx.newPage();
  await teacher.goto(`${base}/teacher`);
  await teacher.fill('#password', 'wrong');
  await teacher.click('#login-form button');
  await teacher.waitForSelector('#login-error:not([hidden])');
  await teacher.fill('#password', config.teacherPassword);
  await teacher.click('#login-form button');
  await teacher.waitForSelector('#dash:not([hidden])');
  ok('teacher logs in (wrong password refused)');

  async function createRoom(name, scenarioTitle) {
    await teacher.click('#new-room');
    await teacher.fill('#nr-name', name);
    await teacher.selectOption('#nr-scenario', { label: scenarioTitle });
    await teacher.click('#new-form button[type=submit]');
    const tile = teacher.locator('.tile', { hasText: name });
    await tile.waitFor();
    return (await tile.locator('.tile-title .pin').textContent()).trim();
  }
  const pin1 = await createRoom('Line 1', 'Late delivery · Easy');
  const pin2 = await createRoom('Line 2', 'Wrong item received · Easy');
  assert.match(pin1, /^\d{4}$/);
  assert.notEqual(pin1, pin2);
  await teacher.waitForSelector('.tile .pill.waiting');
  ok(`two rooms created: Line 1 (PIN ${pin1}), Line 2 (PIN ${pin2}), status "waiting"`);

  // ---------- Phones ----------
  const phone = async () => (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
  async function join(page, name, pin, role) {
    await page.goto(base);
    await page.fill('#name', name);
    await page.fill('#pin', pin);
    await page.click('#join-btn');
    await page.waitForSelector('#s-role:not([hidden])');
    if (role) {
      await page.click(`.role-btn[data-role="${role}"]`);
      await page.waitForSelector('#s-chat:not([hidden])');
    }
  }

  const bad = await phone();
  await bad.goto(base);
  await bad.fill('#name', 'Test');
  await bad.fill('#pin', pin1 === '9999' ? '9998' : '9999');
  await bad.click('#join-btn');
  await bad.waitForSelector('#join-error:not([hidden])');
  ok('a wrong PIN shows a clear error');

  const agent = await phone();
  await join(agent, 'Ken', pin1, 'agent');
  assert.equal(await agent.textContent('#you-role'), 'AGENT');
  const customer = await phone();
  await join(customer, 'Aya', pin1);
  await shot(customer, '03-phone-choose-role');
  assert.equal(await customer.isDisabled('.role-btn[data-role="agent"]'), true);
  assert.match(await customer.textContent('.role-btn[data-role="agent"] .r-taken'), /Taken by Ken/);
  await customer.click('.role-btn[data-role="customer"]');
  await customer.waitForSelector('#s-chat:not([hidden])');
  assert.equal(await customer.textContent('#you-role'), 'CUSTOMER');
  ok('Line 1: Ken is the AGENT, Aya is the CUSTOMER ("Taken by Ken" shown)');

  const third = await phone();
  await join(third, 'Sho', pin1);
  assert.equal(await third.isDisabled('.role-btn[data-role="agent"]'), true);
  assert.equal(await third.isDisabled('.role-btn[data-role="customer"]'), true);
  ok('a third student in Line 1 sees both roles taken');

  // Scenario cards: each side only its own.
  assert.match(await agent.textContent('#card-body'), /QuickBox/);
  assert.doesNotMatch(await agent.textContent('#card-body'), /race this Sunday/);
  assert.match(await customer.textContent('#card-body'), /race this Sunday/);
  assert.doesNotMatch(await customer.textContent('#card-body'), /Useful phrases/i);
  ok('scenario cards: agent sees company info + phrases, customer sees problem + complication');

  // Typing indicator, then messages.
  await customer.fill('#text', 'Hel');
  await customer.dispatchEvent('#text', 'input');
  await agent.waitForSelector('#typing:has-text("Aya (customer) is typing")');
  await teacher.waitForSelector('.tile:has-text("Line 1") .typing:has-text("Aya")');
  ok('"typing…" shows on the other phone and on the teacher tile');

  async function say(page, text) {
    await page.fill('#text', text);
    await page.click('#send');
  }
  await say(agent, 'Thank you for contacting QuickBox. How can I help you today?');
  await say(customer, 'Hello. My shoes are late. My order number is QB-4471.');
  await customer.waitForSelector('#chat .msg:has-text("How can I help")');
  await agent.waitForSelector('#chat .msg:has-text("QB-4471")');
  await agent.waitForFunction(() => !document.querySelector('#typing').textContent.trim());
  await teacher.waitForSelector('.tile:has-text("Line 1") .msg:has-text("QB-4471")');
  await teacher.waitForSelector('.tile:has-text("Line 1") .pill.active');
  ok('messages appear on both phones and live on the teacher tile (status "active")');
  await shot(agent, '02-phone-agent-chat');
  await shot(customer, '02-phone-customer-chat');

  // ---------- Room 2: teacher is the customer ----------
  const agent2 = await phone();
  await join(agent2, 'Mei', pin2, 'agent');
  assert.match(await agent2.textContent('#sub-other'), /your teacher/);
  await teacher.click('.tile:has-text("Line 2") [data-open]');
  await teacher.waitForSelector('#full:not([hidden])');
  assert.match(await teacher.textContent('#f-as'), /You are the CUSTOMER/);
  await teacher.fill('#f-text', 'Hi, I got a red sweater, but I ordered a blue one.');
  await teacher.press('#f-text', 'Enter');
  await agent2.waitForSelector('#chat .msg:has-text("red sweater")');
  assert.match(await agent2.textContent('#chat .msg .who'), /Teacher \(customer\)/);
  await say(agent2, "I'm very sorry about that. Could you tell me your order number?");
  await teacher.waitForSelector('#f-chat .msg:has-text("order number")');
  ok('Line 2: the teacher types as the customer in the full-size view; Mei (agent) replies');
  await shot(teacher, '04-teacher-room-full');
  await teacher.click('#f-close');

  // ---------- Projector ----------
  const projector = await teacherCtx.newPage();
  await projector.goto(`${base}/projector`);
  await projector.waitForSelector('#join-view:not([hidden]) .qr');
  ok('projector window shows the join QR code when no room is chosen');
  await shot(projector, '06-projector-join-qr');
  await teacher.selectOption('#proj-select', { label: `Line 2 (${pin2})` });
  await projector.waitForSelector('#room-view:not([hidden])');
  assert.equal(await projector.textContent('#p-name'), 'Line 2');
  await projector.waitForSelector('#p-chat .msg:has-text("red sweater")');
  await teacher.click('.tile:has-text("Line 1") [data-project]');
  await projector.waitForFunction(() => document.querySelector('#p-name').textContent === 'Line 1');
  await say(customer, 'I need the shoes for a race this Sunday!');
  await projector.waitForSelector('#p-chat .msg:has-text("race this Sunday")');
  ok('projector switches rooms from the dashboard and follows the chat live');
  await shot(projector, '05-projector-room');

  // ---------- Reconnect ----------
  await agent.reload();
  await agent.waitForSelector('#s-chat:not([hidden])');
  assert.equal(await agent.textContent('#you-role'), 'AGENT');
  assert.equal(await agent.locator('#chat .msg').count(), 3);
  ok('after refreshing the page, the agent phone is back in Line 1 as AGENT with the full history');

  // Wi-Fi drop: the phone goes offline, the connection breaks, the student types anyway.
  const ctx = customer.context();
  await ctx.setOffline(true);
  for (const s of await app.io.fetchSockets()) {
    const st = app.classroom.students.get(s.data.studentId);
    if (st?.name === 'Aya') s.conn.close(); // like a broken Wi-Fi connection
  }
  await customer.waitForSelector('#conn:not([hidden])');
  await say(customer, 'Are you still there?');
  await customer.waitForSelector('#chat .msg.pending:has-text("still there")');
  await ctx.setOffline(false);
  await agent.waitForSelector('#chat .msg:has-text("still there")', { timeout: 20000 });
  await customer.waitForSelector('#chat .msg:not(.pending):has-text("still there")');
  await customer.waitForSelector('#conn[hidden]', { state: 'attached' });
  assert.equal(await agent.locator('#chat .msg:has-text("still there")').count(), 1);
  ok('Wi-Fi drop: "Reconnecting…" shows, the message typed offline is sent once after reconnecting');

  // ---------- Teacher controls ----------
  await teacher.click('.tile:has-text("Line 1") [data-open]');
  await teacher.waitForSelector('#f-players .player:has-text("Sho")');
  await teacher.selectOption('#f-players .player:has-text("Sho") select', 'customer');
  await third.waitForSelector('#s-chat:not([hidden])');
  assert.equal(await third.textContent('#you-role'), 'CUSTOMER');
  await customer.waitForSelector('#s-role:not([hidden])');
  ok('teacher makes Sho the customer: Sho gets the chat, Aya goes back to "choose a role"');
  await teacher.click('#f-players .player:has-text("Aya") [data-remove]');
  await teacher.click('.modal [data-a="yes"]');
  await customer.waitForSelector('#s-join:not([hidden]) #join-notice:has-text("took you out")');
  ok('teacher removes Aya: her phone goes back to the join screen with a message');
  await teacher.click('#f-close');

  // Idle status: pretend the last message was 3 minutes ago.
  for (const r of app.classroom.rooms.values()) if (r.name === 'Line 2') r.messages.forEach((m) => (m.ts -= 3 * 60 * 1000));
  await teacher.click('.tile:has-text("Line 2") [data-project]'); // any action re-sends the state
  await teacher.waitForSelector('.tile.idle:has-text("Line 2") .pill.idle', { timeout: 8000 });
  ok('a room with no messages for 2+ minutes is highlighted as "Idle"');
  await shot(teacher, '01-teacher-dashboard');

  // ---------- Exports ----------
  const exportsDir = path.join(tmp, 'exports');
  const [dl] = await Promise.all([teacher.waitForEvent('download'), teacher.click('.tile:has-text("Line 1") a:has-text("Export")')]);
  const html = fs.readFileSync(await dl.path(), 'utf8');
  for (const s of ['Speak Plus', 'Line 1', 'Late delivery', 'Ken', 'Sho', 'QB-4471', 'still there']) assert.ok(html.includes(s), `transcript has ${s}`);
  for (const b of html.match(/background(-color)?\s*:[^;"}]*/g) || []) assert.match(b, /:\s*none/);
  assert.match(dl.suggestedFilename(), /^\d{4}-\d{2}-\d{2}_Line-1_PIN\d{4}\.html$/);
  ok(`export one room: ${dl.suggestedFilename()} (no filled backgrounds)`);
  if (shots) {
    const pdfPage = await teacherCtx.newPage();
    await pdfPage.setContent(html);
    await pdfPage.screenshot({ path: path.join(shots, '07-transcript.png'), fullPage: true });
    await pdfPage.pdf({ path: path.join(shots, '07-transcript.pdf'), format: 'A4' });
    await pdfPage.close();
  }

  const [zipDl] = await Promise.all([teacher.waitForEvent('download'), teacher.click('#export-all')]);
  const zip = fs.readFileSync(await zipDl.path());
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  assert.ok(zip.includes(Buffer.from('Line-2_PIN')));
  ok(`export all: ${zipDl.suggestedFilename()}`);

  // End a room: phones go back to the join screen, the chat is saved.
  await teacher.click('.tile:has-text("Line 2") [data-open]');
  await teacher.click('#f-end');
  await teacher.click('.modal [data-a="yes"]');
  await agent2.waitForSelector('#join-notice:has-text("ended this room")');
  await teacher.waitForFunction(() => !document.querySelector('.tile h2') || ![...document.querySelectorAll('.tile h2')].some((h) => h.textContent === 'Line 2'));
  const files = fs.readdirSync(exportsDir);
  assert.ok(files.some((f) => /_Line-1_PIN\d{4}\.html$/.test(f)));
  assert.ok(files.some((f) => /_Line-2_PIN\d{4}\.html$/.test(f)));
  assert.ok(files.some((f) => /_all-rooms\.zip$/.test(f)));
  ok(`end room: Mei's phone shows "ended"; exports/ has ${files.join(', ')}`);

  // Reset keeps the PIN.
  await teacher.click('.tile:has-text("Line 1") [data-open]');
  await teacher.click('#f-reset');
  await teacher.click('.modal [data-a="yes"]');
  await agent.waitForSelector('#chat .chat-empty');
  assert.equal((await teacher.textContent('#f-pin')).trim(), pin1);
  ok('reset chat: messages cleared on the phones, same PIN, same students');

  console.log(`\nAll ${step} browser checks passed.`);
} catch (err) {
  console.error('\n✗ FAILED:', err.message);
  process.exitCode = 1;
} finally {
  await browser.close();
  await app.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
