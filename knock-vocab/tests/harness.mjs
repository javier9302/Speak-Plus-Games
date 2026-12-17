// Runs Code.gs + Tests.gs in Node with a small in-memory fake of the Apps Script
// services (only what this app uses). For checking changes on a computer before
// `clasp push`; the real tests to run in Apps Script are in Tests.gs.
import fs from 'fs';
import vm from 'vm';
import crypto from 'crypto';

const dir = new URL('..', import.meta.url).pathname;
const TZ = 'Asia/Tokyo';

function fmt(d, tz, pattern) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(d)).map(x => [x.type, x.value]));
  return pattern.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute).replace('ss', p.second);
}
function parseDay(s, tz) { // midnight of yyyy-MM-dd in tz
  const guess = new Date(s + 'T00:00:00Z');
  const off = new Date(fmt(guess, tz, 'yyyy-MM-ddTHH:mm:ss') + 'Z') - guess;
  return new Date(guess - off);
}
function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

class Sheet {
  constructor(name) { this.name = name; this.data = []; }
  getLastRow() { return this.data.length; }
  getLastColumn() { return this.data.reduce((m, r) => Math.max(m, r.length), 0); }
  getRange(r, c, nr = 1, nc = 1) {
    const sh = this;
    if (typeof r === 'string') return { setNumberFormat() {} };
    return {
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => { const v = (sh.data[r - 1 + i] || [])[c - 1 + j]; return v === undefined ? '' : v; })),
      setValues: vals => vals.forEach((row, i) => row.forEach((v, j) => sh.set(r + i, c + j, v))),
      setValue: v => sh.set(r, c, v),
      setFontWeight() {}, setNumberFormat() {},
    };
  }
  set(r, c, v) { while (this.data.length < r) this.data.push([]); const row = this.data[r - 1]; while (row.length < c) row.push(''); row[c - 1] = v instanceof Date ? new Date(v) : v; }
  getDataRange() { const d = this.data; return { getDisplayValues: () => d.map(r => r.map(String)) }; }
  setFrozenRows() {}
}

export function makeEnv({ now } = {}) {
  const sheets = {};
  const ss = {
    getSheetByName: n => sheets[n] || null,
    insertSheet: n => (sheets[n] = new Sheet(n)),
    setSpreadsheetTimeZone() {},
  };
  const cache = {}, props = {};
  let clock = now ? new Date(now).getTime() : Date.now();
  const RealDate = Date;
  class FakeDate extends RealDate { constructor(...a) { a.length ? super(...a) : super(clock); } static now() { return clock; } }
  const ctx = {
    Date: FakeDate, Math, JSON, Number, String, Object, Array, Error,
    SpreadsheetApp: { getActive: () => ss },
    Session: { getScriptTimeZone: () => TZ },
    Utilities: {
      formatDate: (d, tz, p) => fmt(d, tz, p),
      parseDate: (s, tz) => parseDay(s, tz),
      getUuid: () => crypto.randomUUID(),
      computeHmacSha256Signature: (v, k) => [...crypto.createHmac('sha256', k).update(v).digest()],
      base64EncodeWebSafe: b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      parseCsv,
    },
    HtmlService: { createHtmlOutputFromFile: n => ({ getContent: () => fs.readFileSync(dir + (n === 'words_seed' ? 'words_seed.csv' : n + '.html'), 'utf8') }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Logger: { log() {} },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(dir + 'Code.gs', 'utf8') + '\n' + fs.readFileSync(dir + 'Tests.gs', 'utf8') +
    '\n;globalThis.__api = { setup, importSeed, refreshSummary, apiLogin, apiToday, apiSync, apiParent, runAllTests, readTable, writeRow };', ctx);
  return {
    api: ctx.__api, sheets,
    setNow: d => { clock = new RealDate(d).getTime(); },
    now: () => clock,
    addUser: u => ctx.__api.writeRow('Users', u),
  };
}
