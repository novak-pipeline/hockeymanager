/** Generated teams at a tied OT boundary for engine and reader tests. */
import { generateLeague } from '@data/generate'
import { buildBoxScore } from '../career/boxScore'
import { Rng } from '../shared/rng'
import { playShootout } from './playShootout'
import { FRAME_DT } from './agentSim'
import type { PlayerId } from '@domain'
import { runGame } from '../full/fullSim'
const data = generateLeague({ seed: 99 })
export const team = (i: number) => data.teams.get(data.league.teams[i % data.league.teams.length]!)!
export const player = (id: PlayerId) => data.players.get(id)!
export function tied(seed: number, watched: boolean) {
  const home = team(seed), away = team(seed + 1)
  const rng = new Rng(seed)
  const out = runGame(home, away, player, { seed }, ctx => {
    ctx.rng = rng
    return (c, _h, _a, spec) => {
      c.stream.push({ type: 'periodEnd', period: spec.period, t: spec.lengthSeconds, playT: spec.absBase + spec.lengthSeconds })
      return { ended: false }
    }
  }, watched ? (c, h, a, p, t) => playShootout(c, h, a, p, t, seed, FRAME_DT) : undefined)
  return { out, next: rng.next(), box: buildBoxScore(out, home, away, player) }
}
