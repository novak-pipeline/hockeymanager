/**
 * Salary kept in a trade (Max, 2026-12-23: "do we have the option to negotiate
 * keeping salary in trades?"): the GM can keep up to half of a man's cap hit,
 * ask the other club to keep some of theirs, and be asked for it back. NHL
 * rules: half at most, three contracts a club, twice on one contract.
 */
import { describe, expect, it } from 'vitest'
import { Career } from './career'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { bookRetention, contractBurden, evaluateProposal, netHit, retentionCost, rosterCapUsed, playerValue, solicitOffersForPlayer } from '@engine/league/trades'
import { retentionAskLine, retentionPool } from './retentionLines'
import { Rng } from '@engine/shared/rng'
import type { TradeProposal } from './views'

/* eslint-disable @typescript-eslint/no-explicit-any */
const open = (): any => {
  const data = generateFictionalWorld({ seed: 4471 })
  return new Career(data, 4471, data.league.teams[0]!)
}
const c: any = open()
const user = (): any => c.userTeam
const partner = (): any => [...c.data.teams.values()].find((t: any) => t.id !== c.userTeamId && t.tier !== 'ahl' && t.tier !== 'world' && c.data.league.teams.includes(t.id))
const men = (team: any): any[] => team.roster.map((id: any) => c.data.players.get(id)).filter((p: any) => p.position !== 'G' && p.contract.yearsRemaining >= 1)

const proposalFor = (give: any, receive: any, retain?: Record<string, number>): TradeProposal => ({
  partnerTeamId: partner().id, givePlayerIds: [give.id], givePickIds: [], receivePlayerIds: [receive.id], receivePickIds: [],
  ...(retain ? { retain } : {}),
})

describe('salary kept in a trade', () => {
  it('is held to half the cap hit, and nonsense is dropped', () => {
    const [mine, other] = men(user())
    const his = men(partner())[0]
    expect(c.keptIn(proposalFor(mine, his, { [mine.id]: 99e6 }))[mine.id]).toBe(Math.floor(netHit(mine) / 2))
    expect(c.keptIn(proposalFor(mine, his, { [mine.id]: -5, [his.id]: Number.NaN, [other.id]: 1e6 }))).toEqual({})
  })

  it('moves the cap room both clubs see by exactly the money kept', () => {
    const mine = men(user())[0]
    const his = men(partner())[0]
    const kept = Math.floor(netHit(mine) * 0.3)
    const plain = c.tradeCapSheet(proposalFor(mine, his), partner().id)
    const keep = c.tradeCapSheet(proposalFor(mine, his, { [mine.id]: kept }), partner().id)
    expect(plain[0].capSpaceAfter - keep[0].capSpaceAfter).toBe(kept)
    expect(keep[1].capSpaceAfter - plain[1].capSpaceAfter).toBe(kept)
  })

  it('makes an overpaid man worth more to the other club, and costs a club that keeps', () => {
    const mine = { ...men(user())[0] }
    mine.contract = { ...mine.contract, salary: 11e6, yearsRemaining: 4, noTradeClause: false }
    const club = partner()
    const judge = (give: any, receive: any): any => evaluateProposal({
      give, receive, partnerTeam: club, partnerPlayers: c.data.players, rng: new Rng(1), mood: 0, year: c.year,
    })
    const pick = c.picks.find((p: any) => p.ownerTeamId === club.id && p.round === 1)
    const full = judge({ players: [mine], picks: [] }, { players: [], picks: [pick] })
    const half = judge({ players: [mine], picks: [], retainedAmounts: new Map([[mine.id, 5.5e6]]) }, { players: [], picks: [pick] })
    if (full.code === 'value' && half.code === 'value') expect(half.counterAskValue).toBeLessThan(full.counterAskValue)
    expect(contractBurden(mine, undefined, 5.5e6)).toBeLessThan(contractBurden(mine))
    expect(retentionCost(mine, 2e6)).toBeGreaterThan(retentionCost(mine, 1e6))
    expect(retentionCost(mine, 0)).toBe(0)
  })

  it('refuses a club that is already paying part of three contracts', () => {
    const club = partner()
    const his = men(club).find((p: any) => !p.contract.noTradeClause)
    const mine = men(user()).find((p: any) => !p.contract.noTradeClause)
    const before = club.finances.retained
    club.finances.retained = ['a', 'b', 'c'].map((playerId) => ({ playerId, amount: 1e6, expiryYear: 2099 }))
    const r = evaluateProposal({
      give: { players: [mine], picks: [] }, receive: { players: [his], picks: [], retainedAmounts: new Map([[his.id, 1e6]]) },
      partnerTeam: { ...club, finances: { ...club.finances, salaryCap: 1e9 } }, partnerPlayers: c.data.players, rng: new Rng(2), year: c.year,
    })
    expect(r.code).toBe('retainSlots')
    if (before) club.finances.retained = before; else delete club.finances.retained
    const mineBefore = user().finances.retained
    user().finances.retained = ['a', 'b', 'c'].map((playerId) => ({ playerId, amount: 0, expiryYear: 2099 }))
    expect(c.userTradeBlockReason([], [mine.id], club.id, { [mine.id]: 1e6 })).toMatch(/3 traded contracts/)
    if (mineBefore) user().finances.retained = mineBefore; else delete user().finances.retained
  })

  it('books both sides when the deal goes through, survives a save, and runs out with the contract', () => {
    const club = partner()
    const mine = men(user()).filter((p: any) => !p.contract.noTradeClause).sort((a: any, b: any) => a.contract.salary - b.contract.salary)[0]
    const his = men(club).filter((p: any) => !p.contract.noTradeClause && p.contract.salary <= mine.contract.salary * 1.1 + 5e5)[0]
    const a = Math.floor(netHit(mine) * 0.4)
    const b = Math.floor(netHit(his) * 0.2)
    const cap = user().finances.salaryCap
    user().finances.salaryCap = 1e9
    const done = c.executeUserTrade(proposalFor(mine, his, { [mine.id]: a, [his.id]: b }))
    expect(done.ok).toBe(true)
    user().finances.salaryCap = cap
    expect(mine.contract.retainedByOthers).toBe(a)
    expect(his.contract.retainedByOthers).toBe(b)
    expect(user().finances.retained).toContainEqual({ playerId: mine.id, amount: a, expiryYear: mine.contract.expiryYear })
    expect(club.finances.retained).toContainEqual({ playerId: his.id, amount: b, expiryYear: his.contract.expiryYear })
    const roster = user().roster.reduce((s: number, id: any) => s + netHit(c.data.players.get(id)), 0)
    expect(rosterCapUsed(user(), c.data.players)).toBe(roster + a)

    const again: any = Career.fromSnapshot(JSON.parse(JSON.stringify(c.exportSnapshot("t", "2026-01-01"))))
    expect(again.data.players.get(mine.id).contract.retainedByOthers).toBe(a)
    expect(again.userTeam.finances.retained).toHaveLength(1)
  })

  it('stops at two on one contract', () => {
    const p = { ...men(user())[3] }
    p.contract = { ...p.contract }
    expect(c.maxKept(p, c.userTeamId)).toBeGreaterThan(0)
    const x: any = { finances: {} }
    c.data.teams.set('tmp-x', { ...x, roster: [], id: 'tmp-x' })
    const holder = c.data.teams.get('tmp-x')
    bookRetention({ player: p, from: holder, amount: 100 })
    expect(c.maxKept(p, c.userTeamId)).toBe(Math.floor(netHit(p) / 2))
    bookRetention({ player: p, from: holder, amount: 100 })
    expect(c.maxKept(p, c.userTeamId)).toBe(0)
    c.data.teams.delete('tmp-x')
  })

  it('lets a rival ask us to keep part of a bad contract, and he then says yes', () => {
    let asked = 0
    for (const club of [...c.data.teams.values()].filter((t: any) => c.data.league.teams.includes(t.id) && t.id !== c.userTeamId)) {
      for (const p of men(user()).filter((x: any) => !x.contract.noTradeClause)) {
        const was = { ...p.contract }
        p.contract.salary = Math.max(p.contract.salary, 7.5e6)
        p.contract.yearsRemaining = 3
        const pick = c.picks.find((k: any) => k.ownerTeamId === club.id && k.round === 4)
        const give = { players: [p], picks: [] }
        const receive = { players: [], picks: pick ? [pick] : [] }
        const ev = c.firmEvaluation(club.id, give, receive)
        const ask = c.keptAsk(club.id, give, receive, ev)
        if (ask) {
          asked++
          expect(ask.amount).toBeLessThanOrEqual(netHit(p) / 2)
          expect(c.firmEvaluation(club.id, { ...give, retainedAmounts: new Map([[p.id, ask.amount]]) }, receive).verdict).toBe('accept')
          const offer = c.buildCounterOffer(club.id, give, receive, 1)
          expect(offer.retain[p.id]).toBe(ask.amount)
          expect(offer.userGivesPicks).toHaveLength(0)
        }
        Object.assign(p.contract, was)
      }
      if (asked >= 5) break
    }
    expect(asked).toBeGreaterThan(0)
  })

  it('brings a club to the table for a shopped man nobody would take whole', () => {
    const p = men(user()).filter((x: any) => !x.contract.noTradeClause && x.age < 31).sort((a: any, b: any) => playerValue(b) - playerValue(a))[2]
    const priced = { ...p, contract: { ...p.contract, salary: 12e6, yearsRemaining: 4 } }
    const ask = (targetKept: number): number => solicitOffersForPlayer({
      target: priced, targetKept, userTeamId: c.userTeamId, teams: c.data.teams, players: c.data.players, picks: c.picks,
      rng: new Rng(5), nextOfferId: () => 'x', expiresOnDay: 9, maxOffers: 40,
    }).length
    expect(ask(6e6)).toBeGreaterThanOrEqual(ask(0))
  })
})

describe('the words', () => {
  it('fills every slot and names the money', () => {
    for (const line of retentionPool()) expect(line).toMatch(/\{kept\}/)
    for (const kind of ['value', 'cap'] as const) {
      for (const final of [false, true]) {
        for (let i = 0; i < 12; i++) {
          const s = retentionAskLine(kind, final, { name: 'Bob Test', kept: '$1.5M a year', hit: '$6.0M' }, `k${i}`)
          expect(s).not.toMatch(/[{}]/)
          expect(s).toContain('$1.5M a year')
        }
      }
    }
  })
})
