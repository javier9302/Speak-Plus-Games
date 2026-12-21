// Small helpers shared by the three pages.

/** The 4 answer colours and shapes (like a quiz show): red triangle, blue diamond, yellow circle, green square. */
export const ANSWER = [
  { name: 'red', color: '#E8483B', shape: 'triangle' },
  { name: 'blue', color: '#2F6FDB', shape: 'diamond' },
  { name: 'yellow', color: '#F2B705', shape: 'circle' },
  { name: 'green', color: '#2E9E5B', shape: 'square' }
];

const SHAPES = {
  triangle: '<path d="M12 3 22 20H2z"/>',
  diamond: '<path d="M12 1.5 22.5 12 12 22.5 1.5 12z"/>',
  circle: '<circle cx="12" cy="12" r="10"/>',
  square: '<rect x="3" y="3" width="18" height="18" rx="2"/>'
};
export const shapeSvg = (i, cls = 'shape') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">${SHAPES[ANSWER[i].shape]}</svg>`;

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** localStorage that never throws (private mode, full storage, blocked cookies…). */
export const store = {
  get(key, fallback = null) { try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ } },
  del(key) { try { localStorage.removeItem(key); } catch { /* ignore */ } }
};

/** A countdown that follows the server's timeLeft between updates. */
export function countdown(onTick) {
  let end = null, paused = false, left = null, raf = 0;
  const loop = () => {
    raf = requestAnimationFrame(loop);
    if (paused || end === null) return onTick(left);
    left = Math.max(0, end - performance.now());
    onTick(left);
  };
  raf = requestAnimationFrame(loop);
  return {
    set(ms, isPaused) {
      paused = !!isPaused;
      if (ms === null || ms === undefined) { end = null; left = null; return; }
      left = ms;
      end = paused ? null : performance.now() + ms;
    },
    stop() { cancelAnimationFrame(raf); }
  };
}

/** Keep the tablet screen on during the game (where the browser allows it). */
export async function keepAwake() {
  try {
    if (!('wakeLock' in navigator)) return;
    let lock = await navigator.wakeLock.request('screen');
    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState === 'visible' && (!lock || lock.released)) { try { lock = await navigator.wakeLock.request('screen'); } catch { /* ignore */ } }
    });
  } catch { /* not allowed: fine */ }
}

/** Load pictures into the browser cache. onProgress(done, total). */
export function preloadImages(urls, onProgress = () => {}) {
  let done = 0;
  const total = urls.length;
  if (!total) { onProgress(0, 0); return Promise.resolve(); }
  return Promise.all(urls.map(u => new Promise(res => {
    const img = new Image();
    const end = () => { done++; onProgress(done, total); res(); };
    img.onload = () => { (img.decode ? img.decode().catch(() => {}) : Promise.resolve()).then(end); };
    img.onerror = end;
    img.src = u;
    keep.push(img);
  })));
}
const keep = [];   // references, so the decoded pictures stay in memory

/**
 * Is this question read aloud? 'listen' (default): only when no word is on screen
 * (listen-to-picture), so children read the words themselves. 'all': every question. 'off': never.
 */
export const readsAloud = (q, mode = 'listen') => !!q && (mode === 'all' || (mode !== 'off' && q.type === 'listen-to-picture'));

/** "4:05" from milliseconds. */
export const fmtClock = ms => { const s = Math.max(0, Math.ceil((ms || 0) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Follows the timed game's clock ({ left, running } from the server) between updates. */
export function gameClock() {
  let left = null, at = 0, running = false;
  return {
    set(g) { if (!g) { left = null; return; } left = g.left; running = g.running; at = performance.now(); },
    get() { if (left === null) return null; return running ? Math.max(0, left - (performance.now() - at)) : left; }
  };
}
