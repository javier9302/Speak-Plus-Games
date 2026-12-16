// Statistics for the current game (reset with "New game").
// Words: from each kid's round. Throws: from every shot in the battle.
// Used for the end-of-game screen and the teacher's "Stats" card.

export class Stats {
  constructor() {
    this.reset();
  }

  reset() {
    this.kids = new Map(); // id → row
    this.teacher = { throws: 0, hits: 0, damage: 0, towers: 0, zones: {} };
    this.confusions = new Map(); // "b→d" (expected → typed) → count
    this.missed = new Map(); // expected letter → count
    this.shots = []; // every throw: { round, name, side, rock, zone, base, damage }
    this.wallBlocked = 0; // damage stopped by the team streak wall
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
        checked: 0,
        wrong: 0,
        sends: 0,      // sends of the solved words (for the average)
        gold: 0,
        silver: 0,
        bronze: 0,
        fast: 0,
        solvedMs: 0,
        fastestMs: null,
        throws: 0,
        hits: 0,
        damage: 0,
        towers: 0,   // hits on the tower, its window or its flag
        zones: {},   // zone → hits
        shields: 0,  // shields made
        blocked: 0,  // teacher damage stopped by this kid's shields
        repaired: 0, // castle life repaired
        airBlocks: 0, // teacher rocks blocked in the air (interception)
        airTries: 0,
        firstRun: 0,  // words right at the first Send in a row (now)
        firstBest: 0, // … the longest run in this game
        rounds: [],   // one per word: { round, tier (null = time's up), fast, level, bonus }
        actions: { attack: 0, shield: 0, repair: 0 },
        mixups: {},   // this kid's letter mix-ups: "b→d" → count
      };
      this.kids.set(player.id, k);
    }
    k.name = player.name;
    return k;
  }

  /** A kid's word at the end of a round (won or lost). */
  addWord(player, round = 0) {
    const k = this.kid(player);
    const won = player.status === 'won';
    k.rounds.push({ round, tier: won ? player.tier : null, fast: won && player.fast, level: player.level || 'medium', bonus: player.bonus || null });
    if (won && player.sends === 1) k.firstBest = Math.max(k.firstBest, ++k.firstRun);
    else k.firstRun = 0;
    k.words++;
    k.keys += player.keys;
    k.checked += player.checked;
    k.wrong += player.wrong.length;
    if (player.status === 'won') {
      k.solved++;
      k.sends += player.sends;
      if (player.tier) k[player.tier]++;
      if (player.fast) k.fast++;
      k.solvedMs += player.timeMs;
      if (k.fastestMs == null || player.timeMs < k.fastestMs) k.fastestMs = player.timeMs;
    }
    for (const w of player.wrong) {
      const pair = `${w.exp}→${w.got}`;
      this.confusions.set(pair, (this.confusions.get(pair) || 0) + 1);
      this.missed.set(w.exp, (this.missed.get(w.exp) || 0) + 1);
      k.mixups[pair] = (k.mixups[pair] || 0) + 1;
    }
  }

  /** One throw. player is null for the teacher. A near miss (1 point) is not a hit. */
  addShot(shot, player, round = 0) {
    const row = player ? this.kid(player) : this.teacher;
    row.throws++;
    const hit = shot.hit && shot.hit !== 'near';
    if (hit) row.hits++;
    if (['tower', 'window', 'flag'].includes(shot.hit)) row.towers++;
    if (shot.hit) row.zones[shot.hit] = (row.zones[shot.hit] || 0) + 1;
    if (shot.target) row.zones.target = (row.zones.target || 0) + 1;
    row.damage += shot.damage;
    this.shots.push({
      round,
      name: player ? player.name : 'Teacher',
      side: shot.side,
      rock: shot.rock,
      zone: shot.hit || 'miss',
      target: Boolean(shot.target),
      wind: shot.wind || 0,
      timeout: Boolean(shot.timeout),
      blocked: shot.blocked || 0,
      blockedBy: shot.blockedBy || null,
      saved: shot.saved || 0,
      intercepted: shot.intercepted || 0,
      base: shot.base,
      damage: shot.damage,
    });
  }

  /** The action a kid chose on their turn (Attack / Shield / Repair). */
  addAction(player, kind) {
    const k = this.kid(player);
    if (kind in k.actions) k.actions[kind]++;
  }

  addShield(player) {
    this.kid(player).shields++;
  }

  addAirTry(player, ok) {
    const k = this.kid(player);
    k.airTries++;
    if (ok) k.airBlocks++;
  }

  addRepair(player, amount) {
    this.kid(player).repaired += amount;
  }

  /** Damage stopped: by a kid's shield, or by the streak wall (player null). */
  addBlocked(player, amount) {
    if (player) this.kid(player).blocked += amount;
    else this.wallBlocked += amount;
  }

  summary() {
    const rows = [...this.kids.values()].map((k) => ({
      ...k,
      // Right letters: of all the letters checked by Send, how many were right.
      accuracy: k.checked ? Math.round(((k.checked - k.wrong) / k.checked) * 100) : null,
      avgSends: k.solved ? Math.round((k.sends / k.solved) * 10) / 10 : null,
      avgSec: k.solved ? Math.round(k.solvedMs / k.solved / 100) / 10 : null,
      fastestSec: k.fastestMs == null ? null : Math.round(k.fastestMs / 100) / 10,
      // Hits on the small targets: flag, window, golden target.
      sharp: (k.zones.flag || 0) + (k.zones.window || 0) + (k.zones.target || 0),
      guarded: k.blocked + k.repaired,
      rounds: k.rounds.map((r) => ({ ...r })),
      actions: { ...k.actions },
      zones: { ...k.zones },
      mixups: top(new Map(Object.entries(k.mixups)), 3).map(([pair, count]) => ({ pair, count })),
    }));
    rows.sort((a, b) => b.solved - a.solved || b.damage - a.damage || a.name.localeCompare(b.name));

    const team = rows.reduce(
      (t, r) => ({
        words: t.words + r.words,
        solved: t.solved + r.solved,
        throws: t.throws + r.throws,
        hits: t.hits + r.hits,
        damage: t.damage + r.damage,
        blocked: t.blocked + r.blocked,
        repaired: t.repaired + r.repaired,
      }),
      { words: 0, solved: 0, throws: 0, hits: 0, damage: 0, blocked: this.wallBlocked, repaired: 0 },
    );

    return {
      rows,
      team,
      teacher: { ...this.teacher, zones: { ...this.teacher.zones } },
      awards: awards(rows),
      // Letters to practise: which letter was expected, and what the kids typed instead.
      confusions: top(this.confusions, 6).map(([pair, count]) => ({ pair, count })),
      missed: top(this.missed, 6).map(([letter, count]) => ({ letter, count })),
    };
  }

  /** One row per kid, for the teacher's records. */
  toCSV() {
    const s = this.summary();
    const head = ['name', 'words', 'solved', 'gold', 'silver', 'bronze', 'fast', 'first_try_best_run', 'avg_sends', 'right_letters_%', 'avg_seconds', 'fastest_seconds', 'wrong_letters', 'throws', 'hits', 'damage', 'shields', 'damage_blocked', 'life_repaired', 'air_blocks', 'air_tries'];
    const lines = [head.join(',')];
    const cell = (v) => {
      let t = String(v ?? '');
      if (/^[=+\-@]/.test(t)) t = "'" + t;
      return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    };
    for (const r of s.rows) {
      lines.push(
        [r.name, r.words, r.solved, r.gold, r.silver, r.bronze, r.fast, r.firstBest, r.avgSends, r.accuracy, r.avgSec, r.fastestSec, r.wrong, r.throws, r.hits, r.damage, r.shields, r.blocked, r.repaired, r.airBlocks, r.airTries]
          .map(cell)
          .join(','),
      );
    }
    lines.push(['Teacher', '', '', '', '', '', '', '', '', '', '', '', '', s.teacher.throws, s.teacher.hits, s.teacher.damage].map(cell).join(','));
    if (this.wallBlocked) lines.push(['Team wall', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', this.wallBlocked, ''].map(cell).join(','));
    if (s.confusions.length) lines.push('', 'letter_mix_ups (expected→typed),count', ...s.confusions.map((c) => `${c.pair},${c.count}`));
    if (this.shots.length) {
      lines.push('', 'throws', 'round,name,rock,zone_hit,golden_target,points,damage,wind,too_slow,blocked,blocked_in_air');
      for (const t of this.shots) {
        lines.push([t.round, t.name, t.rock, t.zone, t.target ? 'yes' : 'no', t.base, t.damage, t.wind, t.timeout ? 'yes' : 'no', t.blocked ? `${t.blocked} (${t.blockedBy})` : '', t.intercepted ? `${t.saved} (${t.intercepted} kid${t.intercepted === 1 ? '' : 's'})` : ''].map(cell).join(','));
      }
    }
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }
}

const top = (map, n) => [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n);

/**
 * Fun titles for the end screen. Every award needs a real result (no award for 0).
 * Awards are shared out: a kid who already has one is skipped while another kid
 * also qualifies, so more kids get a title. Ties go to the earlier row.
 */
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function awards(rows) {
  // In this order. Ties: the earlier row.
  const KINDS = [
    { icon: '📝', title: 'Super Speller', ok: (r) => r.gold > 0, score: (r) => r.gold * 100 + r.solved, detail: (r) => plural(r.gold, 'Gold') },
    { icon: '🎯', title: 'First Try', ok: (r) => r.firstBest >= 2, score: (r) => r.firstBest, detail: (r) => `${r.firstBest} words in a row` },
    { icon: '💥', title: 'Castle Crusher', ok: (r) => r.damage > 0, score: (r) => r.damage, detail: (r) => `${r.damage} damage` },
    { icon: '👁️', title: 'Sharp Eye', ok: (r) => r.sharp > 0, score: (r) => r.sharp, detail: (r) => `${plural(r.sharp, 'hit')} on flag, window or target` },
    { icon: '🛡️', title: 'Guardian', ok: (r) => r.guarded > 0, score: (r) => r.guarded, detail: (r) => `${r.guarded} damage stopped or repaired` },
    { icon: '⚡', title: 'Lightning Fingers', ok: (r) => r.fast > 0, score: (r) => r.fast * 1000 - (r.fastestMs || 0) / 100, detail: (r) => plural(r.fast, 'Fast mark') },
    { icon: '💪', title: 'Never Give Up', ok: (r) => r.solved > 0 && r.sends > r.solved, score: (r) => r.sends - r.solved, detail: (r) => `${plural(r.sends, 'send')} for ${plural(r.solved, 'word')}` },
  ];
  const out = [];
  const given = new Set();
  for (const k of KINDS) {
    const ranked = rows.filter(k.ok).sort((a, b) => k.score(b) - k.score(a));
    if (!ranked.length) continue;
    const pick = ranked.find((r) => !given.has(r.id));
    // Awards are shared out: once the first four are given, the rest go only to kids
    // without a title yet.
    if (!pick && out.length >= 4) continue;
    const r = pick || ranked[0];
    given.add(r.id);
    out.push({ icon: k.icon, title: k.title, name: r.name, detail: k.detail(r) });
  }
  return out;
}
