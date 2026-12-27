/**
 * The GM's own contract is his to sign (Max, 2026-12-27: "the board extended my
 * contract without even talking to me or giving the player the option to
 * decline or negotiate their contract").
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { EXTENSION_ASKS, extensionTerms, negotiateContract } from '@engine/league/gmContract'
import { routeContinue } from './beatGates'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
let base = ''
beforeAll(() => {
  const data = generateLeague({ seed: 7306 })
  const career = new Career(data, 7306, data.league.teams[8]!)
  const c = career as any
  c.trainingCamp = null
  c.boardMeetingYear = null
  for (let i = 0; i < 900 && career.getDashboard().phase !== 'offseason'; i++) career.step()
  base = JSON.stringify(career.exportSnapshot('t', new Date(0).toISOString()))
}, 900_000)

/** The summer after a season that leaves `left` years on his deal. */
function summer(left: number): any {
  const k = Career.fromSnapshot(JSON.parse(base)) as any
  k.ensureGMContract()
  k.cq.boardCanFire = false
  k.cq.money.contract = { ...k.cq.money.contract, salary: 2_000_000, years: 3, yearsLeft: left + 1, clauses: { coachFinalSay: true, budgetFloor: null, noMeddling: false } }
  k.step()
  return k
}
const heads = (k: any): string[] => k.news.map((n: any) => n.headline)
const toDraft = (k: any): void => { for (let i = 0; i < 6 && k.offseason.stage === 'awards'; i++) k.advanceOffseason() }

describe('the board\'s offer to the GM', () => {
  it('nothing is signed for him: the offer waits, says what happens unanswered, and shows on the desk', () => {
    const k = summer(0)
    const c = k.cq.money.contract
    expect(c.yearsLeft).toBe(0)
    expect(heads(k).some((h) => /extend their GM/.test(h))).toBe(false)
    const x = k.getGMProfile().extension
    expect(x.kind).toBe('final')
    expect(x.clauses.coachFinalSay).toBe(true)
    // The owner rings about it, once per offer; it is not also a message in the inbox or a line in the review.
    const ring = k.getPhone().board
    expect(ring.spoken).toMatch(/before the draft|until the draft/)
    expect(ring.spoken).not.toMatch(/\{|undefined/)
    expect(k.getPhone().board.id).toBe(ring.id)
    expect(k.news.some((n: any) => n.action?.screen === 'gmCareer')).toBe(false)
    expect(JSON.stringify(k.getSeasonReview()?.opening ?? [])).not.toMatch(/contract is up|have a year left/)
    const chat = k.getPhoneThread('owner')
    expect(chat.msgs.at(-1).text).toBe(ring.spoken)
    expect(chat.link.screen).toBe('gmCareer')
    expect(k.getOffseason().decisions.some((d: any) => d.id === 'gmContract')).toBe(true)
    // It survives a save.
    const loaded = Career.fromSnapshot(JSON.parse(JSON.stringify(k.exportSnapshot('t', new Date(0).toISOString()))))
    expect(loaded.getGMProfile().extension).toEqual(x)
  })

  it('sign, bargain, and the owner stops listening after so many asks', () => {
    const k = summer(0)
    const x = k.getGMProfile().extension
    for (let i = 0; i < EXTENSION_ASKS; i++) {
      const r = k.answerGMExtension('ask', { salaryMult: 1.5, years: 1, coachFinalSay: true, budgetFloor: true, noMeddling: true })
      expect(r.ok).toBe(true)
      expect(k.cq.money.contract.yearsLeft).toBe(0)
    }
    expect(k.getGMProfile().extension.asksLeft).toBe(0)
    expect(k.answerGMExtension('ask', { salaryMult: 1, years: 2, coachFinalSay: true, budgetFloor: false, noMeddling: false }).ok).toBe(false)
    expect(k.answerGMExtension('sign').ok).toBe(true)
    expect(k.cq.money.contract).toMatchObject({ salary: x.salary, years: x.years, yearsLeft: x.years })
    expect(k.getGMProfile().extension).toBeUndefined()
  })

  it('unanswered at the draft: one more year on the old money, told in writing; Continue stops for it first', () => {
    const k = summer(0)
    const before = k.cq.money.contract.salary
    k.step(); k.step()
    expect(k.getDashboard().gmContractPending).toBe(true)
    const d = { ...k.getDashboard(), preDraftMeetingPending: false }
    expect(routeContinue({ dashboard: d, screen: 'dashboard', lastRoute: null })).toMatchObject({ kind: 'hardGate', screen: 'gmCareer' })
    expect(heads(k)).toContain('Your own contract is still on the table')
    toDraft(k)
    expect(k.cq.money.contract).toMatchObject({ salary: before, years: 1, yearsLeft: 1 })
    expect(heads(k)).toContain('You stay on for one more year')
  })

  it('a year early: saying no costs the owner\'s patience and he plays out his last year', () => {
    const k = summer(1)
    k.cq.money.extension ??= null
    if (!k.cq.money.extension) { k.openExtensionTalks('met', false) }
    expect(k.getGMProfile().extension.kind).toBe('early')
    const patience = k.boardState.patience
    expect(k.answerGMExtension('decline').ok).toBe(true)
    expect(k.boardState.patience).toBeLessThan(patience)
    expect(k.cq.money.contract.yearsLeft).toBe(1)
    expect(k.cq.money.lastYear.year).toBe(k.year + 1)
    expect(heads(k)).toContain('You turned the board down')
    toDraft(k)
    expect(k.offseason.stage).toBe('draft')
    expect(k.cq.money.contract.yearsLeft).toBe(1)
  })

  it('letting an expired deal go: he leaves owing nothing, and there is a job to take', () => {
    const k = summer(0)
    expect(k.answerGMExtension('decline').ok).toBe(true)
    expect(k.cq.money.contract).toBeNull()
    expect(k.cq.money.walkedOut).toEqual([])
    const market = k.getGMJobMarket()
    expect(market.available).toBe(true)
    const job = market.openings.find((o: any) => o.interest === 'courting' || o.sure)
    expect(job).toBeDefined()
    expect(k.acceptGMJob(job.teamId).ok).toBe(true)
    toDraft(k)
    expect(k.offseason.stage).toBe('draft')
  })
})

describe('the terms', () => {
  const b = { salary: 2_000_000, years: 3 }
  it('follow the season, and the gamble on a last year pays or costs', () => {
    const cup = extensionTerms({ base: b, current: 2_400_000, verdict: 'exceeded', wonCup: true, gambled: false })
    const met = extensionTerms({ base: b, current: 2_400_000, verdict: 'met', wonCup: false, gambled: false })
    const won = extensionTerms({ base: b, current: 2_400_000, verdict: 'met', wonCup: false, gambled: true })
    const lost = extensionTerms({ base: b, current: 2_400_000, verdict: 'missed', wonCup: false, gambled: true })
    expect(cup.salary).toBeGreaterThan(met.salary)
    expect(cup.years).toBe(4)
    expect(met.salary).toBe(2_400_000)
    expect(won.salary).toBeGreaterThan(met.salary)
    expect(lost).toMatchObject({ years: 1, proveIt: true })
    expect(lost.salary).toBeLessThan(met.salary)
  })
  it('a clause he already has is free to keep and worth something to give back', () => {
    const held = { coachFinalSay: true, budgetFloor: null, noMeddling: true }
    const ask = { salaryMult: 1, years: 3, coachFinalSay: true, budgetFloor: false, noMeddling: true }
    const n = (a: typeof ask): number => negotiateContract({ offer: b, ask: a, reputation: 40, ownerName: 'X', held }).cost
    expect(n(ask)).toBe(0)
    expect(n({ ...ask, noMeddling: false })).toBeLessThan(0)
  })
})
