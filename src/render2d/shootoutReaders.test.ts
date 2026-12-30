/** Live and archived shootout playback checks. */
import { expect, it } from 'vitest'
import { team, tied } from '@engine/agent/shootoutFixture'
import { buildMatchIndex, computeMatchStats } from '@render2d/matchday/matchStats'
import { buildHighlights, thirdGoals } from '@render2d/highlights'
import { LiveBoxScoreBuilder } from '@render2d/liveBoxScore'
import { MatchTimeline } from '@render2d/timeline'
import { goalReplayPackage } from '@render2d/broadcast/replayPackage'
import { buildGameFlow } from '../renderer/lib/gameFlow'

it('reads old and new finals without a player goal, replay, hat or momentum shot', () => {
  for (const watched of [false, true]) {
    const { out: { stream } } = tied(1, watched)
    const homePlayerIds = team(1).roster
    const stats = computeMatchStats(buildMatchIndex({ stream, homePlayerIds, playerNames: {}, homeAbbr: 'H', awayAbbr: 'A', userIsHome: true }))
    expect(stats.shootoutWinner).toBeTruthy()
    expect(stats.shots).toHaveLength(0)
    expect(stats.players).toHaveLength(0)
    expect(buildGameFlow(stream, id => homePlayerIds.some(p => p === id)).shots).toHaveLength(0)
    const goal = stream.at(-2)!
    expect(thirdGoals([goal, goal, goal])).toHaveLength(0)
    expect(goalReplayPackage(stream, goal.playT ?? 3900, { extraAngles: true })).toEqual([])
    if (watched) expect(buildHighlights(stream)[0]!.startAbsT).toBe(stream[4]!.playT)
  }
})

it('ends the last shift at the OT horn in both live tables', () => {
  const { out: { stream } } = tied(1, true)
  const homePlayerIds = team(1).roster
  const onIce = team(1).lines.forwards[0]!
  stream.splice(3, 0, { type: 'lineChange', t: 280, period: 4, playT: 3880, team: team(1).id, onIce })
  const live = new LiveBoxScoreBuilder({ stream, homePlayerIds, names: String, abbrs: { home: 'H', away: 'A' } })
  for (const e of stream) live.apply(e, e.playT ?? stream.at(-3)!.playT!)
  expect(live.snapshot().home.skaters.map(s => s.toi)).toEqual([20, 20, 20])
  const index = buildMatchIndex({ stream, homePlayerIds, playerNames: {}, homeAbbr: 'H', awayAbbr: 'A', userIsHome: true })
  for (const at of [3902, Infinity]) expect(computeMatchStats(index, at).players.map(s => s.toi)).toEqual([20, 20, 20])
  const timeline = new MatchTimeline(stream, id => homePlayerIds.includes(id))
  expect(timeline.clockAt(3902)).toEqual({ period: 4, text: '0:00' })
})
