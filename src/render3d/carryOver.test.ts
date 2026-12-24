import { Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { CarryOver } from './carryOver'

const DT = 1 / 60
const Z = new Vector3(0, 0, 1)

describe('a trunk carried through a change of pose', () => {
  it('goes on at its own speed when the pose jumps, then ends on the new pose with nothing left over', () => {
    const c = new CarryOver(), shown: number[] = []
    const want = (i: number): number => (i < 30 ? i * DT : 0.5 + 0.3) // rising at 1 ft/s, then a new pose 0.3 ft away
    for (let i = 0; i < 120; i++) { const p = new Vector3(want(i), 0, 0); c.at(p, i === 30, DT); shown.push(p.x) }
    const acc = shown.map((_, i) => (i > 1 ? Math.abs(shown[i]! - 2 * shown[i - 1]! + shown[i - 2]!) / DT / DT : 0))
    expect(Math.max(...acc)).toBeLessThan(70) // the plain jump is 0.3 * 3600 = 1080 ft/s2
    expect(shown[119]).toBeCloseTo(0.8, 4)
  })
  it('turns the short way and leaves a pose alone that never changed', () => {
    const c = new CarryOver()
    let last = 0
    for (let i = 0; i < 120; i++) {
      const a = i < 20 ? 3 : 3.4, q = new Quaternion().setFromAxisAngle(Z, a)
      if (i % 2) q.set(-q.x, -q.y, -q.z, -q.w)
      c.turn(q, i === 20, DT)
      last = 2 * Math.atan2(Math.abs(q.z), q.w * Math.sign(q.z))
      if (i < 20) expect(last).toBeCloseTo(3, 5)
      else expect(last).toBeGreaterThan(2.99)
    }
    expect(last).toBeCloseTo(3.4, 3)
  })
})
