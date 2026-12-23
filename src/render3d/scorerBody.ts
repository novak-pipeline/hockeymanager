/**
 * The body under a scorer's gesture (scorerGesture.ts moves the arms and the trunk only, over legs that just stood there):
 * he sinks as he winds up, comes up with the arm, and rides a skate or drives a knee by what the reaction is. Hips, knees
 * and the one free skate, before the stick is placed (preStick); his glide (goalGlide.ts) and his grip are untouched.
 * The knee slide has a clip of its own and the quiet tap stays quiet.
 */
import type { Reaction } from './goalGather'

export type ScorerBody = { drop: number; widen: number; lean: number; ahead: number; kick: number }

const s01 = (u: number): number => { const x = Math.max(0, Math.min(1, u)); return x * x * (3 - 2 * x) }
/** Up from t0 to its peak, held, and gone by t1 (s after the goal). */
const beat = (t: number, t0: number, peak: number, hold: number, t1: number): number => s01((t - t0) / (peak - t0)) * (1 - s01((t - hold) / (t1 - hold)))

/** Sink (the wind-up) and rise (with the arm), one per pump. */
const FIRST = { sink: [1.0, 1.36, 1.4, 1.78], rise: [1.4, 1.86, 2.0, 2.5] } as const
const SECOND = { sink: [1.98, 2.26, 2.3, 2.62], rise: [2.28, 2.66, 2.78, 3.3] } as const
const LONG = [1.4, 1.95, 2.55, 3.4] as const

/** How far the reaction's body leads his legs (AthleteRig.bodyLed): in as he winds up, out before the group is on him. */
export const scorerLead = (t: number): number => s01((t - 1) / 0.3) * (1 - s01((t - 3.1) / 0.4))

export function scorerBody(kind: Reaction, t: number): ScorerBody | null {
  if (kind === 'knee' || kind === 'tap' || t <= 1 || t >= 3.5) return null
  const sink = beat(t, ...FIRST.sink)
  const up = beat(t, ...FIRST.rise)
  const long = beat(t, ...LONG)
  switch (kind) {
    // both arms up: a deep dip, then as tall as he gets, chest open
    case 'raise': return { drop: 0.55 * sink - 0.34 * long, widen: 0.12 * sink + 0.1 * long, lean: 0.2 * sink - 0.1 * long, ahead: 0.12 * long, kick: 0 }
    // two pumps, a dip before each and the free leg driving up behind it
    case 'double': {
      const sink2 = beat(t, ...SECOND.sink)
      const up2 = beat(t, ...SECOND.rise)
      return { drop: 0.5 * sink - 0.2 * up + 0.42 * sink2 - 0.16 * up2, widen: 0.1 * (sink + sink2), lean: 0.2 * sink + 0.16 * sink2, ahead: 0.1 * (up + up2), kick: 0.62 * up + 0.5 * up2 }
    }
    // one big punch off one skate
    case 'punch': return { drop: 0.55 * sink - 0.05 * up, widen: 0.08 * sink, lean: 0.24 * sink + 0.08 * up, ahead: 0.24 * up, kick: 0.85 * up }
    // arms out, riding one skate with the other trailing
    case 'wide': return { drop: 0.3 * sink + 0.12 * long, widen: 0, lean: 0.1 * sink + 0.2 * long, ahead: 0.3 * long, kick: 0.95 * long }
    // picks out his passer, sat low and wide
    case 'point': return { drop: 0.25 * sink + 0.34 * long, widen: 0.26 * long, lean: 0.12 * sink, ahead: -0.08 * long, kick: 0 }
    case 'salute': return { drop: 0.2 * sink - 0.3 * long, widen: -0.05 * long, lean: 0.08 * sink - 0.05 * long, ahead: 0.06 * long, kick: 0 }
  }
}
