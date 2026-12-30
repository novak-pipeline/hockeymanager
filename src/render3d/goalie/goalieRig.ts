/**
 * A goalie's shape (shapes.ts) onto his bones: hips and trunk set, legs and arms solved from where the ankles and hands
 * are, the stick held rigid in the blocker hand. Every bone is written every frame, so nothing is left over from before.
 */
import * as THREE from 'three'
import type { AthleteRig } from '../athlete'
import type { HandShape, LegShape, Shape, V } from './shapes'

/** The way the hands hold things, in the hand bones' own frames (fingers run down -y; palm of the glove and board of the blocker look down -x). */
const HOLD = {
  /** The knob end of the shaft and the toe of the blade, from the blocker hand. */
  shaft: new THREE.Vector3(0.12, 0.5, -0.86).normalize(),
  blade: new THREE.Vector3(-0.19, 0.86, 0.47),
  /** The hand sits at the top of the paddle: heel to hand, ft; and the shaft's line passes this far off the wrist. */
  up: 2.62,
  /** The lowest point of the blade (its heel) from the stick bone, and how far the blade's edge runs down toward the toe off square to the shaft (rad). */
  foot: new THREE.Vector3(0.05, 0.32, 0),
  edge: 0.245,
  off: new THREE.Vector3(0.02, -0.35, -0.19),
  /** The middle of the glove's pocket and of the blocker's board, from the wrist. */
  pocket: new THREE.Vector3(-0.12, -0.42, 0.1),
  board: new THREE.Vector3(-0.26, -0.3, 0),
}

const V3 = THREE.Vector3
const v = (a: V): THREE.Vector3 => new V3(a[0], a[1], a[2])
const _m = new THREE.Matrix4()
const X = new V3(), Y = new V3(), Z = new V3()

/** A turn that takes +y to `y` and +z as near `z` as it can. */
function frameYZ(y: THREE.Vector3, z: THREE.Vector3, out = new THREE.Quaternion()): THREE.Quaternion {
  Y.copy(y).normalize()
  X.crossVectors(Y, z)
  if (X.lengthSq() < 1e-8) X.set(1, 0, 0)
  X.normalize()
  Z.crossVectors(X, Y)
  return out.setFromRotationMatrix(_m.makeBasis(X, Y, Z))
}
/** A turn that takes +x to `x` and +y as near `y` as it can. */
function frameXY(x: THREE.Vector3, y: THREE.Vector3, out = new THREE.Quaternion()): THREE.Quaternion {
  X.copy(x).normalize()
  Z.crossVectors(X, y)
  if (Z.lengthSq() < 1e-8) Z.set(0, 0, 1)
  Z.normalize()
  Y.crossVectors(Z, X)
  return out.setFromRotationMatrix(_m.makeBasis(X, Y, Z))
}
const SHAFT_FRAME = frameYZ(HOLD.shaft, new V3(-1, 0, 0)).invert()

/** His pad in the frame of its shin (goaliePads.ts): half its width, back to front, foot to top; `over` = how close over its top edge a glove may lie, `hand` = half a glove's thickness, `board` = the same for the blocker, `most` = the furthest a hand is moved. */
export const SLAB = { half: 0.45, back: 0.2, front: 0.54, low: -1.3, top: 1.16, over: 0.14, hand: 0.52, board: 0.6, most: 0.85 }
const _p = new THREE.Vector3(), _iq = new THREE.Quaternion()
const ease = (t: number): number => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k) }
/** How far the hand whose middle is `c` moves out past the outer edge of its own pad, so that it is beside it and not in it. */
export function offPad(k: 'L' | 'R', c: THREE.Vector3, knee: THREE.Vector3, shin: THREE.Quaternion): THREE.Vector3 {
  const s = k === 'L' ? 1 : -1, P = SLAB, w = k === 'L' ? P.hand : P.board
  _p.copy(c).sub(knee).applyQuaternion(_iq.copy(shin).invert())
  // (all the way while it is level with the slab, running out past its faces and its ends)
  const level = ease((P.top + P.over - _p.y) / P.over) * ease((_p.y - P.low + P.hand) / P.hand) * ease((P.front + P.hand - _p.z) / P.hand) * ease((_p.z - P.back + P.hand) / P.hand)
  // (and a hand on the inside of the leg is there on purpose)
  const out = Math.max(0, P.half + w - s * _p.x) * ease((s * _p.x + P.half) / 0.45)
  return _p.set(s * Math.min(P.most, out) * level, 0, 0).applyQuaternion(shin)
}

/** The middle joint of a two-bone limb from `a` to `b` bending toward `pole`; `b` is pulled in when out of reach. */
function bend(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, out: THREE.Vector3): number {
  const d = new V3().subVectors(b, a), full = d.length()
  const L = Math.min(Math.max(full, Math.abs(l1 - l2) + 0.02), (l1 + l2) * 0.998)
  d.divideScalar(full || 1)
  b.copy(a).addScaledVector(d, L)
  const along = (l1 * l1 + L * L - l2 * l2) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - along * along))
  const p = new V3().subVectors(pole, a)
  p.addScaledVector(d, -p.dot(d))
  if (p.lengthSq() < 1e-6) p.set(0, 0, 1).addScaledVector(d, -d.z)
  out.copy(a).addScaledVector(d, along).addScaledVector(p.normalize(), h)
  return full - L
}

/**
 * How far back an arm goes at the shoulder, off his chest (ft, + = ahead of the joint): a hand out beside him stays `ahead` of it, and an elbow
 * goes no further behind than `elbow`, `hang` more with the arm down at his side. The hands are planned off where he faces, so when his trunk
 * turned after a puck that had gone by him, or a hand was flung wide, the arm was left behind his back.
 */
export const ARM_BACK = { ahead: 0.32, out: 0.35, elbow: 0.22, hang: 0.4, soft: 0.1 } as const
const over = (d: number): number => 0.5 * (d + Math.hypot(d, ARM_BACK.soft)) - 0.5 * ARM_BACK.soft
/** What a wrist at `w` off its shoulder (chest frame, `m` +1 = his left) has to come forward by. */
const forward = (w: THREE.Vector3, m: number): number => over(ARM_BACK.ahead - w.z) * ease((w.x * m + 0.1) / ARM_BACK.out)

/**
 * A wrist (rad): free to bend back, forward and to its sides as far as `easy`, never past `most`; the forearm turns the hand over by `roll` to
 * either side of thumb up, never past `rollMost`. The elbow goes round the line from the shoulder to the hand (by `swing` at most, looked at every
 * `step`) to where the hand can be as it is meant with the least of that: it was a fixed place, and the glove stood on a folded wrist.
 */
export const WRIST = { easy: 0.45, most: 0.63, roll: 1.15, rollMost: 1.5, swing: 1.5, step: 0.25, sure: 0.05 } as const
/** `x` as far as `easy`, then slower and slower, never past `most`. */
const upTo = (x: number, easy: number, most: number): number => (x <= easy ? x : easy + (most - easy) * (1 - Math.exp((easy - x) / (most - easy))))
const DOWN = new THREE.Vector3(0, -1, 0)
const _sw = new THREE.Quaternion(), _tw = new THREE.Quaternion(), _hr = new THREE.Quaternion(), _hd = new THREE.Vector3()
/** A hand's turn off its forearm, in two: `sw` the bend of the wrist, `roll` the forearm's turn under it (rad). */
function wristTurn(fore: THREE.Quaternion, hand: THREE.Quaternion): { bend: number; roll: number } {
  _hr.copy(fore).invert().multiply(hand)
  _hd.copy(DOWN).applyQuaternion(_hr)
  _sw.setFromUnitVectors(DOWN, _hd)
  _tw.copy(_sw).invert().multiply(_hr)
  const a = 2 * Math.atan2(_tw.y, _tw.w)
  return { bend: _hd.angleTo(DOWN), roll: a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a }
}
/** The nearest to `hand` that a wrist on that forearm can do. */
export function wristHeld(fore: THREE.Quaternion, hand: THREE.Quaternion): THREE.Quaternion {
  const w = wristTurn(fore, hand), k = w.bend > 1e-6 ? upTo(w.bend, WRIST.easy, WRIST.most) / w.bend : 1
  _sw.slerp(_tw.identity(), 1 - k)
  _tw.setFromAxisAngle(_hd.set(0, 1, 0), Math.sign(w.roll) * upTo(Math.abs(w.roll), WRIST.roll, WRIST.rollMost))
  return fore.clone().multiply(_sw).multiply(_tw)
}

/** How far his head goes off his chest (rad): round, up (he looks out from under it bent over), down, and over to a side: freely, and at the most. */
export const NECK = { yaw: [0.9, 1.25], up: [0.7, 0.98], down: [0.5, 0.75], tip: [0.25, 0.42] } as const
const _ne = new THREE.Euler()
/** The nearest to `face` that his neck allows on that chest. */
export function neckHeld(chest: THREE.Quaternion, face: THREE.Quaternion): THREE.Quaternion {
  const e = _ne.setFromQuaternion(chest.clone().invert().multiply(face), 'YXZ'), to = (x: number, a: readonly [number, number]): number => Math.sign(x) * upTo(Math.abs(x), a[0], a[1])
  return chest.clone().multiply(new THREE.Quaternion().setFromEuler(_ne.set(to(e.x, e.x < 0 ? NECK.up : NECK.down), to(e.y, NECK.yaw), to(e.z, NECK.tip), 'YXZ')))
}

/** Both hands on the stick: the glove's pocket is on the shaft this far under the blocker hand (ft), the fingers and the way its palm looks. */
const TWO = { under: 1.05, g: [-0.35, -0.55, 0.7], n: [-0.75, 0, -0.6], e: [0.9, -0.9, 0.1] } as const
/** How much of the way round to the puck the open side of his glove goes, and the most of it across him and out (rad). */
const TO_PUCK = { share: 0.6, in: 0.5, out: 0.7 } as const
/** A post: its line, how far it is from the middle, its height; within `room` of it a hand goes up to `by` further out (ft). */
const POST = { x: 89, z: 3, top: 4.2, room: 0.7, by: 0.5 } as const

export interface GoalieFrame { x: number; z: number; yaw: number; roll?: number; shape: Shape; /** The puck in his own frame (his eyes). */ puck: V
  /** His stick is not in the blocker hand but where that hand would have it here (his other hand has it: drink.ts). */
  stick?: StickHold | undefined
  /** ...and the blocker hand is free: its wrist and its whole turn, in his frame. */
  free?: { p: THREE.Vector3; q: THREE.Quaternion } | undefined
  /** How far the blade lies flat, when that is not a matter of its being on the ice (0..1). */
  flat?: number | undefined
  /** How far his glove is on the shaft of the stick he is handing over: it goes where the shaft has it (0..1). */
  takes?: number | undefined }

/** The stick as the blocker hand holds it: the wrist, the way the board looks, the heel of the blade, and whether that is on the ice. */
export interface StickHold { p: V; n: V; heel: V; ice: number }
/** That hand's turn, the middle of its fist on the shaft, and the way the shaft runs up from it (his frame). */
export function stickHeld(h: StickHold): { q: THREE.Quaternion; grip: THREE.Vector3; shaft: THREE.Vector3 } {
  const w = v(h.p), q = blockTurn(w, { ice: h.ice, heel: h.heel, block: { n: h.n } })
  return { q, grip: HOLD.off.clone().applyQuaternion(q).add(w), shaft: HOLD.shaft.clone().applyQuaternion(q) }
}

/** What the last frame could not reach (ft past the limb's end), for the tests and the gym. */
export const lastReach = { glove: 0, block: 0, legL: 0, legR: 0, wristL: 0, wristR: 0 }

/**
 * How far round his head goes after a puck there (rad): as far as a neck turns, and with the puck behind him less and less, to straight ahead
 * when it is right behind. Kept at its end it changed shoulders in one picture as he turned past the puck.
 */
export function lookRound(px: number, pz: number): number {
  const a = Math.atan2(px, pz), far = Math.abs(a)
  return Math.sign(a) * Math.min(1.35, far) * (1 - ease((far - 1.9) / (Math.PI - 1.9)))
}

export function poseGoalie(rig: AthleteRig, f: GoalieFrame): void {
  const B = rig.bones, s = f.shape, D = rig.dims
  const root = rig.root
  root.position.set(f.x, 0, f.z)
  root.rotation.set(0, f.yaw, f.roll ?? 0)
  /** World (root-frame) turn of every bone written so far. */
  const q: Partial<Record<string, THREE.Quaternion>> = {}
  const at: Partial<Record<string, THREE.Vector3>> = {}
  const E = new THREE.Euler()
  const put = (name: keyof typeof B, parent: string | null, world: THREE.Quaternion, pos?: THREE.Vector3): void => {
    const pq = parent ? q[parent]! : new THREE.Quaternion()
    B[name].quaternion.copy(pq).invert().multiply(world)
    q[name] = world.clone()
    at[name] = pos ?? v(rig.restOff[name]).applyQuaternion(pq).add(at[parent!]!)
  }
  B.root.quaternion.identity()
  q.root = new THREE.Quaternion()
  at.root = new V3()
  const hip = v(s.hip)

  // hands: whole turns first, so the reach can be measured before the trunk is settled
  // (the trapper's open side goes round a little with the man who has the puck, before his feet do)
  const open = TO_PUCK.share * lookRound(f.puck[0], f.puck[2]) * s.eyes * (1 - ease(s.glove.c / 0.5)), aim = new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), Math.max(-TO_PUCK.in, Math.min(TO_PUCK.out, open)))
  const gq = aim.multiply(handTurn(s.glove))
  const gw = wristOf(s.glove, gq, HOLD.pocket), two = s.two ?? 0, alone = { w: gw.clone(), q: gq.clone() }
  const hw = v(s.block.p)
  let bq = blockTurn(hw, s)
  if (s.block.c > 0) { hw.addScaledVector(HOLD.board.clone().applyQuaternion(bq), -s.block.c); bq = blockTurn(hw, s) }
  if (f.free) { hw.copy(f.free.p); bq = f.free.q.clone() }
  /** The glove on the shaft as the other hand has it now. */
  const onShaft = (): void => {
    if (two <= 0) return
    const shaft = HOLD.shaft.clone().applyQuaternion(bq), on = HOLD.off.clone().applyQuaternion(bq).add(hw).addScaledVector(shaft, -TWO.under), n = v([...TWO.n])
    n.addScaledVector(shaft, -n.dot(shaft)).normalize()
    const turn = frameXY(n.negate(), v([...TWO.g]).negate())
    gq.copy(alone.q).slerp(turn, two)
    gw.copy(alone.w).lerp(on.addScaledVector(HOLD.pocket.clone().applyQuaternion(turn), -1), two)
  }
  onShaft()

  // trunk; where a hand is out of reach the hips and the lean go after it (a short man still gets his glove there)
  const lean: V = [...s.back]
  for (let pass = 0; pass < 3; pass++) {
    B.hips.position.copy(hip)
    put('hips', 'root', new THREE.Quaternion().setFromEuler(E.set(s.hipR[0], s.hipR[1], -s.hipR[2], 'YXZ')), hip.clone())
    const half = new THREE.Quaternion().setFromEuler(E.set(lean[0] * 0.5, lean[1] * 0.5, -lean[2] * 0.5, 'YXZ'))
    put('spine', 'hips', q.hips!.clone().multiply(half))
    put('chest', 'spine', q.spine!.clone().multiply(half))
    for (const [k, w] of [['L', gw], ['R', hw]] as const) {
      const sh = v(rig.restOff[`shoulder_${k}`]).applyQuaternion(q.chest!).add(at.chest!).add(v(rig.restOff[`upperarm_${k}`]).applyQuaternion(q.chest!))
      // (it comes in softly: begun all at once, the moment a hand is out of reach, his head jerked with it)
      const far = sh.distanceTo(w) - (D.upperArm + D.forearm) * 0.985, over = 0.5 * (far + Math.hypot(far, REACH_SOFT))
      if (far < -1) continue
      const to = w.clone().sub(sh).normalize()
      hip.x += to.x * over * 0.4
      hip.z += to.z * over * 0.3
      hip.y += Math.min(0, to.y) * over * 0.3 + Math.max(0, to.y) * over * 0.35
      lean[2] += to.x * over * 0.35
      lean[0] += (to.z * 0.3 - to.y * 0.2) * over
    }
  }

  // (his chest is where it will be: a hand it has left behind comes round with it, and the stick with that hand. One that meets the puck is where the puck is)
  const chestBack = q.chest!.clone().invert()
  const ahead = (): void => { for (const [k, w] of [['L', gw], ['R', hw]] as const) {
    if ((k === 'R' && f.free) || (k === 'L' && two > 0.5)) continue
    const sh = v(rig.restOff[`shoulder_${k}`]).add(v(rig.restOff[`upperarm_${k}`])).applyQuaternion(q.chest!).add(at.chest!), rel = w.clone().sub(sh).applyQuaternion(chestBack), by = forward(rel, k === 'L' ? 1 : -1) * (1 - 0.8 * ease(((k === 'L' ? s.glove : s.block).c - 0.6) / 0.4))
    if (by < 1e-4) continue
    w.add(new V3(0, 0, by).applyQuaternion(q.chest!))
    if (k === 'R') bq = blockTurn(hw, s)
  } }
  ahead()

  // head: his eyes on the puck, as far as a neck goes
  put('neck', 'chest', q.chest!.clone())
  const eye = at.neck!.clone()
  eye.y += 0.5
  const px = f.puck[0] - eye.x, py = f.puck[1] - eye.y, pz = f.puck[2] - eye.z
  const yaw = s.look[0] * (1 - s.eyes) + lookRound(px, pz) * s.eyes
  const pitch = (s.look[1] * (1 - s.eyes) + Math.max(-0.25, Math.min(0.75, Math.atan2(-py, Math.hypot(px, pz)))) * s.eyes)
  const face = neckHeld(q.chest!, new THREE.Quaternion().setFromEuler(E.set(pitch, yaw, -lean[2] * 0.35, 'YXZ')))
  put('neck', 'chest', q.chest!.clone().slerp(face, 0.5))
  put('head', 'neck', face)

  // legs
  for (const k of ['L', 'R'] as const) {
    const l: LegShape = s[k]
    const h = v(rig.restOff[`thigh_${k}`]).applyQuaternion(q.hips!).add(hip), a = v(l.a), knee = new V3()
    lastReach[k === 'L' ? 'legL' : 'legR'] = bend(h, a, D.thigh, D.shin, v(l.k), knee)
    // (a knee does not go through the ice: the pad under it is half a foot thick)
    const low = 0.56 - knee.y
    if (low > 0) { knee.y += low; const u = knee.clone().sub(h).normalize(); knee.copy(h).addScaledVector(u, D.thigh); const w = a.clone().sub(knee).normalize(); a.copy(knee).addScaledVector(w, D.shin) }
    const up = h.clone().sub(knee), pad = v(l.f)
    const fore = v(l.k).sub(h).normalize().lerp(pad.clone().normalize(), 0.35)
    put(`thigh_${k}`, 'hips', frameYZ(up, fore), h)
    put(`shin_${k}`, `thigh_${k}`, frameYZ(knee.clone().sub(a), pad), knee)
    const lie = q[`shin_${k}`]!.clone().multiply(new THREE.Quaternion().setFromEuler(E.set(0.25, 0, 0)))
    const stand = new THREE.Quaternion().setFromEuler(E.set(l.heel, l.toe, 0, 'YXZ'))
    // (his edges: the skate leans in with the shin, half of it)
    const sh = Math.atan2(knee.x - a.x, Math.max(0.3, knee.y - a.y))
    stand.multiply(new THREE.Quaternion().setFromEuler(E.set(0, 0, -sh * 0.45)))
    put(`foot_${k}`, `shin_${k}`, lie.slerp(stand, l.flat))
  }

  // (a pad that goes out or up as he steps takes the hand beside it along: the hands were clear of the pads where he stood, and in them on his way)
  for (const [k, w, h] of [['L', gw, s.glove], ['R', hw, s.block]] as const) {
    if (k === 'R' && f.free) continue
    const by = offPad(k, (k === 'L' ? HOLD.pocket : HOLD.board).clone().applyQuaternion(k === 'L' ? gq : bq).add(w), at[`shin_${k}`]!, q[`shin_${k}`]!).multiplyScalar((1 - ease((h.c - 0.2) / 0.5)) * (1 - (f.takes ?? 0)) * (1 - two))
    if (by.lengthSq() < 1e-8) continue
    w.add(by)
    if (k === 'R') bq = blockTurn(hw, s)
  }

  ahead()
  // (a hand that goes by a post as he moves across goes by in front of it, not through it)
  for (const [k, w, h] of [['L', gw, s.glove], ['R', hw, s.block]] as const) {
    if (k === 'R' && f.free) continue
    const m = (k === 'L' ? HOLD.pocket : HOLD.board).clone().applyQuaternion(k === 'L' ? gq : bq).add(w), cy = Math.cos(f.yaw), sy = Math.sin(f.yaw)
    const wx = f.x + m.x * cy + m.z * sy, wz = f.z - m.x * sy + m.z * cy, e = Math.sign(wx) || 1
    const near = Math.hypot(Math.abs(wx) - POST.x, Math.abs(wz) - POST.z) / POST.room
    if (near >= 1) continue
    const by = -e * POST.by * (1 - near * near) ** 2 * (1 - ease((h.c - 0.2) / 0.5)) * ease((POST.top - m.y) / 0.4)
    w.x += by * cy; w.z += by * sy
    if (k === 'R') bq = blockTurn(hw, s)
  }

  onShaft()

  // arms
  const arm = (k: 'L' | 'R', wrist: THREE.Vector3, turn: THREE.Quaternion, e: V): void => {
    B[`shoulder_${k}`].quaternion.identity()
    put(`shoulder_${k}`, 'chest', q.chest!.clone())
    const sh = v(rig.restOff[`upperarm_${k}`]).applyQuaternion(q.chest!).add(at[`shoulder_${k}`]!), el = new V3(), u = new V3(), w = new V3(), hinge = new V3()
    const limb = (d: THREE.Vector3): THREE.Quaternion => { const y = d.clone().negate().normalize(), z = new V3().crossVectors(hinge, y); return frameYZ(y, z) }
    const m = k === 'L' ? 1 : -1, line = new V3(), meant = v(e).applyQuaternion(q.chest!), middle = k === 'L' ? Math.max(s.glove.c, two) : 0, held = turn.clone()
    /** The arm with its elbow toward `pole` (chest-turned, from the shoulder). */
    const solve = (pole: THREE.Vector3): number => {
      const far = bend(sh, wrist, D.upperArm, D.forearm, pole.clone().add(sh), el)
      u.copy(el).sub(sh); w.copy(wrist).sub(el); hinge.crossVectors(u, w).negate()
      if (hinge.lengthSq() < 1e-6) hinge.set(1, 0, 0)
      return far
    }
    for (let pass = 0; pass < (middle > 0 ? 5 : 1); pass++) {
      line.copy(wrist).sub(sh).normalize()
      let sum = 0, by = 0
      for (let a = -WRIST.swing; a <= WRIST.swing + 1e-6; a += WRIST.step) {
        const to = wrist.clone()
        solve(meant.clone().applyAxisAngle(line, a))
        wrist.copy(to)
        const t = wristTurn(limb(w), turn), r = u.clone().applyQuaternion(chestBack), over1 = Math.max(0, t.bend - 0.38), over2 = Math.max(0, Math.abs(t.roll) - 1.05)
        // (out of his ribs, not behind his back, and not up over his shoulder)
        const x = r.x + m * 0.55, inside = Math.max(0, 1 - Math.hypot((x * m) / 0.78, r.z / 0.55)), behind = Math.max(0, -r.z - ARM_BACK.elbow), up = Math.max(0, r.y + 0.1)
        const cost = over1 * over1 * 1.6 + over2 * over2 * 1.6 + 0.06 * a * a + 3 * inside * inside + 2.5 * behind * behind + 0.8 * up, k1 = Math.exp(-cost / WRIST.sure)
        sum += k1; by += k1 * a
      }
      const pole = meant.clone().applyAxisAngle(line, sum > 0 ? by / sum : 0)
      const far = solve(pole)
      if (!pass) lastReach[k === 'L' ? 'glove' : 'block'] = far
      // (an elbow too far behind him swings down and round to the front, about the line from the shoulder to the hand)
      const p = pole.applyQuaternion(chestBack).normalize()
      const round = (): void => { for (let i = 0; i < 5; i++) {
        const r = el.clone().sub(sh).applyQuaternion(chestBack), back = over(-r.z - ARM_BACK.elbow - ARM_BACK.hang * Math.max(0, -r.y / D.upperArm))
        if (back < 0.01) break
        p.z += 1.2 * back; p.y -= 0.5 * back
        solve(p.clone().applyQuaternion(q.chest!))
      } }
      round()
      if (k === 'R') break
      // the catching glove turns on its wrist no further than a wrist goes; its pocket stays on the puck
      const now = wristHeld(limb(w), turn).slerp(turn, Math.max(f.takes ?? 0, two))
      wrist.addScaledVector(HOLD.pocket.clone().applyQuaternion(held), middle).addScaledVector(HOLD.pocket.clone().applyQuaternion(now), -middle)
      held.copy(now)
      solve(p.clone().applyQuaternion(q.chest!))
      round()
    }
    turn = held
    put(`upperarm_${k}`, `shoulder_${k}`, limb(u), sh)
    put(`forearm_${k}`, `upperarm_${k}`, limb(w), el)
    lastReach[k === 'L' ? 'wristL' : 'wristR'] = w.normalize().angleTo(new V3(0, -1, 0).applyQuaternion(turn))
    put(`hand_${k}`, `forearm_${k}`, turn, wrist)
  }
  arm('L', gw, gq, s.glove.e)
  arm('R', hw, bq, s.block.e)

  // the stick, rigid in the blocker hand (or where that hand left it)
  const { q: sq, grip, shaft } = f.stick ? stickHeld(f.stick) : { q: bq, grip: HOLD.off.clone().applyQuaternion(bq).add(hw), shaft: HOLD.shaft.clone().applyQuaternion(bq) }
  const toe = HOLD.blade.clone().applyQuaternion(sq)
  toe.addScaledVector(shaft, -toe.dot(shaft)).normalize()
  B.stick.position.copy(grip).addScaledVector(shaft, -HOLD.up - (f.stick ? 0 : s.grip ?? 0))
  B.stick.quaternion.setFromRotationMatrix(_m.makeBasis(toe, shaft, new V3().crossVectors(toe, shaft)))
  // the blade lies flat whatever the lie of the shaft: it turns about its heel (a hand's breadth of give, never more)
  const flat = Math.max(-0.35, Math.min(0.35, Math.atan2(-toe.y, shaft.y) + HOLD.edge)) * (f.flat ?? s.ice)
  const turn = new THREE.Quaternion().setFromAxisAngle(new V3(0, 0, 1), flat)
  B.stick_blade.quaternion.copy(B.stick.quaternion).multiply(turn)
  B.stick_blade.position.copy(HOLD.foot).sub(HOLD.foot.clone().applyQuaternion(turn)).applyQuaternion(B.stick.quaternion).add(B.stick.position)
  for (const n of ['uptwist_L', 'uptwist_R', 'foretwist_L', 'foretwist_R'] as const) B[n].quaternion.identity()
  root.updateMatrixWorld(true)
  rig.settleTwist()
}

/** The middle of his glove's pocket in the world, as last posed. */
export function gloveMiddle(rig: AthleteRig, out: THREE.Vector3): THREE.Vector3 {
  return out.copy(HOLD.pocket).applyMatrix4(rig.bones.hand_L.matrixWorld)
}

/** The glove's turn: the palm looks along `n`, the fingers as near `g` as that allows. */
function handTurn(h: HandShape): THREE.Quaternion {
  return frameXY(v(h.n).negate(), v(h.g).negate())
}
function wristOf(h: HandShape, turn: THREE.Quaternion, middle: THREE.Vector3): THREE.Vector3 {
  return v(h.p).addScaledVector(middle.clone().applyQuaternion(turn), -h.c)
}
/**
 * How high over the ice a hand still has the blade on it, of the paddle's length: whole up to `from`, never past `from + room`. The nearer the
 * hand is to the paddle's length the faster the blade has to come in under it, without end: a goalie who stood up swung it in at 22 ft/s and
 * stopped it dead. So the blade comes a little off the ice instead.
 */
const LIFTS = { from: 0.88, room: 0.09 } as const
/** The blocker hand's turn: the stick runs from the hand to its heel, and the board looks along `n` as near as that allows. */
function blockTurn(w: THREE.Vector3, s: { ice: number; heel: V; block: { n: V }; grip?: number }): THREE.Quaternion {
  const n = v(s.block.n), to = v(s.heel).sub(w), long = HOLD.up + (s.grip ?? 0) - HOLD.foot.y
  let q = frameYZ(to.clone().negate(), n).multiply(SHAFT_FRAME)
  if (s.ice <= 0) return q
  // the blade on the ice: the heel is as far out along its line as the paddle's length and the hand's height leave it
  const flat = Math.hypot(to.x, to.z) || 1, free = to.clone().normalize()
  for (let i = 0; i < 3; i++) {
    const grip = HOLD.off.clone().applyQuaternion(q)
    let h = Math.max(0.05, w.y + grip.y - 0.02)
    const past = h / long - LIFTS.from
    if (past > 0) h = long * (LIFTS.from + LIFTS.room * (1 - Math.exp(-past / LIFTS.room)))
    const out = Math.sqrt(long * long - h * h)
    const on = new V3((to.x / flat) * out, -h, (to.z / flat) * out).normalize()
    q = frameYZ(free.clone().lerp(on, s.ice).negate(), n).multiply(SHAFT_FRAME)
  }
  return q
}

/** From how far short of his reach the trunk begins to go after a hand (ft). */
const REACH_SOFT = 0.12
/** Hip joint to the side of his middle, thigh and shin, as his figure has them (ft). */
const LEG = { side: 0.444, thigh: 1.442, shin: 1.182 }
/**
 * A shape with its hands clear of its pads: a pad is a stiff slab that stands well over the knee, and a hand hanging beside a bent
 * leg would be in it (a shape turned to its other side keeps the hands of the first). Done once for every pose a night is planned
 * from, not on the moving man, so a hand goes smoothly from one clear place to the next. A hand that meets the puck (`c`) stays.
 */
export function clearHands(s: Shape): Shape {
  const hips = new THREE.Quaternion().setFromEuler(new THREE.Euler(s.hipR[0], s.hipR[1], -s.hipR[2], 'YXZ')), out: Partial<Record<'glove' | 'block', HandShape>> = {}
  for (const k of ['L', 'R'] as const) {
    const name = k === 'L' ? 'glove' : 'block', h = s[name]
    if (h.c >= 0.5) continue
    const hip = new V3((k === 'L' ? 1 : -1) * LEG.side, 0, 0).applyQuaternion(hips).add(v(s.hip)), a = v(s[k].a), knee = new V3()
    bend(hip, a, LEG.thigh, LEG.shin, v(s[k].k), knee)
    if (knee.y < 0.56) { knee.y = 0.56; knee.sub(hip).setLength(LEG.thigh).add(hip); a.sub(knee).setLength(LEG.shin).add(knee) }
    const shin = frameYZ(knee.clone().sub(a), v(s[k].f)), p = v(h.p)
    for (let pass = 0; pass < 2; pass++) {
      const turn = k === 'L' ? handTurn(h) : blockTurn(p, s), middle = (k === 'L' ? HOLD.pocket : HOLD.board).clone().applyQuaternion(turn).add(p)
      const x = offPad(k, middle, knee, shin).clone(), y = offPad(k, p, knee, shin)
      p.add(x.lengthSq() > y.lengthSq() ? x : y)
    }
    out[name] = { ...h, p: [p.x, p.y, p.z] }
  }
  return { ...s, ...out }
}
