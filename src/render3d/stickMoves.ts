/**
 * Stick moves: a pass and the dekes as MOVEMENTS OF THE BLADE over the hold he
 * is already in (owner models, where the stick rides in the hands:
 * rideGrip.ts), instead of separate keyed poses the arms had to blend into and
 * out of. The owner's rule (2026-12-05): an action must read as one motion,
 * never "he went into the pass animation".
 *
 * A move says where the blade's heel is, relative to where the hold has it (on
 * the puck while he carries one), how high it is off the ice and whether the
 * puck is still on it. The rig turns the stick about the top hand to put the
 * blade there and the arms follow (athlete.ts rideGrips). All in his own frame,
 * authored left-handed: +x is his forehand side, +z is ahead of him; feet.
 *
 * Pure (no THREE): tested headless.
 */

export type MoveKind = 'pass' | 'deke_fb' | 'deke_toedrag' | 'deke_fake' | 'deke_wide'

export interface MovePose {
  /** The blade's heel off its hold spot, along the ice (ft). */
  x: number
  z: number
  /** ... and off the ice (ft). */
  lift: number
  /** 0..1: how much of the blade the move has (eases in and out: nothing steps). */
  w: number
  /** The puck is still on the blade (a pass lets it go at its contact time; a deke keeps it). */
  puck: boolean
}

/** Smooth 0..1 between two times. */
const ease = (t: number, t0: number, t1: number): number => {
  if (t1 <= t0) return t >= t1 ? 1 : 0
  const u = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)))
  return u * u * (3 - 2 * u)
}

/** A value keyed at times (ascending), eased between the keys and held outside them. */
function keyed(t: number, keys: ReadonlyArray<readonly [number, number]>): number {
  if (keys.length === 0) return 0
  if (t <= keys[0]![0]) return keys[0]![1]
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i]!
    if (t <= t1) {
      const [t0, v0] = keys[i - 1]!
      return v0 + (v1 - v0) * ease(t, t0, t1)
    }
  }
  return keys[keys.length - 1]![1]
}

/**
 * How far the blade travels in a pass (ft): drawn back behind the puck, through
 * it, and on toward the man it is going to, the stick finishing low and pointed
 * at him. How hard it is passed stretches all of it a little.
 */
export const PASS_MOVE = { back: 1.15, through: 0.35, finish: 1.9, lift: 0.42, drawS: 0.09 } as const
/** A deke's reach across him (forehand to backhand), out wide, and the toe drag's reach and pull (ft). */
export const DEKE_MOVE = { across: 2.1, wide: 1.5, reach: 0.9, pull: 1.0, fake: 0.55 } as const

/**
 * The blade `t` seconds into a move that lasts `dur` and whose moment (the
 * puck leaving on a pass, the blade crossing the man on a deke) is at
 * `contact`. `dir` is the way a pass goes, in his frame (unit; ignored by the
 * dekes). Before 0 and after `dur` the move has nothing (w = 0).
 */
export function movePose(kind: MoveKind, t: number, contact: number, dur: number, dir: { x: number; z: number } = { x: 0, z: 1 }, power = 1): MovePose {
  const c = Math.max(0.06, contact)
  const end = Math.max(c + 0.2, dur)
  if (t <= 0 || t >= end) return { x: 0, z: 0, lift: 0, w: 0, puck: t <= 0 }
  // after the moment: 0..1 across what is left of the move
  const after = (u: number): number => c + (end - c) * u
  const w = Math.min(ease(t, 0, Math.min(0.07, c * 0.5)), 1 - ease(t, after(0.62), end))
  if (kind === 'pass') {
    const k = 0.85 + 0.3 * Math.min(1.5, Math.max(0, power))
    const s = keyed(t, [
      [0, 0],
      [Math.max(c * 0.35, c - PASS_MOVE.drawS), -PASS_MOVE.back * k],
      [c, PASS_MOVE.through],
      [after(0.36), PASS_MOVE.finish * k],
      [after(0.6), PASS_MOVE.finish * k],
      [end, 0],
    ])
    const lift = keyed(t, [[c, 0], [after(0.36), PASS_MOVE.lift], [after(0.6), PASS_MOVE.lift], [end, 0]])
    return { x: dir.x * s, z: dir.z * s, lift, w, puck: t < c }
  }
  if (kind === 'deke_wide') {
    // out to his forehand side round the man, and back in front of him
    const x = keyed(t, [[0, 0], [c, DEKE_MOVE.wide], [after(0.3), DEKE_MOVE.wide * 0.9], [end, 0]])
    const z = keyed(t, [[0, 0], [c, 0.35], [end, 0]])
    return { x, z, lift: 0, w, puck: true }
  }
  if (kind === 'deke_toedrag') {
    // reached out ahead, then the toe pulls it back and in across his feet
    const z = keyed(t, [[0, 0], [c * 0.55, DEKE_MOVE.reach], [c, -DEKE_MOVE.pull], [after(0.35), -DEKE_MOVE.pull * 0.5], [end, 0]])
    const x = keyed(t, [[0, 0], [c * 0.55, 0.2], [c, -0.9], [after(0.35), -0.6], [end, 0]])
    return { x, z, lift: 0, w, puck: true }
  }
  if (kind === 'deke_fake') {
    // the body sells it: the blade only shows the puck one way and takes it the other
    const x = keyed(t, [[0, 0], [c * 0.6, DEKE_MOVE.fake], [c, -DEKE_MOVE.fake * 1.4], [after(0.4), -0.2], [end, 0]])
    return { x, z: 0, lift: 0, w, puck: true }
  }
  // deke_fb: forehand to backhand, across his body, and back to the forehand as he goes by
  const x = keyed(t, [[0, 0], [c * 0.3, 0.3], [c, -DEKE_MOVE.across], [after(0.3), -DEKE_MOVE.across * 0.85], [end, 0]])
  const z = keyed(t, [[0, 0], [c * 0.3, 0.25], [c, -0.3], [end, 0]])
  return { x, z, lift: 0, w, puck: true }
}
