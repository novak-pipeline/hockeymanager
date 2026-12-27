/**
 * W3 S7: where the puck will be over the next moments, read off the stream
 * (a watched game's stream is complete before the picture starts). The
 * broadcast camera holds these inside its frame too, so a pass, a rim or a
 * clear starts the pan before the puck gets there. Stops at a stoppage: the
 * next piece of play is the director's cut, not a pan.
 */
import type { MatchTimeline } from '@render2d/timeline'
import { normXtoWorld, normYtoWorld } from '../math'
import type { DeadWindow } from './stoppages'

/** Look-ahead offsets, game seconds. */
export const CAMERA_AHEAD_S: readonly number[] = [0.2, 0.4, 0.6, 0.8, 1.0]

export function puckAhead(tl: MatchTimeline, dead: readonly DeadWindow[], t: number, offs: readonly number[] = CAMERA_AHEAD_S): Array<{ x: number; y: number; z: number }> {
  const out: Array<{ x: number; y: number; z: number }> = []
  // the next stoppage after t ends the look-ahead
  let stop = Infinity
  for (const d of dead) {
    if (d.from > t) {
      stop = d.from
      break
    }
  }
  for (const o of offs) {
    if (t + o >= stop || t + o > tl.duration) break
    const s = tl.sampleAt(t + o)
    if (!s) break
    out.push({ x: normXtoWorld(s.puck.x), y: s.puckZ ?? 0, z: normYtoWorld(s.puck.y) })
  }
  return out
}

/** The operator's path: the play averaged over this long either side of a moment slightly ahead of now (game s). */
export const CAMERA_PATH = { leadS: 0.45, halfS: 0.9, steps: 9 } as const

/**
 * AN OPERATOR DOES NOT KNOW A TURNOVER IS COMING. The path above is read off the finished tape, so the camera used to turn
 * with (or before) a pass that was picked off. Until `lateS` after the puck changes sides the path sees no further than
 * the steal, then catches up over `catchS`. The puck itself stays in the picture: the framing rules see to that.
 */
export const TURNOVER = { lateS: 0.08, catchS: 0.4 } as const

const turnoverCache = new WeakMap<MatchTimeline, number[]>()
/** When the puck went from one side's stick to the other's (absolute s). */
export function turnovers(tl: MatchTimeline): number[] {
  const had = turnoverCache.get(tl)
  if (had) return had
  const out: number[] = []
  let side: 0 | 1 | -1 = 0
  for (let t = 0; t < tl.duration; t += 0.1) {
    const s = tl.sampleAt(t)
    const c = s?.carrier as string | null | undefined
    if (!s || !c) continue
    const own = s.homeIds?.some((q) => (q as string | undefined) === c) ? 1 : s.awayIds?.some((q) => (q as string | undefined) === c) ? -1 : 0
    if (own === 0) continue
    if (side !== 0 && own !== side) out.push(t)
    side = own
  }
  turnoverCache.set(tl, out)
  return out
}

/** The pregame runs on the game's own timeline with its show in front: the same turnovers, not counted twice. */
export function sameTurnovers(tl: MatchTimeline, as: MatchTimeline): void { turnoverCache.set(tl, turnovers(as)) }

/** How far down the tape the operator can see at `t` as far as turnovers go (absolute s). */
export function seesTo(steals: readonly number[], t: number): number {
  const T = TURNOVER
  let lo = 0
  let hi = steals.length
  while (lo < hi) {
    const m = (lo + hi) >> 1
    if (steals[m]! + T.lateS + T.catchS <= t) lo = m + 1
    else hi = m
  }
  const s = steals[lo]
  if (s === undefined) return Infinity
  const k = (t - s - T.lateS) / T.catchS
  return s + Math.max(0, k) * (T.lateS + T.catchS + CAMERA_PATH.leadS + CAMERA_PATH.halfS)
}

/**
 * Where the play is, evened out over the moments around now: the man with the puck, or the puck. A camera that follows
 * this starts a turn before the pass and is already slowing when it arrives, so its fastest turns are slower. Never
 * looks across a stoppage.
 */
export function cameraPath(tl: MatchTimeline, dead: readonly DeadWindow[], t: number): { x: number; z: number } | null {
  let lo = -Infinity
  let hi = tl.duration
  for (const d of dead) {
    if (d.to <= t) lo = d.to
    else if (d.from > t) {
      hi = Math.min(hi, d.from)
      break
    }
  }
  const P = CAMERA_PATH
  hi = Math.min(hi, Math.max(lo + 0.02, seesTo(turnovers(tl), t)))
  let x = 0
  let z = 0
  let sum = 0
  for (let i = 0; i < P.steps; i++) {
    const u = (2 * (i + 1)) / (P.steps + 1) - 1
    const s = tl.sampleAt(Math.max(lo, Math.min(hi - 0.01, t + P.leadS + u * P.halfS)))
    if (!s) continue
    const c = s.carrier as string | null
    const h = c ? (s.homeIds?.findIndex((q) => (q as string | undefined) === c) ?? -1) : -1
    const a = c && h < 0 ? (s.awayIds?.findIndex((q) => (q as string | undefined) === c) ?? -1) : -1
    const p = (h >= 0 ? s.home[h] : a >= 0 ? s.away[a] : undefined) ?? s.puck
    const w = 1 + Math.cos(Math.PI * u)
    x += normXtoWorld(p.x) * w
    z += normYtoWorld(p.y) * w
    sum += w
  }
  return sum > 0 ? { x: x / sum, z: z / sum } : null
}
