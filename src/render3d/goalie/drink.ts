/**
 * THE BEATEN GOALIE DRINKS. The catching glove cannot close round a bottle, so he does what goalies do: the stick goes over
 * into the glove, the blocker hand (it has fingers) comes down over the bottle on top of his net, closes on its waist, lifts it
 * out of the holder and brings it up in one arc, spout toward the cage; head back, two squeezes through the bars (the mask
 * stays down: it is one piece with his gear, and most goalies drink so between plays); then back into the holder, exactly where
 * it stood, and the stick back into his hand. Eyes on the bottle when he takes it and when he puts it back.
 *
 * Everything here is a function of the seconds since the goal and of where the bottle stands from him: the same after a seek,
 * nothing carried from one picture to the next. In his own frame (shapes.ts), feet; goalieRig.ts puts it on the bones.
 */
import * as THREE from 'three'
import { BOTTLE, FIST, fistFrame } from '../bottle'
import type { AthleteRig } from '../athlete'
import { poseGoalie, stickHeld, type GoalieFrame, type StickHold } from './goalieRig'
import { blend, withPart, type Shape, type V } from './shapes'

/** Seconds after the goal. */
export const DRINK_S = {
  /** Round and over to it on his skates, and when he turns back to the ice. */
  turn: 1.3, take: 2.1, back: 11,
  /** The stick comes across, the glove has it; it is his other hand's from `lent` to `had`. */
  meet: [2.8, 4], lent: 4.1, had: 11.1, home: [11.15, 12.1],
  /** The hand goes over the bottle, down on it, closes. */
  over: [4.12, 5.4], down: [5.22, 5.58], close: [5.5, 5.72],
  /** Up to the cage, the squeezes, down again; the hand opens, goes up off it and back to the stick. */
  up: [5.72, 6.9], squeeze: [[6.95, 7.45], [7.7, 8.22]], put: [8.3, 9.55], open: [9.55, 9.75], off: [9.7, 10.12], home2: [9.88, 11.1],
} as const

const clamp = (x: number): number => Math.max(0, Math.min(1, x))
const sm = (a: number, b: number, x: number): number => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k) }
/** Minimum jerk: how a hand goes from rest to rest. (Held to 0..1: by rounding it came out a hair over 1 at its end, a power of the rest was no number, and his shirt's cloth never got over that one picture.) */
const mj = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return clamp(t * t * t * (10 - 15 * t + 6 * t * t)) }

export interface DrinkNow {
  /** The stick on its way to where the glove takes it, the glove on it, and the stick set aside a little. */
  meet: number
  glove: number
  aside: number
  lent: boolean
  /** The blocker hand from the stick to over the bottle, down on it, how far open it is (1 = round the bottle), and whether it has it. */
  over: number
  down: number
  open: number
  holds: boolean
  /** The bottle from its holder to his mouth. */
  lift: number
  squeeze: number
  /** His eyes on the bottle, his head back, the water shaken off. */
  eyes: number
  back: number
  shake: number
}
export function drinkAt(s: number): DrinkNow {
  const D = DRINK_S
  const home = 1 - sm(D.home[0], D.home[1], s)
  return {
    meet: sm(D.meet[0], D.meet[1], s) * home,
    glove: sm(D.meet[0], D.meet[1] - 0.05, s) * home,
    aside: sm(D.lent, D.lent + 1, s) * (1 - sm(9.3, D.had - 0.15, s)),
    lent: s >= D.lent && s <= D.had,
    over: mj(D.over[0], D.over[1], s) * (1 - mj(D.home2[0], D.home2[1], s)),
    down: mj(D.down[0], D.down[1], s) * (1 - mj(D.off[0], D.off[1], s)),
    open: 1.4 * sm(D.lent - 0.02, D.lent + 0.5, s) - 0.4 * sm(D.close[0], D.close[1], s) + 0.4 * sm(D.open[0], D.open[1], s) - 1.4 * sm(10.7, D.had, s),
    holds: s >= D.up[0] && s <= D.put[1],
    lift: mj(D.up[0], D.up[1], s) * (1 - mj(D.put[0], D.put[1], s)),
    squeeze: D.squeeze.reduce((n, [a, b]) => n + sm(a, a + 0.16, s) * (1 - sm(b - 0.2, b, s)), 0),
    eyes: sm(3.6, 4.5, s) * (1 - sm(6, 6.8, s)) + sm(8.45, 9.2, s) * (1 - sm(9.85, 10.6, s)),
    back: sm(6, 6.95, s) * (1 - sm(8.22, 9, s)) * (1 - 0.2 * sm(7.35, 7.6, s) * (1 - sm(7.6, 7.85, s))),
    shake: 0.09 * Math.sin(2 * Math.PI * 1.5 * (s - 8.7)) * sm(8.65, 8.95, s) * (1 - sm(9.1, 9.5, s)),
  }
}

/** Where he stands to it: this far out from the goal line, and the bottle this far round to his left from straight ahead (rad), by the end of the ice. He never turns his back on the broadcast side. */
export const DRINK_STAND = { out: { left: 2.1, right: 2.3 }, turn: { left: -0.3, right: -1.3 } } as const
/** By the left net he faces it to take the bottle, with the picture taken from behind his blocker: so he turns out to the ice with it to drink, and back to put it away. */
export const DRINK_OUT = { yaw: -1.65, from: 5.7, take: 1.2, to: 8.25, back: 1.2 } as const
/** Where he goes for it and how far he comes round. `end` = -1 / +1, the bottle `behind` the line; `yaw` = the way he faces now. */
export function drinkStand(end: number, line: number, behind: number, yaw: number): { x: number; z: number; yaw: number } {
  const S = DRINK_STAND, right = end > 0, out = right ? S.out.right : S.out.left
  const x = end * (line - out), want = Math.atan2(end * (behind + out), 0) - (right ? S.turn.right : S.turn.left)
  let turn = Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw))
  // (nearly half way round: by the side the picture is taken from)
  if (!right && turn < -2.4) turn += 2 * Math.PI
  return { x, z: 0, yaw: turn }
}

/** The stick where the glove takes it from the blocker, and set aside while he drinks: in front of his left side, the blade just over the ice. (`ice` 0: held to the ice by goalieRig.ts it came to the end of its length with a jerk.) */
const MEET: StickHold = { p: [-0.5, 2.98, 1.42], n: [-0.4, 0, 0.9], heel: [-0.75, 0.3, 1.3], ice: 0 }
const ASIDE: StickHold = { p: [1, 2.5, 1.4], n: [-0.35, 0, 0.9], heel: [0.8, 0.02, 1.45], ice: 0 }
/** How far up the shaft from the blocker's fist the glove has it (ft). */
const GLOVE_UP = 0.85
/** The bottle at his mouth: the way from the cage to the foot of it (his head's frame), how far the spout stays off the bars (a little further between the squeezes), and where between the bars the water goes (from the head bone). */
const AT_MOUTH = { from: [-0.2, 0.05, 1], gap: 0.48, pump: 0.09, cage: [0, 0.1, 0.46], turn: 0.7 } as const
/** The hand comes down from this far over its place on the bottle (ft): clear of the spout. */
const OVER = 0.85
/** How far he draws it in between the stick and the bottle (ft). */
const IN = 0.8

const V3 = THREE.Vector3
const v = (a: readonly number[]): THREE.Vector3 => new V3(a[0], a[1], a[2])
const mixV = (a: V, b: V, k: number): V => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
const mixHold = (a: StickHold, b: StickHold, k: number): StickHold => ({ p: mixV(a.p, b.p, k), n: mixV(a.n, b.n, k), heel: mixV(a.heel, b.heel, k), ice: a.ice + (b.ice - a.ice) * k })

const F = fistFrame()
/** From the wrist to the middle of a bottle held in the fist (the hand bone's frame). */
export const IN_FIST = F.off.clone().addScaledVector(F.p, FIST.toPalm).addScaledVector(F.s, -FIST.along)
const FROM_FIST = new THREE.Matrix4().makeBasis(F.p, F.f, F.s).transpose()
/** The hand's turn that has a bottle standing along `up` with the fingers going round it the way of `fingers`. */
export function graspTurn(up: THREE.Vector3, fingers: THREE.Vector3): THREE.Quaternion {
  const s = up.clone().negate().normalize(), f = fingers.clone().addScaledVector(s, -fingers.dot(s)).normalize()
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.clone().cross(s), f, s).multiply(FROM_FIST))
}
/** From the stick (thumb down) to the bottle (thumb up) is half a turn of the hand: rolled over in line with his forearm (`along`), as an arm does it. Straight from one to the other his wrist folded. */
function rollOver(a: THREE.Quaternion, b: THREE.Quaternion, along: THREE.Vector3, k: number): THREE.Quaternion {
  const to = along.clone().normalize(), lined = (q: THREE.Quaternion): THREE.Quaternion => new THREE.Quaternion().setFromUnitVectors(new V3(0, -1, 0).applyQuaternion(q), to).multiply(q)
  const mid = lined(a).slerp(lined(b), 0.5)
  return a.clone().slerp(mid, k).slerp(mid.clone().slerp(b, k), k)
}
/** The way a bottle in that hand stands. */
const upIn = (q: THREE.Quaternion): THREE.Vector3 => F.s.clone().negate().applyQuaternion(q)

/** What his eyes are on: the bottle once he has turned to it, before and after that the puck as ever. */
export const drinkEyes = (s: number, foot: V, puck: V): V => (s > 2.8 && s < 10.9 ? [foot[0], foot[1] + BOTTLE.grip, foot[2]] : puck)

export interface Drink {
  frame: Pick<GoalieFrame, 'shape' | 'stick' | 'free' | 'flat' | 'takes'>
  /** Round the bottle or on the stick (0..1.4). */
  open: number
  /** The bottle in his hand (his frame): the middle of its waist and the way its spout points; null = it stands in its holder. */
  bottle: { at: THREE.Vector3; up: THREE.Vector3 } | null
  /** Water: from the spout to where it goes in between the bars; `on` 0..1. */
  jet: { from: THREE.Vector3; to: THREE.Vector3; on: number } | null
  squeeze: number
}

/** His body for it, without the hands: what the head's place is measured from. `foot` = the foot of the bottle in its holder, from him. */
export function drinkBody(from: Shape, s: number, foot: V): Shape {
  const d = drinkAt(s), a = Math.atan2(foot[0], foot[2]), reach = Math.max(sm(4.2, 5.2, s) * (1 - sm(5.7, 6.6, s)), sm(8.6, 9.4, s) * (1 - sm(9.8, 10.6, s)))
  const here = sm(1.2, 2.8, s) * (1 - sm(10.6, 11.8, s))
  // (his weight goes over with the hand; and he breathes)
  const breath = Math.sin(2 * Math.PI * 0.46 * s) * (0.022 + 0.025 * (1 - sm(3, 7, s))) * here
  return {
    ...from,
    hip: [from.hip[0] + 0.1 * reach * Math.sin(a) + 0.03 * here * Math.sin(1.3 * s), from.hip[1] - 0.04 * reach, from.hip[2] + 0.12 * reach * Math.cos(a)],
    back: [from.back[0] + breath + 0.16 * reach * Math.cos(a) - 0.16 * d.back, from.back[1] + 0.3 * a * reach, from.back[2] + 0.1 * reach * Math.sin(a) + 0.02 * here * Math.sin(1.3 * s)],
    look: [from.look[0] * (1 - d.back) + d.shake, from.look[1] + (-0.4 - from.look[1]) * d.back - breath * 0.5 + 0.12 * here * (1 - d.back)],
    eyes: from.eyes * (1 - here) + d.eyes * here,
  }
}

/**
 * All of him `s` seconds after the goal. `body` = drinkBody; `head` = his head bone as that body has it (his frame).
 */
export function drink(body: Shape, s: number, foot: V, head: { p: THREE.Vector3; q: THREE.Quaternion }): Drink {
  const d = drinkAt(s)
  const own: StickHold = { p: body.block.p, n: body.block.n, heel: body.heel, ice: body.ice }
  const given = mixHold(own, MEET, d.meet), stick = mixHold(given, ASIDE, d.aside)
  const held = stickHeld(stick)

  // the glove: its pocket on the shaft, fingers past it, the palm in toward him
  const on = held.grip.clone().addScaledVector(held.shaft, GLOVE_UP), n = new V3(-0.9, 0, -0.35)
  n.addScaledVector(held.shaft, -n.dot(held.shaft)).normalize()
  const takes: Shape = withPart(body, { glove: { p: [on.x, on.y, on.z], c: 1, g: [-0.25, -0.1, 1], n: [n.x, n.y, n.z], e: [0.8, -0.9, 0.1] } })
  const shape = withPart(blend(body, takes, 0, 0, d.glove), { block: { p: stick.p, n: stick.n, c: 0, e: mixV(body.block.e, [-0.45, -1, 0.05], Math.max(d.meet, d.over)) }, heel: stick.heel, ice: stick.ice })
  const eye: V = [foot[0], foot[1] + BOTTLE.grip, foot[2]]
  const frame: Drink['frame'] = { shape, flat: 1, takes: sm(0, 0.3, d.glove), ...(d.meet > 0 ? { stick } : {}) }
  if (!d.lent) return { frame, open: d.open, bottle: null, jet: null, squeeze: 0 }

  // the bottle's two places
  const stands = v(eye), UP = new V3(0, 1, 0)
  const elbow = new V3(-0.95, 0, 0.1), way = stands.clone().sub(elbow).setY(0).normalize()
  const qNet = graspTurn(UP, way)
  const away = v(AT_MOUTH.from).normalize().applyQuaternion(head.q), cage = v(AT_MOUTH.cage).applyQuaternion(head.q).add(head.p)
  const spout = cage.clone().addScaledVector(away, AT_MOUTH.gap + AT_MOUTH.pump * (1 - d.squeeze)), atMouth = spout.clone().addScaledVector(away, BOTTLE.tall - BOTTLE.grip)
  // (fingers over the top of it and across, the elbow down and out: the blocker's board stays beside his mask)
  const side = new V3(1, 0, 0).applyQuaternion(head.q)
  side.addScaledVector(away, -side.dot(away)).normalize()
  const over = away.clone().cross(side)
  if (over.y < 0) over.negate()
  const qMouth = graspTurn(away.clone().negate(), over.multiplyScalar(Math.cos(AT_MOUTH.turn)).addScaledVector(side, Math.sin(AT_MOUTH.turn)))

  // up out of the holder first, then across and in; it tips on the way
  const k = d.lift, up = 1 - (1 - k) ** 1.7, over2 = sm(0.1, 1, k), at = new V3(
    stands.x + (atMouth.x - stands.x) * over2,
    stands.y + (atMouth.y - stands.y) * up + 0.1 * Math.sin(Math.PI * k),
    stands.z + (atMouth.z - stands.z) * over2 + 0.3 * Math.sin(Math.PI * over2),
  )
  const q = qNet.clone().slerp(qMouth, sm(0.3, 0.98, k))
  const wrist = at.clone().sub(IN_FIST.clone().applyQuaternion(q))

  // the hand to it, from where the glove took the stick (not from the stick: that goes the other way), over the spout, and down round it
  if (!d.holds) {
    const o = clamp(d.over), high = wrist.clone().add(new V3(0, OVER * (1 - d.down), 0)), from = v(given.p)
    const across = o, turned = stickHeld(given).q
    wrist.set(from.x + (high.x - from.x) * across, from.y + (high.y - from.y) * (1 - (1 - o) ** 1.5), from.z + (high.z - from.z) * across)
    // (drawn in toward him on the way: rolled over the net his board went through the bottle and the bar)
    wrist.addScaledVector(way, -IN * Math.sin(Math.PI * o ** 0.7) ** 2)
    q.copy(rollOver(turned, qNet, new V3(way.x, 0.2, way.z), sm(0, 0.7, o)))
  }
  const tip = at.clone().addScaledVector(upIn(q), BOTTLE.tall - BOTTLE.grip)
  return {
    frame: { ...frame, free: { p: wrist, q } }, open: d.open, squeeze: d.squeeze,
    bottle: d.holds ? { at, up: upIn(q) } : null,
    jet: d.squeeze > 0.02 ? { from: tip, to: cage.addScaledVector(away, -0.12), on: d.squeeze } : null,
  }
}

/** All of him on his bones. The bottle goes to where his head is, and his trunk goes a little after his hand: so twice over, from the same start every time. */
export function poseDrink(rig: AthleteRig, at: { x: number; z: number; yaw: number }, shape: Shape, s: number, foot: V, puck: V): Drink {
  const body = drinkBody(shape, s, foot), eyes = drinkEyes(s, foot, puck), head = { p: new V3(0, 5.5, 0.35), q: new THREE.Quaternion() }
  if (drinkAt(s).lift > 0) for (let i = 0; i < 2; i++) {
    poseGoalie(rig, { ...at, ...drink(body, s, foot, head).frame, puck: eyes })
    new THREE.Matrix4().copy(rig.root.matrixWorld).invert().multiply(rig.bones.head.matrixWorld).decompose(head.p, head.q, new V3())
  }
  const d = drink(body, s, foot, head)
  poseGoalie(rig, { ...at, ...d.frame, puck: eyes })
  return d
}
