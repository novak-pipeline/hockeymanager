import { describe, expect, it } from 'vitest'
import type { GameStream } from '@domain'
import { bentAt, extractInjuries, fallOf, injuryAt } from './injuryScene'

const s = [
  { type: 'hit', period: 1, t: 10, playT: 10, by: 'a', on: 'h', pos: { x: 0, y: 0 }, push: { x: 0, y: 1 } },
  { type: 'injury', period: 1, t: 10, playT: 10, player: 'h', team: 'T', pos: { x: 0, y: 0 }, cause: 'hit', severity: 'serious', byPlayer: 'a', helpers: ['h2', 'h3'], whistleS: 2, riseS: 8, goS: 10, offS: 25 },
  { type: 'faceoff', period: 1, t: 12, playT: 44, pos: { x: 0, y: 0 } },
] as unknown as GameStream

describe('a man hurt, drawn', () => {
  it('reads the scene and the push that put him down', () => {
    const [i] = extractInjuries(s)
    expect(i).toMatchObject({ id: 'h', t0: 10, rise: 18, go: 20, off: 35, push: { x: 0, z: 1 } })
    expect(injuryAt([i!], 9)).toBeNull()
    expect(injuryAt([i!], 30)).toBe(i)
    expect(injuryAt([i!], 36)).toBeNull()
  })
  it('down flat, then bent over until he is off', () => {
    const i = extractInjuries(s)[0]!
    expect(bentAt(i, 15)).toBe(0)
    expect(bentAt(i, 30)).toBe(1)
  })
  it('falls the way he was hit, or onto his knees when nobody hit him', () => {
    const i = extractInjuries(s)[0]!
    expect(fallOf(i, 0).clip).toBe('hit_fall_fwd') // facing +z, pushed +z: from behind
    expect(fallOf(i, Math.PI).clip).toBe('hit_fall')
    expect(fallOf({ ...i, cause: 'nonContact', push: null }, 1).clip).toBe('hit_fall_fwd')
  })
  it('a period that ends with him down keeps him down until the next drop', () => {
    const cut = [{ ...(s[1] as object), riseS: undefined, goS: undefined, offS: undefined }, s[2]] as unknown as GameStream
    expect(extractInjuries(cut)[0]).toMatchObject({ rise: 44, off: 44 })
  })
})
