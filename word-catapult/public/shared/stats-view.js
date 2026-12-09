// HTML pieces for the end-of-game statistics (projector, teacher panel, tablets).
import { esc } from './socket.js';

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

/** Table rows, one per kid, then the teacher. */
export function statsRowsHTML(stats) {
  if (!stats) return '';
  const rows = stats.rows.map(
    (r) => `<tr>
      <td>${esc(r.name)}</td>
      <td>${r.solved} / ${r.words}</td>
      <td>${r.accuracy == null ? '–' : r.accuracy + '%'}</td>
      <td>${r.fastestSec == null ? '–' : r.fastestSec + ' s'}</td>
      <td>${r.hits} / ${r.throws}</td>
      <td>${r.damage}</td>
    </tr>`,
  );
  const t = stats.teacher;
  rows.push(`<tr class="teacher-row"><td>Teacher</td><td>–</td><td>–</td><td>–</td><td>${t.hits} / ${t.throws}</td><td>${t.damage}</td></tr>`);
  return rows.join('');
}
