import { describe, expect, it } from 'vitest'
import { CHEST, squareChest, squareOff } from './goalieChest'

const moved = (...at: [number, number, number]): number[] => { const p = new Float32Array(at); squareOff(p, 0); return [...p] }

describe('the block under a goalie\'s sweater', () => {
  it('leaves the middle of his chest and his collar where they were across, so crest and collar stay true', () => {
    expect(moved(0.2, 4.2, 0.5)[0]).toBeCloseTo(0.2, 5)
    expect(moved(0.25, 5.45, 0.1)).toEqual([...new Float32Array([0.25, 5.45, 0.1])])
  })
  it('is broader at the flanks, the same on both sides, and leaves his forearms alone', () => {
    const l = moved(0.85, 4.0, 0.2), r = moved(-0.85, 4.0, 0.2)
    expect(l[0]! - 0.85).toBeCloseTo(CHEST.flank, 2)
    expect([-r[0]!, r[1], r[2]]).toEqual(l)
    expect(moved(2.1, 5.1, 0)).toEqual([...new Float32Array([2.1, 5.1, 0])])
  })
  it('turns the light with the cloth and touches only the points it is told to', () => {
    const p = new Float32Array([0.6, 4.2, 0.45, 0.6, 4.2, 0.45]), n = new Float32Array([0.6, 0, 0.8, 0.6, 0, 0.8])
    squareChest(p, n, 0, 2, (i) => i === 0)
    expect(Math.hypot(n[0]!, n[1]!, n[2]!)).toBeCloseTo(1, 4)
    expect(n[0]! * 0.6 + n[2]! * 0.8).toBeGreaterThan(0.7) // (still looking outward)
    expect([...n.slice(3)]).toEqual([...new Float32Array([0.6, 0, 0.8])])
    expect([...p.slice(3)]).toEqual([...new Float32Array([0.6, 4.2, 0.45])])
  })
})
