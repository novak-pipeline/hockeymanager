/**
 * The owner's three contract calls: the undecided-RFA prompt before July 1, the
 * roster stop at the close of free agency, and talks open whenever the real
 * league lets them be open.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { buildCompetitions, type RawCompetition } from '@data/leagueWorld'
import type { Player, TeamId } from '@domain'
import { rightsDeadlineDate } from '@engine/league/entryLevel'
import { Career } from './career'
import { routeContinue } from './beatGates'
import { runAutopilot } from './autopilot/autopilot'

const SEED = 4242
const FA_LAST_DAY = 7 // FREE_AGENCY.days - 1: the next press closes the market

function world(): { career: Career; user: TeamId; home: Record<'OHL' | 'NCAA' | 'SHL', Player[]> } {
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
  return { career: new Career(data, SEED, user), user, home }
}

const c = (career: Career): any => career
const userRoster = (career: Career): Player[] => c(career).userTeam.roster.map((id: unknown) => c(career).data.players.get(id))

function rights(p: Player, club: TeamId, draftYear: number): Player {
  p.rightsTeamId = club
  p.nhlDrafted = true
  p.draftYear = draftYear
  p.draftRound = 1
  p.draftOverall = 20
  return p
}

/** A young skater on the GM's club whose deal is up: a restricted free agent. */
function pendingRfa(career: Career): Player {
  const p = userRoster(career).find((x) => x.position !== 'G')!
  p.age = 23
  p.stats = []
  p.contract.yearsRemaining = 0
  return p
}

/** To the last press of the June window. */
function toLastJunePress(career: Career): void {
  for (let i = 0; i < 40 && (c(career).offseason.resignDay ?? 0) < 4 || c(career).devCampPending; i++) career.advanceOffseason()
  expect(c(career).offseason.stage).toBe('resign')
  expect(c(career).offseason.resignDay).toBe(4)
}

describe('1. the undecided-RFA prompt', () => {
  it('lists every undecided RFA on the last press, and Continue asks first', () => {
    const { career } = world()
    const rfa = pendingRfa(career)
    career.startAtOffseason()
    toLastJunePress(career)
    const dash = career.getDashboard()
    expect(dash.julyFirstPrompt?.map((m) => m.playerId)).toContain(rfa.id)
    expect(routeContinue({ dashboard: dash, screen: 'dashboard', lastRoute: null })).toMatchObject({ kind: 'hardGate', screen: 'offseason' })
    // A batch sim can't run past it either.
    expect(career.advance(5)).toBe(0)
    expect(c(career).offseason.stage).toBe('resign')
  })

  it('having seen the list he can go on, and the RFA walks as he always did', () => {
    const { career } = world()
    const rfa = pendingRfa(career)
    career.startAtOffseason()
    toLastJunePress(career)
    career.answerJulyFirstPrompt()
    expect(career.getDashboard().julyFirstPrompt).toBeUndefined()
    career.advance(1)
    expect(c(career).offseason.stage).toBe('freeAgency')
    expect(c(career).faPool).toContain(rfa.id)
  })

  it('no prompt once he has been tendered, and the tender still signs July 1', () => {
    const { career } = world()
    const rfa = pendingRfa(career)
    career.startAtOffseason()
    toLastJunePress(career)
    career.tenderQualifyingOffer(rfa.id as string)
    expect(career.getDashboard().julyFirstPrompt).toBeUndefined()
    career.advanceOffseason()
    expect(rfa.contract.yearsRemaining).toBe(1)
  })

  it('a headless engine rolls past, as with the captain gate', () => {
    const { career } = world()
    pendingRfa(career)
    career.startAtOffseason()
    toLastJunePress(career)
    expect(career.step()).toBe(true)
    expect(c(career).offseason.stage).toBe('freeAgency')
  })
})

/** Free agency on its last day with the org short of goalies. The farm top-up
 *  and the world sweep are stubbed so the hole survives to the close. */
function shortRosterAtClose(career: Career): { goalies: () => Player[] } {
  career.startAtOffseason()
  const inner = c(career)
  inner.offseason.stage = 'freeAgency'
  inner.offseason.faDay = FA_LAST_DAY
  inner.devCampPending = false
  inner.stockFarmClubs = () => {}
  inner.runWorldFreeAgency = () => {}
  const isG = (id: unknown): boolean => inner.data.players.get(id)?.position === 'G'
  const nhl = inner.userTeam
  const farm = inner.userFarm
  nhl.roster = nhl.roster.filter((id: unknown) => !isG(id))
  if (farm) farm.roster = farm.roster.filter((id: unknown) => !isG(id))
  // Put unattached goalies on the open market so the GM has men to sign: a few,
  // whatever size the market already is.
  const poolGoalies = (): number => inner.faPool.filter((id: unknown) => isG(id)).length
  for (const p of inner.data.players.values() as Iterable<Player>) {
    if (p.position !== 'G' || poolGoalies() >= 6) continue
    if ([...inner.data.teams.values()].some((t: any) => t.roster.includes(p.id))) continue
    delete p.retiredYear
    if (!inner.faPool.includes(p.id)) inner.faPool.push(p.id)
  }
  return { goalies: () => [...nhl.roster, ...(farm?.roster ?? [])].map((id: unknown) => inner.data.players.get(id)).filter((p: Player) => p.position === 'G') }
}

describe('2. the roster stop', () => {
  it('stops the calendar and signs nobody until the GM acts', () => {
    const { career } = world()
    const { goalies } = shortRosterAtClose(career)
    expect(c(career).orgRosterHoles()).toEqual([{ grp: 'G', short: 2 }])
    career.advanceOffseason()
    expect(c(career).offseason.stage).toBe('freeAgency')
    expect(goalies()).toEqual([])
    const dash = career.getDashboard()
    expect(dash.rosterStop).toMatch(/2 goalies/)
    expect(dash.continueLabel).toMatch(/roster is short/)
    expect(routeContinue({ dashboard: dash, screen: 'dashboard', lastRoute: null })).toMatchObject({ kind: 'hardGate', screen: 'faMarket' })
    expect(career.advanceOffseason()).toBe(false)
    expect(career.advanceOffseason()).toBe(false)
    expect(goalies()).toEqual([])
    expect(career.getInbox().items.some((n) => /forced deal/.test(n.headline))).toBe(false)
  })

  it('the emergency button fills it, cheapest first, one year each, nobody past the minimum', () => {
    const { career } = world()
    const { goalies } = shortRosterAtClose(career)
    career.advanceOffseason()
    const r = career.signEmergencyRoster()
    expect(r.ok).toBe(true)
    expect(r.signed).toHaveLength(2)
    expect(goalies()).toHaveLength(2)
    for (const g of goalies()) expect(g.contract.yearsRemaining).toBe(1)
    expect(career.getDashboard().rosterStop).toBeUndefined()
    career.advanceOffseason()
    expect(c(career).offseason.stage).toBe('preseason')
  })

  it('signing a body himself lifts the stop with no button', () => {
    const { career } = world()
    const { goalies } = shortRosterAtClose(career)
    // The two goalies he will sign himself, held off the market so the AI's
    // closing-day signings (how many depends on the generated world) can't take
    // them: the test is about the stop lifting, not about who is left.
    const [a, b] = c(career).faPool.map((id: unknown) => c(career).data.players.get(id)).filter((p: Player) => p.position === 'G') as Player[]
    c(career).faPool = c(career).faPool.filter((id: unknown) => id !== a!.id && id !== b!.id)
    career.advanceOffseason()
    expect(career.rosterStop()).not.toBeNull()
    c(career).userTeam.roster.push(a!.id, b!.id)
    a!.contract = { ...a!.contract, yearsRemaining: 2 }
    b!.contract = { ...b!.contract, yearsRemaining: 2 }
    expect(goalies()).toHaveLength(2)
    expect(career.rosterStop()).toBeNull()
    expect(career.advanceOffseason()).toBe(true)
    expect(c(career).offseason.stage).toBe('preseason')
  })

  it('never traps him: over the cap the button still fills the roster', () => {
    const { career } = world()
    const { goalies } = shortRosterAtClose(career)
    c(career).userTeam.finances.salaryCap = 1
    career.advanceOffseason()
    const r = career.signEmergencyRoster()
    expect(r.ok).toBe(true)
    expect(goalies()).toHaveLength(2)
    expect(career.advanceOffseason()).toBe(true)
    expect(c(career).offseason.stage).toBe('preseason')
  })

  it('never traps him: with nobody left in the world the stop still stands down', () => {
    const { career } = world()
    shortRosterAtClose(career)
    c(career).faPool = []
    for (const p of c(career).data.players.values() as Iterable<Player>) {
      if (p.position === 'G' && ![...c(career).data.teams.values()].some((t: any) => t.roster.includes(p.id))) p.retiredYear = 2000
    }
    career.advanceOffseason()
    expect(career.rosterStop()).not.toBeNull()
    const r = career.signEmergencyRoster()
    expect(r.ok).toBe(true)
    expect(r.signed).toEqual([])
    expect(career.rosterStop()).toBeNull()
    expect(career.advanceOffseason()).toBe(true)
    expect(c(career).offseason.stage).toBe('preseason')
  })

  it('the autopilot presses the same button and never hangs on the stop', () => {
    const { career } = world()
    career.startAtOffseason()
    const inner = c(career)
    inner.stockFarmClubs = () => {}
    let emptied = false
    const trace = runAutopilot(career, {
      seasons: 1,
      source: 'test',
      onStep: () => {
        if (emptied || inner.offseason?.stage !== 'freeAgency' || inner.offseason.faDay !== FA_LAST_DAY) return
        emptied = true
        const isG = (id: unknown): boolean => inner.data.players.get(id)?.position === 'G'
        inner.userTeam.roster = inner.userTeam.roster.filter((id: unknown) => !isG(id))
        if (inner.userFarm) inner.userFarm.roster = inner.userFarm.roster.filter((id: unknown) => !isG(id))
      },
    })
    expect(emptied).toBe(true)
    expect(trace.issues.filter((i) => i.severity === 'critical')).toEqual([])
    expect(trace.summary.endedEarly).toBe(false)
    expect(trace.decisions.some((d) => /emergency roster fill/.test(d.summary))).toBe(true)
  }, 240_000)

  it('a legal roster passes straight through', () => {
    const { career } = world()
    career.startAtOffseason()
    c(career).offseason.stage = 'freeAgency'
    c(career).offseason.faDay = FA_LAST_DAY
    c(career).devCampPending = false
    career.advanceOffseason()
    expect(career.rosterStop()).toBeNull()
    expect(c(career).offseason.stage).toBe('preseason')
  })
})

describe('3. talks run on the real calendar', () => {
  it('rights run to June 1, and August 15 for college kids', () => {
    expect(rightsDeadlineDate(2028)).toBe('June 1, 2028')
    expect(rightsDeadlineDate(2028, 'junior')).toBe('June 1, 2028')
    expect(rightsDeadlineDate(2030, 'europe')).toBe('June 1, 2030')
    expect(rightsDeadlineDate(2030, 'college')).toBe('August 15, 2030')
  })

  it('extension talks stay open through the playoffs', () => {
    const { career } = world()
    const p = userRoster(career).find((x) => x.position !== 'G')!
    p.contract.yearsRemaining = 1
    delete p.contract.termYears
    c(career).phase = 'playoffs'
    expect(c(career).negotiationKindFor(p.id as string)).toBe('extension')
    expect(c(career).extensionStartYear()).toBe(c(career).year + 1)
  })

  it('a multi-year deal extends from July 1; the extension starts after his last year', () => {
    const { career } = world()
    const p = userRoster(career).find((x) => x.position !== 'G')!
    career.startAtOffseason()
    p.contract.yearsRemaining = 1
    p.contract.termYears = 3
    c(career).resignStatus.clear()
    expect(c(career).negotiationKindFor(p.id as string)).toBeNull() // June: not yet his last year
    expect(career.extensionEligibilityFor(p.id as string).reason).toMatch(/July 1/)
    c(career).offseason.stage = 'freeAgency'
    expect(c(career).negotiationKindFor(p.id as string)).toBe('extension')
    expect(c(career).extensionStartYear()).toBe(c(career).year + 2)
  })

  it('a one-year deal waits for January 1', () => {
    const { career } = world()
    const p = userRoster(career).find((x) => x.position !== 'G')!
    p.contract.yearsRemaining = 1
    p.contract.termYears = 1
    const el = career.extensionEligibilityFor(p.id as string)
    expect(el.eligible).toBe(false)
    expect(el.reason).toMatch(/January 1/)
    c(career).currentDay = 95 // match day 95 is past the new year
    expect(career.extensionEligibilityFor(p.id as string).eligible).toBe(true)
  })

  it('his own expiring men can be talked to in May and June, before the June desk', () => {
    const { career } = world()
    const p = userRoster(career).find((x) => x.position !== 'G')!
    c(career).phase = 'offseason'
    c(career).offseason = { year: c(career).year, stage: 'awards', draft: null, faDay: 0, summerBeat: 1 }
    p.contract.yearsRemaining = 0
    c(career).openResignList()
    expect(c(career).negotiationKindFor(p.id as string)).toBe('resign')
    c(career).offseason.stage = 'draft'
    expect(c(career).negotiationKindFor(p.id as string)).toBe('resign')
  })

  it('a camp that walked in May stays walked when the June list opens', () => {
    const { career } = world()
    const p = userRoster(career).find((x) => x.position !== 'G')!
    p.contract.yearsRemaining = 0
    c(career).openResignList()
    c(career).resignStatus.set(p.id, 'walked')
    c(career).openResignList()
    expect(c(career).resignStatus.get(p.id)).toBe('walked')
  })

  it('unsigned picks can be signed during the playoffs and the deal waits for next season', () => {
    const { career, user, home } = world()
    const kid = rights(home.OHL[0]!, user, 2024)
    kid.age = 20
    c(career).phase = 'playoffs'
    expect(c(career).negotiationKindFor(kid.id as string)).toBe('entryLevel')
    expect(c(career).dealWaitsForNextSeason('entryLevel', kid)).toBe(true)
    c(career).agreeSpringDeal(kid, { salary: 900_000, years: 3, signingBonusPct: 0, perfBonus: 0, minorSalary: 80_000, clause: 'none' }, 'entryLevel', {})
    expect(c(career).negotiationKindFor(kid.id as string)).toBeNull()
    expect(c(career).entryLevelGate(kid.id as string).reason).toMatch(/next season/)
    c(career).phase = 'offseason'
    c(career).offseason = { year: c(career).year, stage: 'awards', draft: null, faDay: 0, summerBeat: 1 }
    c(career).applySpringDeals('entryLevel')
    expect(kid.contract.entryLevel).toBeDefined()
    expect(kid.contract.yearsRemaining).toBe(3)
    expect(kid.contract.expiryYear).toBe(c(career).year + 1 + 3)
  })

  it('a European under contract can sign in-season and stays overseas until it starts', () => {
    const { career, user, home } = world()
    const kid = rights(home.SHL[0]!, user, 2024)
    kid.age = 20
    expect(c(career).negotiationKindFor(kid.id as string)).toBe('entryLevel')
    expect(c(career).dealWaitsForNextSeason('entryLevel', kid)).toBe(true)
  })

  it('a free agent can agree terms during the playoffs; he joins July 1 and misses this spring', () => {
    const { career, user } = world()
    const inner = c(career)
    const roster = inner.data.teams.get(inner.data.league.teams[1]).roster
    const fa = inner.data.players.get(roster.pop()) as Player
    fa.contract.yearsRemaining = 0
    inner.faPool.push(fa.id)
    inner.phase = 'playoffs'
    expect(inner.negotiationKindFor(fa.id as string)).toBe('freeAgent')
    expect(inner.dealWaitsForNextSeason('freeAgent', fa)).toBe(true)
    inner.agreeSpringDeal(fa, { salary: 1_000_000, years: 2, signingBonusPct: 0, clause: 'none' }, 'freeAgent', {})
    expect(inner.data.teams.get(user).roster).not.toContain(fa.id)
    expect(career.getFaHub().rows.some((r) => r.playerId === (fa.id as string))).toBe(false)
    inner.phase = 'offseason'
    inner.offseason = { year: inner.year, stage: 'freeAgency', draft: null, faDay: 0 }
    inner.applySpringDeals('freeAgent')
    expect(inner.data.teams.get(user).roster).toContain(fa.id)
    expect(fa.contract.expiryYear).toBe(inner.year + 1 + 2)
  })

  it('a spring deal survives a save, and an old save without the field loads', () => {
    const { career } = world()
    const inner = c(career)
    inner.springDeals = [{ playerId: 'x', kind: 'freeAgent', offer: { salary: 1, years: 1 }, age: 30 }]
    const snap = career.exportSnapshot('t', '2026-07-02T00:00:00.000Z')
    expect(snap.springDeals).toHaveLength(1)
    delete snap.springDeals
    const back = Career.fromSnapshot(snap) as any
    expect(back.springDeals).toEqual([])
  })

  it('June 1 lapses junior and European rights, college rights run to August 15', () => {
    const { career, user, home } = world()
    const inner = c(career)
    const junior = rights(home.OHL[0]!, user, 2024)
    junior.rightsDeadlineYear = inner.year + 1
    junior.age = 21
    const college = rights(home.NCAA[0]!, user, 2022)
    college.rightsDeadlineYear = inner.year + 1
    college.age = 22
    // A senior: four years of eligibility spent (a junior's rights would run on).
    college.collegeYear = 4
    college.collegeYearSeason = inner.year
    inner.phase = 'offseason'
    inner.offseason = { year: inner.year, stage: 'awards', draft: null, faDay: 0, summerBeat: 3 }
    inner.resolveRightsDeadlines(inner.year + 1, 'june')
    expect(junior.rightsTeamId).toBeUndefined()
    expect(college.rightsTeamId).toBe(user)
    inner.resolveRightsDeadlines(inner.year + 1, 'college')
    expect(college.rightsTeamId).toBeUndefined()
  })

  it('a young kid who lapses on June 1 goes back into this year\'s class, ranked on merit', () => {
    const { career, user, home } = world()
    const inner = c(career)
    const kid = rights(home.OHL[0]!, user, 2024)
    kid.rightsDeadlineYear = inner.year + 1
    kid.age = 20
    const others = home.OHL.slice(1, 6)
    inner.data.league.draftClasses.push({ year: inner.year + 1, prospects: others.map((p, i) => ({ playerId: p.id, rank: i + 1 })) })
    inner.phase = 'offseason'
    inner.offseason = { year: inner.year, stage: 'awards', draft: null, faDay: 0, summerBeat: 2 }
    inner.resolveRightsDeadlines(inner.year + 1, 'june')
    const cls = inner.data.league.draftClasses.find((d: any) => d.year === inner.year + 1)
    expect(cls.prospects.some((x: any) => x.playerId === kid.id)).toBe(true)
    expect(cls.prospects.map((x: any) => x.rank)).toEqual(cls.prospects.map((_: unknown, i: number) => i + 1))
  })
})

/* First-hour pass: the market's close is no longer a ten-week jump to camp. */
describe('the late summer stops', () => {
  function atMarketClose(): { career: Career; user: TeamId; home: Record<'OHL' | 'NCAA' | 'SHL', Player[]> } {
    const w = world()
    w.career.startAtOffseason()
    const inner = c(w.career)
    inner.offseason.stage = 'freeAgency'
    inner.offseason.faDay = FA_LAST_DAY
    inner.devCampPending = false
    return w
  }

  it('the close lands on the market\'s last day, then the eve of camp, where the captain is asked', () => {
    const { career } = atMarketClose()
    const inner = c(career)
    inner.userTeam.captainId = undefined
    career.advanceOffseason()
    expect(inner.offseason.stage).toBe('preseason')
    const closed = career.getDashboard()
    expect(closed.date).toMatch(/-07-08$/)
    expect(closed.captainsPending).toBeFalsy()
    expect(closed.continueLabel).toBe('Continue — September 14, the eve of camp')
    expect(routeContinue({ dashboard: closed, screen: 'dashboard', lastRoute: null }).kind).toBe('advance')

    career.advanceOffseason()
    const eve = career.getDashboard()
    expect(eve.date).toMatch(/-09-14$/)
    expect(eve.captainsPending).toBe(true)
    expect(eve.continueLabel).toBe('Name your captain before camp opens')
    const mail = career.getInbox().items.find((n) => n.headline === 'Camp opens tomorrow')
    expect(mail?.body).toMatch(/no captain/)
    expect(mail?.body).not.toMatch(/undefined|NaN/)

    career.advanceOffseason() // headless: the leadership gate lives in the renderer
    expect(inner.phase).toBe('regularSeason')
  })

  it('a college kid on the August 15 clock stops the calendar on his last day, and lapses leaving it', () => {
    const { career, user, home } = atMarketClose()
    const inner = c(career)
    const college = rights(home.NCAA[0]!, user, 2022)
    college.rightsDeadlineYear = inner.year + 1
    college.age = 22
    // A senior: his four years are spent, so the August clock is his last.
    college.collegeYear = 4
    college.collegeYearSeason = inner.year
    career.advanceOffseason()
    expect(career.getDashboard().continueLabel).toBe('Continue — August 15: college rights on 1 unsigned prospect')
    career.advanceOffseason()
    const deadline = career.getDashboard()
    expect(deadline.date).toMatch(/-08-15$/)
    expect(college.rightsTeamId).toBe(user)
    expect(deadline.continueLabel).toBe('Continue — September 14, the eve of camp')
    career.advanceOffseason()
    expect(career.getDashboard().date).toMatch(/-09-14$/)
    expect(college.rightsTeamId).toBeUndefined()
  })
})
