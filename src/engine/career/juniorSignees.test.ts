/**
 * A draft pick the GM signs out of major junior. Owner, 2026-12-06: "i signed a
 * player i drafted but he's still showing on ohl team and didnt come to camp".
 *
 * The rule: under twenty, a player signed out of major junior can't be assigned
 * to the minors. So he reports to the GM's camp every fall, and cut day is the
 * GM's call between the big club and another year of junior. Wherever he is,
 * his profile says he is signed and where that leaves him.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { buildCompetitions, type RawCompetition } from '@data/leagueWorld'
import { asPlayerId, type Player, type Team, type TeamId } from '@domain'
import { juniorCampLine, juniorKeptNote, juniorReturnNote, juniorSentBody, signedProspectLine } from '@engine/league/contractProse'
import { Career } from './career'

const SEED = 4242

/* eslint-disable @typescript-eslint/no-explicit-any */
const c = (career: Career): any => career

function world(age = 18): { career: Career; user: TeamId; junior: Team; ohl: Player[]; ncaa: Player[] } {
  const data = generateLeague({ seed: SEED })
  const ids = data.league.teams
  const comps: RawCompetition[] = [
    { id: 'ohl', name: 'Ontario League', abbrev: 'OHL', nation: 'Canada', level: 1, reputation: 13 },
    { id: 'ncaa', name: 'College', abbrev: 'NCAA', nation: 'United States', level: 1, reputation: 12 },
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
  return { career: new Career(data, SEED, user), user, junior: data.teams.get(worldTeams[0]!)!, ohl: homes[0]!, ncaa: homes[1]! }
}

function rights(p: Player, club: TeamId, draftYear = 2025, round = 1): Player {
  p.rightsTeamId = club
  p.nhlDrafted = true
  p.draftYear = draftYear
  p.draftRound = round
  p.draftOverall = round * 20
  return p
}

const stanceOf = (career: Career, p: Player): string => c(career).prospectStanceFor(p, c(career).amateurHomeOf(p))

/** Set a man's ability outright (the composites are what the overall reads). */
function rate(p: Player, v: number): void {
  const comp = p.composites as unknown as Record<string, number>
  for (const k of Object.keys(comp)) comp[k] = v
  delete (p as { baseOverall?: number }).baseOverall
}

/** A drafted OHL forward whose camp will sign, signed by the GM's own action.
 *  `level` is his ability: 40 is years away, 90 walks onto the roster. */
function signedKid(career: Career, user: TeamId, pool: Player[], level = 40): Player {
  const kid = pool.find((p) => p.position !== 'G' && stanceOf(career, rights(p, user)) === 'ready')!
  rights(kid, user)
  rate(kid, level)
  career.startNegotiation(kid.id as string)
  expect(career.delegateNegotiation(kid.id as string).signed).toBe(true)
  return kid
}

function walkToCamp(career: Career): void {
  for (let i = 0; i < 400 && !c(career).trainingCamp; i++) {
    if (career.draftPending()) career.autoDraft()
    if (career.rosterStop()) career.signEmergencyRoster()
    career.advanceOffseason()
  }
  expect(c(career).trainingCamp).toBeTruthy()
}

function toCutDay(career: Career): void {
  for (let i = 0; i < 16 && (c(career).trainingCamp.campDay ?? 8) < 8; i++) career.advanceTrainingCampDay()
}

const rosterOf = (career: Career, id: TeamId): unknown[] => c(career).data.teams.get(id).roster
const farmOf = (career: Career, user: TeamId): Team => c(career).data.teams.get(c(career).data.teams.get(user).affiliateId)

describe('a signed junior comes to camp', () => {
  it('he is on the camp roster with a cut-day call of his own', () => {
    const { career, user, junior, ohl } = world()
    career.startAtOffseason()
    const kid = signedKid(career, user, ohl)
    expect(junior.roster).toContain(kid.id) // back with his club for the summer
    walkToCamp(career)
    const camp = career.getTrainingCamp()!
    const row = camp.roster!.find((r) => r.playerId === (kid.id as string))
    expect(row?.status).toBe('Signed junior')
    const call = camp.decisions.find((d) => d.playerId === (kid.id as string))!
    expect(call.junior).toEqual({ teamId: junior.id as string, club: junior.name })
    expect(call.coachPlan).toBe('ahl') // years away: the coach has him going back
    expect(call.line).toContain(junior.name)
    const opens = career.getInbox().items.find((n) => n.headline === 'Training camp opens')!
    expect(opens.body).toContain(kid.name)
    expect(career.getPlayer(kid.id as string).signedProspect?.line).toBe(`At training camp, from ${junior.name}`)
  }, 120_000)

  it('an unsigned pick stays where he is: nobody is signed or moved for the GM', () => {
    const { career, user, junior, ohl } = world()
    career.startAtOffseason()
    const pick = rights(ohl.find((p) => p.position !== 'G')!, user)
    walkToCamp(career)
    expect(career.getTrainingCamp()!.decisions.some((d) => d.playerId === (pick.id as string))).toBe(false)
    expect(pick.contract.entryLevel).toBeUndefined()
    expect(junior.roster).toContain(pick.id)
  }, 120_000)

  it('a college kid the GM signs reports to the farm, so he is at camp as a farm body', () => {
    const { career, user, ncaa } = world(21)
    career.startAtOffseason()
    const kid = signedKid(career, user, ncaa)
    expect(farmOf(career, user).roster).toContain(kid.id)
    walkToCamp(career)
    expect(career.getTrainingCamp()!.roster!.some((r) => r.playerId === (kid.id as string))).toBe(true)
  }, 120_000)
})

describe('cut day', () => {
  it("the coach's call sends a kid who isn't ready back to junior, signed and plainly so", () => {
    const { career, user, junior, ohl } = world()
    career.startAtOffseason()
    const kid = signedKid(career, user, ohl)
    walkToCamp(career)
    toCutDay(career)
    const call = career.getTrainingCamp()!.decisions.find((d) => d.playerId === (kid.id as string))!
    expect(call.coachPlan).toBe('ahl')
    const res = career.submitTrainingCamp([])
    expect(res.notes.some((n) => n.includes(kid.name) && n.includes(junior.name))).toBe(true)
    expect(junior.roster).toContain(kid.id)
    expect(rosterOf(career, user)).not.toContain(kid.id)
    expect(farmOf(career, user).roster).not.toContain(kid.id)
    expect(kid.juniorReturnTeamId).toBe(junior.id)
    expect(kid.contract.entryLevel).toBeDefined()
    const prof = career.getPlayer(kid.id as string)
    expect(prof.unsignedPick).toBeFalsy()
    expect(prof.signedProspect?.isYours).toBe(true)
    expect(prof.signedProspect?.line).toMatch(new RegExp(`^Returned to ${junior.name} for 20\\d\\d-\\d\\d$`))
    // The contract tab reads the real deal, never "$0, 0 years".
    expect(prof.profileContract?.salary).toBe(kid.contract.salary)
    expect(prof.profileContract?.yearsRemaining).toBe(kid.contract.yearsRemaining)
    expect(prof.profileContract?.detail?.years.length).toBeGreaterThan(0)
  }, 120_000)

  it("the GM's call keeps him: he joins the big club straight from junior", () => {
    const { career, user, junior, ohl } = world()
    career.startAtOffseason()
    const kid = signedKid(career, user, ohl)
    walkToCamp(career)
    toCutDay(career)
    const res = career.submitTrainingCamp([{ playerId: kid.id as string, place: 'nhl' }])
    expect(rosterOf(career, user)).toContain(kid.id)
    expect(junior.roster).not.toContain(kid.id)
    expect(farmOf(career, user).roster).not.toContain(kid.id)
    expect(res.notes.some((n) => n.includes(kid.name))).toBe(true)
    expect(kid.juniorReturnTeamId).toBe(junior.id)
    expect(career.getPlayer(kid.id as string).signedProspect).toBeUndefined() // a big-club player now
  }, 120_000)

  it('no cap room for the kid the GM wanted: he goes back, and the note says why', () => {
    const { career, user, junior, ohl } = world()
    career.startAtOffseason()
    const kid = signedKid(career, user, ohl)
    walkToCamp(career)
    toCutDay(career)
    c(career).userTeam.finances.salaryCap = 1 // nothing fits
    const res = career.submitTrainingCamp([{ playerId: kid.id as string, place: 'nhl' }])
    expect(junior.roster).toContain(kid.id)
    expect(res.notes.find((n) => n.startsWith(`${kid.name} goes back to ${junior.name}`))).toMatch(/cap room/)
  }, 120_000)

  it("a kid who is ready now: the coach's own plan keeps him, with nobody at the desk", () => {
    const { career, user, junior, ohl } = world()
    career.startAtOffseason()
    const kid = signedKid(career, user, ohl, 90)
    walkToCamp(career)
    expect(career.delegateTrainingCamp().ok).toBe(true)
    expect(rosterOf(career, user)).toContain(kid.id)
    expect(junior.roster).not.toContain(kid.id)
  }, 120_000)

  it('letting the coach run camp settles him too', () => {
    const { career, user, junior, ohl } = world()
    career.startAtOffseason()
    const kid = signedKid(career, user, ohl)
    walkToCamp(career)
    expect(career.delegateTrainingCamp().ok).toBe(true)
    expect(junior.roster.includes(kid.id) || rosterOf(career, user).includes(kid.id)).toBe(true)
    expect(farmOf(career, user).roster).not.toContain(kid.id)
  }, 120_000)
})

describe('a teenager on a junior ticket with the big club', () => {
  function kept(): { career: Career; user: TeamId; junior: Team; kid: Player } {
    const { career, user, junior, ohl } = world()
    career.startAtOffseason()
    const kid = signedKid(career, user, ohl)
    walkToCamp(career)
    toCutDay(career)
    career.submitTrainingCamp([{ playerId: kid.id as string, place: 'nhl' }])
    expect(rosterOf(career, user)).toContain(kid.id)
    return { career, user, junior, kid }
  }

  it('the Actions menu and the squad row say where "down" leads', () => {
    const { career, junior, kid } = kept()
    expect(career.getPlayer(kid.id as string).actionFacts?.juniorTicket).toEqual({ club: junior.name })
    expect(career.getSquad().rows.find((r) => r.playerId === (kid.id as string))?.juniorTicket).toBe(junior.name)
  }, 120_000)

  it('sending him down returns him to junior, never to the farm', () => {
    const { career, user, junior, kid } = kept()
    const res = career.sendDown(kid.id as string)
    expect(res.ok).toBe(true)
    expect(junior.roster).toContain(kid.id)
    expect(farmOf(career, user).roster).not.toContain(kid.id)
    expect(rosterOf(career, user)).not.toContain(kid.id)
    const mail = career.getInbox().items.find((n) => n.headline === `${kid.name} returned to ${junior.name}`)!
    expect(mail.body).toContain(junior.name)
    expect(mail.body).not.toMatch(/\{|undefined/)
  }, 120_000)

  it("the roster rule and the coach's auto-set never move him: junior is the GM's call", () => {
    const { career, user, junior, kid } = kept()
    career.applyCoachRoster()
    expect(rosterOf(career, user)).toContain(kid.id)
    career.assignRosters(true)
    expect(rosterOf(career, user)).toContain(kid.id)
    expect(junior.roster).not.toContain(kid.id)
  }, 120_000)

  it('at twenty the rule lets go: he is sent to the farm like anyone else', () => {
    const { career, user, junior, kid } = kept()
    kid.age = 20
    expect(career.getPlayer(kid.id as string).actionFacts?.juniorTicket).toBeUndefined()
    const res = career.sendDown(kid.id as string)
    if (res.ok) {
      expect(farmOf(career, user).roster).toContain(kid.id)
      expect(junior.roster).not.toContain(kid.id)
    }
  }, 120_000)
})

describe('old saves', () => {
  function oldSave(career: Career): Career {
    const snap = JSON.parse(JSON.stringify(career.exportSnapshot('t', '2026-12-06T00:00:00.000Z')))
    delete snap.juniorCampRule
    return Career.fromSnapshot(snap)
  }
  const note = (career: Career): number =>
    career.getInbox().items.filter((n) => /entry-level deal with|signed juniors are with/.test(n.headline)).length

  it('a signed junior left behind in season is put on file and the GM is told once', () => {
    const { career, user, junior, ohl } = world()
    const kid = signedKid(career, user, ohl) // signed in season: he stays with his club
    expect(kid.juniorReturnTeamId).toBeUndefined()
    const back = oldSave(career)
    const q: Player = c(back).data.players.get(asPlayerId(kid.id as string))
    expect(q.juniorReturnTeamId).toBe(junior.id)
    expect(note(back)).toBe(1)
    const mail = back.getInbox().items.find((n) => n.headline.includes('entry-level deal with'))!
    expect(mail.body).toContain(kid.name)
    expect(mail.body).toContain(junior.name)
    expect(mail.body).toMatch(/camp in September/)
    expect(back.getPlayer(kid.id as string).signedProspect?.line).toContain(junior.name)
    // Saved under the new rule, it is not a repair a second time.
    const again = Career.fromSnapshot(JSON.parse(JSON.stringify(back.exportSnapshot('t', '2026-12-06T00:00:00.000Z'))))
    expect(note(again)).toBe(1)
  }, 120_000)

  it('a save caught in the middle of camp gets him into that camp', () => {
    const { career, user, junior, ohl } = world()
    career.startAtOffseason()
    const kid = signedKid(career, user, ohl)
    walkToCamp(career)
    // What the old build left: a camp that never heard of him.
    const camp = c(career).trainingCamp
    camp.decisions = camp.decisions.filter((d: any) => d.playerId !== (kid.id as string))
    camp.roster = camp.roster.filter((r: any) => r.playerId !== (kid.id as string))
    const back = oldSave(career)
    const view = back.getTrainingCamp()!
    expect(view.decisions.find((d) => d.playerId === (kid.id as string))?.junior?.club).toBe(junior.name)
    expect(view.roster!.some((r) => r.playerId === (kid.id as string))).toBe(true)
    expect(back.getInbox().items.find((n) => n.headline.includes('entry-level deal with'))!.body).toMatch(/in your camp now/)
    expect(back.delegateTrainingCamp().ok).toBe(true)
  }, 120_000)

  it('a save with no signed juniors loads without a word', () => {
    const { career } = world()
    expect(note(oldSave(career))).toBe(0)
  }, 60_000)
})

describe('the words', () => {
  const slot = /\{|undefined|NaN/
  const banned = /delve|testament|pivotal|crucial|robust|showcase|journey|\d+%/i

  it('no unfilled slots and no hidden numbers, on every variant', () => {
    for (let i = 0; i < 40; i++) {
      const lines = [
        juniorCampLine(`k${i}`, 'nhl', { age: 18, club: 'Everett Tips' }),
        juniorCampLine(`k${i}`, 'ahl', { age: 19, club: 'Everett Tips' }),
        juniorReturnNote(`k${i}`, { name: 'Owen Hayden', club: 'Everett Tips' }),
        juniorKeptNote(`k${i}`, { name: 'Owen Hayden', age: 18 }),
        juniorSentBody(`k${i}`, { name: 'Owen Hayden', pos: 'C', age: 18, club: 'Everett Tips' }),
      ]
      for (const t of lines) {
        expect(t).not.toMatch(slot)
        expect(t).not.toMatch(banned)
        expect(t).toMatch(/Everett Tips|Owen Hayden/)
      }
    }
  })

  it('the cut-day lines rotate, and each plan reads as its own call', () => {
    for (const plan of ['nhl', 'ahl'] as const) {
      const seen = new Set(Array.from({ length: 40 }, (_, i) => juniorCampLine(`p${i}`, plan, { age: 18, club: 'Y' })))
      expect(seen.size).toBeGreaterThanOrEqual(3)
    }
    for (let i = 0; i < 20; i++) expect(juniorCampLine(`a${i}`, 'ahl', { age: 18, club: 'Y' })).toMatch(/back to Y|Y for the year/i)
  })

  it('the profile label names the state plainly', () => {
    expect(signedProspectLine({ club: 'Everett Tips', state: 'season', season: '2026-27' })).toBe('Returned to Everett Tips for 2026-27')
    expect(signedProspectLine({ club: 'Everett Tips', state: 'untilCamp' })).toBe('With Everett Tips until training camp')
    expect(signedProspectLine({ club: 'Everett Tips', state: 'camp' })).toBe('At training camp, from Everett Tips')
  })
})

/* Owner, 2026-12-06: "where they were drafted shoudl be visible on player
 * profile". One line at the top of every profile, imported history and in-game
 * drafts alike; a man nobody took says so. */
describe('where he was drafted, on his profile', () => {
  it('the line itself', async () => {
    const { draftLine } = await import('@engine/league/contractProse')
    expect(draftLine({ age: 18, drafted: true, year: 2027, round: 3, overall: 72, club: 'Pittsburgh', nextDraftYear: 2028 }))
      .toBe('Drafted 2027, round 3, 72nd overall, Pittsburgh')
    expect(draftLine({ age: 31, drafted: true, year: 2013, overall: 1, nextDraftYear: 2027 })).toBe('Drafted 2013, 1st overall')
    expect(draftLine({ age: 27, drafted: true, nextDraftYear: 2027 })).toBe('Drafted')
    expect(draftLine({ age: 29, drafted: false, nextDraftYear: 2027 })).toBe('Undrafted')
    expect(draftLine({ age: 17, drafted: false, nextDraftYear: 2027 })).toBe('Eligible for the 2027 draft')
    expect(draftLine({ age: 15, drafted: false, nextDraftYear: 2027 })).toBe('Not yet draft eligible')
    expect(draftLine({ age: 15, drafted: false, nextDraftYear: 2027, firstDraftYear: 2029 })).toBe('First eligible for the 2029 draft')
    // After the June draft everybody is a year older before the next one: 16 then is next June's class.
    expect(draftLine({ age: 16, drafted: false, nextDraftYear: 2027, firstDraftYear: 2028 })).toBe('First eligible for the 2028 draft')
    expect(draftLine({ age: 19, drafted: false, nextDraftYear: 2027 })).toBe('Undrafted, still eligible for the 2027 draft')
    expect(draftLine({ age: 12, drafted: false, nextDraftYear: 2027 })).toBeNull()
    expect(draftLine({ age: 20, drafted: false, nextDraftYear: 2027, lapsed: { club: 'Boston', year: 2026, draftYear: 2024, round: 4, overall: 111 } }))
      .toBe('Drafted 2024, round 4, 111th overall, Boston; rights lapsed 2026. Back in the 2027 draft')
    expect(draftLine({ age: 24, drafted: false, nextDraftYear: 2027, lapsed: { club: 'Boston', year: 2024 } })).toBe('Boston let his rights lapse in 2024')
  })

  it('a pick with rights held, a veteran and an undrafted man all carry it', () => {
    const { career, user, ohl } = world(18)
    const team = c(career).data.teams.get(user) as Team
    const kid = rights(ohl[0]!, user, 2025, 3)
    kid.draftOverall = 72
    kid.draftClub = team.name
    const line = career.getPlayer(kid.id as string).draftLine ?? ''
    expect(line).toMatch(/^Drafted 2025, round 3, 72nd overall, \S/)
    // The club reads as its city, not the full name or an abbreviation.
    expect(line).not.toContain(team.name)
    kid.draftClub = team.abbreviation
    expect(career.getPlayer(kid.id as string).draftLine).toBe(line)

    const vet = c(career).data.players.get(team.roster[0]!) as Player
    vet.age = 30
    vet.nhlDrafted = false
    delete vet.draftYear; delete vet.draftRound; delete vet.draftOverall; delete vet.draftClub
    expect(career.getPlayer(vet.id as string).draftLine).toBe('Undrafted')
    expect(career.getPlayer(ohl[1]!.id as string).draftLine).toMatch(/^(Eligible for the \d{4} draft|Passed over in \d{4}, eligible again in \d{4})$/)
  })
})
