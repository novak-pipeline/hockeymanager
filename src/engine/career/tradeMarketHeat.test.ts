/**
 * Market temperature (EXCELLENCE gap 8) is the real bid engine, not a meter.
 *
 * The desk tells the GM how many clubs would bid for each man in a deal. For
 * one of his own players that must be exactly what a shopping round returns
 * today: the same clubs, best package first, and the four best phone in.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { assetValueTier, playerValue } from '@engine/league/trades'
import type { MarketHeatView } from './views'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
describe('trade market temperature', () => {
  it('"shop him and N clubs bid" is what shopping him returns', () => {
    const data = generateLeague({ seed: 2029 })
    const career = new Career(data, 2029, data.league.teams[2]!)
    const c = career as any
    const partner = data.league.teams.find((t) => t !== c.userTeamId)!
    const theirs = c.data.teams.get(partner).roster[0] as string
    const mine = (c.userTeam.roster as string[])
      .map((id) => c.resolve(id))
      .filter((p: any) => !p.contract.noTradeClause && p.position !== 'G')
      .sort((a: any, b: any) => playerValue(b) - playerValue(a))
      .slice(0, 6)
    let bidders = 0
    for (const p of mine) {
      const draft = career.evaluateTradeDraft({ partnerTeamId: partner as string, givePlayerIds: [p.id], givePickIds: [], receivePlayerIds: [theirs], receivePickIds: [] })
      const heat = draft.marketHeat?.find((h: MarketHeatView) => h.playerId === (p.id as string) && h.side === 'yours')
      expect(heat, `no market read for ${p.name}`).toBeDefined()
      expect(draft.marketHeat?.some((h: MarketHeatView) => h.playerId === theirs && h.side === 'theirs')).toBe(true)
      const r = career.shopPlayer(p.id as string, { immediate: true, discreet: true })
      const offers = c.tradeOffers.filter((o: any) => o.userGivesPlayerIds.length === 1 && (o.userGivesPlayerIds[0] as string) === (p.id as string))
      expect(offers.length).toBe(Math.min(4, heat!.clubs))
      expect(offers.map((o: any) => c.data.teams.get(o.partnerTeamId).abbreviation)).toEqual(heat!.names.slice(0, offers.length))
      expect(r.count).toBe(offers.length)
      // Heat is the bidder count, except a man the tiers call Fringe or Depth
      // never reads HOT next to that tier (Max 2026-12-20).
      const small = assetValueTier(playerValue(p)).tier <= 1
      const byCount = heat!.clubs >= 6 ? 'hot' : heat!.clubs >= 3 ? 'warm' : heat!.clubs >= 1 ? 'quiet' : 'cold'
      expect(heat!.heat).toBe(small && byCount === 'hot' ? 'warm' : byCount)
      if (small) expect(heat!.heat).not.toBe('hot')
      bidders += heat!.clubs
      for (const o of offers) c.rejectTrade(o.offerId)
    }
    // Not a vacuous pass: someone wanted somebody.
    expect(bidders).toBeGreaterThan(0)
  }, 120_000)
})
