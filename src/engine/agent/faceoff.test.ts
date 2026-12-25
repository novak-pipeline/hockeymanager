/**
 * The lineup at every dot (faceoff.ts) against the painted marks, and whole games of the agent engine: at each drop
 * both centres are behind their marks, square down the rink, the wingers on their own side of the hash marks and
 * nobody is on top of anybody.
 */
import { describe, expect, it } from 'vitest'
import type { FrameEvent, Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { agentSimGame } from './agentSim'
import { faceoffFacing, faceoffLineup } from './faceoff'
import { ALL_DOTS_FT, boardsClamp } from './rink'

const gap = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y)

describe('faceoff lineup', () => {
  it('puts ten men on their marks at all nine dots, nobody within arm\'s reach of another, nobody else in the circle', () => {
    for (const dot of ALL_DOTS_FT) for (const [nf, nd] of [[2, 2], [1, 2], [3, 1], [3, 2]] as const) {
      const H = faceoffLineup(1, dot, nf, nd)
      const A = faceoffLineup(-1, dot, 2, 2)
      // the centres either side of the dot, on its line, toes behind the L-marks (2 ft)
      expect(H.centre.x).toBeLessThan(dot.x - 2.9)
      expect(A.centre.x).toBeGreaterThan(dot.x + 2.9)
      expect(Math.abs(H.centre.x - dot.x)).toBeLessThan(4)
      expect(H.centre.y).toBe(dot.y)
      const others = [...H.forwards, ...H.defence, ...A.forwards, ...A.defence]
      for (const p of others) {
        expect(gap(p, dot)).toBeGreaterThan(15.5)
        expect(boardsClamp(p.x, p.y, 2.5).hit).toBe(false)
      }
      const all = [H.centre, A.centre, ...others]
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(gap(all[i]!, all[j]!)).toBeGreaterThan(4)
      // each hash mark has a man of both sides on it, on his own side
      for (const s of [-1, 1]) {
        const on = (l: typeof H) => [...l.forwards, ...l.defence].find((p) => Math.abs(p.y - (dot.y + s * 16.5)) < 0.1 && Math.abs(p.x - dot.x) < 5)
        expect(on(A)!.x - dot.x).toBeGreaterThan(2.96)
        if (nf >= 2 || dot.x < -30) expect(on(H)!.x - dot.x).toBeLessThan(-2.96)
      }
    }
  })

  // Max's drawing, 2026-12-25: one defenceman behind the centre, the other on their inside winger, a forward in the slot, nobody at the far post
  it('sets the own-zone draw as drawn, the same at both dots and for both sides', () => {
    for (const a of [1, -1]) for (const y of [22, -22]) for (const [nf, nd] of [[2, 2], [1, 2], [3, 1], [3, 2]] as const) {
      const dot = { x: -69 * a, y }
      const l = faceoffLineup(a, dot, nf, nd)
      const them = faceoffLineup(-a, dot, 2, 2)
      const inside = them.forwards[1]!
      expect(Math.abs(inside.y)).toBeLessThan(6)
      const behind = l.defence[0]!
      expect(Math.abs(behind.y - dot.y)).toBeLessThan(3)
      expect((l.centre.x - behind.x) * a).toBeGreaterThan(10)
      // their inside winger has one man shoulder to shoulder with him: a defenceman when there are two
      const on = nd >= 2 ? l.defence[1]! : l.forwards[1]!
      expect(gap(on, inside)).toBeLessThan(7.5)
      // a forward in the slot, between that man and the middle, and nobody low at the net
      if (nf >= 2) {
        const slot = nd >= 2 ? l.forwards[1]! : l.forwards[2]!
        expect(Math.abs(slot.y)).toBeLessThan(2)
        expect((slot.x + 89 * a) * a).toBeGreaterThan(12)
      }
      for (const p of [...l.forwards, ...l.defence]) expect(gap(p, { x: -89 * a, y: 0 })).toBeGreaterThan(12)
      // the same picture mirrored
      const m = faceoffLineup(a, { x: dot.x, y: -y }, nf, nd)
      l.forwards.forEach((p, i) => expect(m.forwards[i]).toEqual({ x: p.x, y: -p.y }))
      l.defence.forEach((p, i) => expect(m.defence[i]).toEqual({ x: p.x, y: -p.y }))
    }
  })

  it('squares a centre down the rink and a winger up the ice, not at the dot', () => {
    const dot = { x: -69, y: 22 }
    const l = faceoffLineup(1, dot, 2, 2)
    const c = faceoffFacing(1, dot, l.centre, true)
    expect(Math.atan2(c.y - l.centre.y, c.x - l.centre.x)).toBeCloseTo(0)
    for (const p of [l.forwards[0]!, l.defence[1]!]) {
      const f = faceoffFacing(1, dot, p, false)
      expect(Math.abs(Math.atan2(f.y - p.y, f.x - p.x))).toBeLessThan(Math.PI / 6)
    }
  })

  it('drops the puck with everybody set, a whole game', () => {
    const data = generateLeague({ seed: 99 })
    const resolve = (id: PlayerId): Player => data.players.get(id)!
    const team = (i: number) => data.teams.get(data.league.teams[i]!)!
    let n = 0
    const bad: string[] = []
    for (let i = 0; i < 1; i++) {
      const out = agentSimGame(team(i), team(i + 1), resolve, { seed: 900 + i })
      let f: FrameEvent | null = null
      for (const e of out.stream) {
        if (e.type === 'frame') f = e
        if (e.type !== 'faceoff' || !f) continue
        n++
        const dot = { x: e.pos.x * 100, y: e.pos.y * 42.5 }
        const men = [...f.home, ...f.away].map((s) => ({ id: s.player, x: s.pos.x * 100, y: s.pos.y * 42.5, f: s.facing ?? 0 }))
        const W = men.find((m) => m.id === e.winner)!
        const L = men.find((m) => m.id === e.loser)!
        const why: string[] = []
        if (gap(W, L) < 6 || gap(W, L) > 8.2) why.push(`centres ${gap(W, L).toFixed(1)} ft apart`)
        for (const c of [W, L]) {
          if (Math.abs(c.y - dot.y) > 0.6) why.push(`a centre ${(c.y - dot.y).toFixed(1)} ft off the line`)
          if (Math.cos(c.f) * Math.sign(dot.x - c.x) < 0.94) why.push('a centre not square')
        }
        for (let a = 0; a < men.length; a++) for (let b = a + 1; b < men.length; b++) if (gap(men[a]!, men[b]!) < 3) why.push(`two men ${gap(men[a]!, men[b]!).toFixed(1)} ft apart`)
        if (why.length) bad.push(`g${i} P${e.period} ${e.t.toFixed(0)}: ${why.join(', ')}`)
      }
    }
    expect(n).toBeGreaterThan(30)
    expect(bad.length / n, bad.slice(0, 8).join('\n')).toBeLessThanOrEqual(0.02)
  }, 120000)
})
