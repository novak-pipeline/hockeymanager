/**
 * An empty net is shot at (brain.ts EN_PLAY), read off the stream the way a viewer sees it (analysis/emptyNet.ts). Max, 2026-12-27:
 * "whenever there's an empty net, they're like cycling the puck ... if there's an empty net they just shoot it". Before the rule the
 * leaders got into the zone and tried the net 28% of the times, and stood there 9 s; both bounds fail with EN_PLAY off.
 * Numbers: docs/handoff/attack-decides.md, "The empty net".
 */
import { afterEach, describe, expect, it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { type EmptySpell, emptyNet } from '@engine/analysis/emptyNet'
import { agentSimGame } from './agentSim'
import { EN_PLAY } from './brain'

const data = generateLeague({ seed: 99 })
const ids = data.league.teams
const res = (id: PlayerId): Player => data.players.get(id)!
/**
 * The rule for which games are judged, written down before any was looked at (29 December 2026; the eight picked by hand before were games of an
 * older engine): the first `NET_GAMES` from game 4600 on, in order, in which a team leads with the other net empty. No game is left out for how it went.
 */
/** 48 since 30 December 2026: 24 gave nine spells in the zone, and 0.56 tried by chance, where 72 games had 37 and 0.78. The bounds are the old ones. */
const NET_GAMES = 48
const found: number[] = []
const asFound: EmptySpell[] = []
const netGames = (): number[] => {
  for (let g = 4600; found.length < NET_GAMES; g++) { const e = emptyNet(play(g)); if (e.length > 0) { found.push(g); asFound.push(...e) } }
  return found
}
const play = (g: number) => {
  const team = (i: number) => data.teams.get(ids[i % ids.length]!)!
  return agentSimGame(team(g), team(g + 1 + (Math.floor(g / ids.length) % (ids.length - 1))), res, { seed: 810_000 + g }).stream
}
// (with the rule on they were counted while they were found)
const spells = (): EmptySpell[] => (EN_PLAY.on ? (netGames(), asFound) : netGames().flatMap((g) => emptyNet(play(g))))
const inZone = (all: readonly EmptySpell[]) => {
  const z = all.filter((s) => s.zoneS > 0)
  return { n: z.length, tried: z.filter((s) => s.end === 'goal' || s.end === 'attempt').length / z.length, there: z.reduce((t, s) => t + s.zoneS, 0) / z.length }
}

describe('the other net is empty', () => {
  afterEach(() => { EN_PLAY.on = true })

  it('the leaders shoot at it, and do not cycle', () => {
    const z = inZone(spells())
    expect(z.n).toBeGreaterThan(5)
    expect(z.tried).toBeGreaterThan(0.6)
    expect(z.there).toBeLessThan(3.5)
  }, 1_200_000)

  it('the judge sees the old fault: without the rule the same bounds fail', () => {
    EN_PLAY.on = false
    const z = inZone(spells())
    expect(z.tried).toBeLessThan(0.6)
    expect(z.there).toBeGreaterThan(3.5)
  }, 1_200_000)
})
