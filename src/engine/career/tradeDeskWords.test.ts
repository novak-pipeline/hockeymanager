/**
 * Owner rule 2026-10-31: "i dont want percentages in the suggestion from
 * assistant gm". Nothing the trade desk prints — the market verdict, the AGM's
 * read, the partner's book, the projected answer, a value driver, the GM's
 * spoken reply — may carry a '%'.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import type { TradeDraftView } from './views'

describe('the trade desk speaks in words, not percentages', () => {
  it('no draft line, AGM read, driver or reply contains "%"', () => {
    const data = generateLeague({ seed: 616 })
    const userId = data.league.teams[0]!
    const c = new Career(data, 616, userId)
    const tv = c.getTrades()
    const mine = [...tv.myPlayers].filter((p) => !p.noTradeClause && (p.assetClass ?? 'nhl') === 'nhl')
      .sort((a, b) => (b.tradeValue ?? 0) - (a.tradeValue ?? 0))
    const lines: string[] = []
    let rejects = 0
    const collect = (d: TradeDraftView): void => {
      lines.push(d.marketLine, d.agmLine, d.partnerLine, d.lensLine ?? '', d.callsLine ?? '', d.headline ?? '', d.marketNote ?? '')
      // A deal they'd reject is never headlined favourably.
      if (d.partnerVerdict === 'reject' || d.partnerVerdict === 'blocked') {
        rejects++
        expect(['wellShort', 'short']).toContain(d.deskVerdict)
        expect(d.headline ?? '').not.toMatch(/fair|favour|overpay|paying/i)
      }
      for (const a of [...d.give, ...d.receive]) {
        for (const dr of [...a.drivers, ...(a.partnerDrivers ?? [])]) lines.push(dr.label)
      }
    }
    let n = 0
    for (const partner of tv.partners.slice(0, 6)) {
      const theirs = [...partner.players].filter((p) => !p.noTradeClause && (p.assetClass ?? 'nhl') === 'nhl')
        .sort((a, b) => (b.tradeValue ?? 0) - (a.tradeValue ?? 0))
      const packages = [
        { give: [mine[0]!.playerId], recv: [theirs[theirs.length - 1]!.playerId] },
        { give: [mine[mine.length - 1]!.playerId], recv: [theirs[0]!.playerId] },
        { give: [mine[5]!.playerId, mine[8]!.playerId, mine[10]!.playerId], recv: [theirs[1]!.playerId] },
        { give: [mine[3]!.playerId], recv: [theirs[3]!.playerId] },
      ]
      for (const pk of packages) {
        const proposal = { partnerTeamId: partner.teamId, givePlayerIds: pk.give, givePickIds: tv.myPicks.slice(0, 1).map((p) => p.id), receivePlayerIds: pk.recv, receivePickIds: [] }
        const d = c.evaluateTradeDraft(proposal)
        collect(d)
        // The AGM's misread is stable for the week: re-asking never re-rolls it.
        const again = c.evaluateTradeDraft(proposal)
        expect(again.deskVerdict).toBe(d.deskVerdict)
        expect(again.headline).toBe(d.headline)
        lines.push(c.assessTrade(proposal).line)
        n++
      }
    }
    expect(n).toBeGreaterThan(10)
    expect(rejects).toBeGreaterThan(0)
    for (const l of lines) expect(l, l).not.toMatch(/%/)
  })
})
