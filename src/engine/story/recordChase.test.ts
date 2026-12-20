import { describe, expect, it } from 'vitest'
import {
  buildClubChaseBook,
  buildLeagueRookieBook,
  chaseStage,
  emptyStreakBook,
  fileStreak,
  stagesThrough,
  streakRecord,
  type BookLine,
  type ChaseTarget,
} from './recordChase'
import { RECORD_CHASE_POOL } from './recordChaseWords'
import { isEligible, renderTemplate } from './contentEngine'

const goals = (value: number, year = 1990): ChaseTarget => ({ scope: 'club', stat: 'goals', mark: { value, holder: 'Old Timer', year } })
const subj = (value: number, gp: number, position = 'C') => ({ playerId: 'p1', name: 'Kid Rocket', position, teamId: 't1', gp, value })
const at = (teamGp: number) => ({ teamGp, totalGames: 82 })

describe('chaseStage', () => {
  it('trusts no pace before 40% of the schedule or 30 games of his own', () => {
    // 30 goals in 30 games projects to 82: miles past 50, but too early.
    expect(chaseStage(goals(50), subj(30, 30), at(30))).toBeNull()
    expect(chaseStage(goals(50), subj(30, 29), at(34))).toBeNull()
    expect(chaseStage(goals(50), subj(30, 30), at(34))).toBe('pace')
  })

  it('needs the pace to clear the mark by 3% and two goals', () => {
    // 25 in 41 → 50 exactly: level is not a chase.
    expect(chaseStage(goals(50), subj(25, 41), at(41))).toBeNull()
    // 27 in 41 → 54: a chase.
    expect(chaseStage(goals(50), subj(27, 41), at(41))).toBe('pace')
  })

  it('closing in, tied, broken', () => {
    expect(chaseStage(goals(50), subj(47, 70), at(70))).toBe('closing')
    expect(chaseStage(goals(50), subj(50, 75), at(75))).toBe('tied')
    expect(chaseStage(goals(50), subj(51, 76), at(76))).toBe('broken')
    // Within reach but on a pace that never gets there: no story.
    expect(chaseStage(goals(50), subj(47, 81), at(81))).toBeNull()
    expect(chaseStage(goals(60), subj(48, 79), at(79))).toBeNull()
  })

  it('a career mark has no pace, only the last stretch', () => {
    const t: ChaseTarget = { scope: 'franchise', stat: 'points', mark: { value: 900, holder: 'Legend' } }
    expect(chaseStage(t, subj(870, 50), at(50))).toBeNull()
    expect(chaseStage(t, subj(885, 50), at(50))).toBe('closing')
    expect(chaseStage(t, subj(900, 50), at(50))).toBe('tied')
    expect(chaseStage(t, subj(901, 50), at(50))).toBe('broken')
  })

  it('a streak book needs a real mark', () => {
    const t = (value: number): ChaseTarget => ({ scope: 'streak', stat: 'pointStreak', mark: { value, holder: 'X', year: 2026 }, since: 2026 })
    expect(chaseStage(t(6), subj(6, 40), at(40))).toBeNull()
    expect(chaseStage(t(12), subj(10, 40), at(40))).toBe('closing')
    expect(chaseStage(t(12), subj(13, 40), at(40))).toBe('broken')
  })

  it('a break marks every lower stage told', () => {
    expect(stagesThrough('broken')).toEqual(['pace', 'closing', 'tied', 'broken'])
    expect(stagesThrough('closing')).toEqual(['pace', 'closing'])
  })
})

const line = (over: Partial<BookLine>): BookLine => ({
  playerId: 'p', name: 'P', position: 'C', year: 2026, gp: 82, goals: 0, assists: 0, wins: 0, shutouts: 0, pim: 0, rookie: false, ...over,
})

describe('club chase book', () => {
  it('the imported franchise mark beats a smaller live line', () => {
    const book = buildClubChaseBook({
      lines: [line({ playerId: 'a', name: 'Live Guy', goals: 41 })],
      imported: [{ type: 'Most goals in a season', year: 1992, value: 76, player: 'Teemu Selanne' }],
      simSeasons: 1,
    })
    const g = book.season.find((t) => t.stat === 'goals')!
    expect(g.mark).toMatchObject({ value: 76, holder: 'Teemu Selanne', year: 1992 })
  })

  it('without an imported mark, a club needs three seasons of its own before it has a record', () => {
    const lines = [line({ playerId: 'a', name: 'A', goals: 30, pim: 140 })]
    expect(buildClubChaseBook({ lines, imported: [], simSeasons: 2 }).season).toHaveLength(0)
    const book = buildClubChaseBook({ lines, imported: [], simSeasons: 3 })
    expect(book.season.map((t) => t.stat).sort()).toEqual(['goals', 'pim', 'points'])
  })

  it('career marks are totals per man at the club', () => {
    const book = buildClubChaseBook({
      lines: [line({ playerId: 'a', name: 'A', goals: 30, year: 2026 }), line({ playerId: 'a', name: 'A', goals: 25, year: 2027 }), line({ playerId: 'b', name: 'B', goals: 50 })],
      imported: [],
      simSeasons: 3,
    })
    expect(book.career.find((t) => t.stat === 'goals')!.mark).toMatchObject({ value: 55, holder: 'A' })
  })

  it('goalie stats never come from skaters', () => {
    const book = buildClubChaseBook({ lines: [line({ position: 'C', wins: 40 })], imported: [], simSeasons: 3 })
    expect(book.season.find((t) => t.stat === 'wins')).toBeUndefined()
  })

  it('league rookie book: the best club rookie mark in the league', () => {
    const book = buildLeagueRookieBook({
      lines: [],
      imported: [
        { type: 'Most rookie goals in a season', year: 1992, value: 76, player: 'Teemu Selanne' },
        { type: 'Most rookie goals in a season', year: 2005, value: 52, player: 'Alex Ovechkin' },
      ],
      simSeasons: 0,
    })
    expect(book.find((t) => t.stat === 'goals')!.mark.value).toBe(76)
  })
})

describe('streak book', () => {
  it('files runs of five or more, longest first, and holds a record only with three', () => {
    const b = emptyStreakBook(2026)
    const run = (value: number, id: string) => ({ value, id, name: id, teamId: 't', teamAbbr: 'T', year: 2026 })
    fileStreak(b, 'points', run(4, 'short'))
    fileStreak(b, 'points', run(9, 'a'))
    fileStreak(b, 'points', run(12, 'b'))
    expect(b.points).toHaveLength(2)
    expect(streakRecord(b, 'points')).toBeNull()
    fileStreak(b, 'points', run(7, 'c'))
    expect(streakRecord(b, 'points')!.value).toBe(12)
  })
})

describe('chase words', () => {
  const stages = ['pace', 'closing', 'tied', 'broken'] as const
  const kinds: Array<[string, readonly string[]]> = [
    ['season', stages], ['career', ['closing', 'tied', 'broken']], ['rookie', stages], ['streak', ['closing', 'tied', 'broken']],
  ]
  const slots: Record<string, string> = {
    name: 'Kid Rocket', surname: 'Rocket', club: 'Florida Panthers', n: '51', nStat: '51 goals', stat: 'goals', statOne: 'goal',
    proj: '58', projStat: '58 goals', rec: '50', recStat: '50 goals', holder: 'Old Timer',
    holderLine: "Old Timer's 50 in 1990–91", HolderLine: "Old Timer's 50 in 1990–91",
    book: 'the Florida Panthers record for goals in a season', Book: 'The Florida Panthers record for goals in a season',
    gp: '70', left: '12', leftGames: '12 games', gapStat: 'two goals', since: '2026–27',
  }

  it('every stage of every kind has at least two lines, and every line fills', () => {
    for (const [kind, ss] of kinds) {
      for (const stage of ss) {
        for (const final of [false, true]) {
          const ctx = { stage, kind, final }
          const elig = RECORD_CHASE_POOL.filter((v) => isEligible(v, ctx))
          expect(elig.length, `${kind}/${stage}/${final}`).toBeGreaterThanOrEqual(2)
          for (const v of elig) {
            const out = renderTemplate(v.text, slots) + ' ' + renderTemplate(v.text2 ?? '', slots)
            expect(out, v.id).not.toMatch(/\{|\}|undefined|NaN/)
          }
        }
      }
    }
  })

  it('no AI tells', () => {
    const banned = /\b(?:delve|testament|tapestry|realm|showcas\w*|underscor\w*|pivotal|crucial|notably|moreover|truly|quietly)\b|not just|it's worth noting/i
    for (const v of RECORD_CHASE_POOL) expect(`${v.text} ${v.text2 ?? ''}`, v.id).not.toMatch(banned)
  })

  it('ids are unique', () => {
    const ids = RECORD_CHASE_POOL.map((v) => v.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})
