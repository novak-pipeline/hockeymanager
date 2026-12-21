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
import { agmReadPool } from '@engine/league/tradeRead'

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
        expect(['wellShort', 'short', 'blocked']).toContain(d.deskVerdict) // 'blocked' = a hard no (cap, clause), docs/VALUE.md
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

describe("the assistant GM's read and the projected answer are one opinion (owner report 2026-12-06)", () => {
  it('"Too much, boss" is never printed over a projected no, across every club', () => {
    const data = generateLeague({ seed: 616 })
    const c = new Career(data, 616, data.league.teams[0]!)
    const tv = c.getTrades()
    const mine = [...tv.myPlayers].filter((p) => !p.noTradeClause && (p.assetClass ?? 'nhl') === 'nhl')
      .sort((a, b) => (b.tradeValue ?? 0) - (a.tradeValue ?? 0))
    const firsts = tv.myPicks.filter((p) => p.round === 1).map((p) => p.id)
    const seconds = tv.myPicks.filter((p) => p.round === 2).map((p) => p.id)
    const yes = agmReadPool('accept')
    const seen = { accept: 0, counter: 0, reject: 0, blocked: 0, empty: 0 }
    let bigOffers = 0, bigTaken = 0
    for (const partner of tv.partners) {
      const theirs = [...partner.players].filter((p) => !p.noTradeClause && (p.assetClass ?? 'nhl') === 'nhl')
        .sort((a, b) => (b.tradeValue ?? 0) - (a.tradeValue ?? 0))
      const depth = [mine[mine.length - 1]!.playerId, mine[mine.length - 2]!.playerId]
      for (const target of [theirs[0]!, theirs[3]!, theirs[7]!, theirs[11]!, theirs[theirs.length - 1]!]) {
        const offers = [
          { players: depth, picks: [...firsts.slice(0, 3), ...seconds.slice(0, 1)], big: true }, // the owner's package
          { players: [] as string[], picks: firsts.slice(0, 1), big: false },
          { players: depth, picks: tv.myPicks.filter((p) => p.round >= 4).slice(0, 4).map((p) => p.id), big: false }, // junk
          { players: [mine[2]!.playerId], picks: [] as string[], big: false },
        ]
        for (const o of offers) {
          const d = c.evaluateTradeDraft({ partnerTeamId: partner.teamId, givePlayerIds: o.players, givePickIds: o.picks, receivePlayerIds: [target.playerId], receivePickIds: [] })
          seen[d.partnerVerdict]++
          // Our own cap or a clause of ours stops it first: he says that instead.
          if (d.agmTone === 'blocked') continue
          const saysYes = yes.some((l) => d.agmLine.includes(l))
          if (d.partnerVerdict === 'reject' || d.partnerVerdict === 'blocked') {
            expect(saysYes, d.agmLine).toBe(false)
            expect(d.agmLine, d.agmLine).not.toMatch(/too much|would take this|they take|say yes|robbing/i)
            expect(d.agmTone).not.toBe('love')
            expect(d.agmTone).not.toBe('good')
          }
          if (d.partnerVerdict === 'accept') {
            expect(saysYes, d.agmLine).toBe(true)
            expect(['fair', 'overpay']).toContain(d.deskVerdict)
          }
          // Three 1sts, a 2nd and two bodies for a man outside their top three:
          // taken, unless he is not for sale at all (and then the desk says why).
          if (o.big && target !== theirs[0]) {
            bigOffers++
            if (d.partnerVerdict === 'accept') bigTaken++
            else expect(d.partnerVerdict, `${partner.teamId} ${target.name}: ${d.partnerLine} | ${d.agmLine}`).toBe('blocked')
          }
        }
      }
    }
    expect(seen.accept).toBeGreaterThan(20)
    expect(seen.reject + seen.blocked).toBeGreaterThan(20)
    expect(bigOffers).toBeGreaterThan(40)
    // Measured 2026-12: 35 of 58 taken; the other 23 are a contender's core (16) or a goalie whose exit empties the crease (7).
    expect(bigTaken / bigOffers).toBeGreaterThan(0.5)
  })
})
