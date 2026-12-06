/**
 * The stick rides in the hands (owner models; athlete.ts rideGrips).
 *
 * A baked clip was authored as one rigid assembly: chest → arms → hands → stick.
 * Played back, its stick lives in ROOT space while its arms hang off a torso the
 * skating legs carry higher, lower and at another lean than the clip's own, so
 * the hands came off the shaft and a live solver pulled them back on, differently
 * from one frame to the next (the arm flicker, and a hold that never looked like
 * the one the pack's artist posed).
 *
 * Here the relation is taken from the clip itself, once per clip: where the
 * stick sits in the TOP hand's frame and where the LOW hand sits in the stick's
 * frame, per sample, on the clip's own skeleton. At run time the stick is put in
 * the top hand as the clip held it (the arms are the clip's, off the real
 * chest), and the low hand rides the stick. Whatever then moves the blade (the
 * puck, the ice, a deke) turns the stick about the top hand and the arms follow
 * by plain two-bone maths from the clip's own elbows: no search, nothing to flip.
 */
import * as THREE from 'three'
import type { BakedClip } from './gltfAthlete'
import { CLIP_FPS } from './gltfAthlete'
import type { BoneName } from './athlete'

/** Per sample, 7 floats: position (3) then rotation (4, xyzw). */
export interface ClipRide {
  /** The stick bone (its origin is the blade's heel, +Y up the shaft) in the top hand's frame. */
  stickInTop: Float32Array
  /** The low hand's bone (its origin is the wrist) in the stick's frame. */
  lowInStick: Float32Array
  /** The stick heel's height on the clip's own level body (ft): near 0 = the clip keeps its blade on the ice. */
  heelY: Float32Array
  /** The chest's rotation on the clip's own skeleton (root space), 4 floats per sample: the torso the hold was posed on. */
  chest: Float32Array
}

/** The arm chain from the root to a hand, authored (left-shot) space: the top hand is the RIGHT hand. */
const CHAIN_R: BoneName[] = ['hips', 'spine', 'chest', 'shoulder_R', 'upperarm_R', 'forearm_R', 'hand_R']
const CHAIN_L: BoneName[] = ['hips', 'spine', 'chest', 'shoulder_L', 'upperarm_L', 'forearm_L', 'hand_L']
const CHEST: BoneName[] = ['hips', 'spine', 'chest']

const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _o = new THREE.Vector3()
const _lq = new THREE.Quaternion()
const _hp = new THREE.Vector3()
const _hq = new THREE.Quaternion()
const _sp = new THREE.Vector3()
const _sq = new THREE.Quaternion()
const _iq = new THREE.Quaternion()

/** A hand's pose on the clip's own skeleton at sample `i` (root space). */
function handAt(clip: BakedClip, chain: BoneName[], off: Record<BoneName, [number, number, number]>, i: number, outP: THREE.Vector3, outQ: THREE.Quaternion): void {
  _p.set(0, 0, 0)
  _q.identity()
  for (const b of chain) {
    const pos = b === 'hips' ? clip.pos.hips : undefined
    if (pos) _o.set(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!)
    else _o.set(off[b][0], off[b][1], off[b][2])
    _p.add(_o.applyQuaternion(_q))
    const rot = clip.rot[b]
    if (rot) _q.multiply(_lq.set(rot[i * 4]!, rot[i * 4 + 1]!, rot[i * 4 + 2]!, rot[i * 4 + 3]!))
  }
  outP.copy(_p)
  outQ.copy(_q)
}

const cache = new WeakMap<BakedClip, ClipRide | null>()

/**
 * The clip's own hand-to-stick relations (null when it does not move a stick or
 * the arms). `off` = the rig's rest offsets (every rig of one template shares them).
 */
export function clipRide(clip: BakedClip, off: Record<BoneName, [number, number, number]>): ClipRide | null {
  const hit = cache.get(clip)
  if (hit !== undefined) return hit
  const sPos = clip.pos.stick
  const sRot = clip.rot.stick
  let ride: ClipRide | null = null
  if (sPos && sRot && clip.rot.upperarm_R && clip.rot.forearm_R) {
    const n = clip.samples
    ride = { stickInTop: new Float32Array(n * 7), lowInStick: new Float32Array(n * 7), heelY: new Float32Array(n), chest: new Float32Array(n * 4) }
    for (let i = 0; i < n; i++) {
      handAt(clip, CHEST, off, i, _hp, _hq)
      ride.chest.set([_hq.x, _hq.y, _hq.z, _hq.w], i * 4)
      _sp.set(sPos[i * 3]!, sPos[i * 3 + 1]!, sPos[i * 3 + 2]!)
      _sq.set(sRot[i * 4]!, sRot[i * 4 + 1]!, sRot[i * 4 + 2]!, sRot[i * 4 + 3]!)
      ride.heelY[i] = _sp.y
      // stick in the top hand: H⁻¹ · S
      handAt(clip, CHAIN_R, off, i, _hp, _hq)
      _iq.copy(_hq).invert()
      _o.copy(_sp).sub(_hp).applyQuaternion(_iq)
      _lq.copy(_iq).multiply(_sq)
      ride.stickInTop.set([_o.x, _o.y, _o.z, _lq.x, _lq.y, _lq.z, _lq.w], i * 7)
      // low hand in the stick: S⁻¹ · H
      handAt(clip, CHAIN_L, off, i, _hp, _hq)
      _iq.copy(_sq).invert()
      _o.copy(_hp).sub(_sp).applyQuaternion(_iq)
      _lq.copy(_iq).multiply(_hq)
      ride.lowInStick.set([_o.x, _o.y, _o.z, _lq.x, _lq.y, _lq.z, _lq.w], i * 7)
    }
  }
  cache.set(clip, ride)
  return ride
}

/** One clip's relations at a time, or a blend of several (ActionLayer.ride). */
export interface RideSample {
  /** Stick in the top hand's frame. */
  sp: THREE.Vector3
  sq: THREE.Quaternion
  /** Low hand in the stick's frame. */
  lp: THREE.Vector3
  lq: THREE.Quaternion
  /** The clip's own heel height (ft). */
  heelY: number
  /** The chest the clips posed their arms on (root space, on their own skeleton). */
  cq: THREE.Quaternion
  /** 0..1: how much of the top / low hand the clips own (0 = no clip holds that hand on the stick). */
  kR: number
  kL: number
}

export function newRideSample(): RideSample {
  return { sp: new THREE.Vector3(), sq: new THREE.Quaternion(), lp: new THREE.Vector3(), lq: new THREE.Quaternion(), heelY: 0, cq: new THREE.Quaternion(), kR: 0, kL: 0 }
}

const _a = new THREE.Quaternion()
const _b = new THREE.Quaternion()

function at7(arr: Float32Array, i0: number, i1: number, a: number, outP: THREE.Vector3, outQ: THREE.Quaternion): void {
  const o0 = i0 * 7
  const o1 = i1 * 7
  outP.set(arr[o0]! + (arr[o1]! - arr[o0]!) * a, arr[o0 + 1]! + (arr[o1 + 1]! - arr[o0 + 1]!) * a, arr[o0 + 2]! + (arr[o1 + 2]! - arr[o0 + 2]!) * a)
  _a.set(arr[o0 + 3]!, arr[o0 + 4]!, arr[o0 + 5]!, arr[o0 + 6]!)
  _b.set(arr[o1 + 3]!, arr[o1 + 4]!, arr[o1 + 5]!, arr[o1 + 6]!)
  outQ.copy(_a).slerp(_b, a)
}

const _tp = new THREE.Vector3()
const _tq = new THREE.Quaternion()
const _cq = new THREE.Quaternion()

/**
 * Blend one clip's relations at time `t` into `out` the way the layer blends its
 * bones: the first clip sets them, each later one is slerped over what is there
 * by its weight. `low` = the clip holds the low hand on the stick too.
 */
export function blendRide(out: RideSample, ride: ClipRide, clip: BakedClip, t: number, loop: boolean, w: number, low: boolean): void {
  if (w <= 0) return
  const last = clip.samples - 1
  let x = t * CLIP_FPS
  if (last <= 0) x = 0
  else if (loop) {
    x %= last
    if (x < 0) x += last
  } else x = Math.min(last, Math.max(0, x))
  const i0 = Math.floor(x)
  const i1 = last <= 0 ? 0 : loop ? (i0 + 1) % last : Math.min(last, i0 + 1)
  const a = x - i0
  const hy = ride.heelY[i0]! + (ride.heelY[i1]! - ride.heelY[i0]!) * a
  _a.fromArray(ride.chest, i0 * 4)
  _b.fromArray(ride.chest, i1 * 4)
  _cq.copy(_a).slerp(_b, a)
  at7(ride.stickInTop, i0, i1, a, _tp, _tq)
  if (out.kR <= 0) {
    out.sp.copy(_tp)
    out.sq.copy(_tq)
    out.heelY = hy
    out.cq.copy(_cq)
  } else {
    out.sp.lerp(_tp, w)
    out.sq.slerp(_tq, w)
    out.heelY += (hy - out.heelY) * w
    out.cq.slerp(_cq, w)
  }
  out.kR = 1 - (1 - out.kR) * (1 - w)
  if (!low) {
    // a one-handed clip over a two-handed hold: the low hand is the clip's own, off the stick
    out.kL *= 1 - w
    return
  }
  at7(ride.lowInStick, i0, i1, a, _tp, _tq)
  if (out.kL <= 0) {
    out.lp.copy(_tp)
    out.lq.copy(_tq)
  } else {
    out.lp.lerp(_tp, w)
    out.lq.slerp(_tq, w)
  }
  out.kL = 1 - (1 - out.kL) * (1 - w)
}
