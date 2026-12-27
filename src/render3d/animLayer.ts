/**
 * Layered clip playback on top of the procedural athlete.
 *
 * Why not THREE.AnimationMixer: the base layer is CODE (the stride is
 * integrated from the sim's speed and the support skate is kept on the ice by
 * FK), and a mixer's leftover weight blends toward the bind pose, not toward
 * whatever the code just wrote. So each frame:
 *   1. AthleteRig.apply() writes the procedural pose;
 *   2. blendBody()  slerps masked bones toward the active clips;
 *   3. the rig places the stick, blendStick() pulls it toward the clip's stick;
 *   4. the rig solves both hands onto the (code) stick with its IK;
 *   5. blendArms()  applies the clips' own baked arms on top;
 *   6. the rig locks the gripping hands onto the shaft (gripWeights).
 * Sampling is two array reads + a slerp per bone (BakedClip is pre-resampled
 * at 30 fps and already retargeted), so a full team costs microseconds.
 */

import { NO_ARGS, type ActionArgs } from './motion/plugs'
import * as THREE from 'three'
import type { BakedClip } from './gltfAthlete'
import { CLIP_FPS } from './gltfAthlete'
import { CLIPS, envelope, maskWeight, isArmBone, type ClipMask, type ClipMeta } from './animCatalog'
import { blendRide, clipRide, newRideSample, type RideSample } from './rideGrip'
import type { BoneName } from './athlete'
import { cleanTake } from './capturePose'

type Bones = Record<string, THREE.Bone>

/** How much of the stickhandle loop's stick a carrier on the sim's puck gives up (W3 S4; 0.8 left the blade ~0.7 ft off the puck, VT23 - 2026-11-05: 0.95). */
export const STICKHANDLE_HOLD = 0.95

const _q = new THREE.Quaternion()
const _v = new THREE.Vector3()
/** The bones the hands' solve turns (athlete.ts gripArm). */
const SOLVED_ARMS = ['upperarm_L', 'forearm_L', 'hand_L', 'upperarm_R', 'forearm_R', 'hand_R'] as const

function frameAt(clip: BakedClip, t: number, loop: boolean): [number, number, number] {
  const last = clip.samples - 1
  let x = t * CLIP_FPS
  if (loop) {
    x %= last
    if (x < 0) x += last
  } else x = Math.min(last, Math.max(0, x))
  const i0 = Math.floor(x)
  const i1 = loop ? (i0 + 1) % last : Math.min(last, i0 + 1)
  // loop: sample `last` equals sample 0, so wrapping to index 0 is seamless
  return [i0, i1 === 0 && loop ? 0 : i1, x - i0]
}

/** Sample a bone's retargeted local rotation at time t. False if the clip doesn't animate it. */
export function sampleRot(clip: BakedClip, bone: string, t: number, loop: boolean, out: THREE.Quaternion): boolean {
  return sampleInto(clip, bone, t, loop, out)
}

/**
 * Sampling between the 30 fps keys: Catmull-Rom through the neighbouring keys (CUBIC_SAMPLING), not a straight
 * line. Linear interpolation keeps the velocity constant for 1/30 s and changes it at every key: on a fast
 * swing at 60 fps every other frame jolted (the jank meter: a pass's low hand 8 / 18 / 9 / 19 cm second
 * differences on alternate frames). Off = the old linear / slerp sampling (harness ?cubic=0).
 */
export const CUBIC_SAMPLING = { on: true }

/** The four keys round time t and the fraction between the middle two. */
function frame4(clip: BakedClip, t: number, loop: boolean): [number, number, number, number, number] {
  const [i0, i1, a] = frameAt(clip, t, loop)
  const last = clip.samples - 1
  const im = loop ? (i0 - 1 + last) % last : Math.max(0, i0 - 1)
  const i2 = loop ? (i1 + 1) % last : Math.min(last, i1 + 1)
  return [im, i0, i1, i2, a]
}

const cr = (p0: number, p1: number, p2: number, p3: number, t: number): number =>
  0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t)

/** Sample a bone's local position at time t. */
export function samplePos(clip: BakedClip, bone: string, t: number, loop: boolean, out: THREE.Vector3): boolean {
  const arr = clip.pos[bone as keyof BakedClip['pos']]
  if (!arr) return false
  if (CUBIC_SAMPLING.on && clip.samples > 2) {
    const [im, i0, i1, i2, a] = frame4(clip, t, loop)
    out.set(
      cr(arr[im * 3]!, arr[i0 * 3]!, arr[i1 * 3]!, arr[i2 * 3]!, a),
      cr(arr[im * 3 + 1]!, arr[i0 * 3 + 1]!, arr[i1 * 3 + 1]!, arr[i2 * 3 + 1]!, a),
      cr(arr[im * 3 + 2]!, arr[i0 * 3 + 2]!, arr[i1 * 3 + 2]!, arr[i2 * 3 + 2]!, a)
    )
    return true
  }
  const [i0, i1, a] = frameAt(clip, t, loop)
  out.set(
    arr[i0 * 3]! + (arr[i1 * 3]! - arr[i0 * 3]!) * a,
    arr[i0 * 3 + 1]! + (arr[i1 * 3 + 1]! - arr[i0 * 3 + 1]!) * a,
    arr[i0 * 3 + 2]! + (arr[i1 * 3 + 2]! - arr[i0 * 3 + 2]!) * a
  )
  return true
}

const STICK = ['stick', 'stick_blade']
const flat = new Float32Array(4)

function sampleInto(clip: BakedClip, bone: string, t: number, loop: boolean, out: THREE.Quaternion): boolean {
  const arr = clip.rot[bone as keyof BakedClip['rot']]
  if (!arr) return false
  if (CUBIC_SAMPLING.on && clip.samples > 2) {
    // Catmull-Rom on the components, the outer keys turned to the same hemisphere as the inner ones, renormalised
    // (keys 1/30 s apart are close: this is as good as a squad and costs a few multiplies)
    const [im, i0, i1, i2, a] = frame4(clip, t, loop)
    const b0 = i0 * 4, b1 = i1 * 4
    const s1 = arr[b0]! * arr[b1]! + arr[b0 + 1]! * arr[b1 + 1]! + arr[b0 + 2]! * arr[b1 + 2]! + arr[b0 + 3]! * arr[b1 + 3]! < 0 ? -1 : 1
    const bm = im * 4, b2 = i2 * 4
    const sm = arr[bm]! * arr[b0]! + arr[bm + 1]! * arr[b0 + 1]! + arr[bm + 2]! * arr[b0 + 2]! + arr[bm + 3]! * arr[b0 + 3]! < 0 ? -1 : 1
    const s2 = (arr[b2]! * arr[b1]! + arr[b2 + 1]! * arr[b1 + 1]! + arr[b2 + 2]! * arr[b1 + 2]! + arr[b2 + 3]! * arr[b1 + 3]! < 0 ? -1 : 1) * s1
    for (let k = 0; k < 4; k++) flat[k] = cr(arr[bm + k]! * sm, arr[b0 + k]!, arr[b1 + k]! * s1, arr[b2 + k]! * s2, a)
    const n = Math.hypot(flat[0]!, flat[1]!, flat[2]!, flat[3]!) || 1
    out.set(flat[0]! / n, flat[1]! / n, flat[2]! / n, flat[3]! / n)
    return true
  }
  const [i0, i1, a] = frameAt(clip, t, loop)
  THREE.Quaternion.slerpFlat(flat as unknown as number[], 0, arr as unknown as number[], i0 * 4, arr as unknown as number[], i1 * 4, a)
  out.set(flat[0]!, flat[1]!, flat[2]!, flat[3]!)
  return true
}

/**
 * Blend one clip sample onto the bones (weight 0..1, masked).
 * `part` limits which bones are touched: body (no arms / stick), stick, or arms.
 */
export function blendClip(bones: Bones, clip: BakedClip, t: number, loop: boolean, weight: number, mask: ClipMask, part: 'body' | 'stick' | 'arms'): void {
  if (weight <= 0) return
  for (const name in bones) {
    const isStick = STICK.includes(name)
    const arm = isArmBone(name)
    if (part === 'body' && (isStick || arm)) continue
    if (part === 'stick' && !isStick) continue
    if (part === 'arms' && !arm) continue
    const w = weight * maskWeight(mask, name)
    if (w <= 0) continue
    const b = bones[name]!
    if (sampleInto(clip, name, t, loop, _q)) b.quaternion.slerp(_q, w)
    if ((name === 'hips' || isStick) && samplePos(clip, name, t, loop, _v)) b.position.lerp(_v, w)
  }
}

const _h0 = new THREE.Quaternion()
const _h1 = new THREE.Quaternion()
const _hd = new THREE.Quaternion()

/**
 * An upper-body clip was solved (arms on the stick, torso lean) on its OWN
 * pelvis orientation; under it the skating cycle tilts the pelvis its own way
 * (the owner idle stands the pelvis up), which swung the whole torso — and the
 * shoulders out of reach of the stick. So the pelvis turns to the clip's while
 * the legs keep their world pose exactly (thighs counter-rotated): the skating
 * legs are untouched, the torso is the clip's.
 */
function leadHips(bones: Bones, clip: BakedClip, t: number, loop: boolean, w: number): void {
  const hips = bones['hips']
  if (!hips || w <= 0 || !sampleInto(clip, 'hips', t, loop, _h1)) return
  _h0.copy(hips.quaternion)
  hips.quaternion.slerp(_h1, w)
  // thigh' = hips'⁻¹ · hips · thigh  (the same world orientation under the new pelvis)
  _hd.copy(hips.quaternion).invert().multiply(_h0)
  for (const n of ['thigh_L', 'thigh_R']) {
    const b = bones[n]
    if (b) b.quaternion.premultiply(_hd)
  }
}

interface Active {
  name: string
  clip: BakedClip
  meta: ClipMeta
  t: number
  speed: number
  scale: number
  /** Set when superseded / stopped: fade out from this time on. */
  release: number | null
  chained: boolean
  /** A newer clip on the same body parts: this one keeps its weight UNDER it until that one is fully in. */
  supersededBy: Active | null
  /** Debug freeze-frames: full weight, no envelope. */
  fadeless: boolean
  /** How long it holds its last pose (s; the clip's own `hold` unless the caller says), and the speed of the clip it chains into. */
  hold: number
  nextSpeed: number
  /** What the action was started with (motion/plugs.ts). */
  args?: ActionArgs
  /** Seconds since it was started (the fade-in runs on this, not on the clip's time: a clip started part-way in still fades in). */
  age: number
}

export class ActionLayer {
  private readonly active: Active[] = []

  /**
   * Inertialized switching (inertia.ts; the renderer turns it on with its `inertia` flag): clips go in and out in
   * ONE frame and the renderer's Inertializer carries the old pose's offset and velocity away on a spring. Off =
   * the old smoothstep cross-fades (which popped: a clip started part-way in skipped its own fade-in).
   */
  static inertial = false
  /** A released clip lets go on an eased curve (off = a straight ramp, harness ?gentle=0). */
  static easedRelease = true

  /** Fade-in / fade-out seconds of a clip under the current switching mode. */
  private fades(m: ClipMeta): [number, number] {
    return ActionLayer.inertial ? [0, 0] : [m.fadeIn, m.fadeOut]
  }

  constructor(private readonly clips: Map<string, BakedClip>) {}

  has(name: string): boolean {
    return this.clips.has(name)
  }

  /** Direct full-body sample, including both gloves and the shaft. */
  capture(bones: Bones, strideTime: number | null, name = 'mc_stride_loop', skating = false): string | null {
    let t = strideTime
    for (const a of this.active) {
      if (a.release !== null || a.supersededBy || a.meta.base || a.name === 'stickhandle') continue
      if (skating && (a.meta.mask === 'lower' || a.name === 'skate_start' || a.name === 'hockey_stop')) continue
      if (!skating && (a.name === 'shot_wrist' || a.name === 'shot_wrist_b')) {
        name = 'mc_shot'
        t = CLIPS.mc_shot!.contact! + (a.t - (a.clip.contact ?? a.meta.contact!)) / a.speed
      } else if (a.fadeless && a.name.startsWith('mc_')) {
        name = a.name
        t = a.t
      } else return null
    }
    let clip = this.clips.get(name)
    if (!clip || t === null || !Number.isFinite(t) || t < 0) return null
    const loop = !!CLIPS[name]?.loop
    if (skating) clip = cleanTake(clip, loop)
    for (const key in bones) {
      if (key === 'root') continue
      const b = bones[key]!
      sampleRot(clip, key, t, loop, b.quaternion)
      if (key === 'hips' || key === 'stick' || key === 'stick_blade') samplePos(clip, key, t, loop, b.position)
    }
    return name
  }

  /** A clip's length including its held end pose (s), null if the rig lacks it. */
  span(name: string): number | null {
    if (!this.clips.has(name) && CLIPS[name]?.fallback) name = CLIPS[name]!.fallback!
    const clip = this.clips.get(name)
    return clip ? clip.duration + (CLIPS[name]?.hold ?? 0) : null
  }

  /** Currently playing clip names (top-most last). */
  get playing(): string[] {
    return this.active.map((a) => a.name)
  }

  /**
   * Start a clip. `at` starts it part-way in (seconds) — used to line a
   * clip's contact frame up with the event time. Clips sharing body parts
   * with the new one are released (they fade out under it, no pop).
   */
  play(name: string, opts: { at?: number; speed?: number; weight?: number; fadeless?: boolean; hold?: number; nextSpeed?: number; bodyOnly?: boolean; /** already fully in: he was doing it all along, nobody saw it begin */ settled?: boolean; args?: Partial<ActionArgs> } = {}): boolean {
    // owner-only slots fall back to the Blender clip when the import lacks them
    if (!this.clips.has(name) && CLIPS[name]?.fallback) name = CLIPS[name]!.fallback!
    const clip = this.clips.get(name)
    const own = CLIPS[name]
    if (!clip || !own) return false
    // (bodyOnly: the trunk and legs only, over the arms and stick of the hold under it)
    const meta = opts.bodyOnly ? { ...own, bodyOnly: true } : own
    const next: Active = { name, clip, meta, t: opts.at ?? 0, speed: opts.speed ?? 1, scale: opts.weight ?? 1, release: null, chained: false, supersededBy: null, fadeless: !!opts.fadeless, hold: opts.hold ?? meta.hold ?? 0, nextSpeed: opts.nextSpeed ?? 1, age: opts.settled ? Infinity : 0, ...(opts.args ? { args: { ...NO_ARGS, ...opts.args } } : {}) }
    if (meta.base) {
      // A base hold goes in UNDER every other clip, above the base it replaces (which holds its pose under it
      // until this one is fully in). Actions never take a base out: they play over it, so each fades in from
      // the hold and back out to it. (A stop or a start used to cover the hold, drop it and let it fade back
      // in ON TOP of the stop: the arms went to the live solve and back, and the hold's torso wiped out the
      // stop's own turn.)
      let at = 0
      for (let i = 0; i < this.active.length; i++) {
        const a = this.active[i]!
        if (!a.meta.base) continue
        at = i + 1
        if (a.release === null && a.supersededBy === null) a.supersededBy = next
      }
      this.active.splice(at, 0, next)
      return true
    }
    for (const a of this.active) {
      if (a.meta.base) continue
      if (a.release === null && a.supersededBy === null && overlaps(a.meta.mask, meta.mask) && covers(meta.mask, a.meta.mask)) a.supersededBy = next
    }
    this.active.push(next)
    return true
  }

  /** The base hold that is on (not being replaced or faded out), or null. */
  get base(): string | null {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const a = this.active[i]!
      if (a.meta.base && a.release === null && a.supersededBy === null) return a.name
    }
    return null
  }

  /** Fade a clip (or every clip) out. */
  stop(name?: string): void {
    for (const a of this.active) if ((!name || a.name === name) && a.release === null) a.release = a.t
  }

  clear(): void {
    this.active.length = 0
  }

  /** Is a full-body clip (fall, pin, celebration…) currently owning the body? */
  bodyBusy(): number {
    let w = 0
    for (const a of this.active) if (a.meta.mask === 'full') w = Math.max(w, this.weight(a))
    return w
  }

  /** Each action over the base hold: its fade weight, its time, its contact and what it was started with (motion/core.ts). */
  acting(): Array<{ name: string; w: number; t: number; contact: number; args: ActionArgs }> {
    return this.active.filter((a) => !a.meta.base).map((a) => ({ name: a.name, w: this.weight(a), t: a.t, contact: a.clip.contact ?? a.meta.contact ?? 0, args: a.args ?? NO_ARGS }))
  }

  /** How far a clip is in now (0..1), and how long it has played (s). */
  clipIn(name: string): { w: number; t: number } | null {
    let best: { w: number; t: number } | null = null
    for (const a of this.active) if (a.name === name) { const w = this.weight(a); if (!best || w > best.w) best = { w, t: a.t } }
    return best
  }

  weight(a: Active): number {
    if (a.fadeless) return a.scale
    const m = a.meta
    const [fi, fo] = this.fades(m)
    // a superseded clip holds its pose (no fade-out) UNDER the clip replacing it
    // until that one is fully in — a crossfade that never dips to the base pose
    const fadeInOnly = m.loop || a.supersededBy !== null
    // the fade-in runs on the clip's age (a clip choreo starts at its contact frame skipped its whole fade-in:
    // faceoff_draw at 0.13 s into a 0.1 s fade went in at full weight in one frame)
    const fin = fi > 0 ? Math.min(1, a.age / fi) : 1
    const finS = fin * fin * (3 - 2 * fin)
    const env = fadeInOnly ? finS : Math.min(finS, envelope(a.t, a.clip.duration, 0, fo, a.hold))
    let w = env
    if (a.release !== null) {
      const u = fo > 0 ? Math.min(1, (a.t - a.release) / Math.max(0.01, fo)) : 1
      // (eased at both ends: a straight ramp starts and stops with a kick)
      w = Math.min(w, ActionLayer.easedRelease ? 1 - u * u * (3 - 2 * u) : 1 - u)
    }
    return Math.max(0, w) * a.scale
  }

  update(dt: number): void {
    for (const a of this.active) {
      a.t += dt * a.speed
      a.age += dt
    }
    // chain (hit_fall → getup) as a CROSSFADE that starts while the first clip
    // still holds its end pose, so the body never dips back toward the base pose
    for (const a of [...this.active]) {
      const m = a.meta
      if (!m.next || a.chained || a.release !== null) continue
      const end = a.clip.duration + a.hold
      if (a.t >= end - this.fades(m)[1]) {
        a.chained = true
        this.play(m.next, a.nextSpeed === 1 ? {} : { speed: a.nextSpeed })
      }
    }
    for (let i = this.active.length - 1; i >= 0; i--) {
      const a = this.active[i]!
      const m = a.meta
      const end = a.clip.duration + a.hold
      const released = a.release !== null && a.t - a.release >= this.fades(m)[1]
      const finished = !m.loop && a.t >= end && a.supersededBy === null
      const sup = a.supersededBy
      const covered = sup !== null && (!this.active.includes(sup) || this.weight(sup) >= 0.999)
      if (released || finished || covered) {
        this.active.splice(i, 1)
      }
    }
  }

  private time(a: Active): number {
    // hold the last frame during `hold`
    return a.meta.loop ? a.t : Math.min(a.t, a.clip.duration)
  }

  blendBody(bones: Bones): void {
    for (const a of this.active) {
      const w = this.weight(a)
      if (a.meta.mask === 'upper') leadHips(bones, a.clip, this.time(a), !!a.meta.loop, w)
      blendClip(bones, a.clip, this.time(a), !!a.meta.loop, w, a.meta.mask, 'body')
    }
  }

  blendStick(bones: Bones): void {
    for (const a of this.active) {
      if (a.meta.bodyOnly) continue
      // W3 S4: a carrier stickhandling keeps his blade on the SIM's puck (the
      // sim's puck wobbles side to side as he handles it): the loop's own
      // sweep only shades the stick; the hands then lock onto the shaft.
      const k = a.name === 'stickhandle' ? 1 - STICKHANDLE_HOLD * this.puckHold : 1
      blendClip(bones, a.clip, this.time(a), !!a.meta.loop, this.weight(a) * k, a.meta.mask, 'stick')
    }
  }

  /** 0..1: how much the carrier's blade holds the sim's puck over the stickhandle loop's own stick (set per frame by the renderer). */
  puckHold = 0

  /**
   * Every clip drives the arms with its own baked arm motion: the Blender
   * clips and the owner bakes were both solved with the stick in the hands on
   * their own skeleton (scripts/blender/posekit.py). The grips are then only
   * TOUCHED UP onto the shaft (gripWeights → athlete.ts lockGrips).
   */
  blendArms(bones: Bones): void {
    for (const a of this.active) {
      if (a.meta.bodyOnly) continue
      // (W3 S4: the arms follow the stick the carrier holds on the sim's puck,
      // not the loop's own - its baked hands sat on a stick that is not there)
      const k = a.name === 'stickhandle' ? 1 - STICKHANDLE_HOLD * this.puckHold : 1
      blendClip(bones, a.clip, this.time(a), !!a.meta.loop, this.weight(a) * k, a.meta.mask, 'arms')
    }
  }

  /** One active clip sets every arm bone at full weight, so nothing under it shows (blendArms). */
  ownsArms(): boolean {
    return this.active.some((a) => !a.meta.bodyOnly && this.weight(a) * (a.name === 'stickhandle' ? 1 - STICKHANDLE_HOLD * this.puckHold : 1) >= 1
      && SOLVED_ARMS.every((b) => maskWeight(a.meta.mask, b) >= 1 && !!a.clip.rot[b]))
  }

  private readonly rideOut = newRideSample()

  /**
   * The stick as the playing clips hold it in the hands (rideGrip.ts), blended
   * the way their bones are. Null when no stick-hands clip is on. `off` = the
   * rig's rest offsets.
   */
  ride(off: Record<BoneName, [number, number, number]>): RideSample | null {
    const out = this.rideOut
    out.kR = 0
    out.kL = 0
    for (const a of this.active) {
      if (a.meta.mask === 'lower' || a.meta.bodyOnly) continue
      if (a.meta.hands !== 'stick') {
        // a clip that takes the arms off the stick (a fall, fists, a celebration) over a hold
        const w = Math.min(1, this.weight(a))
        out.kR *= 1 - w
        out.kL *= 1 - w
        continue
      }
      const r = clipRide(a.clip, off)
      if (!r) continue
      const k = a.name === 'stickhandle' ? 1 - STICKHANDLE_HOLD * this.puckHold : 1
      blendRide(out, r, a.clip, this.time(a), !!a.meta.loop, Math.min(1, this.weight(a) * k), a.meta.grip !== 'R')
    }
    return out.kR > 0.001 ? out : null
  }

  /** Weight of active clips that own the torso and arms (upper / full body; a base hold is arms only and does not). */
  armsWeight(): number {
    let w = 0
    for (const a of this.active) if (a.meta.mask !== 'lower' && a.meta.mask !== 'arms') w = Math.max(w, this.weight(a))
    return w
  }

  stopWeight(): number {
    let brake = 0
    for (const a of this.active) if (a.name === 'hockey_stop') brake = Math.max(brake, this.weight(a))
    return brake
  }

  /** How much of the skating hold survives the action clips above it. */
  skatingHold(): number {
    let base = 0
    for (const a of this.active) {
      if (a.meta.base) base = Math.max(base, this.weight(a))
      else if (a.meta.mask !== 'lower' && a.name !== 'hockey_stop') base *= 1 - this.weight(a)
    }
    return base
  }

  /** How strongly each hand must be locked onto the shaft now (stick-hands clips). */
  gripWeights(): { L: number; R: number } {
    let L = 0
    let R = 0
    for (const a of this.active) {
      if (a.meta.mask === 'lower' || a.meta.bodyOnly) continue
      const w = this.weight(a)
      if (a.meta.hands !== 'stick') {
        // a clip with its own hands (a celebration, a fall, fists) over the base hold: the hold's grip gives way as it
        // comes in, the way ride() does. It did not, and both hands were hauled back onto the stick through his chest.
        const free = 1 - Math.min(1, w)
        L *= free
        R *= free
        continue
      }
      R = Math.max(R, w)
      if (a.meta.grip !== 'R') L = Math.max(L, w)
    }
    return { L, R }
  }
}

/** Does a clip with mask `top` cover every bone of a clip with mask `under`? */
function covers(top: ClipMask, under: ClipMask): boolean {
  return top === 'full' || top === under
}

function overlaps(a: ClipMask, b: ClipMask): boolean {
  if (a === 'full' || b === 'full') return true
  return a === b
}
