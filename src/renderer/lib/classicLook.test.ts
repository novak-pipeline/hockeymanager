import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLASSIC_DEFAULTS, classicTonight, readClassic, writeClassic } from './classicLook'

const kept = new Map<string, string>()
beforeEach(() => { kept.clear(); vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }) })
afterEach(() => vi.unstubAllGlobals())

describe('the old broadcast of a night', () => {
  it('is off for a career that never asked, whatever year it is in', () => {
    expect(classicTonight({})).toBeNull()
  })
  it('comes on by itself for a database that asks, and follows the years', () => {
    expect(classicTonight({ era: { wish: 'film', year: 2030 } })?.era).toBe('film')
    const at = (year: number) => classicTonight({ era: { wish: 'byYear', year } })?.era ?? null
    expect([1955, 1966, 1967, 1979, 1980, 1997, 1998].map(at)).toEqual(['film', 'film', 'earlyColour', 'earlyColour', 'videotape', 'videotape', null])
  })
  it('the player has the last word, both ways', () => {
    writeClassic({ era: 'off' })
    expect(classicTonight({ era: { wish: 'film', year: 1955 } })).toBeNull()
    writeClassic({ era: 'videotape', strength: 0.35, gear: false })
    expect(classicTonight({})).toEqual({ era: 'videotape', strength: 0.35, gear: false, narrow: true })
  })
  it('a setting that is not one falls back to the usual', () => {
    kept.set('hockeyMatchClassic', '{"era":"sepia","strength":7,"gear":"yes"}')
    expect(readClassic()).toEqual(CLASSIC_DEFAULTS)
    kept.set('hockeyMatchClassic', 'nonsense')
    expect(readClassic()).toEqual(CLASSIC_DEFAULTS)
  })
})
