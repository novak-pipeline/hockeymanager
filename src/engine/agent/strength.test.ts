/**
 * Who has the power play (2026-12-24): it goes by men on the ice, not by who has a man in the box. At four on three the
 * side with four scored "shorthanded" and the other side's penalty ran on; four on four was two penalty kills.
 */
import { describe, expect, it } from 'vitest'
import type { GameStream, Player, PlayerId, Team } from '@domain'
import { generateLeague } from '@data/generate'
import { quickSimGame } from '@engine/quick/quickSim'
import { fullSimGame } from '@engine/full/fullSim'
import { agentSimGame } from './agentSim'

const data = generateLeague({ seed: 99 })
const res = (id: PlayerId): Player => data.players.get(id)!
const ids = data.league.teams
const team = (i: number): Team => data.teams.get(ids[i % ids.length]!)!

/** Goals whose label is not what the penalties in the stream say, and how many goals came with men short on both sides. */
function audit(stream: GameStream, home: Team, shift = 0): { wrong: string[]; both: number } {
  const mine = new Set<PlayerId>(home.roster)
  const box: [number[], number[]] = [[], []]
  const wrong: string[] = []
  let both = 0
  /** The quick sim decides a whole shift at once: a penalty called, run out or scored on inside it may stand either side of the goal. */
  const edge = stream.flatMap((e) => {
    const at = (e.period - 1) * 1200 + e.t
    return e.type === 'penalty' && e.minutes === 2 ? [at, at + 120] : e.type === 'goal' && e.strength === 'pp' ? [at] : []
  })
  for (const e of stream) {
    const at = (e.period - 1) * 1200 + e.t
    if (e.type === 'penalty' && e.minutes === 2) box[mine.has(e.player) ? 0 : 1].push(at + 120)
    if (e.type !== 'goal' || (e.period === 4 && e.t === 300)) continue
    const s = mine.has(e.scorer) ? 0 : 1
    for (const k of [0, 1] as const) box[k] = box[k].filter((x) => x > at)
    const own = Math.min(2, box[s].length)
    const opp = Math.min(2, box[1 - s]!.length)
    if (own > 0 && opp > 0) both++
    // (the quick sim plays the last minutes with a goalie out on their own, by the score and not the box)
    if (e.strength === 'en' || (shift && e.period === 3 && e.t > 900)) continue
    const want = opp > own ? 'pp' : own > opp ? 'sh' : 'ev'
    if (e.strength !== want && !(shift && edge.some((x) => x !== at && Math.abs(x - at) <= shift))) wrong.push(`P${e.period} ${e.t.toFixed(0)}: ${e.strength}, ${5 - own} against ${5 - opp}`)
    if (e.strength === 'pp' && box[1 - s]!.length) box[1 - s]!.splice(box[1 - s]!.indexOf(Math.min(...box[1 - s]!)), 1)
  }
  return { wrong, both }
}

describe('the strength a goal is scored at', () => {
  it('quick sim: follows the men on the ice, also with both sides short', () => {
    let both = 0
    for (let i = 0; i < 600; i++) {
      const a = audit(quickSimGame(team(i), team(i + 1 + (i % 7)), res, { seed: 9000 + i }).stream, team(i), 40)
      expect(a.wrong, `game ${i}`).toEqual([])
      both += a.both
    }
    expect(both).toBeGreaterThan(5)
  }, 120_000)

  it('watched game: the same, in both engines', () => {
    for (let i = 0; i < 12; i++) {
      expect(audit(fullSimGame(team(i), team(i + 1), res, { seed: 700 + i }).stream, team(i)).wrong, `full ${i}`).toEqual([])
      expect(audit(agentSimGame(team(i), team(i + 1), res, { seed: 700 + i }).stream, team(i)).wrong, `agent ${i}`).toEqual([])
    }
  }, 240_000)
})
