/**
 * An empty net is shot at (brain.ts EN_PLAY), read off the stream the way a viewer sees it (analysis/emptyNet.ts). Max, 2026-12-27:
 * "whenever there's an empty net, they're like cycling the puck ... if there's an empty net they just shoot it". Before the rule the
 * leaders got into the zone and tried the net 28% of the times, and stood there 9 s; both bounds fail with EN_PLAY off.
 * Numbers: docs/handoff/attack-decides.md, "The empty net".
 */
import { afterEach, describe, expect, it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { type EmptySpell, emptyNet, emptyTries } from '@engine/analysis/emptyNet'
import { agentSimGame } from './agentSim'
import { EN_LAST, EN_PLAY } from './brain'

const data = generateLeague({ seed: 99 })
const ids = data.league.teams
const res = (id: PlayerId): Player => data.players.get(id)!
/**
 * The rule for which games are judged, written down before any was looked at (29 December 2026; the eight picked by hand before were games of an
 * older engine): the first `NET_GAMES` from game 4600 on, in order, in which a team leads with the other net empty. No game is left out for how it went.
 */
const NET_GAMES = 24
const found: number[] = []
const netGames = (): number[] => {
  for (let g = 4600; found.length < NET_GAMES; g++) if (emptyNet(play(g)).length > 0) found.push(g)
  return found
}
const play = (g: number) => {
  const team = (i: number) => data.teams.get(ids[i % ids.length]!)!
  return agentSimGame(team(g), team(g + 1 + (Math.floor(g / ids.length) % (ids.length - 1))), res, { seed: 810_000 + g }).stream
}
const spells = (): EmptySpell[] => netGames().flatMap((g) => emptyNet(play(g)))
/** Every game from 4000 to 4049, none picked: the leaders carrying it past centre at the empty net with a man back (before, eight picked by a rule: too few, one long spell decided it). */
const BACK = Array.from({ length: 50 }, (_, i) => 4000 + i)
/** The share of that time with one of theirs in the lane to the net. */
const inLane = (): number => {
  const all = BACK.map((g) => emptyTries(play(g)))
  return all.reduce((t, e) => t + e.laneS, 0) / all.reduce((t, e) => t + e.watchS, 0)
}
const inZone = (all: readonly EmptySpell[]) => {
  const z = all.filter((s) => s.zoneS > 0)
  return { n: z.length, tried: z.filter((s) => s.end === 'goal' || s.end === 'attempt').length / z.length, there: z.reduce((t, s) => t + s.zoneS, 0) / z.length }
}

describe('the other net is empty', () => {
  const was = EN_LAST.on
  afterEach(() => { EN_PLAY.on = true; EN_LAST.on = was })

  it('the leaders shoot at it, and do not cycle', () => {
    const z = inZone(spells())
    expect(z.n).toBeGreaterThan(5)
    expect(z.tried).toBeGreaterThan(0.6)
    expect(z.there).toBeLessThan(3.5)
  }, 600_000)

  it('the judge sees the old fault: without the rule the same bounds fail', () => {
    EN_PLAY.on = false
    const z = inZone(spells())
    expect(z.tried).toBeLessThan(0.6)
    expect(z.there).toBeGreaterThan(3.5)
  }, 600_000)

  it('the last man back gets between the puck and the net (EN_LAST), and did not without the rule', () => {
    EN_LAST.on = true
    expect(inLane()).toBeGreaterThan(0.63)
    EN_LAST.on = false
    expect(inLane()).toBeLessThan(0.63)
  }, 600_000)
})
