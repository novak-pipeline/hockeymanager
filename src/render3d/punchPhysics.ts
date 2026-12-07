/**
 * A punch as a physical impact on the man it lands on (Rapier, visual only;
 * the body checks' ragdoll is hitPhysics.ts, the fight's two-man pose is
 * fightPose.ts). A fighter's trunk is a short chain of rigid bodies: the pelvis
 * (carried by the pose: his skates stay planted), the lower back, the chest and
 * the head on its neck, ball-jointed, each held to the posed body by a spring.
 * A landed punch is an impulse on the head AT the point the fist meets it, the
 * way the fist is travelling: the head snaps, the joints drag the chest and the
 * back after it, and the springs bring him back. For a fraction of a second the
 * chain owns the spine, chest, neck and head; the fight solver puts his arms
 * back on the other man on top of it.
 *
 * A heavy punch also knocks him off his spot: where he stands is a mass on a
 * damped spring over the ice (the "stagger"), kicked along the punch; his
 * skates step after it and the pair's frame takes it up.
 *
 * Contract with the sim: nothing here decides anything. A punch that missed
 * never gets here. Steps are a fixed 1/60 s of game time and there is no
 * randomness, so one fight replays the same.
 */

import * as THREE from 'three'
import type * as RapierNS from '@dimforge/rapier3d-compat'
import type { AthleteRig, BoneName } from './athlete'

type Rapier = typeof RapierNS
type V = THREE.Vector3
type Q = THREE.Quaternion

/** The numbers of a punch (ft, s, rad). `light` is an ordinary landed punch. */
export const PUNCH_PHYS = {
  hz: 60,
  /** The speed the fist gives the head, and the share the chest takes directly (ft/s). */
  headDv: { light: 3.2, heavy: 10 },
  chestDv: { light: 0.5, heavy: 2.4 },
  /** Each body's spring to the posed body: natural frequency (rad/s) and damping ratio. */
  spring: { spine: [13, 0.85], chest: [12, 0.7], head: [15, 0.5] },
  /** Just after a blow the springs are this much of their strength, back to full over `softS`. */
  soft: { light: 0.85, heavy: 0.58 },
  softS: { light: 0.2, heavy: 0.5 },
  /** The chain owns the trunk this long after a blow, then hands back over `outS`. */
  holdS: { light: 0.55, heavy: 0.9 },
  outS: 0.3,
  /** Fastest a body may turn against the posed body (rad/s), and how far (rad). */
  maxRel: { spine: 3.5, chest: 5, head: 9.5 },
  limit: { spine: 0.2, chest: 0.3, head: 0.75 },
  /** Fastest the physics' share of a drawn bone may change (rad/s; the motion probe's pop line is 12). */
  drawnRate: 10,
  /** The stagger: spring (rad/s), damping ratio, the kick (ft/s) spread over `rampS`, and its limit (ft). */
  stagger: { omega: 3.4, zeta: 1, v: { light: 1.1, heavy: 5.2 }, rampS: 0.08, max: 0.85 },
} as const

const CHAIN = ['hips', 'spine', 'chest', 'head'] as const
type Link = (typeof CHAIN)[number]
const MAX_SUBSTEPS = 4
const HEAD_C = new THREE.Vector3(0, 0.3, 0.05)
const HEAD_R = 0.34
const Y = new THREE.Vector3(0, 1, 0)

const _v = new THREE.Vector3()
const _v2 = new THREE.Vector3()
const _s = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _q2 = new THREE.Quaternion()
const _q3 = new THREE.Quaternion()
const _id = new THREE.Quaternion()

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0 || 1e-9)))
  return t * t * (3 - 2 * t)
}

/** q → rotation vector (axis · angle), the short way round. */
export function rotVec(q: Q, out: V): V {
  let { x, y, z, w } = q
  if (w < 0) { x = -x; y = -y; z = -z; w = -w }
  const s = Math.sqrt(x * x + y * y + z * z)
  if (s < 1e-6) return out.set(2 * x, 2 * y, 2 * z)
  const a = 2 * Math.atan2(s, w)
  return out.set((x / s) * a, (y / s) * a, (z / s) * a)
}

/** How much of the trunk the chain owns `t` seconds after the last blow of weight `force` (0.55 light .. 1 heavy). */
export function punchWeight(t: number, force: number): number {
  const k = smooth(0.55, 1, force)
  const hold = PUNCH_PHYS.holdS.light + (PUNCH_PHYS.holdS.heavy - PUNCH_PHYS.holdS.light) * k
  return t < 0 ? 0 : 1 - smooth(hold, hold + PUNCH_PHYS.outS, t)
}

/** The springs' strength `t` seconds after a blow (1 = full). */
export function punchSoftness(t: number, force: number): number {
  const k = smooth(0.55, 1, force)
  const soft = PUNCH_PHYS.soft.light + (PUNCH_PHYS.soft.heavy - PUNCH_PHYS.soft.light) * k
  const over = PUNCH_PHYS.softS.light + (PUNCH_PHYS.softS.heavy - PUNCH_PHYS.softS.light) * k
  return soft + (1 - soft) * smooth(0.04, over, t)
}

/**
 * Where a man stands, knocked off his spot: a mass on a damped spring over the
 * ice. Pure (no Rapier): the fight solver adds `x`, `z` to his place.
 */
export class Stagger {
  x = 0
  z = 0
  private vx = 0
  private vz = 0
  private acc = 0
  private readonly kicks: Array<{ ax: number; az: number; left: number }> = []

  /** A blow along (dirX, dirZ) (any length). */
  kick(dirX: number, dirZ: number, heavy: boolean): void {
    const n = Math.hypot(dirX, dirZ)
    if (n < 1e-6) return
    const S = PUNCH_PHYS.stagger
    const a = (heavy ? S.v.heavy : S.v.light) / S.rampS
    this.kicks.push({ ax: (dirX / n) * a, az: (dirZ / n) * a, left: S.rampS })
  }

  get still(): boolean {
    return !this.kicks.length && Math.abs(this.x) + Math.abs(this.z) < 1e-4 && Math.abs(this.vx) + Math.abs(this.vz) < 1e-3
  }

  advance(dt: number): void {
    if (!(dt > 0) || this.still) return
    const S = PUNCH_PHYS.stagger
    const h = 1 / PUNCH_PHYS.hz
    this.acc += dt
    let n = Math.floor(this.acc / h + 1e-6)
    if (n > 8) { n = 8; this.acc = 0 } else this.acc -= n * h
    for (let k = 0; k < n; k++) {
      let ax = -S.omega * S.omega * this.x - 2 * S.zeta * S.omega * this.vx
      let az = -S.omega * S.omega * this.z - 2 * S.zeta * S.omega * this.vz
      for (let i = this.kicks.length - 1; i >= 0; i--) {
        const kk = this.kicks[i]!
        ax += kk.ax
        az += kk.az
        kk.left -= h
        if (kk.left <= 1e-9) this.kicks.splice(i, 1)
      }
      this.vx += ax * h
      this.vz += az * h
      this.x += this.vx * h
      this.z += this.vz * h
      const d = Math.hypot(this.x, this.z)
      if (d > S.max) {
        this.x *= S.max / d
        this.z *= S.max / d
        const out = (this.vx * this.x + this.vz * this.z) / S.max
        if (out > 0) { this.vx -= (this.x / S.max) * out; this.vz -= (this.z / S.max) * out }
      }
    }
  }

  reset(): void {
    this.x = this.z = this.vx = this.vz = this.acc = 0
    this.kicks.length = 0
  }
}

interface Target {
  pos: V
  rot: Q
  /** At the last physics step (while idle: last frame). */
  prevPos: V
  prevRot: Q
}
interface Shown { rot: Q[] }
const newShown = (): Shown => ({ rot: CHAIN.map(() => new THREE.Quaternion()) })

/** One fighter's trunk chain. Built on his first blow, freed with `dispose()`. */
export class PunchBody {
  /** Where he stands off his spot (the fight solver reads it). */
  readonly stagger = new Stagger()
  /** The head's turn over the posed head, in the chest's frame (the solver shares it between neck and head). */
  readonly headDelta = new THREE.Quaternion()
  /** Blows taken (for tests and the meter). */
  hits = 0

  private world: RapierNS.World | null = null
  private bodies: RapierNS.RigidBody[] = []
  private readonly targets: Target[] = CHAIN.map(() => ({ pos: new THREE.Vector3(), rot: new THREE.Quaternion(), prevPos: new THREE.Vector3(), prevRot: new THREE.Quaternion() }))
  private hasTarget = false
  private lastDt = 1 / 60
  private active = false
  /** Game seconds since the last blow, and its weight. */
  private t = 0
  private force = 0.55
  private acc = 0
  private sinceStep = 0
  private prev = newShown()
  private cur = newShown()
  /** The physics' share of the spine and the chest (local, over the pose), rate-limited. */
  private readonly delta: Record<'spine' | 'chest', Q> = { spine: new THREE.Quaternion(), chest: new THREE.Quaternion() }
  private rootX = 0
  private rootZ = 0

  constructor(private readonly R: Rapier, private readonly rig: AthleteRig) {}

  /** The chain has the trunk right now. */
  get busy(): boolean {
    return this.active
  }

  dispose(): void {
    this.world?.free()
    this.world = null
    this.bodies = []
    this.active = false
    this.hasTarget = false
    this.headDelta.identity()
    this.delta.spine.identity()
    this.delta.chest.identity()
    this.stagger.reset()
  }

  /** Drop the reaction (a seek, the ragdoll takes him): the pose is the truth again. */
  release(): void {
    this.active = false
    this.hasTarget = false
    this.headDelta.identity()
    this.delta.spine.identity()
    this.delta.chest.identity()
  }

  /**
   * Once a frame, with the solver's pose on his pelvis, spine and chest (world
   * matrices current) and `neck` / `head` the posed neck and head (local): steps
   * the chain on game time and bends the spine and chest by its share;
   * `headDelta` is left for the solver. `dt` 0 = paused (the blend holds).
   */
  step(dt: number, neck: Q, head: Q): void {
    const B = this.rig.bones
    this.rootX = this.rig.root.position.x
    this.rootZ = this.rig.root.position.z
    const first = !this.hasTarget
    for (let i = 0; i < CHAIN.length; i++) {
      const tg = this.targets[i]!
      if (!this.active && !first) { tg.prevPos.copy(tg.pos); tg.prevRot.copy(tg.rot) }
      if (i < 3) B[CHAIN[i] as BoneName].matrixWorld.decompose(tg.pos, tg.rot, _s)
      else {
        // the head on its neck: jointed where the neck leaves the chest
        tg.pos.setFromMatrixPosition(B.neck.matrixWorld)
        tg.rot.copy(this.targets[2]!.rot).multiply(neck).multiply(head)
      }
      // (in his own place's frame: where he stands, and the stagger, carry the chain whole)
      tg.pos.x -= this.rootX
      tg.pos.z -= this.rootZ
      if (first) { tg.prevPos.copy(tg.pos); tg.prevRot.copy(tg.rot) }
    }
    this.hasTarget = true
    if (!this.active) {
      if (dt > 0) this.lastDt = dt
      return
    }
    const world = this.world!
    if (dt > 0) {
      const h = 1 / PUNCH_PHYS.hz
      this.acc += dt
      this.sinceStep += dt
      let n = Math.floor(this.acc / h + 1e-6)
      if (n > MAX_SUBSTEPS) { n = MAX_SUBSTEPS; this.acc = 0 } else this.acc -= n * h
      for (let k = 0; k < n; k++) {
        this.drive(h, this.sinceStep, (k + 1) / n)
        world.step()
        this.t += h
        const was = this.prev
        this.prev = this.cur
        this.cur = was
        this.snap(was)
      }
      if (n > 0) {
        for (const tg of this.targets) { tg.prevPos.copy(tg.pos); tg.prevRot.copy(tg.rot) }
        this.sinceStep = 0
      }
    }
    this.writeBack(dt)
  }

  /**
   * A punch lands: `point` where the fist meets him and `dir` the way it is
   * travelling (world; any length). Call after this frame's `step()`.
   */
  hit(point: V, dir: V, heavy: boolean): void {
    if (!this.hasTarget) return
    const P = PUNCH_PHYS
    const d = dir.clone()
    if (d.lengthSq() < 1e-8) return
    d.normalize()
    // (a fist coming down over the top still knocks the head back more than it drives it down)
    d.y = Math.max(-0.45, Math.min(0.3, d.y))
    d.normalize()
    if (!this.active) this.activate()
    this.hits++
    this.t = 0
    this.force = heavy ? 1 : Math.max(0.55, this.force * 0.8)
    const head = this.bodies[3]!
    const chest = this.bodies[2]!
    const hm = head.mass() * (heavy ? P.headDv.heavy : P.headDv.light)
    head.applyImpulseAtPoint({ x: d.x * hm, y: d.y * hm, z: d.z * hm }, { x: point.x - this.rootX, y: point.y, z: point.z - this.rootZ }, true)
    // the shoulders take what the neck does not: struck high on the chest, level
    const cm = chest.mass() * (heavy ? P.chestDv.heavy : P.chestDv.light)
    const n = Math.hypot(d.x, d.z) || 1
    const cp = this.targets[3]!.pos
    chest.applyImpulseAtPoint({ x: (d.x / n) * cm, y: 0, z: (d.z / n) * cm }, { x: cp.x, y: cp.y - 0.1, z: cp.z }, true)
    this.stagger.kick(d.x, d.z, heavy)
  }

  // ── inside ────────────────────────────────────────────────────────────────

  /** The bodies onto the posed trunk, moving as it moves: the chain starts with nothing to show. */
  private activate(): void {
    if (!this.world) this.build()
    const inv = 1 / Math.max(1e-3, this.lastDt)
    for (let i = 0; i < CHAIN.length; i++) {
      const tg = this.targets[i]!
      const b = this.bodies[i]!
      b.setTranslation({ x: tg.pos.x, y: tg.pos.y, z: tg.pos.z }, true)
      b.setRotation({ x: tg.rot.x, y: tg.rot.y, z: tg.rot.z, w: tg.rot.w }, true)
      if (i > 0) {
        b.setLinvel({ x: (tg.pos.x - tg.prevPos.x) * inv, y: (tg.pos.y - tg.prevPos.y) * inv, z: (tg.pos.z - tg.prevPos.z) * inv }, true)
        const w = rotVec(_q.copy(tg.rot).multiply(_q2.copy(tg.prevRot).invert()), _v2).multiplyScalar(inv)
        b.setAngvel({ x: w.x, y: w.y, z: w.z }, true)
      }
      tg.prevPos.copy(tg.pos)
      tg.prevRot.copy(tg.rot)
    }
    this.snap(this.prev)
    this.snap(this.cur)
    this.acc = 0
    this.sinceStep = 0
    this.force = 0.55
    this.delta.spine.identity()
    this.delta.chest.identity()
    this.headDelta.identity()
    this.active = true
  }

  private build(): void {
    const R = this.R
    const world = new R.World({ x: 0, y: 0, z: 0 })
    world.timestep = 1 / PUNCH_PHYS.hz
    const T = this.targets
    const bodies: RapierNS.RigidBody[] = []
    // each body runs from its joint to the next one up; the head is a ball on the neck
    const radius = [0.42, 0.4, 0.46, HEAD_R]
    for (let i = 0; i < CHAIN.length; i++) {
      const tg = T[i]!
      const desc = (i === 0 ? R.RigidBodyDesc.kinematicPositionBased() : R.RigidBodyDesc.dynamic().setLinearDamping(0.2).setAngularDamping(0.4).setCanSleep(false))
        .setTranslation(tg.pos.x, tg.pos.y, tg.pos.z)
        .setRotation({ x: tg.rot.x, y: tg.rot.y, z: tg.rot.z, w: tg.rot.w })
      const body = world.createRigidBody(desc)
      const invQ = _q.copy(tg.rot).invert()
      if (i < 3) {
        const end = _v.copy(T[i + 1]!.pos).sub(tg.pos).applyQuaternion(invQ)
        const len = Math.max(0.05, end.length())
        _q2.setFromUnitVectors(Y, _v2.copy(end).normalize())
        world.createCollider(
          R.ColliderDesc.capsule(Math.max(0.02, len / 2 - radius[i]! * 0.5), radius[i]!)
            .setTranslation(end.x / 2, end.y / 2, end.z / 2)
            .setRotation({ x: _q2.x, y: _q2.y, z: _q2.z, w: _q2.w })
            .setDensity(i === 2 ? 1.6 : 1.2)
            .setCollisionGroups(0),
          body,
        )
      } else {
        const c = _v.setFromMatrixPosition(this.rig.bones.head.matrixWorld)
        c.x -= this.rootX
        c.z -= this.rootZ
        c.sub(tg.pos).applyQuaternion(invQ).add(HEAD_C)
        world.createCollider(R.ColliderDesc.ball(HEAD_R).setTranslation(c.x, c.y, c.z).setDensity(1).setCollisionGroups(0), body)
      }
      bodies.push(body)
    }
    for (let i = 1; i < CHAIN.length; i++) {
      const a = _v.copy(T[i]!.pos).sub(T[i - 1]!.pos).applyQuaternion(_q.copy(T[i - 1]!.rot).invert())
      world.createImpulseJoint(R.JointData.spherical({ x: a.x, y: a.y, z: a.z }, { x: 0, y: 0, z: 0 }), bodies[i - 1]!, bodies[i]!, true)
    }
    this.world = world
    this.bodies = bodies
  }

  private snap(st: Shown): void {
    for (let i = 0; i < this.bodies.length; i++) {
      const r = this.bodies[i]!.rotation()
      st.rot[i]!.set(r.x, r.y, r.z, r.w)
    }
  }

  /** One step's springs: each body toward the posed body, moving as it moves. */
  private drive(h: number, frameDt: number, u: number): void {
    const P = PUNCH_PHYS
    const k = punchSoftness(this.t, this.force)
    const inv = frameDt > 0 ? 1 / frameDt : 0
    for (let i = 0; i < CHAIN.length; i++) {
      const b = this.bodies[i]!
      const tg = this.targets[i]!
      const pos = _v.lerpVectors(tg.prevPos, tg.pos, u)
      const rot = _q.slerpQuaternions(tg.prevRot, tg.rot, u)
      if (i === 0) {
        b.setNextKinematicTranslation({ x: pos.x, y: pos.y, z: pos.z })
        b.setNextKinematicRotation({ x: rot.x, y: rot.y, z: rot.z, w: rot.w })
        continue
      }
      const name = CHAIN[i] as Exclude<Link, 'hips'>
      const [w0, zeta] = P.spring[name]
      const wn = w0 * k
      // the pose's own motion
      const aw = rotVec(_q2.copy(tg.rot).multiply(_q3.copy(tg.prevRot).invert()), _v2).multiplyScalar(inv)
      const awx = aw.x, awy = aw.y, awz = aw.z
      const r = b.rotation()
      const e = rotVec(_q2.copy(rot).multiply(_q3.set(r.x, r.y, r.z, r.w).invert()), _v2)
      const ang = e.length()
      // past its range the joint stiffens hard (a neck only goes so far)
      const lim = P.limit[name]
      const stiff = wn * wn + (ang > lim ? ((ang - lim) / ang) * 900 : 0)
      const w = b.angvel()
      let wx = w.x + (stiff * e.x + 2 * zeta * wn * (awx - w.x)) * h
      let wy = w.y + (stiff * e.y + 2 * zeta * wn * (awy - w.y)) * h
      let wz = w.z + (stiff * e.z + 2 * zeta * wn * (awz - w.z)) * h
      // and it never turns against the pose faster than a body can (no pop on the drawn bone)
      const rx = wx - awx, ry = wy - awy, rz = wz - awz
      const rel = Math.hypot(rx, ry, rz)
      const max = P.maxRel[name]
      if (rel > max) { wx = awx + (rx * max) / rel; wy = awy + (ry * max) / rel; wz = awz + (rz * max) / rel }
      b.setAngvel({ x: wx, y: wy, z: wz }, true)
      // a light pull keeps the chain on the pose (the joints carry it)
      const p = b.translation()
      const lv = b.linvel()
      const g = 1 - Math.exp(-wn * h)
      b.setLinvel(
        {
          x: lv.x + ((tg.pos.x - tg.prevPos.x) * inv + (pos.x - p.x) * wn - lv.x) * g,
          y: lv.y + ((tg.pos.y - tg.prevPos.y) * inv + (pos.y - p.y) * wn - lv.y) * g,
          z: lv.z + ((tg.pos.z - tg.prevPos.z) * inv + (pos.z - p.z) * wn - lv.z) * g,
        },
        true,
      )
    }
  }

  /** The chain's share over the posed spine and chest; the head's is left in `headDelta`. */
  private writeBack(dt: number): void {
    const B = this.rig.bones
    const a = Math.min(1, Math.max(0, this.acc * PUNCH_PHYS.hz))
    const W = punchWeight(Math.max(0, this.t - (1 - a) / PUNCH_PHYS.hz), this.force)
    const max = PUNCH_PHYS.drawnRate * dt
    let residual = 0
    const limit = (prev: Q, want: Q): void => {
      // (paused: nothing moves on)
      if (!(dt > 0)) { want.copy(prev); return }
      const ang = prev.angleTo(want)
      if (ang > max) want.copy(_q3.copy(prev).slerp(want, max / ang))
      prev.copy(want)
      residual = Math.max(residual, 2 * Math.acos(Math.min(1, Math.abs(want.w))))
    }
    const shown = (i: number, out: Q): Q => out.copy(this.prev.rot[i]!).slerp(this.cur.rot[i]!, a)
    for (const i of [1, 2] as const) {
      const name = CHAIN[i] as 'spine' | 'chest'
      const bone = B[name]
      const anim = _q.copy(bone.quaternion)
      // world rotation: the pose → the chain by the blend weight
      const world = _q2.copy(this.targets[i]!.rot).slerp(shown(i, _q3), W)
      bone.parent!.updateWorldMatrix(true, false)
      const local = bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world)
      const delta = anim.clone().invert().multiply(local)
      limit(this.delta[name], delta)
      bone.quaternion.copy(anim).multiply(delta)
      bone.updateMatrixWorld(true)
    }
    // the head against the chest, the chain's against the pose's
    const relP = shown(2, new THREE.Quaternion()).invert().multiply(shown(3, _q3))
    const relT = _q.copy(this.targets[2]!.rot).invert().multiply(this.targets[3]!.rot)
    const d = relP.multiply(relT.invert())
    _q2.copy(d)
    d.copy(_id.identity()).slerp(_q2, W)
    limit(this.headDelta, d)
    // handed back once the blend is out and what is left of it has settled
    if (W <= 0 && (residual < 2e-3 || this.t > 3)) this.release()
  }
}
