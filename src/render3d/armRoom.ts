/**
 * Room for the arms and the stick (docs/handoff/actions.md): with the blade where a pass or a reception needs it, the stick turns about
 * the blade, the hands go up or down and the elbows out, as little as it takes to keep forearms and shaft out of his trunk
 * and legs. Where no such way is, he makes less of the move. Every frame he takes the best small step from where his arms are, judged on
 * this moment and the next, so what is drawn is what was judged and nothing jumps.
 *
 * Everything in feet in the root's frame. swingRig.ts keyRig calls it.
 */
import * as THREE from 'three'
import type { AthleteRig } from './athlete'
import { gapOf, type Cap } from './downClear'

/** Turn of the stick about the blade (rad), hands up (ft), elbows out (the top arm's, the low arm's), and how much less of the move he makes (0..1). */
export type Room = { turn: number; up: number; top: number; low: number; less: number }
export type RoomState = { r: Room; at: number }
export const ARM_ROOM = {
  on: true,
  /** how far ahead he looks (s), and how much more than touching he wants (ft) */
  leadS: 0.05, spare: 0.05,
  /** ...and for the shaft beside his trunk: what comes after the pose slows a quick hand, and a shaft laid against his hip was drawn in it */
  shaft: 0.18,
  /** the most each goes in a sixtieth, how far it goes at all, and what being away from the pose costs (ft of limb inside him) */
  step: { turn: 0.07, up: 0.07, top: 0.3, low: 0.3 }, lo: { turn: -0.8, up: -0.3, top: 0, low: 0 }, hi: { turn: 0.8, up: 1, top: 3, low: 3 },
  price: { turn: 0.05, up: 0.05, top: 0.012, low: 0.012 },
  /** no way out this clear (ft): less of the move, by this much a sixtieth, and back (a passer's blade has to be on the puck when it goes: he comes back to it sooner) */
  clear: 0.03, less: { pass: [0.09, 0.03], take: [0.14, 0.012], /* (a stick foul is seen through: weakened as it landed, the high stick went back down to the ice) */ foul: [0, 1] },
} as const

/** What the forearms (r 0.16) and the shaft (r 0.05) must stay out of. */
export type Body = { chest: THREE.Matrix4; lo: number; hi: number; caps: Cap[] }
const V = (): THREE.Vector3 => new THREE.Vector3()
const TMP = V(), P = V()

export function bodyOf(rig: AthleteRig): Body {
  const B = rig.bones, inv = rig.root.matrixWorld.clone().invert()
  const at = (n: keyof typeof B): THREE.Vector3 => V().setFromMatrixPosition(B[n].matrixWorld).applyMatrix4(inv)
  const chest = inv.clone().multiply(B.chest.matrixWorld).invert()
  const caps: Cap[] = []
  for (const h of ['L', 'R'] as const) { const k = at(`shin_${h}`); caps.push({ a: at(`thigh_${h}`), b: k, r: 0.3 }, { a: k, b: at(`foot_${h}`), r: 0.24 }) }
  const head = at('head')
  caps.push({ a: head, b: V().setFromMatrixColumn(B.head.matrixWorld, 1).transformDirection(inv).normalize().multiplyScalar(0.45).add(head), r: 0.36 })
  return { chest, lo: at('hips').applyMatrix4(chest).y - 0.1, hi: at('neck').applyMatrix4(chest).y, caps }
}

/** How deep a limb from `a` to `b` of radius `r` is in him, summed (ft). The trunk is an oval, 0.6 by 0.4. */
export function depthIn(body: Body, a: THREE.Vector3, b: THREE.Vector3, r: number): number {
  const give = 0.12 - ARM_ROOM.spare
  let d = 0, most = 0
  for (const c of body.caps) d += Math.max(0, r + c.r - give - gapOf(a, b, c.a, c.b, TMP))
  for (let k = 0; k <= 8; k++) {
    P.copy(a).lerp(b, k / 8).applyMatrix4(body.chest)
    if (P.y > body.lo && P.y < body.hi) most = Math.max(most, 1 - Math.hypot(P.x / (0.6 + r - give), P.z / (0.4 + r - give)))
  }
  return d + most * 0.6
}

const A2 = V(), B2 = V()
/** How deep the shaft from `a` to `b` is in his trunk, at its nearest to the middle of him (ft): it passes his hip between any two points one would look at. */
export function shaftDepth(body: Body, a: THREE.Vector3, b: THREE.Vector3, r: number): number {
  A2.copy(a).applyMatrix4(body.chest); B2.copy(b).applyMatrix4(body.chest)
  const dy = B2.y - A2.y, room = r + ARM_ROOM.shaft - 0.12
  let t0 = 0, t1 = 1
  if (Math.abs(dy) < 1e-6) { if (A2.y < body.lo || A2.y > body.hi) return 0 } else {
    const p = (body.lo - A2.y) / dy, q = (body.hi - A2.y) / dy
    t0 = Math.max(0, Math.min(p, q)); t1 = Math.min(1, Math.max(p, q))
    if (t0 >= t1) return 0
  }
  const x = A2.x / (0.6 + room), z = A2.z / (0.4 + room), dx = B2.x / (0.6 + room) - x, dz = B2.z / (0.4 + room) - z
  const t = Math.max(t0, Math.min(t1, -(x * dx + z * dz) / Math.max(1e-9, dx * dx + dz * dz)))
  return Math.max(0, 1 - Math.hypot(x + dx * t, z + dz * t)) * 0.6
}

/** How far each may go for one kind of hold. */
export type Limits = { lo: Record<'turn' | 'up' | 'top' | 'low', number>; hi: Record<'turn' | 'up' | 'top' | 'low', number> }
/**
 * A pass and a reception: the stick turned about its blade toward his stick's side takes the top hand across his chest and past it, and
 * the further it went the worse it was, with no small step back. It never goes that way round.
 */
export const PASS_ROOM: Limits = { lo: { ...ARM_ROOM.lo, turn: 0 }, hi: ARM_ROOM.hi }
const FREE = ['turn', 'up', 'top', 'low'] as const
/** One frame's step: `cost` = feet of limb inside him, now and in a moment, with his arms so. */
export function stepRoom(st: RoomState, cost: (r: Room) => number, dt: number, of: 'pass' | 'take' | 'foul', lim: Limits = ARM_ROOM): Room {
  const f = Math.min(2, dt * 60), r = { ...st.r }
  const price = (x: Room): number => FREE.reduce((s, k) => s + ARM_ROOM.price[k] * Math.abs(x[k]), 0)
  let d = cost(r), least = d + price(r)
  if (f > 0) for (const k of FREE) {
    const from = st.r[k], big = ARM_ROOM.step[k] * f
    let best = from
    // (home at once if there is nothing to keep clear of; else whichever way helps)
    const tries = d < 1e-3 ? (from === 0 ? [] : [from - Math.sign(from) * Math.min(Math.abs(from), big * 0.5)]) : [from + big, from - big, from + big / 2, from - big / 2]
    for (const v of tries) {
      const x = { ...r, [k]: Math.max(lim.lo[k], Math.min(lim.hi[k], v)) }
      const dx = cost(x), cx = dx + price(x)
      if (cx < least - 1e-6) { least = cx; best = x[k]; d = dx }
    }
    r[k] = best
  }
  r.less = Math.max(0, Math.min(1, r.less + (d > ARM_ROOM.clear ? ARM_ROOM.less[of][0] : -ARM_ROOM.less[of][1]) * f))
  st.r = r
  return r
}
export const roomState = (at: number): RoomState => ({ r: { turn: 0, up: 0, top: 0, low: 0, less: 0 }, at })
