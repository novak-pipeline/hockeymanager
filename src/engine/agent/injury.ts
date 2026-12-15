/**
 * A man hurt in a watched game, on the ice (owner, 2026-12-14). The plan (shared/inGameInjury.ts: about 1 game in 5,
 * which bench, from which second) is unchanged; from that second the injury waits for something to happen to a man of
 * that side who is out there: a hit, a blocked shot, a tangle for the puck. If nothing comes of `windowS` he pulls up
 * on his own. He stays down, play is whistled dead, he gets up and is taken (or skates) to the bench door.
 * agentSim.ts runs it; every draw is from the plan's own rng, so a game without an injury never sees this file.
 */
import type { InjuryCause, InjuryEvent } from '@domain'
import { fragilityWeight } from '@engine/shared/inGameInjury'
import type { Rng } from '@engine/shared/rng'
import type { Body, MoveCmd } from './physics'
import { boardsClamp, routeRoundNet } from './rink'

export const INJURY_PLAY = {
  /** How long (game s) the plan waits for a hit, block or tangle before a non-contact one, and the latest second for that. */
  windowS: 600,
  latestS: 3570,
  /** Hits this hard (HitEvent.force) can hurt a man; chance per event for a sturdy man (x fragilityWeight). */
  hitForce: 0.15,
  chance: { hit: 0.5, boards: 0.5, block: 0.13, tangle: 0.025 },
  /** Non-contact: he has to be moving (ft/s). */
  strideFt: 12,
  /** Share that need help getting off, by what happened. */
  serious: { hit: 0.6, boards: 0.6, block: 0.35, tangle: 0.45, nonContact: 0.4, fight: 0.3 } satisfies Record<InjuryCause, number>,
  /** The whistle: this soon after he goes down when his side has the puck, when it is plainly bad, and at the very latest (s). */
  ownPuckS: 1,
  seriousS: 2.5,
  capS: 14,
  /** He lies there this long after the whistle, then takes this long getting up (s): [light, serious]. */
  lieS: [3, 6.5],
  riseS: [2, 2.6],
  /** Skating to the door (ft/s): bent over on his own / between two team-mates. */
  offV: [8, 6],
  /** A team-mate stands this far off him while he is down; at his side on the way off (ft). */
  standFt: 3.6,
  sideFt: 3.1,
  /** He is at the door, however long it took, after this (s from getting up). */
  walkCapS: 45,
} as const

export interface Hurt {
  b: Body
  /** Seconds (period `now`) he went down, the whistle, when he starts to get up, when he sets off. */
  at: number
  whistleAt: number | null
  riseAt: number
  goAt: number
  serious: boolean
  /** Filled in as it happens (the stream's event). */
  ev: InjuryEvent
  helpers: Body[]
  mass: number
}

/** Does this one hurt him? (the plan's own rng) */
export function hurts(rng: Rng, cause: 'hit' | 'boards' | 'block' | 'tangle', b: Body): boolean {
  return rng.chance(Math.min(0.95, INJURY_PLAY.chance[cause] * fragilityWeight(b.player.ratings.physical.balance)))
}

/** Where the hurt man and the men with him go now (dead time, `now` in the period's seconds). */
export function hurtCmds(h: Hurt, now: number, gate: { x: number; y: number }): Map<Body, MoveCmd> {
  const out = new Map<Body, MoveCmd>()
  const b = h.b
  const walking = now >= h.goAt
  let ux = gate.x - b.x
  let uy = gate.y - b.y
  const n = Math.hypot(ux, uy) || 1
  ux /= n
  uy /= n
  if (walking) {
    const wp = routeRoundNet(b.x, b.y, gate.x, gate.y, b.radius)
    out.set(b, { tx: wp?.x ?? gate.x, ty: wp?.y ?? gate.y, speed: INJURY_PLAY.offV[h.serious ? 1 : 0], arrive: false, urgency: 0.92 })
  } else out.set(b, { tx: b.x, ty: b.y, speed: 0, arrive: true, urgency: 0.5 })
  h.helpers.forEach((o, i) => {
    const side = i === 0 ? 1 : -1
    if (walking && h.serious) {
      // one under each arm, level with him
      const lead = 0.5
      const q = { x: b.x + b.vx * lead - uy * side * INJURY_PLAY.sideFt, y: b.y + b.vy * lead + ux * side * INJURY_PLAY.sideFt }
      const c = boardsClamp(q.x, q.y, 1.6)
      // (no room on the boards side of him: that man comes along behind, not in his way)
      const p = Math.hypot(c.x - q.x, c.y - q.y) > 0.6 ? boardsClamp(b.x - ux * (INJURY_PLAY.sideFt + 0.6), b.y - uy * (INJURY_PLAY.sideFt + 0.6), 1.6) : c
      const d = Math.hypot(p.x - o.x, p.y - o.y)
      out.set(o, { tx: p.x, ty: p.y, speed: Math.min(16, INJURY_PLAY.offV[1] + d * 1.6), arrive: d > 4, urgency: 0.9 })
    } else if (!walking) {
      const q = { x: b.x - uy * side * INJURY_PLAY.standFt, y: b.y + ux * side * INJURY_PLAY.standFt }
      const c = boardsClamp(q.x, q.y, 1.6)
      const p = Math.hypot(c.x - q.x, c.y - q.y) > 0.6 ? boardsClamp(b.x - ux * INJURY_PLAY.standFt, b.y - uy * INJURY_PLAY.standFt, 1.6) : c
      const wp = routeRoundNet(o.x, o.y, p.x, p.y, o.radius)
      const d = Math.hypot(p.x - o.x, p.y - o.y)
      out.set(o, { tx: wp?.x ?? p.x, ty: wp?.y ?? p.y, speed: Math.min(14, 3 + d * 1.1), arrive: !wp, urgency: 0.9, faceX: b.x, faceY: b.y })
    }
  })
  return out
}
