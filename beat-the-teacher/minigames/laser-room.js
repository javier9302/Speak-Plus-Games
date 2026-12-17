// The Laser Room: where everybody goes when the robot fires its laser.
// No robot, no track: a room with safe zones (and sometimes walls). Every
// shot, the children move their animal with the tablet's joystick; when the
// laser fires, everybody must be inside a zone, and a zone with a number
// can't hold more children than that number.
//
// Patterns, easiest first (the "grow" style uses them in this order, one per level):
//   big           one big zone (everybody fits)
//   zones         2–3 smaller zones, any number in each
//   spaces        zones with a number: 2 kids → 1 + 1, 3 → 2 + 1, 4 → 2 + 2, 5 → 2 + 2 + 1…
//   walls         small zones and walls to run around
//   walls-spaces  walls and zones with a number
//
// Pure functions, no timers: robot-race.js drives them. Room units: W × H.

export const W = 1000, H = 560;
export const PATTERNS = ['big', 'zones', 'spaces', 'walls', 'walls-spaces'];
export const PATTERN_NAMES = { big: 'One big zone', zones: 'Small zones', spaces: 'Zones with spaces', walls: 'Walls', 'walls-spaces': 'Walls + spaces' };
/** Seconds to move, per pattern (harder rooms get a little more time). */
export const MOVE_MS = { big: 8000, zones: 8000, spaces: 10000, walls: 10000, 'walls-spaces': 12000 };
const MARGIN = 30;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** How many fit in each zone: 1 → [1], 2 → [1,1], 3 → [2,1], 4 → [2,2], 5 → [2,2,1]… never more than 6 zones. */
export function splitCaps(n) {
  if (n <= 0) return [];
  if (n <= 2) return Array(n).fill(1);
  const size = Math.max(2, Math.ceil(n / 6));
  const caps = [];
  let left = n;
  while (left > 0) { const c = Math.min(size, left); caps.push(c); left -= c; }
  return caps;
}

/** Is this child inside this zone (most of the body in)? */
export const inZone = (p, z, kidR) => dist(p, z) <= z.r - kidR * 0.4;

/** Room for `cap` children (or for everybody when cap is null). */
function zoneRadius(cap, n, kidR) {
  if (cap) return clamp(kidR * (1.5 + 1.3 * Math.sqrt(cap)), 58, 140);
  return clamp(Math.sqrt(n) * kidR * 2.6, 95, 190);
}

function circleRectHit(c, r, rect, pad = 0) {
  const nx = clamp(c.x, rect.x - pad, rect.x + rect.w + pad), ny = clamp(c.y, rect.y - pad, rect.y + rect.h + pad);
  return Math.hypot(c.x - nx, c.y - ny) < r;
}

/** Push a circle out of the walls and keep it inside the room. */
export function collide(p, kidR, obstacles) {
  for (const o of obstacles) {
    const nx = clamp(p.x, o.x, o.x + o.w), ny = clamp(p.y, o.y, o.y + o.h);
    let dx = p.x - nx, dy = p.y - ny;
    const d = Math.hypot(dx, dy);
    if (d >= kidR) continue;
    if (d < 0.001) {
      // Centre inside the wall: leave by the nearest side.
      const left = p.x - o.x, right = o.x + o.w - p.x, top = p.y - o.y, bottom = o.y + o.h - p.y;
      const m = Math.min(left, right, top, bottom);
      if (m === left) p.x = o.x - kidR; else if (m === right) p.x = o.x + o.w + kidR; else if (m === top) p.y = o.y - kidR; else p.y = o.y + o.h + kidR;
    } else { p.x = nx + dx / d * kidR; p.y = ny + dy / d * kidR; }
  }
  p.x = clamp(p.x, kidR, W - kidR);
  p.y = clamp(p.y, kidR, H - kidR);
}

/** Grid path search: can a child get from a to b without crossing a wall? */
export function reachable(a, b, kidR, obstacles) {
  const S = 20, cols = Math.ceil(W / S), rows = Math.ceil(H / S);
  const free = (cx, cy) => {
    const p = { x: cx * S + S / 2, y: cy * S + S / 2 };
    if (p.x < kidR || p.x > W - kidR || p.y < kidR || p.y > H - kidR) return false;
    return !obstacles.some(o => circleRectHit(p, kidR - 2, o));
  };
  const start = [clamp(Math.floor(a.x / S), 0, cols - 1), clamp(Math.floor(a.y / S), 0, rows - 1)];
  const goal = [clamp(Math.floor(b.x / S), 0, cols - 1), clamp(Math.floor(b.y / S), 0, rows - 1)];
  const seen = new Uint8Array(cols * rows);
  const q = [start];
  seen[start[1] * cols + start[0]] = 1;
  while (q.length) {
    const [x, y] = q.shift();
    if (x === goal[0] && y === goal[1]) return true;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || seen[ny * cols + nx]) continue;
      if (!free(nx, ny) && !(nx === goal[0] && ny === goal[1])) continue;
      seen[ny * cols + nx] = 1;
      q.push([nx, ny]);
    }
  }
  return false;
}

/**
 * A new room for one shot.
 *   pattern  one of PATTERNS
 *   n        children playing (connected)
 *   from     where the children are now ([{id, x, y}]); they must all be able to reach every zone
 * Returns { pattern, zones: [{x, y, r, cap}], obstacles: [{x, y, w, h}] }.
 */
export function makeLayout(pattern, n, rnd, kidR, from = []) {
  n = Math.max(1, n);
  const walls = pattern === 'walls' || pattern === 'walls-spaces';
  const caps = pattern === 'spaces' || pattern === 'walls-spaces' ? splitCaps(n)
    : pattern === 'big' ? [null]
    : Array(n <= 3 ? 2 : 3).fill(null);
  for (let tries = 0; tries < 300; tries++) {
    const shrink = tries > 150 ? 0.85 : 1;
    const zones = [];
    let ok = true;
    for (const cap of caps) {
      const r = (cap ? zoneRadius(cap, n, kidR) : pattern === 'big' ? zoneRadius(null, n, kidR) : clamp(Math.sqrt(n / caps.length) * kidR * 2.6 + 10, 70, 150)) * shrink;
      let placed = null;
      for (let i = 0; i < 60 && !placed; i++) {
        const z = { x: MARGIN + r + rnd() * (W - 2 * (MARGIN + r)), y: MARGIN + r + rnd() * (H - 2 * (MARGIN + r)), r: Math.round(r), cap };
        if (zones.every(o => dist(o, z) > o.r + z.r + 50)) placed = z;
      }
      if (!placed) { ok = false; break; }
      zones.push({ ...placed, x: Math.round(placed.x), y: Math.round(placed.y) });
    }
    if (!ok) continue;
    const obstacles = [];
    if (walls) {
      const count = 3 + Math.floor(rnd() * 2);
      for (let i = 0; i < count * 20 && obstacles.length < count; i++) {
        const vertical = rnd() < 0.5;
        const len = 140 + rnd() * 160, thick = 28;
        const o = vertical
          ? { x: Math.round(60 + rnd() * (W - 120)), y: Math.round(20 + rnd() * (H - 40 - len)), w: thick, h: Math.round(len) }
          : { x: Math.round(40 + rnd() * (W - 80 - len)), y: Math.round(60 + rnd() * (H - 120)), w: Math.round(len), h: thick };
        if (zones.some(z => circleRectHit(z, z.r + kidR, o))) continue;
        if (obstacles.some(p => circleRectHit({ x: o.x + o.w / 2, y: o.y + o.h / 2 }, 120, p))) continue;
        obstacles.push(o);
      }
      if (obstacles.length < 3) continue;
      // Every child must be able to reach every zone (and not start inside a wall).
      const starts = from.map(p => { const q = { x: p.x, y: p.y }; collide(q, kidR, obstacles); return q; });
      const probe = starts.length ? starts : [{ x: W / 2, y: H / 2 }];
      if (!probe.every(p => zones.every(z => reachable(p, z, kidR, obstacles)))) continue;
    }
    return { pattern, zones, obstacles };
  }
  // Could not fit (very many children): one big zone is always possible.
  return { pattern: 'big', zones: [{ x: W / 2, y: H / 2, r: 200, cap: null }], obstacles: [] };
}

/** Spread-out spots for the children when they enter the room (never inside a zone or a wall). */
export function startSpots(n, layout, kidR, rnd) {
  const spots = [];
  for (let i = 0; i < n; i++) {
    let best = null;
    for (let t = 0; t < 80; t++) {
      const p = { x: kidR + 10 + rnd() * (W - 2 * kidR - 20), y: kidR + 10 + rnd() * (H - 2 * kidR - 20) };
      if (layout.zones.some(z => dist(p, z) < z.r + kidR)) continue;
      if (layout.obstacles.some(o => circleRectHit(p, kidR + 4, o))) continue;
      const near = Math.min(Infinity, ...spots.map(s => dist(s, p)));
      if (!best || near > best.near) best = { ...p, near };
      if (near > kidR * 3) break;
    }
    spots.push(best ? { x: best.x, y: best.y } : { x: W / 2, y: H / 2 });
  }
  return spots;
}

/** Who is in which zone, and is the room safe? kids: [{id, x, y}] */
export function evaluate(kids, layout, kidR) {
  const counts = layout.zones.map(() => 0);
  const where = new Map();
  for (const k of kids) {
    const i = layout.zones.findIndex(z => inZone(k, z, kidR));
    where.set(k.id, i);
    if (i >= 0) counts[i]++;
  }
  const over = layout.zones.map((z, i) => (z.cap && counts[i] > z.cap ? i : -1)).filter(i => i >= 0);
  const out = kids.filter(k => where.get(k.id) < 0).map(k => k.id);
  const crowded = kids.filter(k => over.includes(where.get(k.id))).map(k => k.id);
  return { counts, where, over, out, crowded, hit: [...out, ...crowded], safe: !out.length && !over.length };
}

/** The pattern for the nth laser of the game (1-based) with a style setting. */
export function patternFor(style, nth) {
  if (PATTERNS.includes(style)) return style;
  return PATTERNS[Math.min(PATTERNS.length - 1, Math.max(0, nth - 1))];
}
