import { describe, expect, it } from 'vitest'
import { overKit, plainKits } from '@domain/uniform'
import { resolveKit } from '@render2d/clubArt/kit'
import { draftOf, setOf } from '@render2d/clubArt/uniformEdit'
import { helmetFor, kitFromArt } from './palette'

const pal = { primary: 0x1b3a6b, secondary: 0xe0a526 }, own = plainKits()
const worn = (k: Parameters<typeof resolveKit>[0]): number => helmetFor(kitFromArt({ kit: resolveKit(k, pal) } as unknown as Parameters<typeof kitFromArt>[0]))

describe('the helmet over a white sweater', () => {
  it('is white as it has always been, for a club that never chose one', () => {
    expect(worn(own.away)).toBe(0xf4f4f2)
    expect(worn(overKit(own.away, { pants: '#111111' }))).toBe(0xf4f4f2)
  })
  it('is the one chosen for it when somebody did', () => {
    expect(worn(overKit(own.away, { helmet: '#aa2211' }))).toBe(0xaa2211)
    expect(worn(overKit(own.away, { helmet: 'primary' }))).toBe(pal.primary)
  })
  it('a choice that is the same as the kit\'s own is still written to the file', () => {
    const d = draftOf(own)
    expect(setOf(own, d)).toBeNull()
    d.kits.away.spec = { ...d.kits.away.spec, helmet: 'primary', helmetOwn: true }
    expect(setOf(own, d)).toEqual({ away: { helmet: 'primary' } })
  })
})
