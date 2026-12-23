/**
 * College seniors by years of eligibility: a drafted senior's college career
 * ends at the national final, and the club holding his rights has thirty days
 * to sign him. Unsigned, he is a free agent. A junior's rights run on.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { buildCompetitions, type RawCompetition } from '@data/leagueWorld'
import type { Player, TeamId } from '@domain'
import { COLLEGE_EXIT_DAYS } from '@engine/world/collegeFreeAgency'
import { Career } from './career'

const SEED = 5151

function world(): { career: Career; user: TeamId; ncaa: Player[] } {
  const data = generateLeague({ seed: SEED })
  const ids = data.league.teams
  const comps: RawCompetition[] = [{ id: 'ncaa', name: 'College', abbrev: 'NCAA', nation: 'United States', level: 1, reputation: 12 }]
  const school = ids[ids.length - 1]!
  data.league.teams = ids.slice(0, ids.length - 1)
  data.league.competitions = buildCompetitions({ comps, membership: [{ teamId: school, competitionId: 'ncaa' }], season: 2025 })
  const t = data.teams.get(school)!
  t.tier = 'world'
  const ncaa: Player[] = []
  for (const pid of t.roster) {
    const p = data.players.get(pid)!
    p.stats = []
    p.age = 21
    p.personality.loyalty = 10
    p.personality.ambition = 10
    ncaa.push(p)
  }
  const user = data.league.teams[0]!
  return { career: new Career(data, SEED, user), user, ncaa }
}

const c = (career: Career): any => career

function drafted(p: Player, club: TeamId, cls: number, year: number): Player {
  p.rightsTeamId = club
  p.nhlDrafted = true
  p.draftYear = year - 4
  p.draftRound = 3
  p.draftOverall = 80
  p.collegeYear = cls
  p.collegeYearSeason = year
  return p
}

describe('college seniors by years of eligibility', () => {
  it('every college player has a class year, and the profile shows it', () => {
    const { career, ncaa } = world()
    for (const p of ncaa) expect(p.collegeYear).toBeGreaterThanOrEqual(1)
    const view = career.getPlayer(ncaa[0]!.id as string)
    expect(view.collegeClass).toBe(ncaa[0]!.collegeYear)
  })

  it('the class year is on the lists he appears in: the system table and the player search', () => {
    const { career, user, ncaa } = world()
    const inner = c(career)
    const mine = drafted(ncaa[0]!, user, 2, inner.year)
    const sys = career.getProspectSystem().rows.find((r) => r.playerId === (mine.id as string))
    expect(sys?.collegeClass).toBe(2)
    const found = career.searchPlayers({ text: mine.name } as any).rows.find((r) => r.playerId === (mine.id as string))
    expect(found?.collegeClass).toBe(2)
  })

  it('a drafted senior is done at the final: thirty days to sign him, then he is a free agent; a junior stays', () => {
    const { career, user, ncaa } = world()
    const inner = c(career)
    const year = inner.year
    const senior = drafted(ncaa[0]!, user, 4, year)
    const junior = drafted(ncaa[1]!, user, 3, year)
    const comp = inner.data.league.competitions[0]
    inner.currentDay = 200
    inner.markCollegeExits(comp)
    expect(senior.collegeExit).toEqual({ year, lapseDay: 200 + COLLEGE_EXIT_DAYS })
    expect(junior.collegeExit).toBeUndefined()
    expect(inner.news.some((n: any) => n.playerId === senior.id && /is done at/.test(n.headline))).toBe(true)
    expect(career.getPlayer(senior.id as string).profileContract?.prospectRights?.collegeExitDate).toBeTruthy()

    // Day 29: still his club's.
    inner.currentDay = 200 + COLLEGE_EXIT_DAYS - 1
    inner.tickCollegeExits()
    expect(senior.rightsTeamId).toBe(user)
    // Day 30: unsigned, so the rights lapse and he goes to market, off the college roster.
    inner.currentDay = 200 + COLLEGE_EXIT_DAYS
    inner.tickCollegeExits()
    expect(senior.rightsTeamId).toBeUndefined()
    expect(senior.collegeExit).toBeUndefined()
    expect(inner.faPool).toContain(senior.id)
    expect(comp.teamIds.some((tid: TeamId) => inner.data.teams.get(tid).roster.includes(senior.id))).toBe(false)
    // The junior keeps playing college hockey on his club's rights.
    expect(junior.rightsTeamId).toBe(user)
  })

  it('told to close him, the AGM signs the senior and he reports to the farm', () => {
    const { career, user, ncaa } = world()
    const inner = c(career)
    const senior = drafted(ncaa[0]!, user, 4, inner.year)
    senior.personality.ambition = 10
    inner.currentDay = 200
    inner.markCollegeExits(inner.data.league.competitions[0])
    inner.elcAgmSigns.add(senior.id as string)
    inner.currentDay = 201
    inner.tickCollegeExits()
    expect(senior.contract.entryLevel).toBeTruthy()
    expect(senior.rightsTeamId).toBe(user)
    expect(senior.collegeExit).toBeUndefined()
    const farm = inner.data.teams.get(inner.userTeam.affiliateId)
    expect(farm.roster).toContain(senior.id)
  })

  it('a stamped class year survives a save', () => {
    const { career, ncaa } = world()
    const p = ncaa[0]!
    const snap = career.exportSnapshot('t', '2026-01-01T00:00:00.000Z')
    const back = Career.fromSnapshot(snap) as any
    expect(back.data.players.get(p.id).collegeYear).toBe(p.collegeYear)
  })
})
