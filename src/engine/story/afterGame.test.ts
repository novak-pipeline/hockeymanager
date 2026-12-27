import { describe, expect, it } from 'vitest'
import { carrierCard, lapOrder, mvpFacts } from './afterGame'

describe('who has the Cup, and what is said of him', () => {
  it('goes to the men who never won it first, the longest careers before the short ones, and the captain is not in it twice', () => {
    const men = [{ id: 'cap', age: 33, games: 900, cups: 0 }, { id: 'kid', age: 20, games: 60, cups: 0 }, { id: 'won', age: 36, games: 1200, cups: 2 }, { id: 'vet', age: 37, games: 1100, cups: 0 }, { id: 'who', age: 30 }]
    expect(lapOrder(men, 'cap').map((m) => m.id)).toEqual(['vet', 'kid', 'who', 'won'])
  })
  it('claims a first Cup only for a man whose past is known', () => {
    expect(carrierCard({ id: 'a', age: 37, games: 1100, cups: 0 })).toEqual({ id: 'a', kicker: 'His first Cup', facts: [['Age', '37'], ['Career GP', '1,100']] })
    expect(carrierCard({ id: 'b', age: 30, cups: 2 }).kicker).toBe('Cup number 3')
    expect(carrierCard({ id: 'c', age: 30 })).toEqual({ id: 'c', kicker: 'Champion', facts: [['Age', '30']] })
  })
  it('gives a goalie his saves and a skater his points', () => {
    const l = { id: 'x', name: 'X', teamId: 't', gp: 20, goals: 9, assists: 14, saves: 0, shotsAgainst: 0 }
    expect(mvpFacts({ ...l, position: 'C' } as never)).toEqual([['GP', '20'], ['Goals', '9'], ['Points', '23']])
    expect(mvpFacts({ ...l, position: 'G', saves: 540, shotsAgainst: 580 } as never)).toEqual([['GP', '20'], ['Saves', '540'], ['SV%', '.931']])
  })
})
