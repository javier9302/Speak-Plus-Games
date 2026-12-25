// World map in SVG: land outline, the trail so far and the cities you can fly to.
import { esc } from './data.js';
const X = lon => (lon + 180) / 360 * 1000, Y = lat => (78 - lat) / 360 * 1000;
export function worldMap(D, { trail = [], options = [], here }) {
  const at = id => { const c = D.cities.find(x => x.id === id); return [X(c.lon), Y(c.lat), c.name]; };
  const pts = trail.map(at);
  const line = pts.slice(1).map(([x, y], i) => { const [a, b] = pts[i]; return `M${a} ${b}Q${(a + x) / 2} ${Math.min(b, y) - Math.abs(x - a) * .16 - 6} ${x} ${y}`; }).join('');
  // Labels move up or down when two cities are close together.
  const used = [];
  const label = (x, y, t, cls) => {
    const w = t.length * 9.2, right = x + w + 14 < 1000, lx = right ? x + 10 : x - 10;
    let ly = y + 6;
    const box = v => [right ? lx : lx - w, v - 15, w, 19];
    const hit = v => used.some(u => { const b = box(v); return b[0] < u[0] + u[2] && u[0] < b[0] + b[2] && b[1] < u[1] + u[3] && u[1] < b[1] + b[3]; });
    for (const d of [0, -18, 18, -36, 36, -54, 54]) if (!hit(y + 6 + d)) { ly = y + 6 + d; break; }
    used.push(box(ly));
    return `<text class="${cls}" x="${lx}" y="${ly}" text-anchor="${right ? 'start' : 'end'}">${esc(t)}</text>`;
  };
  return `<svg class="map" viewBox="0 0 1000 372" data-x="${at(here)[0] / 1000}" role="img" aria-label="World map">
    <path class="land" d="${D.world.land}"/><path class="trail" d="${line}"/>
    ${pts.slice(0, -1).map(([x, y]) => `<circle class="past" cx="${x}" cy="${y}" r="4"/>`).join('')}
    ${options.map(id => { const [x, y, n] = at(id); return `<g><circle class="opt" cx="${x}" cy="${y}" r="6"/>${label(x, y, n, 'opt-t')}</g>`; }).join('')}
    ${(() => { const [x, y, n] = at(here); return `<circle class="here-r" cx="${x}" cy="${y}" r="11"/><circle class="here" cx="${x}" cy="${y}" r="5"/>${label(x, y, n, 'here-t')}`; })()}
  </svg>`;
}
