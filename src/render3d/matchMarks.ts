/**
 * What the agent engine now marks in the stream (src/domain/events.ts, additive 2026-12-13), read for the 3D
 * renderer: the puck ringing the iron (`MissedShotEvent.iron`), a side riding a momentum surge
 * (`FrameEvent.surge`), the shove after a goalie freezes it (`StoppageEvent.scrum`) and the man sent off barking
 * at the referee (`StoppageEvent.jaw`). Pure (no THREE): the times, the people and the levels; the renderer draws
 * them (rink3dRenderer, arena.ringNet, officials.ts).
 */
import type { GameStream } from '@domain'
import { playAbsT } from '@domain'
import { normXtoWorld, normYtoWorld } from './math'

/** A shot off the iron: when the puck got to it (playback s), which net (world x sign), post or bar, how hard (0..1). */
export interface IronHit { t: number; sign: -1 | 1; bar: boolean; amp: number; x: number; z: number }

/** The goal line's world x (ft) and how near it the puck must come for the ring's moment. */
const GOAL_LINE_FT = 89
const IRON_NEAR_FT = 2.5

/**
 * Every shot off the iron with the moment the puck reached it: the first frame within the next 1.5 s that puts the
 * puck at the goal line (else the release plus the flight at the shot's speed).
 */
export function extractIronHits(stream: GameStream): IronHit[] {
  const out: IronHit[] = []
  const open: Array<{ i: number; t0: number; sign: -1 | 1; fallback: number }> = []
  for (const ev of stream) {
    if (ev.type === 'missedShot' && (ev.iron || ev.result === 'post')) {
      const t0 = playAbsT(ev)
      const sign = (ev.target.x < 0 ? -1 : 1) as -1 | 1
      const fx = normXtoWorld(ev.from.x)
      const fz = normYtoWorld(ev.from.y)
      const tx = normXtoWorld(ev.target.x)
      const tz = normYtoWorld(ev.target.y)
      const mph = ev.speedMph ?? 70
      const flight = Math.hypot(tx - fx, tz - fz) / Math.max(20, mph * 1.4667)
      out.push({ t: t0 + flight, sign, bar: ev.iron === 'crossbar', amp: Math.min(1, Math.max(0.35, mph / 90)), x: sign * GOAL_LINE_FT, z: Math.max(-3, Math.min(3, tz)) })
      open.push({ i: out.length - 1, t0, sign, fallback: t0 + flight })
      continue
    }
    if (ev.type !== 'frame' || open.length === 0) continue
    const t = playAbsT(ev)
    const px = normXtoWorld(ev.puck.x)
    const pz = normYtoWorld(ev.puck.y)
    for (let k = open.length - 1; k >= 0; k--) {
      const o = open[k]!
      if (t < o.t0) continue
      if (t > o.t0 + 1.5) { open.splice(k, 1); continue }
      if (Math.abs(px - o.sign * GOAL_LINE_FT) < IRON_NEAR_FT && Math.abs(pz) < 6) {
        out[o.i]!.t = t
        out[o.i]!.z = Math.max(-3, Math.min(3, pz))
        open.splice(k, 1)
      }
    }
  }
  return out.sort((a, b) => a.t - b.t)
}

/** A momentum surge: from / to (playback s) and whose. */
export interface SurgeSpan { t0: number; t1: number; side: 'home' | 'away' }

/** The surge spans of a stream (consecutive frames with the same `surge`; a gap over 1 s ends one). */
export function extractSurges(stream: GameStream): SurgeSpan[] {
  const out: SurgeSpan[] = []
  let cur = null as SurgeSpan | null
  for (const ev of stream) {
    if (ev.type !== 'frame') continue
    const t = playAbsT(ev)
    const s = ev.surge
    if (cur !== null && (s !== cur.side || t - cur.t1 > 1)) { out.push(cur); cur = null }
    if (s) {
      if (cur === null) cur = { t0: t, t1: t, side: s }
      else cur.t1 = t
    }
  }
  if (cur !== null) out.push(cur)
  return out
}

/** Whose surge is on at `t`, or null (binary search over the spans). */
export function surgeAt(spans: readonly SurgeSpan[], t: number): 'home' | 'away' | null {
  let lo = 0
  let hi = spans.length
  while (lo < hi) {
    const m = (lo + hi) >> 1
    if (spans[m]!.t1 < t) lo = m + 1
    else hi = m
  }
  const s = spans[lo]
  return s && s.t0 <= t && t <= s.t1 ? s.side : null
}

/**
 * How a surge reads (0..1 levels; eased over `easeS`): the crowd's lift when the HOME side surges (most of the
 * building is theirs) and when the visitors do (their end of the rink, and a nervous building), and how much the
 * broadcast lens closes on the surging side's attack (share of its width).
 */
export const SURGE = { crowdHome: 0.38, crowdAway: 0.14, tighten: 0.08, easeS: 1.6 } as const

/** A post-whistle scrum: from / to (playback s), the men in it (ids), where (world ft). */
export interface Scrum { t0: number; t1: number; ids: string[]; x: number; z: number }
/** A man sent off barking at the referee: from / to (playback s) and who. */
export interface Jaw { t0: number; t1: number; id: string }

/** The scrums and the jaws of a stream. */
export function extractStoppageBeats(stream: GameStream): { scrums: Scrum[]; jaws: Jaw[] } {
  const scrums: Scrum[] = []
  const jaws: Jaw[] = []
  for (const ev of stream) {
    if (ev.type !== 'whistle') continue
    const t = playAbsT(ev)
    if (ev.scrum && ev.scrum.players.length >= 2) {
      scrums.push({ t0: t, t1: t + ev.scrum.s, ids: ev.scrum.players.map((p) => p as string), x: ev.pos ? normXtoWorld(ev.pos.x) : 0, z: ev.pos ? normYtoWorld(ev.pos.y) : 0 })
    }
    if (ev.jaw) jaws.push({ t0: t, t1: t + ev.jaw.s, id: ev.jaw.player as string })
  }
  return { scrums, jaws }
}

/** 0..1 weight of a beat running t0..t1 at `t`, eased in over `inS` and out over `outS`. */
export function beatWeight(t0: number, t1: number, t: number, inS = 0.35, outS = 0.5): number {
  if (t <= t0 || t >= t1 + outS) return 0
  const a = Math.min(1, (t - t0) / inS)
  const b = Math.min(1, (t1 + outS - t) / outS)
  const k = Math.min(a, b)
  return k * k * (3 - 2 * k)
}

/**
 * Pairs in a scrum: each man with the nearest man of the OTHER side (given each man's side and position); a man
 * whose side has more bodies doubles up on someone. Returns [man, opponent] pairs, every man once as the first.
 */
export function scrumPairs(men: ReadonlyArray<{ id: string; side: 'home' | 'away'; x: number; z: number }>): Array<[string, string]> {
  const out: Array<[string, string]> = []
  for (const m of men) {
    let best: { id: string; d: number } | null = null
    for (const o of men) {
      if (o.side === m.side) continue
      const d = Math.hypot(o.x - m.x, o.z - m.z)
      if (!best || d < best.d) best = { id: o.id, d }
    }
    if (best && best.d < 9) out.push([m.id, best.id])
  }
  return out
}
