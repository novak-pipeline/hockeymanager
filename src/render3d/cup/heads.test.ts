import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { SKIN_TONES } from '../../domain/skinTone'
import { BEARD_CUTS, HAIR_HEX } from '../manHair'
import { hairFor, hairOf, smiling } from './heads'

describe('heads after the last horn', () => {
  it('a smile lifts the corners of the mouth and leaves the rest of the head alone', () => {
    for (const x of [-0.105, 0.105]) { const p = smiling(new Vector3(x, 5.57, 0.27), 1); expect(p.y).toBeGreaterThan(5.585); expect(Math.abs(p.x)).toBeGreaterThan(0.105) }
    for (const at of [[0, 6.1, 0.2], [0.25, 5.7, -0.05], [0, 5.2, 0.1], [0, 5.9, 0.31]] as const) expect(smiling(new Vector3(...at), 2).toArray()).toEqual([...at])
  })
  it('a wide one opens it, the jaw further than the lip', () => {
    const up = smiling(new Vector3(0, 5.576, 0.32), 2).y - 5.576, down = 5.56 - smiling(new Vector3(0, 5.56, 0.32), 2).y
    expect(up).toBeGreaterThan(0.005); expect(down).toBeGreaterThan(0.025)
  })
  it('a man has the same hair every time, and dark skin has dark hair', () => {
    expect(hairFor('p7', SKIN_TONES[1])).toEqual(hairFor('p7', SKIN_TONES[1]))
    for (let i = 0; i < 40; i++) expect(hairFor(`p${i}`, SKIN_TONES[7]).colour).toBe(0x1b120c)
    expect(new Set(Array.from({ length: 40 }, (_, i) => hairFor(`p${i}`, SKIN_TONES[1]).colour)).size).toBeGreaterThan(4)
  })
  it('a real man has the hair and beard his mod says; what it does not say stays his id\'s', () => {
    const plain = hairOf('p7', SKIN_TONES[1]), said = hairOf('p7', SKIN_TONES[1], { hair: 'red', beard: 'goatee' })
    expect(said.colour).toBe(HAIR_HEX.red); expect(said.beard).toEqual(BEARD_CUTS.goatee); expect(said.kind).toBe(plain.kind)
    expect(hairOf('p7', SKIN_TONES[1], { cut: 'shaved' })).toEqual({ ...plain, kind: 'shaved' })
    expect(plain).toMatchObject({ colour: hairFor('p7', SKIN_TONES[1]).colour, shade: 1 })
  })
})
