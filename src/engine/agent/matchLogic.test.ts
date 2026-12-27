/**
 * Match logic (2026-12-07): the goalie plays the angle and is beaten for a
 * reason, and a line change on the fly goes in ones and twos.
 * Measures and before / after: matchLogic.measure.test.ts.
 */
import { describe, expect, it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { emptyChangeRush, emptyGoalie, judgeChangeRush, judgeGoalie } from '@engine/analysis/matchLogic'
import { agentSimGame, netOpen } from './agentSim'

const data = generateLeague({ seed: 99 })
const res = (id: PlayerId): Player => data.players.get(id)!
const teams = data.league.teams
const team = (i: number) => data.teams.get(teams[i % teams.length]!)!

describe('match logic', () => {
  it('netOpen: a goalie on the line to the puck covers the middle; off it, the far side opens', () => {
    // net at x = 89 (a = 1), puck in the slot 20 ft out
    const from = { x: 69, y: 0 }
    const set = netOpen(from, 1, 86, 0, 1.9)
    expect(Math.abs(set.lo - set.hi)).toBeLessThan(1e-6)
    expect(set.lo + set.hi).toBeLessThan(set.total * 0.3)
    const off = netOpen(from, 1, 86, -2.5, 1.9)
    expect(off.hi).toBeGreaterThan(off.total * 0.4)
    expect(off.lo).toBe(0)
    expect(off.yHi).toBeGreaterThan(0.5)
    // the puck past him: only his own side is covered
    const past = netOpen({ x: 87, y: 2 }, 1, 86, -1, 1.9)
    expect(past.hi).toBeGreaterThan(past.total * 0.8)
  })

  it('every goal says how the goalie was beaten, the puck goes in where he is not, and he never turns his back', () => {
    const gl = emptyGoalie()
    let entries = 0
    let through = 0
    let shootouts = 0
    // (14 games since 2026-12-15, the bound unchanged: 6 games are ~35 goals, where one more through the middle is 3 points)
    for (let i = 0; i < 14; i++) {
      const out = agentSimGame(team(i), team(i + 1), res, { seed: 5000 + i })
      judgeGoalie(out.stream, gl)
      let lastFrame: { hg: { x: number; y: number }; ag: { x: number; y: number } } | null = null
      for (const e of out.stream) {
        if (e.type === 'goal' && e.period === 4 && e.t === 300) shootouts++ // (its winner's nominal goal, from no shot)
        if (e.type === 'frame') lastFrame = { hg: e.homeGoalie.pos, ag: e.awayGoalie.pos }
        if (e.type !== 'goal' || !e.beat || e.beat.how === 'emptyNet' || !lastFrame) continue
        // the goalie in the net it went into: where it crossed the line against where he stood
        const g = Math.sign(lastFrame.hg.x) === Math.sign(e.pos.x) ? lastFrame.hg : lastFrame.ag
        entries++
        expect(Math.abs(e.beat.y * 42.5)).toBeLessThanOrEqual(3)
        if (Math.abs(e.beat.y * 42.5 - g.y * 42.5) < 0.6) through++
      }
    }
    expect(gl.goals).toBeGreaterThan(15)
    expect(gl.by['unlabelled'] ?? 0).toBe(shootouts) // (every goal that was scored has its label; one unlabelled was let through before, two shootouts broke it)
    expect(Object.keys(gl.by).length).toBeGreaterThanOrEqual(3)
    // through his middle is the rare five-hole, not the rule
    expect(through / entries, `${through} of ${entries}`).toBeLessThan(0.25)
    expect(gl.behindFrames).toBeGreaterThan(500)
    expect(gl.backTurned).toBe(0)
  }, 300000)

  it('a change on the fly goes in ones and twos, never both defencemen at once', () => {
    const cr = emptyChangeRush()
    const isD = (id: string): boolean => res(id as PlayerId)?.position === 'D'
    for (let i = 0; i < 4; i++) judgeChangeRush(agentSimGame(team(i), team(i + 1), res, { seed: 5000 + i }).stream, cr, isD)
    expect(cr.spells).toBeGreaterThan(100)
    expect(cr.wave[3]! + cr.wave[4]! + cr.wave[5]! + cr.wave[6]!).toBe(0)
    expect(cr.bothD).toBe(0)
  }, 120000)
})
