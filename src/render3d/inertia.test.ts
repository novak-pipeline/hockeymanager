import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { decaySpring, Inertializer, INERTIA, quatToVec, vecToQuat } from './inertia'

const DT = 1 / 60

describe('inertia', () => {
  it('decays an offset to nothing in ~5 half-lives without overshooting far', () => {
    const x = [1], v = [0]
    let min = 1
    for (let i = 0; i < Math.ceil((INERTIA.halflife * 6) / DT); i++) { decaySpring(x, v, INERTIA.halflife, DT); min = Math.min(min, x[0]!) }
    expect(Math.abs(x[0]!)).toBeLessThan(0.05)
    expect(min).toBeGreaterThan(-0.02)
  })

  it('round-trips a rotation through its rotation vector', () => {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0.3, 1, -0.2).normalize(), 1.2)
    const v = [0, 0, 0]
    quatToVec(q, v)
    expect(Math.hypot(v[0]!, v[1]!, v[2]!)).toBeCloseTo(1.2, 5)
    expect(vecToQuat(v, 0, new THREE.Quaternion()).angleTo(q)).toBeLessThan(1e-5)
  })

  it('a pose that switches in one frame comes out continuous, then lands on the new pose', () => {
    const bone = new THREE.Bone()
    const B = { hand_R: bone } as Record<string, THREE.Bone>
    const inert = new Inertializer(['hand_R'], [])
    const rig = {}
    const out: number[] = []
    const ax = new THREE.Vector3(0, 0, 1)
    for (let i = 0; i < 120; i++) {
      // the input turns slowly, then jumps 1 rad at frame 20 (a clip switch) and goes on turning
      const a = i * 0.01 + (i >= 20 ? 1 : 0)
      bone.quaternion.setFromAxisAngle(ax, a)
      inert.step(rig, B, i >= 20 ? 'clip' : 'hold', DT, 'p', i * DT)
      out.push(2 * Math.atan2(bone.quaternion.z, bone.quaternion.w))
    }
    // no jump at the switch: the frame step stays near the input's own 0.01
    expect(Math.abs(out[20]! - out[19]!)).toBeLessThan(0.03)
    // and 1.6 s later it is on the new input
    expect(out[119]!).toBeCloseTo(1.19 + 1, 2)
  })

  it('a new man on the rig starts over (no transition across players)', () => {
    const bone = new THREE.Bone()
    const B = { hand_R: bone } as Record<string, THREE.Bone>
    const inert = new Inertializer(['hand_R'], [])
    const rig = {}
    bone.quaternion.set(0, 0, 0, 1)
    inert.step(rig, B, 'a', DT, 'p1', 0)
    inert.step(rig, B, 'a', DT, 'p1', DT)
    bone.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 1)
    inert.step(rig, B, 'b', DT, 'p2', 2 * DT)
    expect(inert.activeOn(rig)).toBe(false)
  })
})
