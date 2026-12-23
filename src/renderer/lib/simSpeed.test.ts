/** The sim speed setting survives a bad or half-written value. */
import { describe, expect, it } from 'vitest'
import { PACE_MS, parseSimSpeed } from './simSpeed'

describe('parseSimSpeed', () => {
  it('starts at full speed and stops for offers, injuries and talks, not for games', () => {
    expect(parseSimSpeed(null)).toEqual({ pace: 'full', stops: { offers: true, injuries: true, mail: true, gameDay: false } })
    expect(PACE_MS.full).toBe(0)
  })
  it('keeps what was saved', () => {
    const p = { pace: 'slow', stops: { offers: false, injuries: true, mail: false, gameDay: true } }
    expect(parseSimSpeed(JSON.stringify(p))).toEqual(p)
  })
  it('takes the default for anything it cannot read', () => {
    for (const bad of ['{', 'null', '{"pace":"warp"}']) expect(parseSimSpeed(bad)).toEqual(parseSimSpeed(null))
  })
})
