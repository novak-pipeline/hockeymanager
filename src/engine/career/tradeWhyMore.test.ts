/**
 * The desk says WHY a club wants more than the market (trading audit
 * 2026-12-20): a fair offer on market numbers is short on the partner's book,
 * and the AGM now says why in words, from the book's own terms. Never a number.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { clubRoleOf, playerValue } from '@engine/league/trades'
import { agmWhyMorePool } from '@engine/league/tradeRead'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
describe('the AGM says why they want more than market', () => {
  it('names their man when they rate him above market, and two-for-one when we send pieces', () => {
    const data = generateLeague({ seed: 2031 })
    const career = new Career(data, 2031, data.league.teams[4]!)
    const c = career as any
    const mine = (c.userTeam.roster as string[]).map((id) => c.resolve(id))
      .filter((p: any) => !p.contract.noTradeClause && playerValue(p) > 2)
      .sort((a: any, b: any) => playerValue(b) - playerValue(a))
    let keepSeen = 0
    let twoSeen = 0
    let lines = 0
    for (const tid of data.league.teams) {
      if (tid === c.userTeamId) continue
      const team = c.data.teams.get(tid)
      const star = (team.roster as string[]).map((id) => c.resolve(id))
        .filter((p: any) => !p.contract.noTradeClause && ['key', 'core'].includes(clubRoleOf(p, team, c.data.players)))
        .sort((a: any, b: any) => playerValue(b) - playerValue(a))[0]
      if (!star) continue
      // Two of ours whose market values add up to about his.
      const target = playerValue(star)
      const a = mine.find((p: any) => playerValue(p) <= target * 0.6)
      const b = a && mine.find((p: any) => p !== a && playerValue(p) <= target - playerValue(a) + 2)
      if (!a || !b) continue
      const draft = career.evaluateTradeDraft({ partnerTeamId: tid as string, givePlayerIds: [a.id, b.id], givePickIds: [], receivePlayerIds: [star.id], receivePickIds: [] })
      if (!draft.whyLine) continue
      lines++
      expect(draft.whyLine).not.toMatch(/\d/)
      expect(draft.whyLine).not.toMatch(/%/)
      if (draft.whyLine.includes(star.name)) keepSeen++
      if (/Two pieces|throw-in to them/.test(draft.whyLine)) twoSeen++
      // The line is there only when their book is short.
      expect(draft.partnerGiveTotal!).toBeLessThan(draft.partnerReceiveTotal!)
    }
    expect(lines).toBeGreaterThan(3)
    expect(keepSeen).toBeGreaterThan(0)
    expect(twoSeen).toBeGreaterThan(0)
  }, 120_000)

  it('the pool has no numbers and none of the banned tells', () => {
    for (const t of agmWhyMorePool()) {
      expect(t).not.toMatch(/\d|%/)
      expect(t).not.toMatch(/crucial|pivotal|testament|navigate|underscore|it's not just/i)
    }
  })
})
