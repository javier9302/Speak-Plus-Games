// Record of every word each kid tried, for the teacher's follow-up.
// One entry per kid per round. Exported as CSV from /teacher/log.csv.

export class Log {
  constructor() {
    this.rows = [];
  }

  /** Adds the row and returns it (the battle adds the kid's throw to it later). */
  add(round, player) {
    const row = {
      round,
      time: new Date().toISOString(),
      name: player.name,
      word: player.word,
      level: player.level || 'medium',
      bonus: player.bonus === 'tier' ? 'medal up' : player.bonus === 'shield' ? 'extra shield' : '',
      sends: player.sends,
      wrong: wrongText(player.wrong),
      wrongCount: player.wrong.length,
      keys: player.keys,
      seconds: player.timeMs == null ? '' : Math.round(player.timeMs / 100) / 10,
      tier: player.status === 'won' ? TIER_NAMES[player.tier] : 'Timeout',
      fast: player.fast,
      solved: player.status === 'won',
      rock: '',    // gold · silver · bronze, filled in when the kid throws
      zone: '',    // zone hit, or 'miss'
      damage: '',
      action: '',    // Attack / Shield / Repair (+ "(auto)" when the time ran out)
      superShot: '', // the streak Super shot: zone and damage
      blocked: '',   // teacher damage stopped by this kid's shield (maybe in the next battle)
      repaired: '',  // castle life repaired
      airBlocks: 0,  // teacher rocks blocked in the air
      airTries: 0,   // Block presses
    };
    this.rows.push(row);
    return row;
  }

  clear() {
    this.rows = [];
  }

  toCSV() {
    const head = ['round', 'time', 'name', 'word', 'level', 'hard_word_bonus', 'sends', 'wrong_letters (send) pos: expected→typed', 'wrong_count', 'keys_pressed', 'seconds', 'medal', 'fast', 'solved', 'action', 'rock', 'zone_hit', 'damage', 'super_shot', 'damage_blocked', 'life_repaired', 'blocks_in_air'];
    const lines = [head.join(',')];
    for (const r of this.rows) {
      lines.push(
        [r.round, r.time, r.name, r.word, r.level, r.bonus, r.sends, r.wrong, r.wrongCount, r.keys, r.seconds, r.tier, r.fast ? 'yes' : 'no', r.solved ? 'yes' : 'no', r.action, ROCK_NAMES[r.rock] || '', r.zone, r.damage, r.superShot, r.blocked, r.repaired, r.airTries ? `${r.airBlocks} of ${r.airTries}` : '']
          .map(csvCell)
          .join(','),
      );
    }
    // BOM so Excel opens Japanese names correctly.
    return '﻿' + lines.join('\r\n') + '\r\n';
  }
}

export const TIER_NAMES = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' };
export const ROCK_NAMES = { gold: 'Big (gold)', silver: 'Normal (silver)', bronze: 'Small (bronze)', giant: 'Giant (super shot)' };

/**
 * Wrong letters grouped by send, positions counted from 1:
 * "(1) pos 2: D→B, pos 4: A→E · (2) pos 4: A→O"  (expected → typed)
 */
export function wrongText(wrong) {
  const bySend = new Map();
  for (const w of wrong) {
    if (!bySend.has(w.n)) bySend.set(w.n, []);
    bySend.get(w.n).push(`pos ${w.i + 1}: ${w.exp.toUpperCase()}→${w.got.toUpperCase()}`);
  }
  return [...bySend].map(([n, list]) => `(${n}) ${list.join(', ')}`).join(' · ');
}

function csvCell(v) {
  let s = String(v ?? '');
  // Stop spreadsheets from running a name as a formula.
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
