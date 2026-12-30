/**
 * A skater on his OWN bones that go after ours (docs/SKATER-REWORK.md). The clips, the arm IK and the grip move our 24 bones
 * as ever; just before he is drawn, each of his bones is turned as ours has turned from its rest. His limbs keep his own
 * lengths: elbow and knee are found between his shoulder or hip and our hand or skate, so the gloves hold the stick and the
 * steel stands on the ice exactly where ours do. whole.py writes his bones and what is held fast to our hands and feet.
 */
import * as THREE from 'three'
import type { BoneName } from './athlete'
import { RigBone } from './rigBone'
import { PRESS_SLOTS } from './press'
import { MIDDLE, type Build } from './build'
import { SWING_SLOTS } from './swing'
import { inRail, turnClear, type Rail } from './rail'
import { readArm, readTrunk, SleeveMemory, sleeveShares, SLEEVE_SLOTS } from './sleeves'
import { readCrease } from './creases'
import type { ArmBones } from './armTruth'

export interface Follow {
  names: string[]
  parents: number[]
  /** Where his joints are at rest (ft, over our skeleton at rest; his arms are out at his sides). */
  joints: ReadonlyArray<readonly [number, number, number]>
  /** Bones that ride on one of ours: hands, fingers and feet, as rows of a 3 x 4 matrix in that bone's frame. */
  fast: Record<string, [BoneName, number[]]>
  /** The arm poses his sleeves were hung in (sleeves.ts). */
  hung?: number[][]
  /** Which of them are the plain sleeve: creases are reckoned there (creases.ts). */
  plain?: boolean[]
  /** And the ways his trunk bends that the folds of his back and chest were hung in. */
  folds?: number[][]
  /** His gloves are not closed round our stick (a goalie's blocker and catcher). */
  loose?: boolean
}

const V = THREE.Vector3, Q = THREE.Quaternion, M = THREE.Matrix4
const DOWN = new V(0, -1, 0)
/** How far his collarbone drops from the T he was made in to arms that hang (rad). */
const DROP = (14 * Math.PI) / 180
/** How far a shoulder goes after a glove that is out of reach (rad). */
const REACH = 0.38
/** A limb is never quite straight; past this share of its length it is drawn longer instead, or the glove would leave the stick. */
const FULL = 0.985
/** His torso with room for a sleeve (ft): half its width and depth, and where its middle is. */
const TORSO = { a: 0.96, b: 0.74, z: 0.02 }
/** The shaft his gloves are closed round, in our left hand's frame (shopgear.py GRIP and AXIS). */
const GRIP = new V(-0.0716, -0.5299, -0.0094), AXIS = new V(-0.0606, 0.2648, -0.9624).normalize()
/** A glove turns onto the shaft as it really lies in the hand, this far at most (rad), and lets go of it between these gaps (ft). */
const SEAT = { most: 0.75, held: 0.45, free: 0.8 }
/** A hand lets go of the stick, or takes hold of it, in no less than this (s): the way from the shaft to the end of his own arm is up to a foot. */
const GRASP_S = 0.22
/** ...and goes no quicker than this over our hand to the shaft (ft/s): a stick drawn out of it in one picture does not take the glove along. */
const PULL_FTS = 12
/** ...and starts and stops no harder than this (ft/s²): from standing to that speed in one picture was a jump of its own. */
const PULL_FTS2 = 300
/** ...nor turns onto its line quicker than this (rad/s). */
const LAY_RADS = 10
/** How quickly his elbow goes over to a better place (1/s, a spring that does not swing past): of two good ones now this is a little better, now that. */
const SWING_W = 25
/** What a wrist does before it costs him: sines of its bend to the thumb's or little finger's side and to palm or back; and what more costs. */
const WRIST = { side: 0.34, flex: 0.8, sideCost: 3.2, flexCost: 1.6, backCost: 2 }
/** A hand that holds nothing: its turn and bends come in softly from the first number and never pass the second (rad). */
const LOOSE = { twist: [1.05, 1.4], flex: [0.7, 1.05], side: [0.22, 0.42] } as const
const soft = (x: number, [a, b]: readonly [number, number]): number => { const m = Math.abs(x); return m <= a ? x : Math.sign(x) * (a + (b - a) * Math.tanh((m - a) / (b - a))) }
/** How far a stick held in one hand lies across the fist, and from what side bend of the wrist on (rad). */
const ACROSS = { from: 0.45, most: 0.38 }
/** Turns of the elbow to try, each with its cosine and sine. */
const SWINGS = Array.from({ length: 21 }, (_, i) => ((i - 10) / 10) * 1.45).map((t) => [t, Math.cos(t), Math.sin(t)] as const)

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

interface Limb { s: 1 | -1; root: number; mid: number; end: number; up: number; twist: number; rootTwist: number; rest: number; our: [BoneName, BoneName, BoneName]; l1: number; l2: number; /** his own arm made as long as ours */ own: number; arm: boolean }

/** vec4s after his bones: pressed cloth, hung sleeves, swinging cloth. */
const SPARE = PRESS_SLOTS + SLEEVE_SLOTS + SWING_SLOTS

export class FollowSkeleton extends THREE.Skeleton {
  private readonly first: number
  private readonly at: THREE.Vector3[]
  /** Per bone: his points moved to its joint and turned to hang (limbs) as ours do. */
  private readonly lay: THREE.Matrix4[]
  private readonly now: THREE.Matrix4[]
  private readonly girth: THREE.Vector3[]
  private readonly turn: THREE.Quaternion[]
  private readonly fast: Array<[number, THREE.Matrix4] | null>
  private readonly our = new Map<string, number>()
  private readonly ourRest = new Map<string, THREE.Vector3>()
  private readonly q: THREE.Quaternion[]
  private readonly p: THREE.Vector3[]
  private readonly limbs: Limb[]
  /** Each hand's own seat on the shaft, and how it is turned with it. */
  private readonly seats: Array<{ hand: number; name: BoneName; s: 1 | -1; m: THREE.Matrix4; q: THREE.Quaternion; /** 0..1: how far it is off the shaft */ free: number; /** 0 on the stick, 1 let go of, on its way between. */ gone: number; /** how far the glove is moved over our hand, to the shaft, and how fast that goes (ft/s) */ pull: THREE.Vector3; pace: number; /** and how it is turned over it, onto the shaft's line */ lay: THREE.Quaternion; /** his elbow's swing from ours, and how fast it goes */ swing: [number, number]; rides: number[] }>
  private readonly id = new Map<string, number>()
  /** Longest any limb is drawn against its own length, last frame (the lab reads it). */
  readonly stretch = { arm: 1, leg: 1 }
  /** How tall and broad he is (build.ts): set through `size`. A goalie's own gear is one size, so he is too. */
  private build = MIDDLE
  /** His stick's length from its butt (our stick bone) to the heel, ft; 0 = he has none (press.ts). */
  stickLen = 0
  /** How far his cloth has swung off its place (swing.ts), a vec4 each, in the mesh's own space. */
  readonly swing = new Float32Array(SWING_SLOTS * 4)
  /** What his sleeves are on their way through (left, right), and the time they have not gone on for yet (swing.ts gives it; null = nobody does, and they take each shape at once). */
  private memory: [SleeveMemory, SleeveMemory] | null = null
  private due = 0
  /** Time goes on for his sleeves; they go with it at the next `update`. */
  pass(dt: number): void {
    const n = this.follow.hung?.length
    if (n) { this.memory ??= [new SleeveMemory(n), new SleeveMemory(n)]; this.due += dt }
  }
  private again = false
  /** A cut, a seek, or nobody saw him: his sleeves have the shape his arms ask for, in the very next picture too. */
  forget(): void { this.memory?.forEach((m) => m.forget()); this.again = true }
  /** He is put down somewhere else: his hands and elbows are where they belong there, at once. (Not by `forget`: his cloth calls that in every picture he is out of, and at any quick arm.) */
  afresh(): void { this.forget(); this.since = Infinity }
  /** Snow on his boots, snow on his clothes, sweat (manWear.ts), 0 to 1 each, and a number of his own. */
  readonly worn = new Float32Array(4)
  /** Drops on the front of his sweater (faceMarks.ts): how many (0 to 1), how dry, a number of his own. */
  readonly stained = new Float32Array(4)
  private empty = false
  /** Between begin and end one picture is drawn: his bones are looked at once in it, not again for the mirror in the ice. */
  private static count = 0
  private static now = 0
  static begin(): void { FollowSkeleton.now = ++FollowSkeleton.count }
  static end(): void { FollowSkeleton.now = 0 }
  private seen = 0
  /** Game time since his bones were last worked out (s). Infinite until somebody ticks him, and for a new man: he is taken as he stands. */
  private since = Infinity
  private who: string | null = null
  /** A hand is on its way onto the stick or off it, or an elbow to its place. */
  private grasping = false
  /** The game time this working out covers. */
  private step = Infinity
  /** One picture's game time, for what a hand does over time. Once a picture; a man nobody ticks (the bench) has each pose by itself. */
  tick(dt: number, who: string | null): void { this.since = who === this.who ? this.since + Math.max(0, dt) : Infinity; this.who = who }
  /** 0..1: this glove is AT something (a shoulder, a bottle): it keeps its place when his arm is shorter than ours. */
  readonly placed = { L: 0, R: 0 }
  /** The boards he leans on, if any. */
  rail: Rail | null = null
  private readonly placedWas = { L: 0, R: 0 }
  /** This empty hand is posed to the inch, wrist and all (cup/man.ts): it is drawn just so, with his elbow out this way from his shoulder (his mesh's space). */
  readonly posed: { L: THREE.Vector3 | null; R: THREE.Vector3 | null } = { L: null, R: null }
  /** The side an elbow goes to (from the line between shoulder and wrist; null = he finds his own), and how strictly (0..1: his chest and the boards do not turn it any more). */
  readonly side: { L: THREE.Vector3 | null; R: THREE.Vector3 | null } = { L: null, R: null }
  readonly strict = { L: 0, R: 0 }
  /** His own arm for whoever poses it so: his shoulder off ours (in our chest's frame, as last drawn), his two bones, and his wrist in our hand's frame. */
  ownArm(h: 'L' | 'R'): { S: THREE.Vector3; a: number; b: number; W: THREE.Vector3 } {
    const l = this.limbs.find((x) => x.arm && x.s === (h === 'L' ? 1 : -1))!, held = this.fast[l.end]
    if (this.ourQ('chest').lengthSq() < 0.5 || this.ourP('chest').lengthSq() === 0) this.update()
    return { S: this.carried(l.root, l.root, new V()).sub(this.ourP(l.our[0])).applyQuaternion(this.ourQ('chest').clone().invert()), a: l.l1 * this.build.tall, b: l.l2 * this.build.tall, W: held ? this.at[l.end]!.clone().applyMatrix4(held[1]) : new V() }
  }
  /** His hands are meshes on OUR hand bones (officialHands.ts), so his cuffs stay there. */
  bareHands = false
  /** 0..1: this hand's index finger out straight, the others still closed (pointCelly.ts). */
  readonly finger = { L: 0, R: 0 }
  private readonly fingerWas = { L: 0, R: 0 }
  private readonly index: Record<'L' | 'R', number[]>
  private readonly last: Float64Array
  private readonly stamps: number[] = []

  constructor(bones: THREE.Bone[], readonly follow: Follow, private readonly mesh: THREE.Object3D) {
    super(bones)
    this.first = bones.length
    this.index = { L: [], R: [] }
    this.last = new Float64Array(1 + (bones.length + 1) * 16).fill(NaN)
    this.boneMatrices = new Float32Array((bones.length + follow.names.length) * 16 + SPARE * 4)
    follow.names.forEach((n, i) => { this.id.set(n, i); this.jointId[n as Joint] = i })
    bones.forEach((b, i) => { this.our.set(b.name, i); this.ourRest.set(b.name, new V().setFromMatrixPosition(new M().copy(this.boneInverses[i]!).invert())) })
    for (const [side, k] of [['Left', 'L'], ['Right', 'R']] as const) {
      const ids = [side + 'Hand', ...['Proximal', 'Intermediate', 'Distal'].map((n) => `${side}Index${n}`)].map((n) => this.id.get(n))
      if (ids.every((i) => i !== undefined)) this.index[k] = ids as number[]
    }
    this.at = follow.joints.map((j) => new V(...j))
    this.now = follow.names.map(() => new M())
    this.girth = follow.names.map(() => new V(1, 1, 1))
    this.turn = follow.names.map(() => new Q())
    this.q = bones.map(() => new Q())
    this.p = bones.map(() => new V())
    this.fast = follow.names.map((n) => {
      const r = follow.fast[n]
      return r ? [this.our.get(r[0])!, new M().set(...(r[1] as Parameters<THREE.Matrix4['set']>).slice(0, 12) as unknown as Parameters<THREE.Matrix4['set']>)] : null
    })
    for (const h of this.fast) if (h) { const e = h[1].elements; e[3] = e[7] = e[11] = 0; e[15] = 1 }
    this.lay = this.at.map((a) => new M().makeTranslation(-a.x, -a.y, -a.z))
    this.limbs = []
    this.seats = ([['hand_L', 1], ['hand_R', -1]] as const).map(([name, s]) => ({ hand: this.our.get(name)!, name, s, m: new M(), q: new Q(), free: 0, gone: 0, pull: new V(), pace: 0, lay: new Q(), swing: [0, 0], rides: this.fast.flatMap((f, i) => (f && f[0] === this.our.get(name) ? [i] : [])) }))
    const id = (n: string): number => this.id.get(n)!
    for (const [side, k, s] of [['Left', 'L', 1], ['Right', 'R', -1]] as const) for (const arm of [true, false]) {
      const [a, b, c] = (arm ? ['UpperArm', 'LowerArm', 'Hand'] : ['UpperLeg', 'LowerLeg', 'Foot']).map((n) => id(side + n)) as [number, number, number]
      const hang = (from: number, to: number): void => {
        const v = this.at[to]!.clone().sub(this.at[from]!).normalize(), o = new Q()
        if (arm) { o.setFromAxisAngle(new V(0, 0, 1), (-s * Math.PI) / 2); v.applyQuaternion(o) }
        o.premultiply(new Q().setFromUnitVectors(v, DOWN))
        this.lay[from]!.premultiply(new M().makeRotationFromQuaternion(o))
      }
      hang(a, b); hang(b, c)
      const twist = id(side + (arm ? 'LowerArm_twist_01' : 'LowerLeg_twist_01')), rootTwist = id(side + (arm ? 'UpperArm_twist_01' : 'UpperLeg_twist_01'))
      // (a twist bone turns round its limb: laid out with it, about the limb's own joint)
      this.lay[twist] = this.lay[b]!.clone(); this.lay[rootTwist] = this.lay[a]!.clone()
      let l1 = this.at[a]!.distanceTo(this.at[b]!), l2 = this.at[b]!.distanceTo(this.at[c]!), own = 1
      if (arm) {
        // (the bought man's arm is 1.52 ft from shoulder to wrist, ours 1.83, a real man's of his height 2.0: as he came, every
        // arm in the picture was at full stretch and drawn up to 1.27 times as long on top of it, with no elbow in it)
        const [p, q, r] = ['upperarm', 'forearm', 'hand'].map((n) => this.ourRest.get(`${n}_${k}`))
        own = p && q && r ? Math.max(1, (p.distanceTo(q) + q.distanceTo(r)) / (l1 + l2)) : 1
        l1 *= own; l2 *= own
      }
      this.limbs.push({ s, arm, root: a, mid: b, end: c, up: id(side + (arm ? 'Shoulder' : 'UpperLeg')), twist, rootTwist, rest: 0, l1, l2, own, our: (arm ? [`upperarm_${k}`, `forearm_${k}`, `hand_${k}`] : [`thigh_${k}`, `shin_${k}`, `foot_${k}`]) as Limb['our'] })
    }
  }

  override computeBoneTexture(): this {
    const n = this.first + this.follow.names.length + SPARE / 4
    const size = Math.max(4, Math.ceil(Math.sqrt(n * 4) / 4) * 4)
    const m = new Float32Array(size * size * 4)
    m.set(this.boneMatrices!)
    this.boneMatrices = m
    this.boneTexture = new THREE.DataTexture(m as Float32Array<ArrayBuffer>, size, size, THREE.RGBAFormat, THREE.FloatType)
    this.boneTexture.needsUpdate = true
    return this
  }

  private ourQ(n: string): THREE.Quaternion { return this.q[this.our.get(n)!]! }
  private ourP(n: string): THREE.Vector3 { return this.p[this.our.get(n)!]! }

  /** Bone i turned by q with its joint at p. */
  private put(i: number, q: THREE.Quaternion, p: THREE.Vector3): void {
    this.turn[i]!.copy(q)
    this.now[i]!.makeRotationFromQuaternion(q).scale(this.girth[i]!).setPosition(p).multiply(this.lay[i]!)
  }
  /** Gives him his size: every bone longer by his height, and broader by his weight (his limbs less than his trunk, his head not at all). */
  size(b: Build): void {
    if (this.follow.loose || (b.tall === this.build.tall && b.wide === this.build.wide)) return
    this.build = b
    this.last.fill(NaN); this.seen = 0
    this.follow.names.forEach((n, i) => {
      const w = 1 + (b.wide - 1) * (n === 'Head' ? 0 : n === 'Neck' ? 0.4 : /Lower/.test(n) ? 0.4 : /Upper(Arm|Leg)/.test(n) ? 0.7 : 1)
      this.girth[i]!.set(w, n === 'Head' ? 1 : b.tall, w)
    })
  }
  /** Where bone `by` takes the joint of bone i. */
  private carried(by: number, i: number, out: THREE.Vector3): THREE.Vector3 { return out.copy(this.at[i]!).applyMatrix4(this.now[by]!) }

  /** A limb's bone along `dir` with its hinge along `side`, drawn `long` times as long. */
  private along(i: number, dir: THREE.Vector3, side: THREE.Vector3, p: THREE.Vector3, long: number, spin = 0): void {
    X.copy(side).addScaledVector(dir, -side.dot(dir)).normalize()
    Y.copy(dir).negate()
    Z.crossVectors(X, Y)
    B.makeBasis(X, Y, Z)
    if (spin) B.multiply(B2.makeRotationY(spin))
    this.turn[i]!.setFromRotationMatrix(B)
    this.now[i]!.copy(B.scale(S.copy(this.girth[i]!).multiply(T2.set(1, long, 1)))).setPosition(p).multiply(this.lay[i]!)
  }

  private solve(l: Limb): void {
    const [n1, n2, n3] = l.our, chest = this.id.get('Chest')!
    // his shoulder or hip where his body carries it, his wrist or ankle where our hand or skate holds it
    this.carried(l.arm ? l.up : this.id.get('Hips')!, l.root, A)
    this.carried(l.end, l.end, C)
    const seat = l.arm ? this.seats[l.s > 0 ? 0 : 1]! : null
    if (seat) this.loosen(l, seat, C)
    D.subVectors(C, A)
    const d = D.length(), tall = this.build.tall, long = Math.max(1, d / ((l.l1 + l.l2) * tall * FULL)), a = l.l1 * tall * long, b = l.l2 * tall * long
    D.divideScalar(d || 1)
    // our own elbow or knee says which way his bends
    T.subVectors(this.ourP(n3), this.ourP(n1)).normalize()
    const told = l.arm && this.empty ? this.posed[l.s > 0 ? 'L' : 'R'] ?? this.side[l.s > 0 ? 'L' : 'R'] : null
    if (told) { E.copy(told); T.copy(D) } else E.subVectors(this.ourP(n2), this.ourP(n1))
    E.addScaledVector(T, -E.dot(T))
    const bent = smooth(0.03, 0.18, E.length())
    F.set(0, 0, l.arm ? -1 : 1).applyQuaternion(this.ourQ(n1))
    E.normalize().multiplyScalar(bent).addScaledVector(F, 1 - bent)
    E.addScaledVector(D, -E.dot(D)).normalize()
    const cos = Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d))), out = a * Math.sqrt(1 - cos * cos)
    if (l.arm) {
      // the elbow swings round the line from shoulder to glove until the sleeve is clear of his chest and belly
      H.crossVectors(D, E)
      I.copy(this.now[chest]!).invert()
      // (shoulder, glove, and the elbow's circle, seen from above his chest in torso widths and depths)
      const m = I.elements, flat = (v: THREE.Vector3, w: number, r: number, o: number): number => (m[r]! * v.x + m[r + 4]! * v.y + m[r + 8]! * v.z + m[r + 12]! * w - o)
      const ax = flat(A, 1, 0, 0) / TORSO.a, az = flat(A, 1, 2, TORSO.z) / TORSO.b, cx = flat(C, 1, 0, 0) / TORSO.a, cz = flat(C, 1, 2, TORSO.z) / TORSO.b
      const mx = ax + flat(D, 0, 0, 0) * a * cos / TORSO.a, mz = az + flat(D, 0, 2, 0) * a * cos / TORSO.b
      const ex = flat(E, 0, 0, 0) * out / TORSO.a, ez = flat(E, 0, 2, 0) * out / TORSO.b, hx = flat(H, 0, 0, 0) * out / TORSO.a, hz = flat(H, 0, 2, 0) * out / TORSO.b
      // (and which way his wrist would bend: across the hand's palm and across its side)
      const hq = seat!.q, grip = this.follow.loose ? 0 : 1 - seat!.free
      const wx = X.set(1, 0, 0).applyQuaternion(hq), wy = Y.set(0, -1, 0).applyQuaternion(hq), wz = Z.set(0, 0, 1).applyQuaternion(hq), k0 = (d - a * cos) / b, k1 = out / b
      const w0 = [D.dot(wx) * k0, D.dot(wy) * k0, D.dot(wz) * k0], wE = [E.dot(wx) * k1, E.dot(wy) * k1, E.dot(wz) * k1], wH = [H.dot(wx) * k1, H.dot(wy) * k1, H.dot(wz) * k1]
      let sum = 0, w = 0
      for (const [t, ct, st] of SWINGS) {
        const gx = mx + ex * ct + hx * st, gz = mz + ez * ct + hz * st
        let deep = 0
        for (let k = 0; k < 5; k++) {
          const f = k < 2 ? 0.6 + 0.4 * k : 0.2 * (k - 1), x = k < 2 ? ax + (gx - ax) * f : gx + (cx - gx) * f, z = k < 2 ? az + (gz - az) * f : gz + (cz - gz) * f, r = x * x + z * z
          if (r < 1) { const e = 1 - Math.sqrt(r); deep += e * e }
        }
        let bend = 0
        if (grip > 0) {
          const side = Math.max(0, Math.abs(w0[2]! - wE[2]! * ct - wH[2]! * st) - WRIST.side), flex = Math.max(0, Math.abs(w0[0]! - wE[0]! * ct - wH[0]! * st) - WRIST.flex), back = Math.max(0, -(w0[1]! - wE[1]! * ct - wH[1]! * st))
          bend = grip * (WRIST.sideCost * side * side + WRIST.flexCost * flex * flex + WRIST.backCost * back * back)
        }
        const k = Math.exp(-(deep * 26 + bend + t * t * (told ? 3 + 60 * this.strict[l.s > 0 ? 'L' : 'R'] : 0.55)) * 7)
        sum += t * k; w += k
      }
      const want = sum / w, sw = seat!.swing
      if (this.step === Infinity) { sw[0] = want; sw[1] = 0 } else {
        const y = sw[0] - want, v = (sw[1] + SWING_W * y) * this.step, e = Math.exp(-SWING_W * this.step)
        sw[0] = want + (y + v) * e; sw[1] = (sw[1] - SWING_W * v) * e
        if (Math.abs(sw[0] - want) > 0.002) this.grasping = true
      }
      let t = sw[0]
      if (this.rail) {
        const e = new V(), rail = this.rail, turned = (k: number): THREE.Vector3 => e.copy(A).addScaledVector(D, a * cos).addScaledVector(E, out * Math.cos(t + k)).addScaledVector(H, out * Math.sin(t + k))
        t += turnClear((k) => inRail(rail, A, turned(k), C), l.s > 0 ? 1 : -1, told ? 2.4 - 2 * this.strict[l.s > 0 ? 'L' : 'R'] : 2.4)
      }
      E.multiplyScalar(Math.cos(t)).addScaledVector(H, Math.sin(t))
    }
    G.copy(A).addScaledVector(D, a * cos).addScaledVector(E, out)
    U.subVectors(G, A).normalize()
    L.subVectors(C, G).normalize()
    // the hinge: across the bend; where he is all but straight, as our own limb is turned
    N.crossVectors(U, L)
    const hinge = smooth(0.12, 0.45, N.length())
    if (l.arm) N.negate()
    N.normalize()
    F.set(1, 0, 0).applyQuaternion(this.ourQ(n1))
    T.set(0, -1, 0).applyQuaternion(this.ourQ(n1)); F.applyQuaternion(R.setFromUnitVectors(T, U))
    N.multiplyScalar(hinge).addScaledVector(F, 1 - hinge + 1e-4)
    const size = long * l.own
    this.along(l.root, U, N, A, size)
    this.along(l.mid, L, N, G, size)
    // half of what the upper arm or thigh has rolled against his body is taken back where it is joined on
    R.copy(this.turn[l.arm ? l.up : this.id.get('Hips')!]!).invert().multiply(this.turn[l.root]!)
    this.along(l.rootTwist, U, N, A, size, -0.5 * roll(R))
    // and the wrist's turn is shared along the forearm: its own bone a little, its twist bone most
    if (seat) this.wrist(l, seat, C)
    R.copy(this.turn[l.mid]!).invert().multiply(l.arm ? this.seats[l.s > 0 ? 0 : 1]!.q : this.ourQ(n3))
    const r = roll(R)
    if (l.arm) this.bare[l.s > 0 ? 0 : 1]!.copy(this.turn[l.mid]!)
    this.along(l.mid, L, N, G, size, (l.arm ? 0.2 : 0) * r)
    this.along(l.twist, L, N, G, size, (l.arm ? 0.72 : 0.5) * r)
    if (l.arm) this.stretch.arm = Math.max(this.stretch.arm, long); else this.stretch.leg = Math.max(this.stretch.leg, long)
  }

  /** Where the glove of a hand that holds nothing goes: his arm is not as long as ours, so it is bent as ours is and not pulled straight after our hand. */
  private loosen(l: Limb, h: FollowSkeleton['seats'][number], c: THREE.Vector3): void {
    const w = h.free * (1 - this.placed[l.s > 0 ? 'L' : 'R'])
    if (w <= 0) return
    const [n1, n2, n3] = l.our, S1 = this.ourP(n1), E1 = this.ourP(n2), W1 = this.ourP(n3), tall = this.build.tall
    T.copy(A).addScaledVector(U.subVectors(E1, S1).normalize(), l.l1 * tall).addScaledVector(U.subVectors(W1, E1).normalize(), l.l2 * tall).sub(c).multiplyScalar(w)
    this.shift(h, T)
    c.add(T)
  }
  private shift(h: FollowSkeleton['seats'][number], by: THREE.Vector3): void { for (const i of h.rides) { const e = this.now[i]!.elements; e[12]! += by.x; e[13]! += by.y; e[14]! += by.z } }
  /** ...and it lies to HIS forearm as ours does to our own (his elbow is not where ours is), inside what a wrist does. */
  private wrist(l: Limb, h: FollowSkeleton['seats'][number], c: THREE.Vector3): void {
    const w = h.free * (1 - this.finger[l.s > 0 ? 'L' : 'R'])
    if (w <= 0) {
      if (this.posed[l.s > 0 ? 'L' : 'R']) return
      // (a stick carried in one hand lies loose in the fist: it lies a little across it before the wrist folds sideways)
      const lone = this.follow.loose ? 0 : this.seats[l.s > 0 ? 1 : 0]!.free
      if (lone <= 0) return
      Z.set(0, 0, 1).applyQuaternion(h.q); L.subVectors(c, G).normalize()
      const side = Math.asin(Math.max(-1, Math.min(1, L.dot(Z)))), over = Math.abs(side) - ACROSS.from
      if (over <= 0) return
      Q2.setFromAxisAngle(X.set(1, 0, 0).applyQuaternion(h.q), -Math.sign(side) * lone * ACROSS.most * Math.tanh(over / ACROSS.most))
      // (about the middle of his fist, which stays on the shaft)
      Y.copy(GRIP).setX(GRIP.x * h.s).applyQuaternion(h.q).add(c)
      B.makeRotationFromQuaternion(Q2).setPosition(Y).multiply(B2.makeTranslation(-Y.x, -Y.y, -Y.z))
      for (const i of h.rides) this.now[i]!.premultiply(B)
      h.q.premultiply(Q2)
      return
    }
    R.copy(this.ourQ(l.our[1])).invert().multiply(this.ourQ(l.our[2]))
    if (R.w < 0) R.set(-R.x, -R.y, -R.z, -R.w)
    const t = roll(R)
    Q2.setFromAxisAngle(T.set(0, 1, 0), -t).multiply(R)
    if (Q2.w < 0) Q2.set(-Q2.x, -Q2.y, -Q2.z, -Q2.w)
    const n = Math.hypot(Q2.x, Q2.z), k = n > 1e-6 ? (2 * Math.atan2(n, Q2.w)) / n : 0
    T.set(soft(Q2.x * k, LOOSE.side), 0, soft(Q2.z * k, LOOSE.flex))
    const b = T.length()
    Q2.setFromAxisAngle(T.multiplyScalar(1 / (b || 1)), b)
    R.setFromAxisAngle(T.set(0, 1, 0), soft(t, LOOSE.twist)).multiply(Q2).premultiply(this.turn[l.mid]!)
    // (from how it was turned to how it lies now, about the wrist)
    Q2.copy(h.q); h.q.slerp(R, w)
    B.makeRotationFromQuaternion(Q2.invert().premultiply(h.q)).setPosition(c).multiply(B2.makeTranslation(-c.x, -c.y, -c.z))
    for (const i of h.rides) this.now[i]!.premultiply(B)
  }

  /** Turns a glove onto the shaft where a hand holds it: our hand, stick and grip stay as they are. */
  private seat(h: FollowSkeleton['seats'][number]): void {
    const stick = this.empty ? undefined : this.our.get('stick'), q = this.q[h.hand]!, p = this.p[h.hand]!
    h.q.copy(q)
    h.m.makeRotationFromQuaternion(q).setPosition(p)
    h.free = this.follow.loose || this.bareHands || (this.empty && this.posed[h.s > 0 ? 'L' : 'R']) ? 0 : 1
    if (stick === undefined) return
    A.copy(GRIP); D.copy(AXIS); A.x *= h.s; D.x *= h.s
    R.copy(q).invert()
    C.set(0, 1, 0).applyQuaternion(this.q[stick]!).applyQuaternion(R)
    if (C.dot(D) < 0) C.negate()
    E.copy(this.p[stick]!).sub(p).applyQuaternion(R)
    // (the place on the shaft nearest the middle of his fist)
    E.addScaledVector(C, T.subVectors(A, E).dot(C)).sub(A)
    // (how far gone from it: at once by where the hand is, but over a while. The stick is often drawn out of a hand in one picture)
    const gone = Math.min(1, Math.max(0, (E.length() - SEAT.held) / (SEAT.free - SEAT.held))), most = this.step / GRASP_S
    h.gone += Math.max(-most, Math.min(most, gone - h.gone))
    if (h.gone !== gone) this.grasping = true
    const on = 1 - smooth(0, 1, h.gone), angle = Math.acos(Math.min(1, C.dot(D)))
    h.free = this.bareHands ? 0 : 1 - on
    E.multiplyScalar(1 - smooth(0, 1, gone)).sub(h.pull)
    const far = E.length(), step = Math.min(PULL_FTS, h.pace + PULL_FTS2 * this.step, Math.sqrt(2 * PULL_FTS2 * far)) * this.step
    if (this.step > 0) h.pace = this.step < Infinity ? Math.min(far, step) / this.step : 0
    if (far > step) { E.multiplyScalar(step / far); this.grasping = true }
    h.pull.add(E)
    Q2.setFromUnitVectors(D, C)
    R.identity().slerp(Q2, on * Math.min(1, SEAT.most / Math.max(angle, 1e-4)))
    const turn = h.lay.angleTo(R), round = LAY_RADS * this.step
    if (turn > round) { h.lay.slerp(R, round / turn); this.grasping = true } else h.lay.copy(R)
    R.copy(h.lay)
    h.q.multiply(R)
    T.copy(A).applyQuaternion(R)
    h.m.multiply(B2.makeRotationFromQuaternion(R).setPosition(T.subVectors(A, T).add(h.pull)))
  }

  /** Whether he has moved since he was last worked out: the reflection in the ice and the picture ask for the same pose. */
  private moved(): boolean {
    const last = this.last
    let same = last[0] === this.stickLen, k = 1
    last[0] = this.stickLen
    for (let i = -1; i < this.bones.length; i++) {
      const b = i < 0 ? this.mesh : this.bones[i]!, e = b.matrixWorld.elements
      // (a bone that has not been written since is where it was; one that has may be back there)
      if (same && b instanceof RigBone) { if (b.stamp === this.stamps[i]) { k += 16; continue } this.stamps[i] = b.stamp }
      else if (b instanceof RigBone) this.stamps[i] = b.stamp
      if (same) { let c = 0; while (c < 16 && last[k + c] === e[c]) c++; same = c === 16 }
      if (!same) last.set(e, k) // (from the first difference on there is nothing left to find out)
      k += 16
    }
    return !same
  }

  override update(): void {
    const picture = FollowSkeleton.now
    if (picture !== 0 && this.seen === picture) return
    this.seen = picture
    const F1 = this.finger, F0 = this.fingerWas, P1 = this.placed, P0 = this.placedWas, turned = F1.L !== F0.L || F1.R !== F0.R || P1.L !== P0.L || P1.R !== P0.R
    // (time in which he stood still is spent: saved up, it let go of the stick in one picture)
    if (!this.moved() && !turned && !this.again && !(this.grasping && this.since > 0)) { if (this.since < Infinity) this.since = 0; return }
    this.again = this.grasping = false
    this.step = this.since
    F0.L = F1.L; F0.R = F1.R; P0.L = P1.L; P0.R = P1.R
    super.update()
    const id = this.id, W = this.mesh.matrixWorld
    I.copy(W).invert()
    // (a man without a stick has it shrunk to nothing: officials, most of the bench)
    this.empty = !!this.follow.loose
    this.bones.forEach((b, i) => { B.multiplyMatrices(I, b.matrixWorld); B.decompose(this.p[i]!, this.q[i]!, S); if (b.name === 'stick' && S.x < 0.01) this.empty = true })
    this.stretch.arm = this.stretch.leg = 1
    if (this.since < Infinity || this.who !== null) this.since = 0
    for (const h of this.seats) this.seat(h)
    for (let i = 0; i < this.fast.length; i++) {
      const h = this.fast[i]
      const held = h && this.seats.find((s) => s.hand === h[0])
      if (held) this.now[i]!.multiplyMatrices(held.m, h[1])
      else if (h) this.now[i]!.makeRotationFromQuaternion(this.q[h[0]]!).setPosition(this.p[h[0]]!).multiply(h[1])
    }
    for (const k of ['L', 'R'] as const) if (F1[k] > 0.001) this.pointOut(this.index[k], F1[k])
    const hips = id.get('Hips')!, spine = id.get('Spine')!, chest = id.get('Chest')!, top = id.get('UpperChest')!, neck = id.get('Neck')!, head = id.get('Head')!
    A.copy(this.at[hips]!).sub(this.ourRest.get('hips')!).applyQuaternion(this.ourQ('hips')).add(this.ourP('hips'))
    if (this.build.tall !== 1) {
      // (his skates stay where they are: longer legs carry his hips higher over them, bent as they were)
      T2.set(0, 1, 0).transformDirection(I)
      const over = A.dot(T2) - 0.5 * (this.ourP('foot_L').dot(T2) + this.ourP('foot_R').dot(T2))
      A.addScaledVector(T2, Math.max(0, over) * (this.build.tall - 1))
    }
    this.put(hips, this.ourQ('hips'), A)
    this.now[id.get('Root')!]!.copy(this.now[hips]!)
    this.put(spine, this.ourQ('spine'), this.carried(hips, spine, A))
    this.put(chest, R.slerpQuaternions(this.ourQ('spine'), this.ourQ('chest'), 0.5), this.carried(spine, chest, A))
    this.put(top, this.ourQ('chest'), this.carried(chest, top, A))
    this.put(neck, this.ourQ('neck'), this.carried(top, neck, A))
    // (a goalie's mask rides on our head, so his has to be where ours is; anyone else's helmet is his own)
    if (this.follow.loose) A.copy(this.at[head]!).sub(this.ourRest.get('head')!).applyQuaternion(this.ourQ('head')).add(this.ourP('head'))
    else this.carried(neck, head, A)
    this.put(head, this.ourQ('head'), A)
    for (const l of this.limbs) {
      if (l.arm) {
        R.setFromAxisAngle(F.set(0, 0, 1), -l.s * DROP).premultiply(this.ourQ(l.s > 0 ? 'shoulder_L' : 'shoulder_R'))
        this.put(l.up, R, this.carried(top, l.up, A))
        // a glove out of his reach: his shoulder goes after it first, as a man's does
        this.carried(l.up, l.root, G)
        this.carried(l.end, l.end, C)
        const h = this.seats[l.s > 0 ? 0 : 1]!, loose = h.free * (1 - this.placed[l.s > 0 ? 'L' : 'R'])
        // (from as far as OUR shoulder is from it, so his elbow keeps the bend ours has)
        const [n1, , n3] = l.our, short = C.distanceTo(G) - Math.min(l.l1 + l.l2 - 0.02, this.ourP(n1).distanceTo(this.ourP(n3))) * this.build.tall
        if (short > 0) {
          D.subVectors(G, A); E.subVectors(C, A)
          F.crossVectors(D, E)
          const across = F.length() / E.length() // (how squarely the collarbone lies to the way there)
          const angle = (1 - loose) * REACH * Math.tanh(short / Math.max(0.25, across) / REACH)
          Q2.setFromAxisAngle(F.normalize(), angle)
          this.put(l.up, R.premultiply(Q2), A)
        }
      }
      this.solve(l)
    }
    const out = this.boneMatrices!
    for (let i = 0; i < this.now.length; i++) B.multiplyMatrices(W, this.now[i]!).toArray(out, (this.first + i) * 16)
    this.pressed(out, (this.first + this.now.length) * 16)
    this.sleeves(out, (this.first + this.now.length) * 16 + PRESS_SLOTS * 4)
    this.swung()
  }
  /** An arm for measuring (armTruth.ts), in the mesh's space: ours as posed, or his as drawn. */
  armBones(h: 'L' | 'R', drawn: boolean): ArmBones {
    const l = this.limbs.find((x) => x.arm && x.s === (h === 'L' ? 1 : -1))!, v = (): THREE.Vector3 => new V()
    if (drawn) return { S: this.carried(l.root, l.root, v()), E: this.carried(l.mid, l.mid, v()), W: this.carried(l.end, l.end, v()), upper: this.turn[l.root]!.clone(), fore: this.bare[l.s > 0 ? 0 : 1]!.clone(), hand: this.seats[l.s > 0 ? 0 : 1]!.q.clone(), chest: new M().makeRotationFromQuaternion(this.turn[this.id.get('UpperChest')!]!).setPosition(this.carried(this.id.get('UpperChest')!, this.id.get('UpperChest')!, v())) }
    const [a, b, c] = l.our
    return { S: this.ourP(a).clone(), E: this.ourP(b).clone(), W: this.ourP(c).clone(), upper: this.ourQ(a).clone(), fore: this.ourQ(b).clone(), hand: this.ourQ(c).clone(), chest: new M().makeRotationFromQuaternion(this.ourQ('chest')).setPosition(this.ourP('chest')) }
  }
  /** Each forearm before the wrist's turn is shared along it. */
  private readonly bare = [new Q(), new Q()]
  /** His swinging cloth has moved: the card gets it with his bones. */
  swung(): void {
    this.boneMatrices!.set(this.swing, (this.first + this.now.length) * 16 + (PRESS_SLOTS + SLEEVE_SLOTS) * 4)
    this.boneMatrices!.set(this.worn, (this.first + this.now.length) * 16 + (PRESS_SLOTS + 6) * 4)
    this.boneMatrices!.set(this.stained, (this.first + this.now.length) * 16 + (PRESS_SLOTS + 7) * 4)
    if (this.boneTexture) this.boneTexture.needsUpdate = true
  }

  /** The index finger unrolled knuckle by knuckle to how it lies in his open hand, a little past it to be dead straight. */
  private pointOut(ids: number[], w: number): void {
    if (ids.length < 4) return
    const hand = this.now[ids[0]!]!
    P2.copy(this.at[ids[1]!]!).applyMatrix4(hand)
    for (let k = 1; k < 4; k++) {
      const i = ids[k]!
      R.setFromRotationMatrix(hand)
      Q2.setFromRotationMatrix(this.now[i]!).slerp(R, w)
      // (each piece of the finger from its own knuckle, wherever the piece before it has put that)
      T.copy(this.at[i]!).applyQuaternion(Q2)
      const next = ids[k + 1]
      const p = P2.clone()
      if (next !== undefined) P2.add(A.copy(this.at[next]!).sub(this.at[i]!).applyQuaternion(Q2))
      this.now[i]!.makeRotationFromQuaternion(Q2).setPosition(p.sub(T))
    }
  }

  /** Which of the hung poses each arm is nearest to (sleeves.ts). */
  private sleeves(out: Float32Array, at: number): void {
    const hung = this.follow.hung
    if (!hung) return
    const chest = this.turn[this.id.get('UpperChest')!]!
    D.set(0, -1, 0).transformDirection(I.copy(this.mesh.matrixWorld).invert())
    for (const l of this.limbs) if (l.arm) sleeveShares(hung, readArm(l.s, this.carried(l.root, l.root, A), this.carried(l.mid, l.mid, G), this.carried(l.end, l.end, C), chest, D), out, at + (l.s > 0 ? 0 : 8), true)
    this.memory?.forEach((m, i) => m.go(out, at + i * 8, this.due))
    this.due = 0
    const smooth = this.follow.plain
    if (smooth) for (const l of this.limbs) if (l.arm) {
      const o = at + (l.s > 0 ? 0 : 8)
      let plain = 1
      for (let i = 0; i < 4; i++) if (!smooth[out[o + i]!]) plain -= out[o + 4 + i]!
      readCrease(this.carried(l.root, l.root, A), this.carried(l.mid, l.mid, G), this.carried(l.end, l.end, C), this.turn[l.root]!, this.bare[l.s > 0 ? 0 : 1]!, plain, out, at + (l.s > 0 ? 28 : 30))
    }
    if (!this.follow.folds) return
    const joint = (n: string, v: THREE.Vector3): THREE.Vector3 => { const i = this.id.get(n)!; return this.carried(i, i, v) }
    sleeveShares(this.follow.folds, readTrunk(joint('Hips', A), joint('UpperChest', G), this.turn[this.id.get('Hips')!]!, chest, D, [joint('LeftUpperArm', C), joint('LeftLowerArm', E), joint('RightUpperArm', F), joint('RightLowerArm', H)]), out, at + 16)
  }

  private readonly jointId = {} as Record<Joint, number>
  private readonly outs = CORES.map(() => new V())
  private readonly nears = CORES.map(() => 0)
  /** What his cloth gives way to this frame (press.ts), in the mesh's own space. */
  private pressed(out: Float32Array, at: number): void {
    const joint = (n: Joint, v: THREE.Vector3): THREE.Vector3 => this.carried(this.jointId[n], this.jointId[n], v)
    const put = (slot: number, v: THREE.Vector3, w: number): void => { v.toArray(out, at + slot * 4); out[at + slot * 4 + 3] = w }
    const stick = this.our.get('stick'), held = stick !== undefined && this.stickLen > 0 && !this.empty
    if (held) { A.copy(this.p[stick]!); C.set(0, this.stickLen, 0).applyQuaternion(this.q[stick]!).add(A) }
    put(0, A, held ? 1 : 0); put(1, C, 0)
    put(2, joint('Chest', D).sub(joint('Hips', E)).normalize(), 0)
    put(3, joint('LeftUpperLeg', D), 0); put(4, joint('LeftLowerLeg', D), 0); put(5, joint('RightUpperLeg', D), 0); put(6, joint('RightLowerLeg', D), 0)
    if (!held) return
    H.subVectors(C, A).normalize()
    // which side of each cuff the shaft lies on: from the wrist straight to it
    for (const [i, side] of (['Left', 'Right'] as const).entries()) {
      const hand = this.id.get(`${side}Hand`)!
      F.subVectors(A, this.carried(hand, hand, D))
      F.addScaledVector(H, Math.min(this.stickLen, Math.max(0, -F.dot(H))))
      const off = F.length()
      put(13 + i, F.divideScalar(off || 1), smooth(0.1, 0.2, off) * (1 - smooth(0.6, 1, off)))
    }
    for (const [i, [a, b]] of CORES.entries()) {
      const near = between(A, C, joint(a, D), joint(b, E), F, G)
      this.nears[i] = near
      F.sub(G)
      // a shaft through the very middle of him has no outside of its own: it is taken to lie before him, or before his bent knee
      L.set(0, 0, 0.3).applyQuaternion(this.turn[this.id.get(i < 2 ? a : i % 2 ? 'RightUpperLeg' : 'LeftUpperLeg')!]!)
      if (i > 1) { const [hip, knee, foot] = LEGS[i % 2]!; L.add(joint(knee, T)).addScaledVector(joint(hip, T), -0.5).addScaledVector(joint(foot, T), -0.5) }
      F.addScaledVector(L.normalize(), 0.2)
      F.addScaledVector(H, -F.dot(H))
      const to = this.outs[i]!.copy(F)
      if (i < 4) continue
      // thigh and shin share one way out, or the sock comes through the pants at the knee: the nearer one's counts most
      const thigh = this.outs[i - 2]!, k = (near + 0.05) ** 2 / ((near + 0.05) ** 2 + (this.nears[i - 2]! + 0.05) ** 2)
      to.lerp(thigh, k); thigh.copy(to)
    }
    this.outs.forEach((v, i) => { const sure = smooth(0.02, 0.1, v.length()); put(7 + i, v.normalize(), sure) })
  }
}

/** The middle of each region (press.ts pressRegion), joint to joint. */
const CORES = [['Hips', 'Chest'], ['Chest', 'Neck'], ['LeftUpperLeg', 'LeftLowerLeg'], ['RightUpperLeg', 'RightLowerLeg'], ['LeftLowerLeg', 'LeftFoot'], ['RightLowerLeg', 'RightFoot']] as const

type Joint = (typeof CORES)[number][number]
const LEGS = [['LeftUpperLeg', 'LeftLowerLeg', 'LeftFoot'], ['RightUpperLeg', 'RightLowerLeg', 'RightFoot']] as const

/** The nearest points p on a-b and q on c-d; how far apart they are. */
function between(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, p: THREE.Vector3, q: THREE.Vector3): number {
  const u = p.subVectors(b, a), v = q.subVectors(d, c), wx = a.x - c.x, wy = a.y - c.y, wz = a.z - c.z
  const uu = u.lengthSq(), vv = v.lengthSq(), uv = u.dot(v), uw = u.x * wx + u.y * wy + u.z * wz, vw = v.x * wx + v.y * wy + v.z * wz, det = uu * vv - uv * uv
  let s = det > 1e-6 * uu * vv ? Math.min(1, Math.max(0, (uv * vw - vv * uw) / det)) : 0
  const t = Math.min(1, Math.max(0, (uv * s + vw) / vv))
  s = Math.min(1, Math.max(0, (uv * t - uw) / uu))
  p.multiplyScalar(s).add(a); q.multiplyScalar(t).add(c)
  return p.distanceTo(q)
}

/** How far a turn goes round the limb (its own y), -pi to pi. */
function roll(q: THREE.Quaternion): number {
  const r = 2 * Math.atan2(q.y, q.w)
  return r > Math.PI ? r - 2 * Math.PI : r < -Math.PI ? r + 2 * Math.PI : r
}

const A = new V(), C = new V(), D = new V(), E = new V(), F = new V(), G = new V(), H = new V(), L = new V(), N = new V(), S = new V(), T = new V(), T2 = new V(), U = new V(), X = new V(), Y = new V(), Z = new V()
const P2 = new V()
const R = new Q(), Q2 = new Q(), B = new M(), B2 = new M(), I = new M()
