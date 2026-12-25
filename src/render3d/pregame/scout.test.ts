import { describe, expect, it } from 'vitest'
import { DT } from './mover'
import { projectNdc } from '../camera/project'
import { judge, lensOf, type Men, type Take } from './scout'
import { PregameStage } from './stage'
import type { MatchTimeline } from '../../render2d/timeline'
import { planShow, type ShowClub } from './show'
import { runningOrder } from '../../render2d/broadcast/pregameScript'

const club = (side: 'home' | 'away'): ShowClub => {
  const e = side === 'home' ? -1 : 1, ids = Array.from({ length: 14 }, (_, i) => `${side}${i}`)
  const at: Array<[number, number]> = [[e * 2.6, 0], [e * 4, -17], [e * 4, 17], [e * 24, -11], [e * 24, 11]]
  return { ids, goalie: `${side}G`, end: e as -1 | 1, gate: { x: e * 22, z: 41 }, start: at.map(([x, z], i) => ({ id: ids[i]!, x, z, yaw: (-e * Math.PI) / 2 })), net: { id: `${side}G`, x: e * 84, z: 0, yaw: (-e * Math.PI) / 2 } }
}
/** A night's graphics as the script lays them out: two stories, the goalies, a card about the clubs. */
const night = (seed: number, debut: boolean) => {
  const w = runningOrder('full', debut).find((p) => p.name === 'warmup')!, len = w.to - w.from, n = Math.floor((len - 3.6) / 5), each = (len - 3.6) / n
  const who = [['home3'], ['awayG', 'homeG'], ['away7'], []].slice(0, n)
  const cards = who.map((ids, i) => ({ at: w.from + 3.6 + i * each, hold: each - 0.7, ids }))
  return planShow({ home: club('home'), away: club('away'), lefty: (id) => id.length % 2 === 0, seed, length: 'full', colours: { home: 0x1f4fbf, homeAccent: 0xffffff }, cards, ...(debut ? { rookie: { id: 'home4', side: 'home' as const } } : {}) })
}
const takes = (seed: number, debut: boolean): Array<{ name: string; rule: string | undefined; secs: number; t: Take }> => {
  const s = night(seed, debut)
  return s.shots!.filter((q) => q.rule || q.name === 'lights-ice').map((q) => {
    const p = s.parts.find((o) => q.from >= o.from - 1e-6 && q.from < o.to)!
    const men: Men = (t) => [p.home, p.away].flatMap((h) => h ? [...h.ids.map((id, i) => { const k = Math.max(0, Math.min(h.n - 1, Math.round(t / DT))); return { id, x: h.x[i]![k]!, z: h.z[i]![k]! } }), ...(p.name === 'ceremony' ? [] : [{ id: h.goalie, x: (h.side === 'home' ? -1 : 1) * 84.6, z: 0 }])] : [])
    return { name: q.name, rule: q.rule, secs: q.to - q.from, t: judge(q.cam, men, q.from - p.from, q.to - p.from, q.about) }
  })
}
const NIGHTS = Array.from({ length: 30 }, (_, i) => ({ i, all: takes(i * 7 + 1, i % 2 === 0) }))

describe('what the pregame\'s cameras see', () => {
  it('leaves out only men nobody sees, now or in the next second', () => {
    const s = night(8, true), real = { sampleAt: () => ({ home: [], away: [], homeGoalie: null, awayGoalie: null }) } as unknown as MatchTimeline
    const stage = new PregameStage(s, real, () => true), p = { x: 0, y: 0, front: false }
    let out = 0, all = 0
    for (let t = 0.05; t < s.secs; t += 0.31) {
      const part = s.parts.find((o) => t >= o.from && t < o.to)!
      for (const h of [part.home, part.away]) h.ids.forEach((id, i) => {
        all++
        if (stage.seen(id, t - s.secs)) return
        out++
        for (let d = 0; d <= 1; d += 0.25) {
          const u = Math.min(t + d, part.to - 0.01), q = s.shots!.find((c) => u >= c.from && u < c.to), k = Math.min(h.n - 1, Math.round((u - part.from) / DT))
          expect(q).toBeDefined()
          const at = lensOf(q!.cam(u - part.from, (u - q!.from) / (q!.to - q!.from)))(h.x[i]![k]!, 3, h.z[i]![k]!, p)
          expect(at.front && Math.abs(at.x) < 1.15 && Math.abs(at.y) < 1.1).toBe(false)
        }
      })
    }
    expect(out / all).toBeGreaterThan(0.15)
  })
  it('sees what camera/project.ts sees', () => {
    const c = { px: 31, py: 6, pz: -37, lx: 70, ly: 2, lz: 4, fov: 34 }, at = lensOf(c)
    for (const [x, y, z] of [[60, 0, 3], [84, 6, -10], [20, 3, -40], [-50, 2, 30]] as const) {
      const a = at(x, y, z, { x: 0, y: 0, front: false }), b = projectNdc(c, 16 / 9, x, y, z)
      expect(a.front).toBe(b.front)
      if (b.front) { expect(a.x).toBeCloseTo(b.x, 9); expect(a.y).toBeCloseTo(b.y, 9) }
    }
  })
  it.each(NIGHTS)('night $i: the club\'s own pictures have five men or more filling a third of them, from end to end', ({ all }) => {
    const club = all.filter((q) => q.rule === 'club')
    expect(club.length).toBeGreaterThan(0)
    // (at the very least nine tenths of it: a man may slip out of the picture, or by the lens, for a moment; and see the next test)
    for (const q of club) { expect(q.t.ok, q.name).toBeGreaterThan(0.9); expect(q.t.lens, q.name).toBeLessThan(0.1) }
  })
  it('and in nearly all of them for every moment', () => {
    const club = NIGHTS.flatMap((n) => n.all).filter((q) => q.rule === 'club')
    expect(club.filter((q) => q.t.ok < 1).length / club.length).toBeLessThan(0.03)
  })
  it.each(NIGHTS)('night $i: a card about a man has him in the picture, large and clear', ({ all }) => {
    const men = all.filter((q) => q.rule === 'man')
    for (const want of ['warm-man-home3', 'warm-goalie-away', 'warm-goalie-home']) expect(men.some((q) => q.name === want), want).toBe(true)
    for (const q of men) {
      expect(q.t.ok, q.name).toBeGreaterThan(0.85)
      expect(q.t.him, q.name).toBeGreaterThan(0.4)
    }
  })
  it.each(NIGHTS)('night $i: nobody by the lens in the light show, nobody across the introductions', ({ all }) => {
    expect(all.find((q) => q.name === 'lights-ice')!.t).toMatchObject({ lens: 0, cut: 0 })
    expect(all.find((q) => q.name === 'lights-ice')!.t.pass).toBeLessThan(0.05)
    for (const q of all.filter((o) => o.name.startsWith('intro'))) expect(q.t, q.name).toMatchObject({ ok: 1, lens: 0 })
  })
})
