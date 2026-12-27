/**
 * The arms of a man without the puck go with his push: hands and stick swing, both gloves on the shaft.
 *
 * Measured on NHL film (docs/handoff/legs.md, 44 stretches): a hand travels 1.0 ft forward and back against the neck in 0.6 s at an even
 * pace, 1.3 ft speeding up and at top speed. The hand on the PUSHING side goes forward, most about a tenth of a second before the skate
 * is furthest back; the other one goes back. Ours stood still (0.4 ft), and the top hand went the wrong way.
 *
 * WHEN they go is the stride's own push (motion/core.ts beat), never a clock: no push, no swing. Pure: armDrive.test.ts.
 */
import type { HabitInput } from './skaterHabits'
import type { Spring } from './springs'

/** How much of the swing an easy stride has, from what speed to what speed it grows (ft/s), how far men differ, how fast it comes, goes, and goes when the puck
 *  calls him (half-lives, s), how far ahead of the skate the hands go (s), and how much more his shoulders turn against his hips (motion/core.ts `arms`, at most `turnMost`). */
export const ARM_DRIVE = { easy: 0.8, speedFt: [5, 17], own: 0.22, upHl: 0.16, downHl: 0.4, calledHl: 0.13, leadS: 0.27, turn: 0.4, turnMost: 1 } as const

/** How far his arms go, 0..1 and a little over for a man who pumps hard: more the harder he works and the faster he goes, nothing when the puck is his or on its way to him, little going backward. */
export function armDrive(own: number, i: Pick<HabitInput, 'drive' | 'speedFt' | 'involved' | 'backward' | 'dead'>): number {
  if (i.involved) return 0
  const k = (x: number): number => Math.min(1, Math.max(0, x))
  const t = k((i.speedFt - ARM_DRIVE.speedFt[0]) / (ARM_DRIVE.speedFt[1] - ARM_DRIVE.speedFt[0]))
  return (1 + ARM_DRIVE.own * (2 * own - 1)) * (ARM_DRIVE.easy + (1 - ARM_DRIVE.easy) * k(i.drive)) * t * t * (3 - 2 * t) * (1 - 0.8 * k(i.backward)) * (i.dead ? 0.6 : 1)
}

/** His arms are loose: they go a little past where the push takes them, and when he stops pushing they swing out over a push or so (rad/s, damping). */
const LOOSE = { rate: 12, damp: 0.42 }
/** His arms' own swing after the beat of his push. */
export function loosely(s: Spring, beat: number, dt: number): number {
  const n = Math.max(1, Math.ceil(dt / 0.006)), h = Math.min(dt, 0.25) / n
  for (let k = 0; k < n && dt > 0; k++) { s[1] += h * LOOSE.rate * (LOOSE.rate * (beat - s[0]) - 2 * LOOSE.damp * s[1]); s[0] += h * s[1] }
  return s[0]
}

/** At a full push: how far the hold turns about him (rad), the top hand's own way back and forward on it (ft), the shaft's turn across him and out (rad), how far the blade comes up at the outer end (ft), how soon a small push has it all,
 *  and how far back a glove may go beside his trunk (ft) once it is this wide of its middle (ft). `own`: 0..1, his way of doing it. */
export const PUMP = { hold: 0.7, pull: 0.68, across: 0.6, out: 0.42, lift: 0.3, soon: 1.9, beside: 1.1, wideFt: [0.75, 1.1] } as const

/**
 * Where a push has the two-handed hold (his own frame, authored left-handed: + turn = toward his left, the blade side). `beat`: + = the
 * blade-side leg out: the low hand goes forward and the top hand back, the stick across in front of him; the other leg, the other way round.
 * He carries it lying about 45 degrees out to that side: across means in front of him, never straight ahead of him (a lance).
 */
export function pump(swing: number, beat: number, own = 0.5): { turn: number; back: number; shaft: number; beside: number; lift: number } {
  // (an ordinary push has most of the swing already, a big one or two at once no more than all of it)
  const p = swing * Math.tanh(PUMP.soon * beat)
  // (some pump the arm forward and back, others swing the stick from side to side)
  const arm = 0.75 + 0.5 * own, stick = 1.25 - 0.5 * own
  return { turn: -PUMP.hold * p, back: PUMP.pull * p * arm, shaft: -p * (p > 0 ? PUMP.across : PUMP.out) * stick, beside: PUMP.beside * Math.abs(p), lift: PUMP.lift * Math.max(0, -p) ** 2 }
}
