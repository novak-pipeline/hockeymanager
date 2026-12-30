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
import { ARM_ROOM, PASS_ROOM, bodyOf, depthIn, roomState, shaftDepth, stepRoom, type Limits, type Room, type RoomState } from './armRoom'

type Upper = Omit<KeyedBody, 'hip' | 'back' | 'front'> & { hip?: undefined }
export type KeyedBody = { hip: number[]; trunk: number[]; look: number[]; back: number[]; front: number[]; hand: number[]; shaft: number[]; toe: number[]; gap: number }
/** ... off his feet: the hips' own pitch and roll, and which way each knee points (root axes). */
export type DownBody = Pick<KeyedBody, 'hip' | 'trunk' | 'look' | 'back' | 'front'> & { pelvis?: number[]; /** How straight a leg may get (a share of its length; none = 0.985). */ straight?: number; kneeBack?: number[]; kneeFront?: number[] }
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

/** Which way an elbow points off its shoulder: down and out, further out by `out` (armRoom.ts). */
const elbowPole = (side: number, out: number, chestYaw: number): THREE.Vector3 => V().set(side * (1.1 + out), -1.35 + out * 0.6, -0.35).applyAxisAngle(Y, chestYaw)

/** The arm's solve keeps its best round, and takes `more` of them while the palm is further than `near` (ft) off its place (off = the last round, whatever it was). Only for a man bent over a faceoff dot (`sure`): in open play it made his hands and elbows jerk more often. And only for the reach itself: used to choose the hold as well, it chose one with the shaft in his leg. */
export const SURE_ARM = { on: true, near: 0.02, more: 6 }
/** One arm from its shoulder `S` to `t` along the shaft: elbow, wrist, how far the palm is left off its spot, and the three bones' turns. */
function solveArm(rig: AthleteRig, h: Side, S: THREE.Vector3, heel: THREE.Vector3, dir: THREE.Vector3, up: THREE.Vector3, t: number, toElbow: THREE.Vector3, its: number, round = false, sure = false): { E: THREE.Vector3; W: THREE.Vector3; miss: number; qu: THREE.Quaternion; qf: THREE.Quaternion; qh: THREE.Quaternion } {
  const palm = rig.gripPalm[h], axis = rig.gripAxis[h], m = rig.mirrorW > 0.5 ? -1 : 1
  const P = heel.clone().addScaledVector(dir, t), pole = toElbow.clone().add(S)
  // the palm's side of the shaft: the top hand's down over it, the low hand's up under it
  const face = up.clone().multiplyScalar(-m)
  const wr = P.clone().sub(S).setLength(Math.max(0.6, P.distanceTo(S) - 0.45)).add(S)
  const qu = Q(), qf = Q(), qh = Q(), E = V(), W = V()
  let miss = 0, best: { E: THREE.Vector3; W: THREE.Vector3; miss: number; qu: THREE.Quaternion; qf: THREE.Quaternion; qh: THREE.Quaternion } | null = null
  // (near the end of his reach a step can turn the wrist more than it brings the palm home: each round then missed by more, the other way, and
  // the glove was left wherever the last one had it, half a foot off the shaft and somewhere else in the next picture. The best is kept, and
  // from there he goes on in half steps, for as long as it still misses)
  const from = V(), step = V()
  let k = 0.5, most = its
  for (let it = 0; it < most; it++) {
    const s = solveTwoBone(S, wr, rig.dims.upperArm, rig.dims.forearm, pole)
    E.copy(s.elbow as THREE.Vector3); W.copy(s.hand as THREE.Vector3)
    limbQuats(S, E, W, toElbow, 1, qu, qf)
    qh.copy(qf)
    if (axis) {
      qh.premultiply(Q().setFromUnitVectors(V().copy(axis as THREE.Vector3).applyQuaternion(qh).normalize(), dir))
      const n = V().set(1, 0, 0).applyQuaternion(qh)
      n.addScaledVector(dir, -n.dot(dir)).normalize()
      const turn = Math.atan2(V().crossVectors(n, face).dot(dir), n.dot(face))
      // (`round`: the shaft may turn right round in the glove, as over the boards. Asked for half a turn, the wrist has no nearer side: it
      // went from one limit to the other in one picture)
      if (!round) qh.premultiply(Q().setFromAxisAngle(dir, turn - THREE.MathUtils.clamp(turn, -1.1, 1.1)))
    }
    const next = P.clone().sub(palm.clone().applyQuaternion(qh))
    miss = next.distanceTo(W)
    if (sure && SURE_ARM.on) {
      if (!best || miss < best.miss - 1e-6) {
        best = { E: E.clone(), W: W.clone(), miss, qu: qu.clone(), qf: qf.clone(), qh: qh.clone() }
        from.copy(wr); step.copy(next).sub(wr)
      } else if (it >= its) k *= 0.5
      if (it === its - 1 && best.miss > SURE_ARM.near) most += SURE_ARM.more
      if (it >= its - 1) { wr.copy(from).addScaledVector(step, k); continue }
    }
    if (it < its - 1) wr.lerp(next, it ? 0.8 : 1)
  }
  return best ?? { E, W, miss, qu, qf, qh }
}

/**
 * Both gloves on the shaft (`heel` to knob along `dir`, blade's toe toward `toe`; root space, already the way he shoots):
 * each palm at its spot, the glove lined up with the shaft and turned only as far as a wrist does, the elbow bent out and down.
 */
export function gripShaft(rig: AthleteRig, heel: THREE.Vector3, dir: THREE.Vector3, toe: THREE.Vector3, spots: Partial<Record<Side, number>>, w: number, chestYaw: number, out: Partial<Record<Side, number>> = {}, round = false, poles: Partial<Record<Side, THREE.Vector3>> = {}, sure = false): void {
  const B = rig.bones
  const inv = rig.root.matrixWorld.clone().invert()
  const up = toe.clone().addScaledVector(dir, -toe.dot(dir)).normalize()
  for (const h of ['L', 'R'] as const) {
    const t = spots[h]
    if (t === undefined) continue
    const S = V().setFromMatrixPosition(B[`upperarm_${h}`].matrixWorld).applyMatrix4(inv)
    const { qu, qf, qh } = solveArm(rig, h, S, heel, dir, up, t, poles[h] ?? elbowPole(h === 'L' ? 1 : -1, out[h] ?? 0, chestYaw), 6, round, sure)
    setRootQuat(rig, B[`upperarm_${h}`], qu, w)
    setRootQuat(rig, B[`forearm_${h}`], qf, w)
    setRootQuat(rig, B[`hand_${h}`], qh, w)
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
    const reach = (p.straight ?? 0.985) * (d.thigh + d.shin)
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
export function shaftThroughPalms(rig: AthleteRig, fallback: THREE.Vector3, down = 0, lift = 0, palms = 1, most = 0): void {
  const B = rig.bones
  const top: Side = rig.mirrorW > 0.5 ? 'L' : 'R'
  const at = (h: Side): THREE.Vector3 => rig.root.worldToLocal(B[`hand_${h}`].localToWorld(rig.gripPalm[h].clone()))
  const hi = at(top)
  const line = hi.clone().sub(at(top === 'L' ? 'R' : 'L'))
  let k = palms * THREE.MathUtils.smoothstep(line.length(), 0.5, 1.0)
  // (which way along the ice: a line of palms that stands nearly upright, or that a glove out of reach has turned aside, does not say)
  if (down > 0) {
    const a = Math.hypot(line.x, line.z), b = Math.hypot(fallback.x, fallback.z)
    if (b > 0.05) k *= THREE.MathUtils.smoothstep(a / (line.length() || 1), 0.1, 0.4) * THREE.MathUtils.smoothstep((line.x * fallback.x + line.z * fallback.z) / (a * b || 1), 0.5, 0.9)
  }
  const dir = fallback.clone().lerp(line.normalize(), k).normalize()
  // (`most`: the most that line may turn the shaft (rad), softly: a glove out of reach of it is brought to the shaft, not the blade feet away to the glove)
  if (most > 0) { const a = dir.angleTo(fallback); if (a > 1e-4) dir.copy(fallback.clone().normalize().lerp(dir, (most * Math.tanh(a / most)) / a)).normalize() }
  if (down > 0) {
    // (`down`: the blade stays on the ice whatever the low hand can reach; the shaft turns about the top hand onto it)
    const y = Math.min(0.97, Math.max(lift > 3 ? -0.5 : 0 /* (a stick up at a man's face points up) */, (hi.y - RIDE.iceFt - lift) / (rig.dims.stickLen - RIDE.knobFt)))
    const flat = V().set(dir.x, 0, dir.z).normalize().multiplyScalar(Math.sqrt(1 - y * y))
    dir.lerp(flat.setY(y), down).normalize()
  }
  B.stick.quaternion.premultiply(Q().setFromUnitVectors(V().set(0, 1, 0).applyQuaternion(B.stick.quaternion), dir))
  B.stick.position.copy(hi).addScaledVector(dir, -(rig.dims.stickLen - RIDE.knobFt))
  B.stick_blade.position.copy(B.stick.position)
  B.stick.updateMatrixWorld(true)
  B.stick_blade.updateMatrixWorld(true)
}

type Laid = { S0: THREE.Vector3; S1: THREE.Vector3; G: THREE.Vector3; clear: (G: THREE.Vector3) => void; toe: THREE.Vector3; lift: number; blade: { x: number; z: number } | undefined; /** how much of the way round him the hands go (0..1) */ part: number; chest: number; gap: number }
/** (a pass he makes off one he is still taking: each has its own) */
const ROOMS = { pass: new WeakMap<AthleteRig, RoomState>(), take: new WeakMap<AthleteRig, RoomState>(), foul: new WeakMap<AthleteRig, RoomState>() }
/** The hold a pass or a take is laid over, as it was drawn from last (left shot's frame): the blade by its way and distance from the top hand. */
type Under = { at: number; a: number; far: number; up: number; hand: THREE.Vector3; toe: THREE.Vector3 }
const UNDER = { pass: new WeakMap<AthleteRig, Under>(), take: new WeakMap<AthleteRig, Under>(), foul: new WeakMap<AthleteRig, Under>() }
/** The top hand taken `turn` round the blade's spot and `up` (left shot's frame). */
const turned = (G: THREE.Vector3, spot: { x: number; z: number }, turn: number, up: number): THREE.Vector3 => {
  const x = G.x - spot.x, z = G.z - spot.z, c = Math.cos(turn), s = Math.sin(turn)
  return V().set(spot.x + x * c + z * s, G.y + up, spot.z - x * s + z * c)
}

/** How far a shooter's blade swings out from the straight line as he draws the puck back into his shot (ft). */
const WIDE_FT = 1.1

/** The most the line through a passer's palms turns the shaft off the one from his top hand to the puck (rad): four inches at the blade. */
const PALMS_TURN = 0.07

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
 * A take or a pass turns his shoulders; how far he is bent over stays mostly his own (`share`, 0 = the pose's). Laid on every man at one
 * angle, it stood a man who skates bent over up straight and let him down again, twenty degrees in a fifth of a second.
 */
export function atOwnLean<P extends Upper>(rig: AthleteRig, p: P, share: number): P {
  if (share <= 0) return p
  const up = V().set(0, 1, 0).applyQuaternion(rig.bones.chest.getWorldQuaternion(Q()).premultiply(rig.root.getWorldQuaternion(Q()).invert()))
  const own = Math.acos(Math.max(-1, Math.min(1, up.y)))
  return { ...p, trunk: [p.trunk[0]!, p.trunk[1]! + (own - p.trunk[1]!) * share, p.trunk[2]!] }
}

/** What a pose laid out costs with his arms so: feet of forearm and shaft inside him, and of a palm off the shaft (armRoom.ts). */
function armCost(rig: AthleteRig, A: Laid, /** the shaft kept well off his trunk all along it (a pass, a reception) */ beside = false): (r: Room) => number {
  const m = rig.mirrorW > 0.5 ? -1 : 1, top: Side = m > 0 ? 'R' : 'L', low: Side = m > 0 ? 'L' : 'R', L = rig.dims.stickLen - RIDE.knobFt
  const body = bodyOf(rig), { S0, S1, toe, chest } = A, blade = A.blade!, y = RIDE.iceFt + A.lift
  const flat = V().set(toe.x, 0, toe.z).normalize().multiplyScalar(-BLADE_LEN_FT * 0.5)
  const heel0 = V(), d0 = V(), on = V()
  const arm = (h: Side, S: THREE.Vector3, at: THREE.Vector3, d: THREE.Vector3, up: THREE.Vector3, t: number, o: number): number => {
    const a = solveArm(rig, h, S, at, d, up, t, elbowPole(h === 'L' ? 1 : -1, o, chest), 4)
    return depthIn(body, a.E, a.W, 0.16) + Math.max(0, a.miss - 0.04) * 0.7
  }
  return (r) => {
    const G = turned(A.G, blade, r.turn * A.part, r.up * A.part)
    // (the same way round as below: the hand gives along the ice)
    heel0.set(blade.x, y, blade.z).add(flat)
    for (let i = 0; i < 4; i++) {
      const h = Math.min(G.y - heel0.y, L * 0.96)
      on.set(G.x - heel0.x, 0, G.z - heel0.z).setLength(Math.sqrt(L * L - h * h))
      G.set(heel0.x + on.x, heel0.y + h, heel0.z + on.z)
      if (i < 3) A.clear(G)
    }
    d0.copy(G).sub(heel0).normalize()
    const a = heel0.clone(), b = G.clone(); a.x *= m; b.x *= m
    const dm = d0.clone(); dm.x *= m
    const t = gripOnShaft(a, dm, S1, L - A.gap, 2.1, Math.max(1.4, L - 2.1), L - 0.95).t
    const tm = toe.clone(); tm.x *= m
    const upm = tm.addScaledVector(dm, -tm.dot(dm)).normalize()
    b.addScaledVector(dm, RIDE.knobFt)
    return depthIn(body, a, b, 0.05) + (beside ? shaftDepth(body, a, b, 0.05) : 0) + arm(top, S0, a, dm, upm, L, r.top * A.part) + arm(low, S1, a, dm, upm, t, r.low * A.part)
  }
}
/** How his arms were moved out of him, per man, for a hold posed elsewhere (clearHold). */
const HOLDS = new WeakMap<AthleteRig, RoomState>()
/** After the swing and stride blend, slide the lower glove along the shaft.
 * If the entire shaft is out of reach, bring both hands in over the ice. */
export function seatLowerGlove(rig: AthleteRig, carry = false, handle?: { weight: number; lift: number; settle?: number; sweep?: number }): void {
  const b = rig.bladeWorld?.()
  if (!b || !rig.stick) return
  const B = rig.bones, low = rig.mirrorW > .5 ? 'R' : 'L'
  const inv = rig.root.matrixWorld.clone().invert()
  const heel = V().setFromMatrixPosition(B.stick.matrixWorld).applyMatrix4(inv)
  const dir = V().setFromMatrixColumn(B.stick.matrixWorld, 1).transformDirection(inv)
  const offset = B[`hand_${low}`].localToWorld(rig.gripPalm[low].clone()).applyMatrix4(inv).sub(heel)
  const along = offset.dot(dir)
  const w = carry ? 1 : THREE.MathUtils.smoothstep(offset.addScaledVector(dir, -along).length(), .12, .38)
  if (!w) return
  const shoulder = V().setFromMatrixPosition(B[`upperarm_${low}`].matrixWorld).applyMatrix4(inv)
  const L = rig.dims.stickLen - RIDE.knobFt
  const { t, shift } = gripOnShaft(heel, dir, shoulder, carry ? L - 1.4 : along, carry ? 1.5 : 1.95, Math.max(1.4, L - 2.1), L - .95)
  const toe = V().set(b.x, b.y, b.z).applyMatrix4(inv).sub(heel)
  const chest = V().setFromMatrixColumn(B.chest.matrixWorld, 2).transformDirection(inv)
  const yaw = Math.atan2(chest.x, chest.z)
  if (shift) heel.add(V().set(shift.x, 0, shift.z))
  const top = low === 'R' ? 'L' : 'R'
  // A cross-body pull can put a glove inside his ribs even when both
  // shoulders reach the shaft. Make room before solving the elbows.
  if (carry) {
    const local = inv.clone().multiply(B.chest.matrixWorld).invert()
    const ahead = chest.clone().setY(0).normalize()
    const gain = V().copy(ahead).transformDirection(local).z
    const work = handle?.weight ?? 0
    // A knob past the far shoulder leaves the forearm across the chest
    // even when the glove itself has cleared the ribs.
    if (work) {
      const knob = heel.clone().addScaledVector(dir, L).applyMatrix4(local)
      const cross = Math.max(0, knob.x * rig.bladeSide - .42)
      const lateral = V().setFromMatrixColumn(B.chest.matrixWorld, 0).transformDirection(inv)
      heel.addScaledVector(lateral.setY(0).normalize(), -rig.bladeSide * work * cross)
    }
    let room = 0
    for (const at of [L, t]) {
      const hand = heel.clone().addScaledVector(dir, at).applyMatrix4(local)
      const centre = 1 - THREE.MathUtils.smoothstep(Math.abs(hand.x), .5 + .18 * work, 1)
      room = Math.max(room, centre * (.62 + .09 * work - hand.z) / Math.max(.5, gain))
    }
    heel.addScaledVector(ahead, Math.min(.9 + .65 * work, room))
  }
  gripShaft(rig, heel, dir, toe, { [low]: t, [top]: L }, w, yaw, carry ? { [low]: 1.1, [top]: 1.3 } : {}, false, {}, true)
  // At a steep lie the toe hangs below the heel. Allow for that drop
  // while rolling the blade over the puck.
  let lift = Math.max(handle?.lift ?? 0, heel.y - RIDE.iceFt)
  shaftThroughPalms(rig, dir, 1, lift, w)
  if (handle?.lift) {
    for (let pass = 0; pass < 3; pass++) {
      // Leave room above the one-inch puck without tipping the shaft
      // farther forward once the blade has cleared it.
      const short = Math.min(.14, handle.lift) - rig.bladeWorld()!.y
      if (short <= .005) break
      lift += short
      shaftThroughPalms(rig, dir, 1, lift, w)
    }
  }
  if (carry) {
    // Grounding rotates the shaft about the knob. Follow that last turn
    // with the low glove, sliding it up if the elbow runs out of room.
    heel.setFromMatrixPosition(B.stick.matrixWorld).applyMatrix4(inv)
    dir.setFromMatrixColumn(B.stick.matrixWorld, 1).transformDirection(inv)
    // Grounding a steep shaft can send the toe past the skates. Bring
    // the knob back with it before solving the lower elbow.
    if (handle?.weight) {
      const blade = rig.bladeWorld()!
      const inward = V().setFromMatrixPosition(B.hips.matrixWorld).sub(blade).setY(0)
      const excess = inward.length() - 4.28
      if (excess > 0) {
        heel.addScaledVector(inward.transformDirection(inv), excess * handle.weight)
        gripShaft(rig, heel, dir, toe, { [top]: L }, 1, yaw, { [top]: 1.3 }, false, {}, true)
        shaftThroughPalms(rig, dir, 1, lift, 0)
        heel.setFromMatrixPosition(B.stick.matrixWorld).applyMatrix4(inv)
        dir.setFromMatrixColumn(B.stick.matrixWorld, 1).transformDirection(inv)
      }
    }
    const reach = rig.dims.upperArm + rig.dims.forearm - .03
    const tuck = handle?.weight ?? 0
    const slide = gripOnShaft(heel, dir, shoulder, t - .38 * tuck, reach, L - 2, L - .65 - .83 * tuck)
    if (slide.shift) {
      // Keep the knob in front of the chest as the lower hand catches up.
      const adjust = V().set(slide.shift.x, 0, slide.shift.z)
      const forward = chest.clone().setY(0).normalize()
      heel.add(adjust.addScaledVector(forward, -Math.min(0, adjust.dot(forward))))
      gripShaft(rig, heel, dir, toe, { [top]: L }, 1, yaw, { [top]: 1.3 }, false, {}, true)
      shaftThroughPalms(rig, dir, 1, Math.max(0, heel.y - RIDE.iceFt), 0)
      heel.setFromMatrixPosition(B.stick.matrixWorld).applyMatrix4(inv)
      dir.setFromMatrixColumn(B.stick.matrixWorld, 1).transformDirection(inv)
    }
    const poles: Partial<Record<Side, THREE.Vector3>> = {}
    // On the catch the stick can still be nearly upright. Let the knob
    // run above the glove until the shaft flattens for the finish.
    const ribs = V().setFromMatrixPosition(B.chest.matrixWorld).applyMatrix4(inv)
    let high = Math.min(L, (ribs.y - .08 - heel.y) / Math.max(.5, dir.y))
    const settle = handle?.settle ?? 0
    if (settle) {
      const blade = V().copy(rig.bladeWorld()!).applyMatrix4(inv)
      const m = rig.bladeSide
      const sweep = handle?.sweep ?? 0
      // Turn the glove with the chest, but keep the puck path relative
      // to the skates so a shoulder turn cannot widen the last sweep.
      const glove = V().set(m * (-.19 + .16 * sweep), -.15, .83).applyAxisAngle(Y, yaw).add(ribs)
      glove.lerp(heel.clone().addScaledVector(dir, high), 1 - settle)
      const target = blade.clone()
      target.x += (m * (.41 + 1.28 * sweep) - target.x) * settle
      const hips = V().setFromMatrixPosition(B.hips.matrixWorld).applyMatrix4(inv)
      const limit = hips.z + Math.sqrt(Math.max(0, 4.25 ** 2 - (target.x - hips.x) ** 2))
      target.z += (Math.min(limit, glove.z + 2.08 - .1 * sweep) - target.z) * settle
      target.y = Math.max(target.y, (handle?.lift ?? 0) * settle)
      // Pivoting about the glove also moves the blade centre relative to
      // the heel. Recheck contact after each small correction.
      for (let i = 0; i < 3; i++) {
        heel.add(target).sub(V().copy(rig.bladeWorld()!).applyMatrix4(inv))
        const axis = glove.clone().sub(heel).normalize()
        B.stick.quaternion.premultiply(Q().setFromUnitVectors(dir, axis))
        dir.copy(axis)
        B.stick.position.copy(heel)
        B.stick_blade.position.copy(heel)
        B.stick.updateMatrixWorld(true)
        B.stick_blade.updateMatrixWorld(true)
      }
      high = glove.distanceTo(heel)
    }
    const desired = Math.min(slide.t, high - .8) * (1 - settle) + (high - .93) * settle
    const bottom = handle ? gripOnShaft(heel, dir, shoulder, desired, reach, high - 1.8, high - .65).t : slide.t
    if (handle) {
      const pole = elbowPole(low === 'L' ? 1 : -1, .55, yaw)
      poles[low] = pole.addScaledVector(chest, .7 * tuck).setY(-2)
    }
    gripShaft(rig, heel, dir, toe, { [low]: bottom }, 1, yaw, { [low]: 1.1 }, false, poles, true)
    if (handle) {
      gripShaft(rig, heel, dir, toe, { [top]: high }, 1, yaw, { [top]: .15 }, false, {}, true)
    }
    // The default Blender mitts have no authored grip axis. Roll about
    // the forearm, keeping the cuff aligned and the wrist on the shaft.
    for (const h of [low, top] as const) {
      if (rig.gripAxis[h] || rig.gripPalm[h].lengthSq()) continue
      const hand = B[`hand_${h}`]
      const cuff = V().setFromMatrixColumn(hand.matrixWorld, 1).transformDirection(inv)
      const palm = V().set(0, low === 'L' ? -1 : 1, 0)
      const thumb = V().crossVectors(palm, cuff)
      if (thumb.lengthSq() < 1e-6) continue
      thumb.normalize()
      palm.crossVectors(cuff, thumb)
      setRootQuat(rig, hand, Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(palm, cuff, thumb)), 1)
    }
  }
}

/**
 * A two-handed hold as some other pose left it (a faceoff, a carry): if a forearm or the shaft is in his trunk or legs, the stick
 * turns about its blade, which stays where it is, the hands go up or the elbows out, until it is not. A hold that is clear is not touched.
 * `quick`: how many times faster his arms may go than in a carry (a shot's do). `sure`: his arms' solve takes care near the end of their reach (SURE_ARM).
 */
export function clearHold(rig: AthleteRig, now: number, dt: number, quick = 1, lim?: Limits, sure = false): boolean {
  const b = rig.bladeWorld?.()
  if (!b || !rig.stick || rig.goalie || !ARM_ROOM.on) return false
  const B = rig.bones, m = rig.mirrorW > 0.5 ? -1 : 1, top: Side = m > 0 ? 'R' : 'L', low: Side = m > 0 ? 'L' : 'R'
  rig.root.updateMatrixWorld(true)
  const inv = rig.root.matrixWorld.clone().invert()
  const palm = (h: Side): THREE.Vector3 => B[`hand_${h}`].localToWorld(rig.gripPalm[h].clone()).applyMatrix4(inv)
  const sh = (h: Side): THREE.Vector3 => V().setFromMatrixPosition(B[`upperarm_${h}`].matrixWorld).applyMatrix4(inv)
  const G = palm(top), l = palm(low), blade = V().set(b.x, b.y, b.z).applyMatrix4(inv)
  const heel = V().setFromMatrixPosition(B.stick.matrixWorld).applyMatrix4(inv), L = rig.dims.stickLen - RIDE.knobFt
  const dir = G.clone().sub(heel).normalize()
  // (a glove off the shaft is somebody else's business)
  if (l.clone().sub(heel).addScaledVector(dir, -l.clone().sub(heel).dot(dir)).length() > 0.5) { HOLDS.delete(rig); return false }
  // (on the ice the blade lies flat; in the air it keeps the face it has)
  const toe = blade.clone().sub(heel), S0 = sh(top), S1 = sh(low)
  if (blade.y < 0.4 || Math.hypot(toe.x, toe.z) < 0.1) toe.setY(0)
  toe.normalize()
  const ahead = V().setFromMatrixColumn(B.chest.matrixWorld, 2).transformDirection(inv), chest = Math.atan2(ahead.x, ahead.z)
  const own = S0.clone()
  for (const v of [G, blade, toe, own]) v.x *= m
  const laid: Laid = {
    S0, S1, G, toe, chest, lift: Math.max(0, blade.y - RIDE.iceFt), blade: { x: blade.x, z: blade.z }, part: 1, gap: Math.max(0.5, L - l.clone().sub(heel).dot(dir)),
    clear: (g) => { const d = g.clone().sub(own); if (d.length() > ARM_OUT_FT) g.copy(own).addScaledVector(d.normalize(), ARM_OUT_FT) },
  }
  let st = HOLDS.get(rig)
  if (!st || now - st.at > 0.1 || now < st.at) HOLDS.set(rig, (st = roomState(now)))
  st.at = now
  const r = stepRoom(st, armCost(rig, laid), dt * quick, 'pass', lim)
  const w = THREE.MathUtils.smoothstep(Math.abs(r.turn) / 0.15 + Math.abs(r.up) / 0.15 + r.top / 0.6 + r.low / 0.6, 0, 1)
  if (w < 1e-3) return false
  const g = turned(G, blade, r.turn, r.up), at = V().set(blade.x, RIDE.iceFt + laid.lift, blade.z).addScaledVector(V().set(toe.x, 0, toe.z).normalize(), -BLADE_LEN_FT * 0.5), on = V()
  for (let i = 0; i < 6; i++) {
    const h = Math.min(g.y - at.y, L * 0.96)
    on.set(g.x - at.x, 0, g.z - at.z).setLength(Math.sqrt(L * L - h * h))
    g.set(at.x + on.x, at.y + h, at.z + on.z)
    if (i < 5) laid.clear(g)
  }
  const to = g.clone().sub(at).normalize()
  const q = rig.stickFrame(to, toe)
  if (m < 0) q.set(q.x, -q.y, -q.z, q.w).multiply(HALF)
  B.stick.quaternion.slerp(q, w)
  at.x *= m; to.x *= m; toe.x *= m
  const lowT = gripOnShaft(at, to, S1, L - laid.gap, 2.1, Math.max(1.4, L - 2.1), L - 0.95).t
  gripShaft(rig, at, to, toe, { [top]: L, [low]: lowT }, w, chest, { [top]: r.top, [low]: r.low }, false, {}, sure)
  shaftThroughPalms(rig, to, 1, laid.lift)
  return true
}

/**
 * A pass, a reception, a stick tap or a one-handed check is laid over a hold he already has. The keyed hold asks for the low palm squarely
 * under the shaft; where the shaft is far from that shoulder a wrist cannot do that, and the moment such a pose began or ended, at next to
 * no weight, the low arm shot out straight and the glove stood half a foot off the shaft (the stick that snapped off and back on around a
 * pass). So the low hand starts from his own hold and goes over to the keyed one by the pose's weight, no further than his arm reaches.
 */
export const OWN_HOLD = { on: true, /** a palm further off the shaft than this is no hold to start from (ft) */ off: 0.3, near: 0.01, reach: 0.99 }
interface OwnHold { turn: THREE.Quaternion; t: number; /** the palm and the wrist from his shoulder (ft) */ out: number; arm: number; elbow: THREE.Vector3 }
function ownHold(rig: AthleteRig, h: Side): OwnHold | null {
  const B = rig.bones
  rig.root.updateMatrixWorld(true)
  const inv = rig.root.matrixWorld.clone().invert(), rq = rig.root.getWorldQuaternion(Q()).invert()
  const at = (o: THREE.Object3D): THREE.Vector3 => V().setFromMatrixPosition(o.matrixWorld).applyMatrix4(inv)
  const sq = B.stick.getWorldQuaternion(Q()).premultiply(rq), d = V().set(0, 1, 0).applyQuaternion(sq)
  const palm = B[`hand_${h}`].localToWorld(rig.gripPalm[h].clone()).applyMatrix4(inv), out = palm.distanceTo(at(B[`upperarm_${h}`])), t = palm.sub(at(B.stick)).dot(d)
  if (palm.addScaledVector(d, -t).length() > OWN_HOLD.off) return null
  return { turn: sq.invert().multiply(B[`hand_${h}`].getWorldQuaternion(Q()).premultiply(rq)), t, out, arm: at(B[`hand_${h}`]).distanceTo(at(B[`upperarm_${h}`])), elbow: at(B[`forearm_${h}`]).sub(at(B[`upperarm_${h}`])).normalize() }
}
/** The low hand as the keys have it, brought to `w` of the way from `own`, or as far along it as the palm still gets to the shaft. Returns where on the shaft that is. */
function easeHold(rig: AthleteRig, h: Side, own: OwnHold, heel: THREE.Vector3, dir: THREE.Vector3, t: number, w: number): number {
  const B = rig.bones, L = rig.dims.stickLen - RIDE.knobFt, u = rig.dims.upperArm, f = rig.dims.forearm
  rig.root.updateMatrixWorld(true)
  const inv = rig.root.matrixWorld.clone().invert(), rq = rig.root.getWorldQuaternion(Q()).invert()
  const at = (o: THREE.Object3D): THREE.Vector3 => V().setFromMatrixPosition(o.matrixWorld).applyMatrix4(inv)
  const S = at(B[`upperarm_${h}`]), keyed = B[`hand_${h}`].getWorldQuaternion(Q()).premultiply(rq), elbow = at(B[`forearm_${h}`]).sub(S).normalize()
  const mine = B.stick.getWorldQuaternion(Q()).premultiply(rq).multiply(own.turn)
  const lo = Math.max(1.4, L - 2.1), hi = L - 0.95, P = V(), q = Q()
  let on = gripOnShaft(heel, dir, S, own.t + (t - own.t) * w, 2.1 + Math.max(0, own.out - 2.1) * (1 - w), lo, hi).t
  const wrist = (k: number): THREE.Vector3 => P.copy(heel).addScaledVector(dir, on).sub(V().copy(rig.gripPalm[h] as THREE.Vector3).applyQuaternion(q.slerpQuaternions(mine, keyed, k)))
  const reach = (u + f) * OWN_HOLD.reach, most = reach + Math.max(0, Math.min(u + f, own.arm) - reach) * (1 - w) + OWN_HOLD.near
  const far = (k: number): number => wrist(k).distanceTo(S) - most
  let k = w, miss = far(w)
  if (miss > 0) {
    // (as much of the keyed turn as he reaches with; if he reaches with none of it, the turn that brings the palm nearest)
    let was = w
    for (let i = 7; i >= 0 && miss > 0; i--) {
      const c = (w * i) / 8, m = far(c)
      if (m < miss) { k = c; miss = m }
      if (m <= 0) { let a = c, z = was; for (let n = 0; n < 5; n++) { const x = (a + z) / 2; if (far(x) > 0) z = x; else a = x } k = a }
      was = c
    }
    // (and then up or down the shaft, no further than it takes)
    if (miss > 0) {
      const t0 = on, t1 = Math.min(hi, Math.max(lo, S.clone().sub(heel).dot(dir)))
      let a = 0, z = 1
      for (let n = 0; n < 6; n++) { const x = (a + z) / 2; on = t0 + (t1 - t0) * x; if (far(k) > 0) a = x; else z = x }
      on = t0 + (t1 - t0) * z
    }
  }
  const W = wrist(k).clone(), pole = own.elbow.clone().lerp(elbow, w).normalize()
  const s = solveTwoBone(S, W, u, f, S.clone().addScaledVector(pole, 3)), qu = Q(), qf = Q()
  limbQuats(S, V().copy(s.elbow as THREE.Vector3), V().copy(s.hand as THREE.Vector3), pole, 1, qu, qf)
  setRootQuat(rig, B[`upperarm_${h}`], qu, 1)
  setRootQuat(rig, B[`forearm_${h}`], qf, 1)
  setRootQuat(rig, B[`hand_${h}`], q, 1)
  return on
}

/**
 * The whole man. `blade`: the blade's middle on the ice at the release, off his root in the left shot's frame, by `ice`
 * (swingPose.ts SWING_CONTACT). `level`: the top hand keeps its height and gives way along the ice (a blade that is down all the way,
 * shotMoves.ts), instead of along the shaft, which lifts it to his face when the blade is close.
 * `arms`: how much of the keyed hands and blade he has yet; under 1 his own keep the puck while the body moves under them.
 * No `hip`: only from the waist up, his legs keep skating; `blade.lift` / `blade.wide`: the blade over the ice, and WIDE_FT for this move. Returns nothing; the bones are left with their world matrices current.
 */
export function keyRig(rig: AthleteRig, p: KeyedBody | Upper, w: number, blade?: { x: number; z: number; lift?: number; wide?: number }, ice = 0, level = false, room?: { now: number; dt: number; of: 'pass' | 'take' | 'foul'; /** him a moment from now, so the arms are out of the way in time */ next?: { p: Upper; w: number; blade: { x: number; z: number; lift?: number; wide?: number } } | null | undefined }, arms = 1): void {
  if (w <= 0.001 || rig.goalie || !rig.stick) return
  const B = rig.bones
  const m = rig.mirrorW > 0.5 ? -1 : 1
  // (a blade that is down on the puck stays down on it while the shot takes him over: not two stick angles averaged, which lifts
  // it, but his own blade and top hand moved along the ice onto the keyed ones)
  let from: { x: number; z: number; up: number; hand: THREE.Vector3; toe: THREE.Vector3 } | null = null
  // (a pass or a take is led like this from first to last, the blade in the air or not: going over to the other way in the middle of it,
  // at a foot over the ice or as it came to its full weight, the stick was somewhere else in one picture)
  if (level && blade && ice > 0.99 && (room || w < 0.999 || arms < 0.999)) {
    const at = rig.bladeWorld?.()
    if (at && (room || at.y < 1)) {
      const r0 = rig.root.matrixWorld.clone().invert()
      const b = V().set(at.x, at.y, at.z).applyMatrix4(r0)
      const hand = B[`hand_${m > 0 ? 'R' : 'L'}`].localToWorld(rig.gripPalm[m > 0 ? 'R' : 'L'].clone()).applyMatrix4(r0)
      const heel0 = V().setFromMatrixPosition(B.stick.matrixWorld).applyMatrix4(r0)
      hand.x *= m
      const toe0 = b.clone().sub(heel0).setY(0)
      toe0.x *= m
      from = { x: b.x * m, z: b.z, up: room ? Math.max(0, at.y - 0.05) : 0, hand, toe: toe0.lengthSq() > 1e-4 ? toe0.normalize() : V().set(1, 0, 0) }
      // (the hold under a pass changes over in one picture when the puck leaves him, by feet: as much of it as shows goes there in its
      // own time while the pass has him, and is all there again before the pass lets him go)
      if (room) {
        const was = UNDER[room.of].get(rig), now = { at: room.now, a: Math.atan2(from.x - hand.x, from.z - hand.z), far: Math.hypot(from.x - hand.x, from.z - hand.z), up: from.up, hand: hand.clone(), toe: from.toe.clone() }
        if (was && room.now >= was.at && room.now - was.at <= 0.1) {
          const k = 1 - Math.exp(-room.dt / Math.max(1e-4, 0.12 * THREE.MathUtils.smoothstep(w, 0.1, 0.9)))
          now.a = was.a + (now.a - was.a) * k; now.far = was.far + (now.far - was.far) * k; now.up = was.up + (now.up - was.up) * k
          now.hand.lerpVectors(was.hand, now.hand, k)
          now.toe.lerpVectors(was.toe, now.toe, k)
          if (now.toe.lengthSq() > 0.01) now.toe.normalize(); else now.toe.copy(from.toe)
          from = { x: now.hand.x + Math.sin(now.a) * now.far, z: now.hand.z + Math.cos(now.a) * now.far, up: now.up, hand: now.hand.clone(), toe: now.toe.clone() }
        }
        UNDER[room.of].set(rig, now)
      }
    }
  }
  const top: Side = m > 0 ? 'R' : 'L', low: Side = m > 0 ? 'L' : 'R'
  const L = rig.dims.stickLen - RIDE.knobFt
  const own = room && OWN_HOLD.on ? ownHold(rig, low) : null
  // the hands, the shaft's face and the blade's spot of pose `p` at weight `w`, on the shoulders as they are posed now (left shot's
  // frame: x turned over for a right shot)
  const lay = (p: Pick<KeyedBody, 'trunk' | 'hand' | 'toe' | 'gap'> & { free?: number }, w: number, blade?: { x: number; z: number; lift?: number; wide?: number }): Laid => {
    const free = p.free ?? 0
    const inv = rig.root.matrixWorld.clone().invert()
    const sh = (h: Side): THREE.Vector3 => V().setFromMatrixPosition(B[`upperarm_${h}`].matrixWorld).applyMatrix4(inv)
    const S0 = sh(top), S1 = sh(low), G = S0.clone().add(S1).multiplyScalar(0.5)
    G.x = G.x * m + p.hand[0]!
    G.y += p.hand[1]!
    G.z += p.hand[2]!
    // the top glove no nearer its own shoulder than the arm folds: out in front of the chest instead
    const side = S0.clone()
    side.x *= m
    const ahead = V().set(Math.sin(p.trunk[0]!), -0.35, Math.cos(p.trunk[0]!)).normalize()
    // (hands kept off him belong to the pose: next to nothing of it, next to nothing of them)
    const part = room && from ? THREE.MathUtils.smoothstep(w, 0, 0.35) : 1
    const clear = (G: THREE.Vector3): void => {
      const was = part < 1 ? G.clone() : null
      const d = G.clone().sub(side)
      const along = d.dot(ahead)
      const side2 = d.lengthSq() - along * along
      if (d.length() < ARM_FOLD_FT) G.addScaledVector(ahead, Math.sqrt(Math.max(0, ARM_FOLD_FT ** 2 - side2)) - along)
      else if (d.length() > ARM_OUT_FT) G.copy(side).addScaledVector(d.normalize(), ARM_OUT_FT)
      if (was) G.lerpVectors(was, G, part)
    }
    clear(G)
    const toe = V().fromArray(p.toe).normalize()
    let lift = (blade?.lift ?? 0) * w
    if (blade && free > 0) {
      // (his shoulders are ahead of his skates by however low he skates, and the blade was placed off his skates: with less than a stick
      // between them the top hand had to go back past his hip, the shaft and the arm through him. The puck is gone: the blade goes out)
      const h = Math.min(G.y - RIDE.iceFt - (blade.lift ?? 0), L * 0.96), flat = room ? 0 : (0.5 * BLADE_LEN_FT) / (Math.hypot(toe.x, toe.z) || 1) // (the shaft ends at the heel, half a blade short of the spot)
      const x = blade.x - toe.x * flat - G.x, z = blade.z - toe.z * flat - G.z, d = Math.hypot(x, z) || 1
      const more = Math.max(0, Math.sqrt(L * L - h * h) - d) * free
      blade = { ...blade, x: blade.x + (x / d) * more, z: blade.z + (z / d) * more }
    }
    if (from && blade) {
      w *= arms
      const full = G.clone()
      G.lerpVectors(from.hand, G, w)
      toe.lerpVectors(from.toe.clone().setY(0.6).normalize(), toe, w).normalize()
      // (wide of his skates on the way back, where both hands still reach the shaft)
      const wide = (blade.wide ?? WIDE_FT) * 4 * w * (1 - w)
      if (room) {
        // (round in front of the top hand, never under it: straight across, from his forehand to his backhand, the stick had no way to point
        // for a moment and came out the other side of him in one picture)
        const ax = from.x - from.hand.x, az = from.z - from.hand.z, bx = blade.x - full.x, bz = blade.z - full.z
        const a0 = Math.atan2(ax, az), a = a0 + (Math.atan2(bx, bz) - a0) * w, far = Math.hypot(ax, az) + (Math.hypot(bx, bz) - Math.hypot(ax, az)) * w
        blade = { x: G.x + Math.sin(a) * far + wide, z: G.z + Math.cos(a) * far }
        lift += from.up * (1 - w)
      } else blade = { x: from.x + (blade.x - from.x) * w + wide, z: from.z + (blade.z - from.z) * w }
    }
    return { S0, S1, G, clear, toe, lift, blade, part, chest: p.trunk[0]! * m, gap: p.gap }
  }
  const costOf = (A: Laid): ((r: Room) => number) => armCost(rig, A, true)
  let st: RoomState | undefined, soon: ((r: Room) => number) | null = null
  if (room && blade && level && !p.hip && ARM_ROOM.on) {
    const rooms = ROOMS[room.of]
    st = rooms.get(rig)
    if (!st || room.now - st.at > 0.1 || room.now < st.at) rooms.set(rig, (st = roomState(room.now)))
    st.at = room.now
    const n = room.next, all = 1 - st.r.less
    w *= all
    if (n && n.w * all > 0.001) {
      const bones = [B.spine, B.chest, B.neck, B.head], kept = bones.map((b) => b.quaternion.clone())
      keyUpper(rig, n.p, n.w * all)
      soon = costOf(lay(n.p, n.w * all, n.blade))
      bones.forEach((b, i) => b.quaternion.copy(kept[i]!))
      rig.root.updateMatrixWorld(true)
    }
  }
  if (p.hip) keyBody(rig, p, w)
  else keyUpper(rig, p, w)
  const share = w
  const laid = lay(p, w, blade), { G, toe, chest, lift } = laid
  const clear = (): void => laid.clear(G)
  if (from && blade) {
    blade = laid.blade!
    w = 1 // (it starts where he is: the arms need no averaging, and averaging them is what lifts the blade)
  }
  else if (blade) blade = laid.blade! // (`free`: further out than asked for)
  let give: Room | null = null
  if (st && room && blade) {
    const here = costOf(laid), then = soon
    give = stepRoom(st, then ? (r) => here(r) + 0.6 * then(r) : here, room.dt, room.of, PASS_ROOM)
    G.copy(turned(G, blade, give.turn * laid.part, give.up * laid.part))
  }
  const dir = V().fromArray(p.shaft).normalize().negate()
  const heel = G.clone().addScaledVector(dir, -L)
  if (blade && ice > 0) {
    // the blade's middle on the puck: heel half a blade back along its toe, the hand giving along the shaft
    const flatToe = V().set(toe.x, 0, toe.z).normalize()
    const spot = V().set(blade.x, RIDE.iceFt + lift, blade.z).addScaledVector(flatToe, -BLADE_LEN_FT * 0.5)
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
  const lowT = gripOnShaft(heel, dir, laid.S1, L - p.gap, 2.1, Math.max(1.4, L - 2.1), L - 0.95).t
  gripShaft(rig, heel, dir, toe, { [top]: L, [low]: lowT }, w, chest, give ? { [top]: give.top * laid.part, [low]: give.low * laid.part } : {})
  const ownT = own ? easeHold(rig, low, own, heel, dir, lowT, share) : lowT
  if (level && ice > 0 && blade && !room) {
    // the shaft from the top palm as drawn to the blade's spot, and the low glove onto it: through both palms, an inch the low arm fell
    // short was half a foot at the blade, another way in every picture (shots only: a pass's low glove came further off the shaft)
    const palm = rig.root.worldToLocal(B[`hand_${top}`].localToWorld(rig.gripPalm[top].clone()))
    const d2 = palm.clone().sub(heel).normalize()
    const h2 = palm.clone().addScaledVector(d2, -L)
    if (h2.y < RIDE.iceFt) {
      const y = palm.y - RIDE.iceFt, fl = V().set(h2.x - palm.x, 0, h2.z - palm.z).setLength(Math.sqrt(Math.max(0, L * L - y * y)))
      h2.set(palm.x + fl.x, RIDE.iceFt, palm.z + fl.z)
      d2.copy(palm).sub(h2).normalize()
    }
    const S1 = V().setFromMatrixPosition(B[`upperarm_${low}`].matrixWorld).applyMatrix4(rig.root.matrixWorld.clone().invert())
    gripShaft(rig, h2, d2, toe, { [low]: gripOnShaft(h2, d2, S1, lowT, 2.1, Math.max(1.4, L - 2.1), L - 0.95).t }, w, chest)
    shaftThroughPalms(rig, d2, ice, lift, 0)
  } else shaftThroughPalms(rig, dir, level ? ice : 0, lift, 1, room ? PALMS_TURN : 0)
  if (room) {
    const inv = rig.root.matrixWorld.clone().invert(), h2 = B.stick.position.clone(), d2 = V().set(0, 1, 0).applyQuaternion(B.stick.quaternion)
    const palm = B[`hand_${low}`].localToWorld(rig.gripPalm[low].clone()).applyMatrix4(inv).sub(h2), t = palm.dot(d2)
    if (palm.addScaledVector(d2, -t).length() > 0.02 && own) easeHold(rig, low, own, h2, d2, ownT, 1)
    else if (palm.length() > 0.02) {
      const S1 = V().setFromMatrixPosition(B[`upperarm_${low}`].matrixWorld).applyMatrix4(inv)
      gripShaft(rig, h2, d2, toe, { [low]: gripOnShaft(h2, d2, S1, lowT, 2.1, Math.max(1.4, L - 2.1), L - 0.95).t }, 1, chest, give ? { [low]: give.low * laid.part } : {})
    }
  }
}

/**
 * Getting up (getupPose.ts): the body as keyed, the stick in the top hand where it is keyed (root axes, left shot), the low hand
 * on the ice taking his weight and then, by `both`, back on the shaft.
 */
export function keyDown(rig: AthleteRig, p: DownBody & { grip: number[]; shaft: number[]; toe: number[]; prop: number[]; both: number; rail?: number; elbow?: number[] }, w: number, was?: DownEase, dt = 0): void {
  if (w <= 0.001 || rig.goalie) return
  const B = rig.bones
  const m = rig.mirrorW > 0.5 ? -1 : 1
  keyBody(rig, p, w, was, dt)
  const inv = rig.root.matrixWorld.clone().invert()
  const top: Side = m > 0 ? 'R' : 'L', low: Side = m > 0 ? 'L' : 'R'
  const sh = (h: Side): THREE.Vector3 => V().setFromMatrixPosition(B[`upperarm_${h}`].matrixWorld).applyMatrix4(inv)
  const chest = p.trunk[0]! * m
  // (a hand on the rail holds him: short of it, his back bends to it)
  const rail = p.rail ?? 0
  const wrist = V().set(p.prop[0]! * m, p.prop[1]!, p.prop[2]!).addScaledVector(ON_RAIL.hand, -ON_RAIL.palmFt)
  if (rail > 0) leanTo(rig, low, wrist, rail * w)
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
    // (up on the rail his shoulder is right over that glove: an elbow told to hang down has no side to go to, and went to both. It points out)
    const wide = p.rail === undefined ? {} : { L: 1.6, R: 1.6 }
    // (a glove back at his hip is behind his shoulder when he leans: from there "down" is forwards, and the elbow went in front with the forearm bent to his back)
    const poles = p.elbow ? { [top]: V().set(-m * p.elbow[0]!, p.elbow[1]!, p.elbow[2]!).applyAxisAngle(Y, chest) } : {}
    gripShaft(rig, heel, dir, toe, spots, w, chest, wide, p.rail !== undefined, poles)
  }
  if (p.both < 1) {
    // the free glove flat on the ice under his weight, the elbow out and back
    const S = sh(low), side = m
    const P = V().set(p.prop[0]! * m, p.prop[1]!, p.prop[2]!)
    const d = P.clone().sub(S)
    if (d.length() > ARM_OUT_FT) P.copy(S).addScaledVector(d.normalize(), ARM_OUT_FT)
    P.y = Math.max(P.y, 0.2)
    const pole = V().set(side * 1.3, 0.2, -1).applyAxisAngle(Y, chest).add(S)
    const wr = P.clone().sub(S).setLength(Math.max(0.6, P.distanceTo(S) - 0.45)).add(S).lerp(wrist, rail)
    const far = rig.dims.upperArm + rig.dims.forearm - 0.03
    if (rail > 0 && wr.distanceTo(S) > far) wr.sub(S).setLength(far).add(S)
    const s = solveTwoBone(S, wr, rig.dims.upperArm, rig.dims.forearm, pole)
    const qu = Q(), qf = Q()
    limbQuats(S, V().copy(s.elbow as THREE.Vector3), V().copy(s.hand as THREE.Vector3), pole.clone().sub(S), 1, qu, qf)
    const k = w * (1 - p.both)
    setRootQuat(rig, B[`upperarm_${low}`], qu, k)
    setRootQuat(rig, B[`forearm_${low}`], qf, k)
    if (rail > 0) {
      // (the wrist bent over it, the palm on top)
      const along = V().copy(s.hand as THREE.Vector3).sub(s.elbow as THREE.Vector3).normalize()
      qf.premultiply(Q().slerp(Q().setFromUnitVectors(along, ON_RAIL.hand), rail))
    }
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
  // (up on the boards he holds the blade where he likes)
  if (rig.stick) stickInGlove(rig, top, p.rail === undefined)
}
/** One arm to where its palm goes (root axes, true left and right), the elbow toward `pole` from the shoulder. No farther than it reaches. */
export function keyArm(rig: AthleteRig, h: Side, palm: THREE.Vector3, pole: THREE.Vector3, w: number): void {
  if (w <= 0.001) return
  const B = rig.bones, inv = rig.root.matrixWorld.clone().invert()
  const S = V().setFromMatrixPosition(B[`upperarm_${h}`].matrixWorld).applyMatrix4(inv), d = palm.clone().sub(S)
  const far = rig.dims.upperArm + rig.dims.forearm - 0.03
  const wr = d.clone().setLength(Math.min(far, Math.max(0.6, d.length() - 0.35))).add(S)
  const s = solveTwoBone(S, wr, rig.dims.upperArm, rig.dims.forearm, pole.clone().add(S))
  const qu = Q(), qf = Q()
  limbQuats(S, V().copy(s.elbow as THREE.Vector3), V().copy(s.hand as THREE.Vector3), pole, 1, qu, qf)
  setRootQuat(rig, B[`upperarm_${h}`], qu, w)
  setRootQuat(rig, B[`forearm_${h}`], qf, w)
  setRootQuat(rig, B[`hand_${h}`], qf, w)
}
/** The stick in one glove, pointing `dir` from it (root axes, true left and right), the blade on the ice if that is below it. `w` = out of the hold he had. */
export function stickInHand(rig: AthleteRig, h: Side, dir: THREE.Vector3, w = 1): void {
  if (!rig.stick || w <= 0.001) return
  const was = { q: rig.bones.stick.quaternion.clone(), p: rig.bones.stick.position.clone() }
  const B = rig.bones, m = rig.mirrorW > 0.5 ? -1 : 1, up = dir.clone().normalize().negate()
  const q = rig.stickFrame(V().set(up.x * m, up.y, up.z), V().set(0, -up.z, up.y).normalize())
  if (m < 0) q.set(q.x, -q.y, -q.z, q.w).multiply(HALF)
  B.stick.quaternion.copy(q)
  // (stickInGlove reads the way it points from where the heel is)
  B[`hand_${h}`].updateWorldMatrix(true, false)
  B.stick.position.copy(rig.root.worldToLocal(B[`hand_${h}`].localToWorld(rig.gripPalm[h].clone()))).addScaledVector(up, RIDE.knobFt - rig.dims.stickLen)
  stickInGlove(rig, h, true)
  if (w >= 0.999) return
  B.stick.quaternion.slerpQuaternions(was.q, B.stick.quaternion.clone(), w)
  B.stick.position.lerpVectors(was.p, B.stick.position.clone(), w)
  B.stick_blade.position.copy(B.stick.position)
  B.stick.updateMatrixWorld(true)
  B.stick_blade.updateMatrixWorld(true)
}
/** A whole body as keyed (injuryPose.ts), no part of it under the ice; the arms are keyArm's. */
export function keyWhole(rig: AthleteRig, p: DownBody, w: number, stands = false): void {
  if (w <= 0.001 || rig.goalie) return
  const B = rig.bones
  keyBody(rig, p, w)
  let lift = 0
  for (const [n, r] of ABOVE_ICE) if (!n.startsWith('hand')) lift = Math.max(lift, r - B[n].matrixWorld.elements[13]!)
  // (halfway into the pose his hips are lower than his legs are bent: he is not to stand in the ice)
  if (stands) lift = Math.max(lift, 0.74 - Math.min(B.foot_L.matrixWorld.elements[13]!, B.foot_R.matrixWorld.elements[13]!))
  if (lift > 0) { B.hips.position.y += lift; rig.root.updateMatrixWorld(true) }
  if (DOWN_CLEAR.on) legsOnIce(rig)
}
/** How a hand lies on a rail: the way it points, and from the wrist to the palm (ft). */
const ON_RAIL = { hand: new THREE.Vector3(0, -0.72, 0.69).normalize(), palmFt: 0.4 }
/** His back bent, no more than he can, until his arm on that side reaches a spot (root frame). */
function leanTo(rig: AthleteRig, h: Side, to: THREE.Vector3, w: number): void {
  const B = rig.bones, inv = rig.root.matrixWorld.clone().invert(), reach = rig.dims.upperArm + rig.dims.forearm - 0.06
  let most = 0.7, want = 0
  for (let i = 0; i < 4 && most > 0.01; i++) {
    const S = V().setFromMatrixPosition(B[`upperarm_${h}`].matrixWorld).applyMatrix4(inv), at = V().setFromMatrixPosition(B.spine.matrixWorld).applyMatrix4(inv)
    // (he begins to bend a little before he has to, and stops the same way: bent only from the picture his arm fell short, his head was kicked)
    if (!i) { const d = S.distanceTo(to); want = (d + reach - Math.hypot(d - reach, 0.25)) / 2 }
    const short = S.distanceTo(to) - want
    if (short <= 0.002) return
    const arm = S.clone().sub(at), axis = arm.clone().cross(to.clone().sub(S))
    if (axis.lengthSq() < 1e-6) return
    const a = Math.min(most, short / Math.max(0.5, arm.length()))
    most -= a
    setRootQuat(rig, B.spine, Q().setFromAxisAngle(axis.normalize(), a).multiply(rootQuat(rig, B.spine)), w)
    rig.root.updateMatrixWorld(true)
  }
}
const rootQuat = (rig: AthleteRig, b: THREE.Object3D): THREE.Quaternion => rig.root.getWorldQuaternion(Q()).invert().multiply(b.getWorldQuaternion(Q()))
const ABOVE_ICE = [['foot_L', 0.3], ['foot_R', 0.3], ['shin_L', 0.24], ['shin_R', 0.24], ['hand_L', 0.18], ['hand_R', 0.18], ['hips', 0.4], ['head', 0.32]] as const

/** The knob laid in this glove's palm, the shaft turned to keep the blade about where it is, none of it under the ice. */
export function stickInGlove(rig: AthleteRig, h: Side, down = true): void {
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
  if (down && palm.y - dir.y * L > cap) {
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
