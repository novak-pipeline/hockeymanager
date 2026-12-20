/**
 * The GM's offer sheet on a good young RFA of a cap-tight AI club
 * (docs/CONTRACTS-AUDIT.md, What's left #3). Until 2026-12-20 an owner short of
 * room simply could not match the GM's sheet, while between AI clubs the owner
 * sent a depth contract down to make the room. Same rule now for both.
 */
import { describe, expect, it } from 'vitest'
import type { Player, PlayerId, Team } from '@domain'
import { generateLeague } from '@data/generate'
import { askTerms, capHitFor, capUsedFor } from '@engine/league/contracts'
import { ratedOverall } from '@engine/ratings/composites'
import { Career } from './career'

interface Internals {
  data: { teams: Map<unknown, Team>; players: Map<PlayerId, Player>; league: { teams: unknown[] } }
  year: number
  news: Array<{ headline: string; body: string }>
  resolveOneOfferSheet(sheet: { playerId: string; ownerTeamId: string; salary: number; years: number }): void
}

describe("an AI owner clears room to match the GM's offer sheet", () => {
  it('a good young man on a fair sheet is matched, and a depth contract goes down to pay for it', () => {
    let tried = 0
    let matched = 0
    for (const seed of [51, 52, 53]) {
      const data = generateLeague({ seed })
      const userId = data.league.teams[0]!
      const career = new Career(data, seed, userId)
      career.startAtOffseason()
      const c = career as unknown as Internals
      for (const tid of c.data.league.teams.slice(1, 12)) {
        const owner = c.data.teams.get(tid)!
        if (!owner.affiliateId) continue
        const men = owner.roster.map((id) => c.data.players.get(id)!).filter((p) => p.position !== 'G')
        const keep = men.sort((a, b) => ratedOverall(b) - ratedOverall(a))[0]!
        if (ratedOverall(keep) < 76) continue
        keep.age = 22
        keep.stats = []
        keep.contract = { ...keep.contract, yearsRemaining: 0 }
        const salary = askTerms(keep, c.year).salary
        // Half a million short of fitting the sheet on next season's books.
        const used = capUsedFor(owner, c.data.players, c.year)
        owner.finances.salaryCap = used - capHitFor(keep, c.year) + salary - 500_000
        tried++
        c.resolveOneOfferSheet({ playerId: keep.id as string, ownerTeamId: tid as string, salary, years: 5 })
        if (!owner.roster.includes(keep.id)) continue
        matched++
        // The match fits, and the news names the man sent down.
        expect(capUsedFor(owner, c.data.players, c.year)).toBeLessThanOrEqual(owner.finances.salaryCap)
        expect(c.news.some((n) => n.headline.includes(`match your offer sheet for ${keep.name}`) && /down to the farm/.test(n.body))).toBe(true)
      }
    }
    expect(tried).toBeGreaterThanOrEqual(4)
    // The owner matches most of the time (the odds of a fit club), never 0.
    expect(matched).toBeGreaterThanOrEqual(Math.ceil(tried * 0.5))
  })
})
