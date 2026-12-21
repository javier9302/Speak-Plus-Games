// Saves settings and the case in progress on this tablet (localStorage), so a refresh loses nothing.
const KEY = 'sp-thief-v1';

export function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
// Returns false when the browser will not save (private mode, storage full): the game plays on.
export function save(data) {
  try { localStorage.setItem(KEY, JSON.stringify({ v: 1, ...data })); return true; } catch { return false; }
}
export function clear() {
  try { localStorage.removeItem(KEY); } catch { /* nothing to do */ }
}
