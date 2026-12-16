// HTML pieces for the end-of-game statistics (projector, teacher panel, tablets).
import { esc } from './socket.js';

/** Small icons for the castle zones. */
export const ZONE_ICONS = { target: '🎯', flag: '🚩', window: '🪟', tower: '🗼', door: '🚪', wall: '🧱', base: '🪨', near: '👣' };

/** "🚩1 🪟2 🧱1": zones hit, best first. */
export function zonesHTML(zones) {
  return Object.keys(ZONE_ICONS)
    .filter((z) => zones?.[z])
    .map((z) => `<span title="${z}">${ZONE_ICONS[z]}${zones[z]}</span>`)
    .join(' ');
}

/** Medal icons for a solved word. */
export const MEDALS = { gold: '🥇', silver: '🥈', bronze: '🥉' };
export const MEDAL_NAMES = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' };

/** "🥇 Gold ⚡" for a result row or a kid. */
export function medalHTML(k) {
  if (!k?.tier) return '';
  return `<span class="medal ${k.tier}">${MEDALS[k.tier]} ${MEDAL_NAMES[k.tier]}${k.fast ? ' <b class="fast">⚡ Fast</b>' : ''}</span>`;
}

/** Award cards: "⚡ Lightning Fingers · Aiko · 2.1 s". */
export function awardsHTML(stats) {
  if (!stats?.awards.length) return '';
  return stats.awards
    .map(
      (a, i) => `<div class="award" style="animation-delay:${i * 0.15}s">
        <span class="icon">${a.icon}</span>
        <div><b>${esc(a.title)}</b><span>${esc(a.name)}</span> <small>${esc(a.detail)}</small></div>
      </div>`,
    )
    .join('');
}

/**
 * One kid's end-of-game card (tablet): medal of each round, average Sends, zones hit,
 * actions chosen and the kid's own letters to practise.
 */
export function kidCardHTML(r) {
  const medals = r.rounds.map((x) => `<span title="Round ${x.round}">${x.tier ? MEDALS[x.tier] : '⏰'}${x.fast ? '⚡' : ''}${x.level === 'hard' ? '🌶️' : ''}</span>`).join('');
  const acts = [['⚔️', r.actions.attack], ['🛡️', r.actions.shield], ['🔧', r.actions.repair]].filter(([, n]) => n).map(([i, n]) => `${i}×${n}`).join(' ');
  const mix = r.mixups.map((m) => `<b>${esc(m.pair.toUpperCase())}</b>`).join(' ');
  return `<div class="kid-end">
    <div class="ke-row"><span>Medals</span><div class="ke-medals">${medals || '–'}</div></div>
    <div class="ke-row"><span>Sends per word</span><b>${r.avgSends ?? '–'}</b></div>
    <div class="ke-row"><span>Hits</span><div>${zonesHTML(r.zones) || '–'}</div></div>
    <div class="ke-row"><span>Actions</span><div>${acts || '–'}</div></div>
    <div class="ke-row"><span>Letters to practise</span><div>${mix || 'None! 🎉'}</div></div>
  </div>`;
}

/** "🛡️2 −15 🔧+8": shields made, damage they stopped, life repaired. */
export function defenseHTML(r) {
  const out = [];
  if (r.shields) out.push(`🛡️${r.shields}${r.blocked ? ` −${r.blocked}` : ''}`);
  if (r.repaired) out.push(`🔧+${r.repaired}`);
  if (r.airTries) out.push(`✋${r.airBlocks}/${r.airTries}`);
  return out.join(' ') || '–';
}

/** Table rows, one per kid, then the teacher (and the damage the team stopped). */
export function statsRowsHTML(stats) {
  if (!stats) return '';
  const rows = stats.rows.map(
    (r) => `<tr>
      <td>${esc(r.name)}</td>
      <td>${r.solved} / ${r.words}</td>
      <td class="medals">${r.gold ? '🥇' + r.gold + ' ' : ''}${r.silver ? '🥈' + r.silver + ' ' : ''}${r.bronze ? '🥉' + r.bronze + ' ' : ''}${r.fast ? '⚡' + r.fast : ''}${r.solved ? '' : '–'}</td>
      <td>${r.avgSends == null ? '–' : r.avgSends}</td>
      <td>${r.accuracy == null ? '–' : r.accuracy + '%'}</td>
      <td>${r.fastestSec == null ? '–' : r.fastestSec + ' s'}</td>
      <td>${r.hits} / ${r.throws} <small class="zones">${zonesHTML(r.zones)}</small></td>
      <td>${r.damage}</td>
      <td>${defenseHTML(r)}</td>
    </tr>`,
  );
  const t = stats.teacher;
  rows.push(`<tr class="teacher-row"><td>Teacher</td><td>–</td><td>–</td><td>–</td><td>–</td><td>–</td><td>${t.hits} / ${t.throws} <small class="zones">${zonesHTML(t.zones)}</small></td><td>${t.damage}</td><td>${stats.team?.blocked ? `🛡️ −${stats.team.blocked} <small>team</small>` : '–'}</td></tr>`);
  return rows.join('');
}
