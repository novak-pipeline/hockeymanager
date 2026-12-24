/**
 * A skater on his OWN bones that go after ours (docs/SKATER-REWORK.md). The clips, the arm IK and the grip move our 24 bones
 * as ever; just before he is drawn, each of his bones is turned as ours has turned from its rest. His limbs keep his own
 * lengths: elbow and knee are found between his shoulder or hip and our hand or skate, so the gloves hold the stick and the
 * steel stands on the ice exactly where ours do. whole.py writes his bones and what is held fast to our hands and feet.
 */
import * as THREE from 'three'
import type { BoneName } from './athlete'
import { PRESS_SLOTS } from './press'
import { MIDDLE, type Build } from './build'
import { SWING_SLOTS } from './swing'
import { readArm, readTrunk, sleeveShares, SLEEVE_SLOTS } from './sleeves'

export interface Follow {
  names: string[]
  parents: number[]
  /** Where his joints are at rest (ft, over our skeleton at rest; his arms are out at his sides). */
  joints: ReadonlyArray<readonly [number, number, number]>
  /** Bones that ride on one of ours: hands, fingers and feet, as rows of a 3 x 4 matrix in that bone's frame. */
  fast: Record<string, [BoneName, number[]]>
  /** The arm poses his sleeves were hung in (sleeves.ts). */
  hung?: number[][]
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
const SEAT = { most: 0.75, held: 0.5, free: 1 }
/** Turns of the elbow to try, each with its cosine and sine. */
const SWINGS = Array.from({ length: 21 }, (_, i) => ((i - 10) / 10) * 1.45).map((t) => [t, Math.cos(t), Math.sin(t)] as const)

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

interface Limb { s: 1 | -1; root: number; mid: number; end: number; up: number; twist: number; rootTwist: number; rest: number; our: [BoneName, BoneName, BoneName]; l1: number; l2: number; arm: boolean }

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
  private readonly seats: Array<{ hand: number; name: BoneName; s: 1 | -1; m: THREE.Matrix4; q: THREE.Quaternion }>
  private readonly id = new Map<string, number>()
  /** Longest any limb is drawn against its own length, last frame (the lab reads it). */
  readonly stretch = { arm: 1, leg: 1 }
  /** How tall and broad he is (build.ts): set through `size`. A goalie's own gear is one size, so he is too. */
  private build = MIDDLE
  /** His stick's length from its butt (our stick bone) to the heel, ft; 0 = he has none (press.ts). */
  stickLen = 0
  /** How far his cloth has swung off its place (swing.ts), a vec4 each, in the mesh's own space. */
  readonly swing = new Float32Array(SWING_SLOTS * 4)
  /** Snow on his boots, snow on his clothes, sweat (manWear.ts), 0 to 1 each, and a number of his own. */
  readonly worn = new Float32Array(4)
  private empty = false
  /** Between begin and end one picture is drawn: his bones are looked at once in it, not again for the mirror in the ice. */
  private static count = 0
  private static now = 0
  static begin(): void { FollowSkeleton.now = ++FollowSkeleton.count }
  static end(): void { FollowSkeleton.now = 0 }
  private seen = 0
  /** 0..1: this hand's index finger out straight, the others still closed (pointCelly.ts). */
  readonly finger = { L: 0, R: 0 }
  private readonly fingerWas = { L: 0, R: 0 }
  private readonly index: Record<'L' | 'R', number[]>
  private readonly last: Float64Array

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
    this.seats = ([['hand_L', 1], ['hand_R', -1]] as const).map(([name, s]) => ({ hand: this.our.get(name)!, name, s, m: new M(), q: new Q() }))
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
      this.limbs.push({ s, arm, root: a, mid: b, end: c, up: id(side + (arm ? 'Shoulder' : 'UpperLeg')), twist, rootTwist, rest: 0, l1: this.at[a]!.distanceTo(this.at[b]!), l2: this.at[b]!.distanceTo(this.at[c]!), our: (arm ? [`upperarm_${k}`, `forearm_${k}`, `hand_${k}`] : [`thigh_${k}`, `shin_${k}`, `foot_${k}`]) as Limb['our'] })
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
    D.subVectors(C, A)
    const d = D.length(), tall = this.build.tall, long = Math.max(1, d / ((l.l1 + l.l2) * tall * FULL)), a = l.l1 * tall * long, b = l.l2 * tall * long
    D.divideScalar(d || 1)
    // our own elbow or knee says which way his bends
    T.subVectors(this.ourP(n3), this.ourP(n1)).normalize()
    E.subVectors(this.ourP(n2), this.ourP(n1)); E.addScaledVector(T, -E.dot(T))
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
      let sum = 0, w = 0
      for (const [t, ct, st] of SWINGS) {
        const gx = mx + ex * ct + hx * st, gz = mz + ez * ct + hz * st
        let deep = 0
        for (let k = 0; k < 5; k++) {
          const f = k < 2 ? 0.6 + 0.4 * k : 0.2 * (k - 1), x = k < 2 ? ax + (gx - ax) * f : gx + (cx - gx) * f, z = k < 2 ? az + (gz - az) * f : gz + (cz - gz) * f, r = x * x + z * z
          if (r < 1) { const e = 1 - Math.sqrt(r); deep += e * e }
        }
        const k = Math.exp(-(deep * 26 + t * t * 0.55) * 7)
        sum += t * k; w += k
      }
      const t = sum / w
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
    this.along(l.root, U, N, A, long)
    this.along(l.mid, L, N, G, long)
    // half of what the upper arm or thigh has rolled against his body is taken back where it is joined on
    R.copy(this.turn[l.arm ? l.up : this.id.get('Hips')!]!).invert().multiply(this.turn[l.root]!)
    this.along(l.rootTwist, U, N, A, long, -0.5 * roll(R))
    // and the wrist's turn is shared along the forearm: its own bone a little, its twist bone most
    R.copy(this.turn[l.mid]!).invert().multiply(l.arm ? this.seats[l.s > 0 ? 0 : 1]!.q : this.ourQ(n3))
    const r = roll(R)
    this.along(l.mid, L, N, G, long, (l.arm ? 0.2 : 0) * r)
    this.along(l.twist, L, N, G, long, (l.arm ? 0.72 : 0.5) * r)
    if (l.arm) this.stretch.arm = Math.max(this.stretch.arm, long); else this.stretch.leg = Math.max(this.stretch.leg, long)
  }

  /** Turns a glove onto the shaft where a hand holds it: our hand, stick and grip stay as they are. */
  private seat(h: FollowSkeleton['seats'][number]): void {
    const stick = this.empty ? undefined : this.our.get('stick'), q = this.q[h.hand]!, p = this.p[h.hand]!
    h.q.copy(q)
    h.m.makeRotationFromQuaternion(q).setPosition(p)
    if (stick === undefined) return
    A.copy(GRIP); D.copy(AXIS); A.x *= h.s; D.x *= h.s
    R.copy(q).invert()
    C.set(0, 1, 0).applyQuaternion(this.q[stick]!).applyQuaternion(R)
    if (C.dot(D) < 0) C.negate()
    E.copy(this.p[stick]!).sub(p).applyQuaternion(R)
    // (the place on the shaft nearest the middle of his fist)
    E.addScaledVector(C, T.subVectors(A, E).dot(C)).sub(A)
    const on = 1 - smooth(SEAT.held, SEAT.free, E.length()), angle = Math.acos(Math.min(1, C.dot(D)))
    if (on === 0) return
    Q2.setFromUnitVectors(D, C)
    R.identity().slerp(Q2, on * Math.min(1, SEAT.most / Math.max(angle, 1e-4)))
    h.q.multiply(R)
    T.copy(A).applyQuaternion(R)
    h.m.multiply(B2.makeRotationFromQuaternion(R).setPosition(T.subVectors(A, T).addScaledVector(E, on)))
  }

  /** Whether he has moved since he was last worked out: the reflection in the ice and the picture ask for the same pose. */
  private moved(): boolean {
    const last = this.last
    let same = last[0] === this.stickLen, k = 1
    last[0] = this.stickLen
    for (let i = -1; i < this.bones.length; i++) {
      const e = (i < 0 ? this.mesh : this.bones[i]!).matrixWorld.elements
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
    const F1 = this.finger, F0 = this.fingerWas, turned = F1.L !== F0.L || F1.R !== F0.R
    if (!this.moved() && !turned) return
    F0.L = F1.L; F0.R = F1.R
    super.update()
    const id = this.id, W = this.mesh.matrixWorld
    I.copy(W).invert()
    // (a man without a stick has it shrunk to nothing: officials, most of the bench)
    this.empty = !!this.follow.loose
    this.bones.forEach((b, i) => { B.multiplyMatrices(I, b.matrixWorld); B.decompose(this.p[i]!, this.q[i]!, S); if (b.name === 'stick' && S.x < 0.01) this.empty = true })
    this.stretch.arm = this.stretch.leg = 1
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
        const short = C.distanceTo(G) - (l.l1 + l.l2) * this.build.tall
        if (short > -0.12) {
          D.subVectors(G, A); E.subVectors(C, A)
          const angle = Math.min(REACH, 0.5 * (short + 0.12) / D.length())
          F.crossVectors(D, E).normalize()
          Q2.setFromAxisAngle(F, angle)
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
  /** His swinging cloth has moved: the card gets it with his bones. */
  swung(): void {
    this.boneMatrices!.set(this.swing, (this.first + this.now.length) * 16 + (PRESS_SLOTS + SLEEVE_SLOTS) * 4)
    this.boneMatrices!.set(this.worn, (this.first + this.now.length) * 16 + (PRESS_SLOTS + 6) * 4)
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
    for (const l of this.limbs) if (l.arm) sleeveShares(hung, readArm(l.s, this.carried(l.root, l.root, A), this.carried(l.mid, l.mid, G), this.carried(l.end, l.end, C), chest, D), out, at + (l.s > 0 ? 0 : 8))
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
