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

// Damage per zone. The tower is the small target on top, so it hurts most.
// Balanced with the castle life (see LIFE_PER_KID in server/game.js): with 4 kids
// a castle lasts about 7–8 rounds; one tower hit takes 10 %.
export const DAMAGE = { tower: 10, wall: 6, base: 4 };

// Zones of the castle on the RIGHT side (teacher). The left castle is a mirror.
const RIGHT_ZONES = [
  { zone: 'tower', x: 858, y: 236, w: 48, h: 86 },
  { zone: 'wall',  x: 826, y: 322, w: 112, h: 68 },
  { zone: 'base',  x: 806, y: 390, w: 152, h: 50 },
];

const mirror = (r) => ({ ...r, x: WORLD.w - r.x - r.w });

/** Castle rectangles for a side: 'team' (left) or 'teacher' (right). */
export function castleZones(side) {
  return side === 'teacher' ? RIGHT_ZONES.map((r) => ({ ...r })) : RIGHT_ZONES.map(mirror);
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
 * @param {number} [limit] stop after this many seconds (used by the aim preview)
 * @returns {{points: number[][], hit: null|{zone:string,x:number,y:number}, end:{x:number,y:number}, duration:number}}
 *   points is a flat list of [x, y] every DT seconds.
 */
export function simulate(side, angle, power, limit = MAX_TIME) {
  const aim = clampAim(angle, power);
  const dir = side === 'team' ? 1 : -1;
  const rad = (aim.angle * Math.PI) / 180;
  const speed = aim.power * MAX_SPEED;
  let { x, y } = launchPoint(side);
  let vx = Math.cos(rad) * speed * dir;
  let vy = -Math.sin(rad) * speed;
  const targets = castleZones(enemyOf(side));
  const points = [[x, y]];
  let t = 0;
  let hit = null;

  while (t < limit) {
    vy += GRAVITY * DT;
    x += vx * DT;
    y += vy * DT;
    t += DT;
    points.push([Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
    // First zone in the list wins: the tower is checked before the wall and the base.
    const z = targets.find((r) => circleHitsRect(x, y, BALL_R, r));
    if (z) { hit = { zone: z.zone, x, y }; break; }
    if (y + BALL_R >= WORLD.ground) { y = WORLD.ground - BALL_R; points[points.length - 1] = [x, y]; break; }
    if (x < -60 || x > WORLD.w + 60) break;
  }
  return { points, hit, end: { x, y }, duration: t };
}

/**
 * Aim chosen by the computer ("Auto"): aims at a random part of the enemy
 * castle with a random angle and a small error, so it does not always hit.
 */
export function autoAim(side, rnd = Math.random) {
  const from = launchPoint(side);
  const zones = castleZones(enemyOf(side));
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
