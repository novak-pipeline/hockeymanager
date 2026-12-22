import { describe, expect, it } from 'vitest'
import { readCeiling, readError, developmentSpread, sharedMisread, typicalCeilingGap, READ_ERROR_FLOOR } from './ceilingRead'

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

describe('realistic reads (docs/SCOUTING-REALISM-DESIGN.md)', () => {
  const miss = (eyes: readonly string[] | number, id: string): number =>
    Math.abs(readCeiling({ truth: 70, knowledge: 100, accuracy: 0.9, playerId: id, age: 18, eyes }).mid - 70)
  const avgMiss = (eyesFor: (id: string) => readonly string[] | number): number => ids.reduce((s, id) => s + miss(eyesFor(id), id), 0) / ids.length

  it('one scout watching forever is one opinion: different eyes shrink the miss, repeat looks do not', () => {
    const one = avgMiss(() => ['scout-a'])
    const three = avgMiss(() => ['scout-a', 'scout-b', 'scout-c'])
    expect(three).toBeLessThan(one * 0.85)
    expect(readError(100, 0.9, 1)).toBeGreaterThan(readError(100, 0.9, 3))
    // A kid only one man has seen never reads strong, however well that man knows him.
    expect(readCeiling({ truth: 70, knowledge: 100, accuracy: 1, playerId: 'k', age: 18, eyes: ['scout-a'] }).confidence).not.toBe('strong')
    expect(readCeiling({ truth: 70, knowledge: 100, accuracy: 0.9, playerId: 'k', age: 18, eyes: ['scout-a', 'scout-b', 'scout-c'] }).confidence).toBe('strong')
  })

  it('a scout reads the same kid the same way every time (his lens is fixed)', () => {
    const a = readCeiling({ truth: 70, knowledge: 60, accuracy: 0.7, playerId: 'kid', age: 18, eyes: ['scout-a'] })
    const b = readCeiling({ truth: 70, knowledge: 60, accuracy: 0.7, playerId: 'kid', age: 18, eyes: ['scout-a'] })
    expect(a.mid).toBe(b.mid)
  })

  it('the shared blind spot runs both ways, fades with age, and no scouting removes it', () => {
    const kids = ids.map((id) => ({ id, age: 18, position: 'C' }))
    const blinds = kids.map((k) => sharedMisread(k))
    expect(blinds.filter((b) => b >= 5).length).toBeGreaterThan(ids.length * 0.08)
    expect(blinds.filter((b) => b <= -5).length).toBeGreaterThan(ids.length * 0.08)
    expect(Math.abs(sharedMisread({ id: 'x', age: 18, position: 'C' }))).toBeGreaterThanOrEqual(Math.abs(sharedMisread({ id: 'x', age: 22, position: 'C' })))
    expect(sharedMisread({ id: 'x', age: 27, position: 'C' })).toBe(0)
    // A full room of sharp eyes still carries it: strong reads that are a star wrong happen.
    const reads = ids.map((id, i) => readCeiling({ truth: 72, knowledge: 100, accuracy: 0.95, playerId: id, age: 18, blind: blinds[i]!, eyes: ['a', 'b', 'c'] }))
    expect(reads.every((r) => r.confidence === 'strong')).toBe(true)
    expect(reads.filter((r) => Math.abs(r.mid - 72) >= 7).length).toBeGreaterThan(ids.length * 0.08)
  })

  it('a big frame flatters and a raw late developer reads low, to everyone', () => {
    expect(sharedMisread({ id: 'x', age: 18, position: 'D', heightCm: 198 })).toBeGreaterThan(sharedMisread({ id: 'x', age: 18, position: 'D', heightCm: 180 }))
    expect(sharedMisread({ id: 'x', age: 18, position: 'C', devPace: 2 })).toBeLessThan(sharedMisread({ id: 'x', age: 18, position: 'C', devPace: -1 }))
  })

  it('the range still holds the truth about four times in five once the blind spot is in the read', () => {
    const inside = ids.filter((id) => {
      const r = readCeiling({ truth: 70, knowledge: 90, accuracy: 0.7, playerId: id, age: 18, blind: sharedMisread({ id, age: 18, position: 'C' }), eyes: ['a', 'b'] })
      return r.lo <= 70 && 70 <= r.hi
    }).length
    expect(inside / ids.length).toBeGreaterThan(0.85)
  })
})

describe('a thin file leans toward what a kid like him usually becomes', () => {
  it('a loud first look is "could be", not "is", and a well-seen kid reads closer to what the eyes say', () => {
    const base = { truth: 86, current: 50, playerId: 'loud', age: 18, position: 'C' }
    const thin = readCeiling({ ...base, knowledge: 20, accuracy: 0.6, eyes: ['a'] })
    const thick = readCeiling({ ...base, knowledge: 100, accuracy: 0.9, eyes: ['a', 'b', 'c'] })
    const typical = 50 + typicalCeilingGap(18, 'C')
    expect(thin.mid).toBeLessThan(thick.mid)
    expect(thin.mid).toBeGreaterThan(typical - 1)
    expect(Math.abs(thick.mid - 86)).toBeLessThan(Math.abs(thin.mid - 86))
  })
  it('a grown man is read straight', () => {
    const a = readCeiling({ truth: 80, current: 76, knowledge: 30, accuracy: 0.5, playerId: 'vet', age: 27, position: 'C' })
    const b = readCeiling({ truth: 80, current: 76, knowledge: 30, accuracy: 0.5, playerId: 'vet', age: 27 })
    expect(a.mid).toBe(b.mid)
  })
})
