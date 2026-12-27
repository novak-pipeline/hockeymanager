import { describe, expect, it } from 'vitest'
import {
  asPlayerId,
  asTeamId,
  type DraftPick,
  type Player,
  type PlayerId,
  type Team,
  type TeamId
} from '@domain'
import { overall } from '@engine/ratings/composites'
import { Rng, deriveSeed } from '@engine/shared/rng'
import {
  assetValue,
  buildTeamProfile,
  canRetain,
  clubDepthOf,
  clubPickValue,
  arrivalValue,
  keepValue,
  lensNeeds,
  defaultPostureFor,
  type ClubLens,
  describePickValue,
  describePlayerValue,
  evaluateProposal,
  executeTrade,
  generateAiOffers,
  generateAiAiTrade,
  perriPickValue,
  pickValue,
  playerValue,
  retentionCapSplit,
  rosterCapUsed,
  teamPhilosophy,
  type StoredTradeOffer
} from './trades'

import { makePlayer, makeTeam, makePick, rawAttrs } from './trades.test.fixtures'
void rawAttrs

/* ────────────────────────── playerValue ────────────────────────── */

describe('playerValue', () => {
  it('scales exponentially with overall — stars are disproportionately valuable', () => {
    const v70 = playerValue(makePlayer('a', 70))
    const v80 = playerValue(makePlayer('b', 80))
    const v90 = playerValue(makePlayer('c', 90))
    expect(v80).toBeGreaterThan(1.7 * v70)
    expect(v90).toBeGreaterThan(2.3 * v80)
    expect(v90).toBeGreaterThan(3 * playerValue(makePlayer('d', 75)))
  })

  it('peaks in the 23–27 prime and decays for veterans', () => {
    const at = (age: number, v = 80, years?: number): number => playerValue(makePlayer('p', v, { age, ...(years ? { years } : {}) }))
    expect(at(25)).toBeGreaterThan(at(30))
    expect(at(30)).toBeGreaterThan(at(35))
    // The kid's discount is for a man who is not a regular yet. One who is
    // already an 80 is worth no less for being 20 (docs/VALUE.md, 2026-12-27).
    expect(at(25, 62)).toBeGreaterThan(at(20, 62))
    expect(at(20)).toBeGreaterThanOrEqual(at(25))
    // The prime itself is flat; years in hand are what tell a skater of 23 from one of 27.
    const goalie = (age: number): number => playerValue(makePlayer('g', 80, { age, position: 'G' }))
    expect(goalie(23)).toBeCloseTo(goalie(27), 6)
    expect(at(23, 80, 5)).toBeGreaterThan(at(27, 80, 5))
  })

  it('prices in potential upside for U24 players only', () => {
    const prospect = playerValue(makePlayer('p', 65, { age: 19, potential: 90 }))
    const capped = playerValue(makePlayer('p', 65, { age: 19, potential: 65 }))
    expect(prospect).toBeGreaterThan(capped * 1.3)

    const vet = playerValue(makePlayer('p', 65, { age: 28, potential: 90 }))
    const vetCapped = playerValue(makePlayer('p', 65, { age: 28, potential: 65 }))
    expect(vet).toBeCloseTo(vetCapped, 6)
  })

  it('applies contract drag — cheap deals add value, overpays subtract', () => {
    const cheap = playerValue(makePlayer('p', 80, { salary: 1_000_000 }))
    const fair = playerValue(makePlayer('p', 80, { salary: 5_000_000 }))
    const overpaid = playerValue(makePlayer('p', 80, { salary: 12_000_000 }))
    expect(cheap).toBeGreaterThan(fair)
    expect(fair).toBeGreaterThan(overpaid)
  })

  it('discounts slightly for injury and poor morale', () => {
    const healthy = playerValue(makePlayer('p', 78))
    const injured = playerValue(makePlayer('p', 78, { injuryGames: 10 }))
    expect(injured).toBeLessThan(healthy)
    expect(injured).toBeGreaterThan(healthy * 0.75)

    const grumpy = playerValue(makePlayer('p', 78, { morale: 10 }))
    expect(grumpy).toBeLessThan(healthy)
    expect(grumpy).toBeGreaterThan(healthy * 0.9)
  })
})

/* ────────────────────────── pickValue ────────────────────────── */

describe('pickValue', () => {
  it('values round 1 above round 2 and later rounds', () => {
    const r1 = pickValue(makePick(2026, 1, 't1'), { year: 2026 })
    const r2 = pickValue(makePick(2026, 2, 't1'), { year: 2026 })
    const r4 = pickValue(makePick(2026, 4, 't1'), { year: 2026 })
    // Perri power-law: r1/r2 ≈ 1.66, r1/r4 ≈ 2.45 (gradual decay by round)
    expect(r1).toBeGreaterThan(r2)
    expect(r2).toBeGreaterThan(r4)
    expect(r1).toBeGreaterThan(r4 * 2)
  })

  it('discounts future years', () => {
    const now = pickValue(makePick(2026, 1, 't1'), { year: 2026 })
    const later = pickValue(makePick(2028, 1, 't1'), { year: 2026 })
    expect(later).toBeLessThan(0.75 * now)
  })

  it('boosts picks originating from weak teams, mostly in round 1', () => {
    const strong = pickValue(makePick(2026, 1, 't1'), { year: 2026, teamStrengthRank: 1 })
    const weak = pickValue(makePick(2026, 1, 't1'), { year: 2026, teamStrengthRank: 16 })
    expect(weak).toBeGreaterThan(strong)

    const strongR3 = pickValue(makePick(2026, 3, 't1'), { year: 2026, teamStrengthRank: 1 })
    const weakR3 = pickValue(makePick(2026, 3, 't1'), { year: 2026, teamStrengthRank: 16 })
    expect(weak / strong).toBeGreaterThan(weakR3 / strongR3)
  })
})

/* ──────────────────── unified assetValue + calibration ──────────────────── */

describe('assetValue (one currency)', () => {
  it('delegates to playerValue / pickValue exactly', () => {
    const p = makePlayer('p', 80, { position: 'D', age: 26 })
    expect(assetValue({ kind: 'player', player: p }, { year: 2026 })).toBe(playerValue(p))
    const pk = makePick(2026, 1, 't1')
    expect(assetValue({ kind: 'pick', pick: pk }, { year: 2026 })).toBe(pickValue(pk, { year: 2026 }))
    expect(assetValue({ kind: 'pick', pick: pk }, { year: 2026, teamStrengthRank: 30 })).toBe(
      pickValue(pk, { year: 2026, teamStrengthRank: 30 }),
    )
  })

  it('CALIBRATION: a mid UFA-bound centre is a 2nd/3rd, NOT two first-round picks', () => {
    // The reported bug: "PHI send C Wennberg to OTT for a 2028 1st and a 2029
    // 1st". A middling, expiring centre must never price near two 1sts.
    const midC = makePlayer('wennberg', 76, { position: 'C', age: 30, years: 1, salary: 5_000_000 })
    const v = playerValue(midC)
    const mid1st = perriPickValue(16)   // ≈ 27.9
    const second = perriPickValue(48)   // ≈ 16.8
    const third = perriPickValue(80)    // ≈ 13.3
    // Priced in the 2nd/3rd neighbourhood (roughly a 4th up to a late 1st) …
    expect(v).toBeGreaterThan(perriPickValue(140))
    expect(v).toBeLessThan(mid1st)
    // … within a country mile of a single mid 1st, and NOWHERE NEAR two of them.
    expect(v).toBeLessThan(2 * perriPickValue(32))
    // Concretely: closer to a 2nd/3rd than to a 1st.
    expect(Math.abs(v - (second + third) / 2)).toBeLessThan(Math.abs(v - mid1st))
  })

  it('CALIBRATION: term is the lever — the same centre with years is worth clearly more', () => {
    const rental = playerValue(makePlayer('c', 76, { position: 'C', age: 30, years: 1, salary: 5_000_000 }))
    const controllable = playerValue(makePlayer('c', 76, { position: 'C', age: 30, years: 4, salary: 5_000_000 }))
    expect(controllable).toBeGreaterThan(rental * 1.3)
  })

  it('CALIBRATION: a true 1st ≈ a 25-goal scorer with term / a top-pair D', () => {
    const mid1st = perriPickValue(16) // ≈ 27.9
    // A 25-goal scorer with term (good top-six winger, prime, multi-year).
    const scorer = playerValue(makePlayer('sc', 79, { position: 'W', age: 26, years: 4, salary: 5_500_000 }))
    // A top-pair defenceman with term.
    const topD = playerValue(makePlayer('d', 80, { position: 'D', age: 26, years: 4, salary: 6_000_000 }))
    // Both land in the "one-to-two-and-a-half first-rounders" band — a premium
    // (but not superstar) asset — rather than the 3–4× a first that even middling
    // players fetched on the old, over-hot player scale.
    for (const val of [scorer, topD]) {
      expect(val).toBeGreaterThan(mid1st * 0.7)
      expect(val).toBeLessThan(mid1st * 2.6)
    }
  })

  it('CALIBRATION: an AI-AI deal never sends a mid rental centre for two 1sts', () => {
    // Rebuilder t2 holds a mid UFA-bound centre; contenders hold plenty of picks
    // including multiple firsts. The vet's return must never be two 1st-rounders.
    const teams = new Map<TeamId, Team>()
    const players = new Map<PlayerId, Player>()
    const mk = (teamId: string, strength: number, midC?: boolean): void => {
      const roster: Player[] = []
      for (let i = 0; i < 14; i++) roster.push(makePlayer(`${teamId}f${i}`, strength - i, { position: i % 3 === 0 ? 'C' : 'W' }))
      for (let i = 0; i < 6; i++) roster.push(makePlayer(`${teamId}d${i}`, strength - 2 - i, { position: 'D' }))
      for (let i = 0; i < 2; i++) roster.push(makePlayer(`${teamId}g${i}`, strength - 4 - i, { position: 'G' }))
      if (midC) roster[13] = makePlayer('mid-rental-c', 76, { position: 'C', age: 30, years: 1, salary: 5_000_000 })
      for (const p of roster) players.set(p.id, p)
      teams.set(asTeamId(teamId), makeTeam(teamId, roster))
    }
    mk('u1', 70); mk('t2', 58, true); mk('t3', 75); mk('t4', 74)
    const picks: DraftPick[] = []
    for (const owner of ['t3', 't4']) {
      for (const year of [2027, 2028, 2029]) for (let round = 1; round <= 3; round++) {
        picks.push({ year, round, originalTeamId: asTeamId(owner), ownerTeamId: asTeamId(owner) })
      }
    }
    const postureOf = (tid: TeamId): 'contend' | 'retool' | 'rebuild' =>
      (tid as string) === 't2' ? 'rebuild' : (tid as string) === 'u1' ? 'retool' : 'contend'

    let dealsWithMidC = 0
    for (let day = 1; day <= 600; day++) {
      const deal = generateAiAiTrade({
        day, userTeamId: asTeamId('u1'), teams, players, picks,
        rng: new Rng(deriveSeed(2029, day)), postureOf,
      })
      if (!deal || (deal.playerIds[0] as string) !== 'mid-rental-c') continue
      dealsWithMidC++
      const firsts = deal.picks.filter((p) => p.round === 1).length
      expect(firsts).toBeLessThanOrEqual(1) // never two 1sts for a mid rental
    }
    // The scenario actually fires (otherwise the assertion above is vacuous).
    expect(dealsWithMidC).toBeGreaterThan(0)
  })
})

/* ────────────────────────── describe* (builder wrappers) ────────────────────────── */

describe('describePlayerValue / describePickValue', () => {
  it('the builder value is byte-identical to the AI value (no override)', () => {
    for (const [ovr, age] of [[90, 25], [78, 22], [65, 33], [55, 19]] as const) {
      const p = makePlayer(`p${ovr}-${age}`, ovr, { age })
      expect(describePlayerValue(p).value).toBe(playerValue(p))
    }
    const args = { year: 2026 }
    for (const round of [1, 2, 4, 7]) {
      const pk = makePick(2026, round, 't1')
      expect(describePickValue(pk, args).value).toBe(pickValue(pk, args))
    }
  })

  it('a fog override lowers the shown value without touching playerValue', () => {
    const star = makePlayer('star', 88, { age: 26 })
    const fogged = describePlayerValue(star, 74) // scouts guess him lower
    expect(fogged.value).toBeLessThan(playerValue(star))
    // playerValue itself is unaffected by the override path
    expect(playerValue(star)).toBe(describePlayerValue(star).value)
  })

  it('surfaces human-readable drivers for both kinds', () => {
    const p = makePlayer('p', 88, { age: 24 })
    const pd = describePlayerValue(p)
    expect(pd.drivers.length).toBeGreaterThan(0)
    // Owner rule: the tier in words, never the hidden overall.
    expect(pd.drivers.some((d) => d.label === 'Elite player')).toBe(true)
    expect(pd.drivers.some((d) => /OVR|\b88\b/.test(d.label))).toBe(false)

    const pkd = describePickValue(makePick(2027, 1, 't1'), { year: 2026 })
    expect(pkd.drivers.some((d) => d.label.includes('pick'))).toBe(true)
    // future pick carries a discount driver
    expect(pkd.drivers.some((d) => /discount/i.test(d.label))).toBe(true)
  })
})

/* ────────────────────────── evaluateProposal ────────────────────────── */

function partnerFixture(opts: { capUsed?: number } = {}): {
  partnerTeam: Team
  partnerPlayers: Map<PlayerId, Player>
} {
  // When a target cap hit is requested, distribute it across the roster so the
  // ACTUAL roster salaries sum to it — evaluateProposal reads the live roster,
  // not the cached capUsed field (which can go stale in a real career).
  const per = opts.capUsed === undefined ? undefined : Math.floor(opts.capUsed / 15)
  const salOpt = (): { salary?: number } => (per === undefined ? {} : { salary: per })
  const roster: Player[] = []
  for (let i = 0; i < 8; i++) roster.push(makePlayer(`pp-f${i}`, 70, { position: i < 3 ? 'C' : 'W', ...salOpt() }))
  for (let i = 0; i < 5; i++) roster.push(makePlayer(`pp-d${i}`, 68, { position: 'D', ...salOpt() }))
  for (let i = 0; i < 2; i++) roster.push(makePlayer(`pp-g${i}`, 70, { position: 'G', ...salOpt() }))
  if (opts.capUsed !== undefined) {
    const sum = roster.reduce((s, p) => s + p.contract.salary, 0)
    roster[roster.length - 1]!.contract.salary += opts.capUsed - sum // absorb rounding
  }
  const partnerTeam = makeTeam('pt', roster, opts.capUsed === undefined ? {} : { capUsed: opts.capUsed })
  return { partnerTeam, partnerPlayers: new Map(roster.map((p) => [p.id, p])) }
}

describe('evaluateProposal', () => {
  it('auto-rejects any deal containing a no-trade-clause player', () => {
    const { partnerTeam, partnerPlayers } = partnerFixture()
    const ntcPlayer = makePlayer('star', 90, { ntc: true })
    // Pure gift apart from the clause — value alone would be an easy accept.
    const result = evaluateProposal({
      give: { players: [ntcPlayer], picks: [makePick(2026, 1, 'u')] },
      receive: { players: [], picks: [] },
      partnerTeam,
      partnerPlayers,
      rng: new Rng(1)
    })
    expect(result.verdict).toBe('reject')
    expect(result.message).toMatch(/no-trade/i)
  })

  it('rejects when the swap would put the partner over the cap', () => {
    const { partnerTeam, partnerPlayers } = partnerFixture({ capUsed: 87_000_000 })
    const result = evaluateProposal({
      give: { players: [makePlayer('big', 85, { salary: 6_000_000 })], picks: [] },
      receive: { players: [], picks: [] },
      partnerTeam,
      partnerPlayers,
      rng: new Rng(1)
    })
    expect(result.verdict).toBe('reject')
    expect(result.message).toMatch(/cap/i)
  })

  it('does NOT reject on cap when the deal SHEDS salary for a near-cap partner', () => {
    // #178: partner at the cap trades OUT an expensive player and takes back a
    // cheaper one — net cap DROPS, so cap must never be the reason to reject.
    const { partnerTeam, partnerPlayers } = partnerFixture({ capUsed: 88_000_000 })
    const pricey = partnerPlayers.get([...partnerPlayers.keys()][0]!)!
    pricey.contract.salary = 6_000_000 // the player the partner sends out
    partnerTeam.finances.capUsed = partnerTeam.roster.reduce((s, id) => s + (partnerPlayers.get(id)?.contract.salary ?? 0), 0)
    const result = evaluateProposal({
      give: { players: [makePlayer('cheapie', 82, { salary: 1_000_000 })], picks: [] },
      receive: { players: [pricey], picks: [] },
      partnerTeam,
      partnerPlayers,
      rng: new Rng(1),
    })
    expect(result.message ?? '').not.toMatch(/salary cap/i)
  })

  it('relationship eases or hardens the ask (neutral default unchanged)', () => {
    const rank = (v: string): number => (v === 'accept' ? 2 : v === 'counter' ? 1 : 0)
    const deal = (relationship: number | undefined, seed: number) => {
      const { partnerTeam, partnerPlayers } = partnerFixture()
      return evaluateProposal({
        // A near-even one-for-one swap so the relationship nudge can tip the verdict.
        give: { players: [makePlayer('give-w', 73, { position: 'W' })], picks: [] },
        receive: { players: [makePlayer('recv-w', 72, { position: 'W' })], picks: [] },
        partnerTeam,
        partnerPlayers,
        rng: new Rng(seed),
        ...(relationship === undefined ? {} : { relationship }),
      }).verdict
    }
    // Neutral (50) is identical to omitting the field — byte-compatible default.
    expect(deal(50, 5)).toBe(deal(undefined, 5))
    // Swept across the mood distribution rather than pinned to one seed: a
    // friendlier club is never harder to deal with, and on some moods it is
    // genuinely easier.
    let strictlyBetter = 0
    for (let seed = 1; seed <= 20; seed++) {
      const friendly = rank(deal(100, seed))
      const hostile = rank(deal(0, seed))
      expect(friendly).toBeGreaterThanOrEqual(hostile)
      if (friendly > hostile) strictlyBetter++
    }
    expect(strictlyBetter).toBeGreaterThan(0)
  })

  it('accepts when the partner clearly gains value', () => {
    const { partnerTeam, partnerPlayers } = partnerFixture()
    for (let seed = 1; seed <= 20; seed++) {
      const result = evaluateProposal({
        give: { players: [], picks: [makePick(2026, 1, 'u'), makePick(2026, 2, 'u')] },
        receive: { players: [], picks: [makePick(2026, 1, 'pt')] },
        partnerTeam,
        partnerPlayers,
        rng: new Rng(seed)
      })
      expect(result.verdict).toBe('accept')
      expect(result.counterAskValue).toBe(0)
    }
  })

  it('counters when the offer is close but short', () => {
    const { partnerTeam, partnerPlayers } = partnerFixture()
    for (let seed = 1; seed <= 20; seed++) {
      // Perri curve, pick-only (so the club's lens multipliers cancel on both
      // sides). Firsts and seconds are quality and add up on the same gentle
      // ladder on both sides (2026-12: they used to be consolidated harder
      // coming in than going out, so two 1sts and a 7th for two 1sts was
      // "short"). A 1st and NEXT year's 2nd for a 1st and this year's 2nd:
      // gain = r1 + 0.9·(0.82·r2) ≈ 40.5; loss = r1 + 0.9·r2 ≈ 43.3 → 0.935.
      // Counter zone: ratio in [threshold-0.15, threshold) = worst case
      // [0.84, 0.99) … [0.92, 1.07). 0.935 sits inside for every seed.
      const result = evaluateProposal({
        give: { players: [], picks: [makePick(2026, 1, 'u'), makePick(2027, 2, 'u')] },
        receive: { players: [], picks: [makePick(2026, 1, 'pt'), makePick(2026, 2, 'pt')] },
        partnerTeam,
        partnerPlayers,
        rng: new Rng(seed)
      })
      expect(result.verdict).toBe('counter')
      expect(result.counterAskValue).toBeGreaterThan(0)
      // Said in pick currency, never as a percentage.
      expect(result.message).not.toMatch(/%/)
      expect(result.message).toMatch(/pick|prospect|player/)
    }
  })

  it('rejects lopsided offers with a message naming the gap', () => {
    const { partnerTeam, partnerPlayers } = partnerFixture()
    for (let seed = 1; seed <= 20; seed++) {
      const result = evaluateProposal({
        give: { players: [], picks: [makePick(2026, 2, 'u')] },
        receive: { players: [], picks: [makePick(2026, 1, 'pt')] },
        partnerTeam,
        partnerPlayers,
        rng: new Rng(seed)
      })
      expect(result.verdict).toBe('reject')
      expect(result.counterAskValue).toBeGreaterThan(0)
      expect(result.message).not.toMatch(/%/)
      expect(result.message).toMatch(/pick|prospect|player/)
    }
  })

  it('is deterministic for a given seed', () => {
    const { partnerTeam, partnerPlayers } = partnerFixture()
    const run = (): unknown =>
      evaluateProposal({
        give: { players: [makePlayer('g1', 76)], picks: [makePick(2027, 2, 'u')] },
        receive: { players: [partnerPlayers.get(asPlayerId('pp-f0'))!], picks: [] },
        partnerTeam,
        partnerPlayers,
        rng: new Rng(42)
      })
    expect(JSON.stringify(run())).toBe(JSON.stringify(run()))
  })
})

/* ────────────────────────── executeTrade ────────────────────────── */

describe('executeTrade', () => {
  function tradeFixture(): {
    teams: Map<TeamId, Team>
    players: Map<PlayerId, Player>
    allPicks: DraftPick[]
    a1: Player
    b1: Player
  } {
    const a1 = makePlayer('a1', 80, { salary: 7_000_000 })
    const a2 = makePlayer('a2', 70, { salary: 3_000_000 })
    const b1 = makePlayer('b1', 75, { salary: 5_000_000 })
    const b2 = makePlayer('b2', 65, { salary: 2_000_000 })
    const teamA = makeTeam('ta', [a1, a2])
    const teamB = makeTeam('tb', [b1, b2])
    const teams = new Map<TeamId, Team>([
      [teamA.id, teamA],
      [teamB.id, teamB]
    ])
    const players = new Map<PlayerId, Player>([a1, a2, b1, b2].map((p) => [p.id, p]))
    const allPicks = [makePick(2026, 1, 'ta'), makePick(2026, 1, 'tb'), makePick(2027, 2, 'ta')]
    return { teams, players, allPicks, a1, b1 }
  }

  it('moves players, reassigns pick ownership, and recomputes both caps', () => {
    const { teams, players, allPicks, a1, b1 } = tradeFixture()
    const teamA = teams.get(asTeamId('ta'))!
    const teamB = teams.get(asTeamId('tb'))!
    const linesBefore = JSON.stringify([teamA.lines, teamB.lines])

    executeTrade({
      teams,
      players,
      teamA: teamA.id,
      teamB: teamB.id,
      aGivesPlayerIds: [a1.id],
      // Pass a structural copy: matching must not rely on object identity.
      aGivesPicks: [{ ...allPicks[0] }],
      bGivesPlayerIds: [b1.id],
      bGivesPicks: [],
      allPicks
    })

    expect(teamA.roster).not.toContain(a1.id)
    expect(teamA.roster).toContain(b1.id)
    expect(teamB.roster).not.toContain(b1.id)
    expect(teamB.roster).toContain(a1.id)

    expect(allPicks[0].ownerTeamId).toBe(teamB.id)
    expect(allPicks[1].ownerTeamId).toBe(teamB.id)
    expect(allPicks[2].ownerTeamId).toBe(teamA.id)

    // a2 (3M) + b1 (5M) and b2 (2M) + a1 (7M).
    expect(teamA.finances.capUsed).toBe(8_000_000)
    expect(teamB.finances.capUsed).toBe(9_000_000)

    expect(JSON.stringify([teamA.lines, teamB.lines])).toBe(linesBefore)
  })

  it('throws when a player is not on the stated roster, mutating nothing', () => {
    const { teams, players, allPicks, b1 } = tradeFixture()
    const before = JSON.stringify([...teams.values()].map((t) => t.roster))
    expect(() =>
      executeTrade({
        teams,
        players,
        teamA: asTeamId('ta'),
        teamB: asTeamId('tb'),
        aGivesPlayerIds: [asPlayerId('not-here')],
        aGivesPicks: [],
        bGivesPlayerIds: [b1.id],
        bGivesPicks: [],
        allPicks
      })
    ).toThrow(/roster/)
    expect(JSON.stringify([...teams.values()].map((t) => t.roster))).toBe(before)
  })

  it('throws when a team trades a pick it does not own', () => {
    const { teams, players, allPicks, a1, b1 } = tradeFixture()
    expect(() =>
      executeTrade({
        teams,
        players,
        teamA: asTeamId('ta'),
        teamB: asTeamId('tb'),
        aGivesPlayerIds: [a1.id],
        aGivesPicks: [makePick(2026, 1, 'tb')], // owned by B, not A
        bGivesPlayerIds: [b1.id],
        bGivesPicks: [],
        allPicks
      })
    ).toThrow(/own/)
  })
})

/* ────────────────────────── generateAiOffers ────────────────────────── */

function leagueFixture(): {
  teams: Map<TeamId, Team>
  players: Map<PlayerId, Player>
  picks: DraftPick[]
  userTeamId: TeamId
} {
  const teams = new Map<TeamId, Team>()
  const players = new Map<PlayerId, Player>()
  const picks: DraftPick[] = []
  const salaryFor = (v: number): number => 1_000_000 + Math.max(0, v - 50) * 200_000

  // Per-group offsets give each AI club a distinct weakness; the user club
  // (t1) is strongest everywhere so AI clubs covet its players.
  const specs = [
    { id: 't1', f: 0, d: 0, g: 0 },
    { id: 't2', f: -2, d: -10, g: -2 },
    { id: 't3', f: -12, d: -4, g: -4 },
    { id: 't4', f: -6, d: -6, g: -14 }
  ]
  const F_BASE = [78, 74, 70, 67, 64, 60]
  const D_BASE = [75, 70, 66, 62]
  const G_BASE = [72, 65]

  for (const spec of specs) {
    const roster: Player[] = []
    F_BASE.forEach((v, i) =>
      roster.push(
        makePlayer(`${spec.id}f${i}`, v + spec.f, {
          position: i < 2 ? 'C' : 'W',
          salary: salaryFor(v + spec.f)
        })
      )
    )
    D_BASE.forEach((v, i) =>
      roster.push(makePlayer(`${spec.id}d${i}`, v + spec.d, { position: 'D', salary: salaryFor(v + spec.d) }))
    )
    G_BASE.forEach((v, i) =>
      roster.push(makePlayer(`${spec.id}g${i}`, v + spec.g, { position: 'G', salary: salaryFor(v + spec.g) }))
    )
    // Real depth behind them: a club down to six forwards can never spare one,
    // and a bidder's own book says so before it offers a man (evaluateProposal).
    for (let i = 0; i < 6; i++) {
      roster.push(makePlayer(`${spec.id}x${i}`, 57 + spec.f, { position: 'W', salary: salaryFor(57 + spec.f) }))
    }
    for (let i = 0; i < 2; i++) {
      roster.push(makePlayer(`${spec.id}y${i}`, 58 + spec.d, { position: 'D', salary: salaryFor(58 + spec.d) }))
    }
    for (const p of roster) players.set(p.id, p)
    teams.set(asTeamId(spec.id), makeTeam(spec.id, roster))
    for (const year of [2026, 2027]) {
      for (const round of [1, 2, 3]) picks.push(makePick(year, round, spec.id))
    }
  }
  return { teams, players, picks, userTeamId: asTeamId('t1') }
}

/** Mirror of the engine's strength ranking so pick values can be recomputed exactly. */
function strengthRanks(teams: Map<TeamId, Team>, players: Map<PlayerId, Player>): Map<TeamId, number> {
  const means: Array<[TeamId, number]> = []
  for (const t of teams.values()) {
    const ovrs = t.roster.map((id) => players.get(id)!).map((p) => overall(p.composites, p.position))
    means.push([t.id, ovrs.reduce((a, b) => a + b, 0) / ovrs.length])
  }
  means.sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))
  return new Map(means.map(([id], i) => [id, i + 1]))
}

function collectOffers(days: number, baseSeed: number): StoredTradeOffer[] {
  const { teams, players, picks, userTeamId } = leagueFixture()
  const offers: StoredTradeOffer[] = []
  let counter = 0
  for (let day = 1; day <= days; day++) {
    const got = generateAiOffers({
      day,
      userTeamId,
      teams,
      players,
      picks,
      rng: new Rng(deriveSeed(baseSeed, day)),
      nextOfferId: () => `offer-${++counter}`
    })
    expect(got.length).toBeLessThanOrEqual(1)
    offers.push(...got)
  }
  return offers
}

describe('generateAiOffers', () => {
  it('produces offers at roughly a 1-in-8 match-day rate', () => {
    const offers = collectOffers(400, 9001)
    expect(offers.length).toBeGreaterThanOrEqual(20)
    expect(offers.length).toBeLessThanOrEqual(90)
  })

  it('offers are structurally valid and value-rational', () => {
    const { teams, players, picks, userTeamId } = leagueFixture()
    const ranks = strengthRanks(teams, players)
    const user = teams.get(userTeamId)!
    const offers: StoredTradeOffer[] = []
    let counter = 0
    for (let day = 1; day <= 400; day++) {
      offers.push(
        ...generateAiOffers({
          day,
          userTeamId,
          teams,
          players,
          picks,
          rng: new Rng(deriveSeed(7, day)),
          nextOfferId: () => `offer-${++counter}`
        }).map((o) => ({ ...o, day }) as StoredTradeOffer & { day: number })
      )
    }
    expect(offers.length).toBeGreaterThan(0)

    for (const offer of offers as Array<StoredTradeOffer & { day: number }>) {
      expect(offer.partnerTeamId).not.toBe(userTeamId)
      const partner = teams.get(offer.partnerTeamId)!

      expect(offer.userGivesPlayerIds.length).toBeGreaterThan(0)
      for (const id of offer.userGivesPlayerIds) {
        expect(user.roster).toContain(id)
        expect(players.get(id)!.contract.noTradeClause).toBe(false)
      }
      for (const id of offer.userReceivesPlayerIds) expect(partner.roster).toContain(id)
      for (const pick of offer.userReceivesPicks) expect(pick.ownerTeamId).toBe(partner.id)

      expect(offer.expiresOnDay - offer.day).toBeGreaterThanOrEqual(6)
      expect(offer.expiresOnDay - offer.day).toBeLessThanOrEqual(8)
      expect(offer.message.length).toBeGreaterThan(0)

      // Rationality is judged on the OFFERING CLUB'S book, not the market's —
      // a club that rates a player above market pays above market, and that is
      // the whole point of the per-club lens. What must never happen is a club
      // being irrational by its OWN valuation.
      const phil = teamPhilosophy(partner.id)
      const lens: ClubLens = {
        philosophy: phil,
        posture: defaultPostureFor(phil),
        depth: clubDepthOf(partner, players),
        capSpace: partner.finances.salaryCap - rosterCapUsed(partner, players),
        deadlineProximity: 0,
      }
      // The club bids with its needs in view, so its book here has them too.
      lens.needs = lensNeeds(partner, players, lens)
      const giveValue = offer.userGivesPlayerIds.reduce(
        (s, id) => s + arrivalValue(players.get(id)!, partner, players, lens),
        0
      )
      const receiveValue =
        offer.userReceivesPlayerIds.reduce((s, id) => s + keepValue(players.get(id)!, partner, players, lens), 0) +
        offer.userReceivesPicks.reduce(
          (s, p) =>
            s + clubPickValue(p, lens, { year: 2026, teamStrengthRank: ranks.get(p.originalTeamId)! }),
          0
        )
      expect(receiveValue).toBeGreaterThanOrEqual(0.8 * giveValue)
      expect(receiveValue).toBeLessThanOrEqual(1.45 * giveValue)
    }
  })

  it('targets players at the partner club\'s weakest position group', () => {
    const { teams, players, picks, userTeamId } = leagueFixture()
    // t2 is thin on the blue line, t3 up front, t4 in the crease.
    const expectedNeed: Record<string, 'F' | 'D' | 'G'> = { t2: 'D', t3: 'F', t4: 'G' }
    let checked = 0
    let counter = 0
    for (let day = 1; day <= 400; day++) {
      for (const offer of generateAiOffers({
        day,
        userTeamId,
        teams,
        players,
        picks,
        rng: new Rng(deriveSeed(31, day)),
        nextOfferId: () => `offer-${++counter}`
      })) {
        const target = players.get(offer.userGivesPlayerIds[0])!
        const group = target.position === 'G' ? 'G' : target.position === 'D' ? 'D' : 'F'
        expect(group).toBe(expectedNeed[offer.partnerTeamId as string])
        checked++
      }
    }
    expect(checked).toBeGreaterThan(0)
  })

  it('is deterministic: same seeds produce identical offers', () => {
    const a = collectOffers(200, 555)
    const b = collectOffers(200, 555)
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
  })
})

/* ────────────────────────── perriPickValue ────────────────────────── */

describe('perriPickValue', () => {
  it('anchors #1=100 and #2 ≈ 72.69', () => {
    expect(perriPickValue(1)).toBeCloseTo(100, 4)
    expect(perriPickValue(2)).toBeCloseTo(72.69, 0)
  })

  it('is strictly monotone decreasing over 1–224', () => {
    for (let i = 1; i < 224; i++) {
      expect(perriPickValue(i)).toBeGreaterThan(perriPickValue(i + 1))
    }
  })

  it('clamps at 1 and 224', () => {
    expect(perriPickValue(0)).toBe(perriPickValue(1))
    expect(perriPickValue(999)).toBe(perriPickValue(224))
  })

  it('produces a steep early decay and a long flat tail', () => {
    const gap1to2 = perriPickValue(1) - perriPickValue(2)
    const gap31to32 = perriPickValue(31) - perriPickValue(32)
    expect(gap1to2).toBeGreaterThan(gap31to32 * 3)
    // tail is indeed flat (picks 100–110 differ by less than 2 total)
    expect(perriPickValue(100) - perriPickValue(110)).toBeLessThan(2)
  })

  it('maintains the Perri #1 vs #2 ratio of ~1.376', () => {
    expect(perriPickValue(1) / perriPickValue(2)).toBeCloseTo(1.376, 1)
  })
})

/* ────────────────────────── pickValue uses Perri curve ────────────────────────── */

describe('pickValue (Perri-backed)', () => {
  it('round-1 from weakest team is worth significantly more than from strongest', () => {
    const weak = pickValue(makePick(2026, 1, 't1'), { year: 2026, teamStrengthRank: 32 })
    const strong = pickValue(makePick(2026, 1, 't1'), { year: 2026, teamStrengthRank: 1 })
    expect(weak).toBeGreaterThan(strong * 1.5)
  })

  it('round-1 is worth significantly more than round-4', () => {
    const r1 = pickValue(makePick(2026, 1, 't1'), { year: 2026 })
    const r4 = pickValue(makePick(2026, 4, 't1'), { year: 2026 })
    // Perri power-law gives r1/r4 ≈ 2.45 when no rank info (midpoint slot assumed)
    expect(r1).toBeGreaterThan(r4 * 2)
  })
})

/* ────────────────────────── retained salary ────────────────────────── */

describe('retentionCapSplit', () => {
  it('splits cap hit correctly', () => {
    const p = makePlayer('p', 80, { salary: 8_000_000, years: 3 })
    const { receiverHit, retainerHit } = retentionCapSplit(p, 4_000_000)
    expect(receiverHit).toBe(4_000_000)
    expect(retainerHit).toBe(4_000_000)
    expect(receiverHit + retainerHit).toBe(p.contract.salary)
  })

  it('supports partial retention', () => {
    const p = makePlayer('p', 80, { salary: 6_000_000, years: 2 })
    const { receiverHit, retainerHit } = retentionCapSplit(p, 1_500_000)
    expect(retainerHit).toBe(1_500_000)
    expect(receiverHit).toBe(4_500_000)
  })
})

describe('canRetain', () => {
  it('allows valid retention', () => {
    const p = makePlayer('p', 80, { salary: 8_000_000 })
    expect(canRetain(p, 0.50, [], 0)).toBeNull()
  })

  it('blocks retention over 50%', () => {
    const p = makePlayer('p', 80, { salary: 8_000_000 })
    expect(canRetain(p, 0.51, [], 0)).not.toBeNull()
    expect(canRetain(p, 0, [], 0)).not.toBeNull()
  })

  it('blocks when team already has MAX_RETAIN_SLOTS (3) other retained slots', () => {
    const p = makePlayer('p', 80, { salary: 8_000_000 })
    const existing: import('./trades').RetainedSalarySlot[] = [
      { playerId: asPlayerId('a'), retainedAmount: 1e6, expiryYear: 2027, retentionCount: 1 },
      { playerId: asPlayerId('b'), retainedAmount: 1e6, expiryYear: 2027, retentionCount: 1 },
      { playerId: asPlayerId('c'), retainedAmount: 1e6, expiryYear: 2027, retentionCount: 1 },
    ]
    expect(canRetain(p, 0.25, existing, 0)).not.toBeNull()
  })

  it('allows new slot for same player that replaces the existing slot (count < max)', () => {
    const p = makePlayer('p', 80, { salary: 8_000_000 })
    // 3 slots but one is for this player itself → effectively 2 others
    const existing: import('./trades').RetainedSalarySlot[] = [
      { playerId: p.id, retainedAmount: 2e6, expiryYear: 2027, retentionCount: 1 },
      { playerId: asPlayerId('b'), retainedAmount: 1e6, expiryYear: 2027, retentionCount: 1 },
      { playerId: asPlayerId('c'), retainedAmount: 1e6, expiryYear: 2027, retentionCount: 1 },
    ]
    // retentionCount 1 < MAX_RETAIN_TIMES(2) — should be allowed
    expect(canRetain(p, 0.25, existing, 1)).toBeNull()
  })

  it('blocks a contract already retained MAX_RETAIN_TIMES (2) times', () => {
    const p = makePlayer('p', 80, { salary: 8_000_000 })
    expect(canRetain(p, 0.25, [], 2)).not.toBeNull()
  })
})

/* ────────────────────────── team philosophy & needs ────────────────────────── */

describe('teamPhilosophy', () => {
  it('returns a valid philosophy for any team id', () => {
    const valid = new Set(['WinNow', 'FavorYoung', 'RebuildProspects', 'RebuildDraft', 'Balanced'])
    for (const id of ['team-1', 'team-2', 'nhl-team-10', 'abc', 'xyz']) {
      expect(valid.has(teamPhilosophy(asTeamId(id)))).toBe(true)
    }
  })

  it('is deterministic — same id always gives the same philosophy', () => {
    const id = asTeamId('stable-id')
    expect(teamPhilosophy(id)).toBe(teamPhilosophy(id))
  })
})

describe('buildTeamProfile', () => {
  it('detects needs when a group is below target', () => {
    // Team with only 5 forwards (target 12) and enough D/G
    const fwds = Array.from({ length: 5 }, (_, i) => makePlayer(`f${i}`, 70, { position: i < 3 ? 'C' : 'W' }))
    const defs = Array.from({ length: 6 }, (_, i) => makePlayer(`d${i}`, 68, { position: 'D' }))
    const goalies = Array.from({ length: 2 }, (_, i) => makePlayer(`g${i}`, 70, { position: 'G' }))
    const team = makeTeam('tn', [...fwds, ...defs, ...goalies])
    const players = new Map([...fwds, ...defs, ...goalies].map((p) => [p.id, p]))
    const profile = buildTeamProfile(team, players)
    expect(profile.needs).toContain('F')
    expect(profile.needs).not.toContain('D')
    expect(profile.needs).not.toContain('G')
  })

  it('reports no needs when roster is full', () => {
    const fwds = Array.from({ length: 12 }, (_, i) => makePlayer(`f${i}`, 70, { position: i < 6 ? 'C' : 'W' }))
    const defs = Array.from({ length: 6 }, (_, i) => makePlayer(`d${i}`, 68, { position: 'D' }))
    const goalies = Array.from({ length: 2 }, (_, i) => makePlayer(`g${i}`, 70, { position: 'G' }))
    const team = makeTeam('full', [...fwds, ...defs, ...goalies])
    const players = new Map([...fwds, ...defs, ...goalies].map((p) => [p.id, p]))
    const profile = buildTeamProfile(team, players)
    expect(profile.needs).toHaveLength(0)
  })
})

/* ────────────────────────── philosophy biases AI acceptance ────────────────────────── */

describe('evaluateProposal philosophy bias', () => {
  it('RebuildDraft partner values picks more — accepts a pick-heavy offer', () => {
    // Build a RebuildDraft team by brute-forcing a matching team id
    // teamPhilosophy uses char-code hash % 5; RebuildDraft = index 3.
    // Find an id that hashes to 3 by trying ids.
    let rebuildDraftId = ''
    for (let i = 0; i < 200; i++) {
      const tid = asTeamId(`rd-${i}`)
      if (teamPhilosophy(tid) === 'RebuildDraft') { rebuildDraftId = `rd-${i}`; break }
    }
    expect(rebuildDraftId).not.toBe('')

    const roster: Player[] = []
    for (let i = 0; i < 8; i++) roster.push(makePlayer(`r-f${i}`, 70, { position: i < 4 ? 'C' : 'W' }))
    for (let i = 0; i < 6; i++) roster.push(makePlayer(`r-d${i}`, 68, { position: 'D' }))
    for (let i = 0; i < 2; i++) roster.push(makePlayer(`r-g${i}`, 70, { position: 'G' }))
    const partnerTeam = makeTeam(rebuildDraftId, roster)
    const partnerPlayers = new Map(roster.map((p) => [p.id, p]))

    // Give one 1st + one 2nd; receive one 1st.
    // A balanced team would likely reject; a RebuildDraft team should be more favourable.
    const result = evaluateProposal({
      give: { players: [], picks: [makePick(2026, 1, 'u'), makePick(2026, 2, 'u')] },
      receive: { players: [], picks: [makePick(2026, 1, rebuildDraftId)] },
      partnerTeam,
      partnerPlayers,
      rng: new Rng(1)
    })
    // With RebuildDraft bias the incoming picks are valued 25% more — deal should accept
    expect(result.verdict).toBe('accept')
  })

  it('retained salary reduces cap hit counted against the partner', () => {
    // Partner is near the cap: distribute ~85M across the roster so the live
    // roster sum (what evaluateProposal reads) matches the near-cap intent.
    const per = Math.floor(85_000_000 / 15)
    const roster: Player[] = []
    for (let i = 0; i < 8; i++) roster.push(makePlayer(`rs-f${i}`, 70, { position: i < 4 ? 'C' : 'W', salary: per }))
    for (let i = 0; i < 5; i++) roster.push(makePlayer(`rs-d${i}`, 68, { position: 'D', salary: per }))
    for (let i = 0; i < 2; i++) roster.push(makePlayer(`rs-g${i}`, 70, { position: 'G', salary: per }))
    roster[roster.length - 1]!.contract.salary += 85_000_000 - roster.reduce((s, p) => s + p.contract.salary, 0)
    const partnerTeam = makeTeam('rs', roster, { capUsed: 85_000_000 })
    partnerTeam.finances.salaryCap = 88_000_000
    const partnerPlayers = new Map(roster.map((p) => [p.id, p]))

    const expensivePlayer = makePlayer('star', 85, { salary: 4_000_000 })

    // Without retention: 85M + 4M = 89M > 88M cap → should reject
    const noRetain = evaluateProposal({
      give: { players: [expensivePlayer], picks: [] },
      receive: { players: [], picks: [] },
      partnerTeam,
      partnerPlayers,
      rng: new Rng(1)
    })
    expect(noRetain.verdict).toBe('reject')
    expect(noRetain.message).toMatch(/cap/i)

    // With 50% retention: incoming cap hit = 2M → 85M + 2M = 87M < 88M → passes cap check
    const withRetain = evaluateProposal({
      give: { players: [expensivePlayer], picks: [], retainedAmounts: new Map([[(expensivePlayer.id as string), 2_000_000]]) },
      receive: { players: [], picks: [] },
      partnerTeam,
      partnerPlayers,
      rng: new Rng(1)
    })
    // Cap check should pass now
    expect(withRetain.verdict).not.toBe('reject')
  })
})

/* ────────────────────────── Living World LW3 ────────────────────────── */

describe('generateAiOffers — deadline urgency (LW3)', () => {
  const countOffers = (dayLo: number, dayHi: number, deadlineDay: number): number => {
    const { teams, players, picks, userTeamId } = leagueFixture()
    let n = 0
    let counter = 0
    for (let day = dayLo; day <= dayHi; day++) {
      n += generateAiOffers({
        day, userTeamId, teams, players, picks,
        rng: new Rng(deriveSeed(55, day)),
        nextOfferId: () => `o-${++counter}`,
        deadlineDay,
      }).length
    }
    return n
  }

  it('offers arrive much more often in deadline week than in the early season', () => {
    // Simulate the same 200-day window many "seasons" over: early days
    // (60+ days from the deadline) vs the final 10 days before it.
    let early = 0
    let late = 0
    for (let rep = 0; rep < 10; rep++) {
      early += countOffers(1 + rep * 1000, 20 + rep * 1000, 999 + rep * 1000)   // far from deadline
      late += countOffers(990 + rep * 1000, 999 + rep * 1000, 999 + rep * 1000) // deadline week
    }
    // Late window is half the length but should still produce comparable-or-more
    // offers (rate is up to ~3.5×).
    expect(late).toBeGreaterThan(early * 0.9)
  })

  it('without deadlineDay behaves at the original flat rate (back-compat)', () => {
    const flat = collectOffers(400, 9001)
    expect(flat.length).toBeGreaterThanOrEqual(20)
    expect(flat.length).toBeLessThanOrEqual(90)
  })
})

describe('generateAiAiTrade (LW3)', () => {
  /** League where t2 is a clear rebuilder with a movable rental vet and t3/t4
   *  are contenders holding picks. Rosters padded to 22 so depth guards pass. */
  function aiAiFixture(): {
    teams: Map<TeamId, Team>
    players: Map<PlayerId, Player>
    picks: DraftPick[]
    userTeamId: TeamId
    vetId: PlayerId
  } {
    const teams = new Map<TeamId, Team>()
    const players = new Map<PlayerId, Player>()
    const mk = (teamId: string, strength: number, vet?: { id: string; ovr: number }): Team => {
      const roster: Player[] = []
      for (let i = 0; i < 14; i++) roster.push(makePlayer(`${teamId}f${i}`, strength - i, { position: i % 3 === 0 ? 'C' : 'W' }))
      for (let i = 0; i < 6; i++) roster.push(makePlayer(`${teamId}d${i}`, strength - 2 - i, { position: 'D' }))
      for (let i = 0; i < 2; i++) roster.push(makePlayer(`${teamId}g${i}`, strength - 4 - i, { position: 'G' }))
      if (vet) {
        // A 30-year-old scoring winger on an expiring deal — the classic rental.
        roster[13] = makePlayer(vet.id, vet.ovr, { position: 'W', age: 30, years: 1, salary: 4_000_000 })
      }
      for (const p of roster) players.set(p.id, p)
      const team = makeTeam(teamId, roster)
      teams.set(team.id, team)
      return team
    }
    mk('u1', 70)                                  // user club — must never appear
    mk('t2', 55, { id: 'vet-rental', ovr: 78 })   // weak rebuilder with the rental
    mk('t3', 74)                                  // strong contender
    mk('t4', 73)                                  // strong contender
    const picks: DraftPick[] = []
    for (const owner of ['t3', 't4']) {
      for (let round = 1; round <= 3; round++) {
        picks.push({ year: 2027, round, originalTeamId: asTeamId(owner), ownerTeamId: asTeamId(owner) })
      }
    }
    return { teams, players, picks, userTeamId: asTeamId('u1'), vetId: asPlayerId('vet-rental') }
  }

  const postureOf = (tid: TeamId): 'contend' | 'retool' | 'rebuild' =>
    (tid as string) === 't2' ? 'rebuild' : (tid as string) === 'u1' ? 'retool' : 'contend'

  it('moves a rental vet from a rebuilder to a contender for fair pick value', () => {
    const { teams, players, picks, userTeamId, vetId } = aiAiFixture()
    let deal: ReturnType<typeof generateAiAiTrade> = null
    for (let day = 1; day <= 200 && !deal; day++) {
      deal = generateAiAiTrade({
        day, userTeamId, teams, players, picks,
        rng: new Rng(deriveSeed(31, day)), postureOf,
      })
    }
    expect(deal).not.toBeNull()
    expect(deal!.sellerTeamId).toBe(asTeamId('t2'))
    expect(['t3', 't4']).toContain(deal!.buyerTeamId as string)
    expect(deal!.playerIds).toEqual([vetId])
    expect(deal!.picks.length).toBeGreaterThanOrEqual(1)
    expect(deal!.picks.length).toBeLessThanOrEqual(2)
    // Fair value band. `playerValue` now carries the rental discount, so the
    // draft-capital return aims for fair value (≈ 40–105% of the discounted vet
    // value) rather than re-discounting on top of it. Value the returned picks
    // with the SAME strength ranks the engine used (a strong contender's 1st
    // lands late and is worth less than a rank-less mid-slot estimate).
    const vetValue = playerValue(players.get(vetId)!)
    const dealRanks = strengthRanks(teams, players)
    const pickTotal = deal!.picks.reduce(
      (s, p) => s + pickValue(p, { year: 2027, teamStrengthRank: dealRanks.get(p.originalTeamId) }),
      0,
    )
    expect(pickTotal).toBeGreaterThanOrEqual(vetValue * 0.4)
    expect(pickTotal).toBeLessThanOrEqual(vetValue * 1.05)
    expect(deal!.summary).toContain('T2')
  })

  it('retained salary is cap-neutral across the league (buyer + retainer = full hit)', () => {
    const sf = makePlayer('sf', 60, { salary: 1_000_000 })
    const bf = makePlayer('bf', 62, { salary: 1_000_000 })
    // The traded vet, now on the buyer at $6M with $2.5M retained by the seller.
    const vet = makePlayer('vet-ret', 75, { salary: 6_000_000 })
    vet.contract.retainedByOthers = 2_500_000
    const seller = makeTeam('sell', [sf])
    const buyer = makeTeam('buy', [bf, vet])
    seller.finances.retained = [{ playerId: vet.id as string, amount: 2_500_000, expiryYear: 2028 }]
    const all = new Map<PlayerId, Player>([[sf.id, sf], [bf.id, bf], [vet.id, vet]])
    // Buyer counts the vet at 6M - 2.5M = 3.5M; the seller carries the 2.5M slot.
    expect(rosterCapUsed(buyer, all)).toBe(1_000_000 + 3_500_000)
    expect(rosterCapUsed(seller, all)).toBe(1_000_000 + 2_500_000)
    // League-wide the vet still costs exactly his $6M.
    expect((vet.contract.salary - 2_500_000) + 2_500_000).toBe(vet.contract.salary)
  })

  it('retains salary to make a cap-tight buyer fit', () => {
    const { teams, players, picks, userTeamId } = aiAiFixture()
    // Squeeze both contenders so the $4M rental does NOT fit outright, but does
    // with retention (leave ~$2.5M of room → needs $1.5M retained, under 50%).
    for (const tid of ['t3', 't4']) {
      const t = teams.get(asTeamId(tid))!
      t.finances.salaryCap = rosterCapUsed(t, players) + 2_500_000
    }
    let deal: ReturnType<typeof generateAiAiTrade> = null
    for (let day = 1; day <= 300 && !(deal && deal.retainedAmount); day++) {
      deal = generateAiAiTrade({ day, userTeamId, teams, players, picks, rng: new Rng(deriveSeed(77, day)), postureOf })
    }
    expect(deal).not.toBeNull()
    expect(deal!.retainedAmount).toBeGreaterThan(0)
    expect(deal!.retainedAmount).toBeLessThanOrEqual(4_000_000 * 0.5)
    expect(deal!.summary).toMatch(/retain/i)
  })

  it('never involves the user club and is deterministic per seed', () => {
    const { teams, players, picks, userTeamId } = aiAiFixture()
    for (let day = 1; day <= 100; day++) {
      const a = generateAiAiTrade({ day, userTeamId, teams, players, picks, rng: new Rng(deriveSeed(31, day)), postureOf })
      const b = generateAiAiTrade({ day, userTeamId, teams, players, picks, rng: new Rng(deriveSeed(31, day)), postureOf })
      expect(a).toEqual(b)
      if (a) {
        expect(a.sellerTeamId).not.toBe(userTeamId)
        expect(a.buyerTeamId).not.toBe(userTeamId)
      }
    }
  })

  it('returns null when no rebuilder has a movable rental', () => {
    const { teams, players, picks, userTeamId } = aiAiFixture()
    const allContend = (): 'contend' => 'contend'
    for (let day = 1; day <= 60; day++) {
      expect(generateAiAiTrade({ day, userTeamId, teams, players, picks, rng: new Rng(deriveSeed(31, day)), postureOf: allContend })).toBeNull()
    }
  })

  it('a RETOOL club can move a 1–2-year piece too (not just pure rentals)', () => {
    const { teams, players, picks, userTeamId, vetId } = aiAiFixture()
    // Give the movable piece a second year and make its club a retooler.
    const vet = players.get(vetId)!
    vet.contract = { ...vet.contract, yearsRemaining: 2 }
    const posture = (tid: TeamId): 'contend' | 'retool' | 'rebuild' =>
      (tid as string) === 't2' ? 'retool' : (tid as string) === 'u1' ? 'rebuild' : 'contend'
    let deal: ReturnType<typeof generateAiAiTrade> = null
    for (let day = 1; day <= 200 && !deal; day++) {
      deal = generateAiAiTrade({ day, userTeamId, teams, players, picks, rng: new Rng(deriveSeed(31, day)), postureOf: posture })
    }
    expect(deal).not.toBeNull()
    expect(deal!.sellerTeamId).toBe(asTeamId('t2'))
    expect(deal!.playerIds).toEqual([vetId])
  })

  it('a buyer can package a prospect (AHL/rights) into the return, not just picks', () => {
    const { teams, players, picks, userTeamId, vetId } = aiAiFixture()
    // Give a contender (t3) an AHL affiliate holding a genuine young prospect.
    const prospect = makePlayer('prospect-x', 64, { position: 'C', age: 20, potential: 82 })
    players.set(prospect.id, prospect)
    const ahl = makeTeam('t3-ahl', [prospect])
    ahl.tier = 'ahl'
    teams.set(ahl.id, ahl)
    teams.get(asTeamId('t3'))!.affiliateId = ahl.id
    expect(playerValue(prospect)).toBeGreaterThanOrEqual(8) // qualifies as a trade chip

    let sawProspect = false
    for (let day = 1; day <= 400 && !sawProspect; day++) {
      const d = generateAiAiTrade({
        day, userTeamId, teams, players, picks,
        rng: new Rng(deriveSeed(55, day)), postureOf,
      })
      if (d && d.prospectIds.length > 0) {
        sawProspect = true
        expect(d.prospectIds).toEqual([prospect.id])
        expect(d.buyerTeamId).toBe(asTeamId('t3'))
        expect(d.playerIds).toEqual([vetId]) // the rental still goes the other way
        expect(d.summary).toContain(prospect.name)
      }
    }
    expect(sawProspect).toBe(true)
  })

  it('fires more often near the deadline than early in the season', () => {
    const deadlineDay = 200
    const countDeals = (days: number[]): number => {
      const { teams, players, picks, userTeamId } = aiAiFixture()
      let n = 0
      for (const day of days) {
        const d = generateAiAiTrade({
          day, deadlineDay, userTeamId, teams, players, picks,
          rng: new Rng(deriveSeed(99, day)), postureOf,
        })
        if (d) n++
      }
      return n
    }
    // 15 far-from-deadline days vs 15 right before it, same seeds.
    const early = countDeals(Array.from({ length: 15 }, (_, i) => i + 1))       // days 1..15 (185 out)
    const late = countDeals(Array.from({ length: 15 }, (_, i) => 186 + i))       // days 186..200 (≤14 out)
    expect(late).toBeGreaterThan(early)
  })
})

describe('evaluateProposal — persona philosophy override (LW3)', () => {
  it('a philosophy override changes willingness vs the hash default', () => {
    const { teams, players, userTeamId } = leagueFixture()
    const partner = [...teams.values()].find((t) => t.id !== userTeamId)!
    const user = teams.get(userTeamId)!
    // A pick-heavy borderline package: pick bias is where WinNow (0.85x) and
    // RebuildDraft (1.25x) diverge hardest, and pick-only packages sidestep the
    // structural real-GM rules so the philosophy weighing is what decides.
    // Send a depth forward back so the deal is position-neutral (the fixture
    // partner runs a minimal roster and the depth guard rightly refuses any
    // package that nets them a man short up front).
    const userFwds = user.roster
      .map((id) => players.get(id)!)
      .filter((pl) => pl.position !== 'G' && pl.position !== 'D')
      .sort((a, b) => playerValue(a) - playerValue(b))
    const give = { players: [userFwds[0]!], picks: [makePick(2026, 1, userTeamId as string)] }
    // A mid-value SKATER return: stays under the best-player rule's star bar
    // and clear of the depth guard (never their scarce goalies), so the
    // stance-dependent pick weighing is what decides the verdict.
    // The return must sit BETWEEN the two stances' valuations of the picks
    // (WinNow ~0.85x vs RebuildDraft ~1.25x) so the verdicts can diverge.
    const pickWorth = pickValue(give.picks[0]!, { year: 2026 }) * 1.6
    const skaters = partner.roster
      .map((id) => players.get(id)!)
      .filter((pl) => pl.position !== 'G' && pl.position !== 'D') // forwards are the one group deep enough to sell from
      .sort(
        (a, b) => Math.abs(playerValue(a) - pickWorth) - Math.abs(playerValue(b) - pickWorth)
      )
    const receive = { players: [skaters[0]!], picks: [] }
    // Same rng seed both ways — only the philosophy differs.
    const winNow = evaluateProposal({
      give, receive, partnerTeam: partner, partnerPlayers: players,
      rng: new Rng(1234), philosophy: 'WinNow',
    })
    const rebuild = evaluateProposal({
      give, receive, partnerTeam: partner, partnerPlayers: players,
      rng: new Rng(1234), philosophy: 'RebuildDraft',
    })
    // Different stances must produce a different evaluation (verdict or ask).
    expect(
      winNow.verdict !== rebuild.verdict || winNow.counterAskValue !== rebuild.counterAskValue
    ).toBe(true)
  })
})
