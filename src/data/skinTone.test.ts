import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { resolveSkinTone } from '../domain/skinTone'
import { generateLeague } from './generate'

it('keeps the pre-palette seeded league byte identical, including map entries', () => {
  const data = generateLeague({ seed: 137 })
  const json = JSON.stringify(data, (_, v) => v instanceof Map || v instanceof Set ? [...v] : v)
  expect(createHash('sha256').update(json).digest('hex')).toBe('bc9b4c191f304a6f4d7dec678281a75d5e87fbf2700a2e5d1299a73db14d7e91')
})

it('keeps explicit swatches and uses a neutral fallback for imports', () => {
  expect(resolveSkinTone('p1', { skinTone: 0, faceId: 'a' })).toBe(0)
  expect(resolveSkinTone('p2', { externalId: 'ext', skinTone: 8 })).toBe(2)
  expect(resolveSkinTone('p3', { faceId: 'b' })).toBe(2)
})

it('varies consecutive generated ids consistently across reloads', () => {
  const tones = Array.from({ length: 10000 }, (_, i) => resolveSkinTone('p' + i))
  expect(new Set(tones).size).toBe(8)
  expect(tones.filter(t => t >= 4).length).toBeCloseTo(700, -2)
  expect(tones).toEqual(tones.map((_, i) => resolveSkinTone('p' + i, { externalId: 'gen-' + i })))
})
