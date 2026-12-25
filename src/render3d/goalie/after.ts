/**
 * THE GOALIE WHEN THE PLAY IS OVER: standing up out of his stance, bent over with his hands on his pads, and the winner at the
 * end of a game, up on his skates with his men round him, a glove for each of them. Shapes only (shapes.ts); pure functions of
 * the seconds, so a seek gives the same picture.
 */
import { blend, EASY, REST, withPart, type Shape, type V } from './shapes'

const sm = (a: number, b: number, x: number): number => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k) }

/** Up on straight legs, chest over his hips, the stick low in front of him and the glove hanging easy. */
export const TALL: Shape = withPart(EASY, {
  hip: [0, 2.94, -0.14], hipR: [0.1, 0, 0], back: [0.1, 0, 0], look: [0, 0.05], eyes: 0,
  glove: { p: [1.08, 2.62, 0.62], g: [0.1, -0.75, 0.6] },
  block: { p: [-1.12, 2.55, 0.7] },
})

/** On both skates (1) or still down on a knee (0): only a standing man straightens or leans on his pads. */
const onFeet = (s: Shape): number => Math.max(0, Math.min(1, Math.min(s.L.flat, s.R.flat)))
/** A body over the legs he has: they stay where his steps put them. */
const over = (s: Shape, body: Shape, k: number): Shape => blend(s, { ...body, hip: [s.hip[0], body.hip[1], body.hip[2]], L: s.L, R: s.R }, k * onFeet(s))

/** His stance straightened by `tall`, or bent over his pads by `rest` (0..1 each). */
export function eased(s: Shape, tall: number, rest: number): Shape {
  const up = tall > 0 ? over(s, TALL, tall) : s
  return rest > 0 ? over(up, { ...REST, eyes: 0 }, rest) : up
}

/** One of his men comes to him: when (s after the horn), and where he is from him (rad off the way he faces, + = his left). */
export interface Tap { at: number; yaw: number }
/** `up` out of the crouch between these seconds after the horn; a tap takes `reach` s out and `back` s home; no two nearer than `apart`. */
export const WINNER = { up: [0.6, 1.9], turn: [0.8, 3], reach: 0.4, back: 0.6, apart: 1.05, near: 7, slow: 4, most: 0.35 } as const

/** When he gives each of them the glove: as they come, one at a time, and round again until `end`. */
export function tapsFor(men: ReadonlyArray<{ came: number; yaw: number }>, end: number): Tap[] {
  const line = [...men].sort((a, b) => a.came - b.came), out: Tap[] = []
  let t = -Infinity
  for (let i = 0; line.length && i < 40; i++) {
    const m = line[i % line.length]!
    t = Math.max(t + WINNER.apart, m.came)
    if (t > end) break
    out.push({ at: t, yaw: m.yaw })
  }
  return out
}

/** The winner `u` s after the horn, from the shape the play left him in. */
export function winner(from: Shape, u: number, taps: readonly Tap[]): Shape {
  const s = blend(from, TALL, sm(WINNER.up[0], WINNER.up[1], u))
  // whom he looks at: from one to the next, never a jump
  let to = 0, had = 0, out = 0, aim = 0
  for (const q of taps) {
    const k = sm(q.at - 0.75, q.at - 0.1, u)
    to += (q.yaw - to) * k
    had = Math.max(had, k)
    const o = sm(q.at - WINNER.reach, q.at, u) * (1 - sm(q.at + 0.1, q.at + WINNER.back, u))
    if (o > out) { out = o; aim = q.yaw }
  }
  const breath = Math.sin(2 * Math.PI * 0.42 * u) * 0.02, w = sm(WINNER.up[0], WINNER.up[1], u)
  // (the glove is on his left: it comes across him only so far)
  const a = Math.max(-0.45, Math.min(1.1, aim)), d: V = [Math.sin(a), 0, Math.cos(a)]
  const give: Shape = {
    ...s, glove: {
      // out from the shoulder with the elbow still bent, the wrist straight behind it, the palm turned in
      p: [0.55 + d[0] * 1.45, 3.45, 0.15 + d[2] * 1.45], c: 0, g: [d[0], 0.25, d[2]], n: [-d[2], 0.1, d[0]], e: [0.8, -0.9, -0.1],
    },
  }
  const g = blend(s, give, 0, 0, out)
  const turn = Math.max(-1.1, Math.min(1.1, to)) * had
  return {
    ...g,
    back: [g.back[0] + breath + 0.07 * out, g.back[1] + 0.22 * turn, g.back[2]],
    look: [g.look[0] + 0.6 * turn * w, g.look[1] + 0.16 * out - breath],
  }
}
