// Statistics for the current game (reset with "New game").
// Words: from each kid's round. Throws: from every shot in the battle.
// Used for the end-of-game screen and the teacher's "Stats" card.

export class Stats {
  constructor() {
    this.reset();
  }

  reset() {
    this.kids = new Map(); // id → row
    this.teacher = { throws: 0, hits: 0, damage: 0, towers: 0 };
    this.confusions = new Map(); // "b→d" (expected → typed) → count
    this.missed = new Map(); // expected letter → count
  }

  kid(player) {
    let k = this.kids.get(player.id);
    if (!k) {
      k = {
        id: player.id,
        name: player.name,
        words: 0,
        solved: 0,
        keys: 0,
        wrong: 0,
        solvedMs: 0,
        fastestMs: null,
        throws: 0,
        hits: 0,
        damage: 0,
        towers: 0,
      };
      this.kids.set(player.id, k);
    }
    k.name = player.name;
    return k;
  }

  /** A kid's word at the end of a round (won or lost). */
  addWord(player) {
    const k = this.kid(player);
    k.words++;
    k.keys += player.keys;
    k.wrong += player.wrong.length;
    if (player.status === 'won') {
      k.solved++;
      k.solvedMs += player.timeMs;
      if (k.fastestMs == null || player.timeMs < k.fastestMs) k.fastestMs = player.timeMs;
    }
    for (const w of player.wrong) {
      const [typed, at] = w.split('@');
      const expected = player.word[Number(at)];
      if (!expected) continue;
      const pair = `${expected}→${typed}`;
      this.confusions.set(pair, (this.confusions.get(pair) || 0) + 1);
      this.missed.set(expected, (this.missed.get(expected) || 0) + 1);
    }
  }

  /** One throw. player is null for the teacher. */
  addShot(shot, player) {
    const row = player ? this.kid(player) : this.teacher;
    row.throws++;
    if (shot.hit) row.hits++;
    if (shot.hit === 'tower') row.towers++;
    row.damage += shot.damage;
  }

  summary() {
    const rows = [...this.kids.values()].map((k) => ({
      ...k,
      accuracy: k.keys ? Math.round(((k.keys - k.wrong) / k.keys) * 100) : null,
      avgSec: k.solved ? Math.round(k.solvedMs / k.solved / 100) / 10 : null,
      fastestSec: k.fastestMs == null ? null : Math.round(k.fastestMs / 100) / 10,
    }));
    rows.sort((a, b) => b.solved - a.solved || b.damage - a.damage || a.name.localeCompare(b.name));

    const team = rows.reduce(
      (t, r) => ({
        words: t.words + r.words,
        solved: t.solved + r.solved,
        throws: t.throws + r.throws,
        hits: t.hits + r.hits,
        damage: t.damage + r.damage,
      }),
      { words: 0, solved: 0, throws: 0, hits: 0, damage: 0 },
    );

    return {
      rows,
      team,
      teacher: { ...this.teacher },
      awards: awards(rows),
      // Letters to practise: which letter was expected, and what the kids typed instead.
      confusions: top(this.confusions, 6).map(([pair, count]) => ({ pair, count })),
      missed: top(this.missed, 6).map(([letter, count]) => ({ letter, count })),
    };
  }

  /** One row per kid, for the teacher's records. */
  toCSV() {
    const s = this.summary();
    const head = ['name', 'words', 'solved', 'accuracy_%', 'avg_seconds', 'fastest_seconds', 'wrong_keys', 'throws', 'hits', 'damage'];
    const lines = [head.join(',')];
    const cell = (v) => {
      let t = String(v ?? '');
      if (/^[=+\-@]/.test(t)) t = "'" + t;
      return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    };
    for (const r of s.rows) {
      lines.push([r.name, r.words, r.solved, r.accuracy, r.avgSec, r.fastestSec, r.wrong, r.throws, r.hits, r.damage].map(cell).join(','));
    }
    lines.push(['Teacher', '', '', '', '', '', '', s.teacher.throws, s.teacher.hits, s.teacher.damage].map(cell).join(','));
    if (s.confusions.length) lines.push('', 'letter_mix_ups (expected→typed),count', ...s.confusions.map((c) => `${c.pair},${c.count}`));
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }
}

const top = (map, n) => [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n);

/**
 * Fun titles for the end screen. Every award needs a real result (no award for 0).
 * Awards are shared out: a kid who already has one is skipped while another kid
 * also qualifies, so more kids get a title. Ties go to the earlier row.
 */
function awards(rows) {
  const KINDS = [
    { icon: '📝', title: 'Super Speller', ok: (r) => r.solved > 0, score: (r) => r.solved * 1000 - r.wrong, detail: (r) => `${r.solved} word${r.solved === 1 ? '' : 's'}` },
    { icon: '💥', title: 'Castle Crusher', ok: (r) => r.damage > 0, score: (r) => r.damage, detail: (r) => `${r.damage} damage` },
    { icon: '⚡', title: 'Lightning Fingers', ok: (r) => r.fastestMs != null, score: (r) => -r.fastestMs, detail: (r) => `${r.fastestSec} s` },
    { icon: '🎯', title: 'Sharp Eye', ok: (r) => r.keys >= 3 && r.accuracy > 0, score: (r) => r.accuracy, detail: (r) => `${r.accuracy}% right keys` },
    { icon: '🏰', title: 'Tower Hunter', ok: (r) => r.towers > 0, score: (r) => r.towers, detail: (r) => `${r.towers} tower hit${r.towers === 1 ? '' : 's'}` },
    { icon: '💪', title: 'Never Give Up', ok: (r) => r.words > 0, score: (r) => r.keys, detail: (r) => `${r.keys} keys` },
  ];
  const out = [];
  const given = new Set();
  for (const k of KINDS) {
    const ranked = rows.filter(k.ok).sort((a, b) => k.score(b) - k.score(a));
    if (!ranked.length) continue;
    const pick = ranked.find((r) => !given.has(r.id));
    // The last two awards are only for kids without a title yet.
    if (!pick && out.length >= 4) continue;
    const r = pick || ranked[0];
    given.add(r.id);
    out.push({ icon: k.icon, title: k.title, name: r.name, detail: k.detail(r) });
  }
  return out;
}
