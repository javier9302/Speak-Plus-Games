// Loads the editable content in data/*.json.
export async function loadData() {
  const get = async n => {
    const r = await fetch(new URL(`../data/${n}.json`, import.meta.url), { cache: 'no-cache' });
    if (!r.ok) throw new Error(`data/${n}.json: ${r.status}`);
    return r.json();
  };
  const [cities, facts, suspects, story, world] = await Promise.all(['cities', 'facts', 'suspects', 'story', 'world'].map(get));
  return { cities: cities.cities, cityPictures: !!cities.pictures, facts: facts.facts, suspects, story, world };
}
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const cap = s => s[0].toUpperCase() + s.slice(1);
export const fill = (t, o) => t.replace(/\{(\w+)\}/g, (_, k) => o[k] ?? o[k.toLowerCase()] ?? '');
