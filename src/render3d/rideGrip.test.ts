import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { BONE_NAMES, type BoneName } from './athlete'
import type { BakedClip } from './gltfAthlete'
import { blendRide, clipRide, newRideSample } from './rideGrip'

/** A two-sample clip on a toy skeleton: every bone 1 ft below its parent, the arms bent, a stick out front. */
function toyClip(): { clip: BakedClip; off: Record<BoneName, [number, number, number]> } {
  const off = {} as Record<BoneName, [number, number, number]>
  for (const b of BONE_NAMES) off[b] = [0, -1, 0]
  off.hips = [0, 3, 0]
  off.spine = [0, 0.5, 0]
  off.chest = [0, 0.8, 0]
  off.shoulder_R = [-0.6, 0.6, 0]
  off.shoulder_L = [0.6, 0.6, 0]
  const q = (x: number, y: number, z: number): number[] => {
    const e = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z))
    return [e.x, e.y, e.z, e.w]
  }
  const rot: BakedClip['rot'] = {}
  const two = (a: number[], b: number[]): Float32Array => new Float32Array([...a, ...b])
  for (const b of BONE_NAMES) rot[b] = two(q(0, 0, 0), q(0, 0, 0))
  rot.spine = two(q(0.3, 0, 0), q(0.4, 0.1, 0))
  rot.upperarm_R = two(q(-0.6, 0, 0.2), q(-0.8, 0.1, 0.3))
  rot.forearm_R = two(q(-0.9, 0, 0), q(-0.7, 0, 0))
  rot.hand_R = two(q(0, 0.4, 0), q(0.1, 0.5, 0))
  rot.upperarm_L = two(q(-0.5, 0, -0.2), q(-0.6, 0, -0.3))
  rot.forearm_L = two(q(-0.4, 0, 0), q(-0.5, 0, 0))
  rot.stick = two(q(0.7, 0.3, 0.1), q(0.8, 0.2, 0.1))
  const clip: BakedClip = {
    name: 'toy',
    samples: 2,
    duration: 1 / 30,
    rot,
    pos: { stick: new Float32Array([0.8, 0.02, 2.4, 0.9, 0.3, 2.2]), hips: new Float32Array([0, 2.9, 0, 0, 2.8, 0.1]) },
  }
  return { clip, off }
}

/** A bone's pose on the clip's own skeleton (the same walk rideGrip does). */
function fk(clip: BakedClip, off: Record<BoneName, [number, number, number]>, chain: BoneName[], i: number): { p: THREE.Vector3; q: THREE.Quaternion } {
  const p = new THREE.Vector3()
  const q = new THREE.Quaternion()
  for (const b of chain) {
    const pos = b === 'hips' ? clip.pos.hips : undefined
    const o = pos ? new THREE.Vector3(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!) : new THREE.Vector3(...off[b])
    p.add(o.applyQuaternion(q))
    const r = clip.rot[b]
    if (r) q.multiply(new THREE.Quaternion(r[i * 4]!, r[i * 4 + 1]!, r[i * 4 + 2]!, r[i * 4 + 3]!))
  }
  return { p, q }
}

describe('the stick rides in the hands (rideGrip.ts)', () => {
  it('a clip without a stick track has no ride', () => {
    const { clip, off } = toyClip()
    const rot = { ...clip.rot }
    delete rot.stick
    const bare: BakedClip = { ...clip, pos: {}, rot }
    expect(clipRide(bare, off)).toBeNull()
  })

  it('puts the stick back where the clip had it when it is placed from the top hand', () => {
    const { clip, off } = toyClip()
    const ride = clipRide(clip, off)!
    for (const i of [0, 1]) {
      const hand = fk(clip, off, ['hips', 'spine', 'chest', 'shoulder_R', 'upperarm_R', 'forearm_R', 'hand_R'], i)
      const sp = new THREE.Vector3().fromArray(ride.stickInTop, i * 7).applyQuaternion(hand.q).add(hand.p)
      const sq = hand.q.clone().multiply(new THREE.Quaternion().fromArray(ride.stickInTop, i * 7 + 3))
      expect(sp.distanceTo(new THREE.Vector3().fromArray(clip.pos.stick!, i * 3))).toBeLessThan(1e-5)
      // (the relations are stored as 32-bit floats: an angle read back through acos near 1 is good to about 5e-4 rad)
      expect(sq.angleTo(new THREE.Quaternion().fromArray(clip.rot.stick!, i * 4))).toBeLessThan(2e-3)
      // ... and the low hand back where the clip had it when it is placed from that stick
      const low = fk(clip, off, ['hips', 'spine', 'chest', 'shoulder_L', 'upperarm_L', 'forearm_L', 'hand_L'], i)
      const lp = new THREE.Vector3().fromArray(ride.lowInStick, i * 7).applyQuaternion(sq).add(sp)
      expect(lp.distanceTo(low.p)).toBeLessThan(1e-5)
      expect(ride.heelY[i]).toBeCloseTo(clip.pos.stick![i * 3 + 1]!, 6)
    }
  })

  it('blends like the layer blends bones: the first clip sets it, a later one covers it by its weight', () => {
    const { clip, off } = toyClip()
    const ride = clipRide(clip, off)!
    const out = newRideSample()
    blendRide(out, ride, clip, 0, false, 1, true)
    expect(out.kR).toBeCloseTo(1)
    expect(out.kL).toBeCloseTo(1)
    const first = out.sp.clone()
    // the end pose at half weight over it: half way between the two
    blendRide(out, ride, clip, clip.duration, false, 0.5, true)
    const a = new THREE.Vector3().fromArray(ride.stickInTop, 0)
    const b = new THREE.Vector3().fromArray(ride.stickInTop, 7)
    expect(out.sp.distanceTo(a.clone().lerp(b, 0.5))).toBeLessThan(1e-6)
    expect(first.distanceTo(a)).toBeLessThan(1e-6)
    expect(out.kR).toBeCloseTo(1)
  })

  it('a one-handed clip over a hold takes the low hand off the stick by its weight', () => {
    const { clip, off } = toyClip()
    const ride = clipRide(clip, off)!
    const out = newRideSample()
    blendRide(out, ride, clip, 0, false, 1, true)
    blendRide(out, ride, clip, 0, false, 0.75, false)
    expect(out.kR).toBeCloseTo(1)
    expect(out.kL).toBeCloseTo(0.25)
  })
})
