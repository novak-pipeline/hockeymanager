/**
 * In the system (work queue L). Max, 2026-12-21: juniors and other prospects
 * only showed on their junior clubs, so he couldn't plan a lineup around them;
 * and when a kid's junior season ends before ours, he should be able to call
 * him up. The real rules decide who can go where (docs/FARM-SYSTEM.md).
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { buildCompetitions, type RawCompetition } from '@data/leagueWorld'
import { asPlayerId, type Player, type Team, type TeamId } from '@domain'
import { prospectMoveBody, prospectSeasonOverBody } from '@engine/league/contractProse'
import { Career } from './career'

const SEED = 4242
/* eslint-disable @typescript-eslint/no-explicit-any */
const c = (career: Career): any => career

function world(age = 18): { career: Career; user: TeamId; junior: Team; ohl: Player[]; swe: Player[] } {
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
  const homes: Player[][] = [[], []]
  worldTeams.forEach((tid, i) => {
    const t = data.teams.get(tid)!
    t.tier = 'world'
    for (const pid of t.roster) {
      const p = data.players.get(pid)!
      p.stats = []
      p.age = age
      p.personality.loyalty = 10
      p.personality.ambition = 10
      homes[i]!.push(p)
    }
  })
  const user = data.league.teams[0]!
  const career = new Career(data, SEED, user)
  c(career).userTeam.finances.salaryCap = 500_000_000
  return { career, user, junior: data.teams.get(worldTeams[0]!)!, ohl: homes[0]!, swe: homes[1]! }
}

function rights(p: Player, club: TeamId): Player {
  p.rightsTeamId = club
  p.nhlDrafted = true
  p.draftYear = 2025
  p.draftRound = 1
  p.draftOverall = 20
  return p
}

const stanceOf = (career: Career, p: Player): string => c(career).prospectStanceFor(p, c(career).amateurHomeOf(p))

/** Try a kid's stance without leaving his rights with us. */
function ready(career: Career, user: TeamId, p: Player): boolean {
  if (p.position === 'G' || p.rightsTeamId !== undefined) return false
  const ok = stanceOf(career, rights(p, user)) === 'ready'
  delete p.rightsTeamId; delete p.draftYear; delete p.draftRound; delete p.draftOverall; p.nhlDrafted = false
  return ok
}

function signedKid(career: Career, user: TeamId, pool: Player[], skip = 0): Player {
  const kid = pool.filter((p) => ready(career, user, p))[skip]!
  rights(kid, user)
  career.startNegotiation(kid.id as string)
  expect(career.delegateNegotiation(kid.id as string).signed).toBe(true)
  return kid
}

const rowOf = (career: Career, p: Player) => career.getProspectSystem().rows.find((r) => r.playerId === (p.id as string))!
const nhlRoster = (career: Career, user: TeamId): unknown[] => c(career).data.teams.get(user).roster
const farm = (career: Career, user: TeamId): Team => c(career).data.teams.get(c(career).data.teams.get(user).affiliateId)

/** The OHL's regular season is over on the calendar (and the one-club league has no playoffs). */
function lateMarch(career: Career): void {
  c(career).currentDay = c(career).amateurCloseDay('chl') + 1
}

describe('the In the system list', () => {
  it('every prospect the club holds, wherever he plays, with his type, league and contract', () => {
    const { career, user, junior, ohl } = world()
    const pick = rights(ohl.find((p) => p.position !== 'G')!, user)
    const row = rowOf(career, pick)
    expect(row.league).toBe('OHL')
    expect(row.club).toBe(junior.name)
    expect(row.archetype?.label).toBeTruthy()
    expect(row.signed).toBe(false)
    expect(row.contractLine).toMatch(/^Unsigned/)
    expect(row.needsElc).toBe(true)
    expect(row.nhl.ok).toBe(false)
    expect(row.nhl.why).toMatch(/entry-level deal/)
    expect(career.getProspectSystem().windowNote.length).toBeGreaterThan(20)
    // Nobody else's prospects.
    const theirs = ohl.find((p) => p !== pick)!
    expect(career.getProspectSystem().rows.some((r) => r.playerId === (theirs.id as string))).toBe(false)
  }, 60_000)

  it('the Development Centre rows carry the player type too', () => {
    const { career, user, ohl } = world()
    const pick = rights(ohl.find((p) => p.position !== 'G')!, user)
    expect(career.getDevelopment().systemElsewhere.find((r) => r.playerId === (pick.id as string))?.archetype?.label).toBeTruthy()
    expect(career.getDevelopment().rows.every((r) => !!r.archetype)).toBe(true)
  }, 60_000)
})

describe('call-ups by the rules', () => {
  it('mid-season a signed junior stays with his club, and the move is refused in plain words', () => {
    const { career, user, junior, ohl } = world()
    const kid = signedKid(career, user, ohl)
    c(career).currentDay = 40
    const row = rowOf(career, kid)
    expect(row.seasonLabel).toBe('In season')
    expect(row.nhl.why).toContain(`Back with ${junior.name} until their season is over`)
    const res = career.moveProspect(kid.id as string, 'nhl')
    expect(res.ok).toBe(false)
    expect(junior.roster).toContain(kid.id)
    expect(row.ahl.why).toMatch(/He's 18: the big club or back to/)
  }, 60_000)

  it("his junior season over, he comes up for the stretch; in the summer he goes back to junior", () => {
    const { career, user, junior, ohl } = world()
    const kid = signedKid(career, user, ohl)
    lateMarch(career)
    expect(rowOf(career, kid).seasonLabel).toBe('Season over')
    const res = career.moveProspect(kid.id as string, 'nhl')
    expect(res.ok).toBe(true)
    expect(nhlRoster(career, user)).toContain(kid.id)
    expect(junior.roster).not.toContain(kid.id)
    expect(kid.juniorReturnTeamId).toBe(junior.id)
    const mail = career.getInbox().items.find((n) => n.headline === `${kid.name} joins the big club from ${junior.name}`)!
    expect(mail.body).not.toMatch(/\{|undefined/)
    // Off the list: he's a big-club player now.
    expect(career.getProspectSystem().rows.some((r) => r.playerId === (kid.id as string))).toBe(false)
    c(career).enterOffseason()
    expect(junior.roster).toContain(kid.id)
    expect(nhlRoster(career, user)).not.toContain(kid.id)
  }, 60_000)

  it('or the farm takes him on an amateur tryout', () => {
    const { career, user, ohl } = world(19)
    const kid = signedKid(career, user, ohl)
    lateMarch(career)
    expect(rowOf(career, kid).ahl).toMatchObject({ ok: true, via: 'ato' })
    expect(career.moveProspect(kid.id as string, 'ahl').ok).toBe(true)
    expect(farm(career, user).roster).toContain(kid.id)
    expect(career.getInbox().items.some((n) => n.headline.includes('amateur tryout'))).toBe(true)
  }, 60_000)

  it('the big-club roster limit still applies', () => {
    const { career, user, ohl } = world()
    const kid = signedKid(career, user, ohl)
    lateMarch(career)
    const team = c(career).data.teams.get(user)
    const spare = farm(career, user).roster.slice(0, 30)
    while (team.roster.length < 26 && spare.length > 0) team.roster.push(spare.shift())
    const res = career.moveProspect(kid.id as string, 'nhl')
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.reason).toMatch(/roster is full/)
  }, 60_000)

  it('an unsigned pick needs a deal first, even when his season is over', () => {
    const { career, user, junior, ohl } = world()
    const pick = rights(ohl.find((p) => p.position !== 'G')!, user)
    lateMarch(career)
    expect(career.moveProspect(pick.id as string, 'nhl').ok).toBe(false)
    expect(junior.roster).toContain(pick.id)
  }, 60_000)

  it('the inbox says once when a prospect is done for the season', () => {
    const { career, user, ohl } = world()
    const kid = signedKid(career, user, ohl)
    lateMarch(career)
    c(career).noteProspectSeasonsOver()
    c(career).noteProspectSeasonsOver()
    const mails = career.getInbox().items.filter((n) => n.headline === `${kid.name}'s season is over`)
    expect(mails.length).toBe(1)
    expect(mails[0]!.body).toMatch(/In the system/)
  }, 60_000)
})

describe('the one 19-year-old in the AHL (2026-27)', () => {
  it('in the summer a signed 19-year-old can take the spot; a second one is told who has it', () => {
    const { career, user, ohl } = world(19)
    career.startAtOffseason()
    const a = signedKid(career, user, ohl, 0)
    const b = signedKid(career, user, ohl, 1)
    expect(rowOf(career, a).ahl.via).toBe('teenSlot')
    expect(career.moveProspect(a.id as string, 'ahl').ok).toBe(true)
    expect(farm(career, user).roster).toContain(a.id)
    const rb = rowOf(career, b)
    expect(rb.ahl.ok).toBe(false)
    expect(rb.ahl.why).toContain(a.name)
    expect(career.getProspectSystem().teenSlot).toEqual({ rule: true, heldBy: a.name })
  }, 120_000)
})

describe('the lineup board', () => {
  it('pencils a prospect in, a veteran out, and keeps the marks through a save', () => {
    const { career, user, ohl } = world()
    const pick = rights(ohl.find((p) => p.position === 'C') ?? ohl.find((p) => p.position !== 'G' && p.position !== 'D')!, user)
    const vet = c(career).data.teams.get(user).roster[0] as string
    career.setRosterPlan({ op: 'pencilIn', playerId: pick.id as string })
    let plan = career.setRosterPlan({ op: 'pencilOut', playerId: vet })
    expect(plan.pool.find((r) => r.playerId === (pick.id as string))?.flag).toMatch(/Unsigned/)
    expect(plan.out.map((r) => r.playerId)).toEqual([vet])
    expect(plan.pool.some((r) => r.playerId === vet)).toBe(false)
    expect(plan.slots.filter((s) => s.playerId).length).toBeGreaterThan(15)
    plan = career.setRosterPlan({ op: 'slot', slot: 'F1C', playerId: pick.id as string })
    expect(plan.slots.find((s) => s.key === 'F1C')).toMatchObject({ playerId: pick.id, manual: true })
    expect(plan.notes.some((n) => /Planning only/.test(n))).toBe(true)
    expect(rowOf(career, pick).pencilled).toBe(true)
    // Nothing moved for real.
    expect(nhlRoster(career, user)).toContain(asPlayerId(vet))
    expect(nhlRoster(career, user)).not.toContain(pick.id)

    const back = Career.fromSnapshot(JSON.parse(JSON.stringify(career.exportSnapshot('t', '2026-12-22T00:00:00.000Z'))))
    const again = back.getRosterPlan()
    expect(again.slots.find((s) => s.key === 'F1C')?.playerId).toBe(pick.id)
    expect(again.out.map((r) => r.playerId)).toEqual([vet])
  }, 60_000)

  it('an old save without a plan loads to the big club as it stands', () => {
    const { career } = world()
    const snap = JSON.parse(JSON.stringify(career.exportSnapshot('t', '2026-12-22T00:00:00.000Z')))
    for (const k of ['rosterPlan', 'teenAhlSlot', 'lateSeasonMoves', 'prospectSeasonOverNoted', 'campBrokeYear']) delete snap[k]
    const back = Career.fromSnapshot(snap)
    const plan = back.getRosterPlan()
    expect(plan.out).toEqual([])
    expect(plan.pool.length).toBe(c(back).userTeam.roster.length)
    expect(back.getProspectSystem().rows).toBeDefined()
  }, 60_000)
})

describe('the words', () => {
  it('no unfilled slots, no hidden numbers', () => {
    for (let i = 0; i < 30; i++) {
      for (const kind of ['up', 'ato', 'farm', 'teen'] as const) {
        const t = prospectMoveBody(`k${i}`, kind, { name: 'Owen Hayden', pos: 'C', age: 18, club: 'Owen Sound Attack', farm: 'Rockford Hogs' })
        expect(t).not.toMatch(/\{|undefined|NaN|\d+%|\s\s/)
        expect(t).toContain('Owen Hayden')
      }
      expect(prospectSeasonOverBody(`s${i}`, 'Owen Hayden (Owen Sound Attack)', 1, 'He can join the big club now.')).not.toMatch(/\{|undefined/)
      expect(prospectSeasonOverBody(`s${i}`, 'A (X) and B (Y)', 2, '')).not.toMatch(/\{|undefined/)
    }
  })
})
