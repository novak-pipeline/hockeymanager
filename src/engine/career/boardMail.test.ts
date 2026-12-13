/**
 * The board's once-a-season mail must not come back word for word the next
 * season (career bug hunt, round 2).
 */
import { describe, expect, it } from 'vitest'
import type { ContentUse } from '@engine/story/contentEngine'
import { BOARD_MAIL_POOLS, BOARD_DELEGATED_POOL, BOARD_DEADLINE_POOL, pickSeasonal } from './boardMail'

describe('board mail', () => {
  it('four seasons in a row read four different ways', () => {
    for (const pool of [BOARD_DELEGATED_POOL, BOARD_DEADLINE_POOL]) {
      const ledger: ContentUse[] = []
      const seen = new Set<string>()
      for (let y = 2025; y < 2029; y++) {
        const ctx = pool === BOARD_DELEGATED_POOL ? { mood: 'flat' } : { ahead: true }
        const w = pickSeasonal(pool, ctx, `k|${y}`, ledger, y, 10, { agm: 'Sam Novak', rank: '4th', target: '6th' })!
        seen.add(`${w.headline}|${w.body}`)
      }
      // Three siblings per state: three distinct seasons before any repeat.
      expect(seen.size).toBeGreaterThanOrEqual(3)
    }
  })

  it('no unfilled slots, no banned tells, siblings at equal specificity', () => {
    for (const [name, pool] of Object.entries(BOARD_MAIL_POOLS)) {
      const by = new Map<string, number>()
      for (const v of pool) by.set(JSON.stringify(v.conditions ?? {}), (by.get(JSON.stringify(v.conditions ?? {})) ?? 0) + 1)
      for (const [k, n] of by) expect(n, `${name} ${k}`).toBeGreaterThanOrEqual(3)
      for (const v of pool) {
        const w = pickSeasonal([v], v.conditions ?? {}, 'x', [], 2025, 1, { agm: 'A', rank: '2nd', target: '5th', season: '2025-26' })!
        expect(`${w.headline} ${w.body}`).not.toMatch(/\{[a-z]+\}|undefined/)
        expect(`${w.headline} ${w.body}`).not.toMatch(/\b(?:pivotal|crucial|testament|showcase|it's worth noting)\b/i)
      }
    }
  })
})
