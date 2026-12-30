import { describe, expect, it } from 'vitest'
import { newRush, RUSH, stepRush, type RushInput } from './carrierRush'

const FREE: RushInput = { can: true, speedFt: 20, laterFt: 20, bend: 0, frontFt: 40, wallFt: 60 }
const run = (i: Partial<RushInput>, s = newRush(), secs = 1): number => {
  let w = 0
  for (let k = 0; k < secs * 60; k++) w = stepRush(s, { ...FREE, ...i }, 1 / 60)
  return w
}

describe('the man with the puck and ice in front of him', () => {
  it('digs at speed with nobody in front of him', () => {
    expect(run({})).toBeGreaterThan(0.95)
  })
  it('skates as anybody when he is slow, a man or the boards are in front of him, or the puck is not his to keep', () => {
    expect(run({ speedFt: 12, laterFt: 12 })).toBe(0)
    expect(run({ frontFt: 8 })).toBe(0)
    expect(run({ wallFt: 9 })).toBe(0)
    expect(run({ can: false })).toBe(0)
  })
  it('rides when the sim is about to slow him, before it does', () => {
    const s = newRush()
    run({}, s)
    expect(run({ laterFt: 20 - RUSH.losesFt[0] }, s)).toBeLessThan(0.05)
  })
  it('rides into a hard turn: a rush goes ahead', () => {
    expect(run({ bend: 0.1 })).toBeGreaterThan(0.95)
    expect(run({ bend: RUSH.bend[0] })).toBe(0)
  })
  it('does not come and go with a man who hangs about the edge of his way', () => {
    const s = newRush()
    let was = false, turns = 0
    for (let k = 0; k < 300; k++) {
      stepRush(s, { ...FREE, frontFt: 13 + 0.6 * Math.sin(k / 5) }, 1 / 60)
      if (s.on !== was) turns++
      was = s.on
    }
    expect(turns).toBeLessThanOrEqual(1)
  })
  it('comes on and goes off without a jump', () => {
    const s = newRush()
    let was = 0
    for (let k = 0; k < 120; k++) {
      const w = stepRush(s, { ...FREE, can: k < 60 }, 1 / 60)
      expect(Math.abs(w - was)).toBeLessThan(0.08)
      was = w
    }
  })
})
