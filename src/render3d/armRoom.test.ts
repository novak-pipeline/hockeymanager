import { describe, expect, it } from 'vitest'
import { ARM_ROOM, roomState, stepRoom, type Room } from './armRoom'

const run = (cost: (r: Room) => number, frames: number, st = roomState(0), of: 'pass' | 'take' = 'pass'): Room[] => Array.from({ length: frames }, () => stepRoom(st, cost, 1 / 60, of))

describe('room for the arms', () => {
  it('leaves a pose alone that is clear of him', () => {
    for (const r of run(() => 0, 30)) expect(r).toEqual({ turn: 0, up: 0, top: 0, low: 0, less: 0 })
  })
  it('turns the stick out of him in small steps and stays there', () => {
    const rs = run((r) => Math.max(0, 0.35 - r.turn), 30)
    rs.forEach((r, i) => expect(Math.abs(r.turn - (rs[i - 1]?.turn ?? 0))).toBeLessThanOrEqual(ARM_ROOM.step.turn + 1e-9))
    expect(rs.at(-1)!.turn).toBeGreaterThan(0.3)
    expect(rs.at(-1)!.turn).toBeLessThan(0.45)
  })
  it('goes home when there is nothing left in the way', () => {
    const st = roomState(0)
    run((r) => Math.max(0, 0.35 - r.turn), 30, st)
    expect(Math.abs(run(() => 0, 40, st).at(-1)!.turn)).toBeLessThan(1e-6)
  })
  it('makes less of a move that has no way out, never less than none of it, and more again after', () => {
    const st = roomState(0)
    const rs = run(() => 0.3, 40, st)
    expect(rs.at(-1)!.less).toBe(1)
    expect(run(() => 0, 40, st).at(-1)!.less).toBe(0)
  })
  it('does nothing while the clock stands', () => {
    const st = roomState(0)
    expect(stepRoom(st, (r) => Math.max(0, 0.35 - r.turn), 0, 'pass')).toEqual({ turn: 0, up: 0, top: 0, low: 0, less: 0 })
  })
})
