import { describe, expect, it } from 'vitest'
import { hairFor } from './cup/heads'
import { cutHair, CUTS, HAIR_KINDS, hairCloth, hairGeometry, hairLike, LINE_X, PLAIN_LINE, type HairUniforms } from './manHair'
import { SKIN_TONES } from '../domain/skinTone'
import type { ManFace } from './manFace'

const uniforms = (): HairUniforms => hairCloth().userData as unknown as HairUniforms

describe('hair of his own', () => {
  it('has every cut and gives men without a portrait more than one of them', () => {
    const seen = (tone: number): Set<string> => new Set(Array.from({ length: 300 }, (_, i) => hairFor(`p${i}`, SKIN_TONES[tone]!).kind))
    expect([...seen(1)].sort()).toEqual([...HAIR_KINDS].sort())
    expect([...seen(7)].sort()).toEqual(['buzz', 'curly', 'shaved'])
    expect(CUTS.long.lie[1]).toBeGreaterThan(CUTS.short.lie[1] * 5)
  })
  it('takes colour, cut and hairline from his portrait, and an old file without a cut still gets one', () => {
    const u = uniforms(), line = LINE_X.map(() => 6.05), face = (hair: ManFace['hair']): ManFace => ({ skin: [1, 1, 1], iris: [0, 0, 0], hair, shape: null, picture: null }) as unknown as ManFace
    hairLike(u, face({ colour: [0.1, 0.05, 0.02], long: 1, back: 0, kind: 'curly', line }), 12)
    expect(u.uLine.value).toEqual(line); expect(u.uCurl.value.x).toBe(1); expect(u.uBentFrom.value).toBe(12); expect(u.uBeard.value).toBe(0)
    hairLike(u, face({ colour: [0.1, 0.05, 0.02], long: 0.15, back: 0 }), 0)
    expect(u.uLine.value).toEqual([...PLAIN_LINE]); expect(u.uCut.value.x).toBe(CUTS.buzz.top)
    cutHair(u, 'shaved'); expect(u.uCurl.value.y).toBe(0)
  })
  it('lays its layers over the scalp only, and knows which corners each point lies between', () => {
    const s = { pos: new Float32Array([0, 6.1, 0, 0.1, 6, 0, 0, 6, 0.1, 0, 5, 0, 0.1, 5, 0, 0, 5, 0.1]), nor: new Float32Array(18).fill(0.577), bone: new Uint16Array(24), weight: new Float32Array(24), tris: new Uint32Array([0, 1, 2, 3, 4, 5]), from: new Uint32Array([7, 8, 9, 10, 11, 12]) }
    const g = hairGeometry(s), c = g.getAttribute('corners')
    expect(g.getAttribute('position').count).toBe(6 * 16)
    expect(g.index!.count).toBe(12 * 16)
    for (let i = 0; i < c.count; i++) { expect(c.getX(i)).toBeGreaterThan(6); expect(c.getY(i)).toBeLessThan(10) }
  })

  it('never draws the line so high that the round of the skull hides the hair behind it', () => {
    const u = uniforms()
    hairLike(u, { tone: 2, skin: [0.5, 0.4, 0.3], iris: [0.1, 0.1, 0.1], hair: { colour: [0.1, 0.1, 0.1], long: 0.7, back: 0.8, kind: 'short', line: Array<number>(9).fill(6.12) }, shape: null, picture: null } as never, 0)
    expect(u.uLine.value).toHaveLength(9)
    expect(Math.max(...u.uLine.value)).toBeLessThan(6.1)
  })
})
