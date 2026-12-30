/**
 * Does a goalie look like a man? His bones as drawn, measured: how far his trunk folds and twists, his neck, what his wrists do, where his
 * glove is, how it moves, and what of him is inside himself, a post, the bar or the net. For the tests and the harness.
 */
import * as THREE from 'three'
import type { AthleteRig } from '../athlete'
import { bodyOf, depthIn } from '../armRoom'
import { gloveMiddle, SLAB } from './goalieRig'
import type { Night } from './night'

/** What he is at. */
export type Moment = 'beaten' | 'save' | 'cover' | 'post' | 'down' | 'whistle' | 'ready' | 'far'
export type Fault = 'lean' | 'twist' | 'neck' | 'headIron' | 'trunkIron' | 'gloveIron' | 'blockIron' | 'wristL' | 'wristR' | 'rollL' | 'rollR' | 'gloveUp' | 'gloveBack' | 'elbowL' | 'elbowR' | 'jumpL' | 'jumpR' | 'spinL' | 'spinR' | 'gloveBody' | 'glovePad' | 'blockBody' | 'blockPad' | 'gloveShut'
/** Where each begins (degrees, ft, ft/s, degrees a second). */
export const LIMIT: Readonly<Record<Fault, number>> = {
  lean: 62, twist: 42, neck: 78, headIron: 0.05, trunkIron: 0.08, gloveIron: 0.08, blockIron: 0.08, wristL: 60, wristR: 65, rollL: 95, rollR: 95, gloveUp: 0.1, gloveBack: 0,
  elbowL: 138, elbowR: 138, jumpL: 26, jumpR: 26, spinL: 720, spinR: 720, gloveBody: 0.1, glovePad: 0.12, blockBody: 0.1, blockPad: 0.12, gloveShut: 60,
}
/** In the flight of a shot a hand is thrown: this many times as fast. */
const THROWN = 2.4

export interface Look { v: Record<Fault, number>; hand: { L: THREE.Vector3; R: THREE.Vector3; ql: THREE.Quaternion; qr: THREE.Quaternion } }
const V = (): THREE.Vector3 => new THREE.Vector3(), DEG = 180 / Math.PI
const W1 = V(), W2 = V(), T = V(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), EU = new THREE.Euler()

/** How near (ft) a point is to the iron and the cord of the net at that end. */
export function toNet(x: number, y: number, z: number, line = 89): number {
  const d = Math.abs(x) - line, h = Math.max(0, Math.min(4, y))
  let near = Infinity
  for (const s of [-3, 3]) near = Math.min(near, Math.hypot(d, y - h, z - s) - 0.1)
  near = Math.min(near, Math.hypot(d, y - 4, Math.max(0, Math.abs(z) - 3)) - 0.1)
  if (d > -0.7) for (let i = 0, px = 0, pz = 0; i <= 16; i++) {
    const a = (Math.PI * i) / 16, k = Math.sin(a), f = 1 - h / 4, cx = k * 1.7 * (1 - f) + Math.pow(Math.max(0, k), 0.55) * 3.6 * f, cz = -Math.cos(a) * (3 + 0.25 * k * f)
    if (i) { const ux = cx - px, uz = cz - pz, u = Math.max(0, Math.min(1, ((d - px) * ux + (z - pz) * uz) / (ux * ux + uz * uz))); near = Math.min(near, Math.hypot(d - px - ux * u, z - pz - uz * u, y - h)) }
    px = cx; pz = cz
  }
  return near
}

/** Him as he stands on his bones (their world matrices up to date); `puck` in the world. `was` = the picture `dt` s before. */
export function lookOf(rig: AthleteRig, puck: { x: number; y: number; z: number }, was: Look | null, dt: number): Look {
  const B = rig.bones, at = (n: keyof typeof B, o = V()): THREE.Vector3 => o.setFromMatrixPosition(B[n].matrixWorld), turn = (n: keyof typeof B): THREE.Quaternion => B[n].getWorldQuaternion(new THREE.Quaternion())
  const v = Object.fromEntries(Object.keys(LIMIT).map((k) => [k, 0])) as Record<Fault, number>
  const chest = turn('chest'), hips = turn('hips'), head = turn('head'), root = rig.root.quaternion.clone().invert()
  v.lean = W1.set(0, 1, 0).applyQuaternion(chest).angleTo(W2.set(0, 1, 0)) * DEG
  v.twist = Math.abs(EU.setFromQuaternion(Q.copy(hips).invert().multiply(chest), 'YXZ').y) * DEG
  EU.setFromQuaternion(Q.copy(chest).invert().multiply(head), 'YXZ')
  // (a neck turns further than it nods or tips)
  v.neck = Math.max(Math.abs(EU.y), Math.abs(EU.x) * 1.35, Math.abs(EU.z) * 1.7) * DEG
  const skull = B.head.localToWorld(T.set(0, 0.3, 0.05)); v.headIron = 0.4 - toNet(skull.x, skull.y, skull.z)
  for (const [x, y] of [[0, 0.2], [0.42, 0.2], [-0.42, 0.2], [0, 0.75], [0.5, 0.75], [-0.5, 0.75]] as const) { B.chest.localToWorld(T.set(x, y, 0)); v.trunkIron = Math.max(v.trunkIron, 0.38 - toNet(T.x, T.y, T.z)) }
  const body = bodyOf(rig), inv = rig.root.matrixWorld.clone().invert(), cinv = B.chest.matrixWorld.clone().invert(), hand = { L: V(), R: V(), ql: new THREE.Quaternion(), qr: new THREE.Quaternion() }
  // (his thighs and shins are his pads: those are looked at below; and his head)
  body.caps = body.caps.slice(-1)
  for (const k of ['L', 'R'] as const) {
    const sh = at(`upperarm_${k}`), el = at(`forearm_${k}`), wr = at(`hand_${k}`), hq = turn(`hand_${k}`), fq = turn(`forearm_${k}`), up = el.clone().sub(sh), fo = wr.clone().sub(el)
    const mid = k === 'L' ? gloveMiddle(rig, V()) : B.hand_R.localToWorld(new THREE.Vector3(-0.2, -0.3, 0)), s = k === 'L' ? 'glove' : 'block'
    const bent = up.angleTo(fo) * DEG
    v[`elbow${k}`] = bent
    Q.copy(fq).invert().multiply(hq)
    const roll = Math.abs(2 * Math.atan2(Q.y, Q.w)); v[`roll${k}`] = bent < 25 ? 0 : (roll > Math.PI ? 2 * Math.PI - roll : roll) * DEG
    v[`wrist${k}`] = W1.set(0, -1, 0).applyQuaternion(hq).angleTo(fo) * DEG
    v[`${s}Iron`] = 0.28 - toNet(mid.x, mid.y, mid.z)
    v[`${s}Body`] = depthIn(body, W1.copy(mid).applyMatrix4(inv), W2.copy(mid).applyMatrix4(inv), 0.25)
    for (const g of ['L', 'R'] as const) {
      const p = T.copy(mid).applyMatrix4(Mi.copy(B[`shin_${g}`].matrixWorld).invert()), r = 0.2
      v[`${s}Pad`] = Math.max(v[`${s}Pad`], Math.min(SLAB.half + r - Math.abs(p.x), SLAB.top + r - p.y, p.y - SLAB.low + r, SLAB.front + r - p.z, p.z - SLAB.back + r))
    }
    const c = mid.clone().applyMatrix4(cinv).sub(sh.clone().applyMatrix4(cinv))
    if (k === 'L') {
      v.gloveUp = c.z < 0.6 ? c.y : -1; v.gloveBack = -c.z
      // (to the man with the puck; one behind his net has nothing to shoot at)
      const front = W2.set(0, 0, 1).applyQuaternion(rig.root.quaternion).angleTo(T.set(puck.x, 0, puck.z).sub(rig.root.position).setY(0)) * DEG
      if (front < 80) v.gloveShut = W1.set(-1, 0, 0).applyQuaternion(hq).angleTo(W2.set(puck.x, puck.y, puck.z).sub(mid)) * DEG
    }
    hand[k].copy(mid).applyMatrix4(inv); hand[k === 'L' ? 'ql' : 'qr'].copy(Q2.copy(root).multiply(hq))
    if (was && dt > 0) { v[`jump${k}`] = hand[k].distanceTo(was.hand[k]) / dt; v[`spin${k}`] = (hand[k === 'L' ? 'ql' : 'qr'].angleTo(was.hand[k === 'L' ? 'ql' : 'qr']) * DEG) / dt }
  }
  return { v, hand }
}
const Mi = new THREE.Matrix4()

export interface When { night: Night; dead: ReadonlyArray<{ from: number; to: number }>; /** Goals against him. */ goals: readonly number[] }
/** What he is at, `t` s into the game; `down` = on a knee. */
export function momentOf(w: When, t: number, down: boolean): { at: Moment; /** A hand is on its way to a shot, or the arm still going on after it. */ thrown: boolean; high: boolean } {
  const a = w.night.acts.filter((q) => q.what !== 'life' && q.what !== 'seal' && t > q.t - 0.4 && t < q.t + 1.3).at(-1), thrown = !!a && t < a.t + 0.65, high = !!a && (a.hit?.[1] ?? 0) > 2 && t < a.t + 1.3
  const on = (at: Moment): { at: Moment; thrown: boolean; high: boolean } => ({ at, thrown, high })
  if (w.goals.some((g) => t > g + 0.9 && t < g + 12.1)) return on('beaten')
  if (a && t < a.t + 0.65) return on('save')
  if (w.night.holds.some((h) => t >= h.seen && t < h.to)) return on('cover')
  if (w.dead.some((d) => t >= d.from + 0.5 && t < d.to)) return on('whistle')
  const seal = w.night.acts.filter((q) => q.what === 'seal' && q.t <= t).at(-1)
  const deep = w.night.track.deep![Math.min(w.night.track.n - 1, Math.round(t / w.night.track.dt))]!
  if (seal && t < seal.t + 20 && down) return on('post')
  return on(down ? 'down' : deep > 0.6 ? 'ready' : 'far')
}
/** Which of them are wrong now. */
export function wrong(l: Look, m: { at: Moment; thrown: boolean; high: boolean }, down: boolean, poke: boolean): Fault[] {
  return (Object.keys(LIMIT) as Fault[]).filter((k) => {
    const most = LIMIT[k] * (m.thrown && /^(jump|spin)/.test(k) ? THROWN : 1)
    if (l.v[k] <= most) return false
    if (k === 'lean') return !down && !poke
    if (k === 'gloveShut') return m.at === 'ready'
    if (k === 'gloveUp' || k === 'gloveBack') return !m.high
    return true
  })
}
