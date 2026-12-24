import { describe, expect, it } from 'vitest'
import { generateLeague, type LeagueData } from '@data/generate'
import {
  asPlayerId,
  asTeamId,
  type Personality,
  type Player,
  type PlayerId,
  type Position,
  type RawAttributes,
  type Team,
  type TeamId
} from '@domain'
import { computeComposites, overall } from '@engine/ratings/composites'
import { Rng } from '@engine/shared/rng'
import { setGoalieMarket } from './economy'
import {
  aiFreeAgencyDay,
  aiResignDay,
  askTerms,
  capSpace,
  capUsedFor,
  contractStatus,
  initialPicks,
  offerAcceptable,
  processExpiries,
  releasePlayer,
  signPlayer,
  testsMarket,
  ownClubAsk,
  aiExtensionSlot,
  aiExtensionOffer
} from './contracts'

/** Raw attributes with every field set to the same value, for control. */
function flat(value: number): RawAttributes {
  return {
    technical: { wristShot: value, slapShot: value, stickhandling: value, passing: value, deflections: value, faceoffs: value },
    physical: { speed: value, acceleration: value, strength: value, balance: value, stamina: value, agility: value, height: value },
    mental: { offensiveIQ: value, defensiveIQ: value, positioning: value, vision: value, aggression: value, composure: value, workRate: value, discipline: value, anticipation: value },
    defensive: { checking: value, shotBlocking: value, stickChecking: value, takeaway: value }
  }
}

/** Synthetic skater at a controlled ability level. */
function mkSkater(
  id: string,
  value: number,
  age: number,
  personality: Partial<Personality> = {}
): Player {
  const position: Position = 'C'
  const raw = flat(value)
  const composites = computeComposites(raw, 'twoWay', position)
  return {
    id: asPlayerId(id),
    name: `Test ${id}`,
    age,
    position,
    handedness: 'L',
    role: 'twoWay',
    ratings: raw,
    potential: raw,
    composites,
    personality: { ambition: 10, professionalism: 10, loyalty: 10, temperament: 10, determination: 10, ...personality },
    contract: { salary: 1_000_000, yearsRemaining: 2, expiryYear: 2028, noTradeClause: false, twoWay: false },
    stats: [],
    fatigue: 0,
    morale: 60,
    injuryStatus: null,
    form: 0
  }
}

const gen = (seed = 7): LeagueData => generateLeague({ seed, teamCount: 4 })

const teamAt = (data: LeagueData, i: number): Team => data.teams.get(data.league.teams[i])!

const rosterPlayers = (data: LeagueData, team: Team): Player[] =>
  team.roster.flatMap((id) => {
    const p = data.players.get(id)
    return p ? [p] : []
  })

const byOverallDesc = (a: Player, b: Player): number =>
  overall(b.composites, b.position) - overall(a.composites, a.position)

describe('capUsedFor / capSpace', () => {
  it('sums roster salaries and matches the generated cache', () => {
    const data = gen()
    const team = teamAt(data, 0)
    const expected = rosterPlayers(data, team).reduce((s, p) => s + p.contract.salary, 0)
    expect(capUsedFor(team, data.players)).toBe(expected)
    expect(capUsedFor(team, data.players)).toBe(team.finances.capUsed)
    expect(capSpace(team, data.players)).toBe(team.finances.salaryCap - expected)
  })
})

describe('askTerms', () => {
  it('prices a 90-overall star far above a 50-overall depth piece', () => {
    const depth = mkSkater('lo', 50, 26)
    const star = mkSkater('hi', 90, 26)
    const askLo = askTerms(depth, 2026)
    const askHi = askTerms(star, 2026)
    expect(askLo.salary).toBeGreaterThanOrEqual(750_000)
    expect(askLo.salary).toBeLessThan(1_500_000)
    expect(askHi.salary).toBeGreaterThan(8_000_000)
    expect(askHi.salary).toBeGreaterThan(askLo.salary * 5)
    for (const ask of [askLo, askHi]) {
      expect(ask.years).toBeGreaterThanOrEqual(1)
      expect(ask.years).toBeLessThanOrEqual(7)
    }
  })

  it('applies a prime-age premium and a veteran discount', () => {
    const young = askTerms(mkSkater('a', 90, 22), 2026)
    const prime = askTerms(mkSkater('a', 90, 26), 2026)
    const vet = askTerms(mkSkater('a', 90, 35), 2026)
    expect(prime.salary).toBeGreaterThan(young.salary)
    expect(vet.salary).toBeLessThan(prime.salary)
  })

  it('shapes years by age: young stars want term, old vets take short deals', () => {
    const youngStar = askTerms(mkSkater('ys', 90, 21), 2026)
    const oldStar = askTerms(mkSkater('os', 90, 35), 2026)
    expect(youngStar.years).toBeGreaterThanOrEqual(6)
    expect(oldStar.years).toBeLessThanOrEqual(3)
  })

  it('is deterministic per (player, year)', () => {
    const p = mkSkater('det', 75, 27)
    expect(askTerms(p, 2026)).toEqual(askTerms(p, 2026))
  })
})

describe('offerAcceptable', () => {
  it('always accepts a full-ask offer', () => {
    const p = mkSkater('p', 70, 26, { ambition: 20, loyalty: 1 })
    const ask = askTerms(p, 2026)
    for (let seed = 1; seed <= 8; seed++) {
      expect(offerAcceptable(p, ask, ask, new Rng(seed))).toBe(true)
    }
  })

  it('always rejects an 80%-salary lowball', () => {
    const p = mkSkater('p', 70, 26, { ambition: 1, loyalty: 20 })
    const ask = askTerms(p, 2026)
    const offer = { salary: Math.round(ask.salary * 0.8), years: ask.years }
    for (let seed = 1; seed <= 8; seed++) {
      expect(offerAcceptable(p, offer, ask, new Rng(seed))).toBe(false)
    }
  })

  it('loyalty settles for a marginal offer that ambition holds out on', () => {
    const loyal = mkSkater('l', 70, 26, { loyalty: 20, ambition: 1 })
    const ambitious = mkSkater('a', 70, 26, { loyalty: 1, ambition: 20 })
    const ask = { salary: 5_000_000, years: 4 }
    const marginal = { salary: Math.round(ask.salary * 0.93), years: ask.years }
    for (let seed = 1; seed <= 8; seed++) {
      expect(offerAcceptable(loyal, marginal, ask, new Rng(seed))).toBe(true)
      expect(offerAcceptable(ambitious, marginal, ask, new Rng(seed))).toBe(false)
    }
  })
})

/**
 * Give a team enough synthetic cap headroom for a test that needs to sign
 * players. generateLeague does NOT enforce the salary cap during roster
 * construction, so generated teams can start over the cap. Tests that exercise
 * signing logic must set a cap relative to the current payroll; tests that
 * exercise the cap-check itself set a tight cap explicitly.
 */
function giveHeadroom(team: Team, players: Map<PlayerId, Player>, extra: number): void {
  team.finances.salaryCap = capUsedFor(team, players) + extra
}

describe('signPlayer', () => {
  it('generated teams start under the hard cap with credible payrolls (#176)', () => {
    // League generation now rescales each roster to a realistic payroll band
    // (~78–99% of the cap) instead of leaving it at ~40% or blowing past the
    // ceiling. Every generated club should ice a cap-legal roster.
    const data = gen()
    for (const id of data.league.teams) {
      const t = data.teams.get(id)!
      expect(capSpace(t, data.players)).toBeGreaterThanOrEqual(0)
      // Credible spending: not a skeleton roster far below the floor.
      expect(t.finances.capUsed).toBeGreaterThan(t.finances.salaryCap * 0.6)
    }
    // capSpace still returns the raw value; callers act on it. capUsed remains
    // the true sum of roster salaries.
    const team = teamAt(data, 0)
    expect(typeof capSpace(team, data.players)).toBe('number')
    expect(capUsedFor(team, data.players)).toBe(team.finances.capUsed)
  })

  it('adds a free agent to the roster, sets the contract, updates capUsed', () => {
    const data = gen()
    const team = teamAt(data, 0)
    // Give the team enough room to sign the 2M player regardless of how the
    // random salary generator filled the roster (generated teams may start over
    // the cap, so we set a cap relative to the actual current payroll).
    giveHeadroom(team, data.players, 5_000_000)
    const before = capUsedFor(team, data.players)
    const p = mkSkater('x1', 60, 26)
    data.players.set(p.id, p)

    signPlayer({ team, player: p, salary: 2_000_000, years: 3, year: 2026, players: data.players })

    expect(team.roster).toContain(p.id)
    expect(p.contract).toEqual({
      salary: 2_000_000,
      yearsRemaining: 3,
      expiryYear: 2029,
      noTradeClause: false,
      twoWay: false,
      termYears: 3
    })
    expect(team.finances.capUsed).toBe(before + 2_000_000)
    expect(team.finances.capUsed).toBe(capUsedFor(team, data.players))
  })

  it('grants a no-trade clause to an established star on a real deal', () => {
    const data = gen()
    const team = teamAt(data, 0)
    giveHeadroom(team, data.players, 8_000_000)
    const star = mkSkater('ntc-star', 88, 30)
    data.players.set(star.id, star)
    signPlayer({ team, player: star, salary: 6_000_000, years: 5, year: 2026, players: data.players })
    expect(star.contract.noTradeClause).toBe(true)
  })

  it('does not grant a no-trade clause to a young player or a cheap/short deal', () => {
    const data = gen()
    const team = teamAt(data, 0)
    giveHeadroom(team, data.players, 12_000_000)
    // Young player, even on a rich deal.
    const kid = mkSkater('ntc-kid', 85, 23)
    data.players.set(kid.id, kid)
    signPlayer({ team, player: kid, salary: 6_000_000, years: 5, year: 2026, players: data.players })
    expect(kid.contract.noTradeClause).toBe(false)
    // Eligible vet, but a cheap short bridge — no clause.
    const vet = mkSkater('ntc-cheapvet', 78, 31)
    data.players.set(vet.id, vet)
    signPlayer({ team, player: vet, salary: 2_000_000, years: 2, year: 2026, players: data.players })
    expect(vet.contract.noTradeClause).toBe(false)
  })

  it('lets an eligible vet keep an existing no-trade clause when he re-signs', () => {
    const data = gen()
    const team = teamAt(data, 0)
    giveHeadroom(team, data.players, 8_000_000)
    const vet = mkSkater('ntc-keep', 84, 32)
    vet.contract.noTradeClause = true
    data.players.set(vet.id, vet)
    // Modest 2-year extension — would not earn a clause fresh, but he keeps his.
    signPlayer({ team, player: vet, salary: 3_000_000, years: 2, year: 2026, players: data.players })
    expect(vet.contract.noTradeClause).toBe(true)
  })

  it('marks sub-1.1M contracts as two-way', () => {
    const data = gen()
    const team = teamAt(data, 0)
    giveHeadroom(team, data.players, 2_000_000)
    const p = mkSkater('x2', 45, 22)
    data.players.set(p.id, p)
    signPlayer({ team, player: p, salary: 900_000, years: 1, year: 2026, players: data.players })
    expect(p.contract.twoWay).toBe(true)
  })

  it('replaces the old cap hit when re-signing a rostered player', () => {
    const data = gen()
    const team = teamAt(data, 0)
    // Need room for the +500K raise on the existing contract.
    giveHeadroom(team, data.players, 1_000_000)
    const p = data.players.get(team.roster[0])!
    const before = capUsedFor(team, data.players)
    const rosterSize = team.roster.length

    signPlayer({
      team,
      player: p,
      salary: p.contract.salary + 500_000,
      years: 2,
      year: 2026,
      players: data.players
    })

    expect(team.roster.length).toBe(rosterSize)
    expect(team.finances.capUsed).toBe(before + 500_000)
  })

  it('throws when the deal would exceed the cap', () => {
    const data = gen()
    const team = teamAt(data, 0)
    team.finances.salaryCap = capUsedFor(team, data.players) + 1_000_000
    const p = mkSkater('x3', 60, 26)
    data.players.set(p.id, p)
    expect(() =>
      signPlayer({ team, player: p, salary: 2_000_000, years: 2, year: 2026, players: data.players })
    ).toThrow(/cap/)
  })

  it('throws when the roster would exceed 26', () => {
    const data = gen()
    const team = teamAt(data, 0)
    // Generated roster is 23 (14F + 7D + 2G). Adding 3 fill players reaches 26.
    // Give enough room for those 3 × 800K = 2.4M so the roster-full check (not
    // the cap check) fires when we try the 27th player.
    giveHeadroom(team, data.players, 5_000_000)
    for (let i = 0; i < 3; i++) {
      const p = mkSkater(`fill${i}`, 40, 22)
      data.players.set(p.id, p)
      signPlayer({ team, player: p, salary: 800_000, years: 1, year: 2026, players: data.players })
    }
    expect(team.roster.length).toBe(26)
    const extra = mkSkater('x4', 40, 22)
    data.players.set(extra.id, extra)
    expect(() =>
      signPlayer({ team, player: extra, salary: 800_000, years: 1, year: 2026, players: data.players })
    ).toThrow(/roster/)
  })
})

describe('releasePlayer', () => {
  it('removes the player and the cap hit but leaves lines alone', () => {
    const data = gen()
    const team = teamAt(data, 0)
    const p = data.players.get(team.roster[0])!
    const before = capUsedFor(team, data.players)
    const linesBefore = JSON.stringify(team.lines)

    releasePlayer({ team, playerId: p.id, players: data.players })

    expect(team.roster).not.toContain(p.id)
    expect(team.finances.capUsed).toBe(before - p.contract.salary)
    expect(JSON.stringify(team.lines)).toBe(linesBefore)
  })
})

describe('processExpiries', () => {
  it('moves yearsRemaining-0 players off rosters and recomputes the cap', () => {
    const data = gen()
    const teamA = teamAt(data, 1)
    const teamB = teamAt(data, 2)
    const a = data.players.get(teamA.roster[0])!
    const b = data.players.get(teamB.roster[3])!
    a.contract.yearsRemaining = 0
    b.contract.yearsRemaining = 0
    const survivor = data.players.get(teamA.roster[1])!
    const survivorYears = survivor.contract.yearsRemaining

    const { expired } = processExpiries({ teams: data.teams, players: data.players, year: 2026 })

    expect(expired).toContainEqual({ playerId: a.id, teamId: teamA.id })
    expect(expired).toContainEqual({ playerId: b.id, teamId: teamB.id })
    expect(expired).toHaveLength(2)
    expect(teamA.roster).not.toContain(a.id)
    expect(teamB.roster).not.toContain(b.id)
    expect(teamA.finances.capUsed).toBe(capUsedFor(teamA, data.players))
    // No decrement happens here — that is the career layer's season-rollover job.
    expect(survivor.contract.yearsRemaining).toBe(survivorYears)
  })
})

describe('aiResignDay', () => {
  it('re-signs an AI club\'s expiring keeper at the ask', () => {
    const data = gen()
    const userTeamId = data.league.teams[0]
    const team = teamAt(data, 1)
    const top = rosterPlayers(data, team).sort(byOverallDesc)[0]
    expect(overall(top.composites, top.position)).toBeGreaterThanOrEqual(55)
    top.contract.yearsRemaining = 0
    const ask = ownClubAsk(top, 2026) // his ask to his own club (restricted men: CONTRACTS-AUDIT F7)

    const { signings } = aiResignDay({
      teams: data.teams,
      players: data.players,
      userTeamId,
      year: 2026,
      rng: new Rng(5)
    })

    expect(signings).toContainEqual({
      playerId: top.id,
      teamId: team.id,
      salary: ask.salary,
      years: ask.years
    })
    expect(top.contract.yearsRemaining).toBe(ask.years)
    expect(top.contract.expiryYear).toBe(2026 + ask.years)
    expect(team.roster).toContain(top.id)
  })

  it('never re-signs for the user club', () => {
    const data = gen()
    const userTeamId = data.league.teams[0]
    const userTeam = teamAt(data, 0)
    const top = rosterPlayers(data, userTeam).sort(byOverallDesc)[0]
    top.contract.yearsRemaining = 0

    const { signings } = aiResignDay({
      teams: data.teams,
      players: data.players,
      userTeamId,
      year: 2026,
      rng: new Rng(5)
    })

    expect(signings.find((s) => s.playerId === top.id)).toBeUndefined()
    expect(top.contract.yearsRemaining).toBe(0)
  })

  it('lets a keeper walk when the new deal does not fit under the cap', () => {
    const data = gen()
    const userTeamId = data.league.teams[0]
    const team = teamAt(data, 1)
    const top = rosterPlayers(data, team).sort(byOverallDesc)[0]
    top.contract.yearsRemaining = 0
    const ask = ownClubAsk(top, 2026)
    team.finances.salaryCap = capUsedFor(team, data.players) - top.contract.salary + ask.salary - 1

    const { signings } = aiResignDay({
      teams: data.teams,
      players: data.players,
      userTeamId,
      year: 2026,
      rng: new Rng(5)
    })

    expect(signings.find((s) => s.playerId === top.id)).toBeUndefined()
    expect(top.contract.yearsRemaining).toBe(0)
  })
})

describe('contractStatus', () => {
  it('classifies by age and pro service (ELC / RFA / UFA)', () => {
    expect(contractStatus(mkSkater('a', 60, 21))).toBe('ELC') // young, no pro record
    expect(contractStatus(mkSkater('b', 60, 25))).toBe('RFA') // under 27
    expect(contractStatus(mkSkater('c', 60, 28))).toBe('UFA') // 27+
    // 7+ pro seasons makes a sub-27 player a UFA on service.
    const veteranYoung = mkSkater('d', 60, 25)
    ;(veteranYoung as unknown as { stats: unknown[] }).stats = new Array(8).fill({})
    expect(contractStatus(veteranYoung)).toBe('UFA')
  })
})

describe('aiResignDay — restricted free agents', () => {
  it('retains an expiring RFA the club would otherwise let walk as a UFA', () => {
    const data = gen()
    const userTeamId = data.league.teams[0]
    const team = teamAt(data, 1)
    team.finances.salaryCap = capUsedFor(team, data.players) + 10_000_000 // headroom

    // ovr ~52: below the UFA keeper bar (55) and not in the young-keeper branch
    // (age > 23), so as a UFA he'd walk — but as a 25-year-old he's an RFA.
    const rfa = mkSkater('rfa-keep', 52, 25)
    rfa.contract.yearsRemaining = 0
    expect(contractStatus(rfa)).toBe('RFA')
    team.roster.push(rfa.id)
    data.players.set(rfa.id, rfa)

    aiResignDay({ teams: data.teams, players: data.players, userTeamId, year: 2026, rng: new Rng(5) })

    expect(rfa.contract.yearsRemaining).toBeGreaterThan(0)
    expect(team.roster).toContain(rfa.id)
  })

  it('still lets a comparable UFA walk', () => {
    const data = gen()
    const userTeamId = data.league.teams[0]
    const team = teamAt(data, 1)
    team.finances.salaryCap = capUsedFor(team, data.players) + 10_000_000

    const ufa = mkSkater('ufa-walk', 52, 30) // same ovr, but 30 → UFA, not a keeper
    ufa.contract.yearsRemaining = 0
    expect(contractStatus(ufa)).toBe('UFA')
    team.roster.push(ufa.id)
    data.players.set(ufa.id, ufa)

    aiResignDay({ teams: data.teams, players: data.players, userTeamId, year: 2026, rng: new Rng(5) })

    expect(ufa.contract.yearsRemaining).toBe(0)
  })
})

describe('aiFreeAgencyDay', () => {
  it('fills a positional hole: the only team missing a goalie signs the FA goalie', () => {
    const data = gen()
    const userTeamId = data.league.teams[0]
    const team = teamAt(data, 1)
    const backup = rosterPlayers(data, team)
      .filter((p) => p.position === 'G')
      .sort(byOverallDesc)[1]
    releasePlayer({ team, playerId: backup.id, players: data.players })

    const { signings } = aiFreeAgencyDay({
      teams: data.teams,
      players: data.players,
      freeAgentIds: [backup.id],
      userTeamId,
      year: 2026,
      rng: new Rng(9),
      faDay: 1
    })

    expect(signings).toHaveLength(1)
    expect(signings[0].playerId).toBe(backup.id)
    expect(signings[0].teamId).toBe(team.id)
    expect(team.roster).toContain(backup.id)
    expect(team.finances.capUsed).toBe(capUsedFor(team, data.players))
    expect(team.finances.capUsed).toBeLessThanOrEqual(team.finances.salaryCap)
  })

  it('signs nobody when the needing club has no cap space', () => {
    const data = gen()
    const userTeamId = data.league.teams[0]
    const team = teamAt(data, 1)
    const backup = rosterPlayers(data, team)
      .filter((p) => p.position === 'G')
      .sort(byOverallDesc)[1]
    releasePlayer({ team, playerId: backup.id, players: data.players })
    team.finances.salaryCap = capUsedFor(team, data.players) + 100

    const { signings } = aiFreeAgencyDay({
      teams: data.teams,
      players: data.players,
      freeAgentIds: [backup.id],
      userTeamId,
      year: 2026,
      rng: new Rng(9),
      faDay: 1
    })

    expect(signings).toHaveLength(0)
    expect(team.roster).not.toContain(backup.id)
  })

  it('signs better players earlier and only to clubs with a deficit', () => {
    const data = gen()
    const userTeamId = data.league.teams[0]
    const t1 = teamAt(data, 1)
    const t2 = teamAt(data, 2)
    // Open four forward slots: two on t1, two on t2.
    for (const team of [t1, t2]) {
      const fwds = rosterPlayers(data, team)
        .filter((p) => p.position !== 'D' && p.position !== 'G')
        .sort(byOverallDesc)
      releasePlayer({ team, playerId: fwds[fwds.length - 1].id, players: data.players })
      releasePlayer({ team, playerId: fwds[fwds.length - 2].id, players: data.players })
      // Generated rosters now sit near the cap (#176); this test isolates the
      // signing-priority logic, so give both clubs room to actually sign the FAs.
      giveHeadroom(team, data.players, 40_000_000)
    }
    const pool = [88, 82, 76, 70, 64].map((v, i) => {
      const p = mkSkater(`fa${i + 1}`, v, 26)
      data.players.set(p.id, p)
      return p.id
    })

    const day1 = aiFreeAgencyDay({
      teams: data.teams,
      players: data.players,
      freeAgentIds: pool,
      userTeamId,
      year: 2026,
      rng: new Rng(21),
      faDay: 1
    })

    // Three decisions per day: the three best names come off the board first,
    // even though four forward slots are open league-wide.
    expect(day1.signings.map((s) => s.playerId).sort()).toEqual(['fa1', 'fa2', 'fa3'])
    expect(day1.signings[0].playerId).toBe(asPlayerId('fa1'))
    for (const s of day1.signings) {
      expect([t1.id, t2.id]).toContain(s.teamId)
    }

    const day2 = aiFreeAgencyDay({
      teams: data.teams,
      players: data.players,
      freeAgentIds: pool,
      userTeamId,
      year: 2026,
      rng: new Rng(22),
      faDay: 2
    })

    // One forward slot was left league-wide; the better leftover takes it.
    expect(day2.signings).toHaveLength(1)
    expect(day2.signings[0].playerId).toBe(asPlayerId('fa4'))
    const fa5 = data.players.get(asPlayerId('fa5'))!
    expect([t1.roster, t2.roster].some((r) => r.includes(fa5.id))).toBe(false)
  })

  it('is deterministic: same seeds produce the same signings', () => {
    const run = (): string => {
      const data = gen(11)
      const userTeamId = data.league.teams[0]
      const t1 = teamAt(data, 1)
      const t2 = teamAt(data, 2)
      const backup = rosterPlayers(data, t1)
        .filter((p) => p.position === 'G')
        .sort(byOverallDesc)[1]
      releasePlayer({ team: t1, playerId: backup.id, players: data.players })
      const fwds = rosterPlayers(data, t2)
        .filter((p) => p.position !== 'D' && p.position !== 'G')
        .sort(byOverallDesc)
      const cut = [fwds[fwds.length - 1].id, fwds[fwds.length - 2].id]
      for (const id of cut) releasePlayer({ team: t2, playerId: id, players: data.players })

      const pool = [backup.id, ...cut]
      const all = [
        ...aiFreeAgencyDay({ teams: data.teams, players: data.players, freeAgentIds: pool, userTeamId, year: 2026, rng: new Rng(99), faDay: 1 }).signings,
        ...aiFreeAgencyDay({ teams: data.teams, players: data.players, freeAgentIds: pool, userTeamId, year: 2026, rng: new Rng(100), faDay: 2 }).signings
      ]
      return JSON.stringify(all)
    }
    expect(run()).toBe(run())
  })
})

describe('aiFreeAgencyDay posture (LW3)', () => {
  const openTwoForwards = (data: LeagueData, team: Team): void => {
    const fwds = rosterPlayers(data, team)
      .filter((p) => p.position !== 'D' && p.position !== 'G')
      .sort(byOverallDesc)
    releasePlayer({ team, playerId: fwds[fwds.length - 1].id, players: data.players })
    releasePlayer({ team, playerId: fwds[fwds.length - 2].id, players: data.players })
    giveHeadroom(team, data.players, 40_000_000)
  }

  it('a rebuilding club passes on an aging, pricey UFA — a contender lands him', () => {
    const data = gen()
    const userTeamId = data.league.teams[0]
    const rebuild = teamAt(data, 1)
    const contend = teamAt(data, 2)
    openTwoForwards(data, rebuild)
    openTwoForwards(data, contend)
    const vet = mkSkater('vetfa', 85, 32) // ~$9M ask, 3–5y term
    data.players.set(vet.id, vet)

    const { signings } = aiFreeAgencyDay({
      teams: data.teams,
      players: data.players,
      freeAgentIds: [vet.id],
      userTeamId,
      year: 2026,
      rng: new Rng(5),
      faDay: 1,
      postureOf: (tid) =>
        tid === rebuild.id ? 'rebuild' : tid === contend.id ? 'contend' : 'retool',
    })

    expect(signings).toHaveLength(1)
    expect(signings[0].teamId).toBe(contend.id)
    expect(rebuild.roster).not.toContain(vet.id)
  })

  it('a rebuilding club still takes a cheap short-term stopgap', () => {
    const data = gen()
    const userTeamId = data.league.teams[0]
    const rebuild = teamAt(data, 1)
    openTwoForwards(data, rebuild)
    const stopgap = mkSkater('cheapfa', 52, 34) // sub-$1M ask, 1-year term
    data.players.set(stopgap.id, stopgap)

    const { signings } = aiFreeAgencyDay({
      teams: data.teams,
      players: data.players,
      freeAgentIds: [stopgap.id],
      userTeamId,
      year: 2026,
      rng: new Rng(5),
      faDay: 1,
      postureOf: () => 'rebuild',
    })

    expect(signings).toHaveLength(1)
    expect(signings[0].teamId).toBe(rebuild.id)
  })

  it('is neutral when postureOf is absent (behaviour unchanged)', () => {
    const build = (): { data: LeagueData; userTeamId: TeamId; pid: PlayerId } => {
      const data = gen(13)
      const userTeamId = data.league.teams[0]
      openTwoForwards(data, teamAt(data, 1))
      openTwoForwards(data, teamAt(data, 2))
      const p = mkSkater('x', 80, 30)
      data.players.set(p.id, p)
      return { data, userTeamId, pid: p.id }
    }
    const a = build()
    const b = build()
    const noPosture = aiFreeAgencyDay({
      teams: a.data.teams, players: a.data.players, freeAgentIds: [a.pid],
      userTeamId: a.userTeamId, year: 2026, rng: new Rng(7), faDay: 1,
    })
    const retoolAll = aiFreeAgencyDay({
      teams: b.data.teams, players: b.data.players, freeAgentIds: [b.pid],
      userTeamId: b.userTeamId, year: 2026, rng: new Rng(7), faDay: 1, postureOf: () => 'retool',
    })
    expect(JSON.stringify(noPosture.signings)).toBe(JSON.stringify(retoolAll.signings))
  })
})

describe('initialPicks', () => {
  it('gives every club its own picks for 3 drafts, 2 rounds by default', () => {
    const teamIds = [asTeamId('t0'), asTeamId('t1')]
    const picks = initialPicks({ teamIds, firstDraftYear: 2027 })
    expect(picks).toHaveLength(2 * 3 * 2)
    for (const pick of picks) {
      expect(pick.ownerTeamId).toBe(pick.originalTeamId)
      expect([2027, 2028, 2029]).toContain(pick.year)
      expect([1, 2]).toContain(pick.round)
    }
    for (const id of teamIds) {
      for (const year of [2027, 2028, 2029]) {
        expect(picks.filter((p) => p.ownerTeamId === id && p.year === year)).toHaveLength(2)
      }
    }
  })

  it('honors yearsAhead and rounds overrides', () => {
    const picks = initialPicks({
      teamIds: [asTeamId('t0')],
      firstDraftYear: 2027,
      yearsAhead: 1,
      rounds: 3
    })
    expect(picks).toHaveLength(3)
    expect(picks.map((p) => p.round)).toEqual([1, 2, 3])
    expect(picks.every((p) => p.year === 2027)).toBe(true)
  })
})

describe('some unrestricted men test the market (CONTRACTS-AUDIT F6)', () => {
  const men = (n: number, pers: Record<string, number>) =>
    Array.from({ length: n }, (_, i) => mkSkater(`tm-${JSON.stringify(pers)}-${i}`, 80, 29, pers))

  it('is the same answer every time for the same man and summer', () => {
    for (const p of men(40, {})) expect(testsMarket(p, 2027)).toBe(testsMarket(p, 2027))
  })

  it('the ambitious go to market more often than the loyal, and most still stay', () => {
    const share = (ps: Player[]) => ps.filter((p) => testsMarket(p, 2027)).length / ps.length
    const ambitious = share(men(300, { ambition: 18, loyalty: 4 }))
    const loyal = share(men(300, { ambition: 4, loyalty: 18 }))
    expect(ambitious).toBeGreaterThan(loyal)
    expect(ambitious).toBeLessThan(0.5)
    expect(loyal).toBeGreaterThan(0)
  })

  it('never a restricted man, a fringe player or an old veteran', () => {
    for (let i = 0; i < 60; i++) {
      expect(testsMarket(mkSkater(`rfa-${i}`, 85, 23, { ambition: 20, loyalty: 1 }), 2027)).toBe(false)
      expect(testsMarket(mkSkater(`old-${i}`, 85, 35, { ambition: 20, loyalty: 1 }), 2027)).toBe(false)
      expect(testsMarket(mkSkater(`low-${i}`, 50, 29, { ambition: 20, loyalty: 1 }), 2027)).toBe(false)
    }
  })
})

describe('a restricted man asks his own club less (CONTRACTS-AUDIT F7)', () => {
  const rfa = (id: string, age: number, seasons: number) => {
    const p = mkSkater(id, 78, age)
    p.stats = Array.from({ length: seasons }, () => ({}) as never)
    p.contract.yearsRemaining = 0
    return p
  }

  it('a UFA asks his own club the market price', () => {
    const p = mkSkater('own-ufa', 78, 29)
    expect(ownClubAsk(p, 2027)).toEqual(askTerms(p, 2027))
  })

  it('an RFA asks less than the market, and more once he has arbitration rights', () => {
    const young = rfa('own-rfa-22', 22, 4)
    const arb = rfa('own-rfa-24', 24, 4)
    const share = (p: Player) => ownClubAsk(p, 2027).salary / askTerms(p, 2027).salary
    expect(share(young)).toBeLessThan(1)
    expect(share(young)).toBeGreaterThanOrEqual(0.79)
    expect(share(arb)).toBeLessThan(1)
    expect(share(arb)).toBeGreaterThan(share(young) - 0.001)
  })
})

describe('AI clubs extend their core early (CONTRACTS-AUDIT F8)', () => {
  it('spreads the early deals over summer, fall and the run-up to the deadline, and leaves some to June', () => {
    const tally = { summer: 0, fall: 0, winter: 0, june: 0 }
    for (let i = 0; i < 400; i++) {
      const slot = aiExtensionSlot(mkSkater(`slot-${i}`, 78, 26), 2027)
      tally[slot.when]++
      if (slot.when === 'winter') expect(slot.at).toBeLessThan(0.75) // before the deadline
      expect(aiExtensionSlot(mkSkater(`slot-${i}`, 78, 26), 2027)).toEqual(slot)
    }
    expect(tally.summer + tally.fall).toBeGreaterThan(tally.winter)
    expect(tally.winter).toBeGreaterThan(0)
    expect(tally.june).toBeGreaterThan(0)
  })

  it('offers a final-year core man his own-club price when it fits next season', () => {
    const data = gen()
    const team = teamAt(data, 1)
    const p = mkSkater('ext-core', 80, 24)
    p.contract.yearsRemaining = 1
    data.players.set(p.id, p)
    team.roster.push(p.id)
    const persona = { loyalty: 0.5, capDiscipline: 0.5 }
    const offer = aiExtensionOffer({ team, player: p, players: data.players, year: 2026, committedNext: 0, persona, posture: 'retool' })
    expect(offer).toEqual({ salary: ownClubAsk(p, 2026).salary, years: Math.min(8, ownClubAsk(p, 2026).years) })
    // Not with two years left, not for depth, not when next season is full.
    p.contract.yearsRemaining = 2
    expect(aiExtensionOffer({ team, player: p, players: data.players, year: 2026, committedNext: 0, persona, posture: 'retool' })).toBeNull()
    p.contract.yearsRemaining = 1
    expect(aiExtensionOffer({ team, player: p, players: data.players, year: 2026, committedNext: team.finances.salaryCap, persona, posture: 'retool' })).toBeNull()
    const depth = mkSkater('ext-depth', 55, 24)
    depth.contract.yearsRemaining = 1
    expect(aiExtensionOffer({ team, player: depth, players: data.players, year: 2026, committedNext: 0, persona, posture: 'retool' })).toBeNull()
  })
})

describe('old men sign short (CONTRACTS-AUDIT F9)', () => {
  it('two years at most from 35, one from 38, a year more for the elite', () => {
    for (let i = 0; i < 80; i++) {
      expect(askTerms(mkSkater(`old35-${i}`, 70, 36), 2027).years).toBeLessThanOrEqual(2)
      expect(askTerms(mkSkater(`old39-${i}`, 70, 39), 2027).years).toBe(1)
      expect(askTerms(mkSkater(`elite39-${i}`, 95, 39), 2027).years).toBeLessThanOrEqual(2)
    }
  })
})

describe('goalies are paid for starting, not for a rating (CONTRACTS-AUDIT F12)', () => {
  const goalie = (id: string, age = 28): Player => ({ ...mkSkater(id, 75, age), position: 'G' as Position })
  const read = new Map<string, { tier: number; standing?: number }>()
  const share = (id: string, tier: number, standing: number | undefined, age = 28): number => {
    read.set(id, standing === undefined ? { tier } : { tier, standing })
    return askTerms(goalie(id, age), 2027).salary / 88_000_000
  }
  it('elite starters 8-11% of the cap, solid starters 4-6%, backups 1-3% however well rated', () => {
    setGoalieMarket((p) => read.get(p.id as string))
    try {
      const elite = share('g-elite', 1, 1)
      expect(elite).toBeGreaterThan(0.095)
      expect(elite).toBeLessThan(0.115)
      const solid = share('g-solid', 0.78, 1)
      expect(solid).toBeGreaterThan(0.04)
      expect(solid).toBeLessThan(0.07)
      // A backup rated among the league's twenty best: tandem money at most.
      const goodBackup = share('g-goodbackup', 0.7, 0)
      expect(goodBackup).toBeLessThan(0.04)
      const backup = share('g-backup', 0.45, 0)
      expect(backup).toBeGreaterThan(0.008)
      expect(backup).toBeLessThan(0.03)
      // The best-ranked man in the league who has been backing up gets part of
      // the way on his rating: a 1B's money, well short of a No. 1's.
      const topBackup = share('g-topbackup', 0.97, 0)
      expect(topBackup).toBeLessThan(elite * 0.65)
      expect(topBackup).toBeGreaterThan(backup)
      // An old starter comes down.
      expect(share('g-old', 1, 1, 36)).toBeLessThan(elite * 0.85)
    } finally {
      setGoalieMarket(null)
    }
  })
})
