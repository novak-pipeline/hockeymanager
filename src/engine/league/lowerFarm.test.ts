import { describe, expect, it } from 'vitest'
import type { ScheduledGame, TeamId } from '@domain'
import { FRANCHISES } from '@data/clubs'
import { FEEDER_LEAGUES } from '@data/feederClubs'
import { placeDistance } from '@data/placeCoords'
import { linkLowerClubs, lowerGate, runningHot, spreadSchedule, switchLowerClub, type LinkClub, type LowerFacts } from './lowerFarm'

const id = (s: string): TeamId => s as TeamId
const bigs: LinkClub[] = FRANCHISES.map((c, i) => ({ id: id(`b${i}`), city: c.city }))
const lowers: LinkClub[] = FEEDER_LEAGUES.find((l) => l.name === 'Interstate Hockey League')!.clubs.map((c, i) => ({ id: id(`l${i}`), city: c.split('/')[0]!.trim() }))
const loads = (m: ReadonlyMap<TeamId, TeamId>): number[] => lowers.map((l) => [...m.values()].filter((x) => x === l.id).length)

describe('who is tied to whom', () => {
  it('knows every place in the fictional league', () => {
    for (const c of [...bigs, ...lowers]) expect(placeDistance(c.city, 'Boston'), c.city).not.toBeNull()
  })

  it('gives 32 big clubs one club each, and no lower club fewer than one or more than two', () => {
    const m = linkLowerClubs(bigs, lowers)
    expect(m.size).toBe(32)
    expect(loads(m).filter((n) => n === 1)).toHaveLength(8)
    expect(loads(m).filter((n) => n === 2)).toHaveLength(12)
    expect(linkLowerClubs(bigs, lowers)).toEqual(m)
    const km = bigs.map((b) => placeDistance(b.city, lowers.find((l) => l.id === m.get(b.id))!.city)!).sort((a, b) => a - b)
    expect(km[16]!).toBeLessThan(600)
  })

  it('keeps the pairs a mod gives, and does without the map', () => {
    const far = lowers[lowers.length - 1]!.id
    expect(linkLowerClubs(bigs, lowers, new Map([[bigs[0]!.id, far]])).get(bigs[0]!.id)).toBe(far)
    const m = linkLowerClubs(bigs.map((b) => ({ ...b, city: 'Nowhere' })), lowers)
    expect(m.size).toBe(32)
    expect(Math.min(...loads(m))).toBe(1)
  })

  it('moves one club in a summer and leaves nobody below without a partner', () => {
    const m = linkLowerClubs(bigs, lowers)
    for (const pick of [0, 0.3, 0.99]) {
      const sw = switchLowerClub(bigs, lowers, m, pick)!
      expect(sw.from).not.toBe(sw.to)
      const next = new Map(m).set(sw.big, sw.to)
      expect(Math.min(...loads(next))).toBe(1)
      expect(Math.max(...loads(next))).toBe(2)
    }
  })
})

describe('who may go', () => {
  const f: LowerFacts = {
    name: 'A', age: 21, group: 'F', entryLevel: true, bigDeal: true, bigGames: 0, noMove: false, injured: false, juniorAge: false, unsigned: false,
    farmHealthy: 14, club: 'the Mules', farm: 'the Farm', men: 0, goalies: 0, inSeason: true, gamesLeft: true,
  }
  it('sends a kid on his first deal, whatever he thinks, and asks a veteran', () => {
    expect(lowerGate({ ...f, bigGames: 200 }).ok).toBe(true)
    expect(lowerGate({ ...f, entryLevel: false, bigGames: 200 }).ok).toBe(false)
    expect(lowerGate({ ...f, entryLevel: false, age: 30 }).ok).toBe(false)
    expect(lowerGate({ ...f, entryLevel: false, bigDeal: false, age: 30 }).ok).toBe(true)
  })
  it('stops at the farm\'s minimum, one goalie, a full house and the men who may not go', () => {
    for (const no of [{ farmHealthy: 12 }, { group: 'G' as const, farmHealthy: 3, goalies: 1 }, { men: 5 }, { juniorAge: true }, { unsigned: true }, { injured: true }, { noMove: true }, { inSeason: false }, { gamesLeft: false }])
      expect(lowerGate({ ...f, ...no }).ok, JSON.stringify(no)).toBe(false)
    expect(lowerGate({ ...f, group: 'G', farmHealthy: 3 }).ok).toBe(true)
  })
  it('calls a man hot on real numbers only', () => {
    const g = (p: number, sa = 0, sv = 0): { p: number; sa: number; sv: number } => ({ p, sa, sv })
    expect(runningHot([g(2), g(1), g(1), g(1), g(1)], false)).toBe(true)
    expect(runningHot([g(1), g(1), g(1), g(1), g(1)], false)).toBe(false)
    expect(runningHot([g(4), g(4)], false)).toBe(false)
    expect(runningHot([g(0, 30, 28), g(0, 30, 28), g(0, 30, 28)], true)).toBe(true)
    expect(runningHot([g(0, 30, 27), g(0, 30, 27), g(0, 30, 27)], true)).toBe(false)
  })
})

describe('the calendar', () => {
  const games = (): ScheduledGame[] => Array.from({ length: 20 }, (_, i) => ({ id: `g${i}`, day: i + 1, homeTeamId: id('a'), awayTeamId: id('b'), result: null }) as unknown as ScheduledGame)
  const nights = Array.from({ length: 60 }, (_, i) => i * 3 + 1)
  it('lays every round on a night the big league plays, first to last, and twice changes nothing', () => {
    const g = games()
    expect(spreadSchedule(g, nights)).toBe(true)
    const days = g.map((x) => x.day)
    expect(days.every((d) => nights.includes(d))).toBe(true)
    expect(new Set(days).size).toBe(20)
    expect([days[0], days[19]]).toEqual([1, 178])
    spreadSchedule(g, nights)
    expect(g.map((x) => x.day)).toEqual(days)
  })
  it('leaves a season under way alone', () => {
    const g = games()
    g[0]!.result = {} as never
    expect(spreadSchedule(g, nights)).toBe(false)
    expect(g[19]!.day).toBe(20)
  })
})
