import { readFileSync } from 'node:fs'
/** A man between two of his pictures: which one comes next, how far on he is, and how grey. */
import { describe, expect, it } from 'vitest'
import { between, greyAt, laterHead, shownSkin } from './faceAge'

describe('his face at the age he is', () => {
  it('knows the later picture of a man of 36, and of no other', () => {
    expect(laterHead('dhm-0423@36')).toBe('dhm-0423@55'); expect(laterHead('/x/dhm-0280.a36')).toBe('/x/dhm-0280.a55')
    for (const h of ['dhm-0423@28', 'dhm-0423@55', 'dhm-0136', '/faces/36']) expect(laterHead(h)).toBeNull()
  })
  it('goes from the one to the other, never back and never past', () => {
    expect(between(30)).toBe(0); expect(between(35)).toBe(0); expect(between(55)).toBe(1); expect(between(70)).toBe(1)
    for (let a = 35; a < 55; a++) expect(between(a + 1)).toBeGreaterThan(between(a))
    expect(between(42)).toBeGreaterThan(0.35); expect(between(42)).toBeLessThan(0.6)
  })
  it('greys with the years, one man sooner than another, and never all of it', () => {
    expect(greyAt(34, 1)).toBe(0); expect(greyAt(45, 0.9)).toBeGreaterThan(greyAt(45, 0.1)); expect(greyAt(60, 0.5)).toBeGreaterThan(greyAt(45, 0.5)); expect(greyAt(90, 1)).toBeLessThanOrEqual(0.9)
  })
  it('gives his bare hands the brightness of his face: a darker man has darker hands', () => {
    const light = (h: number): number => (h >> 16) + ((h >> 8) & 255) + (h & 255)
    expect(light(shownSkin([0.67, 0.33, 0.16]))).toBeGreaterThan(light(shownSkin([0.12, 0.06, 0.04])))
  })
  it('the hands of a man with his own face are his skin as it is, not shifted as the coaches\' are', () => {
    // (measured beside his face: 30 to 80 % too little green and blue with the shift, within 7 % without)
    const src = readFileSync('src/render3d/rink3dRenderer.ts', 'utf8')
    expect(src).toContain('rig.onSkin?.(shownSkin(face.skin), true)')
    expect(src).toContain('on(his ? hex : c.setHex(hex).multiply(COACH_HANDS).getHex())')
  })
})
