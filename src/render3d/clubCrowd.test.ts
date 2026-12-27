import { describe, expect, it } from 'vitest'
import { castCrowd, Wardrobe, type CrowdVariant, type FanSeat } from './crowdImpostor'
import { fanMix, isLoud, readable } from './clubCrowd'

const CLUBS = {
  black: { own: [0x000000, 0xfcb514], leads: 0xfcb514 },
  white: { own: [0xf2f2f2, 0x00539b], leads: 0x00539b },
  red: { own: [0xce1126, 0xffffff], leads: 0xce1126 },
  blue: { own: [0x041e42, 0xc8102e], leads: 0x041e42 },
}
const share = (own: number[], hex: number): number => fanMix(own).find((p) => p[0] === readable(hex))?.[1] ?? 0

describe('the crowd of a club', () => {
  it('has a colour that leads, whatever its sweater is, and every share counted', () => {
    for (const [name, c] of Object.entries(CLUBS)) {
      const mix = fanMix(c.own)
      expect(mix.reduce((a, p) => a + p[1], 0), name).toBeCloseTo(1)
      expect(share(c.own, c.leads), name).toBe(Math.max(...mix.map((p) => p[1])))
    }
    expect(share(CLUBS.white.own, 0xf2f2f2)).toBeGreaterThan(0.3)
    expect(share(CLUBS.black.own, 0x000000)).toBeGreaterThan(0.25)
  })
  it('lifts deep navy until it reads as blue, and leaves black alone', () => {
    expect(isLoud(0x041e42)).toBe(false)
    expect(readable(0x041e42) & 255).toBeGreaterThan(110)
    expect(readable(0x111111)).toBe(0x111111)
  })
  it('dresses at least a quarter of the building in the leading colour, with no kit art, only the club colours', () => {
    const v: CrowdVariant[] = [{ jersey: true, headwear: false, bald: false, top: 'jersey' }, { jersey: false, headwear: true, bald: false, top: 'hoodie' }, { jersey: false, headwear: false, bald: false, top: 'coat' }]
    const seats: FanSeat[] = Array.from({ length: 3000 }, (_, i) => ({ x: i * 1.8, y: 5, z: 60, ry: 0, light: 1 }) as FanSeat)
    const fans = castCrowd(seats, v)
    for (const [name, c] of Object.entries(CLUBS)) {
      const w = new Wardrobe({ home: c.own[0]!, away: 0x006847, homeClub: c.own })
      const lead = c.leads, hue = (h: { r: number; g: number; b: number }): string => { const s = [h.r, h.g, h.b], m = Math.max(...s); return Math.max(...s) - Math.min(...s) < 0.25 * m ? '-' : s.map((q) => (q > 0.4 * m ? 1 : 0)).join('') }
      const want = { black: '110', white: '001', red: '100', blue: '001' }[name as keyof typeof CLUBS]
      let n = 0
      for (const f of fans) if (hue(w.dress(f.team, v[f.who]!, () => f.seed).shirt) === want) n++
      expect(n / fans.length, `${name} ${lead.toString(16)}`).toBeGreaterThan(0.25)
    }
  })
})
