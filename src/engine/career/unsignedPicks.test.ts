/**
 * An unsigned draft pick is a real state: rights held, no deal, on an amateur
 * club or on none. The owner's rule: nothing signs for the GM's club but the GM.
 *
 * Owen Hayden is the case behind this file. Drafted 18th, his stub on Brantford
 * ran out on July 1, the expiry pass took him off the roster and the save lost
 * him: rights intact, no club, not on the market, no offer anywhere.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { buildCompetitions, type RawCompetition } from '@data/leagueWorld'
import { asPlayerId, type Player, type TeamId } from '@domain'
import { adviceLine, campContractsIntro, rightsWarning } from '@engine/league/contractProse'
import { processExpiries } from '@engine/league/contracts'
import { Career } from './career'

const SEED = 4242
const c = (career: Career): any => career

function generated(): { career: Career; user: TeamId; rival: TeamId } {
  const data = generateLeague({ seed: SEED })
  const user = data.league.teams[0]!
  return { career: new Career(data, SEED, user), user, rival: data.league.teams[1]! }
}

function withWorld(): { career: Career; user: TeamId; rival: TeamId; junior: TeamId } {
  const data = generateLeague({ seed: SEED })
  const ids = data.league.teams
  const comps: RawCompetition[] = [
    { id: 'ohl', name: 'Ontario League', abbrev: 'OHL', nation: 'Canada', level: 1, reputation: 13 },
    { id: 'shl', name: 'Swedish League', abbrev: 'SHL', nation: 'Sweden', level: 1, reputation: 15 },
  ]
  const worldTeams = ids.slice(ids.length - 2)
  data.league.teams = ids.slice(0, ids.length - 2)
  data.league.competitions = buildCompetitions({
    comps,
    membership: worldTeams.map((teamId, i) => ({ teamId, competitionId: comps[i]!.id })),
    season: 2025,
  })
  for (const tid of worldTeams) {
    const t = data.teams.get(tid)!
    t.tier = 'world'
    for (const pid of t.roster) { const p = data.players.get(pid)!; p.stats = []; p.age = 19 }
  }
  const user = data.league.teams[0]!
  return { career: new Career(data, SEED, user), user, rival: data.league.teams[1]!, junior: worldTeams[0]! }
}

function toDraft(career: Career): void {
  c(career).enterOffseason()
  for (let i = 0; i < 20 && career.getOffseason()?.stage === 'awards'; i++) career.advanceOffseason()
  expect(career.draftPending()).toBe(true)
}

function runDraft(career: Career): Player[] {
  toDraft(career)
  career.autoDraft()
  const os = c(career).offseason
  return os.draft.selections
    .filter((s: { teamId: TeamId }) => s.teamId === c(career).userTeamId)
    .map((s: { playerId: string }) => c(career).data.players.get(s.playerId))
}

const rostered = (career: Career, p: Player): boolean =>
  [...c(career).data.teams.values()].some((t: any) => t.roster.includes(p.id))

/** A kid in Hayden's shape: drafted, rights held, an expired stub, on no roster. */
function haydenShape(career: Career, club: TeamId, from?: TeamId): Player {
  const pool = from ? c(career).data.teams.get(from).roster : c(career).data.teams.get(c(career).data.league.teams[5]).roster
  const id = pool[0]
  const p: Player = c(career).data.players.get(id)
  for (const t of c(career).data.teams.values()) t.roster = t.roster.filter((x: unknown) => x !== id)
  p.age = 18
  p.stats = []
  p.rightsTeamId = club
  p.nhlDrafted = true
  p.draftYear = c(career).year + 1
  p.draftRound = 1
  p.draftOverall = 18
  p.draftClub = c(career).data.teams.get(club).name
  p.rightsDeadlineYear = c(career).year + 3
  p.contract = { salary: 79792, yearsRemaining: 0, expiryYear: c(career).year, noTradeClause: false, twoWay: true }
  return p
}

const reload = (career: Career): Career =>
  Career.fromSnapshot(JSON.parse(JSON.stringify(career.exportSnapshot('t', '2026-11-05T00:00:00.000Z'))))

describe('the draft signs nobody for the GM', () => {
  it('generated league: his picks hold rights and no deal; the AI clubs sign theirs', () => {
    const { career, user } = generated()
    const mine = runDraft(career)
    expect(mine.length).toBeGreaterThan(0)
    for (const p of mine) {
      expect(p.rightsTeamId).toBe(user)
      expect(p.contract.entryLevel).toBeUndefined()
      expect(rostered(career, p)).toBe(false)
      expect(c(career).faPool).not.toContain(p.id)
      expect(p.rightsDeadlineYear).toBeGreaterThan(c(career).year)
    }
    const others = c(career).offseason.draft.selections
      .filter((s: { teamId: TeamId }) => s.teamId !== user)
      .map((s: { playerId: string }) => c(career).data.players.get(s.playerId) as Player)
    expect(others.filter((p: Player) => p.contract.entryLevel).length).toBeGreaterThan(others.length * 0.9)
    expect(c(career).telemetry.season(c(career).year).prospects.signedUser).toBe(0)
  }, 60_000)

  it('a world database: a man with no club gets one, and still no deal', () => {
    const { career } = withWorld()
    const mine = runDraft(career)
    expect(mine.length).toBeGreaterThan(0)
    for (const p of mine) {
      expect(p.contract.entryLevel).toBeUndefined()
      expect(c(career).amateurHomeOf(p)).not.toBeNull()
      expect(career.getPlayer(p.id as string).teamName).toBeTruthy()
    }
  }, 60_000)

  it('the recap names who is unsigned, links the offers and claims no signing', () => {
    const { career } = generated()
    const mine = runDraft(career)
    career.advanceOffseason()
    const recap = career.getInbox().items.find((n) => n.headline.includes('Draft recap'))!
    expect(recap.body).not.toMatch(/signed standard|when you picked them|at the pick/)
    expect(recap.body).toMatch(/unsigned/)
    expect(recap.body).toMatch(/In Your System/)
    expect(recap.body).toMatch(/(June 1|August 15), 20\d\d/)
    for (const p of mine) {
      expect(recap.body).toContain(p.name)
      expect(recap.offers?.some((o) => o.playerId === (p.id as string))).toBe(true)
    }
  }, 60_000)
})

describe('the screens, right after the draft', () => {
  it('In Your System lists every pick with the offer open and a read', () => {
    const { career } = generated()
    const mine = runDraft(career)
    const rows = career.getDevelopment().systemElsewhere
    for (const p of mine) {
      const r = rows.find((x) => x.playerId === (p.id as string))!
      expect(r.clubAbbrev).toBe('Unattached')
      expect(r.rightsLine).toMatch(/^(June 1|August 15), 20\d\d$/)
      expect(r.advice).toBeTruthy()
      expect(r.signable).toBe(true)
      expect(r.adviceLine).not.toMatch(/Unattached\b.*keeps working|at Unattached|with Unattached|back to Unattached/)
    }
  }, 60_000)

  it('the profile says what he is: rights, date, no free-agent read, no roster dials', () => {
    const { career, user } = generated()
    const [p] = runDraft(career) as [Player]
    const v = career.getPlayer(p.id as string)
    expect(v.teamName).toBeNull()
    expect(v.unsignedPick).toBe(true)
    expect(v.rightsTeam).toMatchObject({ id: user as string, isYours: true })
    expect(v.profileContract?.amateur).toBe(true)
    expect(v.profileContract?.detail).toBeUndefined()
    expect(v.profileContract?.prospectRights?.deadlineYear).toBe(p.rightsDeadlineYear)
    expect(v.profileContract?.prospectRights?.line).toMatch(/No club and no deal yet/)
    expect(v.actionFacts?.freeAgent).toBeFalsy()
    expect(v.actionFacts?.entryLevel?.open).toBe(true)
    expect(v.actionFacts?.contractTalks).toBe('entryLevel')
    expect(v.actionFacts?.onNhlRoster).toBe(false)
    expect(v.actionFacts?.onFarm).toBe(false)
  }, 60_000)

  it('his own pick is never fogged', () => {
    const { career } = generated()
    const [p] = runDraft(career) as [Player]
    const v = career.getPlayer(p.id as string)
    expect(v.scouted === undefined || v.scouted === null || v.scouted.exact !== false).toBe(true)
    expect(v.scoutVerdict).toBeDefined()
  }, 60_000)

  it('another club\'s pick: rights named, no offer, and the trade goes to the holder', () => {
    const { career, rival } = generated()
    const p = haydenShape(career, rival)
    const v = career.getPlayer(p.id as string)
    expect(v.unsignedPick).toBe(true)
    expect(v.rightsTeam).toMatchObject({ id: rival as string, isYours: false })
    expect(c(career).entryLevelGate(p.id as string).open).toBe(false)
    expect(v.actionFacts?.tradePartnerId).toBe(rival as string)
  })
})

describe('the offer', () => {
  it('generated: he signs through the offer screen and reports to the farm', () => {
    const { career } = generated()
    const mine = runDraft(career)
    const p = mine.find((m) => c(career).entryLevelGate(m.id as string).open)!
    expect(p).toBeDefined()
    career.startNegotiation(p.id as string)
    expect(career.delegateNegotiation(p.id as string).signed).toBe(true)
    expect(p.contract.entryLevel).toBeDefined()
    expect(p.rightsDeadlineYear).toBeUndefined()
    const ahl = c(career).data.teams.get(c(career).userTeam.affiliateId)
    expect(ahl.roster).toContain(p.id)
    expect(c(career).telemetry.season(c(career).year).prospects.signedUserAction).toBe(1)
    expect(career.getPlayer(p.id as string).unsignedPick).toBeUndefined()
  }, 60_000)

  it('world: a teenager on a junior club signs and goes back; the rights clock stops', () => {
    const { career, user, junior } = withWorld()
    const p = haydenShape(career, user, junior)
    c(career).data.teams.get(junior).roster.push(p.id)
    expect(c(career).entryLevelGate(p.id as string).open).toBe(true)
    career.startNegotiation(p.id as string)
    expect(career.delegateNegotiation(p.id as string).signed).toBe(true)
    expect(c(career).data.teams.get(junior).roster).toContain(p.id)
    expect(p.rightsDeadlineYear).toBeUndefined()
  })

  it('unattached: the last year warns, and a lapse puts him on the market', () => {
    const { career, user } = generated()
    const p = haydenShape(career, user)
    p.draftYear = c(career).year - 1
    p.rightsDeadlineYear = c(career).year + 1
    const before = career.getInbox().items.length
    c(career).warnExpiringRights('camp')
    const mail = career.getInbox().items.slice(0, career.getInbox().items.length - before)
    expect(mail).toHaveLength(1)
    expect(`${mail[0]!.headline} ${mail[0]!.body}`).toContain(p.name)
    expect(mail[0]!.body).not.toMatch(/with Unattached|at Unattached|back to Unattached/)
    expect(mail[0]!.offers?.[0]?.playerId).toBe(p.id as string)
    c(career).resolveRightsDeadlines(c(career).year + 1, 'june')
    expect(p.rightsTeamId).toBeUndefined()
    expect(p.lapsedRights?.club).toBe(c(career).userTeam.name)
    expect(c(career).faPool).toContain(p.id)
    expect(career.getInbox().items.some((n) => n.headline.includes('rights have lapsed'))).toBe(true)
    expect(c(career).entryLevelGate(p.id as string).applies).toBe(true)
  })

  it('an AI club signs its own unattached man at the deadline and he reports', () => {
    const { career, rival } = generated()
    const p = haydenShape(career, rival)
    p.draftYear = c(career).year - 1
    p.rightsDeadlineYear = c(career).year + 1
    c(career).clubWillSign = () => true
    c(career).resolveRightsDeadlines(c(career).year + 1, 'june')
    expect(p.contract.entryLevel).toBeDefined()
    expect(rostered(career, p)).toBe(true)
  })

  it('rights trade with no club to move', () => {
    const { career, user, rival } = generated()
    const p = haydenShape(career, user)
    const size = c(career).userTeam.roster.length
    c(career).moveProspectBetweenOrgs(p.id, user, rival)
    expect(p.rightsTeamId).toBe(rival)
    expect(c(career).userTeam.roster.length).toBe(size)
    expect(rostered(career, p)).toBe(false)
  })
})

describe('where such a man has to exist', () => {
  it('July 1 does not take a pick off his amateur club, and takes everyone else as before', () => {
    const { career, user, junior } = withWorld()
    const p = haydenShape(career, user, junior)
    const t = c(career).data.teams.get(junior)
    t.roster.push(p.id)
    const other: Player = c(career).data.players.get(t.roster[0])
    other.contract.yearsRemaining = 0
    const { expired } = processExpiries({
      teams: c(career).data.teams, players: c(career).data.players, year: c(career).year,
      keep: (x, tm) => tm.tier === 'world' && c(career).pickOnPaper(x),
    })
    expect(t.roster).toContain(p.id)
    expect(expired.map((e) => e.playerId)).not.toContain(p.id)
    expect(expired.map((e) => e.playerId)).toContain(other.id)
  })

  it('a whole summer: he ages, grows, stays off the market and nobody signs him', () => {
    const { career, user } = generated()
    const p = haydenShape(career, user)
    p.rightsDeadlineYear = c(career).year + 4
    c(career).enterOffseason()
    for (let i = 0; i < 400 && career.seasonPhase === 'offseason'; i++) {
      if (career.draftPending()) career.autoDraft()
      career.advanceOffseason()
      expect(c(career).faPool).not.toContain(p.id)
    }
    expect(career.seasonPhase).not.toBe('offseason')
    expect(p.age).toBe(19)
    expect(p.retiredYear).toBeUndefined()
    expect(p.rightsTeamId).toBe(user)
    expect(p.contract.entryLevel).toBeUndefined()
    expect(rostered(career, p)).toBe(false)
    expect(career.getDevelopment().systemElsewhere.some((r) => r.playerId === (p.id as string))).toBe(true)
  }, 180_000)

  it('a man with no club is credited a season for development; a man who played keeps his games', () => {
    const { career, user } = generated()
    const p = haydenShape(career, user)
    const set = c(career).unattachedPickIds()
    expect(set.has(p.id as string)).toBe(true)
    expect(c(career).combinedDevGames(p.id, set)).toBeGreaterThan(0)
    const anyone = c(career).userTeam.roster[0]
    expect(c(career).combinedDevGames(anyone, set)).toBe(c(career).combinedDevGames(anyone))
  })

  it('the emergency market and the orphan sweep leave him alone', () => {
    const { career, user } = generated()
    const p = haydenShape(career, user)
    c(career).reconcileOrphans(true)
    expect(c(career).faPool).not.toContain(p.id)
    expect(p.retiredYear).toBeUndefined()
    expect(p.rightsTeamId).toBe(user)
  })
})

describe('old saves: the Hayden shape', () => {
  it('generated league: loads Unattached, rights intact, in the list, offer open', () => {
    const { career, user } = generated()
    const p = haydenShape(career, user)
    const back = reload(career)
    const q: Player = c(back).data.players.get(asPlayerId(p.id as string))
    expect(q.rightsTeamId).toBe(user)
    expect(q.rightsDeadlineYear).toBe(p.rightsDeadlineYear)
    expect(c(back).entryLevelGate(p.id as string)).toMatchObject({ applies: true, open: true, rightsHeld: true })
    const r = back.getDevelopment().systemElsewhere.find((x) => x.playerId === (p.id as string))!
    expect(r.signable).toBe(true)
    expect(r.rightsLine).toMatch(/June 1/)
    expect(back.getPlayer(p.id as string).profileContract?.salary).toBe(0)
  })

  it('world: he gets a club back, and his stub is not a deal', () => {
    const { career, user } = withWorld()
    const p = haydenShape(career, user)
    const back = reload(career)
    const q: Player = c(back).data.players.get(asPlayerId(p.id as string))
    expect(c(back).amateurHomeOf(q)).not.toBeNull()
    expect(c(back).signedEntryLevel(q)).toBe(false)
    const v = back.getPlayer(p.id as string)
    expect(v.unsignedPick).toBe(true)
    expect(v.profileContract?.amateur).toBe(true)
    expect(v.actionFacts?.entryLevel?.open).toBe(true)
  })

  it('a save with him listed on the market or the summer\'s class takes him off it', () => {
    const { career, user } = withWorld()
    const p = haydenShape(career, user)
    c(career).faPool.push(p.id)
    const snap = JSON.parse(JSON.stringify(career.exportSnapshot('t', '2026-11-05T00:00:00.000Z')))
    const back = Career.fromSnapshot(snap)
    expect(c(back).faPool.map(String)).not.toContain(p.id as string)
    expect(c(back).amateurHomeOf(c(back).data.players.get(p.id))).not.toBeNull()
  })

  it('a deal that ran out is not a pick: the rights go and he is a free agent', () => {
    const { career, user } = withWorld()
    const p = haydenShape(career, user)
    p.contract.entryLevel = { perfBonusMax: 0, slidesLeft: 0 } as never
    const back = reload(career)
    const q: Player = c(back).data.players.get(asPlayerId(p.id as string))
    expect(q.rightsTeamId).toBeUndefined()
    expect(c(back).faPool.map(String)).toContain(p.id as string)
  })

  it('a man waiting on his arbitration hearing keeps his rights', () => {
    const { career, user } = withWorld()
    const p = haydenShape(career, user)
    p.contract.entryLevel = { perfBonusMax: 0, slidesLeft: 0 } as never
    c(career).arbitrationCases.push({ playerId: p.id as string, salary: 900_000, years: 1, clubFiling: 800_000, playerFiling: 1_000_000, hearingDay: 20, heard: false })
    c(career).settleUnsignedPicks()
    expect(p.rightsTeamId).toBe(user)
  })

  it('a veteran past first-contract age is left where he is listed', () => {
    const { career, user } = withWorld()
    const p = haydenShape(career, user)
    p.age = 27
    c(career).faPool.push(p.id)
    c(career).settleUnsignedPicks()
    expect(c(career).faPool).toContain(p.id)
    expect(rostered(career, p)).toBe(false)
  })

  it('a drafted kid with no rights off a farm club is listed, not lost', () => {
    const { career } = withWorld()
    const p = haydenShape(career, c(career).userTeamId)
    delete p.rightsTeamId
    delete p.rightsDeadlineYear
    p.age = 19
    const back = reload(career)
    expect(c(back).faPool.map(String)).toContain(p.id as string)
  })
})

describe('the words', () => {
  const slot = /\{|undefined|NaN/
  it('no unfilled slots and no club named where there is none', () => {
    for (let i = 0; i < 40; i++) {
      const a = adviceLine(`k${i}`, 'anotherYear', { club: 'Unattached', plan: 'x', unattached: true })
      expect(a).not.toMatch(slot)
      expect(a).not.toContain('Unattached')
      const w = rightsWarning(`k${i}`, { name: 'Owen Hayden', date: 'May 1, 2029', where: 'junior', club: 'Unattached', pos: 'D', age: '18', tail: 'Sign him.', unattached: true })
      expect(`${w.headline} ${w.body}`).not.toMatch(slot)
      expect(w.body).not.toContain('Unattached')
      for (const n of [1, 5]) {
        const t = campContractsIntro(`k${i}`, n, true)
        expect(t).not.toMatch(slot)
        expect(t).not.toMatch(/goes back to his club/)
      }
    }
  })

  it('the anotherYear pool rotates', () => {
    const seen = new Set(Array.from({ length: 40 }, (_, i) => adviceLine(`p${i}`, 'anotherYear', { club: 'x', plan: 'y', unattached: true })))
    expect(seen.size).toBeGreaterThanOrEqual(4)
  })
})
