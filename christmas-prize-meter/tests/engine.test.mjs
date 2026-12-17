// Rules test: node tests/engine.test.mjs
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const cfg = require('../config.js');
const E = require('../js/engine.js');

let failed = 0, passed = 0;
function ok(cond, msg) { if (cond) passed++; else { failed++; console.error('✗ ' + msg); } }
function eq(a, b, msg) { ok(a === b, msg + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')'); }

let now = 1_000_000;
function run(s, ms, step = 250) { const fx = []; for (let t = 0; t < ms; t += step) { now += step; fx.push(...E.tick(cfg, s, now)); } return fx; }

// ---- config sanity ----
for (const st of cfg.stages) {
  const keys = [];
  (st.buttons || []).forEach(b => keys.push(b.key));
  (st.stations || []).forEach(x => { x.buttons.forEach(b => keys.push(b.key)); if (x.stealKey) keys.push(x.stealKey); if (x.timer?.key) keys.push(x.timer.key); });
  cfg.penalties.forEach(p => keys.push(p.key));
  const dup = keys.filter((k, i) => keys.indexOf(k) !== i);
  eq(dup.length, 0, `stage ${st.id}: no duplicate keys ${dup}`);
  const reserved = keys.filter(k => 'fmuhnip '.includes(k));
  eq(reserved.length, 0, `stage ${st.id}: no reserved keys ${reserved}`);
}
const planned = cfg.schedule.opening.planned + cfg.stages.reduce((a, s) => a + s.planned, 0) + cfg.schedule.closing.planned;
eq(planned, 105, 'planned session is 105 min');

// ---- flow ----
let s = E.newState(cfg);
E.tick(cfg, s, now);
eq(E.canScore(cfg, s), false, 'cannot score before start');
eq(E.pressButton(cfg, s, 0, now).length, 0, 'button ignored before start');
E.startSession(cfg, s); eq(s.phase, 'opening', 'opening');
run(s, 60_000);
eq(Math.round(s.phaseTime.opening / 1000), 60, 'opening timer counts');
E.startNext(cfg, s); eq(s.phase, 'stage', 'stage 1 started'); eq(s.status, 'running', 'running');

// Stage 1 buttons
E.pressButton(cfg, s, 0, now); eq(s.points, 15, 'craft +15');
E.pressButton(cfg, s, 1, now); eq(s.points, 20, 'teamwork +5');

// drain 1 per 30 s
run(s, 30_000); eq(s.points, 19, 'drain −1 after 30 s');
E.togglePause(cfg, s); eq(s.status, 'paused', 'paused');
run(s, 120_000); eq(s.points, 19, 'no drain while paused');
E.pressButton(cfg, s, 1, now); eq(s.points, 24, 'can still score while paused');
E.togglePause(cfg, s); eq(s.status, 'running', 'resumed');

// Floor at 0
E.penalty(cfg, s, 'cheat', now); eq(s.points, 4, 'cheat −20');
const fx = E.penalty(cfg, s, 'rule', now); eq(s.points, 0, 'rule −10 floors at 0'); eq(fx[0].kind, 'penalty', 'penalty fx');
eq(s.log[s.log.length - 1].applied, -4, 'applied delta recorded');
E.undo(cfg, s, now); eq(s.points, 4, 'undo restores applied delta');
E.undo(cfg, s, now); eq(s.points, 24, 'undo cheat');
run(s, 60_000); eq(s.points, 22, 'drain continues');

// custom
E.custom(cfg, s, 7, now); eq(s.points, 29, 'custom +7');
E.custom(cfg, s, -4, now); eq(s.points, 25, 'custom −4');

// Clear stage 1
for (let i = 0; i < 6; i++) E.pressButton(cfg, s, 0, now);
eq(s.points, 100, 'clamped at target'); eq(s.status, 'cleared', 'stage 1 cleared');
eq(s.overlay && s.overlay.type, 'clear', 'clear overlay');
const p1 = s.points; run(s, 120_000); eq(s.points, p1, 'no drain after clear');
eq(E.pressButton(cfg, s, 0, now).length, 0, 'buttons locked after clear (not last stage)');
eq(E.penalty(cfg, s, 'cheat', now).length, 0, 'penalty locked after clear');
eq(E.totalPoints(cfg, s), 100, 'total 100');
// undo the clearing action
E.undo(cfg, s, now); eq(s.status, 'running', 'undo un-clears'); ok(s.points < 100, 'points below target after undo');
E.pressButton(cfg, s, 0, now); eq(s.status, 'cleared', 'cleared again');
E.hideOverlay(cfg, s); eq(s.overlay, null, 'overlay hidden');
eq(s.stage, 0, 'next stage stays locked');

// Stage 2
E.startNext(cfg, s); eq(s.stage, 1, 'stage 2'); eq(s.points, 0, 'stage 2 starts at 0');
eq(E.totalPoints(cfg, s), 100, 'checkpoint kept');
E.penalty(cfg, s, 'cheat', now); eq(s.points, 0, 'checkpoint floor: total never below 100'); eq(E.totalPoints(cfg, s), 100, 'total still 100');
const st2 = cfg.stages[1];
const expect = { cotton: [5, -2], pingpong: [10, -3], cuprace: [10, -3], password: [20, 0], hanging: [10, 5, 3, -5] };
for (const x of st2.stations) {
  x.buttons.forEach((b, i) => {
    E.custom(cfg, s, 20, now);
    const before = s.points;
    E.pressStation(cfg, s, x.id, i, now);
    eq(s.points - before, expect[x.id][i], `${x.id} button ${i}`);
    const last = s.log[s.log.length - 1];
    eq(last.stationName, x.name.en, `${x.id} log has station name`);
    eq(s.ticker[s.ticker.length - 1].name, x.name.en, `${x.id} ticker has station name`);
  });
  E.custom(cfg, s, -s.points, now);
}
// steal cooldown
E.custom(cfg, s, 30, now);
let b = s.points; E.steal(cfg, s, 'cotton', now); eq(s.points, b - 3, 'steal −3');
b = s.points; eq(E.steal(cfg, s, 'cotton', now).length, 0, 'steal blocked in cooldown'); eq(s.points, b, 'no points on blocked steal');
E.steal(cfg, s, 'pingpong', now); eq(s.points, b - 3, 'other station steal works');
run(s, 59_000); eq(E.steal(cfg, s, 'cotton', now).length, 0, 'still cooling at 59 s');
run(s, 1_000); ok(E.steal(cfg, s, 'cotton', now).length > 0, 'steal ok after 60 s');
// undo steal resets cooldown
E.undo(cfg, s, now); eq(s.cooldowns.cotton, 0, 'undo steal clears cooldown');
// password timer
eq(s.timers.password.left, 360_000, 'password timer 6 min');
E.timerToggle(cfg, s, 'password'); eq(s.timers.password.running, true, 'timer running');
let tfx = run(s, 359_000); ok(!tfx.some(f => f.kind === 'timerEnd'), 'no end before 6 min');
tfx = run(s, 1_000); ok(tfx.some(f => f.kind === 'timerEnd' && f.station === 'password'), 'timerEnd at 6 min');
eq(s.timers.password.running, false, 'timer stopped');
E.timerToggle(cfg, s, 'password'); eq(s.timers.password.left, 360_000, 'restart refills'); E.timerReset(cfg, s, 'password');
eq(s.timers.password.running, false, 'reset stops');
// clear stage 2
E.custom(cfg, s, 200, now); eq(s.status, 'cleared', 'stage 2 cleared'); eq(E.totalPoints(cfg, s), 200, 'total 200');

// Stage 3 + bonus
E.startNext(cfg, s); eq(s.stage, 2, 'stage 3');
eq(s.drainLeft, 60_000, 'gentle drain 60 s');
E.pressButton(cfg, s, 0, now); run(s, 60_000); eq(s.points, 9, 'drain 1/min');
for (let i = 0; i < 10; i++) E.pressButton(cfg, s, 0, now);
eq(s.points, 109, "109 after clear");
eq(s.status, 'cleared', 'stage 3 cleared'); eq(s.overlay.type, 'final', 'final overlay');
ok(E.canScore(cfg, s), 'can score in bonus zone');
let bfx = E.pressButton(cfg, s, 0, now); ok(bfx.some(f => f.kind === 'bonus'), 'bonus milestone 110');
E.penalty(cfg, s, 'cheat', now); eq(s.points, 100, 'bonus floor at 100');
for (let i = 0; i < 10; i++) E.pressButton(cfg, s, 0, now);
eq(s.points, 130, 'bonus max 130'); eq(s.bonusHit.length, 3, '3 bonus milestones');
run(s, 120_000); eq(s.points, 130, 'no drain in bonus');
E.startNext(cfg, s); eq(s.phase, 'closing', 'closing'); eq(E.totalPoints(cfg, s), 330, 'grand total 330');

// Restore after refresh
const saved = JSON.parse(JSON.stringify(s));
const r = E.restore(cfg, saved);
eq(r.phase, 'closing', 'restore phase'); eq(r.points, 130, 'restore points'); eq(r.log.length, s.log.length, 'restore log');

// Demo speed
let d = E.newState(cfg, { speed: 10 }); E.tick(cfg, d, now); E.startNext(cfg, d);
E.pressButton(cfg, d, 0, now); run(d, 3_000); eq(d.points, 14, 'demo ×10: drain after 3 s');

// Reset stage
E.resetStage(cfg, d, now); eq(d.points, 0, 'reset stage'); eq(d.status, 'running', 'reset → running');

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
