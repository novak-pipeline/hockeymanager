import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
describe('shopping a player (owner, 2026-11-05: an AHL club made the offer)', () => {
  it('only ever brings offers from clubs in the league', () => {
    let offers = 0
    for (const seed of [71, 72, 73]) {
      const data = generateLeague({ seed })
      const c: any = new Career(data, seed, data.league.teams[0]!)
      const league = new Set(c.data.league.teams.map(String))
      const men = c.userTeam.roster.slice(0, 8)
      for (const id of men) {
        const p = c.data.players.get(id)
        p.contract.noTradeClause = false
        c.shopPlayer(id as string)
      }
      for (const o of c.tradeOffers) {
        offers++
        expect(league.has(String(o.partnerTeamId))).toBe(true)
      }
    }
    expect(offers).toBeGreaterThan(0)
  })
})
