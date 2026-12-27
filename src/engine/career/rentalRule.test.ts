/**
 * The GM lives under the league's own rule: a signed young regular does not go
 * for a pending free agent, whoever is asking. The answer, the counter, the
 * price a club quotes and the assistant GM's read are one judgement
 * (`youngForRental`). A made-up league; the two men are set up by hand.
 */
import { describe, expect, it } from 'vitest'
import type { DraftPick, Player, Team } from '@domain'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { fairSalaryFor, isYoungRegular, playerValue, youngForRental } from '@engine/league/trades'
import { ratedOverall } from '@engine/ratings/composites'
import { Career } from './career'
import { rentalCounterLine, rentalPool } from './rentalLines'

/* eslint-disable @typescript-eslint/no-explicit-any */

interface Table { c: any; partner: Team; young: Player; rental: Player; mine: Player }

const deal = (p: Player, age: number, years: number): void => {
  p.age = age
  p.injuryStatus = null
  p.contract = { ...p.contract, yearsRemaining: years, salary: fairSalaryFor(ratedOverall(p)), noTradeClause: false }
  delete p.contract.termYears
  delete p.contract.entryLevel
  delete p.contract.retainedByOthers
}

/** The GM holds a rental and a signed young man; the other club has a young man. */
function table(seed: number): Table {
  const data = generateFictionalWorld({ seed })
  const c = new Career(data, seed, data.league.teams[4]!) as any
  const men = (t: Team): Player[] => t.roster.map((id) => c.resolve(id) as Player).filter((p) => p.position !== 'G')
  const user: Team = c.userTeam
  const partner: Team = data.teams.get(data.league.teams[9]!)!
  for (const t of [user, partner]) { t.finances.salaryCap += 40_000_000; t.finances.retained = [] }
  const byRating = (t: Team): Player[] => men(t).sort((a, b) => ratedOverall(b) - ratedOverall(a))
  const mine = byRating(user).filter((p) => p.position === 'D')[2]!
  deal(mine, 22, 5)
  const rental = byRating(user).filter((p) => p.position !== 'D')[0]!
  deal(rental, 29, 1)
  // His best skater, made young and signed, worth less than the rental, so price is not what stops it.
  // (Not one of his top men: a cornerstone is refused before this rule is asked.)
  const young = byRating(partner).slice(4).find((p) => {
    const was = { age: p.age, contract: p.contract, injuryStatus: p.injuryStatus }
    deal(p, 22, 5)
    if (isYoungRegular(p, partner, data.players) && playerValue(p) < playerValue(rental)) return true
    Object.assign(p, was)
    return false
  })!
  return { c, partner, young, rental, mine }
}

const proposal = (t: Table, give: { players?: Player[]; picks?: DraftPick[] }, receive: { players?: Player[]; picks?: DraftPick[] }): any => ({
  partnerTeamId: t.partner.id as string,
  givePlayerIds: (give.players ?? []).map((p) => p.id as string), givePickIds: (give.picks ?? []).map((k) => t.c.pickId(k)),
  receivePlayerIds: (receive.players ?? []).map((p) => p.id as string), receivePickIds: (receive.picks ?? []).map((k) => t.c.pickId(k)),
})
const answer = (t: Table, prop: any): any => {
  const { give, receive } = t.c.proposalPackages(prop)
  return t.c.firmEvaluation(t.partner.id, give, receive)
}

const SEEDS = [11, 12, 13]

describe('a rival does not send the GM a signed young regular for a rental', () => {
  it('straight up or with a pick coming too: no, in plain words, and the desk says the same', () => {
    for (const seed of SEEDS) {
      const t = table(seed)
      expect(isYoungRegular(t.young, t.partner, t.c.data.players)).toBe(true)
      expect(playerValue(t.rental)).toBeGreaterThan(playerValue(t.young))
      const fourth = t.c.picks.find((k: DraftPick) => k.ownerTeamId === t.partner.id && k.round === 4)
      for (const extra of [[], [fourth]] as DraftPick[][]) {
        const prop = proposal(t, { players: [t.rental] }, { players: [t.young], picks: extra })
        const ev = answer(t, prop)
        expect(ev.verdict).toBe('reject')
        expect(ev.code).toBe('rental')
        expect(ev.message).toContain(t.young.name)
        expect(ev.message).toContain(t.rental.name)
        expect(ev.message).not.toMatch(/%|undefined|\d\d overall/)
        const draft = t.c.evaluateTradeDraft(prop)
        expect(draft.partnerVerdict).toBe('reject')
        expect(draft.block?.kind).toBe('rental')
        expect(draft.agmLine).not.toMatch(/undefined|\{/)
        expect(['caution', 'lopsided']).toContain(draft.agmTone)
      }
    }
  })

  it('his counter keeps the man (or asks for something that lasts), he says yes to it, and it is never a gift', () => {
    let seen = 0
    for (const seed of SEEDS) {
      const t = table(seed)
      const { give, receive } = t.c.proposalPackages(proposal(t, { players: [t.rental] }, { players: [t.young] }))
      const ev = t.c.nearMissCounter(t.partner.id, give, receive, playerValue(t.young), t.c.firmEvaluation(t.partner.id, give, receive))
      if (ev.verdict !== 'counter') continue
      seen++
      const o = t.c.buildCounterOffer(t.partner.id, give, receive, ev.counterAskValue)
      expect(o).not.toBeNull()
      const back = o.userReceivesPlayerIds.map((id: any) => t.c.resolve(id)) as Player[]
      const sent = o.userGivesPlayerIds.map((id: any) => t.c.resolve(id)) as Player[]
      const kept = new Map(Object.entries(o.retain ?? {})) as Map<string, number>
      expect(t.c.firmEvaluation(t.partner.id, { players: sent, picks: o.userGivesPicks, retainedAmounts: kept }, { players: back, picks: o.userReceivesPicks }).verdict).toBe('accept')
      if (!back.includes(t.young)) {
        // Not another of his signed young regulars; a lesser prospect off his farm is fine.
        expect(back.some((p) => t.partner.roster.includes(p.id) && isYoungRegular(p, t.partner, t.c.data.players))).toBe(false)
        for (const p of back) expect(playerValue(p)).toBeLessThan(playerValue(t.young))
        expect(t.c.packageValue(o.userReceivesPlayerIds, o.userReceivesPicks)).toBeLessThanOrEqual(playerValue(t.rental))
      } else expect(o.userGivesPicks.length + sent.length).toBeGreaterThan(1)
      expect(o.message).not.toMatch(/undefined|\{/)
    }
    expect(seen).toBeGreaterThan(0)
  })

  it('a real price still gets him: lasting value that covers him, with the rental on top', () => {
    for (const seed of SEEDS) {
      const t = table(seed)
      const picks = t.c.picks.filter((k: DraftPick) => k.ownerTeamId === t.c.userTeamId && k.round <= 2)
      const ev = answer(t, proposal(t, { players: [t.rental], picks }, { players: [t.young] }))
      expect(ev.code).not.toBe('rental')
    }
  })
})

describe('and nobody gets the GM to do it', () => {
  it('no club asks for his signed young regular on top of what it wants for its rental', () => {
    for (const seed of SEEDS) {
      const t = table(seed)
      const theirs = t.partner.roster.map((id) => t.c.resolve(id) as Player).filter((p) => p.position !== 'G' && p !== t.young)
        .sort((a, b) => ratedOverall(b) - ratedOverall(a))[0]!
      deal(theirs, 29, 1)
      const receive = { players: [theirs], picks: [] }
      const asked = t.c.askCandidates(t.partner.id, receive).map((x: any) => x.player?.id)
      expect(asked).not.toContain(t.mine.id)
      // For a man under contract he is fair game.
      deal(theirs, 26, 4)
      expect(t.c.askCandidates(t.partner.id, receive).map((x: any) => x.player?.id)).toContain(t.mine.id)
    }
  })

  it('the assistant GM warns him, even when the paper looks good and they would say yes', () => {
    for (const seed of SEEDS) {
      const t = table(seed)
      const theirs = t.partner.roster.map((id) => t.c.resolve(id) as Player).filter((p) => p.position !== 'G' && p !== t.young)
        .sort((a, b) => ratedOverall(b) - ratedOverall(a))[0]!
      deal(theirs, 29, 1)
      const prop = proposal(t, { players: [t.mine] }, { players: [theirs] })
      expect(youngForRental({ leaving: [t.mine], arriving: { players: [theirs], picks: [] }, team: t.c.userTeam, players: t.c.data.players, year: t.c.year })?.young).toBe(t.mine)
      t.c.partnerDraftVerdict = () => ({ partnerVerdict: 'accept', partnerLine: '', code: 'accept' })
      const said = t.c.assessTrade(prop)
      expect(said.tone === 'caution' || said.tone === 'lopsided').toBe(true)
      expect(said.line).toContain(t.mine.name)
      deal(theirs, 26, 4)
      expect(t.c.assessTrade(prop).line).not.toMatch(/rental|renting|leave this summer|walks in July/)
    }
  })
})

describe('the words', () => {
  it('fill every slot and read like a man on the phone', () => {
    for (const text of rentalPool()) expect(text).not.toMatch(/—|;|%/)
    for (const kind of ['swap', 'add'] as const) {
      const seen = new Set<string>()
      for (let i = 0; i < 40; i++) {
        const s = rentalCounterLine(kind, { young: 'Teo Lind', rental: 'Alex Holm', assets: 'a 2031 second-round pick' }, `k${i}`)
        expect(s).not.toMatch(/\{|\}|undefined/)
        expect(s).toMatch(/^[A-Z]/)
        expect(s).toContain('second-round pick')
        seen.add(s)
      }
      expect(seen.size).toBeGreaterThanOrEqual(4)
    }
  })
})
