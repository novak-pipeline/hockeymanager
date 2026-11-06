import { describe, expect, it } from 'vitest'
import { emptyRecords, registerRetirements, seedRecordsFromHistory, type RecordsState, type RetirementEntry } from './records'
import {
  ensureHall,
  hallBallot,
  hallCandidateOf,
  hallEligibleYear,
  hallInductionISO,
  hallScore,
  hallStatusLine,
  hallTieMail,
  holdHallInduction,
  holdHallVote,
  pendingHallClass,
  HALL_MAX_BUILDERS,
  HALL_MAX_PLAYERS,
  type HallBuilder,
} from './hall'

const SEED = 77

function skater(id: string, points: number, over: Partial<RetirementEntry> = {}): RetirementEntry {
  const goals = Math.round(points * 0.42)
  return {
    playerId: id, name: `Skater ${id}`, position: 'C', careerGames: 1100,
    careerGoals: goals, careerAssists: points - goals, careerPoints: points, peakPoints: 95, ...over,
  }
}

function retire(state: RecordsState, year: number, ...retirees: RetirementEntry[]): void {
  registerRetirements({ state, retirees, year })
}

function vote(state: RecordsState, year: number, builders: HallBuilder[] = []) {
  return holdHallVote(state, {
    voteYear: year, voteISO: `${year}-06-28`, inductionISO: hallInductionISO(year), builders, seed: SEED,
  })
}

describe('the calendar', () => {
  it('holds a man out for three years after his last spring', () => {
    // Last season 2026-27, retires in the spring of 2027, first vote June 2030.
    expect(hallEligibleYear(2026)).toBe(2030)
    const s = emptyRecords()
    retire(s, 2026, skater('a', 1600))
    expect(hallBallot(s, 2029, SEED)).toHaveLength(0)
    expect(hallBallot(s, 2030, SEED).map((b) => b.candidate.id)).toEqual(['a'])
  })

  it('inducts on the second Monday of November', () => {
    expect(hallInductionISO(2024)).toBe('2024-11-11')
    expect(hallInductionISO(2025)).toBe('2025-11-10')
    expect(hallInductionISO(2030)).toBe('2030-11-11')
    for (let y = 2026; y < 2060; y++) {
      const d = new Date(`${hallInductionISO(y)}T12:00:00Z`)
      expect(d.getUTCDay()).toBe(1)
      expect(d.getUTCDate()).toBeGreaterThanOrEqual(8)
      expect(d.getUTCDate()).toBeLessThanOrEqual(14)
    }
  })

  it('elects in June and enshrines only in November', () => {
    const s = emptyRecords()
    retire(s, 2026, skater('a', 1600))
    const { cls, seeds } = vote(s, 2030)
    expect(cls?.entries.map((e) => e.id)).toEqual(['a'])
    expect(seeds[0]!.body).toContain('June 28')
    expect(seeds[0]!.body).toContain('November 11')
    expect(s.retiredLegends[0]!.hallOfFame).toBe(false)
    expect(s.hall!.members).toHaveLength(0)
    expect(pendingHallClass(s)).toBe(cls)
    const plaques = holdHallInduction(s, cls!)
    expect(plaques).toHaveLength(1)
    expect(plaques[0]!.body).toContain('class of 2030')
    expect(s.retiredLegends[0]!.hallOfFame).toBe(true)
    expect(s.hall!.members.map((m) => m.classYear)).toEqual([2030])
    expect(pendingHallClass(s)).toBeNull()
    expect(holdHallInduction(s, cls!)).toHaveLength(0)
  })

  it('votes once a year', () => {
    const s = emptyRecords()
    retire(s, 2026, skater('a', 1600))
    expect(vote(s, 2030).cls).not.toBeNull()
    expect(vote(s, 2030).cls).toBeNull()
    expect(s.hall!.classes).toHaveLength(1)
  })

  it('makes no news with nobody on the ballot', () => {
    const r = vote(emptyRecords(), 2027)
    expect(r.cls).toBeNull()
    expect(r.seeds).toHaveLength(0)
  })
})

describe('the class limit and the wait', () => {
  it('names at most four players and leaves the rest waiting', () => {
    const s = emptyRecords()
    retire(s, 2026, ...[1900, 1850, 1800, 1750, 1700, 1650].map((p, i) => skater(`m${i}`, p)))
    const { cls, seeds } = vote(s, 2030)
    expect(cls!.entries).toHaveLength(HALL_MAX_PLAYERS)
    expect(cls!.leftWaiting).toHaveLength(2)
    expect(seeds[0]!.body).toMatch(/on the ballot/)
    holdHallInduction(s, cls!)
    const next = vote(s, 2031)
    expect(next.cls!.entries.map((e) => e.yearsOnBallot)).toEqual([1, 1])
    expect(next.seeds[0]!.body).toMatch(/waited 1 year on the ballot/)
  })

  it('lets a borderline case in late, and never a career short of the ballot', () => {
    const s = emptyRecords()
    // On the ballot, below the door on his own: the wait gets him there.
    retire(s, 2020, skater('edge', 1000, { careerGames: 1000, peakPoints: 85 }))
    retire(s, 2020, skater('solid', 600, { careerGames: 900, peakPoints: 70 }))
    const firstYear = hallEligibleYear(2020)
    let inYear: number | null = null
    for (let y = firstYear; y < firstYear + 12 && inYear === null; y++) {
      const { cls } = vote(s, y)
      if (cls?.entries.some((e) => e.id === 'edge')) inYear = y
      if (cls) holdHallInduction(s, cls)
    }
    expect(inYear).not.toBeNull()
    expect(inYear!).toBeGreaterThan(firstYear)
    expect(s.retiredLegends.find((l) => l.playerId === 'solid')!.hallOfFame).toBe(false)
  })
})

describe('worth is position-fair', () => {
  const score = (s: RecordsState, id: string): number =>
    hallScore(hallCandidateOf(s, s.retiredLegends.find((l) => l.playerId === id)!))

  it('reads goalies on wins and hardware, not points', () => {
    const s = emptyRecords()
    retire(s, 2026,
      { playerId: 'g1', name: 'Goalie One', position: 'G', careerGames: 900, careerGoals: 0, careerAssists: 20, careerPoints: 20, careerWins: 470, careerShutouts: 60, peakWins: 42 },
      { playerId: 'g2', name: 'Goalie Two', position: 'G', careerGames: 520, careerGoals: 0, careerAssists: 9, careerPoints: 9, careerWins: 240, careerShutouts: 22, peakWins: 34 })
    expect(score(s, 'g1')).toBeGreaterThan(58)
    expect(score(s, 'g2')).toBeLessThan(46)
    const award = { year: 2020, award: 'Best Goaltender', playerId: 'g2', playerName: 'Goalie Two', teamAbbr: 'TST', value: '.930' }
    s.awards.push(award, { ...award, year: 2021 }, { ...award, year: 2022, award: 'Stanley Cup' })
    expect(score(s, 'g2')).toBeGreaterThan(58)
  })

  it('does not hold a defenceman to a forward\'s points', () => {
    const s = emptyRecords()
    retire(s, 2026, skater('d1', 760, { position: 'D', peakPoints: 62 }), skater('f1', 760, { position: 'W', peakPoints: 62 }))
    expect(score(s, 'd1')).toBeGreaterThan(score(s, 'f1') + 8)
    const norris = { year: 2020, award: 'Best Defenseman', playerId: 'd1', playerName: 'D', teamAbbr: 'TST', value: '' }
    s.awards.push(norris)
    expect(score(s, 'd1')).toBeGreaterThan(58)
  })

  it('counts peak: the same total with a higher best season reads better', () => {
    const s = emptyRecords()
    retire(s, 2026, skater('a', 1000, { peakPoints: 125 }), skater('b', 1000, { peakPoints: 80 }))
    expect(score(s, 'a')).toBeGreaterThan(score(s, 'b') + 8)
  })

  it('reads Cups won before the save', () => {
    const s = emptyRecords()
    retire(s, 2026, skater('a', 1000, { importedCups: 3 }), skater('b', 1000))
    expect(score(s, 'a')).toBeCloseTo(score(s, 'b') + 10.5, 5)
  })
})

describe('builders', () => {
  const builder = (id: string, seasons: number, cups: number): HallBuilder =>
    ({ id, name: `Builder ${id}`, kind: 'coach', club: 'Test City Testers', seasons, cups, lastYear: 2028 })

  it('takes long tenures and Cups, in a separate limit of two', () => {
    const s = emptyRecords()
    retire(s, 2026, ...[1900, 1850, 1800, 1750].map((p, i) => skater(`m${i}`, p)))
    const { cls } = vote(s, 2030, [builder('a', 22, 3), builder('b', 18, 1), builder('c', 16, 2), builder('short', 7, 0)])
    const names = cls!.entries.filter((e) => e.category === 'builder').map((e) => e.id)
    expect(names).toHaveLength(HALL_MAX_BUILDERS)
    expect(names).toEqual(['a', 'c'])
    expect(cls!.entries.filter((e) => e.category === 'player')).toHaveLength(HALL_MAX_PLAYERS)
  })

  it('never names a man twice', () => {
    const s = emptyRecords()
    const { cls } = vote(s, 2030, [builder('a', 22, 3)])
    holdHallInduction(s, cls!)
    expect(s.hall!.members.map((m) => m.category)).toEqual(['builder'])
    expect(vote(s, 2031, [builder('a', 23, 3)]).cls).toBeNull()
  })
})

describe('old saves and pre-save members', () => {
  it('keeps every man an old save inducted, with no state of its own', () => {
    const s = emptyRecords()
    retire(s, 2020, skater('a', 1600), skater('b', 1200))
    s.retiredLegends[0]!.hallOfFame = true
    delete s.hall
    const hall = ensureHall(s)
    expect(hall.members.map((m) => m.playerId)).toEqual(['a'])
    expect(hall.members[0]!.classYear).toBe(hallEligibleYear(2020))
    // The other man, passed over by the old one-shot rule, is on the ballot.
    expect(hallBallot(s, 2030, SEED).map((b) => b.candidate.id)).toEqual(['b'])
    expect(ensureHall(s)).toBe(hall)
  })

  it('takes the mod\'s roll as the truth, by name and year', () => {
    const s = seedRecordsFromHistory({
      teams: [{ id: 't1', abbreviation: 'TST', name: 'Test City Testers' }],
      currentYear: 2026,
      activeNames: new Set(['Still Playing']),
      history: {
        clubRecords: [
          { club: 'Test City Testers', type: 'Most career points', year: 1999, value: 1500, player: 'Old Member' },
          { club: 'Test City Testers', type: 'Most career points', year: 2005, value: 1400, player: 'Not Inducted' },
          { club: 'Test City Testers', type: 'Most career points', year: 2025, value: 1300, player: 'Still Playing' },
        ],
        competitionHistory: [],
        hallOfFame: [
          { name: 'Old Member', year: 2004, category: 'player', position: 'C' },
          { name: 'Nobody In The Book', year: 1950, category: 'builder' },
        ],
      },
    })
    expect(s.hall!.members.map((m) => [m.name, m.classYear, m.category])).toEqual([
      ['Old Member', 2004, 'player'], ['Nobody In The Book', 1950, 'builder'],
    ])
    expect(s.retiredLegends.find((l) => l.name === 'Old Member')!.hallOfFame).toBe(true)
    expect(s.retiredLegends.find((l) => l.name === 'Not Inducted')!.hallOfFame).toBe(false)
    expect(s.retiredLegends.some((l) => l.name === 'Still Playing')).toBe(false)
    // The record book's men are settled by the roll, not by this save's committee.
    expect(hallBallot(s, 2027, SEED)).toHaveLength(0)
  })
})

describe('what the man and the GM read', () => {
  it('states where he stands, stage by stage', () => {
    const s = emptyRecords()
    retire(s, 2026, skater('a', 1600))
    expect(hallStatusLine(s, 'a', 2028, SEED)).toBe('Eligible for the Hall in 2030')
    expect(hallStatusLine(s, 'a', 2030, SEED)).toBe('On the Hall ballot for the first time in 2030')
    const { cls } = vote(s, 2030)
    expect(hallStatusLine(s, 'a', 2031, SEED)).toBe('Elected to the Hall in June 2030. Induction on November 11')
    holdHallInduction(s, cls!)
    expect(hallStatusLine(s, 'a', 2031, SEED)).toBe('In the Hall, class of 2030')
    expect(hallStatusLine(s, 'nobody', 2031, SEED)).toBeNull()
  })

  it('tells the GM how long the man played for him, and fills every slot', () => {
    const entry = { id: 'a', name: 'Sam Test', category: 'player' as const, line: '', yearsOnBallot: 0 }
    const vote = hallTieMail({ entry, clubName: 'Test City Testers', seasons: 9, underGm: 4, clubLine: '700 GP, 500 PTS' }, 'vote', 2030, '2030-06-28')
    expect(vote.body).toContain('9 seasons for the Test City Testers, 4 of them with you in the chair')
    expect(vote.body).toContain('June 28')
    const all = hallTieMail({ entry, clubName: 'Test City Testers', seasons: 3, underGm: 3 }, 'induction', 2030, '2030-11-11')
    expect(all.body).toContain('every one of them')
    expect(all.body).toContain('November 11')
    for (const m of [vote, all]) expect(`${m.headline} ${m.body}`).not.toMatch(/[{}]|undefined/)
  })

  it('leaves no slot unfilled in any class size', () => {
    const texts: string[] = []
    for (const n of [1, 2, 4]) {
      const s = emptyRecords()
      retire(s, 2026, ...Array.from({ length: n }, (_, i) => skater(`x${n}${i}`, 1700 + i)))
      const { cls, seeds } = vote(s, 2030)
      texts.push(...seeds.flatMap((x) => [x.headline, x.body]))
      texts.push(...holdHallInduction(s, cls!).flatMap((x) => [x.headline, x.body]))
    }
    const s = emptyRecords()
    retire(s, 2026, skater('edge', 1000, { peakPoints: 85, careerGames: 900 }))
    const none = holdHallVote(s, { voteYear: 2030, voteISO: '2030-06-28', inductionISO: '2030-11-11', builders: [], seed: 3 })
    texts.push(...none.seeds.flatMap((x) => [x.headline, x.body]))
    expect(texts.length).toBeGreaterThan(8)
    for (const t of texts) expect(t).not.toMatch(/[{}]|undefined|NaN|\b1 years\b/)
  })
})
