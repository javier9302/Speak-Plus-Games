// node tests/local-test.mjs — checks the server logic with a fake sheet.
import assert from 'assert/strict';
import { makeEnv } from './harness.mjs';

const env = makeEnv({ now: '2026-12-17T09:00:00+09:00' });
const { api } = env;
const plain = x => JSON.parse(JSON.stringify(x)); // objects from the vm come from another realm

// Tests.gs (the same functions you can run in the Apps Script editor)
console.log(api.runAllTests().join('\n'));

// setup() is safe to run twice and never removes data
api.setup();
env.addUser({ code: 'kid01', pin: '0123', display_name: 'Sunny', level: 4, daily_new: 3, active: true });
api.setup();
assert.equal(api.readTable('Users').length, 1);
assert.equal(env.sheets.Summary.data.length, 2, 'one Summary row per user');

// importSeed adds every word once
const n = api.importSeed();
assert.ok(n > 1200, 'seed words: ' + n);
assert.equal(api.importSeed(), 0, 'second import adds nothing');
const words = api.readTable('Words');
assert.equal(new Set(words.map(w => w.word_id)).size, words.length, 'unique word_ids');

// login
assert.equal(api.apiLogin('kid01', '9999').ok, false);
const login = api.apiLogin(' KID01 ', '0123');
assert.ok(login.ok, 'login works with spaces/caps in code');
for (let i = 0; i < 5; i++) api.apiLogin('kid02', 'x');
assert.equal(api.apiLogin('kid02', 'x').error, 'locked');
assert.throws(() => api.apiToday('kid01.bad'), /LOGIN/);
const tok = login.token;

// day 1: only new words (3), level-5 words first for a level-4 user
let today = api.apiToday(tok);
assert.equal(today.cards.length, 3);
assert.deepEqual(plain(today.cards.map(c => c.id)), ['e5-0001', 'e5-0002', 'e5-0003']);
assert.ok(today.cards.every(c => c.isNew));

const op = (word_id, read, meaning, extra = {}) => ({ id: word_id + read + meaning + (extra.ts || ''), session_id: 's1', word_id, read, meaning, ts: env.now(), start: env.now(), ...extra });
let r = api.apiSync(tok, [op('e5-0001', 'green', 'green'), op('e5-0002', 'yellow', 'green'), op('e5-0003', 'coral', 'coral')]);
assert.equal(r.saved.length, 3);
assert.equal(api.apiSync(tok, [op('e5-0001', 'green', 'green')]).saved.length, 1, 'resend is accepted');
assert.equal(api.readTable('Reviews').length, 3, 'resend does not duplicate');

const prog = Object.fromEntries(api.readTable('Progress').map(p => [p.word_id, p]));
assert.equal(prog['e5-0001'].category, 'mastered');
assert.equal(prog['e5-0001'].box, 2);
assert.equal(prog['e5-0002'].category, 'knows_cant_read');
assert.equal(prog['e5-0003'].category, 'new');
const sess = api.readTable('Sessions');
assert.equal(sess.length, 1);
assert.equal(sess[0].cards_done, 3);
assert.equal(sess[0].new_words, 3);

// same day again: daily_new already used, nothing due yet
assert.equal(api.apiToday(tok).cards.length, 0);

// day 2: words 2 and 3 are due (oldest first), then 3 new ones
env.setNow('2026-12-18T08:00:00+09:00');
today = api.apiToday(tok);
assert.deepEqual(plain(today.cards.map(c => c.id)), ['e5-0002', 'e5-0003', 'e5-0004', 'e5-0005', 'e5-0006']);
api.apiSync(tok, [op('e5-0002', 'green', 'green', { session_id: 's2', ts: env.now() })]);

// day 3: word 1 (box 2, due after 2 days) is back
env.setNow('2026-12-19T08:00:00+09:00');
assert.ok(api.apiToday(tok).cards.some(c => c.id === 'e5-0001'));

// parent screen numbers
const p = api.apiParent(tok);
assert.equal(p.streak, 2, 'played on the 17th and 18th, not yet on the 19th');
assert.equal(p.counts.mastered, 2);
assert.equal(p.counts.new, 1);
assert.deepEqual(plain(Object.values(p.phonics).flat()), []);

// a changed PIN logs the old token out
env.sheets.Users.data[1][1] = '4444';
assert.throws(() => api.apiToday(tok), /LOGIN/);

console.log('local-test: all checks passed');
