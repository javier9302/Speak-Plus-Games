// Record of every word each kid tried, for the teacher's follow-up.
// One entry per kid per round. Exported as CSV from /teacher/log.csv.

export class Log {
  constructor() {
    this.rows = [];
  }

  add(round, player) {
    this.rows.push({
      round,
      time: new Date().toISOString(),
      name: player.name,
      word: player.word,
      wrong: player.wrong.map((w) => w.split('@')[0].toUpperCase()).join(' '),
      wrongCount: player.wrong.length,
      keys: player.keys,
      seconds: player.timeMs == null ? '' : Math.round(player.timeMs / 100) / 10,
      solved: player.status === 'won',
    });
  }

  clear() {
    this.rows = [];
  }

  toCSV() {
    const head = ['round', 'time', 'name', 'word', 'wrong_letters', 'wrong_count', 'keys_pressed', 'seconds', 'solved'];
    const lines = [head.join(',')];
    for (const r of this.rows) {
      lines.push(
        [r.round, r.time, r.name, r.word, r.wrong, r.wrongCount, r.keys, r.seconds, r.solved ? 'yes' : 'no']
          .map(csvCell)
          .join(','),
      );
    }
    // BOM so Excel opens Japanese names correctly.
    return '﻿' + lines.join('\r\n') + '\r\n';
  }
}

function csvCell(v) {
  let s = String(v ?? '');
  // Stop spreadsheets from running a name as a formula.
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
