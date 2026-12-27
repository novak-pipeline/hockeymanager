/**
 * Entry-level contracts and draft rights, end to end through the Career: the
 * gate the Actions menu reads, the table, rights expiry for the GM and the AI
 * clubs, the slide, the exploit guards at the table, and old saves.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { buildCompetitions, type RawCompetition } from '@data/leagueWorld'
import { asPlayerId, type Player, type TeamId } from '@domain'
import { retirementRecapture, shapedStructure } from '@engine/league/contractStructure'
import { elcCeiling, standardEntryLevel } from '@engine/league/entryLevel'
import { Career } from './career'

const SEED = 4242

/** A generated league with a junior, a college and a European league beside it. */
function world(): { data: ReturnType<typeof generateLeague>; career: Career; user: TeamId; rival: TeamId; home: Record<'OHL' | 'NCAA' | 'SHL', Player[]> } {
  const data = generateLeague({ seed: SEED })
  const ids = data.league.teams
  const comps: RawCompetition[] = [
    { id: 'ohl', name: 'Ontario League', abbrev: 'OHL', nation: 'Canada', level: 1, reputation: 13 },
    { id: 'ncaa', name: 'College', abbrev: 'NCAA', nation: 'United States', level: 1, reputation: 12 },
    { id: 'shl', name: 'Swedish League', abbrev: 'SHL', nation: 'Sweden', level: 1, reputation: 15 },
  ]
  const worldTeams = ids.slice(ids.length - 3)
  data.league.teams = ids.slice(0, ids.length - 3)
  data.league.competitions = buildCompetitions({
    comps,
    membership: worldTeams.map((teamId, i) => ({ teamId, competitionId: comps[i]!.id })),
    season: 2025,
  })
  const home = { OHL: [] as Player[], NCAA: [] as Player[], SHL: [] as Player[] }
  worldTeams.forEach((tid, i) => {
    const t = data.teams.get(tid)!
    t.tier = 'world'
    for (const pid of t.roster) {
      const p = data.players.get(pid)!
      p.stats = []
      p.age = 19
      p.personality.loyalty = 10
      p.personality.ambition = 10
      home[(['OHL', 'NCAA', 'SHL'] as const)[i]!].push(p)
    }
  })
  const user = data.league.teams[0]!
  const rival = data.league.teams[1]!
  return { data, career: new Career(data, SEED, user), user, rival, home }
}

/** A prospect held by a club, drafted in `draftYear`. */
function rights(p: Player, club: TeamId, draftYear: number, round = 1): Player {
  p.rightsTeamId = club
  p.nhlDrafted = true
  p.draftYear = draftYear
  p.draftRound = round
  p.draftOverall = round * 20
  return p
}

const c = (career: Career): any => career

/** Find a man his camp says yes to, so a test isn't hostage to one hash. */
function willing(career: Career, pool: Player[]): Player {
  const hit = pool.find((p) => c(career).entryLevelGate(p.id as string).stance === 'ready')
  if (!hit) throw new Error('no ready prospect in the pool')
  return hit
}

describe('the sign action', () => {
  it('opens on a junior whose rights we hold, and only ours', () => {
    const { career, user, rival, home } = world()
    const mine = rights(home.OHL[0]!, user, 2025)
    const theirs = rights(home.OHL[1]!, rival, 2025)
    expect(c(career).entryLevelGate(mine.id as string)).toMatchObject({ applies: true, rightsHeld: true })
    expect(c(career).entryLevelGate(theirs.id as string).applies).toBe(false)
  })

  it('stays open through a college season and a European season: the calendar never shuts it', () => {
    const { career, user, home } = world()
    const college = rights(home.NCAA[0]!, user, 2025)
    const euro = rights(home.SHL[0]!, user, 2025)
    expect(c(career).entryLevelGate(college.id as string).open).toBe(true)
    expect(c(career).entryLevelGate(euro.id as string).open).toBe(true)
    expect(career.getPlayer(college.id as string).actionFacts?.entryLevel?.open).toBe(true)
  })

  it('an undrafted man past draft age can be offered the same deal', () => {
    const { career, home } = world()
    const p = home.OHL[2]!
    p.age = 21
    p.nhlDrafted = false
    expect(c(career).entryLevelGate(p.id as string).applies).toBe(true)
  })

  it('a draft-eligible kid is not on offer: you get him at the draft', () => {
    const { career, home } = world()
    const p = home.OHL[3]!
    p.age = 18
    p.nhlDrafted = false
    expect(c(career).entryLevelGate(p.id as string).applies).toBe(false)
  })

  it('says so once he is signed', () => {
    const { career, user, home } = world()
    for (const p of home.OHL) rights(p, user, 2025)
    const p = willing(career, home.OHL)
    const v = career.startNegotiation(p.id as string)
    expect(v.kind).toBe('entryLevel')
    const r = career.submitNegotiationOffer(p.id as string, { salary: v.askSalary, years: v.askYears, signingBonusPct: v.askBonusPct, clause: 'none', twoWay: true, perfBonus: v.askPerfBonus ?? 0, minorSalary: v.askMinorSalary ?? 0 })
    expect(r.signed).toBe(true)
    expect(c(career).entryLevelGate(p.id as string)).toMatchObject({ open: false, reason: expect.stringContaining('Already') })
    expect(p.contract.entryLevel?.signedAge).toBe(19)
    expect(p.contract.yearsRemaining).toBe(3)
  })
})

describe('signing moves him the right way', () => {
  it('a teenager on a junior ticket goes back and still counts against the limit', () => {
    const { career, user, data, home } = world()
    for (const p of home.OHL) rights(p, user, 2025)
    const p = willing(career, home.OHL)
    const before = c(career).orgContractCount(user)
    career.startNegotiation(p.id as string)
    career.delegateNegotiation(p.id as string)
    expect(data.teams.get(c(career).amateurHomeOf(p).team.id)!.roster).toContain(p.id)
    expect(c(career).orgContractCount(user)).toBe(before + 1)
  })

  it('an unsigned pick is not a contract, whatever his club back home pays him', () => {
    const { career, user, home } = world()
    const before = c(career).orgContractCount(user)
    rights(home.OHL[0]!, user, 2025)
    expect(home.OHL[0]!.contract.yearsRemaining).toBeGreaterThanOrEqual(0)
    expect(c(career).orgContractCount(user)).toBe(before)
  })
})

describe('the contract limit counts league deals', () => {
  it('a minor-league-only deal on the farm does not count; a league deal does', () => {
    const { career, user, data } = world()
    const nhl = data.teams.get(user)!
    const farm = data.teams.get(nhl.affiliateId!)
    if (!farm) return
    const before = c(career).orgContractCount(user)
    const cheap = [...data.players.values()].find((p) => !nhl.roster.includes(p.id) && !farm.roster.includes(p.id))!
    cheap.contract = { salary: 200_000, yearsRemaining: 2, expiryYear: 2030, noTradeClause: false, twoWay: true }
    farm.roster.push(cheap.id)
    expect(c(career).orgContractCount(user)).toBe(before)
    cheap.contract.salary = 900_000
    expect(c(career).orgContractCount(user)).toBe(before + 1)
  })
})

describe('rights run out', () => {
  it('the AGM closes the men the GM handed him, and only those', () => {
    const { career, user, home } = world()
    const six = home.OHL.slice(0, 6)
    for (const p of six) {
      rights(p, user, 2020, 1); p.rightsDeadlineYear = 2027
      expect(career.setProspectLeftUnsigned(p.id as string, false).ok).toBe(true)
    }
    c(career).resolveRightsDeadlines(2027, 'june')
    const signed = six.filter((p) => p.contract.entryLevel)
    expect(signed.length).toBeGreaterThan(six.length / 2)
    expect(career.getInbox().items.some((n) => n.headline.includes('first contract'))).toBe(true)
  })

  it('a kid the GM told the AGM to leave lapses, and at 20 he goes back in the draft', () => {
    const { career, user, home } = world()
    const p = rights(home.OHL[0]!, user, 2025)
    p.age = 20
    p.rightsDeadlineYear = 2027
    expect(career.setProspectLeftUnsigned(p.id as string, true).ok).toBe(true)
    c(career).resolveRightsDeadlines(2027, 'june')
    expect(p.rightsTeamId).toBeUndefined()
    expect(p.draftReentry).toBe(true)
    expect(c(career).isEntryDraftEligible(p)).toBe(true)
    expect(p.lapsedRights?.draftYear).toBe(2025)
    expect(career.getInbox().items.some((n) => n.headline.includes('rights have lapsed'))).toBe(true)
  })

  it('past draft age a lapsed man reaches the market with no double rostering', () => {
    const { career, user, data, home } = world()
    const p = rights(home.NCAA[0]!, user, 2023)
    p.age = 23
    p.rightsDeadlineYear = 2027
    // A senior: his college eligibility is spent, so his rights run out on the clock.
    p.collegeYear = 4
    p.collegeYearSeason = c(career).year
    const team = c(career).amateurHomeOf(p).team
    for (const g of [p.ratings.technical, p.ratings.physical, p.ratings.mental, p.ratings.goalie]) {
      if (g) for (const k of Object.keys(g)) (g as unknown as Record<string, number>)[k] = 70
    }
    career.setProspectLeftUnsigned(p.id as string, true)
    c(career).resolveRightsDeadlines(2027, 'college')
    if (c(career).faPool.includes(p.id)) expect(data.teams.get(team.id)!.roster).not.toContain(p.id)
    else expect(data.teams.get(team.id)!.roster).toContain(p.id)
    expect(p.rightsTeamId).toBeUndefined()
  })

  it('AI clubs live by the same clock: most sign, the rest lapse', () => {
    const { career, rival, home } = world()
    const all = [...home.OHL, ...home.NCAA, ...home.SHL]
    all.forEach((p, i) => { rights(p, rival, 2020, 1 + (i % 7)); p.rightsDeadlineYear = 2027 })
    // Drafted in 2020: the college men have used their four years.
    for (const p of home.NCAA) { p.collegeYear = 4; p.collegeYearSeason = c(career).year }
    c(career).resolveRightsDeadlines(2027, 'june')
    c(career).resolveRightsDeadlines(2027, 'college')
    const signed = all.filter((p) => p.contract.entryLevel).length
    const lapsed = all.filter((p) => !p.rightsTeamId).length
    expect(signed + lapsed).toBe(all.length)
    expect(signed).toBeGreaterThan(0)
    expect(lapsed).toBeGreaterThan(0)
  })

  it('a veteran abroad just comes off the list, no mail, his draft record intact', () => {
    const { career, user, home } = world()
    const p = rights(home.SHL[0]!, user, 2012)
    p.age = 32
    p.rightsDeadlineYear = 2027
    c(career).resolveRightsDeadlines(2027, 'june')
    expect(p.rightsTeamId).toBeUndefined()
    expect(p.draftYear).toBe(2012)
    expect(p.lapsedRights).toBeUndefined()
    expect(career.getInbox().items.some((n) => n.playerId === (p.id as string))).toBe(false)
  })

  it('past draft age a lapsed man can be offered a first contract by anyone', () => {
    const { career, rival, home } = world()
    const p = rights(home.OHL[0]!, rival, 2024)
    p.age = 22
    p.rightsDeadlineYear = 2027
    c(career).lapseRights(p, c(career).data.teams.get(rival), c(career).amateurHomeOf(p), 2027)
    expect(p.lapsedRights?.club).toBeTruthy()
    expect(c(career).isFirstContract(p)).toBe(true)
  })

  it('never touches a man with time left on the clock', () => {
    const { career, rival, home } = world()
    const p = rights(home.SHL[0]!, rival, 2026)
    p.rightsDeadlineYear = 2030
    c(career).resolveRightsDeadlines(2027, 'june')
    expect(p.rightsTeamId).toBe(rival)
    expect(p.contract.entryLevel).toBeUndefined()
  })

  it('the GM hears about it before it happens', () => {
    const { career, user, home } = world()
    const p = rights(home.OHL[0]!, user, 2024)
    p.rightsDeadlineYear = c(career).nextDeadlineYear()
    c(career).warnExpiringRights('late')
    c(career).warnExpiringRights('late')
    const mail = career.getInbox().items.filter((n) => n.playerId === (p.id as string) && n.category === 'contract')
    expect(mail).toHaveLength(1)
    expect(mail[0]!.body).toContain(String(p.rightsDeadlineYear))
  })
})

describe('the slide mail', () => {
  it('a summer of slides is one note, not a row of them', () => {
    const { career, user, home } = world()
    for (const p of home.OHL.slice(0, 3)) {
      rights(p, user, 2025)
      p.age = 18
      p.contract = standardEntryLevel(p, 2027)
      p.contract.yearsRemaining -= 1
    }
    c(career).applyEntryLevelSlides()
    const mail = career.getInbox().items.filter((n) => n.headline.includes('slide'))
    expect(mail).toHaveLength(1)
    expect(mail[0]!.body).toContain(home.OHL[2]!.name)
  })
})

describe('the slide runs at rollover', () => {
  it('gives a dead year back and tells the GM', () => {
    const { career, user, home } = world()
    for (const p of home.OHL) rights(p, user, 2025)
    const p = willing(career, home.OHL)
    p.age = 18
    career.startNegotiation(p.id as string)
    career.delegateNegotiation(p.id as string)
    const before = p.contract.yearsRemaining
    p.contract.yearsRemaining -= 1 // the clock ticked
    c(career).applyEntryLevelSlides()
    expect(p.contract.yearsRemaining).toBe(before)
    expect(career.getInbox().items.some((n) => n.headline.includes('slides'))).toBe(true)
  })
})

describe('exploit guards at the table', () => {
  function veteranTalks(): { career: Career; p: Player; ask: { salary: number; years: number } } {
    const { career, data } = world()
    const pool = [...data.players.values()].filter((x) => x.position !== 'G' && x.age >= 28 && !career.getPlayer(x.id as string).isOwn)
    const p = pool[0]!
    c(career).faPool.push(p.id)
    for (const t of data.teams.values()) t.roster = t.roster.filter((id) => id !== p.id)
    const v = career.startNegotiation(p.id as string)
    return { career, p, ask: { salary: v.askSalary, years: v.askYears } }
  }

  it('a steep structure cannot be tabled', () => {
    const { career, p } = veteranTalks()
    const payYears = [{ salary: 12_000_000, bonus: 0 }, { salary: 1_000_000, bonus: 0 }, { salary: 1_000_000, bonus: 0 }]
    const r = career.submitNegotiationOffer(p.id as string, { salary: 0, years: 0, signingBonusPct: 0, clause: 'none', twoWay: false, payYears })
    expect(r.signed).toBe(false)
    expect(r.view.rounds).toHaveLength(0)
    expect(career.readNegotiationOffer(p.id as string, { salary: 0, years: 0, signingBonusPct: 0, clause: 'none', twoWay: false, payYears }).problems.length).toBeGreaterThan(0)
  })

  it('a two-way cannot be used to dodge waivers on real money', () => {
    const { career, p, ask } = veteranTalks()
    const read = career.readNegotiationOffer(p.id as string, { salary: Math.max(ask.salary, 3_000_000), years: ask.years, signingBonusPct: 0, clause: 'none', twoWay: true })
    expect(read.problems.join(' ')).toContain('two-way')
  })

  it('an outside club cannot offer the eighth year', () => {
    const { career, p, ask } = veteranTalks()
    expect(career.readNegotiationOffer(p.id as string, { salary: ask.salary, years: 8, signingBonusPct: 0, clause: 'none', twoWay: false }).problems.length).toBeGreaterThan(0)
  })

  it('reads in words, never a number', () => {
    const { career, p, ask } = veteranTalks()
    const read = career.readNegotiationOffer(p.id as string, { salary: Math.round(ask.salary * 0.5), years: ask.years, signingBonusPct: 0, clause: 'none', twoWay: false, payYears: shapedStructure(Math.round(ask.salary * 0.5), ask.years, 'flat') })
    expect(read.read).not.toMatch(/%|\d/)
  })

  it('a clause on a young man is refused, not silently stripped later', () => {
    const { career, data } = world()
    const p = [...data.players.values()].find((x) => x.age === 24 && x.position !== 'G' && x.stats.length < 7)!
    c(career).faPool.push(p.id)
    for (const t of data.teams.values()) t.roster = t.roster.filter((id) => id !== p.id)
    const v = career.startNegotiation(p.id as string)
    expect(v.limits?.clauseAllowed).toBe(false)
    const r = career.readNegotiationOffer(p.id as string, { salary: v.askSalary, years: v.askYears, signingBonusPct: 0, clause: 'full', twoWay: false })
    expect(r.problems.length).toBeGreaterThan(0)
  })

  it('an entry-level offer cannot go past the ceiling', () => {
    const { career, user, home } = world()
    for (const p of home.OHL) rights(p, user, 2025)
    const p = willing(career, home.OHL)
    const v = career.startNegotiation(p.id as string)
    const r = career.readNegotiationOffer(p.id as string, { salary: elcCeiling() + 25_000, years: v.askYears, signingBonusPct: 0, clause: 'none', twoWay: true, perfBonus: 0, minorSalary: v.askMinorSalary ?? 0 })
    expect(r.problems.length).toBeGreaterThan(0)
  })

  it('a full book of performance bonuses never stops a first contract: it warns, and he signs', () => {
    const { career, user, home } = world()
    for (const p of home.OHL) rights(p, user, 2025)
    const p = willing(career, home.OHL)
    const v = career.startNegotiation(p.id as string)
    const offer = { salary: v.askSalary, years: v.askYears, signingBonusPct: v.askBonusPct, clause: 'none' as const, twoWay: true, perfBonus: 850_000, minorSalary: v.askMinorSalary ?? 0 }
    expect(career.readNegotiationOffer(p.id as string, offer).veteranRule).toBeUndefined()
    c(career).perfBonusExposure = () => 50_000_000
    const read = career.readNegotiationOffer(p.id as string, offer)
    expect(read.problems).toEqual([])
    expect(read.veteranRule).toMatch(/You can still sign him/)
    expect(career.submitNegotiationOffer(p.id as string, offer).signed).toBe(true)
  })

  it('the offer screen states the 35-and-over charge, and it is the one a retirement leaves', () => {
    const { career, p } = veteranTalks()
    p.age = 36
    const offer = { salary: 4_000_000, years: 3, signingBonusPct: 0, clause: 'none' as const, twoWay: false, payYears: shapedStructure(4_000_000, 3, 'flat') }
    const read = career.readNegotiationOffer(p.id as string, offer)
    expect(read.veteranRule).toContain('36')
    expect(read.veteranRule).toContain('$4 million')
    expect(read.veteranRule).toContain('$8 million')
    // One-year deals leave nothing behind; the line stays off.
    expect(career.readNegotiationOffer(p.id as string, { ...offer, years: 1, payYears: shapedStructure(4_000_000, 1, 'flat') }).veteranRule).toBeUndefined()
    p.age = 33
    expect(career.readNegotiationOffer(p.id as string, offer).veteranRule).toBeUndefined()
    // The engine charges exactly what the screen said: sign at 36, one season played, retire.
    const deal = { salary: 4_000_000, yearsRemaining: 2, expiryYear: 0, noTradeClause: false, twoWay: false, signedAge: 36, payYears: shapedStructure(4_000_000, 3, 'flat') }
    expect(retirementRecapture(deal)).toBe(8_000_000)
  })

  it('a no-move stops the send-down; a limited list only stops its own clubs', () => {
    const { career, user, rival, data } = world()
    const nhl = data.teams.get(user)!
    const id = nhl.roster.find((x) => data.players.get(x)!.position !== 'G')!
    const p = data.players.get(id)!
    p.contract.noTradeClause = true
    p.contract.clause = 'full'
    const res = career.sendDown(id as string)
    expect(res.ok).toBe(false)
    p.contract.clause = 'modified'
    p.contract.noTradeList = [rival as string]
    expect(c(career).playerWaivesTo(p, rival)).toBe(false)
    expect(c(career).playerWaivesTo(p, data.league.teams[2]!)).toBe(true)
  })
})

describe('saves', () => {
  it('a snapshot round-trip keeps the deal, the rights clock and the GM\'s calls', () => {
    const { career, user, home } = world()
    for (const p of home.OHL) rights(p, user, 2025)
    const p = willing(career, home.OHL)
    career.startNegotiation(p.id as string)
    career.delegateNegotiation(p.id as string)
    const other = home.OHL.find((x) => x.id !== p.id)!
    career.setProspectLeftUnsigned(other.id as string, false)
    const back = Career.fromSnapshot(JSON.parse(JSON.stringify(career.exportSnapshot('t', '2026-11-05T00:00:00.000Z'))))
    const q = c(back).data.players.get(p.id)
    expect(q.contract.entryLevel).toEqual(p.contract.entryLevel)
    expect(q.contract.payYears).toEqual(p.contract.payYears)
    expect(c(back).elcAgmSigns.has(other.id as string)).toBe(true)
  })

  it('an old save loads: no flags invented, no money lost, a season of grace on the clock', () => {
    const { career, user, home } = world()
    const prospect = rights(home.OHL[0]!, user, 2019) // long past the clock
    const snap = JSON.parse(JSON.stringify(career.exportSnapshot('t', '2026-11-05T00:00:00.000Z')))
    delete snap.elcAgmSigns
    delete snap.gmSignsRule
    delete snap.elcWarned
    delete snap.campPromises
    const players = snap.leagueData.players as Array<[string, any]> | Record<string, any>
    const list = Array.isArray(players) ? players.map((x: any) => (Array.isArray(x) ? x[1] : x)) : Object.values(players)
    for (const pl of list) {
      delete pl.rightsDeadlineYear
      delete pl.contract.signedAge
    }
    const back = Career.fromSnapshot(snap)
    const year = c(back).year
    const q: Player = c(back).data.players.get(asPlayerId(prospect.id as string))
    expect(q.contract.entryLevel).toBeUndefined()
    const salaries = [...c(career).data.players.values()].reduce((s: number, x: any) => s + x.contract.salary, 0)
    const after = [...c(back).data.players.values()].reduce((s: number, x: any) => s + x.contract.salary, 0)
    expect(after).toBe(salaries)
    expect(c(back).entryLevelGate(q.id as string).applies).toBe(true)
    expect(q.rightsDeadlineYear).toBe(year + 2)
    c(back).resolveRightsDeadlines(year + 1, 'june')
    expect(q.rightsTeamId).toBe(user)
  })
})
