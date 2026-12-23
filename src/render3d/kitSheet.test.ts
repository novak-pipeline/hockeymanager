import { describe, expect, it } from 'vitest'
import { CUT_MAX, CUT_PAD, packCuts, plainSlots, sheetUniforms } from './kitSheet'

const AREAS = [
  { keys: ['numberBack', 'name'], box: [0.453, 0.284, 0.548, 0.39] },
  { keys: ['crestFront'], box: [0.446, 0.6, 0.553, 0.712] },
  { keys: ['numberLeft'], box: [0.656, 0.485, 0.691, 0.528] },
  { keys: ['numberRight'], box: [0.309, 0.485, 0.344, 0.528] },
  { keys: ['crestLeft'], box: [0.575, 0.486, 0.612, 0.519] },
  { keys: ['crestRight'], box: [0.387, 0.486, 0.425, 0.519] },
] as unknown as Parameters<typeof packCuts>[0]

describe('sharp uniform cut-outs', () => {
  const { cuts, scale } = packCuts(AREAS)
  it('keeps every piece of lettering, padded, inside the cell and clear of the others', () => {
    expect(cuts.flatMap((c) => c.keys).sort()).toEqual(AREAS.flatMap((a) => a.keys).sort())
    const r = cuts.map((c) => ({ x0: c.x, y0: c.y, x1: c.x + (c.u1 - c.u0) * scale, y1: c.y + (c.v1 - c.v0) * scale }))
    for (const q of r) { expect(Math.min(q.x0, q.y0)).toBeGreaterThan(0); expect(Math.max(q.x1, q.y1)).toBeLessThan(1) }
    r.forEach((a, i) => r.slice(i + 1).forEach((b) => expect(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0).toBe(true)))
    const back = cuts.find((c) => c.keys.includes('name'))!
    expect(back.u0).toBeCloseTo(0.453 - CUT_PAD, 6)
  })
  it('draws lettering at least as sharp as the shared cloth from a 512 cell', () => {
    expect(scale * 512).toBeGreaterThan(2048)
  })
  it('starts every cell on the old way and parks unused cut-outs off the outfit', () => {
    expect([...plainSlots()].every((v) => v === -1)).toBe(true)
    const u = sheetUniforms(null, plainSlots(), { cuts: cuts.slice(0, 2), scale })
    expect(u.from.value).toHaveLength(CUT_MAX)
    expect(u.from.value[5]!.x).toBeGreaterThan(1)
  })
})
