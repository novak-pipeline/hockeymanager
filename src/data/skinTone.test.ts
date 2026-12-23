import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { resolveSkinTone } from '../domain/skinTone'
import { generateLeague } from './generate'

// Re-pinned 2026-12-20 when the default league became 32 clubs / 82 games with
// club identities and NHL-calibrated talent spread; it still guards that skin
// tones are resolved at read time and never written into the generated league.
// Re-pinned again 2026-12-20: Pittsburgh's crest became a banner (the triangle echoed a real mark).
// Re-pinned 2026-12-21: twelve clubs and eleven affiliates renamed (docs/CLUB-NAMES.md), Calgary and LA colours exact.
// Re-pinned 2026-12-21 again: sweater patterns per club, farm clubs with their own identity (all else in the league identical).
// Re-pinned 2026-12-21: the ceiling is the real $95.5M. Generated at the old $88M the league still gives the previous hash.
// Re-pinned 2026-12-22: believable personality spread (personalityRoll.ts). With the old flat 1-20 rolls the league still gives the previous hash.
it('keeps the pre-palette seeded league byte identical, including map entries', () => {
  const data = generateLeague({ seed: 137 })
  const json = JSON.stringify(data, (_, v) => v instanceof Map || v instanceof Set ? [...v] : v)
  expect(createHash('sha256').update(json).digest('hex')).toBe('ca70fc8f29b1119af171d5c66224cf50bec188cf8851472fa7c450b273d51806')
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
