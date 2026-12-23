import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { MoraleMemoryKind, Player } from '@domain'
import { rememberMorale } from './moraleMemory'
import { MAX_ROOM_PULL, ROOM_PATIENCE, roomPull, soreMen, tickRoomTrust } from './roomTrust'

const club = (): Player[] => {
  const d = generateLeague({ seed: 5 })
  const men = d.teams.get(d.league.teams[0]!)!.roster.map((id) => d.players.get(id)!)
  for (const p of men) { p.morale = 60; delete p.moraleMemory }
  return men
}
const hurt = (men: Player[], n: number, kind: MoraleMemoryKind): void => {
  for (const p of men.slice(0, n)) rememberMorale(p, { kind, year: 2026, day: 10, date: '2026-10-20', note: () => 'x' })
}

describe('room trust', () => {
  it('leaves a normal season alone: a few sore men cost the others nothing', () => {
    const men = club()
    hurt(men, ROOM_PATIENCE, 'brokenPromise')
    expect(tickRoomTrust(men)).toBe(0)
    expect(men.every((p) => p.morale === 60)).toBe(true)
  })
  it('counts how you handled men, never a trade, a new coach or a captain named', () => {
    for (const kind of ['friendTraded', 'coachGone', 'systemClash', 'passedOver'] as const) {
      const men = club()
      hurt(men, men.length, kind)
      hurt(men, men.length, kind)
      expect(soreMen(men)).toHaveLength(0)
    }
  })
  it('spreads to men with no complaint when many are sore, and stays within its limit', () => {
    const men = club()
    hurt(men, 9, 'brokenPromise')
    expect(roomPull(men)).toBeGreaterThan(4)
    for (let d = 0; d < 20; d++) tickRoomTrust(men)
    expect(men.at(-1)!.morale).toBeLessThan(58)
    hurt(men, men.length, 'brokenPromise')
    expect(roomPull(men)).toBe(MAX_ROOM_PULL)
    for (let d = 0; d < 400; d++) tickRoomTrust(men)
    expect(Math.min(...men.map((p) => p.morale))).toBeGreaterThanOrEqual(40)
  })
  it('never lifts a man who is already lower than its floor', () => {
    const men = club()
    hurt(men, men.length, 'brokenPromise')
    men[0]!.morale = 22
    tickRoomTrust(men)
    expect(men[0]!.morale).toBe(22)
  })
})
