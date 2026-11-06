import { describe, expect, it } from 'vitest'
import { medianDrive, retireePlan, type RetireeFacts } from './retireeJobs'
import { Rng } from '@engine/shared/rng'

function man(over: Partial<RetireeFacts> = {}): RetireeFacts {
  return {
    playerId: 'p1', name: 'Sam Test', position: 'C', age: 37,
    personality: { ambition: 14, professionalism: 14, loyalty: 12, temperament: 12, determination: 14 },
    hockeySense: 60, careerGames: 700, careerPoints: 300, clubs: 2, captainYears: 0,
    ...over,
  }
}

describe('what a retired man wants', () => {
  it('gives the same answer every time', () => {
    const a = retireePlan(man(), 12)
    expect(retireePlan(man(), 12)).toEqual(a)
  })

  it('lets a man with no drive walk away, and says so', () => {
    const p = retireePlan(man({ personality: { ambition: 5, professionalism: 6, loyalty: 10, temperament: 10, determination: 6 } }), 12)
    expect(p.track).toBe('out')
    expect(p.roles).toEqual([])
    expect(p.wants).toBe('Done with the game')
    expect(p.reason.length).toBeGreaterThan(10)
  })

  it('reads a 1,300-game career as a man who has had enough sooner than a short one', () => {
    const drive = { ambition: 12, professionalism: 12, loyalty: 10, temperament: 10, determination: 12 }
    expect(retireePlan(man({ personality: drive, careerGames: 500, leadership: 60 }), 12).track).not.toBe('out')
    expect(retireePlan(man({ personality: drive, careerGames: 1350, leadership: 60 }), 12).track).toBe('out')
  })

  it('makes a captain a coach, and only a real leader a head coach', () => {
    const cap = retireePlan(man({ captainYears: 4, leadership: 80, careerGames: 900 }), 12)
    expect(cap.track).toBe('coach')
    expect(cap.roles).toContain('headCoach')
    expect(cap.reason).toMatch(/4 seasons|captain/i)
    const plain = retireePlan(man({ leadership: 62, careerGames: 300, personality: { ambition: 10, professionalism: 16, loyalty: 10, temperament: 16, determination: 14 } }), 12)
    expect(plain.roles).not.toContain('headCoach')
  })

  it('sends the quiet journeyman to the scouting staff', () => {
    const p = retireePlan(man({
      clubs: 6, hockeySense: 80, leadership: 55,
      personality: { ambition: 4, professionalism: 15, loyalty: 10, temperament: 8, determination: 16 },
    }), 10)
    expect(p.track).toBe('scout')
    expect(p.roles).toEqual(['scout'])
  })

  it('tells a man who barely played that nobody is calling', () => {
    const p = retireePlan(man({ careerGames: 40, captainYears: 3, leadership: 90 }), 5)
    expect(p.track).toBe('out')
    expect(p.wants).toBe('Out of the game')
    expect(p.reason.length).toBeGreaterThan(10)
  })

  it('splits a generated and a hot mod population into all four answers', () => {
    for (const lo of [1, 10]) {
      const rng = new Rng(4242)
      const t = (): number => lo + Math.floor(rng.next() * (21 - lo))
      const pop = Array.from({ length: 800 }, (_, i) => man({
        playerId: `p${i}`,
        personality: { ambition: t(), professionalism: t(), loyalty: t(), temperament: t(), determination: t() },
        leadership: 30 + Math.floor(rng.next() * 60),
        hockeySense: 35 + Math.floor(rng.next() * 55),
        careerGames: 150 + Math.floor(rng.next() * 1200),
        clubs: 1 + Math.floor(rng.next() * 6),
        captainYears: rng.next() < 0.1 ? 3 : 0,
      }))
      const base = medianDrive(pop.map((m) => m.personality))
      const counts: Record<string, number> = {}
      for (const m of pop) {
        const p = retireePlan(m, base)
        counts[p.track] = (counts[p.track] ?? 0) + 1
        expect(`${p.wants} ${p.reason}`).not.toMatch(/[{}]|undefined/)
      }
      expect(counts['out']! / 800).toBeGreaterThan(0.3)
      expect(counts['out']! / 800).toBeLessThan(0.7)
      for (const k of ['coach', 'scout', 'frontOffice']) expect(counts[k] ?? 0).toBeGreaterThan(20)
    }
  })
})
