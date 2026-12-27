import { describe, expect, it } from 'vitest'
import { buildOf } from './build'

describe('body sizes', () => {
  it('draws a tall man taller and a heavy one broader, within bounds', () => {
    expect(buildOf('a', { heightCm: 193, weightKg: 98 }).tall).toBeGreaterThan(1.03)
    expect(buildOf('a', { heightCm: 185, weightKg: 100 }).wide).toBeGreaterThan(1.04)
    expect(buildOf('a', { heightCm: 185, weightKg: 80 }).wide).toBeLessThan(0.96)
    const giant = buildOf('a', { heightCm: 216, weightKg: 145 }), small = buildOf('a', { heightCm: 145, weightKg: 32 })
    expect(giant).toEqual({ tall: 1.12, wide: 1.1 })
    expect(small.tall).toBe(0.88)
    expect(small.wide).toBeGreaterThanOrEqual(0.9)
  })
  it('gives every height in the league its own: 5 ft 8 to 6 ft 9, in proportion', () => {
    for (const cm of [173, 178, 185, 193, 201, 206]) expect(buildOf('a', { heightCm: cm, weightKg: 90 }).tall).toBeCloseTo(cm / 185.5, 6)
  })
  it('gives a man without numbers a size of his own, and ten men ten sizes', () => {
    expect(buildOf('p1')).toEqual(buildOf('p1'))
    const all = Array.from({ length: 200 }, (_, i) => buildOf(`gen-${i}`)), mean = (k: 'tall' | 'wide'): number => all.reduce((s, b) => s + b[k], 0) / all.length
    expect(new Set(all.map((b) => b.tall.toFixed(3))).size).toBeGreaterThan(50)
    expect(mean('tall')).toBeCloseTo(1, 1)
    expect(Math.abs(mean('wide') - 1)).toBeLessThan(0.02)
    expect(all.filter((b) => b.tall > 1.02).length).toBeGreaterThan(15)
    expect(all.filter((b) => b.wide < 0.98).length).toBeGreaterThan(15)
  })
})
