/** Banner night on paper: the banner goes up without a jump, ends in its own place, and the men round it stand clear of it and of each other. */
import { describe, expect, it } from 'vitest'
import { BANNER_S, runningOrder, type ShowLength } from '@render2d/broadcast/pregameScript'
import { planShow, type ShowClub } from './show'
import { bannerAt, bannerHalf, bannerShots } from './bannerNight'
import { BANNER_H } from '../rafterBanner'

const slot = { x: 95, y: 76, z: 100.5 }, LENGTHS: ShowLength[] = ['full', 'short', 'key']
describe('banner night', () => {
  it.each(LENGTHS)('%s: it is part of every way of watching, in the dark after the lights', (l) => {
    const names = runningOrder(l, false, undefined, true).map((p) => p.name)
    expect(names[names.indexOf('banner') - 1]).toBe('lights')
    expect(runningOrder(l, false).map((p) => p.name)).toEqual(names.filter((n) => n !== 'banner'))
  })
  it.each(LENGTHS)('%s: up it goes, never down and never in a jump but behind a cut, and stops in its place', (l) => {
    for (const end of [-1, 1] as const) {
      const secs = BANNER_S[l], shots = bannerShots(0, secs, end, slot)
      expect(bannerAt(0, secs, end, slot).y - BANNER_H / 2).toBeGreaterThan(0)
      for (const q of shots) for (let s = q.from; s + 0.05 < q.to; s += 0.05) {
        const a = bannerAt(s, secs, end, slot), b = bannerAt(s + 0.05, secs, end, slot)
        expect(b.y).toBeGreaterThanOrEqual(a.y)
        expect((b.y - a.y) / 0.05).toBeLessThan(l === 'full' ? 9 : 17)
        expect(Math.hypot(b.x - a.x, b.z - a.z)).toBe(0)
      }
      const last = bannerAt(secs - 0.5, secs, end, slot)
      expect([last.x, last.y, last.z]).toEqual([slot.x, slot.y, slot.z])
    }
  })
  it('the men stand an arm and more apart, on the ice, looking at it', () => {
    for (const end of [-1, 1] as const) {
      const h = bannerHalf('home', Array.from({ length: 12 }, (_, i) => `p${i}`), 'g', end, 9)
      h.ids.forEach((_, i) => {
        const x = h.x[i]![0]!, z = h.z[i]![0]!, b = bannerAt(0, 9, end, slot), yaw = Math.atan2(b.x - x, b.z - z)
        expect(Math.abs(Math.atan2(Math.sin(yaw - h.yaw[i]![0]!), Math.cos(yaw - h.yaw[i]![0]!)))).toBeLessThan(0.02)
        expect(Math.abs(z)).toBeLessThan(38); expect(Math.abs(x)).toBeLessThan(60)
        for (let j = 0; j < i; j++) expect(Math.hypot(x - h.x[j]![0]!, z - h.z[j]![0]!)).toBeGreaterThan(3.4)
      })
    }
  })
  it('nobody sees it before its part, and after that it hangs with the others', () => {
    const club = (k: string, end: -1 | 1): ShowClub => ({ ids: Array.from({ length: 14 }, (_, i) => `${k}${i}`), goalie: `${k}g`, end, gate: { x: end * 20, z: 41 }, start: Array.from({ length: 5 }, (_, i) => ({ id: `${k}${i}`, x: end * (4 + i * 5), z: i * 6 - 12, yaw: 0 })), net: { id: `${k}g`, x: end * 84.6, z: 0, yaw: 0 } })
    const inp = { home: club('h', -1), away: club('a', 1), lefty: () => true, seed: 5, length: 'key' as const, colours: { home: 1, homeAccent: 2 } }
    const show = planShow({ ...inp, banner: slot }), p = show.parts.find((q) => q.name === 'banner')!
    expect(show.banner!(p.from - 0.01)).toBe('out')
    expect(show.banner!(p.from + 1)).toMatchObject({ z: 27 })
    expect(show.banner!(p.to)).toBeNull()
    expect(planShow(inp).banner).toBeUndefined()
  })
})
