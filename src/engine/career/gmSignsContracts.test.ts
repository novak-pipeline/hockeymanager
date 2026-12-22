/**
 * Owner's rule: no contract on the GM's club is signed unless the GM does it.
 * Staff and the AGM advise and warn. AI clubs sign on their own.
 *
 * Every route that used to sign for him is walked here with nobody at the desk:
 * dev camp, the summer rollover, the rights deadline, qualifying offers, tryouts
 * and the AGM's old default. The one exception left, a roster the season can't
 * open with, is pinned to its legal minimum.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { buildCompetitions, type RawCompetition } from '@data/leagueWorld'
import { asPlayerId, type Player, type TeamId } from '@domain'
import { adviceLine, campContractsIntro, rightsClockLine, rightsDigest, tryoutAdvice } from '@engine/league/contractProse'
import { elcCeiling, elcMinorCeiling, prospectAdvice, type ProspectAdvice } from '@engine/league/entryLevel'
import { Career } from './career'

const SEED = 4242

function world(): { career: Career; user: TeamId; rival: TeamId; home: Record<'OHL' | 'NCAA' | 'SHL', Player[]> } {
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
  return { career: new Career(data, SEED, user), user, rival, home }
}

function rights(p: Player, club: TeamId, draftYear: number, round = 1): Player {
  p.rightsTeamId = club
  p.nhlDrafted = true
  p.draftYear = draftYear
  p.draftRound = round
  p.draftOverall = round * 20
  return p
}

const c = (career: Career): any => career

/** Press Continue until the new season opens, touching nothing. */
function walkTheSummer(career: Career): void {
  career.startAtOffseason()
  for (let i = 0; i < 400 && career.seasonPhase === 'offseason'; i++) {
    if (career.draftPending()) career.autoDraft()
    if (career.rosterStop()) career.signEmergencyRoster() // the GM's own button, pressed for the walk
    career.advanceOffseason()
  }
  expect(career.seasonPhase).not.toBe('offseason')
}

const stanceOf = (career: Career, p: Player): string => c(career).prospectStanceFor(p, c(career).amateurHomeOf(p))

describe('nobody at the desk', () => {
  it('a whole summer signs nothing for the GM, and the AI clubs still sign theirs', () => {
    const { career, user, rival, home } = world()
    const mine = [...home.OHL.slice(0, 8), ...home.NCAA.slice(0, 4)].map((p) => {
      p.age = 21 // past junior: the old route would have turned these men pro
      return rights(p, user, 2022, 1)
    })
    const theirs = [...home.OHL.slice(8), ...home.NCAA.slice(4), ...home.SHL].map((p) => {
      p.age = 22
      for (const g of [p.ratings.technical, p.ratings.physical, p.ratings.mental]) {
        if (g) for (const k of Object.keys(g)) (g as unknown as Record<string, number>)[k] = 70
      }
      return rights(p, rival, 2021, 1)
    })
    walkTheSummer(career)
    expect(mine.filter((p) => p.contract.entryLevel)).toEqual([])
    expect(mine.every((p) => p.rightsTeamId === user)).toBe(true)
    const tele = c(career).telemetry
    const totals = [tele.season(c(career).year - 1).prospects, tele.season(c(career).year).prospects]
    expect(totals.reduce((n, t) => n + t.signedUser, 0)).toBe(0)
    expect(theirs.filter((p) => p.contract.entryLevel).length).toBeGreaterThan(0)
    const mail = career.getInbox().items.map((n) => n.headline)
    expect(mail.filter((h) => mine.some((p) => h === `${p.name} signs his first contract`))).toEqual([])
  }, 180_000)

  it('no restricted man is tendered, accepts a qualifying offer or reaches a hearing on his own', () => {
    const { career } = world()
    career.startAtOffseason()
    const rfas = career.getOffseason()!.expiring.filter((r) => r.rights === 'RFA')
    for (const r of rfas) expect(r.qoStatus).toBe('open')
    while (career.getOffseason()?.stage === 'resign') career.advanceOffseason()
    const mail = career.getInbox().items
    expect(mail.filter((n) => n.headline.includes('accepts his qualifying offer'))).toEqual([])
    expect(mail.filter((n) => n.body.includes('on your behalf'))).toEqual([])
    expect(mail.filter((n) => n.headline.includes('files for arbitration'))).toEqual([])
  }, 60_000)

  it('the AGM says who he would tender, and a tender the GM makes still works', () => {
    const { career } = world()
    career.startAtOffseason()
    const rfa = career.getOffseason()!.expiring.find((r) => r.rights === 'RFA')
    if (!rfa) return
    expect(['tender', 'walk']).toContain(rfa.qoAdvice)
    expect(career.tenderQualifyingOffer(rfa.playerId).ok).toBe(true)
    expect(career.getOffseason()!.expiring.find((r) => r.playerId === rfa.playerId)!.qoStatus).toBe('tendered')
  }, 60_000)

  it('the coach does not sign a tryout: only the GM\'s own click does', () => {
    const { career, user } = world()
    walkToCamp(career)
    const pto = (c(career).faPool as string[]).map((id) => c(career).data.players.get(id) as Player).find((p) => p && p.position !== 'G')!
    expect(pto).toBeDefined()
    const stamp = { playerId: pto.id as string, name: pto.name, tryout: true, coachPlan: 'nhl', current: 'ahl' }
    const asked = structuredClone(stamp)
    c(career).trainingCamp.campDay = 8
    c(career).trainingCamp.decisions.push(asked)
    const contract = JSON.stringify(pto.contract)
    career.submitTrainingCamp([])
    expect(c(career).data.teams.get(user).roster).not.toContain(pto.id)
    expect(JSON.stringify(pto.contract)).toBe(contract)
  }, 120_000)
})

function walkToCamp(career: Career): void {
  career.startAtOffseason()
  for (let i = 0; i < 400 && !c(career).trainingCamp; i++) {
    if (career.draftPending()) career.autoDraft()
    career.advanceOffseason()
  }
  expect(c(career).trainingCamp).toBeTruthy()
}

describe('dev camp', () => {
  it('the report advises and links; nobody signs, and nobody is said to have signed', () => {
    const { career, user, home } = world()
    const kids = home.OHL.slice(0, 6).map((p) => rights(p, user, 2025))
    // The deal itself; `signedMinimum` only marks that it was signed before the league minimum rose.
    const deals = (): string[] => kids.map((p) => JSON.stringify({ ...p.contract, signedMinimum: undefined }))
    const before = deals()
    career.startAtOffseason()
    expect(c(career).devCampPending).toBe(true)
    career.autoResolveDevCamp()
    expect(deals()).toEqual(before)
    const report = career.getInbox().items.find((n) => n.headline.startsWith('Development camp report'))!
    expect(report.body).not.toMatch(/signs his entry-level|The deal slides|slides\b/)
    expect(report.body).not.toMatch(/\d+%/)
    const named = kids.filter((p) => report.offers?.some((o) => o.playerId === (p.id as string)))
    expect(named.length).toBeGreaterThan(0)
    for (const p of named) {
      expect(report.body).toContain(p.name)
      expect(report.body).toMatch(/No\. \d+ in the system/)
      expect(report.body).toMatch(/(June 1|August 15), 20\d\d/)
    }
    expect(report.offers!.every((o) => o.note.length > 0)).toBe(true)
  }, 60_000)

  it('a stored "sign him" call from an old save does nothing', () => {
    const { career, user, home } = world()
    const kid = rights(home.OHL[0]!, user, 2025)
    career.startAtOffseason()
    const id = kid.id as string
    c(career).devCampState = { day: 3, lines: [], decisions: [[id, 'signReturn']] }
    career.autoResolveDevCamp()
    expect(kid.contract.entryLevel).toBeUndefined()
  }, 60_000)

  it('sending a ready kid back unsigned costs no morale', () => {
    const { career, user, home } = world()
    const kid = rights(home.OHL[0]!, user, 2025)
    kid.age = 20
    kid.morale = 60
    career.startAtOffseason()
    career.autoResolveDevCamp()
    expect(kid.morale).toBeGreaterThanOrEqual(58) // a poor week's grade, and no more
  }, 60_000)

  it('a kid the GM signs off the camp advice lands by how he signed him', () => {
    const { career, user, home } = world()
    const kid = rights(home.OHL.find((p) => stanceOf(career, rights(p, user, 2025)) === 'ready')!, user, 2025)
    career.startAtOffseason()
    career.startNegotiation(kid.id as string)
    expect(career.delegateNegotiation(kid.id as string).signed).toBe(true)
    // A 19-year-old on a junior ticket goes back. The deal is his either way.
    expect(c(career).amateurHomeOf(kid)?.path).toBe('junior')
    expect(kid.contract.entryLevel).toBeDefined()
    expect(c(career).telemetry.season(c(career).year).prospects.signedUserAction).toBe(1)
  }, 60_000)
})

describe('the AGM route', () => {
  it('is off by default: the deadline passes and the kid lapses', () => {
    const { career, user, home } = world()
    const kid = rights(home.OHL[0]!, user, 2020)
    kid.rightsDeadlineYear = 2027
    c(career).resolveRightsDeadlines(2027)
    expect(kid.contract.entryLevel).toBeUndefined()
    expect(kid.rightsTeamId).toBeUndefined()
    expect(career.getInbox().items.some((n) => n.headline.includes('rights have lapsed'))).toBe(true)
  })

  it('works only on the man the GM chose', () => {
    const { career, user, home } = world()
    const pool = home.OHL.filter((p) => stanceOf(career, rights(p, user, 2020)) === 'ready').slice(0, 2)
    const [chosen, other] = pool as [Player, Player]
    for (const p of pool) p.rightsDeadlineYear = 2027
    expect(career.setProspectLeftUnsigned(chosen.id as string, false).message).toMatch(/will close/)
    c(career).resolveRightsDeadlines(2027)
    expect(chosen.contract.entryLevel).toBeDefined()
    expect(other.contract.entryLevel).toBeUndefined()
    expect(other.rightsTeamId).toBeUndefined()
    const t = c(career).telemetry.season(c(career).year).prospects
    expect(t.signedUserAgm).toBe(1)
    expect(t.signedUserAction).toBe(0)
  })

  it('taking a man back is a click too', () => {
    const { career, user, home } = world()
    const kid = rights(home.OHL[0]!, user, 2020)
    kid.rightsDeadlineYear = 2027
    career.setProspectLeftUnsigned(kid.id as string, false)
    career.setProspectLeftUnsigned(kid.id as string, true)
    c(career).resolveRightsDeadlines(2027)
    expect(kid.contract.entryLevel).toBeUndefined()
  })

  it('a kid who says no stays no, whoever is asking, on every route', () => {
    const { career, user, home } = world()
    const no = rights(home.NCAA[0]!, user, 2025)
    c(career).prospectStanceFor = () => 'returning'
    const id = no.id as string
    expect(c(career).entryLevelGate(id).open).toBe(false)
    expect(() => career.startNegotiation(id)).toThrow()
    career.setProspectLeftUnsigned(id, false)
    expect(c(career).agmWillClose(no, 'returning')).toBe(false)
    expect(career.getDevelopment().systemElsewhere.find((r) => r.playerId === id)?.advice).toMatch(/returning|walking/)
  })

  it('the AGM gives a holdout his number and a kid who wanted a path his promise', () => {
    const { career, user, home } = world()
    const a = rights(home.OHL[0]!, user, 2020)
    const b = rights(home.OHL[1]!, user, 2020)
    a.draftOverall = 1
    c(career).signProspectForClub(c(career).userTeam, a, 'to camp', 'holdout')
    expect(a.contract.salary).toBe(elcCeiling())
    expect(a.contract.minorSalary).toBe(elcMinorCeiling())
    c(career).signProspectForClub(c(career).userTeam, b, 'to camp', 'wantsPath')
    expect(c(career).campPromises.some((x: { playerId: string }) => x.playerId === (b.id as string))).toBe(true)
  })

  it('the offer-screen route stays a deliberate click for that one deal', () => {
    const { career, user, home } = world()
    const kid = rights(home.OHL.find((p) => stanceOf(career, rights(p, user, 2025)) === 'ready')!, user, 2025)
    expect(c(career).elcAgmSigns.size).toBe(0)
    career.startNegotiation(kid.id as string)
    expect(career.delegateNegotiation(kid.id as string).signed).toBe(true)
    expect(c(career).elcAgmSigns.size).toBe(0)
  })
})

describe('old saves', () => {
  function oldSave(career: Career, extra: Record<string, unknown> = {}): Career {
    const snap = JSON.parse(JSON.stringify(career.exportSnapshot('t', '2026-11-05T00:00:00.000Z')))
    delete snap.gmSignsRule
    delete snap.elcAgmSigns
    return Career.fromSnapshot({ ...snap, ...extra })
  }

  it('the old default does not survive: nothing signs, and the old list means nothing', () => {
    const { career, user, home } = world()
    const a = rights(home.OHL[0]!, user, 2020)
    const b = rights(home.OHL[1]!, user, 2020)
    a.rightsDeadlineYear = 2027
    b.rightsDeadlineYear = 2027
    const back = oldSave(career, { elcPass: [a.id as string] })
    expect(c(back).elcAgmSigns.size).toBe(0)
    c(back).resolveRightsDeadlines(2027)
    for (const p of [a, b]) {
      const q: Player = c(back).data.players.get(asPlayerId(p.id as string))
      expect(q.contract.entryLevel).toBeUndefined()
      expect(q.rightsTeamId).toBeUndefined()
    }
  })

  it('old rights mail promised the AGM would sign, so it starts over, with one note saying why', () => {
    const { career, user, home } = world()
    const a = rights(home.OHL[0]!, user, 2025)
    const stamp = `${a.id as string}:2027:camp`
    c(career).elcWarned.add(stamp)
    const back = oldSave(career)
    expect(c(back).elcWarned.has(stamp)).toBe(false)
    const notes = back.getInbox().items.filter((n) => n.headline.includes('leaving first contracts to you'))
    expect(notes).toHaveLength(1)
    expect(notes[0]!.body).toMatch(/nobody in the system signs unless you sign him/)
    // Saved under the new rule, it is not a migration a second time.
    const again = Career.fromSnapshot(JSON.parse(JSON.stringify(back.exportSnapshot('t', '2026-11-05T00:00:00.000Z'))))
    expect(again.getInbox().items.filter((n) => n.headline.includes('leaving first contracts to you'))).toHaveLength(1)
  })

  it('a tender the old default made is undecided again; a new save keeps the GM\'s own', () => {
    const { career } = world()
    career.startAtOffseason()
    const rfa = career.getOffseason()!.expiring.find((r) => r.rights === 'RFA')
    if (!rfa) return
    career.tenderQualifyingOffer(rfa.playerId)
    const kept = Career.fromSnapshot(JSON.parse(JSON.stringify(career.exportSnapshot('t', '2026-06-28T00:00:00.000Z'))))
    expect(kept.getOffseason()!.expiring.find((r) => r.playerId === rfa.playerId)!.qoStatus).toBe('tendered')
    const old = oldSave(career)
    expect(old.getOffseason()!.expiring.find((r) => r.playerId === rfa.playerId)!.qoStatus).toBe('open')
  }, 60_000)
})

describe('warnings', () => {
  it('every stage names the man, his place in the system and the date, and links the offer', () => {
    const { career, user, home } = world()
    const kid = rights(home.OHL[0]!, user, c(career).year - 3)
    kid.rightsDeadlineYear = c(career).year + 1
    for (const stage of ['summer', 'camp', 'late', 'final', 'last']) {
      const before = career.getInbox().items.length
      c(career).warnExpiringRights(stage)
      const fresh = career.getInbox().items.slice(0, career.getInbox().items.length - before)
      expect(fresh).toHaveLength(1)
      const m = fresh[0]!
      expect(`${m.headline} ${m.body}`).toContain(kid.name)
      expect(m.body).toMatch(/No\. \d+ in your system/)
      expect(`${m.headline} ${m.body}`).toContain(`June 1, ${kid.rightsDeadlineYear}`)
      expect(m.offers?.[0]?.playerId).toBe(kid.id as string)
      // Same stage again: once is enough.
      c(career).warnExpiringRights(stage)
      expect(career.getInbox().items.length).toBe(before + 1)
    }
  })

  it('several men come as one mail, best prospect first', () => {
    const { career, user, home } = world()
    const kids = home.OHL.slice(0, 5).map((p) => rights(p, user, c(career).year - 3))
    for (const p of kids) p.rightsDeadlineYear = c(career).year + 1
    const before = career.getInbox().items.length
    c(career).warnExpiringRights('late')
    const fresh = career.getInbox().items.slice(0, career.getInbox().items.length - before)
    expect(fresh).toHaveLength(1)
    expect(fresh[0]!.offers).toHaveLength(5)
    for (const p of kids) expect(fresh[0]!.body).toContain(p.name)
  })

  it('the day itself: a mail on June 1, and Continue says what it costs', () => {
    const { career, user, home } = world()
    const kid = rights(home.OHL[0]!, user, c(career).year - 3)
    kid.rightsDeadlineYear = c(career).year + 1
    c(career).enterOffseason()
    c(career).offseason.summerBeat = 1
    c(career).advanceSummerBeat(c(career).offseason) // arrives on June 1
    expect(career.getInbox().items.some((n) => n.offers?.some((o) => o.playerId === (kid.id as string)))).toBe(true)
    expect(career.getDashboard().continueLabel).toMatch(/rights lapse on 1 unsigned prospect/)
    career.startNegotiation(kid.id as string)
    if (career.delegateNegotiation(kid.id as string).signed) {
      expect(career.getDashboard().continueLabel).not.toMatch(/rights lapse/)
    }
  })

  it('a man with years left is not warned', () => {
    const { career, user, home } = world()
    const kid = rights(home.OHL[0]!, user, 2025)
    kid.rightsDeadlineYear = c(career).year + 3
    const before = career.getInbox().items.length
    c(career).warnExpiringRights('late')
    expect(career.getInbox().items.length).toBe(before)
  })
})

describe('a lapse, and the world going on', () => {
  it('losing the rights is the whole cost: no morale, no board, and the calendar moves', () => {
    const { career, user, home } = world()
    const kid = rights(home.OHL[0]!, user, 2020)
    kid.age = 20
    kid.rightsDeadlineYear = 2027
    const rep = JSON.stringify(c(career).gmReputation ?? null)
    const morale = c(career).userTeam.roster.map((id: unknown) => c(career).data.players.get(id).morale)
    c(career).resolveRightsDeadlines(2027)
    expect(kid.rightsTeamId).toBeUndefined()
    expect(kid.draftReentry).toBe(true)
    expect(JSON.stringify(c(career).gmReputation ?? null)).toBe(rep)
    expect(c(career).userTeam.roster.map((id: unknown) => c(career).data.players.get(id).morale)).toEqual(morale)
    walkTheSummer(career)
  }, 120_000)
})

describe('the one exception: a roster the season cannot open with', () => {
  it('fills to the legal minimum and not one man past it, and says so', () => {
    const { career, user } = world()
    const team = c(career).data.teams.get(user)
    const ahl = c(career).data.teams.get(team.affiliateId)
    const players = c(career).data.players
    const isG = (id: unknown): boolean => players.get(id).position === 'G'
    team.roster = team.roster.filter((id: unknown) => !isG(id))
    if (ahl) ahl.roster = ahl.roster.filter((id: unknown) => !isG(id))
    expect(c(career).orgRosterHoles()).toEqual([{ grp: 'G', short: 2 }])
    const market = [...players.values()].filter((p: any) => p.position === 'G' && !team.roster.includes(p.id)).slice(0, 5) as Player[]
    for (const g of market) {
      for (const t of c(career).data.teams.values()) t.roster = t.roster.filter((id: unknown) => id !== g.id)
      c(career).faPool.push(g.id)
    }
    c(career).warnShortRoster()
    const warning = career.getInbox().items[0]!
    expect(warning.headline).toMatch(/Short of a legal roster: 2 goalies/)
    expect(warning.body).toMatch(/calendar stops/)
    expect(warning.body).toMatch(/Nobody signs unless you say so/)
    c(career).fillLegalMinimum()
    expect(c(career).orgRosterHoles()).toEqual([])
    expect(team.roster.filter(isG).length + (ahl?.roster.filter(isG).length ?? 0)).toBe(2)
  })

  it('does nothing for a GM with a legal roster', () => {
    const { career, user } = world()
    const size = c(career).data.teams.get(user).roster.length
    expect(c(career).orgRosterHoles()).toEqual([])
    c(career).fillLegalMinimum()
    expect(c(career).data.teams.get(user).roster.length).toBe(size)
  })
})

describe('the list', () => {
  it('In Your System shows every unsigned man with the call, the clock and his place', () => {
    const { career, user, home } = world()
    const kids = home.OHL.slice(0, 4).map((p) => rights(p, user, 2025))
    const rows = career.getDevelopment().systemElsewhere
    for (const p of kids) {
      const r = rows.find((x) => x.playerId === (p.id as string))!
      expect(r.rightsLine).toMatch(/^June 1, 20\d\d$/)
      expect(r.rightsYear).toBe(p.rightsDeadlineYear)
      expect(r.orgRank).toBeGreaterThan(0)
      expect(r.adviceLabel).toBeTruthy()
      expect(r.adviceLine).toBeTruthy()
      expect(r.agmSigns).toBe(false)
    }
    career.setProspectLeftUnsigned(kids[0]!.id as string, false)
    expect(career.getDevelopment().systemElsewhere.find((x) => x.playerId === (kids[0]!.id as string))!.agmSigns).toBe(true)
  })
})

describe('the words', () => {
  const ALL: ProspectAdvice[] = ['sign', 'lastChance', 'wantsPath', 'holdoutPay', 'holdoutPass', 'returning', 'walking', 'anotherYear', 'noContract']
  const slot = /\{|undefined|NaN/
  const banned = /\d+%|delve|testament|pivotal|crucial|robust|showcase|journey|signs his|has signed|signed his/i

  it('no unfilled slots, no percentages, and advice never says he signed', () => {
    for (let i = 0; i < 60; i++) {
      for (const a of ALL) {
        const t = adviceLine(`k${i}`, a, { club: 'Barrie Colts', plan: 'going back to Barrie Colts' })
        expect(t).not.toMatch(slot)
        expect(t).not.toMatch(banned)
      }
      for (const finalYear of [true, false]) {
        const t = rightsClockLine(`k${i}`, { date: 'May 1, 2029', left: 'two years', finalYear })
        expect(t).not.toMatch(slot)
        expect(t).toContain('May 1, 2029')
      }
      for (const worth of [true, false]) expect(tryoutAdvice(`k${i}`, worth)).not.toMatch(banned)
      for (const n of [1, 5]) expect(campContractsIntro(`k${i}`, n)).not.toMatch(slot)
      for (const stage of ['summer', 'camp', 'late', 'final', 'college', 'last'] as const) {
        const d = rightsDigest(`k${i}`, stage, { count: '4', date: 'May 1, 2029' })
        expect(`${d.headline} ${d.lead}`).not.toMatch(slot)
      }
    }
  })

  it('the common calls rotate, so a list of kids does not read as one sentence', () => {
    for (const a of ['sign', 'anotherYear', 'noContract'] as const) {
      const seen = new Set(Array.from({ length: 40 }, (_, i) => adviceLine(`p${i}`, a, { club: 'Y', plan: 'z' })))
      expect(seen.size).toBeGreaterThanOrEqual(4)
    }
  })

  it('the advice follows the stance, and only a real yes reads as ready', () => {
    const base = { worthContract: true, meetsHoldout: true, finalYear: false, proReady: true }
    expect(prospectAdvice({ ...base, stance: 'ready' })).toBe('sign')
    expect(prospectAdvice({ ...base, stance: 'wantsPath' })).toBe('wantsPath')
    expect(prospectAdvice({ ...base, stance: 'holdout' })).toBe('holdoutPay')
    expect(prospectAdvice({ ...base, stance: 'holdout', meetsHoldout: false })).toBe('holdoutPass')
    expect(prospectAdvice({ ...base, stance: 'returning' })).toBe('returning')
    expect(prospectAdvice({ ...base, stance: 'returning', finalYear: true })).toBe('walking')
    expect(prospectAdvice({ ...base, stance: 'ready', proReady: false })).toBe('anotherYear')
    expect(prospectAdvice({ ...base, stance: 'ready', proReady: false, finalYear: true })).toBe('lastChance')
    expect(prospectAdvice({ ...base, stance: 'ready', worthContract: false })).toBe('noContract')
  })
})
