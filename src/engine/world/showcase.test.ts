/**
 * The U18 events nudge the draft board; they never remake a prospect.
 */
import { describe, expect, it } from 'vitest'
import type { IntlEventRecord, IntlPlayerLine } from '@domain'
import { U18_EVENT_RANGE, U18_STOCK_RANGE, combineU18Stock, u18LineGrade, u18StockFromRecord } from './showcase'

const line = (id: string, pos: string, gp: number, g: number, a: number, sv?: number, sa?: number): IntlPlayerLine =>
  ({ playerId: id, name: id, nation: 'Sweden', position: pos, gp, g, a, ...(sa !== undefined ? { sv: sv ?? 0, sa } : {}) })

function record(kind: IntlEventRecord['kind'], lines: IntlPlayerLine[], mvp?: string): IntlEventRecord {
  const byPts = [...lines].filter((l) => l.position !== 'G' && l.g + l.a > 0).sort((a, b) => (b.g + b.a) - (a.g + a.a))
  return {
    kind, year: 2025, name: 'U18', gold: 'Sweden', silver: 'Canada', bronze: 'Finland', standings: ['Sweden', 'Canada', 'Finland', 'Czechia'],
    finalScore: '3–2', finalLine: 'Sweden 3–2 Canada', mvp: mvp ? lines.find((l) => l.playerId === mvp)! : null,
    topScorer: byPts[0] ?? null, bestGoalie: null, allStars: byPts.slice(0, 2), leaders: byPts.slice(0, 10),
    rosters: [['Sweden', lines.map((l) => l.playerId)]], lines,
  }
}

describe('U18 draft stock', () => {
  it('grades a tournament inside the per-event range', () => {
    const none = { mvp: false, allStar: false, leader: false }
    expect(u18LineGrade(line('a', 'C', 7, 6, 6), none)).toBe(3)
    expect(u18LineGrade(line('b', 'W', 7, 2, 3), none)).toBe(1)
    expect(u18LineGrade(line('c', 'D', 6, 0, 0), none)).toBe(-1)
    expect(u18LineGrade(line('d', 'C', 2, 5, 5), none)).toBe(0) // two games is no sample
    expect(u18LineGrade(line('g', 'G', 5, 0, 0, 140, 150), none)).toBe(2)
    expect(u18LineGrade(line('h', 'G', 5, 0, 0, 120, 150), none)).toBe(-1)
    expect(u18LineGrade(line('m', 'C', 7, 9, 9), { mvp: true, allStar: true, leader: true })).toBe(U18_EVENT_RANGE.max)
  })

  it('the Summer U18 Cup counts for less than the U18 Worlds', () => {
    const ls = [line('a', 'C', 7, 6, 6), line('b', 'W', 7, 1, 1), line('c', 'D', 7, 0, 0)]
    const spring = u18StockFromRecord(record('u18Worlds', ls, 'a'))
    const summer = u18StockFromRecord(record('u18Summer', ls, 'a'))
    expect(spring.get('a')).toBe(5)
    expect(summer.get('a')).toBe(3)
    expect(spring.get('c')).toBe(-1)
    // Not a U18 event → no bump at all.
    expect(u18StockFromRecord(record('worldJuniors', ls, 'a')).size).toBe(0)
  })

  it('is bounded across events, and far below what production or the World Juniors can do', () => {
    expect(combineU18Stock([5, 3, 5])).toBe(U18_STOCK_RANGE.max)
    expect(combineU18Stock([-1, -0.6, -1])).toBe(U18_STOCK_RANGE.min)
    // Every possible line on every possible U18 record stays inside the range.
    let lo = Infinity; let hi = -Infinity
    for (const gp of [3, 5, 7]) for (const pts of [0, 1, 3, 6, 10, 14]) {
      for (const kind of ['u18Worlds', 'u18Summer'] as const) {
        const l = line('x', 'C', gp, Math.floor(pts / 2), pts - Math.floor(pts / 2))
        for (const mvp of [true, false]) {
          const b = u18StockFromRecord(record(kind, [l], mvp ? 'x' : undefined)).get('x') ?? 0
          lo = Math.min(lo, b); hi = Math.max(hi, b)
        }
      }
    }
    expect(lo).toBeGreaterThanOrEqual(U18_EVENT_RANGE.min)
    expect(hi).toBeLessThanOrEqual(U18_EVENT_RANGE.max)
    // The ceiling of all U18 stock together: under a World Juniors MVP (+8) and
    // a fifth of the production term's range (−16…+32).
    expect(U18_STOCK_RANGE.max).toBeLessThan(8)
    expect(U18_STOCK_RANGE.max - U18_STOCK_RANGE.min).toBeLessThanOrEqual((32 + 16) / 5)
  })
})
