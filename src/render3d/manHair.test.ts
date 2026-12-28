import { describe, expect, it } from 'vitest'
import { hairFor } from './cup/heads'
import { cutHair, CUTS, HAIR_KINDS, hairCloth, hairBelow, hairGeometry, hairLike, LINE_X, PLAIN_LINE, putLook, type HairUniforms, type LookUniforms } from './manHair'
import { SKIN_TONES } from '../domain/skinTone'
import type { ManFace } from './manFace'
import type * as THREE from 'three'
import { wholeGear, type WholeTex } from './wholeSkater'

const uniforms = (): HairUniforms => hairCloth().userData as unknown as HairUniforms

const gear = (): THREE.Material => wholeGear({ cloth: null, clothN: null, gearD: null, gearN: null, gearR: null, gearM: null } as unknown as WholeTex, 0, 0, 0, ['head'])
it('a look is on the man until the next one comes, and off again when nothing is said', () => {
  const g = gear(), u = g.userData.lookOn as LookUniforms
  putLook(g, { hair: 'blond', cut: 'long', beard: 'moustache' })
  expect(u.uLookBeard.value.z).toBeGreaterThan(0.9); expect(u.uLookBeard.value.x).toBe(0); expect(u.uLookNape.value).toBeGreaterThan(1)
  expect(g.userData.look).toEqual({ hair: 'blond', cut: 'long', beard: 'moustache' })
  putLook(g, undefined)
  expect(u.uLookBeard.value.toArray()).toEqual([0, 0, 0, 1]); expect(u.uLookNape.value).toBe(0); expect(g.userData.look).toBeNull()
  expect(() => putLook(undefined, { hair: 'red' })).not.toThrow()
})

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
    expect(u.uLine.value).toEqual(line); expect(u.uCurl.value.x).toBe(1); expect(u.uBentFrom.value).toBe(12); expect(u.uBeard.value.toArray()).toEqual([0, 0, 0, 1])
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

  it('under a helmet draws the hair below the rim and the whole beard, and nothing else', () => {
    // three faces of skin: the crown, the nape, a cheek that is under the rim's height for hair but has a beard
    const pos = new Float32Array([0, 6.1, 0, 0.1, 6, 0, 0, 6, 0.05, 0, 5.6, -0.1, 0.1, 5.5, -0.1, 0, 5.5, -0.1, 0.1, 5.81, 0.2, 0.1, 5.8, 0.2, 0.12, 5.8, 0.2])
    const s = { pos, nor: new Float32Array(27).fill(0.577), bone: new Uint16Array(36), weight: new Float32Array(36), tris: new Uint32Array([0, 1, 2, 3, 4, 5, 6, 7, 8]), from: new Uint32Array(9) }
    const g = hairGeometry(s), cut = hairBelow(g, 5.72), at = g.getAttribute('position'), shell = g.getAttribute('shell')
    const drawn = new Set(cut.index!.array), hair = [...drawn].filter((v) => shell.getY(v) < 0.5), beard = (q: typeof g): number => q.index!.array.filter((v) => shell.getY(v) > 0.5).length
    expect(hair.length).toBeGreaterThan(0)
    expect(Math.max(...hair.map((v) => at.getY(v)))).toBeLessThanOrEqual(5.72)
    expect(beard(g)).toBeGreaterThan(0)
    expect(beard(cut)).toBe(beard(g))
    expect(cut.index!.count).toBeLessThan(g.index!.count)
    expect(cut.getAttribute('position')).toBe(at)
  })

  it('never draws the line so high that the round of the skull hides the hair behind it', () => {
    const u = uniforms()
    hairLike(u, { tone: 2, skin: [0.5, 0.4, 0.3], iris: [0.1, 0.1, 0.1], hair: { colour: [0.1, 0.1, 0.1], long: 0.7, back: 0.8, kind: 'short', line: Array<number>(9).fill(6.12) }, shape: null, picture: null } as never, 0)
    expect(u.uLine.value).toHaveLength(9)
    expect(Math.max(...u.uLine.value)).toBeLessThan(6.1)
  })
})
