import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player, PlayerId } from '@domain'
import { agentSimGame } from '@engine/agent/agentSim'
import { streamPeriodBases } from '@domain/streamTime'
import { MatchTimeline } from '../render2d/timeline'
import { FINAL, finalLens, finalMeet, HORN, hornMan, hornWalk, inHisNet, type Won } from './hornLook'
import { normXtoWorld as X, normYtoWorld as Z } from './math'
import { boardsRoom } from './rinkShape'

const data = generateLeague({ seed: 5 })
const home = data.teams.get(data.league.teams[0]!)!
const mine = new Set<string>(home.roster as unknown as string[])
const g = agentSimGame(home, data.teams.get(data.league.teams[1]!)!, (id: PlayerId): Player => data.players.get(id)!, { seed: 21 }).stream
const horns = [...streamPeriodBases(g).entries()].filter(([p]) => p > 1).map(([, t]) => t)
const timeline = (): MatchTimeline => new MatchTimeline(g, (id) => mine.has(id as string))

describe('the seconds after a period\'s horn', () => {
  it('goes on from the last picture without a jump, inside the boards, nobody through anybody, and toward the benches', () => {
    expect(horns.length).toBeGreaterThan(1)
    for (const horn of horns) {
      const tl = timeline()
      const last = tl.sampleAt(horn - 0.02)!
      const walk = hornWalk(last, tl.sampleAt(horn - 0.27), 0.25)
      const men = (u: number): { x: number; z: number }[] => { const s = walk(u); return [...s.home, ...s.away].map((p) => ({ x: X(p.x), z: Z(p.y) })) }
      const start = men(0)
      ;[...last.home, ...last.away].forEach((p, i) => expect(Math.hypot(X(p.x) - start[i]!.x, Z(p.y) - start[i]!.z)).toBeLessThan(0.01))
      let was = start
      const [close, first] = [Array<number>(start.length).fill(Infinity), start.map((a, i) => Math.min(...start.filter((_, j) => j !== i).map((b) => Math.hypot(a.x - b.x, a.z - b.z))))]
      for (let u = 1 / 30; u <= HORN.secs; u += 1 / 30) {
        const now = men(u)
        now.forEach((p, i) => {
          // (nobody faster than a man skates)
          expect(Math.hypot(p.x - was[i]!.x, p.z - was[i]!.z) * 30).toBeLessThan(32)
          expect(boardsRoom(p.x, p.z)).toBeGreaterThan(0.2)
          now.forEach((q, j) => { if (j !== i) close[i] = Math.min(close[i]!, Math.hypot(p.x - q.x, p.z - q.z)) })
        })
        was = now
      }
      // (two men already on top of each other at the horn part; nobody else comes closer than a body)
      close.forEach((d, i) => expect(d).toBeGreaterThan(Math.min(1.8, first[i]! * 0.7)))
      const mean = (m: { z: number }[]): number => m.reduce((a, p) => a + p.z, 0) / m.length
      expect(mean(men(4))).toBeGreaterThan(mean(start) + 4)
    }
  })

  it('is the same every time, and picks one man off it', () => {
    const horn = horns[0]!
    const make = (): ReturnType<typeof hornWalk> => { const tl = timeline(); return hornWalk(tl.sampleAt(horn - 0.02)!, tl.sampleAt(horn - 0.27), 0.25) }
    const [a, b] = [make(), make()]
    for (const u of [0.4, 1.37, 3.3]) expect(a(u)).toEqual(b(u))
    const who = hornMan(a)
    expect(who).not.toBeNull()
    expect(hornMan(b)).toBe(who)
    expect([...(a(0).homeIds ?? []), ...(a(0).awayIds ?? [])]).toContain(who)
  })

  it('the tape has the next period back when the look is over', () => {
    const horn = horns[0]!
    const tl = timeline()
    const next = tl.sampleAt(horn + 1)
    tl.setAfter({ from: horn, at: hornWalk(tl.sampleAt(horn - 0.02)!, tl.sampleAt(horn - 0.27), 0.25) })
    expect(tl.sampleAt(horn + 1)).not.toEqual(next)
    expect(tl.sampleAt(horn - 0.5)).toEqual(timeline().sampleAt(horn - 0.5))
    tl.setAfter(null)
    expect(tl.sampleAt(horn + 1)).toEqual(next)
  })
})

describe('the end of the game', () => {
  const games = [21, 22, 23, 24].map((seed) => {
    const s = agentSimGame(home, data.teams.get(data.league.teams[1]!)!, (id: PlayerId): Player => data.players.get(id)!, { seed }).stream
    const tl = new MatchTimeline(s, (id) => mine.has(id as string))
    const end = tl.sampleAt(tl.duration - 0.02)!
    const before = tl.sampleAt(tl.duration - 0.27)
    const side: Won['side'] = tl.homeFinal > tl.awayFinal ? 'home' : 'away'
    return { end, before, side, level: tl.homeFinal === tl.awayFinal }
  }).filter((q) => !q.level)

  it('the winners skate to their goalie, nobody jumps, leaves the ice or stands in another man', () => {
    expect(games.length).toBeGreaterThan(1)
    for (const { end, before, side } of games) {
      if (!inHisNet(side === 'home' ? end.homeGoalie : end.awayGoalie)) continue
      const first = hornWalk(end, before, 0.25, { side })
      const walk = hornWalk(end, before, 0.25, { side, lens: finalLens(first, { side }) })
      const men = (u: number): { x: number; z: number }[] => { const s = walk(u); return [...s.home, ...s.away].map((p) => ({ x: X(p.x), z: Z(p.y) })) }
      let was = men(0)
      const start = was.map((a, i) => Math.min(...was.filter((_, j) => j !== i).map((b) => Math.hypot(a.x - b.x, a.z - b.z))))
      const close = was.map(() => Infinity)
      for (let u = 1 / 30; u <= FINAL.last + FINAL.hold; u += 1 / 30) {
        const now = men(u)
        now.forEach((p, i) => {
          expect(Math.hypot(p.x - was[i]!.x, p.z - was[i]!.z) * 30).toBeLessThan(34)
          expect(boardsRoom(p.x, p.z)).toBeGreaterThan(0.2)
          now.forEach((q, j) => { if (j !== i) close[i] = Math.min(close[i]!, Math.hypot(p.x - q.x, p.z - q.z)) })
        })
        was = now
      }
      close.forEach((d, i) => expect(d).toBeGreaterThan(Math.min(1.8, start[i]! * 0.7)))
      const meet = finalMeet(walk, side)
      expect(meet.s).toBeGreaterThanOrEqual(FINAL.first)
      expect(meet.s).toBeLessThanOrEqual(FINAL.last + 0.11)
      const late = walk(meet.s + FINAL.hold)
      const near = late[side].filter((p) => Math.hypot(X(p.x) - meet.x, Z(p.y) - meet.z) < 9).length
      expect(near).toBeGreaterThanOrEqual(2)
    }
  })

  it('a game won by its last goal: they are on the man who scored it, and their goalie stays', () => {
    const { end, before, side } = games[0]!
    const ids = (side === 'home' ? end.homeIds : end.awayIds)!
    const scorer = ids[0] as string
    const walk = hornWalk(end, before, 0.25, { side, scorer })
    const s = walk(6)
    const him = s[side][0]!
    const mates = s[side].slice(1).filter((p) => Math.hypot(X(p.x) - X(him.x), Z(p.y) - Z(him.y)) < 14)
    expect(mates.length).toBeGreaterThanOrEqual(2)
    expect(side === 'home' ? s.homeGoalie : s.awayGoalie).toEqual(side === 'home' ? end.homeGoalie : end.awayGoalie)
  })

  it('a high shot that ended the game falls in the net, it is not on the ice at once', () => {
    const last = { ...timeline().sampleAt(horns[0]! - 0.02)!, puck: { x: 87.4 / X(1), y: 0 }, puckZ: 3.1 }
    const w = hornWalk(last, { ...last, puck: { x: 60 / X(1), y: 0 } }, 0.25, { side: 'home', scorer: last.homeIds![0] as string })
    expect(w(0).puckZ).toBeCloseTo(3.1)
    let was = 3.1
    for (let u = 1 / 60; u < 2; u += 1 / 60) {
      const h = w(u).puckZ!
      expect(h).toBeLessThanOrEqual(was)
      expect(was - h).toBeLessThan(0.3)
      was = h
    }
    expect(w(0.2).puckZ).toBeGreaterThan(2)
    expect(was).toBe(0)
  })

  it('the puck that ended the game stays in the net, and a loose one never goes through it', () => {
    const last = timeline().sampleAt(horns[0]! - 0.02)!
    const scorer = last.homeIds![0] as string
    const N = { x: X(1), y: Z(1) }
    const walk = (x: number, z: number, vx: number, vz: number, won?: Won): ((u: number) => { x: number; z: number }) => {
      const at = { ...last, puck: { x: x / N.x, y: z / N.y } }
      const w = hornWalk(at, { ...last, puck: { x: (x - vx * 0.25) / N.x, y: (z - vz * 0.25) / N.y } }, 0.25, won)
      return (u) => { const p = w(u).puck; return { x: X(p.x), z: Z(p.y) } }
    }
    for (const end of [-1, 1]) for (const z of [-2.6, 0, 2.6]) for (const vz of [-30, 0, 30]) {
      // (0.02 s short of the line, at the speed of the shot)
      const w = walk(end * 87.4, z, end * 110, vz, { side: 'home', scorer })
      for (let u = 0; u < 5; u += 1 / 60) {
        const p = w(u)
        expect(p.x * end).toBeLessThan(92.4)
        expect(Math.abs(p.z)).toBeLessThan(3)
        if (u > 0.4) expect(p.x * end).toBeGreaterThan(89)
      }
    }
    for (const end of [-1, 1]) for (const [x, z, vx, vz] of [[80, 0, 40, 0], [80, 4, 38, -8], [91, 10, 0, -40], [97, 1, -40, 0]] as const) {
      const w = walk(end * x, z, end * vx, vz)
      for (let u = 0; u < 4; u += 1 / 60) {
        const p = w(u)
        expect(p.x * end > 89 && p.x * end < 92.4 && Math.abs(p.z) < 3).toBe(false)
      }
    }
  })
})
