/**
 * THE GOALIE SHOOTS: he has stopped the puck, their net is empty, and he goes for it. Both hands on the stick (the catching glove closes
 * round the shaft under the blocker hand), his blocker shoulder toward the far net, the blade back along the ice, through the puck and up
 * after it. When it goes in: both arms up, and he goes out to meet his men (after.ts has the glove for each of them).
 * Shapes only; night.ts says when, and keeps his feet where they are.
 */
import { EASY, STAND, withPart, type Shape, type V } from './shapes'

/** Seconds from the moment the puck leaves him: both hands on, the blade back, through, up after it, the glove off again, done. */
export const SHOOT_S = { hands: -0.42, back: -0.14, through: 0.15, up: 0.36, watch: 1.15, done: 1.9 } as const
/** He turns his side to it by so much (rad, to his left) over `take` s from `from`, and out of it with the shot. */
export const SHOOT_TURN = { by: 0.8, from: -1.2, take: 0.6, out: -0.08, back: 0.5 } as const
/** The blade goes this far back and through (ft); `mid` = from its heel to its middle. */
const SWING = { back: 1.6, through: 1.75, mid: 0.45 } as const

const add = (a: V, d: V, k: number, y = 0): V => [a[0] + d[0] * k, a[1] + y, a[2] + d[2] * k]
const lie = Math.hypot

/**
 * The keys of a shot. `puck(s)` and `aim(s)`: where the puck lies and the way to their net, `s` seconds from the shot, in his own frame.
 */
export function shotKeys(puck: (s: number) => V, aim: (s: number) => V): Array<{ at: number; take: number; shape: Shape }> {
  const S = SHOOT_S
  /** `along` = the blade that far on from the puck (ft), `y` over the ice; `top` = the upper hand, `open` = how far the face is laid open for its wrist (rad). */
  const at = (s: number, along: number, y: number, ice: number, body: Parameters<typeof withPart>[1], top: V, open: number, elbow: V): Shape => {
    const p = puck(s), a = aim(s), n = lie(a[0], a[2]) || 1, d: V = [a[0] / n, 0, a[2] / n]
    // (the blade stands square to the way it goes, toe away from him)
    const toe: V = [d[2], 0, -d[0]]
    const heel: V = add(add([p[0], 0.02, p[2]], toe, -SWING.mid), d, along, y)
    const co = Math.cos(open), si = Math.sin(open), face: V = [d[0] * co - d[2] * si, 0, d[2] * co + d[0] * si]
    // (his top hand as far up the shaft as the blade is off)
    const grip = Math.max(0.3, Math.min(1.5, lie(heel[0] - top[0], top[1] - 0.25 - heel[1], heel[2] - top[2]) - 2.3))
    return withPart(EASY, {
      hip: [0, 2.72, -0.35], hipR: [0.4, 0, 0], back: [0.3, 0, 0], grip, two: 1, eyes: 1, ...body,
      heel, ice, block: { p: top, c: 0, n: face, g: [-0.2, -0.5, 0.8], e: elbow }, glove: { e: [1, -0.6, -0.1] },
    })
  }
  const back = at(S.back, -SWING.back, 0, 1, { hip: [0.3, 2.62, -0.4], hipR: [0.4, 0.22, 0.05], back: [0.34, 0.4, 0.08] }, [-0.68, 3.28, 0.56], 0.36, [-1.6, 0.2, 1.3])
  const through = at(S.through, SWING.through, 0.45, 0.25, { hip: [-0.2, 2.75, -0.1], hipR: [0.36, -0.2, -0.06], back: [0.26, -0.35, -0.05] }, [-1.55, 3.5, 1.75], -0.17, [-0.5, 0.2, 0])
  const up = at(S.through, SWING.through + 0.9, 1.5, 0, { hip: [-0.2, 2.95, -0.05], hipR: [0.24, -0.22, -0.05], back: [0.12, -0.35, 0] }, [-1.13, 3.33, 1.84], -0.16, [-0.9, 0.2, 0.2])
  return [
    { at: S.hands, take: 0.36, shape: at(S.hands, -0.85, 0, 1, {}, [-1.39, 3.07, 1.50], -0.35, [-0.0, -0.0, -0.3]) },
    { at: S.back, take: 0.27, shape: back },
    { at: S.through, take: S.through - S.back, shape: through },
    { at: S.up, take: 0.21, shape: up },
    // (he holds it a moment, and stands up to see where it goes)
    { at: S.watch, take: 0.6, shape: withPart(STAND, { back: [0.08, 0, 0] }) },
  ]
}

/** It is in: both arms up (s after the goal), `beats` pumps of the glove, and down again for his men. */
export const CHEER_S = { from: 0.25, up: 0.75, beats: 3, each: 0.42, down: 2.9 } as const
export function cheerKeys(): Array<{ at: number; take: number; shape: Shape | null }> {
  const C = CHEER_S
  const arms = (y: number): Shape => withPart(STAND, {
    hip: [0, 3.22, -0.05], hipR: [0.06, 0, 0], back: [-0.06, 0, 0], look: [0, -0.12], eyes: 0.3, grip: 0,
    glove: { p: [1.35, 5.95 + y, 0.55], c: 0, g: [0.15, 1, 0.1], n: [0, 0, 1], e: [1, -0.3, 0.1] },
    // (the stick stands up out of his fist, the blade over his head)
    block: { p: [-1.4, 5.7 + y, 0.55], c: 0, g: [-0.1, 1, 0.1], n: [-0.4, 0, 1], e: [-1, -0.3, 0.1] }, heel: [-1.9, 8.2 + y, 0.9], ice: 0,
  })
  const out: Array<{ at: number; take: number; shape: Shape | null }> = [{ at: C.up, take: C.up - C.from, shape: arms(0) }]
  for (let i = 0; i < C.beats; i++) out.push({ at: C.up + (i + 0.5) * C.each, take: C.each / 2, shape: arms(-0.5) }, { at: C.up + (i + 1) * C.each, take: C.each / 2, shape: arms(0) })
  out.push({ at: C.down, take: 0.7, shape: null })
  return out
}
