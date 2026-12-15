import { describe, expect, it } from 'vitest'
import { dekeOffset } from './dekeMove'

describe('dekeMove', () => {
  it('each move takes the puck well off its carry spot mid-move and settles back by the end', () => {
    for (const k of ['forehandBackhand', 'toeDrag', 'shoulderFake', 'wide']) {
      let far = 0
      for (let i = 0; i <= 40; i++) { const o = dekeOffset(k, i / 40); far = Math.max(far, Math.hypot(o.dx, o.dz)) }
      expect(far).toBeGreaterThan(0.6)
      const a = dekeOffset(k, 0), z = dekeOffset(k, 1)
      expect(Math.hypot(a.dx, a.dz)).toBeLessThan(0.01)
      expect(Math.hypot(z.dx, z.dz)).toBeLessThan(0.01)
    }
  })
  it('forehand-backhand ends up on the backhand side; wide goes out to the forehand', () => {
    expect(dekeOffset('forehandBackhand', 0.65).dx).toBeLessThan(-1)
    expect(dekeOffset('wide', 0.45).dx).toBeGreaterThan(1.5)
  })
})
