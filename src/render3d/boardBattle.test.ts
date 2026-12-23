import { describe, expect, it } from 'vitest'
import type { GameStream } from '@domain'
import { extractWallTies, wallPair, type WallMan } from './boardBattle'

const man = (id: string, home: boolean, x: number, z: number): WallMan => ({ id, home, x, z })
// (the side boards are at z = 42.5)
const battle = (durationS: number): GameStream => [{ t: 10, period: 1, type: 'battle', kind: 'boards', pos: { x: 0, y: 0.95 }, players: ['h', 'a'], winner: null, durationS }] as unknown as GameStream

describe('board battles', () => {
  it('pins the man on the wall and puts the other on his back', () => {
    const p = wallPair([man('h', true, 0, 40.8), man('a', false, 0.5, 38)])!
    expect([p.f.id, p.d.id]).toEqual(['h', 'a'])
  })
  it('leaves team-mates, open ice and men apart alone', () => {
    expect(wallPair([man('h', true, 0, 41), man('g', true, 1, 39)])).toBeNull()
    expect(wallPair([man('h', true, 0, 10), man('a', false, 1, 11)])).toBeNull()
    expect(wallPair([man('h', true, 0, 41), man('a', false, 6, 41)])).toBeNull()
  })
  it('keeps the same man pinned when the two shuffle, and lets go when they part', () => {
    const t1 = 10
    const ties = extractWallTies(battle(3), (t) => {
      const u = t - (t1 - 3)
      if (u > 2) return [man('h', true, (u - 2) * 9, 41), man('a', false, 0, 38.5)]
      return [man('h', true, 0, u < 1 ? 41 : 39.6), man('a', false, 0.8, u < 1 ? 38.5 : 40.4)]
    })
    expect(ties.length).toBe(1)
    expect([ties[0]!.f, ties[0]!.d]).toEqual(['h', 'a'])
    expect(ties[0]!.t1 - ties[0]!.t0).toBeGreaterThan(1.8)
    expect(ties[0]!.t1).toBeLessThan(t1 - 0.3)
  })
  it('does not call a bump in passing a battle', () => {
    expect(extractWallTies(battle(2), (t) => [man('h', true, (t - 8) * 20, 41), man('a', false, 0, 38.5)])).toEqual([])
  })
})
