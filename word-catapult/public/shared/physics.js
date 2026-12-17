// Battle world and physics, shared by the server (which is the authority)
// and the browsers (which only use it to draw and to preview the aim).
//
// World units: 1000 × 500, origin top-left, y grows downwards.
// The team (kids) castle is on the left, the teacher castle on the right.

export const WORLD = { w: 1000, h: 500, ground: 440 };

export const GRAVITY = 520;      // units / s²
export const MAX_SPEED = 760;    // speed at power = 1
export const MIN_POWER = 0.15;
export const BALL_R = 10;
export const DT = 1 / 60;        // simulation step (seconds)
export const MAX_TIME = 6;       // a shot never lasts longer than this

// Points per zone (the teacher can change them). Small targets are worth more.
// The rock multiplies them (see ROCKS). Balanced with the castle life
// (LIFE_PER_KID in server/game.js).
export const ZONE_POINTS = { flag: 15, window: 12, tower: 10, door: 8, wall: 6, base: 4, near: 1 };
export const ZONES = Object.keys(ZONE_POINTS);
export const ZONE_LABELS = { flag: 'Flag', window: 'Window', tower: 'Tower', door: 'Door', wall: 'Wall', base: 'Base', near: 'So close' };

// Rocks: the medal of the word decides the rock. r = radius of the hit circle.
export const ROCKS = {
  gold: { name: 'Big', r: 14, mult: 1.5 },
  silver: { name: 'Normal', r: BALL_R, mult: 1 },
  bronze: { name: 'Small', r: 7, mult: 0.6 },
  // Team streak prize (everybody spelled their word): one Super shot.
  giant: { name: 'Giant', r: 18, mult: 2 },
};

/** Damage of a hit: zone points × rock multiplier, at least 1 when the zone is worth points. */
export function damageFor(points, mult) {
  if (!(points > 0)) return 0;
  return Math.max(1, Math.round(points * mult));
}

// The castle on the RIGHT side (teacher). The left castle is a mirror.
// Blocks are what is drawn; zones are what can be hit. A ball touching several
// zones at once gets the first one in this list (the most points), so a big rock
// finds the small targets more easily. Window and door are on the side that
// faces the enemy, so a flat throw can reach them.
const RIGHT_BLOCKS = [
  { zone: 'tower', x: 858, y: 236, w: 48, h: 86 },
  { zone: 'wall',  x: 826, y: 322, w: 112, h: 68 },
  { zone: 'base',  x: 806, y: 390, w: 152, h: 50 },
];
const RIGHT_ZONES = [
  { zone: 'flag',   x: 858, y: 156, w: 24, h: 18 },  // the flag (the smallest target)
  { zone: 'window', x: 858, y: 258, w: 16, h: 26 },
  { zone: 'tower',  x: 858, y: 236, w: 48, h: 86 },
  { zone: 'tower',  x: 852, y: 196, w: 60, h: 40 },  // roof
  { zone: 'door',   x: 826, y: 358, w: 24, h: 32 },
  { zone: 'wall',   x: 826, y: 322, w: 112, h: 68 },
  { zone: 'base',   x: 806, y: 390, w: 152, h: 50 },
  { zone: 'near',   x: 744, y: 430, w: 62, h: 10 },  // ground just in front: a near miss
];

const mirror = (r) => ({ ...r, x: WORLD.w - r.x - r.w });
const forSide = (list, side) => (side === 'teacher' ? list.map((r) => ({ ...r })) : list.map(mirror));

/** Hit zones of a side's castle: 'team' (left) or 'teacher' (right). */
export function castleZones(side) {
  return forSide(RIGHT_ZONES, side);
}

/** The three stone blocks of a castle, for drawing: [tower, wall, base]. */
export function castleBlocks(side) {
  return forSide(RIGHT_BLOCKS, side);
}

/** Where the catapult of each side throws from. */
export function launchPoint(side) {
  return side === 'teacher' ? { x: 770, y: 392 } : { x: WORLD.w - 770, y: 392 };
}

export const enemyOf = (side) => (side === 'team' ? 'teacher' : 'team');

/** Keep angle (degrees, 0 = flat, 90 = straight up) and power (0..1) in range. */
export function clampAim(angle, power) {
  const a = Math.min(85, Math.max(5, Number(angle) || 0));
  const p = Math.min(1, Math.max(MIN_POWER, Number(power) || 0));
  return { angle: a, power: p };
}

function circleHitsRect(cx, cy, r, rect) {
  const nx = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const ny = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  return (cx - nx) ** 2 + (cy - ny) ** 2 <= r * r;
}

/**
 * Simulate one throw.
 * @param {'team'|'teacher'} side who throws
 * @param {number} angle degrees above the horizon, towards the enemy
 * @param {number} power 0..1
 * @param {object} [opts]
 * @param {number} [opts.limit] stop after this many seconds (the aim preview)
 * @param {number} [opts.r] radius of the rock
 * @param {number} [opts.wind] -3..3: + blows to the right, - to the left
 * @param {(t:number)=>({x,y,r,zone}|null)} [opts.targetAt] golden target at t seconds after the throw
 * @returns {{points: number[][], hit: null|{zone:string,x:number,y:number,target:boolean}, end:{x:number,y:number}, duration:number}}
 *   points is a flat list of [x, y] every DT seconds.
 */
export function simulate(side, angle, power, opts = {}) {
  const { limit = MAX_TIME, r = BALL_R, wind = 0, targetAt = null } = opts;
  const aim = clampAim(angle, power);
  const dir = side === 'team' ? 1 : -1;
  const rad = (aim.angle * Math.PI) / 180;
  const speed = aim.power * MAX_SPEED;
  let { x, y } = launchPoint(side);
  let vx = Math.cos(rad) * speed * dir;
  let vy = -Math.sin(rad) * speed;
  const ax = wind * WIND_ACCEL;
  const targets = castleZones(enemyOf(side));
  const points = [[x, y]];
  let t = 0;
  let hit = null;

  while (t < limit) {
    vy += GRAVITY * DT;
    vx += ax * DT;
    x += vx * DT;
    y += vy * DT;
    t += DT;
    points.push([Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
    // The golden target is a bonus on top of the zone behind it.
    const g = targetAt ? targetAt(t) : null;
    const onTarget = Boolean(g) && (x - g.x) ** 2 + (y - g.y) ** 2 <= (r + g.r) ** 2;
    // First zone in the list wins (the most points).
    const z = targets.find((rect) => circleHitsRect(x, y, r, rect));
    if (z || onTarget) { hit = { zone: z ? z.zone : g.zone, x, y, target: onTarget }; break; }
    if (y + r >= WORLD.ground) { y = WORLD.ground - r; points[points.length - 1] = [x, y]; break; }
    if (x < -60 || x > WORLD.w + 60) break;
  }
  return { points, hit, end: { x, y }, duration: t };
}

// ── Throw difficulty ────────────────────────────────────────────────

/** Sideways push of the wind per level (units / s²). Level 3 moves a throw about 1 castle. */
export const WIND_ACCEL = 22;

/**
 * Power bar that goes up and down by itself (MIN_POWER → 1 → MIN_POWER).
 * @param {number} elapsedMs time since the turn started
 * @param {number} periodMs one full up-and-down
 */
export function oscPower(elapsedMs, periodMs) {
  const ph = (((elapsedMs % periodMs) + periodMs) % periodMs) / periodMs;
  const tri = ph < 0.5 ? ph * 2 : 2 - ph * 2;
  return MIN_POWER + (1 - MIN_POWER) * tri;
}

/**
 * Block zone for a teacher rock (interception): the band of sky around x = GUARD_X.
 * The kids must press Block while the rock is inside it. Window = widthMs around the
 * moment the rock crosses GUARD_X, and it always closes well before the rock lands.
 * @returns {{from:number, to:number}} ms after the throw, or null (the rock never gets there)
 */
export const GUARD_X = 500;
export const GUARD_WIDTH = { easy: 700, normal: 450, hard: 260 };
export function guardWindow(points, widthMs) {
  const i = points.findIndex(([x]) => x <= GUARD_X); // teacher rocks fly right → left
  if (i < 0) return null;
  const durationMs = (points.length - 1) * DT * 1000;
  const mid = i * DT * 1000;
  const from = Math.max(150, Math.round(mid - widthMs / 2));
  const to = Math.min(Math.round(durationMs - 450), Math.round(mid + widthMs / 2));
  return to - from >= 120 ? { from, to } : null;
}

/** Full up-and-down of the power bar: slower for a better medal. */
export const OSC_PERIOD = { slow: 2400, normal: 1700, fast: 1200 };
export const OSC_TIER = { gold: 1.5, silver: 1, bronze: 0.65, giant: 1.5 };
export function oscPeriod(speed, tier) {
  return Math.round((OSC_PERIOD[speed] || OSC_PERIOD.normal) * (OSC_TIER[tier] || 1));
}

// Golden target: always on the teacher's castle (the kids aim at it), on the side
// that faces the kids. Static: one of these spots, a new one each battle.
// Moving: it slides up and down this path, there and back, in TARGET_PERIOD ms.
export const TARGET_R = 9;
export const TARGET_PERIOD = 9000;
export const TARGET_SPOTS = [
  [860, 248], [860, 300], [870, 232], [829, 336], [842, 316], [809, 404], [809, 428],
];
const TARGET_PATH = [[809, 432], [809, 396], [829, 386], [829, 330], [846, 316], [860, 310], [860, 244], [880, 230]];

function zoneAtY(y) {
  return y > 390 ? 'base' : y > 322 ? 'wall' : 'tower';
}

/**
 * Where the golden target is.
 * @param {{mode:'static'|'moving', spot?:number, t0?:number}|null} target from the battle
 * @param {number} timeMs server time
 */
export function targetPos(target, timeMs) {
  if (!target) return null;
  let x;
  let y;
  if (target.mode === 'moving') {
    const segs = [];
    let total = 0;
    for (let i = 1; i < TARGET_PATH.length; i++) {
      const [ax, ay] = TARGET_PATH[i - 1];
      const [bx, by] = TARGET_PATH[i];
      const len = Math.hypot(bx - ax, by - ay);
      segs.push({ ax, ay, bx, by, len });
      total += len;
    }
    const ph = ((((timeMs - (target.t0 || 0)) % TARGET_PERIOD) + TARGET_PERIOD) % TARGET_PERIOD) / TARGET_PERIOD;
    let d = (ph < 0.5 ? ph * 2 : 2 - ph * 2) * total;
    for (const s of segs) {
      if (d <= s.len || s === segs[segs.length - 1]) {
        const k = s.len ? Math.min(1, d / s.len) : 0;
        x = s.ax + (s.bx - s.ax) * k;
        y = s.ay + (s.by - s.ay) * k;
        break;
      }
      d -= s.len;
    }
  } else {
    [x, y] = TARGET_SPOTS[(target.spot || 0) % TARGET_SPOTS.length];
  }
  return { x, y, r: TARGET_R, zone: zoneAtY(y) };
}

/**
 * Aim chosen by the computer ("Auto"): aims at a random part of the enemy
 * castle with a random angle and a small error, so it does not always hit.
 */
export function autoAim(side, rnd = Math.random) {
  const from = launchPoint(side);
  const zones = castleZones(enemyOf(side)).filter((z) => z.zone !== 'near');
  const target = zones[Math.floor(rnd() * zones.length)];
  const tx = target.x + target.w / 2;
  const ty = target.y + target.h / 2;
  const dx = Math.abs(tx - from.x);
  const dy = from.y - ty; // positive when the target is higher
  const angle = 35 + rnd() * 25;
  const rad = (angle * Math.PI) / 180;
  // Solve the speed that passes through (dx, dy) at this angle.
  const denom = 2 * Math.cos(rad) ** 2 * (dx * Math.tan(rad) - dy);
  let speed = denom > 0 ? Math.sqrt((GRAVITY * dx * dx) / denom) : MAX_SPEED;
  speed *= 1 + (rnd() - 0.5) * 0.12; // ±6 % error
  return clampAim(angle, speed / MAX_SPEED);
}
