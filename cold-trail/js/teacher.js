// Teacher sheet: type a case code, see the route, every clue and why it points there.
import * as E from './engine.js';
import { loadData, esc, cap } from './data.js';
const $ = s => document.querySelector(s);
let D; // the form works at once; the first answer waits until the data is here
const ready = loadData().then(d => { D = d; });
ready.catch(() => {});
const city = id => D.cities.find(c => c.id === id).name;
function show(code) {
  const C = E.makeCase(D, code), t = D.suspects.suspects.find(s => s.id === C.thief), O = D.suspects.options;
  $('#out').innerHTML = `<h2>Case ${code}, ${E.LEVELS[C.level].name}: ${esc(C.thing)}</h2>
  <p class="route">${C.stops.map(s => esc(city(s.city))).join(' → ')}</p>
  <p><b>The thief is ${esc(t.name)}</b> (${E.TRAITS.map(k => esc(O[k][t[k]])).join(', ')}).</p>
  ${C.stops.map((s, i) => { const next = C.stops[i + 1]?.city;
    return `<section class="stop"><h3>${i + 1}. ${esc(city(s.city))}${next ? ` <span>next: ${esc(city(next))}</span>` : ' <span>the thief is here</span>'}</h3>
    ${next ? `<p class="small">Flights offered: ${s.options.map(o => o === next ? `<b>${esc(city(o))}</b>` : esc(city(o))).join(', ')}</p>` : ''}
    <ul>${s.places.map(p => { const c = p.clue, f = c.fact && D.facts.find(x => x.id === c.fact);
      const why = c.fact ? `${cap(c.why)}. Fits ${s.options.filter(o => f.cities.includes(o)).map(city).join(', ')}.` : c.kind === 'city' ? `Points straight to ${city(next)}.${C.level === 'starter' ? ` ${c.why}.` : ''}` : c.kind === 'trait' ? c.why : c.kind === 'nothing' ? 'No clue.' : c.kind === 'lair' ? 'The hiding place: the arrest is made here.' : 'Tells them where to look.';
      return `<li><b>${esc(p.name)}</b> “${esc(c.text)}”<br><em>${esc(why)}</em></li>`; }).join('')}</ul></section>`; }).join('')}`;
}
$('#ask').addEventListener('submit', async e => {
  e.preventDefault(); const code = E.readCode($('#code').value);
  $('#err').textContent = code ? '' : 'That code is not right. The code is in the game’s notebook and looks like E-K7M2P.';
  if (!code) { $('#out').innerHTML = ''; return; }
  try { await ready; show(code); } catch { $('#err').textContent = 'The sheet could not load. Check the connection and open this page again.'; }
});
$('#print').addEventListener('click', () => print());
