/** A kept clip carries the clubs' look, so it plays in the sweaters and logos of the night. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '../../data/generate'
import { Career } from '../../engine/career/career'
import { liveIdentity } from '../../render2d/clubArt/liveIdentity'
import { isSavedReplay, packReplay, unpackReplay } from '../../render2d/playback/clip'
import { agentSimGame } from '../../engine/agent/agentSim'
import { hatTricks } from '../../render2d/hats'
import type { Player, PlayerId } from '../../domain'
import type { WatchedGame } from '../../worker/protocol'
import { buildReplay } from './replays'

describe('buildReplay', () => {
  it('keeps each club\'s identity and colours, through the file and back', () => {
    const data = generateLeague({ seed: 7 })
    const c = new Career(data, 7, data.league.teams[0]!)
    let game = c.watchNext()
    for (let i = 0; i < 30 && !game; i++) { c.advanceDay(); game = c.watchNext() }
    expect(game).toBeTruthy()
    const made = buildReplay(game!, 3600, { name: 'Goal', from: 60, to: 70, at: 65, camera: { preset: 'broadcast' }, kits: { home: 1, away: 2 } }, 1)
    const r: unknown = JSON.parse(JSON.stringify(made))
    if (!isSavedReplay(r)) throw Error('not a replay')
    expect(r.home.colors).toEqual(game!.homeColors)
    expect(r.away.colors).toEqual(game!.awayColors)
    expect(liveIdentity(r.home.identity, r.home.name)).toEqual(liveIdentity(game!.homeIdentity, game!.homeName))
    expect(r.home.identity).toBeTruthy()
    expect(r.away.identity).toBeTruthy()
  }, 120_000) // (a whole game is played for it: slow on a busy PC)

  it('a third goal keeps the first two and the hats; any other clip is the one tape it always was', () => {
    const data = generateLeague({ seed: 7 })
    const [h, a] = [data.teams.get(data.league.teams[3]!)!, data.teams.get(data.league.teams[7]!)!]
    const { stream } = agentSimGame(h, a, (id: PlayerId): Player => data.players.get(id)!, { seed: 314 })
    const names = Object.fromEntries([...h.roster, ...a.roster].map((id) => [id as string, data.players.get(id)!.name]))
    const game = { stream, homePlayerIds: h.roster.map(String), homeName: h.name, awayName: a.name, homeAbbr: h.abbreviation, awayAbbr: a.abbreviation, homeColors: h.colors, awayColors: a.colors, playerNames: names, playerNumbers: {}, playerHands: {}, playerLetters: {} } as unknown as WatchedGame
    const { at, scorer } = hatTricks(stream, () => true)[0]!
    const ask = { name: 'x', from: at - 8, to: at + 3, at, camera: { preset: 'broadcast' }, kits: { home: 1, away: 2 } }
    const made = buildReplay(game, 9999, ask, 1)
    expect(made.parts!.map((p) => (p.kind === 'hats' ? 'hats' : p.n))).toEqual([1, 2, 3, 'hats'])
    const file = packReplay(made)
    const back = unpackReplay(file)
    if (!isSavedReplay(back)) throw Error('not a replay')
    expect(back).toEqual(JSON.parse(JSON.stringify(made)))
    // (three short tapes, none twice)
    expect(file.length).toBeLessThan(520_000)
    for (const p of back.parts!) if (p.stream) expect(p.stream.some((e) => e.type === 'goal' && e.scorer === scorer && e.tonight === p.n)).toBe(true)
    for (const p of back.parts!) for (const e of p.stream ?? []) if (e.type === 'frame') for (const m of [...e.home, ...e.away]) expect(back.names[m.player as string]).toBeTruthy()
    // an ordinary moment, and a file from before there were parts
    const plain = buildReplay(game, 9999, { ...ask, from: at + 60, to: at + 70, at: null }, 2)
    expect(plain.parts).toBeUndefined()
    expect(isSavedReplay(unpackReplay(JSON.stringify(plain)))).toBe(true)
    // a damaged part: the goal itself still plays
    const hurt = unpackReplay(file.replace('"parts":[{', '"parts":[{"x":1},{'))
    expect(isSavedReplay(hurt)).toBe(true)
    expect((hurt as { parts?: unknown }).parts).toBeUndefined()
  }, 120_000)
})
