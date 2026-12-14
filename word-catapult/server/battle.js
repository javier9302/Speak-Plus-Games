// The catapult battle. The server decides whose turn it is, simulates every
// throw and applies the damage. Browsers only send an angle and a power.

import { simulate, autoAim, clampAim, damageFor, ROCKS, targetPos } from '../public/shared/physics.js';

export class Battle {
  /**
   * @param {(string|{by:string, rock?:string, super?:boolean})[]} teamQueue the kids who won a
   *   throw, in the order they finished (an id, or an entry with a special rock: the Super shot)
   * @param {number} teacherShots throws the teacher won (one per kid who failed)
   * @param {object} [rules] fixed for this battle:
   *   zonePoints, rockMult: {gold, silver, bronze},
   *   wind (-3..3), target ({mode, spot, t0} or null), targetPoints (bonus)
   */
  constructor(teamQueue, teacherShots, rules = {}) {
    this.zonePoints = rules.zonePoints || {};
    this.rockMult = rules.rockMult || {};
    this.wind = rules.wind || 0;
    this.target = rules.target || null;
    this.targetPoints = rules.targetPoints ?? 15;
    this.teamQueue = teamQueue.map((e) => (typeof e === 'string' ? { by: e } : { ...e }));
    this.teacherShots = teacherShots;
    this.turn = null;     // { side: 'team'|'teacher', by: playerId|null }
    this.last = null;     // side of the last throw
    this.busy = false;    // a ball is in the air
    this.done = false;    // no throws left
    this.history = [];    // [{ side, by, zone, damage }]
    this.advance();
  }

  /** Choose the next turn. Sides take turns while both have throws, then the rest are used. */
  advance() {
    const teamLeft = this.teamQueue.length > 0;
    const teacherLeft = this.teacherShots > 0;
    let side = null;
    if (teamLeft && teacherLeft) side = this.last === 'team' ? 'teacher' : 'team';
    else if (teamLeft) side = 'team';
    else if (teacherLeft) side = 'teacher';
    if (!side) {
      this.turn = null;
      this.done = true;
      return;
    }
    this.turn = side === 'team' ? { side, ...this.teamQueue[0] } : { side, by: null };
  }

  /** Use up the current turn (after a throw or a skip). */
  consume() {
    if (!this.turn) return;
    if (this.turn.side === 'team') {
      // Remove this throw (the kid may already be gone if the teacher removed them).
      if (this.teamQueue[0]?.by === this.turn.by) this.teamQueue.shift();
    }
    else this.teacherShots--;
    this.last = this.turn.side;
    this.advance();
  }

  /**
   * Throw for the current turn.
   * @param {{angle:number, power:number}|'auto'} aim
   * @param {'gold'|'silver'|'bronze'} rock the rock of this throw (from the kid's medal)
   * @returns the shot to animate, or null when nothing can be thrown now
   */
  fire(aim, rock = 'silver', now = Date.now()) {
    if (this.busy || !this.turn) return null;
    const { side, by } = this.turn;
    const kind = ROCKS[rock] ? rock : 'silver';
    const mult = this.rockMult[kind] ?? ROCKS[kind].mult;
    const a = aim === 'auto' ? autoAim(side) : clampAim(aim.angle, aim.power);
    // The golden target is on the teacher's castle: only the kids' throws can hit it.
    const targetAt = side === 'team' && this.target ? (t) => targetPos(this.target, now + t * 1000) : null;
    const sim = simulate(side, a.angle, a.power, { r: ROCKS[kind].r, wind: this.wind, targetAt });
    const zone = sim.hit ? sim.hit.zone : null;
    const target = Boolean(sim.hit?.target);
    const base = (zone ? (this.zonePoints[zone] ?? 0) : 0) + (target ? this.targetPoints : 0);
    const damage = damageFor(base, mult);
    this.history.push({ side, by, zone, target, rock: kind, damage });
    return {
      side,
      by,
      aim: a,
      rock: kind,
      points: sim.points, // the path, [x, y] every DT
      hit: zone,
      target,
      base,
      wind: this.wind,
      mult,
      end: sim.end,
      damage,
      durationMs: Math.round(sim.duration * 1000),
    };
  }

  /** Take out every throw of a kid (the teacher removed them). */
  removeKid(id) {
    this.teamQueue = this.teamQueue.filter((e) => e.by !== id);
  }

  info() {
    return {
      turn: this.turn,
      teamLeft: this.teamQueue.length,
      teacherLeft: this.teacherShots,
      busy: this.busy,
      done: this.done,
    };
  }
}
