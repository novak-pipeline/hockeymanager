/**
 * Asking a rival GM about one of his men (owner, 2026-12-06).
 *
 * The law under test: what he texts back is TRUE. If he names a price, offering
 * exactly that is a deal; if he says no, a pile of futures does not change it.
 * Held across every club in the league, in season and in the summer.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { TRADE_TEXT_POOLS, replyText, type TextKind } from '@engine/story/tradeTexts'
import { Career } from './career'
import type { TradeEnquiryRecord, TradeProposal } from './views'

type Lab = Career
/** The stored enquiries, read off the career for the assertions. */
const enq = (c: Career): TradeEnquiryRecord[] => (c as unknown as { tradeEnquiries: TradeEnquiryRecord[] }).tradeEnquiries
/** A lab instrument, not a GM: clear the week's call log between reads. */
const clearCalls = (c: Career): void => { (c as unknown as { gmRep: { contacts: unknown[] } }).gmRep.contacts = [] }

function inSeason(seed: number): Lab {
  const data = generateLeague({ seed })
  const c = new Career(data, seed, data.league.teams[0]!)
  for (let i = 0; i < 40; i++) {
    if (c.getDashboard().captainsPending) c.nameCaptainByCoach()
    if (c.getDashboard().phase === 'regularSeason' && c.getDashboard().day >= 20) break
    c.step()
  }
  return c
}

function inSummer(seed: number): Lab {
  const data = generateLeague({ seed })
  const c = new Career(data, seed, data.league.teams[0]!)
  c.startAtOffseason()
  return c
}

/** A spread of each club's men: the best, the middle, the bottom, a farm hand. */
function targetsOf(c: Lab): Array<{ teamId: string; playerId: string }> {
  const out: Array<{ teamId: string; playerId: string }> = []
  for (const partner of c.getTrades().partners) {
    const nhl = partner.players.filter((p) => (p.assetClass ?? 'nhl') === 'nhl').sort((a, b) => (b.tradeValue ?? 0) - (a.tradeValue ?? 0))
    const farm = partner.players.filter((p) => (p.assetClass ?? 'nhl') !== 'nhl').sort((a, b) => (b.tradeValue ?? 0) - (a.tradeValue ?? 0))
    for (const i of [0, 2, 5, 8, 12, nhl.length - 1]) if (nhl[i]) out.push({ teamId: partner.teamId, playerId: nhl[i]!.playerId })
    if (farm[0]) out.push({ teamId: partner.teamId, playerId: farm[0].playerId })
  }
  return out
}

const proposalOf = (teamId: string, playerId: string, o: { givePlayerIds: string[]; givePickIds: string[] }): TradeProposal => ({
  partnerTeamId: teamId, givePlayerIds: o.givePlayerIds, givePickIds: o.givePickIds, receivePlayerIds: [playerId], receivePickIds: [],
})

/** The club's own non-binding word on a package, on a clean call log. */
function lean(c: Lab, p: TradeProposal): string {
  clearCalls(c)
  return c.gaugeTradeInterest(p).lean
}

describe('ask, then offer the ask', () => {
  for (const [label, make] of [['in season', () => inSeason(616)], ['in the summer', () => inSummer(4242)], ['in season, another league', () => inSeason(909)]] as const) {
    it(`every price a GM texts is one he says yes to (${label})`, () => {
      const c = make()
      const kinds: Record<string, number> = {}
      let priced = 0, offered = 0, warm = 0
      const wrong: string[] = []
      for (const t of targetsOf(c)) {
        clearCalls(c)
        const thread = c.askAboutPlayer(t.playerId)
        const rec = enq(c)[enq(c).length - 1]!
        kinds[rec.kind] = (kinds[rec.kind] ?? 0) + 1
        const last = thread.messages[thread.messages.length - 1]!
        expect(last.from).toBe('them')
        expect(last.text.length).toBeGreaterThan(10)
        expect(last.text, last.text).not.toMatch(/\{|\}|undefined|%|  /)
        // The thread opens with the GM's own question.
        expect(thread.messages[thread.messages.length - 2]!.from).toBe('me')
        if (rec.options && rec.options.length > 0) {
          priced++
          expect(thread.offer?.playerId).toBe(t.playerId)
          for (const o of rec.options) {
            offered++
            const l = lean(c, proposalOf(t.teamId, t.playerId, o))
            if (l === 'warm') warm++
            else if (wrong.length < 6) wrong.push(`${rec.playerName} (${rec.kind}): "${rec.them}" -> ${l}`)
          }
        } else if (rec.kind !== 'noMatch' && rec.kind !== 'closed' && rec.kind !== 'yourCap') {
          // A plain no: every first and second we own does not change it.
          const picks = c.getTrades().myPicks.filter((p) => p.round <= 2).map((p) => p.id)
          const l = lean(c, proposalOf(t.teamId, t.playerId, { givePlayerIds: [], givePickIds: picks }))
          if (l === 'warm' && wrong.length < 6) wrong.push(`${rec.playerName} (${rec.kind}): said no, took picks`)
        }
      }
      expect(wrong).toEqual([])
      expect(warm).toBe(offered)
      // Most men have a price the GM can actually pay.
      expect(priced).toBeGreaterThan(40)
      expect(Object.keys(kinds).length).toBeGreaterThan(2)
    })
  }

  it('the named package goes through as a real offer: done, or one small sweetener away', () => {
    let tried = 0, done = 0, near = 0
    for (const seed of [616, 55, 3131]) {
      for (let k = 0; k < 4; k++) {
        const c = inSummer(seed)
        const t = targetsOf(c).filter((_, i) => i % 9 === k * 2 + 1)
        const hit = t.find((x) => {
          clearCalls(c)
          c.askAboutPlayer(x.playerId)
          return (enq(c)[enq(c).length - 1]!.options?.length ?? 0) > 0
        })
        if (!hit) continue
        const rec = enq(c)[enq(c).length - 1]!
        const before = c.getTrades().myPlayers.some((p) => p.playerId === hit.playerId)
        expect(before).toBe(false)
        clearCalls(c)
        const res = c.proposeTrade(proposalOf(hit.teamId, hit.playerId, rec.options![0]!))
        tried++
        for (let d = 0; d < 6; d++) {
          if (c.getTrades().myPlayers.some((p) => p.playerId === hit.playerId)) break
          if (c.counterOfferGate()) break
          c.advanceOffseason()
        }
        if (res.verdict === 'accept' || c.getTrades().myPlayers.some((p) => p.playerId === hit.playerId)) done++
        else if (c.counterOfferGate()) near++
      }
    }
    expect(tried).toBeGreaterThan(6)
    expect(done + near).toBe(tried)
    expect(done / tried).toBeGreaterThan(0.8)
  })
})

describe('one answer per man per window', () => {
  it('asking again gets a short reply and the same price', () => {
    const c = inSeason(616)
    const t = targetsOf(c).find((x) => {
      clearCalls(c)
      c.askAboutPlayer(x.playerId)
      return (enq(c)[enq(c).length - 1]!.options?.length ?? 0) > 0
    })!
    const first = enq(c)[enq(c).length - 1]!
    const n = c.getTradeTexts(t.teamId).messages.length
    const again = c.askAboutPlayer(t.playerId)
    const rec = enq(c)[enq(c).length - 1]!
    expect(rec.kind).toBe('again')
    expect(again.messages.length).toBe(n + 2)
    expect(rec.them.length).toBeLessThan(first.them.length + 40)
    expect(rec.them).toContain(first.recap!)
    // The price on the table is still the first one.
    expect(again.offer?.options).toEqual(first.options)
  })

  it('the thread survives a save and a load', () => {
    const c = inSeason(616)
    const t = targetsOf(c)[3]!
    c.askAboutPlayer(t.playerId)
    const texts = c.getTradeTexts(t.teamId)
    const loaded = Career.fromSnapshot(JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-12-07'))))
    expect(loaded.getTradeTexts(t.teamId).messages).toEqual(texts.messages)
  })
})

describe('the text pools', () => {
  it('every template renders clean in every persona', () => {
    const slots = { target: 'Anton Lundell', ask: 'a first and a real prospect', named: 'your 2028 1st and Kaedan Korczak', ask2: 'a top-six winger who can help now', named2: 'Joel Blomqvist', size: 'two firsts and a real prospect', recap: 'Your 2028 1st and Kaedan Korczak.' }
    for (const kind of Object.keys(TRADE_TEXT_POOLS) as TextKind[]) for (const persona of ['shark', 'stone', 'straight'] as const) {
      expect(TRADE_TEXT_POOLS[kind][persona].length).toBeGreaterThan(0)
      for (let k = 0; k < 8; k++) {
        const line = replyText(kind, persona, slots, `k${k}`)
        expect(line, line).not.toMatch(/\{|\}|undefined|%|—/)
        expect(line).toMatch(/^[A-Z"']/)
      }
    }
  })
})
