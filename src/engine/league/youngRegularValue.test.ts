/**
 * YOUNG, SIGNED, AND GOOD ALREADY (owner, 2026-12-27: "trade value on stuff like
 * this seems iffy"). A club sent a 22-year-old top-four shutdown defenceman with
 * five years on his deal, and its first, for two months of a forward.
 *
 *  - years of his prime in hand are worth something on a fair deal;
 *  - a stay-at-home defenceman is not marked down for the points he does not get;
 *  - a young regular is never the salary that makes a rental fit.
 * Every man here is made up.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { asPlayerId, type Player, type PlayerId, type Position, type Team, type TeamId } from '@domain'
import { Rng } from '@engine/shared/rng'
import { ratedOverall } from '@engine/ratings/composites'
import { generateLeagueDeal, type LeagueDeal, type MarketClub } from './aiMarket'
import { buildGmPersona, type GmPersona } from './gmPersona'
import { buildProductionReads, type ProductionInput } from './productionValue'
import { evaluateProposal, fairSalaryFor, isYoungRegular, perriPickValue, playerValue, setProductionRead, youngForRental } from './trades'
import { makePick, makePlayer, makeTeam } from './trades.test.fixtures'

afterEach(() => setProductionRead(null))

/** The attribute level that rates a man at this overall. */
const levelFor = (ovr: number, position: Position): number => {
  for (let v = 30; v <= 99; v += 0.25) if (ratedOverall(makePlayer('x', v, { position })) >= ovr) return v
  return 99
}
/** A man of exactly this overall, at his ceiling, on a fair deal. */
const man = (ovr: number, age: number, years: number, position: Position = 'D'): Player =>
  makePlayer(`p${ovr}-${age}-${years}-${position}`, levelFor(ovr, position), { position, age, years, salary: fairSalaryFor(ovr) })

describe('what years of control are worth', () => {
  it('a signed 22-year-old top-four defenceman is worth clearly more than a late first', () => {
    expect(playerValue(man(75, 22, 5))).toBeGreaterThan(perriPickValue(32) * 1.2)
    // ...and clearly more than the same man at 29 on the same deal.
    expect(playerValue(man(75, 22, 5))).toBeGreaterThan(playerValue(man(75, 29, 5)) * 1.25)
  })

  it('younger is never worth less, at the same ability and ceiling', () => {
    for (const pos of ['C', 'W', 'D', 'G'] as const) for (const v of [74, 78, 84, 90]) for (const yrs of [1, 2, 3, 5, 7]) {
      let older = -Infinity
      for (let age = 34; age >= 19; age--) {
        const now = playerValue(man(v, age, yrs, pos))
        expect(now, `${pos} ${v} age ${age} x${yrs}`).toBeGreaterThanOrEqual(older - 1e-9)
        older = now
      }
    }
  })

  it('better is always worth more', () => {
    for (const age of [20, 22, 25, 28]) for (const yrs of [1, 3, 5]) {
      let worse = 0
      for (let v = 60; v <= 95; v++) {
        const now = playerValue(man(v, age, yrs))
        expect(now, `${v} age ${age} x${yrs}`).toBeGreaterThan(worse)
        worse = now
      }
    }
  })

  it('a longer fair deal is never worth less in his prime', () => {
    for (const age of [20, 22, 24, 26]) for (const v of [70, 75, 80, 88]) {
      let shorter = 0
      for (let yrs = 1; yrs <= 6; yrs++) {
        const now = playerValue(man(v, age, yrs))
        expect(now, `${v} age ${age} x${yrs}`).toBeGreaterThanOrEqual(shorter - 1e-9)
        shorter = now
      }
    }
  })

  it('leaves rentals, veterans and long shots alone', () => {
    // An overpaid deal earns nothing for its length, and a kid who is not a
    // regular yet is still priced as a kid.
    const rich = { ...man(75, 22, 5), contract: { ...man(75, 22, 5).contract, salary: fairSalaryFor(75) * 1.25 } }
    expect(playerValue(rich)).toBeLessThan(playerValue(man(75, 22, 5)) * 0.85)
    expect(playerValue(man(62, 19, 4))).toBeLessThan(playerValue(man(62, 23, 4)))
    expect(playerValue(man(83, 28, 1))).toBeCloseTo(playerValue(man(83, 28, 2)) * 0.72, 5)
  })
})

/** Forty regulars, half puck-movers and half stay-at-home men, rated alike. */
function blueLines(): ProductionInput[] {
  const out: ProductionInput[] = []
  for (let i = 0; i < 40; i++) {
    const shutdown = i % 2 === 0
    const ovr = 64 + (i >> 1)
    const rank = i >> 1
    out.push({
      id: `${shutdown ? 's' : 'o'}${ovr}`, position: 'D', ovr, teamId: `t${rank % 5}`, defenceTilt: shutdown ? 18 : -10,
      now: {
        gp: 60, pts: Math.round((shutdown ? 6 : 16) + rank * 1.5), toi: 60 * (900 + rank * 30), ppToi: 0,
        pkToi: 60 * (shutdown ? 60 + rank * 8 : rank * 2), plusMinus: Math.round((rank - 10) * 1.2) + (shutdown ? 3 : -3), saves: 0, shotsAgainst: 0,
      },
      last: null,
    })
  }
  return out
}

describe('a defenceman who defends', () => {
  it('prices close to a puck-mover of the same ability', () => {
    const inputs = blueLines()
    const priced = (rows: ProductionInput[], id: string): number => {
      const reads = buildProductionReads(rows)
      setProductionRead((p) => reads.get(p.id as string) ?? null)
      const v = Number(id.slice(1))
      return playerValue({ ...man(v, 24, 4), id: asPlayerId(id) })
    }
    const blind = inputs.map(({ defenceTilt: _t, ...rest }) => rest)
    let gap = 0
    let was = 0
    for (const v of [72, 74, 76, 78]) {
      gap += Math.abs(1 - priced(inputs, `s${v}`) / priced(inputs, `o${v}`)) / 4
      was += Math.abs(1 - priced(blind, `s${v}`) / priced(blind, `o${v}`)) / 4
    }
    expect(gap).toBeLessThan(0.25)
    expect(gap).toBeLessThan(was * 0.75)
  })

  it('never drags a puck-mover under what his points say', () => {
    const inputs = blueLines()
    const with_ = buildProductionReads(inputs)
    const without = buildProductionReads(inputs.map(({ defenceTilt: _t, ...rest }) => rest))
    for (const p of inputs) expect(with_.get(p.id)!.prodOvr).toBeGreaterThanOrEqual(without.get(p.id)!.prodOvr - 1e-9)
  })
})

/* ── the market ── */

const persona = (id: string): GmPersona => ({
  ...buildGmPersona({ seed: 1, teamId: id, year: 2026 }),
  aggression: 0.9, patience: 0.5, riskTolerance: 0.5, pickHoarding: 0.8, loyalty: 0.4, capDiscipline: 0.5, analyticsLean: 0.5,
})

/**
 * A contender at the cap wants a rental centre; the seller cannot keep any
 * salary, so money has to go back, and one defenceman's deal is the only one
 * that covers it.
 */
function rentalMarket(age: number): { deals: LeagueDeal[]; def: Player; buyer: Team; players: Map<PlayerId, Player> } {
  const line = (k: string, v: number, d: number): Player[] => [
    ...Array.from({ length: 13 }, (_, i) => makePlayer(`${k}f${i}`, v - (i >> 1), { position: i % 3 ? 'W' : 'C', age: 28, years: 3, salary: 2_000_000 })),
    ...Array.from({ length: d }, (_, i) => makePlayer(`${k}d${i}`, v - i, { position: 'D', age: 28, years: 3, salary: 2_000_000 })),
    ...Array.from({ length: 2 }, (_, i) => makePlayer(`${k}g${i}`, v - i * 3, { position: 'G', age: 28, years: 3, salary: 2_000_000 })),
  ]
  const buy = line('b', 74, 6)
  const sell = line('s', 70, 6)
  const def = makePlayer('young-d', 73, { position: 'D', age, years: 5, salary: 5_500_000 })
  const rental = makePlayer('rental-c', 84, { position: 'C', age: 29, years: 1, salary: 7_000_000 })
  const buyer = makeTeam('buy', [...buy, def])
  const seller = makeTeam('sel', [...sell, rental])
  buyer.finances.salaryCap = [...buy, def].reduce((s, p) => s + p.contract.salary, 0) + 2_000_000
  seller.finances.retained = [1, 2, 3].map((i) => ({ playerId: `gone${i}`, amount: 1, expiryYear: 2030 }))
  const players = new Map([...buy, def, ...sell, rental].map((p) => [p.id, p]))
  const teams = new Map<TeamId, Team>([[buyer.id, buyer], [seller.id, seller]])
  const clubs: MarketClub[] = [
    { team: buyer, persona: persona('buy'), posture: 'contend', strengthRank: 2 },
    { team: seller, persona: persona('sel'), posture: 'rebuild', strengthRank: 28 },
  ]
  const picks = ['buy', 'sel'].flatMap((t) => [2026, 2027, 2028].flatMap((y) => [1, 2, 3, 4, 5].map((r) => makePick(y, r, t))))
  const deals: LeagueDeal[] = []
  for (let i = 1; i <= 120; i++) {
    const d = generateLeagueDeal({ window: 'deadline', deadlineProximity: 1, teams, clubs, players, picks, rng: new Rng(i), floorOf: () => 0, prospectsOf: () => [] })
    if (d?.playerIds.includes(rental.id)) deals.push(d)
  }
  return { deals, def, buyer, players }
}

describe('never a throw-in', () => {
  it('a veteran goes back as the salary in a rental deal, a young regular does not', () => {
    const old = rentalMarket(30)
    expect(isYoungRegular(old.def, old.buyer, old.players)).toBe(false)
    expect(old.deals.some((d) => d.buyerPlayerIds?.includes(old.def.id))).toBe(true)
    const kid = rentalMarket(22)
    expect(isYoungRegular(kid.def, kid.buyer, kid.players)).toBe(true)
    expect(kid.deals.filter((d) => d.buyerPlayerIds?.includes(kid.def.id))).toEqual([])
  })

  it('the human GM gets the same no, and adding a man never turns a yes into one', () => {
    const { def, buyer, players } = rentalMarket(22)
    const room = { ...buyer, finances: { ...buyer.finances, salaryCap: buyer.finances.salaryCap + 40e6 } }
    const rental = makePlayer('rent-star', 86, { position: 'C', age: 28, years: 1, salary: fairSalaryFor(86) })
    const signed = makePlayer('signed-d', 80, { position: 'D', age: 27, years: 4, salary: fairSalaryFor(80) })
    const world = new Map(players).set(rental.id, rental).set(signed.id, signed)
    const ask = (give: Player[], betweenClubs = false, picks = [] as ReturnType<typeof makePick>[]) => evaluateProposal({
      give: { players: give, picks }, receive: { players: [def], picks: [] },
      partnerTeam: room, partnerPlayers: world, rng: new Rng(3), mood: 0, year: 2026,
      context: { posture: 'contend', deadlineProximity: 1 }, ...(betweenClubs ? { betweenClubs: true } : {}),
    })
    // Worth far more than him on paper, and still no: he is gone in July.
    expect(playerValue(rental)).toBeGreaterThan(playerValue(def) * 1.5)
    for (const between of [true, false]) expect(ask([rental], between).code).toBe('rental')
    expect(ask([rental]).counterAskValue).toBeGreaterThan(0)
    // A signed man of his class or better: judged on the price, as ever, with or without the rental.
    expect(ask([signed]).verdict).toBe('accept')
    expect(ask([signed, rental]).verdict).toBe('accept')
    // A veteran going out for the same rental is nobody's business but the price's.
    const vet = rentalMarket(30)
    const e = evaluateProposal({
      give: { players: [rental], picks: [] }, receive: { players: [vet.def], picks: [] },
      partnerTeam: { ...vet.buyer, finances: room.finances }, partnerPlayers: new Map(vet.players).set(rental.id, rental), rng: new Rng(3), mood: 0, year: 2026,
      context: { posture: 'contend', deadlineProximity: 1 },
    })
    expect(e.code).not.toBe('rental')
  })

  it('a signed-for-signed deal never meets the rule, whatever the price', () => {
    const { def, buyer, players } = rentalMarket(22)
    for (let v = 60; v <= 92; v += 2) for (const age of [21, 25, 29, 33]) for (const years of [2, 4, 6]) {
      const him = makePlayer('him', v, { position: 'D', age, years, salary: fairSalaryFor(v) })
      expect(youngForRental({ leaving: [def], arriving: { players: [him], picks: [] }, team: buyer, players: new Map(players).set(him.id, him), year: 2026 })).toBeNull()
    }
  })

  it('his own club will not send him and a first for a rental', () => {
    const { def, buyer, players } = rentalMarket(22)
    const rental = makePlayer('rent-c', 80, { position: 'C', age: 28, years: 1, salary: fairSalaryFor(80) })
    const room = { ...buyer, finances: { ...buyer.finances, salaryCap: buyer.finances.salaryCap + 20e6 } }
    const world = new Map(players).set(rental.id, rental)
    for (let seed = 1; seed <= 25; seed++) for (const betweenClubs of [true, false]) {
      const e = evaluateProposal({
        give: { players: [rental], picks: [] }, receive: { players: [def], picks: [makePick(2026, 1, 'buy')] },
        partnerTeam: room, partnerPlayers: world, rng: new Rng(seed), year: 2026,
        context: { posture: 'contend', deadlineProximity: 1 }, ...(betweenClubs ? { betweenClubs: true } : {}),
      })
      expect(e.verdict).not.toBe('accept')
    }
  })
})
