import { describe, expect, it } from 'vitest'
import { restUntil } from './bodies'
import { crowdUp, type Show } from './stage'
import { runningOrder, SHOW_SECS } from '@render2d/broadcast/pregameScript'
import { DT } from './mover'
import { planShow, type ShowClub } from './show'

const club = (side: 'home' | 'away'): ShowClub => {
  const f = side === 'home' ? -1 : 1, face = side === 'home' ? Math.PI / 2 : -Math.PI / 2
  const at: Array<[number, number]> = [[3.2, 0], [3.6, 16.5], [3.6, -16.5], [28, 12], [28, -16]]
  const start = at.map(([x, z], i) => ({ id: `${side}${i}`, x: f * x, z: f * z, yaw: face }))
  return { ids: Array.from({ length: 12 }, (_, i) => `${side}${i}`), goalie: `${side}G`, end: f as -1 | 1, gate: { x: f * 22, z: 41 }, start, net: { id: `${side}G`, x: f * 87.5, z: 0, yaw: face } }
}
const show = (seed: number, rookie = false, length: 'full' | 'short' | 'key' = 'full') =>
  planShow({ home: club('home'), away: club('away'), lefty: () => true, seed, length, colours: { home: 0x1f4fbf, homeAccent: 0xffffff }, ...(rookie ? { rookie: { id: 'home4', side: 'home' as const } } : {}) })

describe('the show', () => {
  it.each([1, 2, 3, 4, 5, 6])('seed %i: the ceremony ends on the first frame of play, standing still', (seed) => {
    const p = show(seed).parts.find((q) => q.name === 'ceremony')!
    for (const side of ['home', 'away'] as const) {
      const h = p[side], c = club(side)
      c.start.forEach((s, i) => {
        const n = h.n - 1
        expect(Math.hypot(h.x[i]![n]! - s.x, h.z[i]![n]! - s.z)).toBeLessThan(0.05)
        expect(Math.abs(Math.sin(h.yaw[i]![n]! - s.yaw))).toBeLessThan(0.01)
        expect(Math.hypot(h.x[i]![n]! - h.x[i]![n - 4]!, h.z[i]![n]! - h.z[i]![n - 4]!) / (4 * DT)).toBeLessThan(1.5)
      })
      // nobody through anybody on the way
      let near = 99
      for (let k = 0; k < h.n; k++) for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) near = Math.min(near, Math.hypot(h.x[i]![k]! - h.x[j]![k]!, h.z[i]![k]! - h.z[j]![k]!))
      expect(near).toBeGreaterThan(3)
    }
  })

  it.each([1, 2, 3, 4])('seed %i: the rookie has the ice to himself, then his club joins', (seed) => {
    const h = show(seed, true).parts.find((q) => q.name === 'rookie')!.home
    const r = h.ids.indexOf('home4')
    let went = 0, near = 99
    for (let k = 1; k < h.n; k++) {
      went += Math.hypot(h.x[r]![k]! - h.x[r]![k - 1]!, h.z[r]![k]! - h.z[r]![k - 1]!)
      if (k * DT < 6.5) h.ids.forEach((_, i) => { if (i !== r) near = Math.min(near, Math.hypot(h.x[i]![k]! - h.x[r]![k]!, h.z[i]![k]! - h.z[r]![k]!)) })
    }
    expect(went).toBeGreaterThan(170)
    expect(near).toBeGreaterThan(4)
    const last = h.ids.filter((_, i) => i !== r && Math.hypot(h.x[i]![h.n - 1]! - h.x[i]![0]!, h.z[i]![h.n - 1]! - h.z[i]![0]!) > 8).length
    expect(last).toBeGreaterThan(5)
  })

  it('two nights are not filmed alike: the light show and the anthem', () => {
    const of = (seed: number): string[] => {
      const s = planShow({ home: club('home'), away: club('away'), lefty: () => true, seed, length: 'full', order: runningOrder('full', false, seed), colours: { home: 0x1f4fbf, homeAccent: 0xffffff } }), out: string[] = []
      // (every half second a picture, and no gap between two of them)
      s.shots!.forEach((q, i) => { if (i) expect(q.from).toBeCloseTo(s.shots![i - 1]!.to) })
      for (let t = 20; t < s.secs; t += 0.5) {
        const q = s.shots!.find((c) => t >= c.from && t < c.to)
        // (the same picture: the same shot, from within 25 degrees and a third of the same height)
        if (q && /^(lights|anthem|board|intro)/.test(q.name)) { const m = q.cam(t - s.parts.find((o) => t >= o.from && t < o.to)!.from, (t - q.from) / (q.to - q.from)); out.push(`${t} ${q.name} ${Math.round(Math.atan2(m.pz - m.lz, m.px - m.lx) / 0.44)} ${Math.round(Math.log(m.py) * 3)}`) }
      }
      return out
    }
    const nights = [1, 2, 3, 4, 5, 6, 7, 8].map((s) => of(s * 7919)), same: number[] = []
    nights.forEach((a, i) => nights.slice(i + 1).forEach((b) => same.push(a.filter((k) => b.includes(k)).length / a.length)))
    expect(same.reduce((a, b) => a + b, 0) / same.length).toBeLessThan(0.5) // (light show, introductions and anthem)
    expect(Math.max(...same)).toBeLessThan(0.95)
  })

  it('runs as long as each watch mode allows', () => {
    const secs = (l: 'full' | 'short' | 'key', r: boolean): number => runningOrder(l, r).at(-1)!.to
    for (const r of [false, true]) { expect(secs('full', r)).toBeGreaterThan(45); expect(secs('full', r)).toBeLessThan(70); expect(secs('short', r)).toBeLessThan(15) }
    expect(secs('key', false)).toBe(SHOW_SECS.key.lights)
    expect(show(3, true).secs).toBe(secs('full', true))
  })

  it('no light changes faster than a slow second, and it is all up at the drop', () => {
    const s = show(5, true)
    let was = s.light!(0).dark
    for (let t = 0.05; t < s.secs; t += 0.05) {
      const q = s.light!(t), cut = s.parts.some((p) => Math.abs(p.from - t) < 0.06)
      if (!cut) expect(Math.abs(q.dark - was)).toBeLessThan(0.06)
      was = q.dark
    }
    expect(s.light!(s.secs - 0.05).dark).toBeLessThan(0.01)
  })
})

describe('the last rest before the drop', () => {
  it('every man is out of it before the game starts, not all together', () => {
    const at = Array.from({ length: 24 }, (_, i) => restUntil(`p${i}`))
    // (it takes 1 / 1.7 s to let go)
    expect(Math.max(...at) + 1 / 1.7).toBeLessThan(-0.3)
    expect(Math.max(...at) - Math.min(...at)).toBeGreaterThan(0.8)
  })
})

describe('the crowd in the show', () => {
  it('is loud for the introductions, still for the anthem, and settled when the game starts, never in a jump', () => {
    const show = { secs: 33.5, parts: [{ name: 'lights', from: 0, to: 10 }, { name: 'ceremony', from: 10, to: 33.5 }] } as unknown as Show
    expect(crowdUp(show, 15)).toBeGreaterThan(0.5)
    expect(crowdUp(show, 25)).toBe(0)
    expect(crowdUp(show, 33.499)).toBeLessThan(0.01)
    for (let s = 0.05; s < 33.4; s += 0.05) expect(Math.abs(crowdUp(show, s) - crowdUp(show, s - 0.05))).toBeLessThan(0.06)
  })
})
