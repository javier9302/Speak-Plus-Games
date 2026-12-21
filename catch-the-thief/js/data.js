// Loads the editable content in data/*.json. The game logic never has words or names in it.
const FILES = ['countries', 'places', 'wordpacks', 'puzzles', 'suspects', 'askplace', 'stories'];

export async function loadData() {
  const out = {};
  await Promise.all(FILES.map(async f => {
    const r = await fetch(`data/${f}.json`, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`data/${f}.json: ${r.status}`);
    out[f] = await r.json();
  }));
  checkData(out);
  return out;
}

// Catches editing mistakes early, with a message the teacher can act on.
export function checkData(d) {
  const err = m => { throw new Error(m); };
  if (d.countries.countries.length < 6) err('countries.json needs at least 6 countries.');
  if (d.places.places.length < 4) err('places.json needs at least 4 places.');
  if (d.suspects.suspects.length < 6) err('suspects.json needs at least 6 suspects.');
  for (const p of d.wordpacks.packs) {
    if (p.id === 'new') continue;
    const list = d.puzzles.puzzles[p.id];
    if (!list?.length) err(`puzzles.json has no puzzles for the pack "${p.id}".`);
    for (const q of list) if (!q.answer || /[^a-z '\-]/i.test(q.answer)) err(`puzzles.json, pack "${p.id}": the answer "${q.answer}" can only have letters, spaces, - and '.`);
  }
}
