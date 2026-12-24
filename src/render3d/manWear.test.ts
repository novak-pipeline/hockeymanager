import { describe, expect, it } from 'vitest'
import { MAN_WEAR, ManWear, sweatAt } from './manWear'

const run = (w: ManWear, from: number, s: number, brake: number, speed: number, hips: number): { boots: number; clothes: number } => {
  let out = { boots: 0, clothes: 0 }
  for (let t = from; t <= from + s; t += 1 / 60) out = { ...w.step('a', w.frame(t), brake, speed, hips) }
  return out
}

describe('snow and sweat', () => {
  it('packs snow on his boots in a hard stop, and it melts', () => {
    const w = new ManWear(), glide = run(w, 0, 1, 0, 20, 3), stop = run(w, 1, 0.6, 1, 20, 3)
    expect(glide.boots).toBeCloseTo(MAN_WEAR.least, 2)
    expect(stop.boots).toBeGreaterThan(0.6)
    expect(stop.clothes).toBe(0)
    expect(run(w, 1.6, MAN_WEAR.boots * 3, 0, 20, 3).boots).toBeLessThan(0.3)
  })
  it('whitens his clothes only when he has been down, and forgets it over a jump', () => {
    const w = new ManWear()
    expect(run(w, 0, 1, 0, 5, 0.8).clothes).toBeGreaterThan(0.5)
    expect(run(w, 500, 0.1, 0, 5, 3).clothes).toBe(0)
  })
  it('has him wetter late in a period, and later in the game', () => {
    expect(sweatAt(1, 0)).toBeLessThan(0.15)
    expect(sweatAt(1, 1000)).toBeGreaterThan(sweatAt(1, 300))
    expect(sweatAt(3, 1100)).toBeGreaterThan(sweatAt(1, 1100))
    expect(sweatAt(9, 5000)).toBeLessThanOrEqual(1)
  })
})
