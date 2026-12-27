/** Meet the moving pads after skating, grounding and follow springs have settled. */
import { Quaternion, Vector3 } from 'three'
import type { AthleteRig } from './athlete'
import { lane, rise } from './goalGather'
import { limbQuats } from './fightPose'
import { solveTwoBone } from './pose'
import { crouchRig } from './faceoffPose'
import { keepGrip } from './goalFinish'
import { easeArm } from './scorerGesture'

const delayOf = (k: number) => k === 1 ? 0 : k === -1 ? .14 : k === 2 ? .29 : .42

/** Turn the blade toward `trail` by `w` and pitch the shaft so it reaches the ice from the top glove. `ease` is how much
 *  of that turn is made (a stick coming down from over his head): on the way there it only has to stay out of the ice. */
function aimShaft(r: AthleteRig, top: 'L' | 'R', trail: number, w: number, ease = 1, slid = false) {
  const stick = r.bones.stick
  const axis = new Vector3().setFromMatrixColumn(stick.matrixWorld, 1).normalize()
  const palm = r.bones[`hand_${top}`].localToWorld(r.gripPalm[top].clone())
  const start = Math.atan2(-axis.x, -axis.z)
  const angle = start + w * Math.atan2(Math.sin(trail - start), Math.cos(trail - start))
  const down = slid ? Math.max(1.2, palm.clone().sub(new Vector3().setFromMatrixPosition(stick.matrixWorld)).dot(axis)) : r.dims.stickLen - .16
  const y = Math.min(.94, (palm.y - .04) / down)
  const flat = Math.sqrt(1 - y * y)
  const dir = new Vector3(-flat * Math.sin(angle), y, -flat * Math.cos(angle))
  if (ease < 1) {
    const part = axis.clone().applyQuaternion(new Quaternion().slerp(new Quaternion().setFromUnitVectors(axis, dir), ease))
    const side = Math.hypot(part.x, part.z)
    dir.copy(part.y > y && side > 1e-4 ? part.set((part.x / side) * flat, y, (part.z / side) * flat) : part)
  }
  const parent = stick.parent!.getWorldQuaternion(new Quaternion()).invert()
  stick.quaternion.premultiply(new Quaternion().setFromUnitVectors(axis.applyQuaternion(parent), dir.applyQuaternion(parent)))
  stick.updateMatrixWorld(true)
  r.bones.stick_blade.quaternion.copy(stick.quaternion)
  keepGrip(r, true, slid)
}

/** The scorer straightens into the hug instead of folding under it: blade kept on the ice, lower glove on the shaft. */
export function standScorer(r: AthleteRig, t: number, knee: boolean) {
  const from = knee ? 3.75 : 3
  const w = rise((t - from) / .8) * (1 - rise((t - 5) / .8))
  if (!w) return
  const top = r.topHand === r.bones.hand_L ? 'L' : 'R', low = top === 'L' ? 'R' : 'L'
  const palm = () => r.bones[`hand_${low}`].localToWorld(r.gripPalm[low].clone())
  const line = () => ({
    heel: new Vector3().setFromMatrixPosition(r.bones.stick.matrixWorld),
    axis: new Vector3().setFromMatrixColumn(r.bones.stick.matrixWorld, 1).normalize(),
  })
  const was = line(), held = palm().sub(was.heel)
  const along = held.dot(was.axis)
  const gripped = 1 - rise((held.addScaledVector(was.axis, -along).length() - .25) / .4)
  standOver(r, w)
  crouchRig(r, { lean: .28, twist: 0, look: .06, drop: 0, widen: 0 }, w * .85)
  r.root.updateMatrixWorld(true)
  keepGrip(r, true, true)
  aimShaft(r, top, 0, 0, w, true)
  if (!gripped) return
  const now = line()
  const wrist = new Vector3().setFromMatrixPosition(r.bones[`hand_${low}`].matrixWorld)
  easeArm(r, low, now.heel.addScaledVector(now.axis, along).sub(palm().sub(wrist)), gripped)
}

/**
 * Standing for the hug: how far the hips come up, each skate out from the middle and fore or aft of the hips (ft), how much of a straight leg he may use,
 * how high the hips are at least half way up (share of his legs; one who came in on a hard stop sat a foot lower than the rest), and how much of his delay
 * the last men in wait with it: they stand up as they come, not in the group.
 */
export const STAND = { up: .42, wide: .46, split: .14, leg: .975, low: .76, wait: .4 }
/**
 * Up over his skates by `w`, the skates brought in under him flat on the ice. (His hips went up over wherever his stride had the skates: a leg out to
 * the side stayed out, straight, and one that could not reach hung in the air with the whole man over his shadow.)
 */
export function standOver(r: AthleteRig, w: number) {
  if (w <= .001 || r.goalie) return
  const B = r.bones, d = r.dims
  r.root.updateMatrixWorld(true)
  const inv = r.root.matrixWorld.clone().invert(), turn = r.root.getWorldQuaternion(new Quaternion())
  const at = (b: keyof typeof B) => new Vector3().setFromMatrixPosition(B[b].matrixWorld).applyMatrix4(inv)
  const hips = at('hips')
  const legs = (['L', 'R'] as const).map((h) => {
    const side = h === 'L' ? 1 : -1, ankle = at(`foot_${h}`)
    const foot = B[`foot_${h}`].getWorldQuaternion(new Quaternion()).premultiply(turn.clone().invert())
    ankle.lerp(new Vector3(hips.x + side * STAND.wide, d.skate, hips.z + side * STAND.split), w)
    foot.slerp(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), side * .14), w)
    return { h, side, ankle, foot, hip: at(`thigh_${h}`) }
  })
  const reach = (1 - (1 - STAND.leg) * Math.min(1, 4 * w)) * (d.thigh + d.shin)
  // (no higher than his legs reach with the skates under him; a skate further out than that allows comes in, it does not pull his hips down)
  const tall = Math.min(...legs.map(({ ankle, hip }) => ankle.y + Math.sqrt(reach ** 2 - Math.min(.3, Math.hypot(hip.x - ankle.x, hip.z - ankle.z)) ** 2) - hip.y))
  const up = Math.min(tall, Math.max(STAND.up * w, (d.skate + STAND.low * (d.thigh + d.shin) - hips.y) * Math.min(1, 2 * w)))
  for (const { ankle, hip } of legs) {
    const x = ankle.x - hip.x, z = ankle.z - hip.z, far = Math.hypot(x, z), most = Math.sqrt(Math.max(0, reach ** 2 - (hip.y + up - ankle.y) ** 2))
    if (far > most) { ankle.x = hip.x + (x / far) * most; ankle.z = hip.z + (z / far) * most }
  }
  B.hips.position.y += up
  r.root.updateMatrixWorld(true)
  for (const { h, side, ankle, foot } of legs) {
    const hip = at(`thigh_${h}`), hint = new Vector3(side * .3, 0, 1).normalize()
    const s = solveTwoBone(hip, ankle, d.thigh, d.shin, hip.clone().add(ankle).multiplyScalar(.5).addScaledVector(hint, 3))
    const thigh = new Quaternion(), shin = new Quaternion()
    limbQuats(hip, new Vector3().copy(s.elbow as Vector3), new Vector3().copy(s.hand as Vector3), hint, -1, thigh, shin)
    for (const [bone, q] of [[B[`thigh_${h}`], thigh], [B[`shin_${h}`], shin], [B[`foot_${h}`], foot]] as const) {
      bone.quaternion.copy(bone.parent!.getWorldQuaternion(new Quaternion()).invert().multiply(turn).multiply(q))
      bone.updateMatrixWorld(true)
    }
  }
}

/** Nobody hugs from a skating squat: hips up over planted skates, chest up, eyes on the scorer. */
export function standTall(r: AthleteRig, k: number, t: number) {
  const delay = delayOf(k)
  const down = 1 - rise((t - 5 - delay * .35) / .8), w = rise((t - 2.95 - delay) / .8) * down
  standOver(r, rise((t - 2.95 - delay * STAND.wait) / .8) * down)
  if (!w) return
  crouchRig(r, { lean: .3, twist: 0, look: .12, drop: 0, widen: 0 }, w * .85)
}

/** Step 1, before the huddle spacing and its follow spring: where his body wants to be. */
export function greetPlace(r: AthleteRig, scorer: AthleteRig, yaw: number, k: number, t: number) {
  const delay = delayOf(k)
  const u = rise((t - 3.02 - delay) / .94) * (1 - rise((t - 4.86 - delay * .35) / .54))
  if (!u) return
  const out = new Vector3(Math.sin(yaw + lane(k)), 0, Math.cos(yaw + lane(k)))
  const offset = new Vector3().setFromMatrixPosition(scorer.bones.chest.matrixWorld).addScaledVector(out, k === 1 ? 2.34 : Math.abs(k) === 1 ? 2.68 : 2.85)
    .sub(new Vector3().setFromMatrixPosition(r.bones.chest.matrixWorld))
  offset.y = 0
  r.root.position.addScaledVector(offset, u)
  r.root.updateMatrixWorld(true)
}

/**
 * The stick arm of a man greeting the scorer: the glove out from his hips on its side, towards the scorer, and over them (ft), and how far round
 * from straight away from the scorer the shaft lies (rad).
 */
export const GREET_STICK = { wide: 1.3, on: .3, up: -.45, trail: 2.1 }

/** Step 2, from wherever he was actually drawn: gloves onto the scorer, stick trailed outside. */
export function greet(r: AthleteRig, scorer: AthleteRig, yaw: number, k: number, t: number) {
  const delay = delayOf(k)
  const theta = yaw + lane(k)
  const out = new Vector3(Math.sin(theta), 0, Math.cos(theta))
  const across = new Vector3(out.z, 0, -out.x)
  const at = (b: keyof typeof scorer.bones) => new Vector3().setFromMatrixPosition(scorer.bones[b].matrixWorld)
  const chest = at('chest')
  const B = r.bones
  const top = r.topHand === B.hand_L ? 'L' : 'R'
  const weight = rise((t - 3.18 - delay) / .76) * (1 - rise((t - 4.74 - delay * .35) / .54))
  if (!weight) return
  const left = at('upperarm_L'), right = at('upperarm_R')
  for (const h of ['L','R'] as const) {
    const sh = new Vector3().setFromMatrixPosition(B[`upperarm_${h}`].matrixWorld)
    if (h === top && k !== 1) {
      // The stick glove rides at his own outside hip, so the knob never pokes the back he is patting.
      const hip = new Vector3().setFromMatrixPosition(B.hips.matrixWorld)
      const wide = sh.clone().sub(new Vector3().setFromMatrixPosition(B.chest.matrixWorld)).setY(0).normalize()
      easeArm(r, h, hip.addScaledVector(wide, GREET_STICK.wide).addScaledVector(out, -GREET_STICK.on).setY(hip.y + GREET_STICK.up), weight)
      continue
    }
    const near = sh.distanceToSquared(left) < sh.distanceToSquared(right) ? left : right
    const target = near.clone().addScaledVector(out, .64)
    if (k === 1) {
      const sign = Math.sign(sh.clone().sub(chest).dot(across))
      target.copy(chest).addScaledVector(across, sign * .88).addScaledVector(out, .23)
      target.y += .62
    } else if (k === -1) {
      target.copy(at('head')).addScaledVector(out, .79)
      target.y += .28 + .09 * Math.sin(10 * t)
    } else if (k === -2) {
      target.copy(chest).addScaledVector(out, .92 + .09 * Math.sin(12 * t))
      target.y += .43
    }
    // The solver positions the wrist. Leave room for the padded fist.
    target.addScaledVector(sh.clone().sub(target).normalize(), .42)
    // A man still on his way keeps his glove down instead of reaching at air.
    const elbow = new Vector3().setFromMatrixPosition(B[`forearm_${h}`].matrixWorld)
    const arm = sh.distanceTo(elbow) + elbow.distanceTo(new Vector3().setFromMatrixPosition(B[`hand_${h}`].matrixWorld))
    const near01 = rise((arm + .55 - sh.distanceTo(target)) / .45)
    if (near01) easeArm(r, h, target, weight * near01)
  }
  // Trail the rigid shaft outside the huddle, pivoting at the retained glove.
  const side = top === 'L' ? 1 : -1
  aimShaft(r, top, theta + side * (k === 1 ? 1.34 : GREET_STICK.trail), weight)
}

const UP = new Vector3(0, 1, 0)
type Capsule = [Vector3, Vector3, number]
/** A team-mate's body for the shaft test: trunk, helmet, arms and thighs, a little fuller than the drawn pads. */
function bodyOf(r: AthleteRig): Capsule[] {
  const B = r.bones
  const at = (b: keyof typeof B) => new Vector3().setFromMatrixPosition(B[b].matrixWorld)
  const head = at('head')
  const parts: Capsule[] = [[at('hips'), at('neck'), .56], [head, head.clone().setY(head.y + .36), .5]]
  for (const h of ['L', 'R'] as const) {
    const elbow = at(`forearm_${h}`)
    const knee = at(`shin_${h}`)
    parts.push([at(`upperarm_${h}`), elbow, .23], [elbow, at(`hand_${h}`), .21], [at(`thigh_${h}`), knee, .32], [knee, at(`foot_${h}`), .25])
  }
  return parts
}
const su = new Vector3(), sv = new Vector3(), sw = new Vector3()
const unit = (x: number) => Math.max(0, Math.min(1, x))
function segmentsMeet(p: Vector3, q: Vector3, a: Vector3, b: Vector3, reach: number) {
  su.subVectors(q, p); sv.subVectors(b, a); sw.subVectors(p, a)
  const A = su.lengthSq() || 1e-9, Bv = su.dot(sv), C = sv.lengthSq() || 1e-9, D = su.dot(sw), E = sv.dot(sw)
  const det = A * C - Bv * Bv
  let x = det > 1e-8 ? unit((Bv * E - C * D) / det) : 0
  const y = unit((Bv * x + E) / C)
  x = unit((Bv * y - D) / A)
  return sw.addScaledVector(su, x).addScaledVector(sv, -y).lengthSq() < reach * reach
}
/** The point of pq nearest to ab, and the way there from ab. */
function nearest(p: Vector3, q: Vector3, a: Vector3, b: Vector3) {
  su.subVectors(q, p); sv.subVectors(b, a); sw.subVectors(p, a)
  const A = su.lengthSq() || 1e-9, Bv = su.dot(sv), C = sv.lengthSq() || 1e-9, D = su.dot(sw), E = sv.dot(sw)
  const det = A * C - Bv * Bv
  let x = det > 1e-8 ? unit((Bv * E - C * D) / det) : 0
  const y = unit((Bv * x + E) / C)
  x = unit((Bv * y - D) / A)
  const on = p.clone().addScaledVector(su, x)
  return { on, off: on.clone().sub(a).addScaledVector(sv, -y) }
}
/** Does his shaft or blade cross a team-mate's body? */
function shaftHits(r: AthleteRig, bodies: Capsule[][], pad = 0) {
  const heel = new Vector3().setFromMatrixPosition(r.bones.stick.matrixWorld)
  const knob = new Vector3().setFromMatrixColumn(r.bones.stick.matrixWorld, 1).setLength(r.dims.stickLen).add(heel)
  const blade = r.bladeWorld?.()
  const toe = blade ? blade.clone().lerp(heel, -1) : null
  for (const body of bodies) for (const [a, b, w] of body) {
    if (segmentsMeet(heel, knob, a, b, w + .07 + pad) || (toe && segmentsMeet(heel, toe, a, b, w + .08 + pad))) return true
  }
  return false
}
/** The scorer's stick, last of all: pushed out of his own legs, then tipped up until the blade is on the ice and not in
 *  it, turning about his top glove. Nothing moves until they touch, so it slides along them and never jumps. */
export function clearOwn(r: AthleteRig) {
  const stick = r.bones.stick, top = r.topHand === r.bones.hand_L ? 'L' : 'R'
  const palm = r.bones[`hand_${top}`].localToWorld(r.gripPalm[top].clone())
  const at = (b: keyof typeof r.bones) => new Vector3().setFromMatrixPosition(r.bones[b].matrixWorld)
  const turn = (from: Vector3, to: Vector3) => {
    const q = new Quaternion().setFromUnitVectors(from.normalize(), to.normalize())
    stick.quaternion.copy(stick.parent!.getWorldQuaternion(new Quaternion()).invert().multiply(q.multiply(stick.getWorldQuaternion(new Quaternion()))))
    stick.updateMatrixWorld(true)
    r.bones.stick_blade.quaternion.copy(stick.quaternion)
    keepGrip(r, true, true)
  }
  for (const h of ['L', 'R'] as const) for (const [a, b, w] of [[at(`thigh_${h}`), at(`shin_${h}`), .37], [at(`shin_${h}`), at(`foot_${h}`), .29]] as Capsule[]) {
    const heel = at('stick'), gap = nearest(palm, heel, a, b)
    const deep = w - gap.off.length(), arm = gap.on.distanceTo(palm)
    if (deep <= 0 || arm < .5 || gap.off.lengthSq() < 1e-8) continue
    turn(gap.on.clone().sub(palm), gap.on.addScaledVector(gap.off.normalize(), deep).sub(palm))
  }
  // Held up with the glove low (the swipe), the butt end would go through the ice: the shaft slides up through the glove.
  const axis = new Vector3().setFromMatrixColumn(stick.matrixWorld, 1).normalize(), foot = at('stick')
  const sunk = .05 - (foot.y + axis.y * r.dims.stickLen)
  if (sunk > 0 && axis.y < -.2) {
    const room = Math.max(0, r.dims.stickLen - .12 - palm.clone().sub(foot).dot(axis))
    stick.position.copy(stick.parent!.worldToLocal(foot.addScaledVector(axis, -Math.min(room, sunk / -axis.y))))
    stick.updateMatrixWorld(true)
    r.bones.stick_blade.position.copy(stick.position)
    r.bones.stick_blade.updateMatrixWorld(true)
  }
  for (let i = 0; i < 4; i++) {
    const heel = at('stick'), blade = r.bladeWorld?.()
    const low = blade ? Math.min(heel.y, 2 * blade.y - heel.y) : heel.y
    if (low >= .02) return
    const dir = heel.sub(palm)
    const long = dir.length(), flat = Math.hypot(dir.x, dir.z)
    if (flat < 1e-3) return
    const y = Math.min(0, dir.y + .02 - low), out = Math.sqrt(Math.max(0, long * long - y * y)) / flat
    turn(dir.clone(), dir.clone().set(dir.x * out, y, dir.z * out))
  }
}
type Held = { yaw: number; raise: number }
/** His stick turned `yaw` about the vertical and lifted `raise` (0..1) toward upright, blade high and out of the group,
 *  from the pose he was drawn in. The top glove stays on the shaft. */
function holdStick(r: AthleteRig, h: Held, out: Vector3) {
  const stick = r.bones.stick
  const world = stick.getWorldQuaternion(new Quaternion())
  if (h.raise > 0) {
    const axis = new Vector3(0, 1, 0).applyQuaternion(world)
    const up = new Vector3(-out.x * .3, -1, -out.z * .3).normalize()
    world.premultiply(new Quaternion().slerp(new Quaternion().setFromUnitVectors(axis, up), h.raise))
  }
  if (h.yaw) world.premultiply(new Quaternion().setFromAxisAngle(UP, h.yaw))
  stick.quaternion.copy(stick.parent!.getWorldQuaternion(new Quaternion()).invert().multiply(world))
  stick.updateMatrixWorld(true)
  r.bones.stick_blade.quaternion.copy(stick.quaternion)
  keepGrip(r, true)
}
const TRIES = [0, .3, -.3, .6, -.6, .9, -.9, 1.2, -1.2, 1.6, -1.6, 2.1, -2.1]
const LIFTS = [0, .25, .5, .75, 1]
/** ft of room a shaft keeps from a team-mate before it moves, and before it comes back down. */
const MARGIN = { go: .6, back: .8 } as const
/** rad/s round, share/s up: a stick waved clear, not snapped. */
const RATE = { yaw: 5, raise: 4 } as const
/**
 * A lifted stick never rests level: halfway from the ice to upright it lies across the group at shoulder height. `from`, `to`: how steeply the blade may
 * point down and up off the level there (sine). `cost`: how much sooner than that he takes any other clear line (s); `lift`: than lifting it at all.
 */
export const LEVEL = { on: true, from: -.45, to: .6, cost: 3, lift: .35 }
/** Step 3, after the huddle has its final spacing: a shaft that would cross a team-mate's body swings out to the
 *  nearest clear line or, pressed in too close for that, is lifted blade-up over the group, at a stick-waving speed
 *  rather than a snap. Back down the same way once it is clear. */
export function clearShafts(mates: { id: string; r: AthleteRig }[], bodies: AthleteRig[], held: Map<string, Held>, dt: number) {
  const shapes = bodies.map(bodyOf)
  for (const { id, r } of mates) {
    const own = bodies.indexOf(r)
    const chest = new Vector3().setFromMatrixPosition(r.bones.chest.matrixWorld)
    // the others near enough to matter, and the way out of the group (away from the nearest of them)
    let nearest: Vector3 | null = null
    const others = shapes.filter((b, i) => {
      if (i === own) return false
      const c = b[0]![1]
      const d = Math.hypot(c.x - chest.x, c.z - chest.z)
      if (d > 9) return false
      if (!nearest || d < Math.hypot(nearest.x - chest.x, nearest.z - chest.z)) nearest = c
      return true
    })
    const out = nearest ? chest.clone().sub(nearest as Vector3).setY(0) : new Vector3(1, 0, 0)
    if (out.lengthSq() < 1e-6) out.set(1, 0, 0)
    out.normalize()
    const was = held.get(id) ?? { yaw: 0, raise: 0 }
    const stick = r.bones.stick, q0 = stick.quaternion.clone(), p0 = stick.position.clone()
    const tryHold = (h: Held, pad: number) => {
      stick.quaternion.copy(q0); stick.position.copy(p0); stick.updateMatrixWorld(true)
      holdStick(r, h, out)
      return !shaftHits(r, others, pad)
    }
    // (as the last `tryHold` left it)
    const level = (h: Held) => {
      if (!LEVEL.on || h.raise <= 0) return false
      const up = -new Vector3().setFromMatrixColumn(stick.matrixWorld, 1).normalize().y
      return up > LEVEL.from && up < LEVEL.to
    }
    // (it moves at a skater's hands' pace, so it starts while there is still room: a margin to set off, more to come back)
    let want = was
    if (!tryHold(was, MARGIN.go) || level(was)) {
      // the clear hold nearest to how he has it now (no flicking from one side to the other), lower and straighter preferred
      let best = Infinity
      for (const pad of [MARGIN.go, 0]) {
        for (const raise of LIFTS) for (const yaw of TRIES) {
          const cost = Math.abs(yaw - was.yaw) / RATE.yaw + Math.abs(raise - was.raise) / RATE.raise + .04 * (Math.abs(yaw) + raise) + (LEVEL.on ? LEVEL.lift * raise : 0)
          if (cost >= best || !tryHold({ yaw, raise }, pad)) continue
          const all = cost + (level({ yaw, raise }) ? LEVEL.cost : 0)
          if (all < best) { best = all; want = { yaw, raise } }
        }
        if (best < Infinity) break
      }
      if (best === Infinity) want = { yaw: was.yaw, raise: 1 }
    } else if (was.yaw || was.raise) {
      if (tryHold({ yaw: 0, raise: 0 }, MARGIN.back)) want = { yaw: 0, raise: 0 }
      else if (LEVEL.on) { if (was.raise && tryHold({ yaw: was.yaw, raise: 0 }, MARGIN.back)) want = { yaw: was.yaw, raise: 0 } }
      else if (was.raise && tryHold({ yaw: was.yaw, raise: Math.max(0, was.raise - .25) }, MARGIN.back)) want = { yaw: was.yaw, raise: Math.max(0, was.raise - .25) }
    }
    const next = {
      yaw: was.yaw + Math.max(-RATE.yaw * dt, Math.min(RATE.yaw * dt, want.yaw - was.yaw)),
      raise: was.raise + Math.max(-RATE.raise * dt, Math.min(RATE.raise * dt, want.raise - was.raise)),
    }
    stick.quaternion.copy(q0); stick.position.copy(p0); stick.updateMatrixWorld(true)
    holdStick(r, next, out)
    held.set(id, next)
  }
}
