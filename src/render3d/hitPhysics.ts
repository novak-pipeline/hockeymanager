/**
 * Physics hit reactions (Rapier, WASM, visual only). Notes: docs/PHYSICS-HITS.md.
 *
 * When a hit lands the man hit is handed to a ragdoll: one rigid body per major
 * bone (capsules), hinge joints with limits at the knees and elbows, ball joints
 * with a soft cone limit everywhere else. Two modes:
 *
 *  - KNOCKDOWN (free): the sim put him down, so the ragdoll owns the whole body.
 *    The impact kicks the torso along the sim's push (the feet stay), gravity and
 *    the ice do the rest: he goes over, lands, slides and settles, different on
 *    every hit and the same on every replay of one hit. A little muscle tone and
 *    the joint limits keep him a man and not a rag. Near the end the motors pull
 *    him to the get-up clip's first pose and the blend hands him back.
 *  - POWERED (stays up, stumbles, pinned, punched): every body is driven toward
 *    the animated pose by velocity motors; the impact softens them (harder hit =
 *    softer, longer) and kicks the torso (or the head, for a punch), so the body
 *    gives the way the blow went and the motors take him back.
 *
 * On the boards a fixed slab stands in for the dasher + glass: the body meets it
 * and never goes through; the other man in the hit is a moving pillar he cannot
 * fall through either.
 *
 * Contract with the sim: the sim owns position and outcome. The rig root is
 * never moved; the ragdoll rides with it (it is carried by the root's own
 * motion, so the body slides where the sim slides the man), is tethered to it,
 * and blends back to the animation exactly. Pure renderer state: a seek/replay
 * drops every ragdoll.
 *
 * Determinism: each ragdoll gets a fresh world, steps on a fixed 1/60 s of game
 * time, and its only randomness is seeded from the event (who, where).
 *
 * Budget: at most RAGDOLL_MAX active ragdolls, each in its own tiny world
 * (12 bodies + the ice + an optional boards slab / other man) that only exists
 * while active.
 *
 * The hitter gets a short follow-through (no physics): his hips and chest
 * drive on through the man along the push for half a second.
 */

import * as THREE from 'three'
import type * as RapierNS from '@dimforge/rapier3d-compat'
import type { AthleteRig, BoneName } from './athlete'
import { nearestBoards } from './rinkShape'
import { mulberry32 } from './rng'

type Rapier = typeof RapierNS

export const RAGDOLL_MAX = 2
/** Physics step rate (Hz of game time): fixed, so a hit replays the same. */
export const RAGDOLL_HZ = 60
/** Most steps per rendered frame (4× playback at 60 fps = 4). */
const MAX_SUBSTEPS = 4
/** POWERED: the drawn hips may sit at most this far (ft) from where the animation put them. */
export const VISUAL_OFFSET_MAX_FT = 1.0
/** KNOCKDOWN: the hips may drift at most this far (ft) over the ice from the animation's hips. */
export const FALL_TETHER_FT = 3.0
/** Blend into the ragdoll / back out to the animation (game s). */
const BLEND_IN_S = 0.05
/** The joints the bodies do not have (gloves, skates, shoulders, neck) go from how they were drawn at the blow to the clip's in this long. */
const ENDS_S = 0.25
const ENDS: readonly BoneName[] = ['neck', 'shoulder_L', 'shoulder_R', 'hand_L', 'hand_R', 'foot_L', 'foot_R']
export const BLEND_OUT_S = 0.3
/** KNOCKDOWN: the motors gather him toward the get-up pose over this long before the hand-back. */
export const GATHER_S = 0.5
/** Hitter follow-through length (game s). */
const FOLLOW_S = 0.5
/** Fastest the physics' share of a bone's pose may change (rad/s game time): the
 *  body core stays under the motion probe's pop line (12 rad/s, VT4), limbs whip. */
const CORE_RATE = 6
const LIMB_RATE = 18
/** A falling body turns faster than a staggering one (still under the pop line). */
const FALL_CORE_RATE = 11
/** Fastest any drawn core bone turns while a ragdoll owns it (rad/s; the probe's pop line is 12). */
const DRAWN_CORE_RATE = 11.5
const FALL_LIMB_RATE = 26
/** Fastest a falling man's core bodies may spin (rad/s). */
const FALL_SPIN_MAX = 8
const CORE = new Set<BoneName>(['hips', 'spine', 'chest', 'head'])
const LEG = new Set<BoneName>(['thigh_L', 'shin_L', 'thigh_R', 'shin_R'])
/** A slab stands in for the boards when the hit is this close to them (ft). */
const BOARDS_NEAR_FT = 8
/** ... or this close for a knockdown: he slides there with the sim's man (one hit 9 ft off the wall came to rest in the second row). */
const FALL_BOARDS_NEAR_FT = 16
/**
 * A braced fall (HitImpact.hold): muscle tone (1/s; a rag's is 5), how far an upper arm may leave the pose he was hit in
 * (rad; a rag's 1.7 flung both arms out like a starfish) and how hard the elbows hold their bend;
 * the neck gives less too (his head snapped back between his shoulders).
 */
const BRACE = { tone: 9, armCone: 0.95, elbow: 0.5, headCone: 0.45 } as const
/** KNOCKDOWN: a man who stays down (hurt) longer than `holdS` goes slack `afterS` in, this share of the tone left: no arm stands up in the air. */
const SLACK = { holdS: 3, afterS: 0.9, tone: 0.12 } as const

const GRAVITY = -32.2 // ft/s²
/** Collision groups (membership << 16 | filter). */
const M_TORSO = 0x0001
const M_ENV = 0x0002
const M_LIMB = 0x0004 // forearms + shins: they meet the torso and each other in a fall
const M_INNER = 0x0008 // upper arms + thighs: the environment only
const M_STICK = 0x0010 // a dropped stick: the ice and the boards only
const M_ARM = 0x0020 // a braced fall: the forearms meet the trunk, both legs and each other
const M_THIGH = 0x0040 // ... and the thighs meet them and the stick
const G_ENV = (M_ENV << 16) | (M_TORSO | M_LIMB | M_INNER | M_STICK | M_ARM | M_THIGH)
const G_STICK = (M_STICK << 16) | M_ENV
const G_HELD_STICK = (M_STICK << 16) | (M_ENV | M_TORSO | M_THIGH | M_LIMB)
/** A braced fall's groups: his own arms and stick stop at his body. */
const braced = (seg: Seg): number => {
  if (seg.bone.startsWith('forearm')) return (M_ARM << 16) | (M_ENV | M_TORSO | M_LIMB | M_ARM | M_THIGH)
  if (seg.bone.startsWith('thigh')) return (M_THIGH << 16) | (M_ENV | M_ARM | M_STICK)
  if (seg.member === M_LIMB) return (M_LIMB << 16) | (M_ENV | M_TORSO | M_LIMB | M_ARM | M_STICK)
  // (not his head: a shaft lying over it stood up in the air like a flag)
  if (seg.bone === 'head') return (M_TORSO << 16) | (M_ENV | M_LIMB | M_ARM)
  if (seg.member === M_TORSO) return (M_TORSO << 16) | (M_ENV | M_LIMB | M_ARM | M_STICK)
  return group(seg.member, true)
}
const group = (member: number, free: boolean): number =>
  (member << 16) | (free ? (member === M_TORSO ? M_ENV | M_LIMB : member === M_LIMB ? M_ENV | M_TORSO | M_LIMB : M_ENV) : M_ENV)

interface Seg {
  bone: BoneName
  /** Segment end: a child bone or a fixed local vector. */
  end: BoneName | readonly [number, number, number]
  r: number
  /** Share of a body check the segment takes (the torso takes the shoulder). */
  kick: number
  /** Share of a punch (the head takes it). */
  punch: number
  member: number
  /** Knee / elbow: a hinge that only folds the natural way, up to `max` rad. */
  hinge?: { max: number; fallback: 1 | -1 }
  /** Ball joint: how far (rad) it may turn from the pose at impact. */
  cone?: number
  /** A ball at the segment's end (the glove, the skate). */
  tip?: number
}

/** Parents first (the write-back walks this order). */
const SEGS: readonly Seg[] = [
  { bone: 'hips', end: 'spine', r: 0.42, kick: 0.35, punch: 0, member: M_TORSO },
  { bone: 'spine', end: 'chest', r: 0.4, kick: 0.75, punch: 0.15, member: M_TORSO, cone: 0.45 },
  { bone: 'chest', end: 'neck', r: 0.46, kick: 1, punch: 0.4, member: M_TORSO, cone: 0.45 },
  { bone: 'head', end: [0, 0.55, 0], r: 0.34, kick: 1, punch: 1, member: M_TORSO, cone: 0.7 },
  { bone: 'upperarm_L', end: 'forearm_L', r: 0.2, kick: 0.6, punch: 0.1, member: M_INNER, cone: 1.7 },
  { bone: 'forearm_L', end: 'hand_L', r: 0.18, kick: 0.4, punch: 0, member: M_INNER, hinge: { max: 2.5, fallback: -1 }, tip: 0.2 },
  { bone: 'upperarm_R', end: 'forearm_R', r: 0.2, kick: 0.6, punch: 0.1, member: M_INNER, cone: 1.7 },
  { bone: 'forearm_R', end: 'hand_R', r: 0.18, kick: 0.4, punch: 0, member: M_INNER, hinge: { max: 2.5, fallback: -1 }, tip: 0.2 },
  { bone: 'thigh_L', end: 'shin_L', r: 0.28, kick: 0.15, punch: 0, member: M_INNER, cone: 1.2 },
  { bone: 'shin_L', end: 'foot_L', r: 0.22, kick: 0.05, punch: 0, member: M_LIMB, hinge: { max: 2.4, fallback: 1 }, tip: 0.3 },
  { bone: 'thigh_R', end: 'shin_R', r: 0.28, kick: 0.15, punch: 0, member: M_INNER, cone: 1.2 },
  { bone: 'shin_R', end: 'foot_R', r: 0.22, kick: 0.05, punch: 0, member: M_LIMB, hinge: { max: 2.4, fallback: 1 }, tip: 0.3 },
]
const SEG_INDEX = new Map(SEGS.map((s, i) => [s.bone, i]))
/** Drawn joints the ice / boards guard looks at, with the limb's radius there. */
const GUARD: ReadonlyArray<readonly [BoneName, number]> = [
  ['hips', 0.4], ['spine', 0.38], ['chest', 0.42], ['head', 0.32],
  ['upperarm_L', 0.2], ['upperarm_R', 0.2], ['forearm_L', 0.17], ['forearm_R', 0.17], ['hand_L', 0.16], ['hand_R', 0.16],
  ['thigh_L', 0.27], ['thigh_R', 0.27], ['shin_L', 0.21], ['shin_R', 0.21], ['foot_L', 0.14], ['foot_R', 0.14],
]

/** What the choreographer knows at contact (all world feet / game seconds). */
export interface HitImpact {
  /** Impact 0..1 (the sim's force, else read from the closing speed). */
  force: number
  /** Push direction over the ice (hitter → man hit), any length. */
  dirX: number
  dirZ: number
  /** The sim's contact point. */
  x: number
  z: number
  /** The sim put him down: the ragdoll owns the whole fall. */
  knockdown: boolean
  /** Pinned on the boards (he slides off along them as the motors take him back). */
  boards: boolean
  /** Seconds the ragdoll owns the body before it hands back to the clip. */
  holdS: number
  /** His velocity at contact (ft/s, game time). */
  vx: number
  vz: number
  /** A punch: the head takes it, not the chest (fights). */
  punch?: boolean
  /** The other man in it (hitter / the man he is fighting): the body cannot pass through him. */
  other?: AthleteRig | null
  /** Seeds the fall's variation; defaults to a hash of who and where (the same event = the same fall). */
  seed?: number
  /** KNOCKDOWN: called once when he has landed, with the way his head lies from his hips (atan2(dx, dz)) and whether he is on his back, and how high his chest is; may return seconds to cut from `holdS`. */
  onGather?: (headYaw: number, onBack?: boolean, chestY?: number) => unknown
  /** KNOCKDOWN: he falls like a man, not a rag: the arms stay in and take the ice, and the stick stays in this hand. */
  hold?: 'L' | 'R'
  /** KNOCKDOWN: tripped, not hit: the push takes his feet out behind him and his own speed throws him forward. */
  trip?: boolean
  /** KNOCKDOWN: scales the launch speed (default 1; a man dropped in a fight falls where he stood, he is not thrown across the ice). */
  kick?: number
}

/** The motor strength schedule (0 = limp, 1 = the animation) at game time t into a reaction. */
export function motorStrength(t: number, imp: Pick<HitImpact, 'force' | 'knockdown' | 'boards' | 'holdS'>): { torso: number; hips: number } {
  if (imp.knockdown) {
    // a real fall: no motors at all until he gathers himself for the get-up
    const u = smooth(Math.max(0.2, imp.holdS - GATHER_S), imp.holdS, t)
    return { torso: u, hips: u }
  }
  const f = Math.min(1, Math.max(0, imp.force))
  // the harder the hit, the softer the body and the longer it stays soft
  const soft = imp.boards ? 0.3 : 0.6 - 0.42 * f
  const recoverAt = 0.18 + 0.45 * f
  const u = smooth(0.06, Math.max(0.12, recoverAt), t)
  const torso = soft + (1 - soft) * u
  // the hips hold his feet
  const hipSoft = imp.boards ? 0.55 : 0.75 - 0.25 * f
  return { torso, hips: hipSoft + (1 - hipSoft) * u }
}

/** Blend weight animation → ragdoll at t into a reaction of `holdS` seconds. */
export function ragdollWeight(t: number, holdS: number): number {
  if (t <= 0) return 0
  const inW = Math.min(1, t / BLEND_IN_S)
  const outW = 1 - Math.min(1, Math.max(0, (t - holdS) / BLEND_OUT_S))
  return Math.max(0, Math.min(inW, outW))
}

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** The same event always seeds the same fall. */
export function impactSeed(playerId: string | null, x: number, z: number): number {
  let h = 2166136261 ^ Math.round(x * 10) ^ (Math.round(z * 10) << 12)
  const s = playerId ?? ''
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

// ── scratch ───────────────────────────────────────────────────────────────
const _q = new THREE.Quaternion()
const _q2 = new THREE.Quaternion()
const _qp = new THREE.Quaternion()
const _v = new THREE.Vector3()
const _v2 = new THREE.Vector3()
const _v3 = new THREE.Vector3()
const _m = new THREE.Matrix4()
const _m2 = new THREE.Matrix4()
const _m3 = new THREE.Matrix4()
const _s2 = new THREE.Vector3()
const _s = new THREE.Vector3()
const Y = new THREE.Vector3(0, 1, 0)

interface Target {
  pos: THREE.Vector3
  rot: THREE.Quaternion
  /** The animated pose at the last physics step. */
  prevPos: THREE.Vector3
  prevRot: THREE.Quaternion
}

interface Ragdoll {
  rig: AthleteRig
  playerId: string | null
  imp: HitImpact
  free: boolean
  /** Game time simulated (whole steps). */
  t: number
  /** Game time waiting for the next step / since the last one. */
  acc: number
  sinceStep: number
  bodies: RapierNS.RigidBody[]
  /** Bone world rotation at impact: the bodies start world-aligned, bone = body · q0. */
  q0: THREE.Quaternion[]
  /** Nearest simulated ancestor (−1: the hips) and the pair's reduced inertia. */
  parent: number[]
  inertia: number[]
  otherBody: RapierNS.RigidBody | null
  /** KNOCKDOWN: the stick out of his hands, loose on the ice. */
  stickBody: RapierNS.RigidBody | null
  targets: Target[]
  /** The rig root where the ragdoll last saw it (the body is carried with it). */
  rootX: number
  rootZ: number
  /** Tangent along the boards he slides off along (unit, world), when pinned. */
  slide: { x: number; z: number } | null
  slid: boolean
  told: boolean
  nearBoards: boolean
  /** Last applied visual hips offset (world). */
  offset: THREE.Vector3
  /** This frame's animated local rotations, and the physics' share over them (rate-limited). */
  animLocal: THREE.Quaternion[]
  delta: THREE.Quaternion[]
  /** Largest physics share left this frame (rad): the hand-back waits for it to reach 0. */
  residual: number
  /** The bodies after the last step and the one before it: a frame draws between the two. */
  prev: Shown
  cur: Shown
  /** The local rotation each bone was last drawn with (the core's drawn turn rate is capped). */
  lastLocal: THREE.Quaternion[]
  /** How he was drawn at the blow, where the bodies do not say it: his hips off the rig root, the ENDS' local rotations, the stick (its turn against the rig root, and where along it his top palm is). */
  from: { hips: THREE.Vector3; ends: THREE.Quaternion[]; stick: THREE.Quaternion; palm: THREE.Vector3 }
  /** Nothing drawn yet: the first picture starts from the drawn pose, not from the clip's. */
  fresh: boolean
}

interface Shown {
  rot: THREE.Quaternion[]
  hips: THREE.Vector3
  stickPos: THREE.Vector3
  stickRot: THREE.Quaternion
}
const newShown = (): Shown => ({ rot: SEGS.map(() => new THREE.Quaternion()), hips: new THREE.Vector3(), stickPos: new THREE.Vector3(), stickRot: new THREE.Quaternion() })

interface Slot {
  world: RapierNS.World | null
  rd: Ragdoll | null
}

interface Follow {
  rig: AthleteRig
  dirX: number
  dirZ: number
  force: number
  t: number
  offset: THREE.Vector3
}

let rapierP: Promise<Rapier | null> | null = null

/** Load + init Rapier once (WASM inlined in the compat build: no file fetch). */
export function loadRapier(): Promise<Rapier | null> {
  rapierP ??= import('@dimforge/rapier3d-compat')
    .then(async (m) => {
      const R = ((m as unknown as { default?: Rapier }).default ?? m) as Rapier
      await R.init()
      return R
    })
    .catch(() => null)
  return rapierP
}

export class HitPhysics {
  private readonly slots: Slot[] = []
  private readonly follows: Follow[] = []
  /** Game-seconds of physics stepped / wall ms spent (perf counters). */
  readonly stats = { begun: 0, skipped: 0, steps: 0, ms: 0, stepMs: 0, maxActive: 0, iceLifts: 0, boardPushes: 0, hingeFallbacks: 0 }

  private constructor(private readonly R: Rapier) {
    for (let i = 0; i < RAGDOLL_MAX; i++) this.slots.push({ world: null, rd: null })
  }

  static async create(): Promise<HitPhysics | null> {
    const R = await loadRapier()
    return R ? new HitPhysics(R) : null
  }

  /**
   * Run a fall and a hit on the boards once, unseen, while the match loads: the engine compiles itself on first use,
   * and the first body check of a match cost a 43 ms frame for it (2026-12-23). The rig is put back as it was.
   */
  warm(rig: AthleteRig): void {
    const bones = Object.values(rig.bones).map((b) => ({ b, p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.clone() }))
    const stats = { ...this.stats }
    // (the pose goes back before every step, as a frame's animation does: a ragdoll that chases its own last pose blows up)
    const pose = (): void => { for (const { b, p, q, s } of bones) { b.position.copy(p); b.quaternion.copy(q); b.scale.copy(s) } }
    const shown = rig.visible
    rig.visible = true
    for (const knockdown of [true, false]) {
      this.begin(rig, null, { force: 0.8, dirX: 1, dirZ: 0, x: rig.root.position.x, z: rig.root.position.z, knockdown, boards: !knockdown, holdS: 0.7, vx: 0, vz: 0, seed: 1 })
      for (let i = 0; i < 45; i++) { pose(); this.afterApply(rig, null, 1 / RAGDOLL_HZ, false) }
      this.reset()
      pose()
    }
    rig.visible = shown
    rig.root.updateMatrixWorld(true)
    Object.assign(this.stats, stats)
  }

  /** Ragdolls running right now. */
  get active(): number {
    return this.slots.filter((s) => s.rd !== null).length
  }

  /** How much of him is the physics' (0..1): the hold is not fitted to his gloves meanwhile. */
  share(rig: AthleteRig): number {
    const rd = this.slots.find((s) => s.rd?.rig === rig)?.rd
    return rd ? ragdollWeight(Math.max(BLEND_IN_S, rd.t), rd.imp.holdS) : 0
  }

  isActive(rig: AthleteRig): boolean {
    return this.slots.some((s) => s.rd?.rig === rig)
  }

  /** The glove that keeps the stick through a braced fall, while the ragdoll has him. */
  holds(rig: AthleteRig): 'L' | 'R' | null {
    return this.slots.find((s) => s.rd?.rig === rig && s.rd.stickBody)?.rd?.imp.hold ?? null
  }

  /** The ragdoll owns this rig's whole body right now (a knockdown in its fall). */
  isDown(rig: AthleteRig): boolean {
    return this.slots.some((s) => s.rd?.rig === rig && s.rd.free)
  }

  /**
   * A hit landed on `rig` (posed this frame by its animation). Takes a free
   * slot, else the slot with the least of its reaction left when the new hit
   * is harder; otherwise the hit plays on its clip alone. A man already in a
   * fall keeps falling (a second blow never restarts it).
   */
  begin(rig: AthleteRig, playerId: string | null, imp: HitImpact): boolean {
    const mine = this.slots.find((s) => s.rd?.rig === rig)
    if (mine?.rd?.free && !imp.knockdown) {
      this.stats.skipped++
      return false
    }
    let slot = mine ?? this.slots.find((s) => s.rd === null)
    if (!slot) {
      const left = (s: Slot) => (s.rd ? s.rd.imp.holdS + BLEND_OUT_S - s.rd.t : 0)
      const rank = (i: HitImpact) => i.force + (i.knockdown ? 1 : 0)
      const weakest = [...this.slots].sort((a, b) => left(a) - left(b))[0]!
      if (weakest.rd && (rank(imp) <= rank(weakest.rd.imp) || weakest.rd.t < 0.25)) {
        this.stats.skipped++
        return false
      }
      slot = weakest
    }
    this.release(slot)
    slot.world = this.newWorld(imp.knockdown)
    slot.rd = this.build(slot.world, rig, playerId, imp)
    this.stats.begun++
    this.stats.maxActive = Math.max(this.stats.maxActive, this.active)
    return true
  }

  /** The hitter drives on through the man along the push (no physics). */
  followThrough(rig: AthleteRig, dirX: number, dirZ: number, force: number): void {
    const n = Math.hypot(dirX, dirZ)
    if (n < 1e-6) return
    const prev = this.follows.findIndex((f) => f.rig === rig)
    if (prev >= 0) this.follows.splice(prev, 1)
    this.follows.push({ rig, dirX: dirX / n, dirZ: dirZ / n, force: Math.min(1, Math.max(0, force)), t: 0, offset: new THREE.Vector3() })
  }

  /** Seek / load / replay cut: drop everything (the animation is the truth). */
  reset(): void {
    for (const s of this.slots) this.release(s)
    this.follows.length = 0
  }

  dispose(): void {
    this.reset()
    this.slots.length = 0
  }

  /** The drawn hips' current visual offset from the animation (world ft), for the probe. */
  offsetOf(rig: AthleteRig): { x: number; z: number } {
    let x = 0
    let z = 0
    for (const s of this.slots) if (s.rd?.rig === rig) { x += s.rd.offset.x; z += s.rd.offset.z }
    for (const f of this.follows) if (f.rig === rig) { x += f.offset.x; z += f.offset.z }
    return { x, z }
  }

  /**
   * Call right after `rig.apply()` (the animated pose for this frame): steps
   * this rig's ragdoll on game time and blends its bones over the pose.
   * `simDt` 0 = paused (hold the blend), `seek` = drop it.
   */
  afterApply(rig: AthleteRig, playerId: string | null, simDt: number, seek: boolean): void {
    const slot = this.slots.find((s) => s.rd?.rig === rig)
    const fi = this.follows.findIndex((f) => f.rig === rig)
    if (!slot && fi < 0) return
    if (seek || !rig.visible) {
      if (slot) this.release(slot)
      if (fi >= 0) this.follows.splice(fi, 1)
      return
    }
    if (slot) {
      const rd = slot.rd!
      if (rd.playerId !== playerId) this.release(slot)
      else {
        const t0 = performance.now()
        this.run(slot.world!, rd, simDt)
        this.stats.ms += performance.now() - t0
        // handed back once the blend is out and the rate-limited share has settled (never a snap)
        if (rd.t >= rd.imp.holdS + BLEND_OUT_S && (rd.residual < 2e-3 || rd.t > rd.imp.holdS + BLEND_OUT_S + 1)) this.release(slot)
      }
    }
    if (fi >= 0) {
      const f = this.follows[fi]!
      f.t += simDt
      if (f.t >= FOLLOW_S) this.follows.splice(fi, 1)
      else this.applyFollow(f)
    }
  }

  // ── build / release ───────────────────────────────────────────────────────

  private newWorld(free: boolean): RapierNS.World {
    const R = this.R
    const world = new R.World({ x: 0, y: GRAVITY, z: 0 })
    world.timestep = 1 / RAGDOLL_HZ
    // overlaps are eased apart, never fired apart (a body that starts a little inside another must not launch)
    world.integrationParameters.erp = 0.2



    // the ice: a slab whose top is y = 0. A man who is down slides WITH the sim's
    // man (the root carries him), so the ice here only has to stop what is left
    // of the blow: it grips more than real ice would.
    const ice = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0))
    world.createCollider(R.ColliderDesc.cuboid(150, 0.5, 80).setFriction(free ? 0.45 : 0.05).setCollisionGroups(G_ENV), ice)
    return world
  }

  private build(world: RapierNS.World, rig: AthleteRig, playerId: string | null, imp: HitImpact): Ragdoll {
    const R = this.R
    const free = imp.knockdown
    rig.root.updateMatrixWorld(true)
    const B = rig.bones
    const rnd = mulberry32(imp.seed ?? impactSeed(playerId, imp.x, imp.z))
    const bodies: RapierNS.RigidBody[] = []
    const targets: Target[] = []
    const q0: THREE.Quaternion[] = []
    const ends: THREE.Vector3[] = []
    const selfI: number[] = []
    for (const seg of SEGS) {
      const bone = B[seg.bone]
      bone.matrixWorld.decompose(_v, _q, _s)
      // (a free body starts at rest in the root's frame: the root carries it; a powered one moves with him)
      const body = world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(_v.x, _v.y, _v.z)
          .setLinvel(free ? 0 : imp.vx, 0, free ? 0 : imp.vz)
          .setLinearDamping(free ? 0.25 : 0.4)
          .setAngularDamping(free ? 0.9 : 1.5)
          .setCanSleep(false)
      )
      // the capsule runs from the joint to the segment's end (the body is world-aligned at impact)
      const end = new THREE.Vector3()
      if (typeof seg.end === 'string') B[seg.end].getWorldPosition(end).sub(_v)
      else end.set(seg.end[0], seg.end[1], seg.end[2]).applyQuaternion(_q)
      const len = Math.max(0.05, end.length())
      _q2.setFromUnitVectors(Y, _v2.copy(end).normalize())
      const g = free && imp.hold ? braced(seg) : group(seg.member, free)
      world.createCollider(
        R.ColliderDesc.capsule(Math.max(0.02, len / 2 - seg.r * 0.5), seg.r)
          .setTranslation(end.x / 2, end.y / 2, end.z / 2)
          .setRotation({ x: _q2.x, y: _q2.y, z: _q2.z, w: _q2.w })
          .setDensity(seg.bone === 'hips' || seg.bone === 'chest' ? 1.4 : 1)
          .setFriction(free ? 0.5 : 0.15)
          .setRestitution(0.05)
          .setCollisionGroups(g),
        body
      )
      if (imp.hold && (seg.bone === 'chest' || seg.bone === 'spine')) {
        // (a braced fall: he is as wide as his shoulders, so his arms lie beside him and not in him)
        _q2.copy(_q).multiply(_qp.setFromAxisAngle(_v2.set(0, 0, 1), Math.PI / 2))
        world.createCollider(
          R.ColliderDesc.capsule(0.24, 0.4).setTranslation(end.x * 0.7, end.y * 0.7, end.z * 0.7).setRotation({ x: _q2.x, y: _q2.y, z: _q2.z, w: _q2.w }).setDensity(0.01).setFriction(0.5).setCollisionGroups((M_TORSO << 16) | M_ARM),
          body
        )
      }
      if (seg.tip && free) {
        world.createCollider(
          R.ColliderDesc.ball(seg.tip).setTranslation(end.x, end.y, end.z).setDensity(0.6).setFriction(0.5).setCollisionGroups(g),
          body
        )
      }
      bodies.push(body)
      q0.push(_q.clone())
      ends.push(end)
      const pi = body.principalInertia()
      selfI.push((pi.x + pi.y + pi.z) / 3 + body.mass() * (len / 2) * (len / 2))
      targets.push({ pos: _v.clone(), rot: _q.clone(), prevPos: _v.clone(), prevRot: _q.clone() })
    }
    // joints to the nearest simulated ancestor, anchored where the child's joint is NOW
    const parent: number[] = []
    const inertia: number[] = []
    rig.root.getWorldQuaternion(_qp)
    SEGS.forEach((seg, i) => {
      const pi = simParent(B, seg.bone)
      parent.push(pi)
      if (pi < 0) { inertia.push(0); return }
      inertia.push((selfI[i]! * selfI[pi]!) / (selfI[i]! + selfI[pi]!))
      const a1 = targets[i]!.pos.clone().sub(targets[pi]!.pos)
      if (seg.hinge) {
        // the hinge's axis: across the bend it has now (else the rig's own side axis)
        const up = _v.copy(ends[pi]!).normalize()
        const lo = _v2.copy(ends[i]!).normalize()
        const axis = _v3.crossVectors(up, lo)
        const sin = axis.length()
        let bend = Math.atan2(sin, up.dot(lo))
        if (!(sin >= 0.12)) { axis.set(seg.hinge.fallback, 0, 0).applyQuaternion(_qp); bend = 0 } else axis.multiplyScalar(1 / sin)
        const ok = Number.isFinite(axis.x + axis.y + axis.z + a1.x + a1.y + a1.z + bend) && axis.lengthSq() > 0.5
        if (ok) {
          const jd = R.JointData.revolute({ x: a1.x, y: a1.y, z: a1.z }, { x: 0, y: 0, z: 0 }, { x: axis.x, y: axis.y, z: axis.z })
          jd.limitsEnabled = true
          jd.limits = [-Math.max(0, bend - 0.06), Math.max(0.05, seg.hinge.max - bend)]
          world.createImpulseJoint(jd, bodies[pi]!, bodies[i]!, true)
        } else {
          // (a pose with no usable hinge: a ball joint keeps the limb on; never throw out of a hit)
          this.stats.hingeFallbacks++
          world.createImpulseJoint(R.JointData.spherical({ x: Number.isFinite(a1.x) ? a1.x : 0, y: Number.isFinite(a1.y) ? a1.y : 0, z: Number.isFinite(a1.z) ? a1.z : 0 }, { x: 0, y: 0, z: 0 }), bodies[pi]!, bodies[i]!, true)
        }
      } else {
        world.createImpulseJoint(R.JointData.spherical({ x: a1.x, y: a1.y, z: a1.z }, { x: 0, y: 0, z: 0 }), bodies[pi]!, bodies[i]!, true)
      }
    })
    // the impact: a velocity kick along the sim's push, the chest (a punch: the head) taking it.
    // The event's seed turns it a little, so no two falls are the same and one fall always is.
    const n = Math.hypot(imp.dirX, imp.dirZ) || 1
    const turn = free ? (rnd() - 0.5) * 0.5 : 0
    const cs = Math.cos(turn)
    const sn = Math.sin(turn)
    const dx = (imp.dirX / n) * cs - (imp.dirZ / n) * sn
    const dz = (imp.dirX / n) * sn + (imp.dirZ / n) * cs
    const f = Math.min(1, Math.max(0, imp.force))
    const dv = imp.punch ? 3 + 7 * f : free ? (7.5 + 5 * f) * (0.9 + 0.2 * rnd()) * (imp.kick ?? 1) : 2.5 + 9 * f
    const lift = free ? 0.1 + 0.25 * rnd() : 0.15
    const side = free ? (rnd() - 0.5) * 1.2 : 0
    if (imp.trip) {
      // his skates stop on the stick, the rest of him goes on: feet out behind, a push at the shoulders, a turn to one side
      SEGS.forEach((seg, i) => {
        const b = bodies[i]!
        const v = dv * (seg.bone.startsWith('shin') ? -1.15 : seg.bone.startsWith('thigh') ? -0.5 : seg.bone === 'chest' || seg.bone === 'head' ? 0.55 : seg.bone === 'spine' ? 0.35 : 0.1)
        const m = b.mass() * v
        b.applyImpulse({ x: dx * m - dz * side * 0.25 * Math.abs(m), y: seg.bone.startsWith('shin') ? 0.5 * Math.abs(m) : 0, z: dz * m + dx * side * 0.25 * Math.abs(m) }, true)
      })
    } else SEGS.forEach((seg, i) => {
      const b = bodies[i]!
      const m = b.mass() * dv * (imp.punch ? seg.punch : seg.kick)
      if (m === 0) return
      if (seg.bone === 'chest' && !imp.punch) {
        const p = b.translation()
        // struck on the near side, a little above the joint and off centre: the torso turns as it gives
        b.applyImpulseAtPoint({ x: dx * m, y: lift * m, z: dz * m }, { x: p.x - dx * 0.4 - dz * side * 0.5, y: p.y + 0.5, z: p.z - dz * 0.4 + dx * side * 0.5 }, true)
      } else b.applyImpulse({ x: dx * m, y: imp.punch && seg.bone === 'head' ? 0.2 * m : 0, z: dz * m }, true)
    })
    // the boards: the dasher + glass as one slab whose inner face is the boards line
    const nb = nearestBoards(imp.x, imp.z)
    const nearBoards = imp.boards || nb.dist < (free ? FALL_BOARDS_NEAR_FT : BOARDS_NEAR_FT)
    let slide: { x: number; z: number } | null = null
    if (nearBoards) {
      _q.setFromAxisAngle(Y, Math.atan2(nb.nx, nb.nz))
      // (a man who stays down: a thick wall, so an arm that starts through it comes back to him - it hung over a thin one)
      const thick = imp.holdS > SLACK.holdS ? 4 : 0.5
      const boards = world.createRigidBody(
        R.RigidBodyDesc.fixed()
          .setTranslation(nb.x + nb.nx * thick, 4.5, nb.z + nb.nz * thick)
          .setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w })
      )
      world.createCollider(R.ColliderDesc.cuboid(14, 4.5, thick).setFriction(imp.holdS > SLACK.holdS ? 0.02 : 0.3).setCollisionGroups(G_ENV), boards)
    }
    if (imp.boards) {
      // he slides off along the glass the way he was travelling (else the push's tangent)
      let tx = -nb.nz
      let tz = nb.nx
      const along = imp.vx * tx + imp.vz * tz
      const pushAlong = dx * tx + dz * tz
      if ((Math.abs(along) > 1 ? along : pushAlong) < 0) { tx = -tx; tz = -tz }
      slide = { x: tx, z: tz }
    }
    // the other man: a pillar that moves with him (a falling body cannot pass through him)
    let otherBody: RapierNS.RigidBody | null = null
    if (imp.other && free) {
      imp.other.root.updateMatrixWorld(true)
      imp.other.bones.hips.getWorldPosition(_v)
      // never born inside him: the pillar is as thick as the gap between the two men allows
      let gap = Infinity
      for (const t of targets) gap = Math.min(gap, Math.hypot(t.pos.x - _v.x, t.pos.z - _v.z))
      const r = Math.min(0.7, gap - 0.5)
      if (r > 0.2) {
        otherBody = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(_v.x, 2.6, _v.z))
        world.createCollider(R.ColliderDesc.capsule(1.7, r).setFriction(0.2).setCollisionGroups(G_ENV), otherBody)
      }
    }
    // the stick leaves his hands and slides on the ice (he has it again when the get-up hands him back)
    let stickBody: RapierNS.RigidBody | null = null
    if (free && B.stick && B.stick.scale.x > 0.01) {
      B.stick.matrixWorld.decompose(_v, _q, _s)
      const len = Math.max(1, rig.dims.stickLen)
      stickBody = world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(_v.x, Math.max(0.1, _v.y), _v.z)
          .setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w })
          .setLinvel(imp.hold ? 0 : dx * (2 + 3 * rnd()), imp.hold ? 0 : 1.5, imp.hold ? 0 : dz * (2 + 3 * rnd()))
          .setAngvel(imp.hold ? { x: 0, y: 0, z: 0 } : { x: (rnd() - 0.5) * 3, y: (rnd() - 0.5) * 10, z: (rnd() - 0.5) * 3 })
          .setLinearDamping(0.3)
          .setAngularDamping(0.8)
          .setCanSleep(false)
      )
      // a flat bar from the heel up the shaft, and a foot of blade lying across it at the heel
      world.createCollider(R.ColliderDesc.cuboid(0.07, len / 2, 0.05).setTranslation(0, len / 2, 0).setDensity(0.5).setFriction(0.15).setCollisionGroups(imp.hold ? G_HELD_STICK : G_STICK), stickBody)
      world.createCollider(R.ColliderDesc.cuboid(0.45, 0.07, 0.05).setTranslation(0.4, 0.07, 0).setDensity(0.5).setFriction(0.15).setCollisionGroups(imp.hold ? G_HELD_STICK : G_STICK), stickBody)
    }
    if (stickBody && imp.hold) {
      // he keeps it: the knob end turns in his top glove, wherever the glove goes
      const i = SEG_INDEX.get(`forearm_${imp.hold}`)!
      const fore = bodies[i]!.translation()
      const palm = B[`hand_${imp.hold}`].localToWorld(rig.gripPalm[imp.hold].clone())
      const st = stickBody.translation()
      const local = palm.clone().sub(_v3.set(st.x, st.y, st.z)).applyQuaternion(_q.clone().invert())
      world.createImpulseJoint(R.JointData.spherical({ x: palm.x - fore.x, y: palm.y - fore.y, z: palm.z - fore.z }, { x: 0, y: Math.max(0, Math.min(rig.dims.stickLen, local.y)), z: 0 }), bodies[i]!, stickBody, true)
    }
    const from = {
      hips: B.hips.getWorldPosition(new THREE.Vector3()).sub(rig.root.position),
      ends: ENDS.map((n) => B[n].quaternion.clone()),
      stick: rig.root.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(B.stick.getWorldQuaternion(new THREE.Quaternion())),
      palm: B.stick.worldToLocal(topPalm(rig, new THREE.Vector3())),
    }
    const rd: Ragdoll = {
      from, fresh: true,
      rig, playerId, imp, free, t: 0, acc: 0, sinceStep: 0, bodies, q0, parent, inertia, otherBody, stickBody, targets,
      rootX: rig.root.position.x, rootZ: rig.root.position.z,
      slide, slid: false, told: false, nearBoards, offset: new THREE.Vector3(),
      animLocal: SEGS.map(() => new THREE.Quaternion()), delta: SEGS.map(() => new THREE.Quaternion()), residual: 0,
      prev: newShown(), cur: newShown(), lastLocal: SEGS.map((s) => B[s.bone].quaternion.clone()),
    }
    this.snap(rd, rd.prev)
    this.snap(rd, rd.cur)
    return rd
  }

  private release(slot: Slot): void {
    slot.world?.free()
    slot.world = null
    slot.rd = null
  }

  // ── per frame ─────────────────────────────────────────────────────────────

  private run(world: RapierNS.World, rd: Ragdoll, simDt: number): void {
    const rig = rd.rig
    const B = rig.bones
    rig.root.updateMatrixWorld(true)
    // this frame's animated pose = the motor targets
    SEGS.forEach((seg, i) => {
      const tg = rd.targets[i]!
      B[seg.bone].matrixWorld.decompose(tg.pos, tg.rot, _s)
      rd.animLocal[i]!.copy(B[seg.bone].quaternion)
    })
    // a man who is down rides with the sim's man: the root's own motion carries the bodies
    const cx = rig.root.position.x - rd.rootX
    const cz = rig.root.position.z - rd.rootZ
    rd.rootX = rig.root.position.x
    rd.rootZ = rig.root.position.z
    if (rd.free && (cx !== 0 || cz !== 0)) {
      for (const b of rd.stickBody ? [...rd.bodies, rd.stickBody] : rd.bodies) {
        const p = b.translation()
        b.setTranslation({ x: p.x + cx, y: p.y, z: p.z + cz }, true)
      }
      for (const st of [rd.prev, rd.cur]) {
        st.hips.x += cx; st.hips.z += cz
        st.stickPos.x += cx; st.stickPos.z += cz
      }
    }
    // where along the clip's stick his top palm is
    const clipPalm = B.stick.scale.x < 0.01 ? null : B.stick.worldToLocal(topPalm(rig, new THREE.Vector3()))
    let stepped = 0
    if (simDt > 0) {
      const h = 1 / RAGDOLL_HZ
      rd.acc += simDt
      rd.sinceStep += simDt
      let n = Math.floor(rd.acc / h + 1e-6)
      if (n > MAX_SUBSTEPS) { n = MAX_SUBSTEPS; rd.acc = 0 } else rd.acc -= n * h
      if (rd.otherBody && rd.imp.other && n > 0) {
        rd.imp.other.bones.hips.getWorldPosition(_v)
        rd.otherBody.setNextKinematicTranslation({ x: _v.x, y: 2.6, z: _v.z })
      }
      for (let k = 0; k < n; k++) {
        const t = rd.t + h
        const s = motorStrength(t, rd.imp)
        if (s.torso > 0 || s.hips > 0) this.drive(rd, h, rd.sinceStep, s, (k + 1) / n)
        if (rd.free) this.tone(rd, h, 1 - s.torso)
        // pinned: once the motors take him back he slides off along the glass
        if (rd.slide && !rd.slid && t >= rd.imp.holdS - 0.05) {
          rd.slid = true
          const v = 3 + 3 * rd.imp.force
          for (const b of rd.bodies) b.applyImpulse({ x: rd.slide.x * v * b.mass(), y: 0, z: rd.slide.z * v * b.mass() }, true)
        }
        const s0 = performance.now()
        world.step()
        this.stats.stepMs += performance.now() - s0
        if (rd.free) this.calm(rd)
        this.stats.steps++
        rd.t = t
        const was = rd.prev
        rd.prev = rd.cur
        rd.cur = was
        this.snap(rd, was)
        // down and settled: tell the choreographer which way his head lies, so the get-up plays the way he lies
        if (rd.free && !rd.told && rd.imp.onGather && t >= Math.max(0.45, rd.imp.holdS - GATHER_S - 0.45)) {
          rd.told = true
          const hp = rd.bodies[0]!.translation()
          const hd = rd.bodies[3]!.translation()
          if (Math.hypot(hd.x - hp.x, hd.z - hp.z) > 0.6) {
            // (which side of him is up: the chest's own front)
            const c = rd.bodies[2]!.rotation()
            const front = _v.set(0, 0, 1).applyQuaternion(_q.set(c.x, c.y, c.z, c.w).multiply(rd.q0[2]!))
            const cut = rd.imp.onGather(Math.atan2(hd.x - hp.x, hd.z - hp.z), front.y > 0, rd.bodies[2]!.translation().y)
            if (typeof cut === 'number') rd.imp = { ...rd.imp, holdS: Math.max(t + 0.05, rd.imp.holdS - cut) }
          }
        }
      }
      if (n > 0) {
        for (const tg of rd.targets) { tg.prevPos.copy(tg.pos); tg.prevRot.copy(tg.rot) }
        rd.sinceStep = 0
      }
      stepped = n / RAGDOLL_HZ
    }
    this.writeBack(rd, clipPalm, simDt > 0 ? Math.max(simDt, stepped) : 0)
  }

  /** Read the bodies into a drawn-state record (the frame draws between the last two). */
  private snap(rd: Ragdoll, st: Shown): void {
    for (let i = 0; i < rd.bodies.length; i++) {
      const r = rd.bodies[i]!.rotation()
      st.rot[i]!.set(r.x, r.y, r.z, r.w)
    }
    const p = rd.bodies[0]!.translation()
    st.hips.set(p.x, p.y, p.z)
    if (rd.stickBody) {
      const sp = rd.stickBody.translation()
      const sr = rd.stickBody.rotation()
      st.stickPos.set(sp.x, sp.y, sp.z)
      st.stickRot.set(sr.x, sr.y, sr.z, sr.w)
    }
  }

  /** Velocity motors toward the animated pose (stable at any step). */
  private drive(rd: Ragdoll, h: number, frameDt: number, s: { torso: number; hips: number }, u: number): void {
    const KG = 70 // 1/s at full strength
    // a man gathering himself off the ice moves slower than a motor could take him
    const TAU = rd.free ? 0.14 : 0.06 // s: position/orientation error → velocity
    SEGS.forEach((seg, i) => {
      const b = rd.bodies[i]!
      const tg = rd.targets[i]!
      // (gathering himself, his legs follow his body: the fall clip's raised legs are not a pose to snap to)
      const strength = (seg.bone === 'hips' ? s.hips : s.torso) * (rd.free && LEG.has(seg.bone) ? 0.35 : 1)
      if (strength <= 0) return
      const g = 1 - Math.exp(-KG * strength * h)
      // target pose this step (the frame's motion, spread over the steps)
      _v.lerpVectors(tg.prevPos, tg.pos, u)
      _qp.slerpQuaternions(tg.prevRot, tg.rot, u)
      // the animation's own velocity
      const inv = frameDt > 0 ? 1 / frameDt : 0
      const avx = (tg.pos.x - tg.prevPos.x) * inv
      const avy = (tg.pos.y - tg.prevPos.y) * inv
      const avz = (tg.pos.z - tg.prevPos.z) * inv
      _q2.copy(tg.rot).multiply(_q.copy(tg.prevRot).invert())
      const aw = quatToRotVec(_q2, _v2).multiplyScalar(inv)
      const awx = aw.x, awy = aw.y, awz = aw.z
      // angular: w → w_anim + err/τ   (bone = body · q0)
      const r = b.rotation()
      _q.set(r.x, r.y, r.z, r.w).multiply(rd.q0[i]!)
      _q2.copy(_qp).multiply(_q.invert())
      const e = quatToRotVec(_q2, _v2)
      const w = b.angvel()
      b.setAngvel(
        {
          x: w.x + (awx + e.x / TAU - w.x) * g,
          y: w.y + (awy + e.y / TAU - w.y) * g,
          z: w.z + (awz + e.z / TAU - w.z) * g,
        },
        true
      )
      // linear: the hips carry the body; the limbs get a light pull (shape keeping)
      const lg = seg.bone === 'hips' ? g : 1 - Math.exp(-KG * 0.3 * strength * h)
      const p = b.translation()
      const lv = b.linvel()
      // (a free body lives in the root's frame: the root's own travel is not a velocity to match)
      const fx = rd.free ? 0 : avx
      const fz = rd.free ? 0 : avz
      b.setLinvel(
        {
          x: lv.x + (fx + (_v.x - p.x) / TAU - lv.x) * lg,
          y: lv.y + (avy + (_v.y - p.y) / TAU - lv.y) * lg,
          z: lv.z + (fz + (_v.z - p.z) / TAU - lv.z) * lg,
        },
        true
      )
    })
  }

  /**
   * A falling man is not a rag: a little muscle tone holds each joint near the
   * pose he was hit in, the ball joints stop at a cone, every joint is damped,
   * and he never leaves the sim's man by more than the tether. All of it as
   * equal and opposite torques on the two bodies of a joint (no free momentum).
   */
  private tone(rd: Ragdoll, h: number, limp: number): void {
    const slack = rd.imp.holdS > SLACK.holdS ? 1 - (1 - SLACK.tone) * smooth(SLACK.afterS, SLACK.afterS + 0.6, rd.t) : 1
    const held = rd.imp.hold !== undefined
    const gTone = 1 - Math.exp(-(held ? BRACE.tone : 5) * limp * slack * h)
    const gDamp = 1 - Math.exp(-6 * h)
    const gLimit = 1 - Math.exp(-90 * h)
    for (let i = 0; i < SEGS.length; i++) {
      const pi = rd.parent[i]!
      if (pi < 0) continue
      const seg = SEGS[i]!
      const c = rd.bodies[i]!
      const p = rd.bodies[pi]!
      const wc = c.angvel()
      const wp = p.angvel()
      let dx = -(wc.x - wp.x) * gDamp
      let dy = -(wc.y - wp.y) * gDamp
      let dz = -(wc.z - wp.z) * gDamp
      const cone = held && seg.bone === 'head' ? BRACE.headCone : held && seg.bone.startsWith('upperarm') ? BRACE.armCone : seg.cone ?? (held && seg.bone.startsWith('forearm') ? 9 : undefined)
      if (cone !== undefined) {
        // both bodies were world-aligned at impact: child · parent⁻¹ is how far the joint has turned since
        const rc = c.rotation()
        const rp = p.rotation()
        _q.set(rc.x, rc.y, rc.z, rc.w).multiply(_q2.set(-rp.x, -rp.y, -rp.z, rp.w))
        const e = quatToRotVec(_q, _v)
        const gt = gTone * (seg.cone === undefined ? BRACE.elbow : 1)
        dx -= (e.x / 0.3) * gt
        dy -= (e.y / 0.3) * gt
        dz -= (e.z / 0.3) * gt
        const ang = e.length()
        if (ang > cone) {
          const k = ((1 - cone / ang) / 0.05) * gLimit
          dx -= e.x * k
          dy -= e.y * k
          dz -= e.z * k
        }
      }
      const L = rd.inertia[i]!
      c.applyTorqueImpulse({ x: dx * L, y: dy * L, z: dz * L }, true)
      p.applyTorqueImpulse({ x: -dx * L, y: -dy * L, z: -dz * L }, true)
    }
    if (held && rd.stickBody) {
      // the blade end drops: it slides on the ice beside him, whatever the glove does
      const st = rd.stickBody
      const y = st.translation().y
      if (y > 0.25) st.applyImpulse({ x: 0, y: GRAVITY * 1.5 * st.mass() * h, z: 0 }, true)
    }
    // the tether: past it the whole body is eased back toward the animation's hips
    const hp = rd.bodies[0]!.translation()
    const tg = rd.targets[0]!.pos
    const ox = hp.x - tg.x
    const oz = hp.z - tg.z
    const d = Math.hypot(ox, oz)
    if (d > FALL_TETHER_FT) {
      const k = ((d - FALL_TETHER_FT) / d) * (1 - Math.exp(-8 * h))
      for (const b of rd.bodies) {
        const q = b.translation()
        b.setTranslation({ x: q.x - ox * k, y: q.y, z: q.z - oz * k }, true)
        const v = b.linvel()
        // and what carried him out there dies
        const out = (v.x * ox + v.z * oz) / d
        if (out > 0) b.setLinvel({ x: v.x - (ox / d) * out * 0.2, y: v.y, z: v.z - (oz / d) * out * 0.2 }, true)
      }
    }
  }

  /** No body core turns faster than a man's can (and the drawn core stays under the pop line). */
  private calm(rd: Ragdoll): void {
    for (let i = 0; i < 4; i++) {
      const b = rd.bodies[i]!
      const w = b.angvel()
      const n = Math.hypot(w.x, w.y, w.z)
      if (n > FALL_SPIN_MAX) b.setAngvel({ x: (w.x / n) * FALL_SPIN_MAX, y: (w.y / n) * FALL_SPIN_MAX, z: (w.z / n) * FALL_SPIN_MAX }, true)
    }
  }

  /** Blend the simulated bodies over the animated bones (parents first). */
  private writeBack(rd: Ragdoll, clipPalm: THREE.Vector3 | null, simDt: number): void {
    const rig = rd.rig
    const B = rig.bones
    // the frame draws between the last two physics steps (the step is fixed; frames are not)
    const a = Math.min(1, Math.max(0, rd.acc * RAGDOLL_HZ))
    const at = Math.max(0, rd.t - (1 - a) / RAGDOLL_HZ)
    // The bodies START in the pose he was last drawn in, so there is nothing to blend in from: faded in over the clip, the first pictures
    // of every hit showed the clip's own pose (another stance, the stick on the other side), and then the drawn one again.
    const W = ragdollWeight(Math.max(BLEND_IN_S, at), rd.imp.holdS)
    const ends = 1 - smooth(0, ENDS_S, at)
    if (ends > 0) ENDS.forEach((n, i) => B[n].quaternion.slerp(rd.from.ends[i]!, ends))
    // the hips' visual offset: only as much as the blend shows; a powered body's is clamped
    const hips = _v3.lerpVectors(rd.prev.hips, rd.cur.hips, a)
    const hipsT = rd.targets[0]!.pos
    _v.set(hips.x - hipsT.x, hips.y - hipsT.y, hips.z - hipsT.z)
    const hz = Math.hypot(_v.x, _v.z)
    if (!rd.free) {
      // (a man on his feet goes on with his root, not a physics step behind it: from where his hips were on it to where the blow takes them)
      const k = 1 - Math.min(1, at / BLEND_IN_S)
      if (k > 0) {
        _v.x += (rig.root.position.x + rd.from.hips.x - hipsT.x - _v.x) * k
        _v.z += (rig.root.position.z + rd.from.hips.z - hipsT.z - _v.z) * k
      }
      const hz = Math.hypot(_v.x, _v.z)
      if (hz > VISUAL_OFFSET_MAX_FT) { _v.x *= VISUAL_OFFSET_MAX_FT / hz; _v.z *= VISUAL_OFFSET_MAX_FT / hz }
      _v.y = Math.max(-VISUAL_OFFSET_MAX_FT * 1.5, Math.min(VISUAL_OFFSET_MAX_FT * 0.5, _v.y))
    }
    _v.multiplyScalar(W)
    rd.offset.set(_v.x, 0, _v.z)
    rd.residual = 0
    // keep the simulated body near the drawn one (a powered ragdoll never wanders off)
    if (!rd.free && hz > VISUAL_OFFSET_MAX_FT * 1.5) {
      const k = 1 - (VISUAL_OFFSET_MAX_FT * 1.5) / hz
      const sx = -(hips.x - hipsT.x) * k
      const sz = -(hips.z - hipsT.z) * k
      for (const b of rd.bodies) {
        const p = b.translation()
        b.setTranslation({ x: p.x + sx, y: p.y, z: p.z + sz }, false)
      }
      for (const st of [rd.prev, rd.cur]) { st.hips.x += sx; st.hips.z += sz }
    }
    const hipsBone = B.hips
    _v2.copy(hipsT).add(_v)
    hipsBone.parent!.updateWorldMatrix(true, false)
    hipsBone.position.copy(hipsBone.parent!.worldToLocal(_v2))
    const coreRate = rd.free ? FALL_CORE_RATE : CORE_RATE
    const limbRate = rd.free ? FALL_LIMB_RATE : LIMB_RATE
    for (let i = 0; i < SEGS.length; i++) {
      const seg = SEGS[i]!
      const bone = B[seg.bone]
      _q.copy(rd.prev.rot[i]!).slerp(rd.cur.rot[i]!, a).multiply(rd.q0[i]!)
      // world rotation: animation → physics by the blend weight
      _q2.copy(rd.targets[i]!.rot).slerp(_q, W)
      bone.parent!.updateWorldMatrix(true, false)
      bone.parent!.getWorldQuaternion(_qp)
      bone.quaternion.copy(_qp.invert().multiply(_q2))
      // the physics' share of the pose (local, over the clip) changes no faster
      // than a body can turn: the core never "pops" (VT4), the limbs may whip
      const anim = rd.animLocal[i]!
      const delta = _q.copy(anim).invert().multiply(bone.quaternion)
      const prev = rd.delta[i]!
      if (rd.fresh) prev.copy(anim).invert().multiply(rd.lastLocal[i]!)
      const ang = prev.angleTo(delta)
      const max = (CORE.has(seg.bone) ? coreRate : limbRate) * simDt
      // (limbs in free fall are the physics itself, continuous by construction: only their blends are limited)
      if (ang > max && !(rd.free && W >= 1 && !CORE.has(seg.bone))) {
        _q2.copy(delta)
        delta.copy(prev).slerp(_q2, max / ang)
      }
      bone.quaternion.copy(anim).multiply(delta)
      // and the DRAWN core never turns faster than the pop line, whatever the clip under it does (VT4)
      if (CORE.has(seg.bone)) {
        const last = rd.lastLocal[i]!
        const turn = last.angleTo(bone.quaternion)
        const cap = DRAWN_CORE_RATE * simDt
        if (simDt > 0 && turn > cap) {
          bone.quaternion.copy(_q2.copy(last).slerp(bone.quaternion, cap / turn))
          delta.copy(anim).invert().multiply(bone.quaternion)
        }
        last.copy(bone.quaternion)
      }
      rd.residual = Math.max(rd.residual, 2 * Math.acos(Math.min(1, Math.abs(delta.w))))
      prev.copy(delta)
    }
    rd.fresh = false
    if (W > 0) this.guard(rd)
    // the stick rides with the hand that holds it; a man who is down has let go of it
    if (rd.stickBody && B.stick.scale.x > 0.01) {
      const sb = B.stick
      sb.updateWorldMatrix(true, false)
      sb.matrixWorld.decompose(_v, _q, _s)
      _m2.copy(sb.matrixWorld).invert()
      const p = _v2.lerpVectors(rd.prev.stickPos, rd.cur.stickPos, a)
      p.y = Math.max(0.03, p.y)
      // (it starts where it was drawn too; back in his hands with the blend that stands him up)
      const sw = W
      _v.lerp(p, sw)
      _q.slerp(_q2.copy(rd.prev.stickRot).slerp(rd.cur.stickRot, a), sw)
      _m.compose(_v, _q, _s).multiply(_m2)
      this.moveStick(B, _m)
      if (rd.imp.hold && sw > 0) this.gloveOnStick(rig, rd.imp.hold, sw)
    } else if (clipPalm) {
      // It hangs from his top glove, wherever the blow takes that, and points the way he was drawn holding it, then the way the clip does. It does
      // not turn with the glove: a forearm thrown up swung the blade right round him, through the ice, in a tenth of a second.
      B.stick.updateWorldMatrix(true, false)
      B.stick.matrixWorld.decompose(_v, _q, _s)
      _m2.copy(B.stick.matrixWorld).invert()
      rig.root.getWorldQuaternion(_q2).multiply(rd.from.stick)
      const turned = _q.slerp(_q2, ends).clone()
      this.turnGlove(rig, rig.topHand === B.hand_L ? 'L' : 'R', _v.set(0, 1, 0).applyQuaternion(turned), W)
      const along = _v2.copy(clipPalm).lerp(rd.from.palm, ends).multiply(_s).applyQuaternion(turned)
      this.moveStick(B, _m.compose(topPalm(rig, _v).sub(along), turned, _s).multiply(_m2))
    }
    rig.root.updateMatrixWorld(true)
  }

  /** The glove that kept the stick lies along the shaft as far as a wrist turns, and the shaft goes through its palm. */
  private gloveOnStick(rig: AthleteRig, h: 'L' | 'R', w: number): void {
    const B = rig.bones
    const hand = B[`hand_${h}`]
    B.stick.updateWorldMatrix(true, false)
    const up = _v.setFromMatrixColumn(B.stick.matrixWorld, 1).normalize().clone()
    this.turnGlove(rig, h, up, w)
    const palm = hand.localToWorld(rig.gripPalm[h].clone())
    const e = B.stick.matrixWorld.elements
    const off = palm.sub(_v2.set(e[12]!, e[13]!, e[14]!))
    off.addScaledVector(up, -off.dot(up)).multiplyScalar(w)
    this.moveStick(B, _m.makeTranslation(off.x, Math.max(off.y, 0.03 - e[13]!), off.z))
  }

  /** Turn a glove so its grip lies along `up` (world), as far as a wrist goes. */
  private turnGlove(rig: AthleteRig, h: 'L' | 'R', up: THREE.Vector3, w: number): void {
    const hand = rig.bones[`hand_${h}`], axis = rig.gripAxis[h]
    hand.updateWorldMatrix(true, false)
    if (!axis) return
    hand.getWorldQuaternion(_q)
    const now = _v2.copy(axis as THREE.Vector3).applyQuaternion(_q).normalize()
    const turn = _q2.setFromUnitVectors(now, up)
    const ang = 2 * Math.acos(Math.min(1, Math.abs(turn.w)))
    const k = (ang > 1.2 ? 1.2 / ang : 1) * w
    const by = new THREE.Quaternion().slerp(turn, k).multiply(_q)
    hand.parent!.getWorldQuaternion(_qp)
    hand.quaternion.copy(_qp.invert().multiply(by))
    hand.updateWorldMatrix(false, false)
  }

  /** Move the stick (shaft + blade, one rigid thing) by a world transform. */
  private moveStick(B: Record<BoneName, THREE.Bone>, by: THREE.Matrix4): void {
    for (const sb of [B.stick, B.stick_blade]) {
      sb.updateWorldMatrix(true, false)
      const world = sb.matrixWorld.clone().premultiply(by)
      sb.parent!.updateWorldMatrix(true, false)
      world.premultiply(_m3.copy(sb.parent!.matrixWorld).invert())
      world.decompose(sb.position, sb.quaternion, _s2)
    }
  }

  /**
   * The drawn body, whatever the blend did to it, is never under the ice and
   * never past the boards: the hips are lifted / pushed in by the worst joint.
   */
  private guard(rd: Ragdoll): void {
    const B = rd.rig.bones
    B.hips.updateWorldMatrix(true, true)
    let lift = 0
    let inX = 0
    let inZ = 0
    let worst = 0
    for (const [name, r] of GUARD) {
      const e = B[name].matrixWorld.elements
      // (the crown of the helmet, not the neck joint)
      const y = name === 'head' ? Math.min(e[13]!, e[13]! + e[5]! * 0.5) : e[13]!
      if (rd.free && r - y > lift) lift = r - y
      if (rd.nearBoards) {
        const nb = nearestBoards(e[12]!, e[14]!)
        const out = (e[12]! - nb.x) * nb.nx + (e[14]! - nb.z) * nb.nz + r
        if (out > worst) { worst = out; inX = -nb.nx * out; inZ = -nb.nz * out }
      }
    }
    if (lift <= 1e-4 && worst <= 1e-4) return
    if (lift > 1e-4) this.stats.iceLifts++
    if (worst > 1e-4) this.stats.boardPushes++
    B.hips.getWorldPosition(_v)
    _v.x += inX
    _v.y += lift
    _v.z += inZ
    rd.offset.x += inX
    rd.offset.z += inZ
    B.hips.position.copy(B.hips.parent!.worldToLocal(_v))
  }

  private applyFollow(f: Follow): void {
    const rig = f.rig
    const B = rig.bones
    const u = f.t / FOLLOW_S
    // a quick drive that eases back: peak ~0.15 s after contact
    const bump = Math.sin(Math.PI * Math.min(1, u)) * Math.exp(-1.2 * u)
    const reach = (0.25 + 0.5 * f.force) * bump
    f.offset.set(f.dirX * reach, 0, f.dirZ * reach)
    rig.root.updateMatrixWorld(true)
    const hips = B.hips
    hips.getWorldPosition(_v).add(f.offset)
    hips.position.copy(hips.parent!.worldToLocal(_v))
    // the chest stays over the drive: lean into it about the axis across the push
    const ang = (0.12 + 0.22 * f.force) * bump
    _v2.set(f.dirZ, 0, -f.dirX) // up × dir
    _q.setFromAxisAngle(_v2.normalize(), ang)
    const sp = B.spine
    sp.parent!.updateWorldMatrix(true, false)
    sp.parent!.getWorldQuaternion(_qp)
    // world-space lean → the spine's local frame: local' = P⁻¹ · L · P · local
    _q2.copy(_qp).invert().multiply(_q).multiply(_qp)
    sp.quaternion.premultiply(_q2)
    rig.root.updateMatrixWorld(true)
  }
}

/** Nearest simulated ancestor's index (−1 for the hips). */
function simParent(B: Record<BoneName, THREE.Bone>, bone: BoneName): number {
  let p = B[bone].parent
  while (p) {
    const i = SEG_INDEX.get(p.name as BoneName)
    if (i !== undefined) return i
    p = p.parent
  }
  return -1
}

/** q → rotation vector (axis · angle), shortest way round. */
function quatToRotVec(q: THREE.Quaternion, out: THREE.Vector3): THREE.Vector3 {
  let { x, y, z, w } = q
  if (w < 0) { x = -x; y = -y; z = -z; w = -w }
  const s = Math.sqrt(x * x + y * y + z * z)
  if (s < 1e-6) return out.set(2 * x, 2 * y, 2 * z)
  const a = 2 * Math.atan2(s, w)
  return out.set((x / s) * a, (y / s) * a, (z / s) * a)
}

/** Where the top glove has the stick (world). */
function topPalm(rig: AthleteRig, out: THREE.Vector3): THREE.Vector3 {
  const hand = rig.topHand
  hand.updateWorldMatrix(true, false)
  return hand.localToWorld(out.copy(rig.gripPalm[hand === rig.bones.hand_L ? 'L' : 'R']))
}
