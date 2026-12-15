import { describe, expect, it } from 'vitest'
import type { InjuryEvent, Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { rollInGameInjury } from '@engine/shared/inGameInjury'
import { agentSimGame } from './agentSim'

const data = generateLeague({ seed: 99 })
const res = (id: PlayerId): Player => data.players.get(id)!
const t = data.league.teams
const play = (i: number, seed: number) => agentSimGame(data.teams.get(t[i]!)!, data.teams.get(t[i + 1]!)!, res, { seed })

describe('a man hurt in a watched game', () => {
  it('goes down on the ice, play is stopped, he leaves through the bench door and does not come back', () => {
    let n = 0
    for (let seed = 5000; n < 4; seed++) {
      const plan = rollInGameInjury(seed)
      if (!plan) continue
      n++
      const out = play(n, seed)
      const inj = out.stream.filter((e): e is InjuryEvent => e.type === 'injury' && e.cause !== 'fight')
      expect(inj).toHaveLength(1)
      const e = inj[0]!
      expect((e.period - 1) * 1200 + e.t).toBeGreaterThanOrEqual(plan.atSecond - 1)
      expect(out.playerStats.get(e.player)!.leftGame).toBe(true)
      const frames = out.stream.filter((f) => f.type === 'frame')
      const him = (f: (typeof frames)[number]) => f.type === 'frame' ? [...f.home, ...f.away].find((s) => s.player === e.player) : undefined
      // on the ice when it happens, and lying there until he gets up
      const down = frames.filter((f) => f.playT! > e.playT! + 0.3 && f.playT! < e.playT! + (e.riseS ?? 3) - 0.3)
      expect(down.length).toBeGreaterThan(5)
      for (const f of down) expect(him(f)?.act).toBe('down')
      if (e.offS === undefined) continue
      expect(e.whistleS!).toBeLessThan(16)
      expect(e.riseS! - e.whistleS!).toBeGreaterThan(2)
      const drop = out.stream.find((f) => f.type === 'faceoff' && f.playT! > e.playT!)!
      expect(drop.playT!).toBeGreaterThan(e.playT! + e.offS)
      for (const f of frames) if (f.playT! > e.playT! + e.offS + 0.6) expect(him(f)).toBeUndefined()
    }
  }, 120000)

  it('the same seed is the same injury, and a game whose plan has none has no such event', () => {
    const inj = (seed: number) => JSON.stringify(play(1, seed).stream.filter((e) => e.type === 'injury'))
    let hurt = 5000
    while (!rollInGameInjury(hurt)) hurt++
    let quiet = 5000
    while (rollInGameInjury(quiet)) quiet++
    expect(inj(hurt)).toBe(inj(hurt))
    expect(play(1, quiet).stream.some((e) => e.type === 'injury' && e.cause !== 'fight')).toBe(false)
  }, 120000)
})
