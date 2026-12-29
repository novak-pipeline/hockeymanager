import { describe, expect, it } from 'vitest'
import { PRESS, newPress, stepPress, type PressInput } from './pressStick'

const near: PressInput = { can: true, manFt: 6, x: -2, z: 5, backward: 0 }
const run = (s: ReturnType<typeof newPress>, i: PressInput, secs: number, each?: () => void): void => {
  for (let k = 0; k < secs * 60; k++) { stepPress(s, i, 1 / 60); each?.() }
}

describe('a defender plays the puck with his stick', () => {
  it('goes to a puck on either side of him, and stops short of it', () => {
    for (const x of [-2, 2]) {
      const s = newPress()
      run(s, { ...near, x }, 1)
      expect(s.w[0]).toBeGreaterThan(0.97)
      expect(Math.sign(s.x[0])).toBe(Math.sign(x))
      expect(Math.hypot(x, near.z) - Math.hypot(s.x[0], s.z[0])).toBeCloseTo(PRESS.shortFt, 2)
    }
  })
  it('never snaps: at least 0.15 s from nothing to nine tenths, and back', () => {
    const s = newPress()
    let up = 0, down = 0
    run(s, near, 1, () => { if (s.w[0] < 0.9) up++ })
    run(s, { ...near, can: false }, 1, () => { if (s.w[0] > 0.1) down++ })
    expect(up / 60).toBeGreaterThan(0.15)
    expect(down / 60).toBeGreaterThan(0.15)
    expect(s.w[0]).toBeLessThan(0.03)
  })
  it('leaves it alone when the man is far, the puck is behind him or his own side has it', () => {
    for (const i of [{ ...near, manFt: 14 }, { ...near, x: 1, z: -5 }, { ...near, can: false }]) {
      const s = newPress()
      run(s, i, 1)
      expect(s.w[0]).toBe(0)
    }
  })
  it('does not flicker at the edge of the distance', () => {
    const s = newPress()
    let flips = 0, was = false
    for (let k = 0; k < 240; k++) {
      stepPress(s, { ...near, manFt: 10.8 + Math.sin(k / 5) }, 1 / 60)
      if (s.on !== was) flips++
      was = s.on
    }
    expect(flips).toBeLessThanOrEqual(1)
  })
})
