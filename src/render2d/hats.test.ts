/** Hats on the ice (hats.ts): which goals, how they fly and lie, that nobody skates through one and the ice is clean for the draw. */
import { describe, expect, it } from 'vitest'
import type { GameStream } from '@domain'
import { playAbsT, streamPeriodBases } from '@domain'
import { Director } from '../render3d/camera/director'
import { BOWL_SHOT } from '../render3d/camera/director'
import { HATS, HatNight, hatAt, hatTricks, throwHats, toBoards } from './hats'
import { hatTrickGame } from './hatGame.testkit'
import { planFor } from './playbackDirector'
import { MatchTimeline } from './timeline'

const goal = (scorer: string, t: number, more: object = {}): GameStream[number] =>
  ({ type: 'goal', t, period: 1, scorer, assists: [], strength: 'ev', pos: { x: 0.9, y: 0 }, ...more }) as unknown as GameStream[number]
const draw = (t: number): GameStream[number] => ({ type: 'faceoff', t, period: 1, pos: { x: 0, y: 0 }, winner: 'a', loser: 'b' }) as unknown as GameStream[number]

// a watched game with a hat trick
const { home: H, stream } = hatTrickGame()
const homeIds = new Set(H.roster.map(String))
const tl = new MatchTimeline(stream, (id) => homeIds.has(id as string))
const men = (t: number): Array<{ x: number; z: number }> => {
  const s = tl.sampleAt(t)!
  return [...s.home, ...s.away, s.homeGoalie, s.awayGoalie].map((m) => ({ x: m.x * 100, z: m.y * 42.5 }))
}

describe('which goals bring hats', () => {
  it('the third of one man, not his fourth, not two men with three between them', () => {
    const s = [goal('a', 10), goal('b', 20), goal('a', 30), goal('b', 40), goal('a', 50), draw(75), goal('a', 90)]
    const t = hatTricks(s, () => true)
    expect(t.map((x) => [x.scorer, x.at])).toEqual([['a', 50]])
  })
  it('a cut tape says which goal of his it is; one without a number is his first', () => {
    expect(hatTricks([goal('a', 10, { tonight: 3 })], () => true)).toHaveLength(1)
    expect(hatTricks([goal('a', 10, { tonight: 4 })], () => true)).toHaveLength(0)
    expect(hatTricks([goal('a', 10)], () => true)).toHaveLength(0)
  })
})

describe('a hat trick in a real game', () => {
  const at = playAbsT([...stream].find((e) => e.type === 'goal' && Math.abs(playAbsT(e) - hatTricks(stream, () => true)[0]!.at) < 0.01)!, streamPeriodBases(stream))
  for (const home of [true, false]) {
    const night = new HatNight(stream, () => home, men)
    const { trick, hats } = night.at(at + 3)!
    it(`${home ? 'home: a shower' : 'away: a handful'}, most of it in his end`, () => {
      if (home) expect(hats.length).toBeGreaterThan(130)
      else { expect(hats.length).toBeGreaterThanOrEqual(5); expect(hats.length).toBeLessThanOrEqual(HATS.away.n) }
      // (a handful is too few to say "most" of: twenty nights of them together)
      const many = home ? hats : Array.from({ length: 20 }, (_, i) => throwHats({ ...trick, scorer: `${trick.scorer}${i}` }, men)).flat()
      expect(many.filter((h) => h.rest.x * trick.end > 0).length / many.length).toBeGreaterThan(0.55)
      expect(hats.every((h) => h.t0 > at + 0.5)).toBe(true)
    })
    it(`${home ? 'home' : 'away'}: over the glass, on the ice, and nobody within reach of one that lies there`, () => {
      for (const h of hats) {
        let was = toBoards(h.from.x, h.from.z)
        expect(was).toBeLessThan(0)
        for (let t = h.t0; t < trick.clearAt; t += 0.02) {
          const p = hatAt(h, trick, t)!
          const b = toBoards(p.x, p.z)
          if (was < 0 && b >= 0) expect(p.y).toBeGreaterThan(HATS.glass - 0.5)
          was = b
        }
        expect(toBoards(h.rest.x, h.rest.z)).toBeGreaterThan(1)
      }
      for (let t = at + 1; t < trick.clearAt; t += 0.1) {
        const m = men(t)
        for (const h of hats) {
          if (t < h.t1) continue
          const p = hatAt(h, trick, t)!
          for (const q of m) expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeGreaterThan(2)
        }
      }
    })
  }
  it('is the same every time, whatever was looked at before', () => {
    const a = new HatNight(stream, () => true, men), b = new HatNight(stream, () => true, men)
    a.ready(at - 2)
    a.at(at + 9)
    expect(a.at(at + 4)!.hats).toEqual(b.at(at + 4)!.hats)
    expect(throwHats(a.tricks[0]!, men)).toEqual(b.at(at + 8)!.hats)
  })
  it('the ice is clean when the picture comes back for the draw, at every way of watching', () => {
    const { clearAt } = hatTricks(stream, () => true)[0]!
    const draw = Math.min(...stream.flatMap((e) => (e.type === 'faceoff' && playAbsT(e) > at ? [playAbsT(e)] : [])))
    expect(clearAt).toBeLessThan(draw)
    for (const mode of ['full', 'comprehensive', 'extended', 'key'] as const) {
      // (no picture at normal speed in which they go: it is inside a cut, or right at the end of one)
      const seg = planFor(stream, mode).find((s) => clearAt >= s.fromAbsT && clearAt < s.toAbsT)!
      expect(seg.speed, mode).toBeGreaterThan(1)
      // ... and all of them are shown lying there first
      const shown = planFor(stream, mode).find((s) => at >= s.fromAbsT && at < s.toAbsT)!
      expect(shown.toAbsT - at, mode).toBeGreaterThan(9)
    }
  })
  it('the director has a shot of them, after the hug', () => {
    const d = new Director(stream)
    const all = d.shots.filter((s) => s.view.cam === 'hats')
    // (one for each man who scored three with a draw to come: a night can have two)
    expect(all.length).toBeLessThanOrEqual(hatTricks(stream, () => true).length)
    const shots = all.filter((s) => s.from > at && s.from < at + 12)
    expect(shots).toHaveLength(1)
    // (at home from the first wave on, by design; a visitor's handful after the hug)
    const his = homeIds.has(hatTricks(stream, () => true)[0]!.scorer)
    if (his) expect(shots[0]!.from - at).toBeCloseTo(BOWL_SHOT.from, 5)
    else expect(shots[0]!.from - at).toBeGreaterThan(4)
    expect(shots[0]!.to - shots[0]!.from).toBeGreaterThan(2.5)
    expect(shots[0]!.to).toBeLessThanOrEqual(at + 11.3)
  })
})
