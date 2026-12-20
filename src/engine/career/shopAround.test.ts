/**
 * "Shop him around" (owner, 2026-12-06): the assistant GM calls round and the
 * real offers come back at once, best first, or he says why nobody bit.
 * Forgiving: one or two rounds of calls on a man cost nothing; the third is
 * warned about first and only then costs a little, and it says so.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { AGM_THREAD, SHOP_FREE_ROUNDS, SHOP_REPEAT_MORALE, shopReportText, type NoTakersReason } from '@engine/story/tradeTexts'
import { Career } from './career'

function inSeason(seed: number): Career {
  const data = generateLeague({ seed })
  const c = new Career(data, seed, data.league.teams[0]!)
  for (let i = 0; i < 40; i++) {
    if (c.getDashboard().captainsPending) c.nameCaptainByCoach()
    if (c.getDashboard().phase === 'regularSeason' && c.getDashboard().day >= 20) break
    c.step()
  }
  return c
}

const myRoster = (c: Career) => c.getTrades().myPlayers
  .filter((p) => (p.assetClass ?? 'nhl') === 'nhl')
  .sort((a, b) => (b.tradeValue ?? 0) - (a.tradeValue ?? 0))

const value = (side: { players: Array<{ tradeValue?: number }>; picks: Array<{ value: number }> }): number =>
  side.players.reduce((n, p) => n + (p.tradeValue ?? 0), 0) + side.picks.reduce((n, p) => n + p.value, 0)

describe('shop him around', () => {
  it('real offers come back at once, best first, each one acceptable paper', () => {
    let withOffers = 0, none = 0, accepted = 0
    for (const seed of [616, 909]) {
      const c = inSeason(seed)
      for (const p of myRoster(c).filter((x) => !x.noTradeClause).slice(0, 10)) {
        const thread = c.shopAround(p.playerId)
        expect(thread.teamId).toBe(AGM_THREAD)
        const last = thread.messages[thread.messages.length - 1]!
        expect(last.from).toBe('them')
        expect(last.text, last.text).not.toMatch(/\{|\}|undefined|%|—/)
        const mine = c.getTrades().incoming.filter((o) => o.give.players.length === 1 && o.give.players[0]!.playerId === p.playerId)
        if (mine.length === 0) {
          none++
          expect(last.text).toMatch(/Nobody|No takers|No offers|Nothing I can bring|listened|could make/)
          continue
        }
        withOffers++
        expect(mine.length).toBeLessThanOrEqual(4)
        expect(thread.action?.screen).toBe('trades')
        // Every club named in the text is an offer on the desk, in the order said.
        const order = mine.map((o) => last.text.indexOf(`${o.receive.teamName}:`))
        for (const i of order) expect(i).toBeGreaterThanOrEqual(0)
        const sorted = [...mine].sort((a, b) => last.text.indexOf(`${a.receive.teamName}:`) - last.text.indexOf(`${b.receive.teamName}:`))
        for (let i = 1; i < sorted.length; i++) expect(value(sorted[i - 1]!.receive)).toBeGreaterThanOrEqual(value(sorted[i]!.receive) - 0.11)
      }
      // The best offer for one man is real: accepting it moves him.
      const live = c.getTrades().incoming.find((o) => !o.blockedReason && o.give.players.length === 1)
      if (live) {
        const res = c.acceptTrade(live.offerId)
        if (res.ok) {
          accepted++
          expect(c.getTrades().myPlayers.some((p) => p.playerId === live.give.players[0]!.playerId)).toBe(false)
        }
      }
    }
    expect(withOffers).toBeGreaterThan(3)
    expect(accepted).toBeGreaterThan(0)
    expect(withOffers + none).toBe(20)
  })

  it('shopping a man once or twice costs nothing; the third round is warned, then costs a little and says so', () => {
    const c = inSeason(616)
    const p = myRoster(c).find((x) => !x.noTradeClause)!
    const man = (c as unknown as { resolve(id: string): { morale: number } }).resolve(p.playerId)
    const ledger = c as unknown as { worldActions: Array<{ kind: string; playerId: string }> }
    const start = man.morale
    const shopped = (): number => ledger.worldActions.filter((a) => a.kind === 'shopped' && a.playerId === p.playerId).length
    const before = shopped()
    const texts: string[] = []
    for (let i = 0; i < SHOP_FREE_ROUNDS + 1; i++) {
      const t = c.shopAround(p.playerId)
      texts.push(t.messages[t.messages.length - 1]!.text)
      if (i < SHOP_FREE_ROUNDS) {
        expect(man.morale).toBe(start)
        expect(shopped()).toBe(before)
      }
    }
    expect(texts[0]).not.toMatch(/this month/)
    expect(texts[1]).toMatch(/this month/) // the warning, before anything costs
    expect(texts[2]).toMatch(/has heard|keep shopping him/)
    expect(man.morale).toBe(Math.max(0, start - SHOP_REPEAT_MORALE))
    expect(shopped()).toBe(before + 1)
  })

  it('a no-trade clause he has not waived stops the calls, and the assistant GM says so', () => {
    const c = inSeason(616)
    const p = myRoster(c)[0]!
    const man = (c as unknown as { resolve(id: string): { contract: { noTradeClause: boolean; clause?: string; noTradeList?: string[] }; ntcWaived?: boolean; tradeAcceptTeams?: string[] } }).resolve(p.playerId)
    man.contract.noTradeClause = true
    delete man.ntcWaived
    delete man.tradeAcceptTeams
    const t = c.shopAround(p.playerId)
    expect(t.messages[t.messages.length - 1]!.text).toMatch(/no-trade clause and has not waived it/)
    expect(c.getTrades().incoming.some((o) => o.give.players.some((x) => x.playerId === p.playerId))).toBe(false)
    // He names the clubs he would go to: only those answer.
    const partners = c.getTrades().partners.map((x) => x.teamId)
    man.tradeAcceptTeams = partners.slice(0, 3)
    const t2 = c.shopAround(p.playerId)
    expect(t2.messages[t2.messages.length - 1]!.text).toMatch(/3 clubs he would go to/)
    for (const o of c.getTrades().incoming.filter((x) => x.give.players.some((y) => y.playerId === p.playerId))) {
      expect(partners.slice(0, 3)).toContain(o.receive.teamId)
    }
  })

  it('every report renders clean, and a no says why', () => {
    const reasons: NoTakersReason[] = ['contract', 'age', 'cap', 'yourCap', 'position', 'nothing']
    for (const reason of reasons) for (let k = 0; k < 6; k++) for (const times of [1, 2, 3, 5]) {
      const line = shopReportText({
        name: 'Kaedan Korczak', offers: [], reason, cap: '$3.3 million', term: '2 more years', age: '34', where: 'on the blue line',
        clubs: 2, timesThisMonth: times, cost: times >= 3,
      }, `k${k}`)
      expect(line, line).not.toMatch(/\{|\}|undefined|%|—/)
      expect(line).toContain('Kaedan Korczak')
    }
    const many = shopReportText({ name: 'Kaedan Korczak', offers: ['Detroit Red Wings: Anton Lundell', 'Buffalo Sabres: a 2028 second-round pick'], timesThisMonth: 1, cost: false }, 'k')
    expect(many).toMatch(/Detroit Red Wings: Anton Lundell\.\nBuffalo Sabres: a 2028 second-round pick\./)
  })
})
