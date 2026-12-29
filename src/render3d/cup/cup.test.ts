/** The scenes after a game on paper: nobody stands in anybody, nobody leaves the ice, two hands meet in one place, and it is the same every time. */
import { describe, expect, it } from 'vitest'
import { DT } from '../pregame/mover'
import type { Show } from '../pregame/stage'
import { planAfter, type AfterInput } from './plan'
import { clipsAt } from './reach.meter'
import { MatchTimeline } from '@render2d/timeline'
import { endOfGame } from '@engine/story/afterGame'
import type { GameStream } from '@domain'
import { afterCards } from '@render2d/broadcast/afterScript'

const ids = (k: string): string[] => Array.from({ length: 15 }, (_, i) => `${k}${i}`)
const input = (seed: number, winner: 'home' | 'away', cup?: AfterInput['cup']): AfterInput => ({
  home: { ids: ids('h'), goalie: 'hg' }, away: { ids: ids('a'), goalie: 'ag' }, winner, captains: { home: 'h3', away: 'a0' }, seed, colours: { home: [1, 2], away: [3, 4] }, ...(cup ? { cup } : {}),
})
const shows: Array<[string, AfterInput]> = []
for (const seed of [1, 2, 3, 4, 5]) for (const winner of ['home', 'away'] as const) {
  const k = winner[0]!
  shows.push([`series ${winner} ${seed}`, input(seed, winner)], [`won ${winner} ${seed}`, input(seed, winner, { ours: 'won', lap: [`${k}5`, `${k}9`, `${k}1`], mvp: { id: seed % 2 ? `${k}2` : `${k}g`, side: winner } })], [`lost ${winner} ${seed}`, input(seed, winner, { ours: 'lost', lap: [`${k}5`] })])
}
const each = (show: Show, f: (part: Show['parts'][number], k: number) => void): void => { for (const p of show.parts) for (let k = 0; k < p.home.n; k += 4) f(p, k) }

describe('the scenes after a game', () => {
  it.each(shows)('%s: every man on the ice and clear of the others, every second filmed', (_name, inp) => {
    const show = planAfter(inp)
    let near = 99, held = 99, far = 0, wide = 0
    each(show, (p, k) => {
      const men = [p.home, p.away].flatMap((h) => h.ids.map((id, i) => [h.x[i]![k]!, h.z[i]![k]!, id] as const)), arms = new Set((p.act?.holds ?? []).flatMap(([a, b]) => [`${a}|${b}`, `${b}|${a}`]))
      men.forEach((a, i) => { far = Math.max(far, Math.abs(a[0])); wide = Math.max(wide, Math.abs(a[1])); for (const b of men.slice(i + 1)) { const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (arms.has(`${a[2]}|${b[2]}`)) held = Math.min(held, d); else near = Math.min(near, d) } })
      for (const h of [p.home, p.away]) expect(new Set(h.ids).size).toBe(h.ids.length)
    })
    expect(near).toBeGreaterThan(1.85) // (the two captains; nobody else under 2.3)
    expect(held).toBeGreaterThan(1.4) // (in each other's arms: chest to chest, never through each other)
    expect(far).toBeLessThan(97)
    expect(wide).toBeLessThan(41)
    for (let s = 0.1; s < show.secs; s += 0.5) { const c = show.camera!(s)!; expect(Math.abs(c.pose.pz)).toBeLessThan(60); expect(c.pose.py).toBeGreaterThan(3) }
    expect(show.shots!.at(-1)!.to).toBeCloseTo(show.secs, 6)
  })
  it.each(shows.slice(0, 12))('%s: nobody reaches into anybody: hands, arms and legs, a goalie\'s pads, glove and stick', (_name, inp) => {
    const show = planAfter(inp), seen: string[] = []
    let looked = 0
    for (const p of show.parts) for (let k = 0; k < p.home.n; k += 10) { looked++; for (const c of clipsAt(p, k, show.shots)) if (c.seen) seen.push(`${c.part} ${c.s.toFixed(1)} ${c.who} ${c.what} > ${c.into} ${c.deep.toFixed(2)} ft`) }
    expect(looked).toBeGreaterThan(50)
    // (it was three moments in four: a clapping man's hands came out through the goalie's chest beside the captain)
    expect(seen, seen.slice(0, 6).join('; ')).toEqual([])
  })
  it('a final nobody watched opens at its end: the score, the last period, a goalie in each net', () => {
    const goal = (period: number, t: number, scorer: string): GameStream[number] => ({ type: 'goal', period, t, scorer, assists: [], goalie: null, strength: 'ev' }) as unknown as GameStream[number]
    const t = new MatchTimeline(endOfGame([goal(1, 300, 'h1'), goal(2, 900, 'a1'), goal(4, 412, 'a2')], { home: 'hg', away: 'ag' }), (id) => String(id).startsWith('h')), end = t.sampleAt(t.duration)!
    expect([t.homeFinal, t.awayFinal, end.homeGoalieId, end.awayGoalieId]).toEqual([1, 2, 'hg', 'ag'])
    expect(t.scoreAt(t.duration)).toEqual({ home: 1, away: 2 })
  })
  it('two men who shake hands ask for the same place, palm to palm', () => {
    const show = planAfter(input(1, 'home'))
    let met = 0
    for (const p of show.parts) for (let k = 0; k < p.home.n; k += 3) {
      const s = k * DT, at = (id: string) => { for (const h of [p.home, p.away]) { const i = h.ids.indexOf(id); if (i >= 0) return { x: h.x[i]![k]!, z: h.z[i]![k]!, yaw: h.yaw[i]![k]! } } return null }
      const hands = [...p.home.ids, ...p.away.ids].map((id) => p.act!.body(id, s, { ...at(id)!, v: 2, beat: 0 }, at).R.world).filter((w) => w && w.k > 0.99)
      for (const a of hands) { const b = hands.find((q) => q !== a && Math.hypot(q!.p[0] - a!.p[0], q!.p[2] - a!.p[2]) < 0.2); if (b) { met++; expect(Math.abs(b.p[1] - a!.p[1])).toBeLessThan(0.01); expect(a!.palm![0] * b.palm![0] + a!.palm![2] * b.palm![2]).toBeLessThan(-0.9) } }
    }
    expect(met).toBeGreaterThan(100)
  })
  it('no two pairs of the line shake alike: not on one beat, not up and down together', () => {
    // (Max, 2026-12-28, the trailer: "them all doing the exact same animation at the exact same time")
    const starts: number[] = [], alike: number[] = []
    for (const seed of [1, 2, 3, 4]) for (const p of planAfter(input(seed, 'home')).parts.filter((q) => q.name.startsWith('shake') && q.name !== 'shake-captains')) {
      const up = new Map<string, Map<number, number>>()
      for (let k = 0; k < p.home.n; k++) {
        const s = k * DT, at = (id: string) => { for (const h of [p.home, p.away]) { const i = h.ids.indexOf(id); if (i >= 0) return { x: h.x[i]![k]!, z: h.z[i]![k]!, yaw: h.yaw[i]![k]! } } return null }
        for (const id of p.home.ids) {
          const w = p.act!.body(id, s, { ...at(id)!, v: 1, beat: 0 }, at).R.world
          if (!w || w.k < 0.9) continue
          const foe = p.away.ids.map((f) => [f, Math.hypot(at(f)!.x - w.p[0], at(f)!.z - w.p[2])] as const).sort((a, b) => a[1] - b[1])[0]![0], key = `${id} ${foe}`
          if (!up.has(key)) up.set(key, new Map())
          up.get(key)!.set(k, w.p[1])
        }
      }
      const all = [...up.values()].filter((m) => m.size * DT > 0.3)
      all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
        const both = [...a.keys()].filter((k) => b.has(k))
        if (both.length * DT < 0.3) return
        starts.push(Math.abs(Math.min(...a.keys()) - Math.min(...b.keys())) * DT)
        const A = both.map((k) => a.get(k)!), B = both.map((k) => b.get(k)!), m = (v: number[]): number => v.reduce((x, y) => x + y, 0) / v.length, ma = m(A), mb = m(B)
        const c = (x: number[], mx: number, y: number[], my: number): number => x.reduce((q, v, j) => q + (v - mx) * (y[j]! - my), 0)
        alike.push(c(A, ma, B, mb) / Math.sqrt(c(A, ma, A, ma) * c(B, mb, B, mb) || 1))
      }))
    }
    const mid = (v: number[]): number => [...v].sort((a, b) => a - b)[v.length >> 1]!
    if (process.env.HANDS) console.log('pairs side by side', starts.length, 'apart at the start (middle, s)', mid(starts).toFixed(2), 'alike', mid(alike).toFixed(2), 'more than .9 alike', (alike.filter((x) => x > 0.9).length / alike.length).toFixed(2))
    expect(starts.length).toBeGreaterThan(40)
    expect(mid(starts)).toBeGreaterThan(0.12)
    expect(alike.filter((x) => x > 0.9).length / alike.length).toBeLessThan(0.2)
  })
  it('the same night is the same show, and only the Cup has paper', () => {
    const run = (): string => JSON.stringify(planAfter(shows[1]![1]).parts.map((p) => [p.name, p.from, [...p.home.x[0] ?? []].slice(0, 20)]))
    expect(run()).toBe(run())
    expect(planAfter(input(1, 'home')).after!.look.paper).toBeUndefined()
    expect(planAfter(input(1, 'away', { ours: 'lost', lap: [] })).after!.look.paper).toBeUndefined() // (the other club won it in its own building... here the GM is at home and it is quiet)
  })
  it('a name is up only while its man is the picture', () => {
    const inp = shows[1]![1], show = planAfter(inp), m = (id: string) => ({ id, kicker: 'x', facts: [] })
    const cards = afterCards({ winner: 'home', dressed: { home: [], away: [] }, captains: {}, title: 'T', detail: 'd', cup: { year: 2030, ours: 'won', captain: m('h3'), mvp: { ...m('h2'), side: 'home', award: 'A' }, lap: inp.cup!.lap.map(m) } }, show.parts, { home: 'H', away: 'A' })
    expect(cards.map((c) => c.id)).toEqual(['after:mob', 'after:best', 'after:captain', 'after:lap-h5', 'after:lap-h9', 'after:lap-h1', 'after:picture'])
    for (const c of cards) { const p = show.parts.find((q) => c.id === `after:${q.name}`)!; expect(c.at / 1000).toBeGreaterThan(p.from); expect((c.at + c.holdMs) / 1000).toBeLessThanOrEqual(p.to + 1e-6) }
  })
})
