import { describe, expect, it } from 'vitest'
import type { ShoppedPlayerView } from '../../engine/career/views'
import { bigNames } from './DeadlineDayScreen'

describe('the big names above the market', () => {
  const man = (playerId: string, overall: number, value: number, salary = 1): ShoppedPlayerView => ({ playerId, overall, value, salary }) as ShoppedPlayerView
  it('are the best players, not the best trade chips, and the list is left as it was', () => {
    const rows = [man('kid', 60, 90), man('star', 88, 20), man('b', 70, 50), man('c', 70, 40, 9), man('d', 65, 30), man('e', 64, 10), man('f', 50, 5)]
    expect(bigNames(rows).map((p) => p.playerId)).toEqual(['star', 'c', 'b', 'd', 'e', 'kid'])
    expect(rows[0]!.playerId).toBe('kid')
  })
})
