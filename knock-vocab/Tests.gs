/**
 * Unit-style tests. In the Apps Script editor pick "runAllTests" and press Run,
 * then open View > Logs (or Execution log). They only use pure functions:
 * nothing is written to the sheet.
 */
function runAllTests() {
  const results = [testCategories, testLeitner, testDates, testStreak].map(t => {
    try { t(); return 'PASS ' + t.name; } catch (e) { return 'FAIL ' + t.name + ': ' + e.message; }
  });
  Logger.log(results.join('\n'));
  if (results.some(r => r.indexOf('FAIL') === 0)) throw new Error('Some tests failed:\n' + results.join('\n'));
  return results;
}

function assertEq(actual, expected, what) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) throw new Error(what + ': expected ' + e + ' but got ' + a);
}

function testCategories() {
  assertEq(categoryFor('green', 'green'), 'mastered', 'green+green');
  assertEq(categoryFor('yellow', 'green'), 'knows_cant_read', 'yellow+green');
  assertEq(categoryFor('coral', 'green'), 'knows_cant_read', 'coral+green');
  assertEq(categoryFor('green', 'yellow'), 'reads_new_meaning', 'green+yellow');
  assertEq(categoryFor('green', 'coral'), 'reads_new_meaning', 'green+coral');
  assertEq(categoryFor('yellow', 'coral'), 'new', 'yellow+coral');
  assertEq(categoryFor('coral', 'coral'), 'new', 'coral+coral');
}

function testLeitner() {
  // Both green: up one box, wait that box's interval (1, 2, 4, 8, 16 days).
  assertEq(leitner(1, 'green', 'green'), { box: 2, days: 2 }, 'box1 green');
  assertEq(leitner(2, 'green', 'green'), { box: 3, days: 4 }, 'box2 green');
  assertEq(leitner(3, 'green', 'green'), { box: 4, days: 8 }, 'box3 green');
  assertEq(leitner(4, 'green', 'green'), { box: 5, days: 16 }, 'box4 green');
  assertEq(leitner(5, 'green', 'green'), { box: 5, days: 16 }, 'box5 stays at max');
  // Any yellow (and no coral): same box, tomorrow.
  assertEq(leitner(3, 'yellow', 'green'), { box: 3, days: 1 }, 'yellow read');
  assertEq(leitner(4, 'green', 'yellow'), { box: 4, days: 1 }, 'yellow meaning');
  // Any coral: back to box 1, tomorrow (coral wins over yellow).
  assertEq(leitner(5, 'coral', 'green'), { box: 1, days: 1 }, 'coral read');
  assertEq(leitner(4, 'yellow', 'coral'), { box: 1, days: 1 }, 'coral meaning');
  // Bad or empty box values are treated as box 1.
  assertEq(leitner('', 'green', 'green'), { box: 2, days: 2 }, 'empty box');
  assertEq(leitner(9, 'yellow', 'yellow'), { box: 5, days: 1 }, 'box too high');
}

function testDates() {
  assertEq(dayKey(addDays('2026-12-31', 1)), '2027-01-01', 'year change');
  assertEq(dayKey(addDays('2028-02-28', 1)), '2028-02-29', 'leap day');
  assertEq(dayKey(addDays('2026-03-01', -1)), '2026-02-28', 'back one day');
}

function testStreak() {
  assertEq(streakFrom([], '2026-12-17'), 0, 'no sessions');
  assertEq(streakFrom(['2026-12-17'], '2026-12-17'), 1, 'today only');
  assertEq(streakFrom(['2026-12-15', '2026-12-16'], '2026-12-17'), 2, 'not yet today still counts');
  assertEq(streakFrom(['2026-12-14', '2026-12-16', '2026-12-17', '2026-12-17'], '2026-12-17'), 2, 'gap breaks it');
  assertEq(streakFrom(['2026-12-10'], '2026-12-17'), 0, 'old session');
}
