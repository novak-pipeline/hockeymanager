import { describe, expect, it } from 'vitest'
import { eyesOn, type Eyes } from './eyes'

const see = (x: number, z: number): [number, number, number] => [x, -3, z]
const round = (at: readonly number[]): number => Math.atan2(at[0]!, at[2]!)

describe("a goalie's eyes", () => {
  for (const dt of [1 / 60, 1 / 25, 1 / 120]) it(`a puck that is suddenly elsewhere: his head goes round to it, not in one picture (${(dt * 1000).toFixed(0)} ms)`, () => {
    let e: Eyes | undefined = eyesOn(undefined, { x: -30, y: 0, z: 60 }, see(-30, 60), 0).eyes, was = round(see(-30, 60)), most = 0
    for (let t = 0; t < 1; t += dt) {
      const r = eyesOn(e, { x: 40, y: 0, z: 50 }, see(40, 50), dt)
      e = r.eyes; most = Math.max(most, Math.abs(round(r.at) - was) / dt); was = round(r.at)
    }
    expect(was).toBeCloseTo(round(see(40, 50)), 6)
    // (rad/s: a quick turn of the head)
    expect(most).toBeLessThan(6)
  })
  it('from a puck at his pads to one in a hand across the rink: what he looks at moves little in the first picture', () => {
    const near: [number, number, number] = [0.5, 0, 2.5], r = eyesOn(eyesOn(undefined, { x: -85, y: 0, z: -2 }, near, 0).eyes, { x: -69, y: 4, z: -22 }, [4, 4, 27], 1 / 60)
    expect(Math.hypot(r.at[0] - near[0], r.at[1] - near[1], r.at[2] - near[2])).toBeLessThan(0.8)
  })
  it('a pause half way round keeps his head where it is', () => {
    let r = eyesOn(eyesOn(undefined, { x: -30, y: 0, z: 60 }, see(-30, 60), 0).eyes, { x: 40, y: 0, z: 50 }, see(40, 50), 1 / 60)
    for (let i = 0; i < 8; i++) r = eyesOn(r.eyes, { x: 40, y: 0, z: 50 }, see(40, 50), 1 / 60)
    const half = round(r.at), held = eyesOn(r.eyes, { x: 40, y: 0, z: 50 }, see(40, 50), 0)
    expect(half).toBeLessThan(round(see(40, 50)) - 0.1)
    expect(round(held.at)).toBeCloseTo(half, 9)
  })
  it('a puck going wide past his mask: his head comes after it as fast as a neck turns, and gets there', () => {
    let e = eyesOn(undefined, { x: 2, y: 1, z: 30 }, see(2, 30), 0).eyes, was = e.at.yaw, most = 0
    for (let i = 1; i < 120; i++) {
      const z = Math.max(-10, 30 - (i * 130) / 120), r = eyesOn(e, { x: 2, y: 1, z }, see(2, z), 1 / 120), y = round(r.at)
      most = Math.max(most, Math.abs(Math.atan2(Math.sin(y - was), Math.cos(y - was))) * 120); was = y; e = r.eyes
    }
    expect(most).toBeLessThan(8.01)
    expect(was).toBeCloseTo(Math.atan2(2, -10), 2)
  })
  it('the hardest shot is followed as it is, and so is one after the clock is moved', () => {
    let e = eyesOn(undefined, { x: 0, y: 0, z: 60 }, see(0, 60), 0).eyes
    for (let z = 60; z > 5; z -= 150 / 60) { const r = eyesOn(e, { x: 1, y: 0, z }, see(1, z), 1 / 60); e = r.eyes; expect(r.at).toEqual(see(1, z)) }
    expect(eyesOn(e, { x: 80, y: 0, z: 90 }, see(80, 90), 0).at).toEqual(see(80, 90))
  })
})
