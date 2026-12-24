/**
 * A keyed body on the bones (swingPose.ts, getupPose.ts): hips, trunk and head turned, both legs solved onto the skates' spots, the
 * stick laid through both palms and the arms solved onto it, all blended over whatever the rest of the frame posed.
 * Runs last on the finished pose (after the clips, the blends and the skates' lock), so nothing downstream slows a swing.
 */
import * as THREE from 'three'
import type { AthleteRig } from './athlete'
import { RIDE, gripOnShaft } from './athlete'
import { limbQuats } from './fightPose'
import { solveTwoBone } from './pose'
import { DOWN_CLEAR, legsOnIce } from './downClear'
import { BLADE_LEN_FT } from './stickMesh'

export type KeyedBody = { hip: number[]; trunk: number[]; look: number[]; back: number[]; front: number[]; hand: number[]; shaft: number[]; toe: number[]; gap: number }
/** ... off his feet: the hips' own pitch and roll, and which way each knee points (root axes). */
export type DownBody = Pick<KeyedBody, 'hip' | 'trunk' | 'look' | 'back' | 'front'> & { pelvis?: number[]; kneeBack?: number[]; kneeFront?: number[] }
type Side = 'L' | 'R'
/** How near its own shoulder and how far from it a top glove can hold the knob (ft). */
const ARM_FOLD_FT = 1.2
const ARM_OUT_FT = 2.15
const V = (): THREE.Vector3 => new THREE.Vector3()
const Q = (): THREE.Quaternion => new THREE.Quaternion()
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1)
const HALF = new THREE.Quaternion(0, 1, 0, 0)

/** Turn a bone so its frame in the root's space is `want`, by weight `w` over what it had. */
function setRootQuat(rig: AthleteRig, bone: THREE.Bone, want: THREE.Quaternion, w: number): void {
  const parent = bone.parent!.getWorldQuaternion(Q()).premultiply(rig.root.getWorldQuaternion(Q()).invert())
  bone.quaternion.slerp(parent.invert().multiply(want), w)
  bone.updateMatrixWorld(true)
}

/**
 * Both gloves on the shaft (`heel` to knob along `dir`, blade's toe toward `toe`; root space, already the way he shoots):
 * each palm at its spot, the glove lined up with the shaft and turned only as far as a wrist does, the elbow bent out and down.
 */
export function gripShaft(rig: AthleteRig, heel: THREE.Vector3, dir: THREE.Vector3, toe: THREE.Vector3, spots: Partial<Record<Side, number>>, w: number, chestYaw: number): void {
  const B = rig.bones
  const inv = rig.root.matrixWorld.clone().invert()
  const m = rig.mirrorW > 0.5 ? -1 : 1
  const up = toe.clone().addScaledVector(dir, -toe.dot(dir)).normalize()
  for (const h of ['L', 'R'] as const) {
    const t = spots[h]
    if (t === undefined) continue
    const side = h === 'L' ? 1 : -1
    const upper = B[`upperarm_${h}`], fore = B[`forearm_${h}`], hand = B[`hand_${h}`]
    const palm = rig.gripPalm[h], axis = rig.gripAxis[h]
    const S = V().setFromMatrixPosition(upper.matrixWorld).applyMatrix4(inv)
    const P = heel.clone().addScaledVector(dir, t)
    const pole = V().set(side * 1.1, -1.35, -0.35).applyAxisAngle(Y, chestYaw).add(S)
    // the palm's side of the shaft: the top hand's down over it, the low hand's up under it
    const face = up.clone().multiplyScalar(-m)
    const wr = P.clone().sub(S).setLength(Math.max(0.6, P.distanceTo(S) - 0.45)).add(S)
    const qu = Q(), qf = Q(), qh = Q()
    for (let it = 0; it < 6; it++) {
      const s = solveTwoBone(S, wr, rig.dims.upperArm, rig.dims.forearm, pole)
      const E = V().copy(s.elbow as THREE.Vector3), W = V().copy(s.hand as THREE.Vector3)
      limbQuats(S, E, W, pole.clone().sub(S), 1, qu, qf)
      qh.copy(qf)
      if (axis) {
        qh.premultiply(Q().setFromUnitVectors(V().copy(axis as THREE.Vector3).applyQuaternion(qh).normalize(), dir))
        const n = V().set(1, 0, 0).applyQuaternion(qh)
        n.addScaledVector(dir, -n.dot(dir)).normalize()
        const turn = Math.atan2(V().crossVectors(n, face).dot(dir), n.dot(face))
        qh.premultiply(Q().setFromAxisAngle(dir, turn - THREE.MathUtils.clamp(turn, -1.1, 1.1)))
      }
      const next = P.clone().sub(palm.clone().applyQuaternion(qh))
      if (it < 5) wr.lerp(next, it ? 0.8 : 1)
    }
    setRootQuat(rig, upper, qu, w)
    setRootQuat(rig, fore, qf, w)
    setRootQuat(rig, hand, qh, w)
  }
}

/** How a man coming off the ice was drawn a frame ago: where the ragdoll left him twisted, the keys never spin him round or throw him up in one frame. */
export interface DownEase { on: boolean; y: number; hips: THREE.Quaternion; spine: THREE.Quaternion }
export const downEase = (): DownEase => ({ on: false, y: 0, hips: new THREE.Quaternion(), spine: new THREE.Quaternion() })
/** The fastest his hips come up off the ice (ft/s) and his hips and trunk turn (rad/s). */
const RISE_CAP = { ftS: 9, radS: 11 }
/** He is still the ragdoll's: remember how he lies. */
export function noteDown(rig: AthleteRig, was: DownEase): void {
  was.on = true
  was.y = rig.bones.hips.position.y
  was.hips.copy(rig.bones.hips.quaternion)
  was.spine.copy(rig.bones.spine.quaternion)
}

/** The hips, trunk, head and legs of `p` over the posed bones, by `w`. */
export function keyBody(rig: AthleteRig, p: DownBody, w: number, was?: DownEase, dt = 0): void {
  const B = rig.bones, r = rig.root, d = rig.dims
  const m = rig.mirrorW > 0.5 ? -1 : 1
  const rot = (yaw: number, pitch: number, roll = 0): THREE.Quaternion => Q().setFromAxisAngle(Y, yaw * m).multiply(Q().setFromAxisAngle(X, pitch)).multiply(Q().setFromAxisAngle(Z, roll * m))
  const [hx, hy, hz, hyaw] = p.hip as [number, number, number, number]
  const [cyaw, pitch, roll] = p.trunk as [number, number, number]
  r.updateMatrixWorld(true)
  B.hips.position.lerp(V().set(hx * m, hy, hz), w)
  const seat = p.pelvis?.[0] ?? pitch * 0.3, tilt = p.pelvis?.[1] ?? 0
  B.hips.quaternion.slerp(rot(hyaw, seat, tilt), w)
  const twist = (cyaw - hyaw) / 2
  B.spine.quaternion.slerp(rot(twist, (pitch - seat) * 0.6, (roll - tilt) * 0.5), w)
  if (was?.on) for (const n of ['hips', 'spine'] as const) B[n].quaternion.copy(was[n].rotateTowards(B[n].quaternion, RISE_CAP.radS * dt))
  B.chest.quaternion.slerp(rot(twist, (pitch - seat) * 0.4, (roll - tilt) * 0.5), w)
  const eyes = (p.look[0]! - cyaw) / 2
  const nod = (p.look[1]! - pitch) / 2
  B.neck.quaternion.slerp(rot(eyes, nod), w)
  B.head.quaternion.slerp(rot(eyes, nod), w)
  r.updateMatrixWorld(true)
  const inv = r.matrixWorld.clone().invert()
  const back: Side = m > 0 ? 'L' : 'R'
  for (const h of ['L', 'R'] as const) {
    const [fx, fy, fz, fyaw, tip] = (h === back ? p.back : p.front) as [number, number, number, number, number]
    const hip = V().setFromMatrixPosition(B[`thigh_${h}`].matrixWorld).applyMatrix4(inv)
    const ank = V().set(fx * m, fy, fz)
    const off = ank.clone().sub(hip)
    const reach = 0.985 * (d.thigh + d.shin)
    if (off.length() > reach) ank.copy(hip).addScaledVector(off.normalize(), reach)
    const out = h === 'L' ? 1 : -1
    // the knee over the toes, a little out
    const kn = h === back ? p.kneeBack : p.kneeFront
    const hint = kn ? V().set(kn[0]! * m, kn[1]!, kn[2]!).normalize() : V().set(Math.sin(fyaw * m) + out * 0.22, 0, Math.cos(fyaw * m)).normalize()
    const pole = hip.clone().add(ank).multiplyScalar(0.5).addScaledVector(hint, 3)
    const s = solveTwoBone(hip, ank, d.thigh, d.shin, pole)
    const qt = Q(), qs = Q()
    limbQuats(hip, V().copy(s.elbow as THREE.Vector3), V().copy(s.hand as THREE.Vector3), hint, -1, qt, qs)
    setRootQuat(rig, B[`thigh_${h}`], qt, w)
    setRootQuat(rig, B[`shin_${h}`], qs, w)
    setRootQuat(rig, B[`foot_${h}`], rot(fyaw, tip), w)
  }
}

/** After any blend: the shaft laid through both palms as drawn, the top one at the knob. */
export function shaftThroughPalms(rig: AthleteRig, fallback: THREE.Vector3, down = 0, lift = 0): void {
  const B = rig.bones
  const top: Side = rig.mirrorW > 0.5 ? 'L' : 'R'
  const at = (h: Side): THREE.Vector3 => rig.root.worldToLocal(B[`hand_${h}`].localToWorld(rig.gripPalm[h].clone()))
  const hi = at(top)
  const line = hi.clone().sub(at(top === 'L' ? 'R' : 'L'))
  const k = THREE.MathUtils.smoothstep(line.length(), 0.5, 1.0)
  const dir = fallback.clone().lerp(line.normalize(), k).normalize()
  if (down > 0) {
    // (`down`: the blade stays on the ice whatever the low hand can reach; the shaft turns about the top hand onto it)
    const y = Math.min(0.97, Math.max(0, (hi.y - RIDE.iceFt - lift) / (rig.dims.stickLen - RIDE.knobFt)))
    const flat = V().set(dir.x, 0, dir.z).normalize().multiplyScalar(Math.sqrt(1 - y * y))
    dir.lerp(flat.setY(y), down).normalize()
  }
  B.stick.quaternion.premultiply(Q().setFromUnitVectors(V().set(0, 1, 0).applyQuaternion(B.stick.quaternion), dir))
  B.stick.position.copy(hi).addScaledVector(dir, -(rig.dims.stickLen - RIDE.knobFt))
  B.stick_blade.position.copy(B.stick.position)
  B.stick.updateMatrixWorld(true)
  B.stick_blade.updateMatrixWorld(true)
}

/** How far a shooter's blade swings out from the straight line as he draws the puck back into his shot (ft). */
const WIDE_FT = 1.1

/** Shoulders, head and eyes only, over whatever his hips and legs are doing (passMoves.ts). */
function keyUpper(rig: AthleteRig, p: Pick<KeyedBody, 'trunk' | 'look'>, w: number): void {
  const B = rig.bones, m = rig.mirrorW > 0.5 ? -1 : 1
  const [cyaw, pitch, roll] = p.trunk as [number, number, number]
  const chest = Q().setFromAxisAngle(Y, cyaw * m).multiply(Q().setFromAxisAngle(X, pitch)).multiply(Q().setFromAxisAngle(Z, roll * m))
  rig.root.updateMatrixWorld(true)
  const hips = B.hips.getWorldQuaternion(Q()).premultiply(rig.root.getWorldQuaternion(Q()).invert())
  setRootQuat(rig, B.spine, hips.slerp(chest, 0.5), w)
  setRootQuat(rig, B.chest, chest, w)
  const half = Q().setFromAxisAngle(Y, ((p.look[0]! - cyaw) / 2) * m).multiply(Q().setFromAxisAngle(X, (p.look[1]! - pitch) / 2))
  B.neck.quaternion.slerp(half, w)
  B.head.quaternion.slerp(half, w)
  rig.root.updateMatrixWorld(true)
}

/**
 * The whole man. `blade`: the blade's middle on the ice at the release, off his root in the left shot's frame, by `ice`
 * (swingPose.ts SWING_CONTACT). `level`: the top hand keeps its height and gives way along the ice (a blade that is down all the way,
 * shotMoves.ts), instead of along the shaft, which lifts it to his face when the blade is close.
 * No `hip`: only from the waist up, his legs keep skating; `blade.lift` / `blade.wide`: the blade over the ice, and WIDE_FT for this move. Returns nothing; the bones are left with their world matrices current.
 */
export function keyRig(rig: AthleteRig, p: KeyedBody | (Omit<KeyedBody, 'hip' | 'back' | 'front'> & { hip?: undefined }), w: number, blade?: { x: number; z: number; lift?: number; wide?: number }, ice = 0, level = false): void {
  if (w <= 0.001 || rig.goalie || !rig.stick) return
  const B = rig.bones
  const m = rig.mirrorW > 0.5 ? -1 : 1
  const w0 = w
  // (a blade that is down on the puck stays down on it while the shot takes him over: not two stick angles averaged, which lifts
  // it, but his own blade and top hand moved along the ice onto the keyed ones)
  let from: { x: number; z: number; hand: THREE.Vector3; toe: THREE.Vector3 } | null = null
  if (level && blade && ice > 0.99 && w < 0.999) {
    const at = rig.bladeWorld?.()
    if (at && at.y < 1) {
      const r0 = rig.root.matrixWorld.clone().invert()
      const b = V().set(at.x, at.y, at.z).applyMatrix4(r0)
      const hand = B[`hand_${m > 0 ? 'R' : 'L'}`].localToWorld(rig.gripPalm[m > 0 ? 'R' : 'L'].clone()).applyMatrix4(r0)
      const heel0 = V().setFromMatrixPosition(B.stick.matrixWorld).applyMatrix4(r0)
      hand.x *= m
      const toe0 = b.clone().sub(heel0).setY(0)
      toe0.x *= m
      from = { x: b.x * m, z: b.z, hand, toe: toe0.lengthSq() > 1e-4 ? toe0.normalize() : V().set(1, 0, 0) }
    }
  }
  if (p.hip) keyBody(rig, p, w)
  else keyUpper(rig, p, w)
  const lift = blade?.lift ?? 0
  const inv = rig.root.matrixWorld.clone().invert()
  const sh = (h: Side): THREE.Vector3 => V().setFromMatrixPosition(B[`upperarm_${h}`].matrixWorld).applyMatrix4(inv)
  const L = rig.dims.stickLen - RIDE.knobFt
  // (left shot's frame: x turned over for a right shot)
  const G = sh('L').add(sh('R')).multiplyScalar(0.5)
  G.x = G.x * m + p.hand[0]!
  G.y += p.hand[1]!
  G.z += p.hand[2]!
  // the top glove no nearer its own shoulder than the arm folds: out in front of the chest instead
  const top: Side = m > 0 ? 'R' : 'L', low: Side = m > 0 ? 'L' : 'R'
  const own = sh(top)
  own.x *= m
  const ahead = V().set(Math.sin(p.trunk[0]!), -0.35, Math.cos(p.trunk[0]!)).normalize()
  const clear = (): void => {
    const d = G.clone().sub(own)
    const along = d.dot(ahead)
    const side2 = d.lengthSq() - along * along
    if (d.length() < ARM_FOLD_FT) G.addScaledVector(ahead, Math.sqrt(Math.max(0, ARM_FOLD_FT ** 2 - side2)) - along)
    else if (d.length() > ARM_OUT_FT) G.copy(own).addScaledVector(d.normalize(), ARM_OUT_FT)
  }
  clear()
  const toe = V().fromArray(p.toe).normalize()
  if (from && blade) {
    G.lerpVectors(from.hand, G, w)
    toe.lerpVectors(from.toe.setY(0.6).normalize(), toe, w).normalize()
    // (wide of his skates on the way back, where both hands still reach the shaft)
    blade = { x: from.x + (blade.x - from.x) * w + (blade.wide ?? WIDE_FT) * 4 * w * (1 - w), z: from.z + (blade.z - from.z) * w }
    w = 1 // (it starts where he is: the arms need no averaging, and averaging them is what lifts the blade)
  }
  const dir = V().fromArray(p.shaft).normalize().negate()
  const heel = G.clone().addScaledVector(dir, -L)
  if (blade && ice > 0) {
    // the blade's middle on the puck: heel half a blade back along its toe, the hand giving along the shaft
    const flatToe = V().set(toe.x, 0, toe.z).normalize()
    const spot = V().set(blade.x, RIDE.iceFt + lift * w0, blade.z).addScaledVector(flatToe, -BLADE_LEN_FT * 0.5)
    const g = G.clone()
    const on = V()
    for (let i = 0; i < 6; i++) {
      if (level) {
        const h = Math.min(G.y - spot.y, L * 0.96)
        on.set(G.x - spot.x, 0, G.z - spot.z).setLength(Math.sqrt(L * L - h * h))
        on.set(spot.x + on.x, spot.y + h, spot.z + on.z)
      } else on.copy(G).sub(spot).setLength(L).add(spot)
      G.copy(on)
      if (i < 5) clear()
    }
    heel.lerp(spot, ice)
    G.lerpVectors(g, on, ice)
    if (ice < 0.98) clear()
    dir.copy(G).sub(heel).normalize()
    heel.copy(G).addScaledVector(dir, -L)
  }
  if (heel.y < RIDE.iceFt) {
    // never under the ice: it runs along it, turned about the top hand
    const hy = G.y - RIDE.iceFt
    const fl = V().set(heel.x - G.x, 0, heel.z - G.z).normalize().multiplyScalar(Math.sqrt(Math.max(0, L * L - hy * hy)))
    heel.set(G.x + fl.x, RIDE.iceFt, G.z + fl.z)
    dir.copy(G).sub(heel).normalize()
  }
  // the stick bone: authored for a left shot, turned over for a right one the way mirrorPose does
  const q = rig.stickFrame(dir, toe)
  if (m < 0) q.set(q.x, -q.y, -q.z, q.w).multiply(HALF)
  B.stick.quaternion.slerp(q, w)
  heel.x *= m
  dir.x *= m
  toe.x *= m
  const chest = p.trunk[0]! * m
  const lowT = gripOnShaft(heel, dir, sh(low), L - p.gap, 2.1, Math.max(1.4, L - 2.1), L - 0.95).t
  gripShaft(rig, heel, dir, toe, { [top]: L, [low]: lowT }, w, chest)
  shaftThroughPalms(rig, dir, level ? ice : 0, lift * w0)
}

/**
 * Getting up (getupPose.ts): the body as keyed, the stick in the top hand where it is keyed (root axes, left shot), the low hand
 * on the ice taking his weight and then, by `both`, back on the shaft.
 */
export function keyDown(rig: AthleteRig, p: DownBody & { grip: number[]; shaft: number[]; toe: number[]; prop: number[]; both: number }, w: number, was?: DownEase, dt = 0): void {
  if (w <= 0.001 || rig.goalie) return
  const B = rig.bones
  const m = rig.mirrorW > 0.5 ? -1 : 1
  keyBody(rig, p, w, was, dt)
  const inv = rig.root.matrixWorld.clone().invert()
  const top: Side = m > 0 ? 'R' : 'L', low: Side = m > 0 ? 'L' : 'R'
  const sh = (h: Side): THREE.Vector3 => V().setFromMatrixPosition(B[`upperarm_${h}`].matrixWorld).applyMatrix4(inv)
  const chest = p.trunk[0]! * m
  const L = rig.dims.stickLen - RIDE.knobFt
  if (rig.stick) {
    const own = sh(top)
    const G = V().set(p.grip[0]! * m, p.grip[1]!, p.grip[2]!)
    const d = G.clone().sub(own)
    if (d.length() > ARM_OUT_FT) G.copy(own).addScaledVector(d.normalize(), ARM_OUT_FT)
    G.y = Math.max(G.y, 0.22)
    const heel = G.clone().addScaledVector(V().set(p.shaft[0]! * m, p.shaft[1]!, p.shaft[2]!).normalize(), L)
    const hy = G.y - RIDE.iceFt
    if (heel.y < RIDE.iceFt) {
      const fl = V().set(heel.x - G.x, 0, heel.z - G.z).normalize().multiplyScalar(Math.sqrt(Math.max(0, L * L - hy * hy)))
      heel.set(G.x + fl.x, RIDE.iceFt, G.z + fl.z)
    }
    const dir = G.clone().sub(heel).normalize()
    // (the stick bone's frame is authored for a left shot)
    const q = rig.stickFrame(V().set(dir.x * m, dir.y, dir.z), V().fromArray(p.toe).normalize())
    if (m < 0) q.set(q.x, -q.y, -q.z, q.w).multiply(HALF)
    B.stick.quaternion.slerp(q, w)
    B.stick.position.lerp(heel, w)
    B.stick_blade.position.copy(B.stick.position)
    const toe = V().set(p.toe[0]! * m, p.toe[1]!, p.toe[2]!).normalize()
    const spots: Partial<Record<Side, number>> = { [top]: L }
    if (p.both > 0) spots[low] = gripOnShaft(heel, dir, sh(low), L - 1.37, 2.1, Math.max(1.4, L - 2.1), L - 0.95).t
    gripShaft(rig, heel, dir, toe, spots, w, chest)
  }
  if (p.both < 1) {
    // the free glove flat on the ice under his weight, the elbow out and back
    const S = sh(low), side = m
    const P = V().set(p.prop[0]! * m, p.prop[1]!, p.prop[2]!)
    const d = P.clone().sub(S)
    if (d.length() > ARM_OUT_FT) P.copy(S).addScaledVector(d.normalize(), ARM_OUT_FT)
    P.y = Math.max(P.y, 0.2)
    const pole = V().set(side * 1.3, 0.2, -1).applyAxisAngle(Y, chest).add(S)
    const wr = P.clone().sub(S).setLength(Math.max(0.6, P.distanceTo(S) - 0.45)).add(S)
    const s = solveTwoBone(S, wr, rig.dims.upperArm, rig.dims.forearm, pole)
    const qu = Q(), qf = Q()
    limbQuats(S, V().copy(s.elbow as THREE.Vector3), V().copy(s.hand as THREE.Vector3), pole.clone().sub(S), 1, qu, qf)
    const k = w * (1 - p.both)
    setRootQuat(rig, B[`upperarm_${low}`], qu, k)
    setRootQuat(rig, B[`forearm_${low}`], qf, k)
    setRootQuat(rig, B[`hand_${low}`], qf, k)
  }
  // between the two poses nothing of him goes under the ice
  let lift = 0
  for (const [n, r] of ABOVE_ICE) lift = Math.max(lift, r - B[n].matrixWorld.elements[13]!)
  if (lift > 0) B.hips.position.y += lift
  // (he pushes himself up: a leg the blend caught under him may dip for a frame or two, but he never hops)
  if (was?.on) was.y = B.hips.position.y = Math.min(B.hips.position.y, was.y + RISE_CAP.ftS * dt)
  rig.root.updateMatrixWorld(true)
  // (held back like that, a knee or a skate would go through the ice instead: it bends)
  if (DOWN_CLEAR.on) legsOnIce(rig)
  if (rig.stick) stickInGlove(rig, top)
}
const ABOVE_ICE = [['foot_L', 0.3], ['foot_R', 0.3], ['shin_L', 0.24], ['shin_R', 0.24], ['hand_L', 0.18], ['hand_R', 0.18], ['hips', 0.4], ['head', 0.32]] as const

/** The knob laid in this glove's palm, the shaft turned to keep the blade about where it is, none of it under the ice. */
export function stickInGlove(rig: AthleteRig, h: Side): void {
  const B = rig.bones
  B.stick.updateWorldMatrix(true, false)
  B[`hand_${h}`].updateWorldMatrix(true, false)
  const m = rig.root.matrixWorld.clone().invert().multiply(B.stick.matrixWorld)
  const up = V().setFromMatrixColumn(m, 1).normalize(), heel = V().setFromMatrixPosition(m)
  const palm = rig.root.worldToLocal(B[`hand_${h}`].localToWorld(rig.gripPalm[h].clone()))
  const L = rig.dims.stickLen - RIDE.knobFt
  const dir = palm.clone().sub(heel)
  const far = dir.length()
  dir.normalize().lerp(up, 1 - THREE.MathUtils.smoothstep(far, 0.8, 2.5)).normalize()
  // a man on the ice has his stick on the ice too, out past the glove from him: the lower the glove, the lower the blade
  const cap = 0.25 + 1.5 * Math.max(0, palm.y - 0.45)
  if (palm.y - dir.y * L > cap) {
    const y = Math.max(-0.95, (palm.y - cap) / L)
    const out = palm.clone().sub(rig.root.worldToLocal(B.hips.getWorldPosition(V())))
    out.y = 0
    const f = V().set(-dir.x, 0, -dir.z).addScaledVector(out.normalize(), 0.45).normalize().multiplyScalar(-Math.sqrt(1 - y * y))
    dir.set(f.x, y, f.z)
  }
  const low = palm.y - dir.y * L
  if (low < RIDE.iceFt) {
    const y = Math.max(-1, Math.min(1, (palm.y - RIDE.iceFt) / L))
    const f = V().set(dir.x, 0, dir.z).normalize().multiplyScalar(Math.sqrt(1 - y * y))
    dir.set(f.x, y, f.z)
  }
  B.stick.quaternion.premultiply(Q().setFromUnitVectors(up, dir))
  B.stick.position.copy(palm).addScaledVector(dir, -L)
  B.stick_blade.position.copy(B.stick.position)
  B.stick.updateMatrixWorld(true)
  B.stick_blade.updateMatrixWorld(true)
}
