/**
 * What a real GM pays for age, term and dollars (owner, 2026-11-06).
 *
 * Shop Around exposed the shape: a 37-year-old drew a good young forward and a
 * 1st, and a man on $11M x 7 drew a 1st. Value now reads the deal: the man at a
 * fair price, less the dead money in his contract, season by season at the age
 * he will be. Run inside a Career so the league's pay scale is installed, the
 * way every real trade is.
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { DraftPick, Player, PlayerId, Team, TeamId } from '@domain'
import { Career } from '@engine/career/career'
import { ratedOverall } from '@engine/ratings/composites'
import { Rng } from '@engine/shared/rng'
import { isDumpable } from './aiMarket'
import {
  assetValueTier,
  contractBurden,
  describePlayerValue,
  evaluateProposal,
  fairSalaryFor,
  isRental,
  onIceValue,
  pickValue,
  playerValue,
  rosterCapUsed,
  solicitOffersForPlayer,
  type StoredTradeOffer,
} from './trades'

let teams: Map<TeamId, Team>
let players: Map<PlayerId, Player>
let picks: DraftPick[]
let home: Team
let base: { star: Player; scorer: Player; kid: Player }

const withDeal = (p: Player, age: number, salary: number, years: number): Player => ({
  ...p,
  age,
  injuryStatus: null,
  morale: 70,
  contract: { ...p.contract, salary, yearsRemaining: years, noTradeClause: false },
})

/** The best forward or defenceman nearest an overall, for building shapes from. */
const nearest = (pool: Player[], ovr: number): Player =>
  [...pool].sort((a, b) => Math.abs(ratedOverall(a) - ovr) - Math.abs(ratedOverall(b) - ovr))[0]!

function shop(target: Player): StoredTradeOffer[] {
  const world = new Map(players)
  world.set(target.id, target)
  const out: StoredTradeOffer[] = []
  for (let seed = 1; seed <= 6; seed++) {
    out.push(...solicitOffersForPlayer({
      target,
      userTeamId: home.id,
      teams,
      players: world,
      picks,
      rng: new Rng(seed),
      nextOfferId: () => `s${seed}`,
      expiresOnDay: 10,
      postureOf: () => 'contend',
      deadlineProximity: 0.5,
    }))
  }
  return out
}

const year = (): number => picks.reduce((m, p) => Math.min(m, p.year), Infinity)

/** What a club gets asked to do: take him, for `sweetener`, with `retained` kept. */
function clubsThatTakeHim(target: Player, sweetener: DraftPick[], retained = 0): number {
  const world = new Map(players)
  world.set(target.id, target)
  let yes = 0
  for (const club of teams.values()) {
    if (club.id === home.id) continue
    // The cap is its own gate; this asks about the value, so every club has room.
    const t = { ...club, finances: { ...club.finances, salaryCap: rosterCapUsed(club, world) + 40e6 } }
    const verdict = evaluateProposal({
      give: {
        players: [target],
        picks: sweetener,
        ...(retained > 0 ? { retainedAmounts: new Map([[target.id as string, retained]]) } : {}),
      },
      receive: { players: [], picks: [] },
      partnerTeam: t,
      partnerPlayers: world,
      rng: new Rng(5),
      context: { posture: 'rebuild', deadlineProximity: 0 },
      year: year(),
    })
    if (verdict.verdict === 'accept') yes++
  }
  return yes
}

beforeAll(() => {
  const data = generateLeague({ seed: 2029 })
  const career = new Career(data, 2029, data.league.teams[3]!) as unknown as { picks: DraftPick[] }
  picks = career.picks
  players = data.players
  teams = new Map(data.league.teams.map((id) => [id, data.teams.get(id)!]))
  home = teams.get(data.league.teams[0]!)!
  const skaters = data.league.teams
    .flatMap((id) => data.teams.get(id)!.roster.map((p) => data.players.get(p)!))
    .filter((p) => p.position !== 'G')
  base = {
    star: nearest(skaters, 84),
    scorer: nearest(skaters, 78),
    kid: nearest(skaters.filter((p) => p.age <= 22), 74),
  }
})

describe('the old star (Karlsson: 37, drew a young forward and a 1st)', () => {
  const shapes = (): Player[] => {
    const fair = fairSalaryFor(ratedOverall(base.star))
    return [withDeal(base.star, 37, fair * 0.7, 1), withDeal(base.star, 37, fair * 0.7, 2)]
  }

  it('is a rental at any term, priced under a mid 1st', () => {
    for (const old of shapes()) {
      expect(isRental(old)).toBe(true)
      expect(playerValue(old)).toBeLessThan(28)
    }
  })

  it('never draws a young regular and a 1st, and never two 1sts', () => {
    for (const old of shapes()) {
      for (const offer of shop(old)) {
        const youngRegular = offer.userReceivesPlayerIds
          .map((id) => players.get(id)!)
          .some((p) => p.age <= 24 && ratedOverall(p) >= 70)
        const firsts = offer.userReceivesPicks.filter((p) => p.round === 1).length
        expect(youngRegular && firsts > 0, offer.message).toBe(false)
        expect(firsts, offer.message).toBeLessThanOrEqual(1)
      }
    }
  })

  it('is worth well under the same man at 27', () => {
    const fair = fairSalaryFor(ratedOverall(base.star))
    expect(playerValue(withDeal(base.star, 37, fair, 1))).toBeLessThan(playerValue(withDeal(base.star, 27, fair, 3)) * 0.2)
  })
})

describe('the overpaid long deal (Dorofeyev: $11M x 7 drew a 1st)', () => {
  const shape = (): Player => {
    const fair = fairSalaryFor(ratedOverall(base.scorer))
    return withDeal(base.scorer, 27, fair * 1.6, 6)
  }

  it('is a negative asset that still reads as a useful player', () => {
    expect(playerValue(shape())).toBeLessThan(0)
    expect(onIceValue(shape())).toBeGreaterThan(15)
    expect(assetValueTier(playerValue(shape())).label).toBe('Bad contract')
    expect(describePlayerValue(shape()).drivers.map((d) => d.label)).toContain('The deal outweighs the player')
  })

  it('draws no offers', () => {
    expect(shop(shape())).toEqual([])
  })

  it('nobody takes him for free, a sweetener or retained salary moves him', () => {
    const man = shape()
    const best = picks
      .filter((p) => p.ownerTeamId === home.id && p.round === 1)
      .sort((a, b) => a.year - b.year)
      .slice(0, 1)
    expect(best.length).toBe(1)
    expect(pickValue(best[0]!, { year: year() })).toBeGreaterThan(-playerValue(man))
    expect(clubsThatTakeHim(man, [])).toBe(0)
    expect(clubsThatTakeHim(man, best)).toBeGreaterThan(0)
    expect(clubsThatTakeHim(man, [], man.contract.salary * 0.5)).toBeGreaterThan(0)
  })

  it('is still no cap dump: nobody pays a 1st to give away a prime scorer', () => {
    expect(isDumpable(shape())).toBe(false)
  })
})

describe('term on an ageing player', () => {
  it('the same deal costs nothing at 28 and is a mortgage at 34', () => {
    const fair = fairSalaryFor(ratedOverall(base.scorer))
    expect(contractBurden(withDeal(base.scorer, 28, fair, 5))).toBe(0)
    expect(contractBurden(withDeal(base.scorer, 34, fair, 5))).toBeGreaterThan(5)
  })
})

describe('what must keep or gain value', () => {
  it('a prime player on a fair deal carries no contract drag and still draws real bids', () => {
    const fair = fairSalaryFor(ratedOverall(base.star))
    const man = withDeal(base.star, 26, fair, 4)
    expect(playerValue(man)).toBeCloseTo(onIceValue(man), 5)
    expect(contractBurden(man)).toBe(0)
    const offers = shop(man)
    expect(offers.length).toBeGreaterThan(0)
    expect(offers.some((o) => o.userReceivesPicks.some((p) => p.round === 1) || o.userReceivesPlayerIds.length > 0)).toBe(true)
  })

  it('a bargain deal is worth more than the same man at market', () => {
    const fair = fairSalaryFor(ratedOverall(base.scorer))
    expect(playerValue(withDeal(base.scorer, 25, fair * 0.4, 4))).toBeGreaterThan(playerValue(withDeal(base.scorer, 25, fair, 4)) * 1.15)
  })

  it('the last year of an entry deal is control, not a rental', () => {
    const elc = withDeal(base.kid, 20, 950_000, 1)
    expect(isRental(elc)).toBe(false)
    const ufa = withDeal(base.kid, 29, 950_000, 1)
    expect(isRental(ufa)).toBe(true)
    expect(playerValue(elc)).toBeGreaterThan(playerValue(withDeal(base.kid, 20, fairSalaryFor(ratedOverall(base.kid)), 1)))
  })
})
