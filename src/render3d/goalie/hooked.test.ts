/** The goalie the coach pulls after a goal is drawn where the game has him: off his net, over to his bench, and the backup in. */
import { afterAll, describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { GameStream, Player, PlayerId } from '@domain'
import { playAbsT } from '@domain'
import { agentSimGame } from '@engine/agent/agentSim'
import { GOALIE_HOOK } from '@engine/shared/goalieHook'
import { deadWindowsOf } from '../camera/stoppages'
import { normXtoWorld, normYtoWorld } from '../math'
import { standAt } from './footwork'
import { planNight } from './night'

const was = structuredClone(GOALIE_HOOK)
afterAll(() => { Object.assign(GOALIE_HOOK, was) })

describe('a goalie pulled after a goal', () => {
  it('skates off as he is drawn, and the backup is in his net for the draw', () => {
    Object.assign(GOALIE_HOOK, { byGoals: [0, 1, 1, 1, 1, 1, 1, 1], overFrom: -9, overFull: -8, byPeriod: [0, 1, 1, 1], byDeficit: [1, 1, 1, 1, 1] })
    const d = generateLeague({ seed: 11 }), team = (i: number) => d.teams.get(d.league.teams[i]!)!
    let seen = 0
    for (let k = 0; k < 6 && seen < 2; k++) {
      const stream: GameStream = agentSimGame(team(2 * k), team(2 * k + 1), (id: PlayerId): Player => d.players.get(id)!, { seed: 700 + k }).stream
      const dead = deadWindowsOf(stream)
      for (const e of stream) {
        if (e.type !== 'tacticChange' || e.what !== 'goalie') continue
        const at = playAbsT(e), D = dead.find((q) => at >= q.from && at <= q.to), side = e.side!
        if (!D || !stream.some((g) => g.type === 'goal' && Math.abs(playAbsT(g) - D.from) < 1.5)) continue
        // (called in between periods, he does not skate anywhere)
        const goalie = (t: number): { x: number; z: number } => {
          let p = { x: 0, y: 0 }
          for (const f of stream) if (f.type === 'frame' && playAbsT(f) <= t) p = (side === 'home' ? f.homeGoalie : f.awayGoalie).pos
          return { x: normXtoWorld(p.x), z: normYtoWorld(p.y) }
        }
        if (Math.abs(goalie(at - 0.1).x) > 45) continue
        seen++
        const ids = new Set<string>()
        for (const f of stream) if (f.type === 'frame') ids.add((side === 'home' ? f.homeGoalie : f.awayGoalie).player as string)
        const n = planNight({ stream, side, mine: (id) => ids.has(id), dead })
        for (const t of [at - 0.3, D.to - 0.3]) {
          const drawn = standAt(n.steps, n.track, t), real = goalie(t)
          expect(Math.hypot(drawn.x - real.x, drawn.z - real.z), `at ${t.toFixed(1)} of ${at.toFixed(1)}`).toBeLessThan(6)
        }
        expect(Math.abs(standAt(n.steps, n.track, D.to - 0.3).x)).toBeGreaterThan(80)
      }
    }
    expect(seen).toBeGreaterThan(0)
  }, 240000)
})
