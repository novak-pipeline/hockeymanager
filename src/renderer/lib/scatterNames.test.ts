import { describe, expect, it } from 'vitest'
import { placeScatterNames, type ScatterBox, type ScatterDot } from './scatterNames'

const plot = { left: 48, right: 900, top: 24, bottom: 390 }
const hit = (a: ScatterBox, b: ScatterBox): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

describe('placeScatterNames', () => {
  it('never lets two names, or a name and another dot, touch', () => {
    // A crowded corner: 40 dots in a patch that cannot hold 40 names.
    const dots: ScatterDot[] = Array.from({ length: 40 }, (_, i) => ({
      id: `p${i}`, x: 60 + ((i * 37) % 180), y: 300 + ((i * 23) % 80), r: 5.5, text: `Surname${i}`, weight: i,
    }))
    const names = placeScatterNames(dots, plot)
    expect(names.size).toBeGreaterThan(3)
    const placed = [...names.entries()]
    for (const [id, n] of placed) {
      for (const [other, m] of placed) if (other !== id) expect(hit(n.box, m.box)).toBe(false)
      for (const d of dots) if (d.id !== id) expect(hit(n.box, { x: d.x - d.r, y: d.y - d.r, w: d.r * 2, h: d.r * 2 })).toBe(false)
    }
  })

  it('names the biggest player first when two want the same spot', () => {
    const names = placeScatterNames([
      { id: 'small', x: 890, y: 30, r: 5.5, text: 'Verylongsurnameindeed', weight: 1 },
      { id: 'star', x: 880, y: 34, r: 5.5, text: 'Star', weight: 9 },
    ], plot)
    expect(names.has('star')).toBe(true)
  })
})
