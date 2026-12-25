/** The scorer met at his bench: his face, nobody in front of it, and no wide camera flashing through before it. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player, PlayerId } from '@domain'
import { agentSimGame } from '@engine/agent/agentSim'
import { boardsRoom } from '../rinkShape'
import { GOAL_SEQ } from '../rink3dRenderer'
import { inTheWay, LATER_S, nearLens, type Mover } from './clearLine'
import { COMING_HOME, comingFov, comingStand } from './comingHome'
import { Director, GOAL_SHOTS } from './director'
import { clearOfOfficials, lowDotPose, StandCamera } from './directorCams'

const going = (x: number, z: number, vx: number, vz: number): Mover => ({ x, z, vx, vz, later: LATER_S.map((s) => ({ x: x + vx * s, z: z + vz * s })) })

describe('the scorer comes home to his bench', () => {
  it('the lens stands on the ice ahead of him, and he never skates into it', () => {
    for (const him of [going(70, -10, -16, 9), going(-46, -6, 5, 15), going(-50, 5, 20, 8), going(75, 20, -18, 5)]) {
      const c = comingStand(him, [])
      expect(c.cost).toBeLessThan(0.5)
      expect(boardsRoom(c.x, c.z)).toBeGreaterThan(1.9)
      for (let s = 0; s <= 3.2; s += 0.2) {
        const p = { x: him.x + him.vx! * s, z: Math.min(41, him.z + him.vz! * s) }
        const d = Math.hypot(c.x - p.x, c.z - p.z)
        expect(d).toBeGreaterThan(COMING_HOME.nearFt - 1)
        // (never further round than a three-quarter face; ten feet from the boards he turns along them)
        if (p.z < 32) expect((him.vx! * (c.x - p.x) + him.vz! * (c.z - p.z)) / (Math.hypot(him.vx!, him.vz!) * d)).toBeGreaterThan(0.5)
      }
    }
  })

  it('a teammate just ahead of him moves the lens to where he is not in front', () => {
    const him = going(60, 0, -18, 10)
    const alone = comingStand(him, [])
    const [dx, dz] = [alone.x - him.x, alone.z - him.z]
    const d = Math.hypot(dx, dz)
    const mate = going(him.x + (dx / d) * 9, him.z + (dz / d) * 9, -18, 10)
    const c = comingStand(him, [mate])
    expect(inTheWay(alone, him, [mate], 1.5)).toBeGreaterThan(0.8)
    expect(inTheWay(c, him, [mate], 1.5)).toBeLessThan(0.4)
  })

  it('he fills as much of the picture near as far, a little more as he comes', () => {
    const high = (dist: number, s: number): number => 2 * dist * Math.tan((comingFov(dist, s) * Math.PI) / 360)
    expect(high(70, 0)).toBeCloseTo(COMING_HOME.ftFrom, 1)
    expect(high(25, 3)).toBeCloseTo(COMING_HOME.ftTo, 1)
  })

  it('the shot takes over in the very picture the hug ends in (two or three of the wide camera flashed through)', () => {
    expect(GOAL_SHOTS.first).toBeLessThanOrEqual(GOAL_SEQ.bench)
    expect(GOAL_SEQ.bench - GOAL_SHOTS.first).toBeLessThan(0.05)
  })

  // Over 28 goals of four games the shot from the broadcast side had his face for 25% of the time and somebody in front of him
  // for 21%; this one 91% and 16% on the same goals, before the crowded ones are shown as a group.
  it('in real games: his face nearly all of the time, seldom anybody in front of him', () => {
    let [face, way, near, n, shots] = [0, 0, 0, 0, 0]
    for (const seed of [3, 11]) {
      const data = generateLeague({ seed })
      const g = agentSimGame(data.teams.get(data.league.teams[0]!)!, data.teams.get(data.league.teams[1]!)!, (id: PlayerId): Player => data.players.get(id)!, { seed: seed * 7 }).stream
      const d = new Director(g, 'normal')
      const tl = d['tl']
      const menAt = (t: number): Array<{ x: number; z: number }> => d['menAt'](t)
      for (const s of d.shots.filter((q) => q.view.cam === 'comingHome')) {
        const goal = d.game.goals.find((q) => s.from > q.t && s.from - q.t < 6)!
        const cam = new StandCamera('comingHome', { end: goal.end, x: 0, z: 0 })
        shots++
        for (let t = s.from; t <= s.to; t += 0.1) {
          const now = tl.sampleAt(t)!
          const i = now[goal.side === 'home' ? 'homeIds' : 'awayIds']!.findIndex((v) => (v as string) === goal.scorer)
          if (i < 0) break
          const own = goal.side === 'home' ? i : now.home.length + i
          const [soon, later] = [menAt(t + 0.1), LATER_S.map((l) => menAt(t + l))]
          const men = menAt(t).map((m, k): Mover => ({ ...m, vx: ((soon[k] ?? m).x - m.x) * 10, vz: ((soon[k] ?? m).z - m.z) * 10, later: later.map((l) => l[k] ?? m) }))
          const him = men[own]!
          const others = men.filter((_, k) => k !== own)
          const p = cam.step({ dt: 0.1, t, aspect: 16 / 9, puck: { x: 0, y: 0, z: 0 }, ahead: [], subject: him, men: others })!
          const c = { x: p.px, z: p.pz }
          const v = Math.hypot(him.vx!, him.vz!)
          n++
          // (a picture of all of them together is not one with somebody in the way)
          if (p.py === COMING_HOME.y && inTheWay(c, him, others, 1.5) > 0.5) way++
          if (nearLens(c, him, others, 1.5) > 0.3) near++
          if (v < 2 || (him.vx! * (c.x - him.x) + him.vz! * (c.z - him.z)) / (v * Math.hypot(c.x - him.x, c.z - him.z)) > 0.6) face++
        }
      }
    }
    expect(shots).toBeGreaterThan(3)
    expect(face / n).toBeGreaterThan(0.85)
    expect(way / n).toBeLessThan(0.2)
    expect(near / n).toBeLessThan(0.05)
  }, 200000)
})

describe('the low faceoff stand and the officials', () => {
  it('stays where it was planned with nobody under the lens, and moves off a referee who is', () => {
    for (const [x, z] of [[69, 22], [-69, 22], [69, -22], [-69, -22]] as const) {
      expect(clearOfOfficials(x, z, 4, [])).toBe(4)
      const p = lowDotPose(x, z, 0)
      const ref: Mover = { x: p.px + (x - p.px) * 0.35, z: p.pz + (z - p.pz) * 0.35, aside: true }
      const q = lowDotPose(x, z, clearOfOfficials(x, z, 0, [ref]))
      expect(inTheWay({ x: q.px, z: q.pz }, { x, z }, [ref], 5)).toBeLessThan(0.2)
    }
  })
})
