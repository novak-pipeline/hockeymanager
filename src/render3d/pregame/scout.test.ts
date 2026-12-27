import { describe, expect, it } from 'vitest'
import { DT } from './mover'
import { puckAt } from './warmup'
import { trackOf } from './shots'
import { projectNdc } from '../camera/project'
import { CARD_TOP, crossed, depthOf, judge, lensOf, PADS_FT, type Men, type Take } from './scout'
import { PregameStage } from './stage'
import type { MatchTimeline } from '../../render2d/timeline'
import { planShow, type ShowClub } from './show'
import { crewAtCeremony } from './ceremony'
import { underTheBoard } from '../camera/showMoves'
import { runningOrder } from '../../render2d/broadcast/pregameScript'

const club = (side: 'home' | 'away'): ShowClub => {
  const e = side === 'home' ? -1 : 1, ids = Array.from({ length: 14 }, (_, i) => `${side}${i}`)
  const at: Array<[number, number]> = [[e * 2.6, 0], [e * 4, -17], [e * 4, 17], [e * 24, -11], [e * 24, 11]]
  return { ids, goalie: `${side}G`, end: e as -1 | 1, gate: { x: e * 22, z: 41 }, start: at.map(([x, z], i) => ({ id: ids[i]!, x, z, yaw: (-e * Math.PI) / 2 })), net: { id: `${side}G`, x: e * 84, z: 0, yaw: (-e * Math.PI) / 2 } }
}
/** A night's graphics as the script lays them out: two stories, the goalies, a card about the clubs. */
const planned = new Map<string, ReturnType<typeof planShow>>()
const night = (seed: number, debut: boolean) => {
  const key = `${seed} ${debut}`, had = planned.get(key)
  if (had) return had
  const made = nightOf(seed, debut)
  planned.set(key, made)
  return made
}
const nightOf = (seed: number, debut: boolean) => {
  const w = runningOrder('full', debut).find((p) => p.name === 'warmup')!, len = w.to - w.from, n = Math.floor((len - 3.6) / 5), each = (len - 3.6) / n
  const who = [['home3'], ['awayG', 'homeG'], ['away7'], []].slice(0, n)
  const cards = who.map((ids, i) => ({ at: w.from + 3.6 + i * each, hold: each - 0.7, ids }))
  return planShow({ home: club('home'), away: club('away'), lefty: (id) => id.length % 2 === 0, seed, length: 'full', colours: { home: 0x1f4fbf, homeAccent: 0xffffff }, cards, ...(debut ? { rookie: { id: 'home4', side: 'home' as const } } : {}) })
}
const menAt = (p: ReturnType<typeof planShow>['parts'][number]): Men => (t) => [...(p.officials ? crewAtCeremony() : []), ...[p.home, p.away].flatMap((h) => h ? [...h.ids.map((id, i) => { const k = Math.max(0, Math.min(h.n - 1, Math.round(t / DT))); return { id, x: h.x[i]![k]!, z: h.z[i]![k]! } }), ...(p.name === 'ceremony' ? [] : [{ id: h.goalie, x: (h.side === 'home' ? -1 : 1) * 84.6, z: 0 }])] : [])]
const takes = (seed: number, debut: boolean): Array<{ name: string; rule: string | undefined; secs: number; t: Take }> => {
  const s = night(seed, debut)
  return s.shots!.filter((q) => q.rule || q.name === 'lights-net').map((q) => {
    const p = s.parts.find((o) => q.from >= o.from - 1e-6 && q.from < o.to)!
    const men = menAt(p)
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
  it('a goalie\'s picture has a man coming in on him, and the puck goes into his glove and stays there', () => {
    const p = { x: 0, y: 0, front: false }
    for (const { i } of NIGHTS) {
      const seed = i * 7 + 1, s = night(seed, i % 2 === 0), part = s.parts.find((o) => o.name === 'warmup')!
      for (const h of [part.home, part.away]) {
        const q = s.shots!.find((c) => c.name === `warm-goalie-${h.side}`)!, a = q.from - part.from, b = q.to - part.from, c = h.caught!
        expect(c, `${seed} ${h.side}`).not.toBeNull()
        expect(c.t).toBeGreaterThan(a + 0.3)
        expect(c.at).toBeLessThan(b - 0.6)
        expect(h.pucks.filter((k) => puckAt(k, c.at + 1)?.held === h.goalie)).toHaveLength(1)
        // (in the picture as he lets it go, and well above the graphic, as the goalie's skates are)
        const i = h.ids.indexOf(c.id), k = Math.round(c.t / DT), at = lensOf(q.cam(c.t, (c.t - a) / (b - a)))
        at(h.x[i]![k]!, 3, h.z[i]![k]!, p)
        expect(p.front && Math.abs(p.x) < 0.98 && Math.abs(p.y) < 0.98, `${seed} ${h.side} shooter`).toBe(true)
        // (and nobody else ever between him and the lens, and his pads clear of the card, all the time)
        const e = h.side === 'home' ? -1 : 1
        expect(crossed(q.cam, menAt(part), h.goalie, a, b), `${seed} ${h.side} crossed`).toBeLessThan(0.02)
        for (let u = 0; u <= 1; u += 0.1) for (let w = 0; w < 8; w++) {
          lensOf(q.cam(a + (b - a) * u, u))(e * 84.6 + Math.cos((w * Math.PI) / 4) * PADS_FT, 0, Math.sin((w * Math.PI) / 4) * PADS_FT, p)
          expect(p.y, `${seed} ${h.side} card`).toBeGreaterThan(CARD_TOP + 0.05)
        }
      }
    }
  })
  it('the first starter stands clear of his name plate, under a scoreboard that is all in the picture, at either end', () => {
    const p = { x: 0, y: 0, front: false }
    for (const end of [1, -1] as const) for (const u of [0, 0.5, 1]) {
      const at = lensOf(underTheBoard(end)(0, u))
      // (broadcast.css .bc-man: 40 to 700 of 1280)
      for (const z of [38, 30, 22]) { at(end * 22, 3, z, p); expect(p.x).toBeGreaterThan(0.12); expect(p.x).toBeLessThan(0.8); expect(p.y).toBeGreaterThan(-0.95) }
      for (const x of [-16, 16]) for (const y of [51, 72]) { at(x, y, 0, p); expect(Math.abs(p.x)).toBeLessThan(0.95); expect(Math.abs(p.y)).toBeLessThan(0.98) }
    }
  })
  it('no camera on the ice stands in the round corner of the boards', () => {
    for (const { i } of NIGHTS) { const n = night(i * 7 + 1, i % 2 === 0); for (const q of n.shots!) for (let u = 0; u <= 1; u += 0.1) {
      const s = q.cam(q.from - n.parts.find((o) => q.from >= o.from - 1e-6 && q.from < o.to)!.from + (q.to - q.from) * u, u)
      if (Math.abs(s.px) > 99 || Math.abs(s.pz) > 41.5 || q.name === 'lights-bowl') continue
      const x = Math.abs(s.px) - 72, z = Math.abs(s.pz) - 14.5
      if (x > 0 && z > 0) expect(Math.hypot(x, z), q.name).toBeLessThan(27)
    } }
  })
  it('the low picture of the light show has the lit ice behind its man', () => {
    const deep = NIGHTS.map(({ i }) => { const s = night(i * 7 + 1, i % 2 === 0), q = s.shots!.find((c) => c.name === 'lights-run')!, p = s.parts.find((o) => o.name === 'lights')!; return depthOf(q.cam, trackOf(p.home, q.about!), q.from - p.from, q.to - p.from) })
    expect(Math.min(...deep)).toBeGreaterThan(0.5)
  })
  it.each(NIGHTS)('night $i: nobody by the lens in the light show, nobody across the introductions', ({ all }) => {
    for (const name of ['lights-net', 'lights-run']) {
      expect(all.find((q) => q.name === name)!.t, name).toMatchObject({ lens: 0, cut: 0 })
      expect(all.find((q) => q.name === name)!.t.pass, name).toBeLessThan(0.05)
    }
    for (const q of all.filter((o) => o.name.startsWith('intro'))) expect(q.t, q.name).toMatchObject({ ok: 1, lens: 0 })
  })
})
