import { afterEach, describe, expect, it } from 'vitest'
import { asTeamId, type Player, type PlayerId, type Team, type TeamId } from '@domain'
import { askTerms, capUsedFor } from './contracts'
import { setCeiling, setWageIndex } from './economy'
import { seasonSigningsWeek } from './seasonSignings'
import { makePlayer, makeTeam } from './trades.test.fixtures'

afterEach(() => { setWageIndex(1); setCeiling(0) })

const men = (k: string, v: number, forwards = 12): Player[] => [
  ...Array.from({ length: forwards }, (_, i) => makePlayer(`${k}f${i}`, v, { position: 'C', salary: 1_000_000 })),
  ...Array.from({ length: 6 }, (_, i) => makePlayer(`${k}d${i}`, v, { position: 'D', salary: 1_000_000 })),
  ...Array.from({ length: 2 }, (_, i) => makePlayer(`${k}g${i}`, v, { position: 'G', salary: 1_000_000 })),
]
const run = (clubs: Array<[string, Player[]]>, fas: Player[], over: Partial<Parameters<typeof seasonSigningsWeek>[0]> = {}) => {
  const teams = clubs.map(([id, m]) => makeTeam(id, m))
  const w = {
    teams: new Map<TeamId, Team>(teams.map((t) => [t.id, t])),
    players: new Map<PlayerId, Player>([...clubs.flatMap(([, m]) => m), ...fas].map((p) => [p.id, p])),
  }
  const res = seasonSigningsWeek({ ...w, freeAgentIds: fas.map((p) => p.id), userTeamId: asTeamId('user'), year: 2030, seats: 23, most: 6, ...over })
  return { res, ...w }
}
const fa = (id: string, v: number): Player => makePlayer(id, v, { position: 'C', age: 31, salary: 0 })

describe('in-season signings', () => {
  it('a man better than the last regular signs where he helps most, under the cap', () => {
    const { res, teams, players } = run([['good', men('a', 74)], ['thin', men('b', 62)]], [fa('x', 76)])
    expect(res.map((s) => [s.playerId, s.teamId])).toEqual([['x', 'thin']])
    const t = teams.get(asTeamId('thin'))!
    expect(t.roster).toContain('x')
    expect(capUsedFor(t, players)).toBeLessThanOrEqual(t.finances.salaryCap)
  })
  it('no club signs a man who would not play, and a full club signs nobody', () => {
    expect(run([['a', men('a', 74)]], [fa('x', 74)]).res).toEqual([])
    expect(run([['a', men('a', 62, 15)]], [fa('x', 76)]).res).toEqual([])
  })
  it("never signs for the GM's club, and one club signs one man a week", () => {
    expect(run([['user', men('u', 60)]], [fa('x', 76)]).res).toEqual([])
    expect(run([['a', men('a', 60)]], [fa('x', 76), fa('y', 75)]).res).toHaveLength(1)
  })
  it('a rival pays the ask the GM is quoted', () => {
    const p = fa('x', 76)
    const ask = askTerms(p, 2030)
    expect(run([['a', men('a', 60)]], [p]).res[0]).toMatchObject({ salary: ask.salary, years: ask.years })
  })
})
