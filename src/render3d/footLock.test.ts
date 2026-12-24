import { describe, expect, it } from 'vitest'
import { Euler, MeshBasicMaterial, Quaternion, Vector3 } from 'three'
import { AthleteRig } from './athlete'
import { oneHot } from './gripState'
import { skaterPose } from './pose'
import { FootLock, followSpring, skateContact } from './footLock'

it('levels a planted runner without straightening the edge or replacing a free foot', () => {
  const clip = new Quaternion().setFromEuler(new Euler(0.65, 0.8, 0.3, 'YXZ'))
  const forward = (q: Quaternion) => new Vector3(0, 0, 1).applyQuaternion(q)
  const planted = clip.clone()
  skateContact(planted, 0, 1)
  expect(forward(planted).y).toBeCloseTo(0)
  expect(forward(planted).z).toBeCloseTo(Math.cos(0.8))
  expect(new Euler().setFromQuaternion(planted, 'YXZ').z).toBeCloseTo(0.3)
  const free = clip.clone()
  skateContact(free, 0, 0)
  expect(free.angleTo(clip)).toBeCloseTo(0)
  skateContact(free, 0.7, 1)
  expect(forward(free).y).toBeLessThan(0)
  expect(forward(free).y).toBeGreaterThan(forward(clip).y)
})

describe('footLock hips spring', () => {
  it('rounds a V-shaped bob (no one-frame velocity flip) and keeps most of a slow move', () => {
    const DT = 1 / 60
    // the owner stride's hips: down 0.4 ft over 0.25 s, then straight back up (a V)
    const v = (t: number) => 3 - 0.4 * (t < 0.25 ? t / 0.25 : Math.max(0, 1 - (t - 0.25) / 0.25))
    const s: [number, number] = [3, 0]
    const out: number[] = []
    for (let i = 0; i < 60; i++) { followSpring(s, v(i * DT), 0.07, DT); out.push(s[0]) }
    let worstIn = 0, worstOut = 0
    for (let i = 2; i < 60; i++) {
      worstIn = Math.max(worstIn, Math.abs(v(i * DT) - 2 * v((i - 1) * DT) + v((i - 2) * DT)))
      worstOut = Math.max(worstOut, Math.abs(out[i]! - 2 * out[i - 1]! + out[i - 2]!))
    }
    expect(worstOut).toBeLessThan(worstIn * 0.5)
    // still dips most of the way
    expect(Math.min(...out)).toBeLessThan(2.8)
  })
})

it('gathers both runners under a glide and turns them together for a stop', () => {
  const rig = new AthleteRig(false, 3, new MeshBasicMaterial())
  const lock = new FootLock()
  rig.coast = 1
  for (const brake of [0, 1]) {
    rig.brake = brake
    for (let i = 0; i < 30; i++) {
      rig.apply(0, i / 3, 0, skaterPose(i / 30, 0.6, 0), { mode: 'carry' }, null, null, 1)
      lock.step(rig, 'test', 1 / 30, false)
    }
    const { foot_L: left, foot_R: right } = rig.bones
    const position = (foot: typeof left) => foot.getWorldPosition(new Vector3())
    if (!brake) expect(Math.abs(position(left).z - position(right).z)).toBeLessThan(0.2)
    for (const foot of [left, right]) {
      expect(Math.abs(position(foot).y - rig.dims.skate)).toBeLessThan(0.1)
      const toe = foot.getWorldDirection(new Vector3())
      expect(brake ? toe.x : toe.z).toBeGreaterThan(0.9)
    }
  }
})

it('loads the hips behind staggered blades during a two-handed stop', () => {
  const rig = new AthleteRig(false, 3, new MeshBasicMaterial())
  const lock = new FootLock()
  rig.brake = rig.coast = 1
  const grip = { w: oneHot('carry') }
  for (let i = 0; i < 30; i++) {
    rig.apply(0, i / 3, 0, skaterPose(i / 30, 0.6, 0), { mode: 'carry' }, null, grip, 1)
    lock.step(rig, 'stop', 1 / 30, false)
  }
  const left = rig.bones.foot_L.getWorldPosition(new Vector3())
  const right = rig.bones.foot_R.getWorldPosition(new Vector3())
  const hips = rig.bones.hips.getWorldPosition(new Vector3())
  expect(right.z - left.z).toBeGreaterThan(1.35)
  expect(right.x - left.x).toBeGreaterThan(0.15)
  expect(hips.y).toBeLessThan(2.1)
  expect((left.z + right.z) / 2 - hips.z).toBeGreaterThan(1)
})

it('steps across in front of the support foot on either bank', () => {
  for (const sign of [-1, 1]) {
    const rig = new AthleteRig(false, 3, new MeshBasicMaterial())
    const lock = new FootLock()
    rig.crossBeat = -1
    for (let i = 0; i < 30; i++) {
      const pose = skaterPose(0, 0.75, sign)
      pose.bodyRoll = sign * 0.76
      rig.apply(0, i / 2, 0, pose, { mode: 'carry' }, null, null, 1)
      lock.step(rig, 'cross', 1 / 30, false)
    }
    const { foot_L: left, foot_R: right } = rig.bones
    const delta = right.getWorldPosition(new Vector3()).sub(left.getWorldPosition(new Vector3()))
    expect(sign * delta.z).toBeGreaterThan(1)
    expect(delta.x).toBeGreaterThan(0.6)
    for (const foot of [left, right]) {
      expect(Math.abs(foot.getWorldPosition(new Vector3()).y - rig.dims.skate)).toBeLessThan(0.1)
    }
  }
})

it.each([30, 60, 120])('keeps a settled runner planted through a slow weight shift at %i Hz', hz => {
  const rig = new AthleteRig(false, 3, new MeshBasicMaterial())
  const lock = new FootLock()
  const dt = 1 / hz
  rig.coast = 1
  function sample(z: number) {
    rig.apply(0, z, 0, skaterPose(0, 0, 0), { mode: 'carry' }, null, null, 1)
    lock.step(rig, 'glide', dt, false)
    return rig.bones.foot_L.getWorldPosition(new Vector3())
  }
  for (let i = 0; i < hz; i++) sample(0)
  const start = sample(0)
  for (let i = 1; i <= hz; i++) sample(0.8 * i * dt)
  const end = sample(0.8)
  expect(Math.abs(end.z - start.z)).toBeLessThan(0.03)
  const release = sample(0.8 + 5 * dt)
  expect(release.distanceTo(end)).toBeLessThan(0.45)
  for (let i = 2; i <= hz; i++) sample(0.8 + 5 * i * dt)
  expect(sample(5.8 + 5 * dt).z - end.z).toBeGreaterThan(5)
})

it.each([-1, 1])('opens the stance again after crossing on bank %i', sign => {
  const rig = new AthleteRig(false, 3, new MeshBasicMaterial())
  const lock = new FootLock()
  let z = 0
  const sample = (beat: number) => {
    rig.crossBeat = beat
    for (let i = 0; i < 24; i++) {
      const pose = skaterPose(0, 0.75, sign)
      pose.bodyRoll = sign * 0.48
      z += 0.5
      rig.apply(0, z, 0, pose, { mode: 'carry' }, null, null, 1)
      lock.step(rig, 'turn', 1 / 30, false)
      expect(rig.root.position.z).toBe(z)
    }
    const at = (bone: typeof rig.bones.foot_L) => bone.getWorldPosition(new Vector3())
    const width = at(rig.bones.thigh_L).distanceTo(at(rig.bones.thigh_R))
    return at(rig.bones.foot_L).sub(at(rig.bones.foot_R)).divideScalar(width)
  }
  const crossing = sample(-1)
  expect(crossing.x).toBeLessThan(0)
  expect(sign * crossing.z).toBeLessThan(-1)
  expect(sample(1).x).toBeGreaterThan(1.5)
})

it('keeps the shin inside the boot through a banked stride, ankle and knee bend unmoved', () => {
  const fold = (rig: AthleteRig, h: 'L' | 'R') => {
    const B = rig.bones
    const shin = B[`foot_${h}`].getWorldPosition(new Vector3()).sub(B[`shin_${h}`].getWorldPosition(new Vector3())).normalize()
    const side = new Vector3().setFromMatrixColumn(B[`foot_${h}`].matrixWorld, 0).normalize()
    return Math.abs(Math.asin(shin.dot(side))) * 180 / Math.PI
  }
  for (const sign of [-1, 1]) {
    const rig = new AthleteRig(false, 3, new MeshBasicMaterial())
    const lock = new FootLock()
    let worst = 0
    for (let i = 0; i < 40; i++) {
      const pose = skaterPose(i / 40, 0.8, sign)
      pose.bodyRoll = sign * 0.5
      rig.apply(0, i / 2, 0, pose, { mode: 'carry' }, null, null, 1)
      lock.step(rig, 'bank', 1 / 60, false)
      const ankle = rig.bones.foot_L.getWorldPosition(new Vector3())
      const hip = rig.bones.thigh_L.getWorldPosition(new Vector3())
      const reach = ankle.distanceTo(hip)
      lock.align(rig, 1 / 60)
      rig.root.updateMatrixWorld(true)
      expect(rig.bones.foot_L.getWorldPosition(new Vector3()).distanceTo(ankle)).toBeLessThan(1e-3)
      expect(rig.bones.thigh_L.getWorldPosition(new Vector3()).distanceTo(ankle)).toBeCloseTo(reach, 3)
      if (i > 10) worst = Math.max(worst, fold(rig, 'L'), fold(rig, 'R'))
    }
    expect(worst).toBeLessThan(15)
  }
})

it("lets an official's legs down to the ice, and leaves his body where it is", () => {
  const low = (legs: boolean): { skate: number; hips: number } => {
    const rig = new AthleteRig(false, 3, new MeshBasicMaterial()), lock = new FootLock()
    for (let i = 0; i < 30; i++) {
      rig.apply(0, 0, 0, skaterPose(0, 0, 0), { mode: 'carry' }, null, null, 1)
      rig.skatingLoad = 0
      rig.root.position.y = 0.12
      lock.step(rig, 'test', 1 / 30, false, false, legs)
    }
    const y = (b: typeof rig.bones.hips): number => b.getWorldPosition(new Vector3()).y
    return { skate: Math.min(y(rig.bones.foot_L), y(rig.bones.foot_R)) - rig.dims.skate, hips: y(rig.bones.hips) }
  }
  const as = low(false), down = low(true)
  expect(as.skate).toBeGreaterThan(0.05)
  expect(down.skate).toBeLessThan(0.02)
  expect(down.hips).toBeCloseTo(as.hips, 3)
})
