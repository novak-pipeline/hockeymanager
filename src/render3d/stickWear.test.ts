import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { shaftPixels, tapePixels, wrapSides } from './stickWear'

const mean = (p: Uint8Array): number => { let s = 0; for (let i = 0; i < p.length; i += 4) s += (p[i]! + p[i + 1]! + p[i + 2]!) / 3; return s / (p.length / 4) }

describe('a used stick', () => {
  it('stays its own colour from far off: a black shaft averages near black, a white one near white', () => {
    expect(mean(shaftPixels(0x15171a))).toBeLessThan(55)
    expect(mean(shaftPixels(0xe9e9e6))).toBeGreaterThan(200)
    expect(mean(tapePixels(0xe9e9e6))).toBeGreaterThan(165)
  })
  it('is marked, more by the blade than by the top hand', () => {
    const p = shaftPixels(0x15171a), rows = 1024, w = 128
    const marked = (a: number, b: number): number => { let n = 0; for (let y = Math.floor(a * rows); y < b * rows; y++) for (let x = 0; x < w; x++) if (p[(y * w + x) * 4]! > 70) n++; return n / ((b - a) * rows * w) }
    expect(marked(0, 0.25)).toBeGreaterThan(0.02)
    expect(marked(0, 0.25)).toBeGreaterThan(marked(0.65, 0.9) * 1.5)
  })
  it('lays the four sides once round', () => {
    const uv = wrapSides(new THREE.BoxGeometry(1, 1, 1)).getAttribute('uv')
    const u = Array.from({ length: uv.count }, (_, i) => uv.getX(i))
    expect(new Set(u)).toEqual(new Set([0, 0.25, 0.5, 0.75, 1]))
  })
})
