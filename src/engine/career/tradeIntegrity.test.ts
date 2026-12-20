/**
 * Two trading-audit gaps (2026-12-20):
 *  - proposeTrade took a package naming pieces that had already moved and
 *    queued it, failing days later with "the pieces had moved". It now answers
 *    at once.
 *  - acceptTrade (an incoming offer or a club's counter, accepted from the
 *    offers list) skipped the follow-up every proposed deal runs: the partner's
 *    memory and trust, the habit book, the fans and the room.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player } from '@domain'
import { playerValue } from '@engine/league/trades'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
function fresh(seed: number): { career: Career; c: any } {
  const data = generateLeague({ seed })
  const career = new Career(data, seed, data.league.teams[3]!)
  return { career, c: career as any }
}

describe('trade integrity', () => {
  it('a proposal naming a piece that has moved is answered at once, not queued', () => {
    const { career, c } = fresh(2041)
    const [a, b] = c.data.league.teams.filter((t: any) => t !== c.userTeamId)
    const theirs: Player = c.resolve(c.data.teams.get(a).roster[0])
    const mine: Player = c.resolve(c.userTeam.roster[0])
    // Their man moved to a third club after the desk was drawn up.
    c.data.teams.get(a).roster = c.data.teams.get(a).roster.filter((id: string) => id !== theirs.id)
    c.data.teams.get(b).roster.push(theirs.id)
    const pending = c.pendingTrades?.length ?? 0
    const r = career.proposeTrade({ partnerTeamId: a, givePlayerIds: [mine.id], givePickIds: [], receivePlayerIds: [theirs.id], receivePickIds: [] })
    expect(r.verdict).toBe('reject')
    expect(r.message).toContain(theirs.name)
    expect(c.pendingTrades?.length ?? 0).toBe(pending)
    // Ours too: a man we no longer hold.
    const gone: Player = c.resolve(c.userTeam.roster[1])
    c.userTeam.roster = c.userTeam.roster.filter((id: string) => id !== gone.id)
    c.data.teams.get(b).roster.push(gone.id)
    const r2 = career.proposeTrade({ partnerTeamId: a, givePlayerIds: [gone.id], givePickIds: [], receivePlayerIds: [c.data.teams.get(a).roster[0]], receivePickIds: [] })
    expect(r2.verdict).toBe('reject')
    expect(r2.message).toContain('not yours')
    // A pick we do not own.
    const notOurs = c.picks.find((pk: any) => pk.ownerTeamId === b)
    const r3 = career.proposeTrade({ partnerTeamId: a, givePlayerIds: [], givePickIds: [c.pickId(notOurs)], receivePlayerIds: [c.data.teams.get(a).roster[0]], receivePickIds: [] })
    expect(r3.verdict).toBe('reject')
    expect(r3.message).toMatch(/pick/)
  })

  it('accepting an offer runs the same follow-up as a proposed deal', () => {
    const { career, c } = fresh(2042)
    // Shop our players until a club bids.
    const mine = (c.userTeam.roster as string[]).map((id) => c.resolve(id))
      .filter((p: Player) => !p.contract.noTradeClause && p.position !== 'G')
      .sort((x: Player, y: Player) => playerValue(y) - playerValue(x))
    let offer: any = null
    for (const p of mine.slice(0, 10)) {
      career.shopPlayer(p.id as string, { immediate: true, discreet: true })
      offer = c.tradeOffers.find((o: any) => !c.userTradeBlockReason(o.userReceivesPlayerIds, o.userGivesPlayerIds, o.partnerTeamId))
      if (offer) break
    }
    expect(offer, 'no club bid for any of ten players').toBeTruthy()
    const partner = offer.partnerTeamId as string
    const dealsBefore = (c.cq.deals[partner] ?? []).length
    const tradesBefore = c.liveHabit().trades
    expect(career.acceptTrade(offer.offerId).ok).toBe(true)
    expect((c.cq.deals[partner] ?? []).length).toBe(dealsBefore + 1)
    expect(c.liveHabit().trades).toBe(tradesBefore + 1)
    // Their own price is never remembered as a fleecing.
    const last = c.cq.deals[partner].at(-1)
    expect(last.margin).toBeLessThanOrEqual(0)
  }, 120_000)
})
