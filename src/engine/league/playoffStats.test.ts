/**
 * The playoff stat book (playoffStats.ts): one game counted by hand, the
 * game-winner and overtime winner, the goalie of record, and a spring archived
 * when the next one opens.
 */
import { describe, expect, it } from 'vitest'
import type { GameStream } from '@domain'
import {
  PAST_SPRINGS_KEPT,
  emptyPlayoffStatBook,
  openPlayoffSpring,
  playoffGameDecider,
  playoffLinesFor,
  playoffYearsIn,
  recordPlayoffGame,
  type PlayoffGameStat,
} from './playoffStats'

const stat = (over: Partial<PlayoffGameStat> = {}): PlayoffGameStat => ({
  goals: 0, assists: 0, shots: 0, penaltyMinutes: 0, toi: 1000, saves: 0, shotsAgainst: 0, goalsAgainst: 0, plusMinus: 0, ...over,
})
const goal = (period: number, t: number, scorer: string, strength: 'ev' | 'pp' | 'sh' | 'en' = 'ev'): GameStream[number] =>
  ({ type: 'goal', period, t, scorer, assists: [], strength, pos: { x: 0, y: 0 } }) as unknown as GameStream[number]

const roster: Record<string, { team: string; pos: string }> = {
  h1: { team: 'H', pos: 'C' }, h2: { team: 'H', pos: 'D' }, hg: { team: 'H', pos: 'G' },
  a1: { team: 'A', pos: 'W' }, ag: { team: 'A', pos: 'G' }, ag2: { team: 'A', pos: 'G' },
}
const info = (pid: string): { name: string; pos: string; teamId: string | null } | null =>
  roster[pid] ? { name: pid.toUpperCase(), pos: roster[pid]!.pos, teamId: roster[pid]!.team } : null

describe('one playoff game in the book', () => {
  // H wins 3-2 in double overtime: h1 PP goal, a1, a1, h2 SH goal, h1 in 2OT.
  const stream = [goal(1, 300, 'h1', 'pp'), goal(2, 100, 'a1'), goal(2, 900, 'a1'), goal(3, 400, 'h2', 'sh'), goal(5, 120, 'h1')]
  const game = {
    homeTeamId: 'H', awayTeamId: 'A', homeGoals: 3, awayGoals: 2, decidedBy: 'overtime' as const, stream,
    playerStats: new Map<string, PlayoffGameStat>([
      ['h1', stat({ goals: 2, shots: 6, plusMinus: 1, toi: 1500 })],
      ['h2', stat({ goals: 1, assists: 1, penaltyMinutes: 2, plusMinus: 2 })],
      ['hg', stat({ toi: 5000, shotsAgainst: 30, saves: 28, goalsAgainst: 2 })],
      ['a1', stat({ goals: 2, shots: 4, plusMinus: -1 })],
      ['ag', stat({ toi: 4000, shotsAgainst: 25, saves: 22, goalsAgainst: 3 })],
      ['ag2', stat({ toi: 0 })], // dressed, never played
    ]),
  }
  const teamOf = (pid: string): string | null => info(pid)?.teamId ?? null

  it('finds the winner one past the loser total and the period it ended in', () => {
    expect(playoffGameDecider(game, teamOf)).toEqual({ gwgScorerId: 'h1', finalPeriod: 5 })
  })

  it('counts every column', () => {
    const book = emptyPlayoffStatBook(2027)
    recordPlayoffGame(book, game, info)
    const h1 = book.lines.h1!
    expect([h1.gp, h1.g, h1.ppg, h1.gwg, h1.otg, h1.shots, h1.pm, h1.toi]).toEqual([1, 2, 1, 1, 1, 6, 1, 1500])
    const h2 = book.lines.h2!
    expect([h2.g, h2.a, h2.shg, h2.pim, h2.gwg]).toEqual([1, 1, 1, 2, 0])
    expect(book.lines.hg).toMatchObject({ gp: 1, w: 1, l: 0, sa: 30, sv: 28, ga: 2, so: 0 })
    expect(book.lines.ag).toMatchObject({ gp: 1, w: 0, l: 1 })
    expect(book.lines.ag2).toBeUndefined()
  })

  it('a clean-sheet win is a shutout for the goalie of record', () => {
    const book = emptyPlayoffStatBook(2027)
    recordPlayoffGame(book, {
      ...game, homeGoals: 1, awayGoals: 0, decidedBy: 'regulation', stream: [goal(2, 50, 'h1')],
      playerStats: new Map([['h1', stat({ goals: 1 })], ['hg', stat({ toi: 3600, shotsAgainst: 20, saves: 20 })], ['ag', stat({ toi: 3600, shotsAgainst: 15, saves: 14, goalsAgainst: 1 })]]),
    }, info)
    expect(book.lines.hg).toMatchObject({ w: 1, so: 1 })
    expect(book.lines.h1).toMatchObject({ gwg: 1, otg: 0 })
  })
})

describe('springs', () => {
  it('a new spring archives the last one, newest first, and keeps ten', () => {
    const book = emptyPlayoffStatBook(2000)
    for (let y = 2000; y <= 2013; y++) {
      openPlayoffSpring(book, y)
      book.lines[`p${y}`] = { ...emptyLine(`p${y}`), gp: 1 }
    }
    expect(book.year).toBe(2013)
    expect(book.past).toHaveLength(PAST_SPRINGS_KEPT)
    expect(book.past[0]!.year).toBe(2012)
    expect(playoffYearsIn(book).slice(0, 3)).toEqual([2013, 2012, 2011])
    expect(playoffLinesFor(book, 2012)!.map((l) => l.id)).toEqual(['p2012'])
    expect(playoffLinesFor(book, 2001)).toBeNull()
    // Opening the same spring twice changes nothing.
    openPlayoffSpring(book, 2013)
    expect(Object.keys(book.lines)).toEqual(['p2013'])
  })
})

function emptyLine(id: string) {
  return { id, name: id, teamId: 'H', pos: 'C', gp: 0, g: 0, a: 0, pm: 0, pim: 0, ppg: 0, shg: 0, gwg: 0, otg: 0, shots: 0, toi: 0, w: 0, l: 0, sa: 0, sv: 0, ga: 0, so: 0 }
}
