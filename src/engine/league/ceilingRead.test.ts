import { describe, expect, it } from 'vitest'
import { readCeiling, readError, developmentSpread, READ_ERROR_FLOOR } from './ceilingRead'

const ids = Array.from({ length: 600 }, (_, i) => `p-${i}`)
const meanMiss = (k: number, acc: number): number =>
  ids.reduce((s, id) => s + Math.abs(readCeiling({ truth: 70, knowledge: k, accuracy: acc, playerId: id, age: 18 }).mid - 70), 0) / ids.length

describe('ceiling read (docs/SCOUTING-ACCURACY.md)', () => {
  it('is never exact: a fully-scouted kid still reads as a range, and some reads miss', () => {
    const reads = ids.map((id) => readCeiling({ truth: 70, knowledge: 100, accuracy: 1, playerId: id, age: 18 }))
    expect(reads.every((r) => r.hi > r.lo)).toBe(true)
    expect(reads.filter((r) => r.mid !== 70).length).toBeGreaterThan(ids.length / 2)
    expect(readError(100, 1)).toBeCloseTo(READ_ERROR_FLOOR, 5)
  })

  it('viewings shrink the miss, and a sharper eye misses less', () => {
    expect(meanMiss(0, 0.5)).toBeGreaterThan(meanMiss(50, 0.5))
    expect(meanMiss(50, 0.5)).toBeGreaterThan(meanMiss(100, 0.5))
    expect(meanMiss(100, 0.5)).toBeGreaterThan(meanMiss(100, 0.95))
  })

  it('is stable for a player (no day-to-day jitter) and differs between players', () => {
    const a = readCeiling({ truth: 72, knowledge: 80, accuracy: 0.7, playerId: 'kid', age: 18 })
    const b = readCeiling({ truth: 72, knowledge: 80, accuracy: 0.7, playerId: 'kid', age: 18 })
    expect(a).toEqual(b)
    const mids = new Set(ids.slice(0, 50).map((id) => readCeiling({ truth: 72, knowledge: 80, accuracy: 0.7, playerId: id, age: 18 }).mid))
    expect(mids.size).toBeGreaterThan(5)
  })

  it('the range narrows with age and with knowledge, and the truth usually sits inside it', () => {
    const width = (age: number, k: number): number => {
      const r = readCeiling({ truth: 70, knowledge: k, accuracy: 0.7, playerId: 'w', age })
      return r.hi - r.lo
    }
    expect(width(18, 100)).toBeGreaterThan(width(24, 100))
    expect(width(18, 10)).toBeGreaterThan(width(18, 100))
    expect(developmentSpread(18)).toBeGreaterThan(developmentSpread(28))
    const inside = ids.filter((id) => {
      const r = readCeiling({ truth: 70, knowledge: 90, accuracy: 0.7, playerId: id, age: 18 })
      return r.lo <= 70 && 70 <= r.hi
    }).length
    expect(inside / ids.length).toBeGreaterThan(0.85)
  })

  it('names the read: a guess when unseen, strong when well seen, proven once he has grown', () => {
    expect(readCeiling({ truth: 70, knowledge: 5, accuracy: 0.5, playerId: 'c', age: 18 }).confidence).toBe('guess')
    expect(readCeiling({ truth: 70, knowledge: 100, accuracy: 0.9, playerId: 'c', age: 18 }).confidence).toBe('strong')
    expect(readCeiling({ truth: 70, knowledge: 100, accuracy: 0.9, playerId: 'c', age: 28 }).confidence).toBe('proven')
  })

  it('never reads a ceiling below what he already is', () => {
    for (const id of ids.slice(0, 100)) {
      const r = readCeiling({ truth: 62, knowledge: 0, accuracy: 0.3, playerId: id, age: 18, current: 60 })
      expect(r.mid).toBeGreaterThanOrEqual(60)
      expect(r.lo).toBeGreaterThanOrEqual(60)
    }
  })
})
