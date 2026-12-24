/** A kept clip carries the clubs' look, so it plays in the sweaters and logos of the night. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '../../data/generate'
import { Career } from '../../engine/career/career'
import { liveIdentity } from '../../render2d/clubArt/liveIdentity'
import { isSavedReplay } from '../../render2d/playback/clip'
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
})
