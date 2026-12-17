/**
 * Knock Vocab — Eiken word practice.
 * Server side (Google Apps Script, bound to the Google Sheet).
 *
 * The Sheet is the database. The browser calls the functions at the bottom
 * ("API") with google.script.run. Everything else is a helper.
 *
 * No personal information: a user is a code + PIN + nickname. Never names,
 * emails or birthdays.
 */

// ---------- Settings you may want to change ----------

const INTERVALS = [1, 2, 4, 8, 16];   // days to wait in box 1..5
const MAX_CARDS = 25;                 // cards per daily session
const SESSION_MINUTES = 15;           // the browser also stops after this
const INCLUDE_EASIER_LEVEL = true;    // a level-4 user also gets unseen level-5 words (first)
const MAX_LOGIN_TRIES = 5;            // wrong PINs before a 10-minute lock

// ---------- Sheet layout ----------

const TABS = {
  Users:    ['code', 'pin', 'display_name', 'level', 'daily_new', 'active'],
  Words:    ['word_id', 'word', 'level', 'part_of_speech', 'japanese', 'phonics_pattern', 'active'],
  Progress: ['user_code', 'word_id', 'read_status', 'meaning_status', 'category', 'box', 'due_date', 'times_seen', 'last_seen'],
  Reviews:  ['timestamp', 'session_id', 'user_code', 'word_id', 'read_answer', 'meaning_answer'],
  Sessions: ['session_id', 'user_code', 'start_time', 'end_time', 'cards_done', 'new_words', 'minutes'],
  Summary:  ['user_code', 'mastered', 'knows_cant_read', 'reads_new_meaning', 'new', 'due_today', 'streak_days'],
};

const ANSWERS = ['green', 'yellow', 'coral'];

// ---------- Web app entry ----------

function doGet() {
  return HtmlService.createTemplateFromFile('index').evaluate()
    .setTitle('Knock Vocab')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .addMetaTag('apple-mobile-web-app-capable', 'yes')
    .addMetaTag('mobile-web-app-capable', 'yes')
    .addMetaTag('apple-mobile-web-app-title', 'Knock Vocab')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/** Used in index.html: <?!= include('css') ?> */
function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

// ---------- Setup (run by hand from the editor) ----------

/**
 * Adds missing tabs and missing header columns. Never deletes or moves data.
 * Safe to run again at any time (also refreshes the Summary rows).
 */
function setup() {
  const ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone(Session.getScriptTimeZone());
  Object.keys(TABS).forEach(name => {
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    const want = TABS[name];
    const lastCol = sh.getLastColumn();
    const have = lastCol ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String) : [];
    want.forEach(h => {
      if (have.indexOf(h) === -1) {
        have.push(h);
        sh.getRange(1, have.length).setValue(h);
      }
    });
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, have.length).setFontWeight('bold');
  });
  // Codes and PINs as plain text, so "0123" keeps its zero.
  const users = ss.getSheetByName('Users');
  users.getRange('A:B').setNumberFormat('@');
  ss.getSheetByName('Progress').getRange('G:G').setNumberFormat('yyyy-mm-dd');
  ss.getSheetByName('Progress').getRange('I:I').setNumberFormat('yyyy-mm-dd hh:mm');
  ss.getSheetByName('Reviews').getRange('A:A').setNumberFormat('yyyy-mm-dd hh:mm:ss');
  ss.getSheetByName('Sessions').getRange('C:D').setNumberFormat('yyyy-mm-dd hh:mm');
  // Secret used to sign login tokens (kept in Script Properties, not in the sheet).
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('TOKEN_SECRET')) props.setProperty('TOKEN_SECRET', Utilities.getUuid() + Utilities.getUuid());
  refreshSummary();
}

/** One Summary row per user, with formulas. Only adds rows for new users. */
function refreshSummary() {
  const ss = SpreadsheetApp.getActive();
  const sum = ss.getSheetByName('Summary');
  const listed = sum.getLastRow() > 1 ? sum.getRange(2, 1, sum.getLastRow() - 1, 1).getValues().map(r => String(r[0])) : [];
  readTable('Users').forEach(u => {
    const code = String(u.code).trim();
    if (!code || listed.indexOf(code) !== -1) return;
    const r = sum.getLastRow() + 1;
    const count = cat => `=COUNTIFS(Progress!$A:$A,$A${r},Progress!$E:$E,"${cat}")`;
    sum.getRange(r, 1, 1, 7).setValues([[
      code,
      count('mastered'), count('knows_cant_read'), count('reads_new_meaning'), count('new'),
      `=COUNTIFS(Progress!$A:$A,$A${r},Progress!$G:$G,"<="&TODAY())`,
      // Days in a row with a session, counting back from today (or yesterday if not played yet today).
      `=LET(d,IFERROR(UNIQUE(FILTER(INT(Sessions!$C$2:$C),Sessions!$B$2:$B=$A${r}))),` +
        `s,IF(COUNTIF(d,TODAY()),TODAY(),TODAY()-1),` +
        `h,ISNUMBER(MATCH(s-SEQUENCE(400,1,0),d,0)),IFERROR(MATCH(FALSE,h,0)-1,400))`,
    ]]);
    sum.getRange(r, 1).setNumberFormat('@');
    listed.push(code);
  });
}

/**
 * Loads the starter word list into Words. Skips word_ids that are already there,
 * so it never duplicates and never overwrites your edits.
 * Source: a tab called "words_seed" if you imported the CSV into the sheet
 * (File > Import), otherwise the words_seed.csv file pushed with clasp.
 */
function importSeed() {
  const ss = SpreadsheetApp.getActive();
  let rows;
  const tab = ss.getSheetByName('words_seed');
  if (tab) rows = tab.getDataRange().getDisplayValues();
  else rows = Utilities.parseCsv(HtmlService.createHtmlOutputFromFile('words_seed').getContent());
  const head = rows.shift().map(h => String(h).trim());
  const words = ss.getSheetByName('Words');
  const cols = headerOf(words);
  const have = {};
  readTable('Words').forEach(w => { have[String(w.word_id)] = true; });
  const add = [];
  rows.forEach(r => {
    const o = {};
    head.forEach((h, i) => { o[h] = r[i]; });
    if (!o.word_id || have[o.word_id]) return;
    have[o.word_id] = true;
    add.push(cols.map(c => c === 'level' ? Number(o.level) : c === 'active' ? String(o.active).toUpperCase() !== 'FALSE' : (o[c] || '')));
  });
  if (add.length) words.getRange(words.getLastRow() + 1, 1, add.length, cols.length).setValues(add);
  Logger.log('importSeed: added ' + add.length + ' words');
  return add.length;
}

// ---------- Pure logic (tested in Tests.gs) ----------

/** Category from the two answers. */
function categoryFor(read, meaning) {
  if (read === 'green' && meaning === 'green') return 'mastered';
  if (meaning === 'green') return 'knows_cant_read';
  if (read === 'green') return 'reads_new_meaning';
  return 'new';
}

/**
 * Leitner step. box = current box (1..5; a brand-new word starts in box 1).
 * Returns { box, days } where days = how many days until the word is due again.
 */
function leitner(box, read, meaning) {
  box = Math.min(Math.max(Number(box) || 1, 1), INTERVALS.length);
  if (read === 'coral' || meaning === 'coral') return { box: 1, days: 1 };
  if (read === 'yellow' || meaning === 'yellow') return { box: box, days: 1 };
  const next = Math.min(box + 1, INTERVALS.length);
  return { box: next, days: INTERVALS[next - 1] };
}

/** Date-only string in the script's time zone (Asia/Tokyo), e.g. "2026-12-17". */
function dayKey(d) {
  return Utilities.formatDate(new Date(d), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

/** Midnight (script time zone) of dayKey + n days, as a Date for the sheet. */
function addDays(key, n) {
  const p = key.split('-').map(Number);
  const utc = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
  const k = Utilities.formatDate(utc, 'UTC', 'yyyy-MM-dd');
  return Utilities.parseDate(k, Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

/** Days in a row with a session, counting back from today (or yesterday). */
function streakFrom(dayKeys, todayKey) {
  const set = {};
  dayKeys.forEach(k => { set[k] = true; });
  let k = set[todayKey] ? todayKey : dayKey(addDays(todayKey, -1));
  let n = 0;
  while (set[k]) { n++; k = dayKey(addDays(k, -1)); }
  return n;
}

// ---------- Sheet helpers ----------

function headerOf(sh) {
  return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
}

/** Rows of a tab as objects; each has _row (sheet row number). */
function readTable(name) {
  const sh = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  const vals = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues();
  const head = vals.shift().map(String);
  return vals.map((r, i) => {
    const o = { _row: i + 2 };
    head.forEach((h, j) => { o[h] = r[j]; });
    return o;
  });
}

/** Writes an object to a row (only the columns it has). row = null appends. */
function writeRow(name, obj, row) {
  const sh = SpreadsheetApp.getActive().getSheetByName(name);
  const head = headerOf(sh);
  row = row || sh.getLastRow() + 1;
  const cur = row <= sh.getLastRow() ? sh.getRange(row, 1, 1, head.length).getValues()[0] : head.map(() => '');
  sh.getRange(row, 1, 1, head.length).setValues([head.map((h, i) => (h in obj ? obj[h] : cur[i]))]);
}

const isTrue = v => v === true || String(v).toUpperCase() === 'TRUE';

// ---------- Login ----------

function sign(code, pin) {
  const secret = PropertiesService.getScriptProperties().getProperty('TOKEN_SECRET');
  if (!secret) throw new Error('Run setup() first.');
  const raw = Utilities.computeHmacSha256Signature(code + '|' + pin, secret);
  return Utilities.base64EncodeWebSafe(raw).replace(/=+$/, '');
}

function findUser(code) {
  code = String(code || '').trim().toLowerCase();
  return readTable('Users').filter(u => String(u.code).trim().toLowerCase() === code)[0];
}

/** Checks the token from the browser. Returns the user row or throws. */
function userFromToken(token) {
  const parts = String(token || '').split('.');
  const u = findUser(parts[0]);
  if (!u || !isTrue(u.active) || sign(String(u.code).trim(), String(u.pin).trim()) !== parts[1]) {
    throw new Error('LOGIN');
  }
  return u;
}

function publicUser(u) {
  return { code: String(u.code).trim(), name: String(u.display_name || u.code), level: Number(u.level) || 5 };
}

// ---------- API (called from the browser) ----------

/** Code + PIN → token. A token stays valid until the PIN is changed in the sheet. */
function apiLogin(code, pin) {
  code = String(code || '').trim().toLowerCase();
  const cache = CacheService.getScriptCache();
  const key = 'tries_' + code;
  const tries = Number(cache.get(key) || 0);
  if (tries >= MAX_LOGIN_TRIES) return { ok: false, error: 'locked' };
  const u = findUser(code);
  if (!u || !isTrue(u.active) || String(u.pin).trim() !== String(pin || '').trim()) {
    cache.put(key, String(tries + 1), 600);
    return { ok: false, error: 'wrong' };
  }
  cache.remove(key);
  const c = String(u.code).trim();
  return { ok: true, token: c.toLowerCase() + '.' + sign(c, String(u.pin).trim()), user: publicUser(u) };
}

/**
 * Today's cards: due words first (oldest due first), then new words in
 * Words order, up to the user's daily_new (minus new words already started today).
 */
function apiToday(token) {
  const u = userFromToken(token);
  const code = String(u.code).trim();
  const today = dayKey(new Date());
  const level = Number(u.level) || 5;
  const dailyNew = u.daily_new === '' || u.daily_new == null ? 5 : Number(u.daily_new);

  const words = readTable('Words').filter(w => isTrue(w.active) && w.word_id);
  const byId = {};
  words.forEach(w => { byId[w.word_id] = w; });
  const mine = readTable('Progress').filter(p => String(p.user_code).trim() === code);
  const seen = {};
  mine.forEach(p => { seen[p.word_id] = true; });

  const due = mine
    .filter(p => byId[p.word_id] && p.due_date && dayKey(p.due_date) <= today)
    .sort((a, b) => new Date(a.due_date) - new Date(b.due_date))
    .map(p => card(byId[p.word_id], false));

  const newToday = mine.filter(p => Number(p.times_seen) === 1 && p.last_seen && dayKey(p.last_seen) === today).length;
  const levels = INCLUDE_EASIER_LEVEL && level === 4 ? [5, 4] : [level];
  let fresh = [];
  levels.forEach(l => {
    fresh = fresh.concat(words.filter(w => Number(w.level) === l && !seen[w.word_id]));
  });
  fresh = fresh.slice(0, Math.max(0, dailyNew - newToday)).map(w => card(w, true));

  return { user: publicUser(u), cards: due.concat(fresh).slice(0, MAX_CARDS), maxCards: MAX_CARDS, minutes: SESSION_MINUTES };
}

function card(w, isNew) {
  return { id: String(w.word_id), word: String(w.word), ja: String(w.japanese || ''), isNew: isNew };
}

/**
 * Saves queued answers, in order. Each op:
 * { id, session_id, word_id, read, meaning, ts (ms), start (ms) }
 * Returns the ids that were saved, so the browser can drop them from its queue.
 * Saving the same op id twice is ignored (safe to resend).
 */
function apiSync(token, ops) {
  const u = userFromToken(token);
  const code = String(u.code).trim();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const cache = CacheService.getScriptCache();
    const progress = readTable('Progress').filter(p => String(p.user_code).trim() === code);
    const sessions = readTable('Sessions');
    const done = [];
    (ops || []).forEach(op => {
      if (ANSWERS.indexOf(op.read) === -1 || ANSWERS.indexOf(op.meaning) === -1) { done.push(op.id); return; }
      if (cache.get('op_' + op.id)) { done.push(op.id); return; }
      const when = new Date(Number(op.ts) || Date.now());
      writeRow('Reviews', { timestamp: when, session_id: op.session_id, user_code: code, word_id: op.word_id, read_answer: op.read, meaning_answer: op.meaning });

      let p = progress.filter(x => String(x.word_id) === String(op.word_id))[0];
      const isNew = !p;
      if (!p) { p = { user_code: code, word_id: op.word_id, box: 1, times_seen: 0, _row: null }; progress.push(p); }
      const step = leitner(p.box, op.read, op.meaning);
      Object.assign(p, {
        read_status: op.read, meaning_status: op.meaning, category: categoryFor(op.read, op.meaning),
        box: step.box, due_date: addDays(dayKey(when), step.days),
        times_seen: Number(p.times_seen || 0) + 1, last_seen: when,
      });
      writeRow('Progress', p, p._row);
      if (!p._row) p._row = SpreadsheetApp.getActive().getSheetByName('Progress').getLastRow();

      // One Sessions row per session, updated with every answer.
      let s = sessions.filter(x => String(x.session_id) === String(op.session_id))[0];
      if (!s) {
        s = { session_id: op.session_id, user_code: code, start_time: new Date(Number(op.start) || when), cards_done: 0, new_words: 0, _row: null };
        sessions.push(s);
      }
      s.end_time = when;
      s.cards_done = Number(s.cards_done || 0) + 1;
      s.new_words = Number(s.new_words || 0) + (isNew ? 1 : 0);
      s.minutes = Math.round((new Date(s.end_time) - new Date(s.start_time)) / 6000) / 10;
      writeRow('Sessions', s, s._row);
      if (!s._row) s._row = SpreadsheetApp.getActive().getSheetByName('Sessions').getLastRow();

      cache.put('op_' + op.id, '1', 21600);
      done.push(op.id);
    });
    return { saved: done };
  } finally {
    lock.releaseLock();
  }
}

/** Numbers for the parent screen. */
function apiParent(token) {
  const u = userFromToken(token);
  const code = String(u.code).trim();
  const today = dayKey(new Date());
  const words = {};
  readTable('Words').forEach(w => { words[w.word_id] = w; });
  const mine = readTable('Progress').filter(p => String(p.user_code).trim() === code);

  const counts = { mastered: 0, knows_cant_read: 0, reads_new_meaning: 0, new: 0 };
  const phonics = {};
  let dueToday = 0;
  mine.forEach(p => {
    if (p.category in counts) counts[p.category]++;
    if (p.due_date && dayKey(p.due_date) <= today) dueToday++;
    if (p.category === 'knows_cant_read' && words[p.word_id]) {
      const w = words[p.word_id];
      const key = String(w.phonics_pattern || 'other');
      (phonics[key] = phonics[key] || []).push(String(w.word));
    }
  });

  const sessions = readTable('Sessions').filter(s => String(s.user_code).trim() === code && s.start_time);
  const todays = sessions.filter(s => dayKey(s.start_time) === today);
  const sum = f => todays.reduce((n, s) => n + (Number(s[f]) || 0), 0);
  return {
    user: publicUser(u),
    today: { sessions: todays.length, cards: sum('cards_done'), newWords: sum('new_words'), minutes: Math.round(sum('minutes')) },
    streak: streakFrom(sessions.map(s => dayKey(s.start_time)), today),
    counts: counts,
    dueToday: dueToday,
    phonics: phonics,
  };
}
