import { describe, expect, it } from 'vitest'
import { buildOf } from './build'

describe('body sizes', () => {
  it('draws a tall man taller and a heavy one broader, within bounds', () => {
    expect(buildOf('a', { heightCm: 193, weightKg: 98 }).tall).toBeGreaterThan(1.03)
    expect(buildOf('a', { heightCm: 185, weightKg: 100 }).wide).toBeGreaterThan(1.04)
    expect(buildOf('a', { heightCm: 185, weightKg: 80 }).wide).toBeLessThan(0.96)
    const giant = buildOf('a', { heightCm: 206, weightKg: 130 }), small = buildOf('a', { heightCm: 165, weightKg: 62 })
    expect(giant).toEqual({ tall: 1.06, wide: 1.08 })
    expect(small.tall).toBe(0.94)
    expect(small.wide).toBeGreaterThanOrEqual(0.92)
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
