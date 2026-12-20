import { describe, expect, it } from 'vitest'
import type { Player, PlayerId, Position, Team } from '@domain'
import { asPlayerId, asTeamId } from '@domain'
import { leagueMinSalary } from './contracts'
import { FARM_RATING_BAR, FARM_TARGETS, stockFarms } from './farmDepth'
import { ratedOverall } from '@engine/ratings/composites'

let next = 0
function man(position: Position, overall: number, extra: Partial<Player> = {}): Player {
  const skills = new Proxy({}, { get: () => overall }) // every composite at this level
  return {
    id: asPlayerId(`m${next++}`), name: 'A Vet', age: 28, position, injuryStatus: null,
    ratings: { physical: {} }, composites: skills, contract: { salary: 0, yearsRemaining: 0, expiryYear: 2026, noTradeClause: false, twoWay: true },
    ...extra,
  } as unknown as Player
}
const farm = (id: string, roster: PlayerId[] = []): Team => ({ id: asTeamId(id), roster }) as unknown as Team

function setup(men: Player[]): { players: Map<PlayerId, Player>; pool: PlayerId[] } {
  return { players: new Map(men.map((p) => [p.id, p])), pool: men.map((p) => p.id) }
}

describe('stockFarms', () => {
  it('fills an empty farm to a full lineup and stops there', () => {
    const men = [
      ...Array.from({ length: 20 }, () => man('W', 55)),
      ...Array.from({ length: 10 }, () => man('D', 55)),
      ...Array.from({ length: 4 }, () => man('G', 55)),
    ]
    const { players, pool } = setup(men)
    const team = farm('A')
    const signed = stockFarms({ farms: [team], players, pool, seasonYear: 2030 })
    const count = (pos: (p: Player) => boolean): number => team.roster.filter((id) => pos(players.get(id)!)).length
    expect(signed).toHaveLength(FARM_TARGETS.F + FARM_TARGETS.D + FARM_TARGETS.G)
    expect(count((p) => p.position === 'W')).toBe(FARM_TARGETS.F)
    expect(count((p) => p.position === 'D')).toBe(FARM_TARGETS.D)
    expect(count((p) => p.position === 'G')).toBe(FARM_TARGETS.G)
  })

  it('writes a one-year deal below the NHL minimum, which keeps it off the 50-contract count', () => {
    const v = man('W', 55)
    const { players, pool } = setup([v])
    stockFarms({ farms: [farm('A')], players, pool, seasonYear: 2030 })
    expect(v.contract.yearsRemaining).toBe(1)
    expect(v.contract.salary).toBeLessThan(leagueMinSalary())
    expect(v.contract.entryLevel).toBeFalsy()
  })

  it('leaves alone a farm that is already full', () => {
    const have = Array.from({ length: FARM_TARGETS.F }, () => man('W', 50))
    const v = man('W', 60)
    const { players } = setup([...have, v])
    const team = farm('A', have.map((p) => p.id))
    expect(stockFarms({ farms: [team], players, pool: [v.id], seasonYear: 2030 })).toHaveLength(0)
    expect(v.contract.yearsRemaining).toBe(0)
  })

  it('gives the thinnest farm the next man, so one club cannot sweep the market', () => {
    const have = Array.from({ length: 6 }, () => man('W', 50))
    const free = Array.from({ length: 6 }, (_, i) => man('W', 66 - i))
    const { players } = setup([...have, ...free])
    const rich = farm('A', have.map((p) => p.id))
    const bare = farm('B')
    stockFarms({ farms: [rich, bare], players, pool: free.map((p) => p.id), seasonYear: 2030 })
    expect(bare.roster).toHaveLength(6)
    expect(bare.roster[0]).toBe(free[0]!.id)
    expect(rich.roster).toHaveLength(6)
  })

  it('passes on anyone hurt, retired, or too good for the minors', () => {
    const hurt = man('W', 55, { injuryStatus: { kind: 'lowerBody', gamesRemaining: 5, description: 'x' } } as Partial<Player>)
    const gone = man('W', 55, { retiredYear: 2029 })
    const star = man('W', 90)
    expect(ratedOverall(star)).toBeGreaterThanOrEqual(FARM_RATING_BAR)
    const { players, pool } = setup([hurt, gone, star])
    expect(stockFarms({ farms: [farm('A')], players, pool, seasonYear: 2030 })).toHaveLength(0)
  })

  it('is deterministic', () => {
    const run = (): string[] => {
      next = 500
      const men = Array.from({ length: 30 }, (_, i) => man(i % 3 === 0 ? 'D' : 'W', 50 + (i % 7)))
      const { players, pool } = setup(men)
      return stockFarms({ farms: [farm('A'), farm('B')], players, pool, seasonYear: 2030 }).map((s) => `${s.teamId as string}:${s.playerId as string}`)
    }
    expect(run()).toEqual(run())
  })
})
