import { Bone } from 'three'
import { expect, it } from 'vitest'
import { LiveBlend, transitionShare } from './liveBlend'

it.each([30, 60, 120])('hands a changing grip to the fall over 150 ms at %i Hz', hz => {
  const blend = new LiveBlend()
  const bones = { hips: new Bone(), forearm_L: new Bone() }
  const dt = 1 / hz
  blend.step(bones, 'a', 'play', 'carry', 0, dt)
  blend.step(bones, 'a', 'play', 'relaxed', dt, dt)
  for (let i = 1; i <= Math.ceil(hz * 0.15); i++) {
    bones.hips.position.y = 1
    bones.forearm_L.rotation.x = 1
    blend.step(bones, 'a', 'play', 'free', (i + 1) * dt, dt, true, true)
    if (i === 1) expect(bones.hips.position.y).toBeLessThan(0.15)
    expect(bones.forearm_L.rotation.x).toBeCloseTo(bones.hips.position.y)
  }
  expect(bones.hips.position.y).toBeCloseTo(1)
})

it.each([30, 60, 120])('finishes a handover on time at %i Hz', hz => {
  let x = 0
  for (let i = 0; i < hz / 5; i++) {
    x += (1 - x) * transitionShare(i / hz, 1 / hz, 0.2)
    if (i + 1 === hz / 10) expect(x).toBeCloseTo(0.5)
  }
  expect(x).toBeCloseTo(1)
})

it('starts another grip change at the drawn pose and drops history on a new player or seek', () => {
  const blend = new LiveBlend()
  const bones = { hips: new Bone(), hand_L: new Bone(), stick: new Bone(), stick_blade: new Bone() }
  const step = (frame: number, id: string, grip: string, x: number) => {
    bones.hips.position.y = x
    bones.stick.position.z = x
    bones.hand_L.rotation.x = x
    blend.step(bones, id, frame ? 'play' : 'arriving', grip, frame / 60, 1 / 60)
    return bones.hips.position.y
  }
  step(0, 'a', 'ready', 0)
  expect(step(1, 'a', 'ready', 1)).toBeLessThan(0.03)
  expect(step(2, 'a', 'receive', 1)).toBeLessThan(0.1)
  expect(bones.hand_L.rotation.x).toBeLessThan(0.1)
  expect(bones.stick.position.z).toBeCloseTo(bones.stick_blade.position.z)
  expect(step(3, 'b', 'carry', 1)).toBe(1)
  expect(step(30, 'b', 'ready', 0)).toBe(0)
})

it.each([30, 60, 120])('keeps grip-only changes out of the legs at %i Hz', hz => {
  const blend = new LiveBlend()
  const bones = { hips: new Bone(), thigh_L: new Bone(), hand_L: new Bone() }
  const dt = 1 / hz
  blend.step(bones, 'a', 'play', 'ready', 0, dt)
  bones.thigh_L.rotation.x = 0.45
  bones.hand_L.rotation.x = 1
  blend.step(bones, 'a', 'play', 'receive', dt, dt)
  expect(bones.thigh_L.rotation.x).toBeCloseTo(0.45)
  expect(bones.hand_L.rotation.x).toBeLessThan(1)
  for (let i = 2; i < hz; i++) {
    bones.hand_L.rotation.x = 1
    blend.step(bones, 'a', 'play', 'receive', i * dt, dt)
  }
  expect(bones.hand_L.rotation.x).toBeCloseTo(1)
})
