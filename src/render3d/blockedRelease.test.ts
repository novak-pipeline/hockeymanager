import { describe, expect, it } from 'vitest'
import { blockedReleases } from './blockedRelease'
import type { GameStream } from '../domain/events'

const frame = (t: number, px: number, mx: number, carrier: string | null): unknown => ({
  type: 'frame', t, playT: t, period: 1, puck: { x: px / 100, y: 0 }, puckCarrier: carrier,
  home: [{ player: 'a', pos: { x: mx / 100, y: 0 } }], away: [], homeGoalie: { player: 'g', pos: { x: 0, y: 0 } }, awayGoalie: { player: 'h', pos: { x: 0, y: 0 } }
})
const block = (t: number, x: number): unknown => ({ type: 'blockedShot', t, playT: t, period: 1, shooter: 'a', blocker: 'b', pos: { x: x / 100, y: 0 } })
const of = (s: unknown[]): { t: number; x: number; y: number } | undefined => blockedReleases(s as GameStream).get(s[s.length - 1])

describe('the release of a blocked shot', () => {
  it('goes back along the flight to the shooter', () => {
    // carried at 10, let go at 10.1 at 100 ft/s, 15 ft out at 10.25, blocked 30 ft out at 10.4
    const r = of([frame(9.75, 3, 0, 'a'), frame(10, 3, 0, 'a'), frame(10.25, 18, 0, null), block(10.4, 33)])!
    expect(r.t).toBeCloseTo(10.1, 1)
    expect(r.x * 100).toBeCloseTo(3, 1)
  })
  it('carries the puck on with him until then', () => {
    const r = of([frame(10, 3, 0, 'a'), frame(10.25, 18, 5, null), block(10.4, 33)])!
    expect(r.x * 100).toBeGreaterThan(3.5)
    expect(r.t).toBeLessThan(10.25)
  })
  it('finds a one-timer he never carried, and leaves out one it cannot see', () => {
    expect(of([frame(10, 4, 0, null), frame(10.25, 24, 0, null), block(10.35, 34)])!.t).toBeLessThan(10.2)
    expect(of([frame(10, 60, 0, null), block(10.35, 34)])).toBeUndefined()
  })
})
