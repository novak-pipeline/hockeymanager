import { describe, expect, it } from 'vitest'
import { FRANCHISES } from '@data/clubs'
import { PATTERNS, readUniformSet } from '@domain/uniform'
import { contrast } from './testContrast'
import { DESIGN_IDS, wearDesign } from './jerseyDesigns'
import { bodyShapes, sleeveCloth } from './pattern'
import { crestKeyline, resolveKit, shoulderNumber, type ResolvedKit } from './kit'

const pal = (c: (typeof FRANCHISES)[number]) => ({ primary: c.primary, secondary: c.secondary, tertiary: c.tertiary })
const kitOf = (abbr: string, which: 'home' | 'away' | 'alternate'): ResolvedKit => {
  const c = FRANCHISES.find((f) => f.abbreviation === abbr)!
  return resolveKit(c.identity!.kits[which], pal(c))
}
/** The colour painted at a point of the sweater body (last shape wins), even-odd point in polygon. */
function colourAt(k: ResolvedKit, view: 'front' | 'back', x: number, y: number): number {
  let hex = k.body
  for (const s of bodyShapes(k, view, 75)) {
    let inside = false
    for (let i = 0, j = s.pts.length - 1; i < s.pts.length; j = i++) {
      const [xi, yi] = s.pts[i]!
      const [xj, yj] = s.pts[j]!
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
    }
    if (inside) hex = s.hex
  }
  return hex
}
/** A coarse picture of the front: which grid cells are not body colour, colours left out. */
const layout = (k: ResolvedKit): string => {
  let out = `${k.shoulders.style}/${sleeveCloth(k).check !== undefined ? 'check' : sleeveCloth(k).hex === k.body ? 'plain' : 'contrast'}:${k.sleeve.map((b) => b.width).join(',')}:`
  for (let y = 0.02; y < 1; y += 0.04) for (let x = -0.95; x < 1; x += 0.1) out += colourAt(k, 'front', x, y) === k.body ? '.' : '#'
  return out
}

describe('sweater patterns', () => {
  it('no two of the 32 clubs share a home layout, colours aside', () => {
    const seen = new Map<string, string>()
    for (const c of FRANCHISES) {
      const sig = layout(kitOf(c.abbreviation, 'home'))
      expect(seen.get(sig), c.abbreviation).toBeUndefined()
      seen.set(sig, c.abbreviation)
    }
  })

  it('the clubs in the same colours cut their sweaters differently', () => {
    for (const [a, b] of [['BOS', 'PIT'], ['TOR', 'TBY'], ['NYE', 'NYB'], ['DET', 'NJE'], ['CAL', 'EDM'], ['BUF', 'STL']] as const) {
      const ka = kitOf(a, 'home'), kb = kitOf(b, 'home')
      expect([ka.pattern?.style, ka.hemShape, ka.shoulders.style], `${a}-${b}`).not.toEqual([kb.pattern?.style, kb.hemShape, kb.shoulders.style])
    }
  })

  it('the number on the back reads on whatever cloth is under it, every club, every sweater', () => {
    for (const c of FRANCHISES) for (const which of ['home', 'away', 'alternate'] as const) {
      const k = kitOf(c.abbreviation, which)
      // a pinstripe is far thinner than a digit; the outline keeps the two apart
      if (k.pattern?.style === 'pinstripes') { expect(k.numbers.outline, c.abbreviation).toBeDefined(); continue }
      for (let x = -0.5; x <= 0.5; x += 0.1) for (let y = 0.35; y <= 0.7; y += 0.05) {
        const under = colourAt(k, 'back', x, y)
        const best = Math.max(contrast(k.numbers.fill, under), k.numbers.outline === undefined ? 0 : contrast(k.numbers.outline, under))
        expect(best, `${c.abbreviation} ${which} at ${x.toFixed(1)},${y.toFixed(2)}`).toBeGreaterThan(2)
      }
    }
  })

  it('shoulder numbers read on a yoke, and a dark sweater gets a stitched edge round its crest', () => {
    for (const c of FRANCHISES) for (const which of ['home', 'away'] as const) {
      const k = kitOf(c.abbreviation, which)
      if (k.shoulders.style === 'none') continue
      const n = shoulderNumber(k, true)
      expect(Math.max(contrast(n.fill, k.shoulders.hex!), n.outline === undefined ? 0 : contrast(n.outline, k.shoulders.hex!)), `${c.abbreviation} ${which}`).toBeGreaterThan(2)
    }
    expect(crestKeyline(kitOf('SEA', 'home'))).not.toBeNull()
    expect(crestKeyline(kitOf('BOS', 'away'))).toBeNull()
  })

  const spec = FRANCHISES[0]!.identity!.kits.home, colours = pal(FRANCHISES[0]!)
  it('every pattern leaves the cloth under a number plain, and no two look alike', () => {
    const seen = new Map<string, string>()
    for (const style of PATTERNS) {
      const k = resolveKit({ ...spec, hem: [], sleeve: [], shoulders: { style: 'none' }, pattern: { style, colour: 'secondary', trim: 'white' } }, colours)
      const sig = layout(k)
      expect(seen.get(sig), style).toBeUndefined()
      seen.set(sig, style)
      if (style === 'pinstripes') continue
      for (let x = -0.5; x <= 0.5; x += 0.1) for (let y = 0.35; y <= 0.7; y += 0.05) expect(colourAt(k, 'back', x, y), `${style} at ${x.toFixed(1)},${y.toFixed(2)}`).toBe(k.body)
    }
  })

  it('every design differs from the others on every club, and its file is read back whole', () => {
    for (const c of FRANCHISES) for (const which of ['home', 'away', 'alternate'] as const) {
      const all = DESIGN_IDS.map((d) => wearDesign(d, c.identity!.kits[which], pal(c)))
      expect(new Set(all.map((k) => JSON.stringify(k))).size).toBe(DESIGN_IDS.length)
      for (const k of all) if (k.pattern) expect(resolveKit(k, pal(c)).pattern!.hex, `${c.abbreviation} ${which}`).not.toBe(resolveKit(k, pal(c)).body)
    }
    for (const d of DESIGN_IDS) {
      const { problems } = readUniformSet({ home: wearDesign(d, spec, colours) })
      expect(problems, d).toEqual([])
    }
  })
})
