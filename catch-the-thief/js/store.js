// Saves settings and the case in progress on this tablet (localStorage), so a refresh loses nothing.
const KEY = 'sp-thief-v1';

export function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
export function save(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* private mode or full: play on without saving */ }
}
export function clear() {
  try { localStorage.removeItem(KEY); } catch { /* nothing to do */ }
}
