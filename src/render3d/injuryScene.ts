/**
 * A man hurt, in 3D (the agent engine's `injury` event; src/engine/agent/injury.ts). The engine puts him down, keeps
 * him there, and walks him to the bench door; this draws it with the clips and the ragdoll the hits already use: the
 * fall (the ragdoll owns him until he starts to get up), a slow get-up, then bent over all the way off - on his own,
 * or between two team-mates. While he is down the man nearest leans over him. Reads only the stream; decides nothing.
 * (No trainer comes out: there is no such figure on the ice yet; the team-mate stands in for him.)
 */
import type { GameStream, InjuryCause } from '@domain'
import { playAbsT } from '@domain'
import { hitPushDir } from './animCatalog'

export interface InjuryScene {
  id: string
  by: string | null
  cause: InjuryCause
  serious: boolean
  helpers: string[]
  /** Playback s: he goes down, starts to get up, sets off, is off the ice (the next drop when the period ended first). */
  t0: number
  rise: number
  go: number
  off: number
  whistle: number
  /** The push that put him down (world), when there was one. */
  push: { x: number; z: number } | null
}

export function extractInjuries(stream: GameStream): InjuryScene[] {
  const out: InjuryScene[] = []
  for (let i = 0; i < stream.length; i++) {
    const e = stream[i]!
    if (e.type !== 'injury') continue
    const t0 = playAbsT(e)
    let end = t0 + 60
    for (let j = i + 1; j < stream.length; j++) if (stream[j]!.type === 'faceoff') { end = playAbsT(stream[j]!); break }
    let push: InjuryScene['push'] = null
    for (let j = i - 1; j >= 0 && j > i - 12; j--) {
      const h = stream[j]!
      if (h.type === 'hit' && h.on === e.player && h.push) { push = { x: h.push.x, z: h.push.y }; break }
    }
    out.push({
      id: e.player as string, by: (e.byPlayer as string | undefined) ?? null, cause: e.cause, serious: e.severity === 'serious', helpers: (e.helpers ?? []) as string[],
      t0, whistle: t0 + (e.whistleS ?? Infinity), rise: e.riseS !== undefined ? t0 + e.riseS : end, go: e.goS !== undefined ? t0 + e.goS : end, off: e.offS !== undefined ? t0 + e.offS : end, push,
    })
  }
  return out
}

/** The injury on at `t` (from the fall until he is off), or null. */
export function injuryAt(list: readonly InjuryScene[], t: number): InjuryScene | null {
  for (const s of list) if (t >= s.t0 && t <= s.off) return s
  return null
}

export const INJURY_POSE = {
  /** Bent over on the way off: hips down (ft), skates out (ft), trunk over (rad): [light, serious]. */
  drop: [0.4, 0.5],
  widen: 0.12,
  lean: [0.62, 0.65],
  /** His head down with it (rad; braceRig keeps a braced man's eyes up). */
  head: 0.6,
  /** In from getting up (s). */
  inS: 1.2,
  /** The ragdoll has his fall this long; his stick is out of his hands this soon; a helper this near is with him (ft). */
  fallS: 1.5,
  stickS: 0.3,
  nearFt: 6,
  /** The men at his sides are drawn in to this far from him (ft), at most this much each (the engine keeps bodies 2.7 apart). */
  byFt: 2.5,
  sideFt: 2.45,
  levelFt: -0.1,
  pullFt: 1.6,
  /** A fall that nobody knocked him into: how much of a knockdown's launch. */
  kick: 0.3,
} as const

const ss = (u: number): number => { const t = Math.min(1, Math.max(0, u)); return t * t * (3 - 2 * t) }

/** How far bent over he is at `t` (0..1): from getting up until he is off; a man hurt in a fight at once. */
export function bentAt(s: InjuryScene, t: number): number {
  if (t < s.rise || t > s.off) return 0
  return ss((t - s.rise - (s.cause === 'fight' ? 0 : 0.4)) / INJURY_POSE.inS)
}

/** Which way he goes down, and how hard (a hit's own push; else onto his knees the way he was going). */
export function fallOf(s: InjuryScene, facing: number): { clip: string; dx: number; dz: number; force: number; kick: number } {
  if (s.push && (s.cause === 'hit' || s.cause === 'boards')) {
    const d = hitPushDir(s.push.x, s.push.z, facing)
    const clip = { back: 'hit_fall', forward: 'hit_fall_fwd', left: 'hit_fall_side_L', right: 'hit_fall_side_R' }[d]
    return { clip, dx: s.push.x, dz: s.push.z, force: 0.7, kick: 0.8 }
  }
  return { clip: 'hit_fall_fwd', dx: Math.sin(facing), dz: Math.cos(facing), force: 0.3, kick: INJURY_POSE.kick }
}
