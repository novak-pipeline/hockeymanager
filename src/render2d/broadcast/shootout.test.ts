/** Broadcast time, finish geometry, camera limits and sound cues use the same stream. */
import { expect, it } from 'vitest'
import { tied, team } from '@engine/agent/shootoutFixture'
import { planFor, currentSpeed } from '../playbackDirector'
import { MatchTimeline } from '../timeline'
import { shootoutTakes, takeAt, tryMarks } from './shootout'
import { tryShape } from '../../render3d/goalie/shootout'
import { tryAngle, tryCamera } from '../../render3d/camera/shootout'
import { benchSpots } from '../../render3d/benchPeople'
import { planGameSfx } from '../../renderer/lib/sfxPlan'

const { out } = tied(1, true)
const takes = shootoutTakes(out.stream)
const homeIds = new Set(team(1).roster)
const tape = new MatchTimeline(out.stream, id => homeIds.has(id))

it('samples archived attempts without a finish and draws a goalie pose', () => {
  const stream = out.stream.map(e => {
    if (e.type !== 'shootoutEnd') return e
    const archived = { ...e }
    delete archived.finish
    return archived
  })
  const timeline = new MatchTimeline(stream, id => homeIds.has(id))
  const old = shootoutTakes(stream)
  expect(old).toHaveLength(takes.length)
  for (const take of old) {
    expect(timeline.sampleAt(take.impact)?.puck).toEqual(tape.sampleAt(take.impact)?.puck)
    expect(tryShape(take, take.impact, false).glove.p.every(Number.isFinite)).toBe(true)
  }
})

it('cuts on the first frame, reveals at impact and awards just one goal after the glide', () => {
  expect(takes.length).toBeGreaterThan(3)
  for (const a of takes) {
    const { side, round, made } = a.end
    expect(takeAt(takes, a.start)).toBe(a)
    expect(takeAt(takes, a.start - .01)).not.toBe(a)
    expect(tape.sampleAt(a.start)?.[side === 'home' ? 'homeIds' : 'awayIds']?.[0]).toBe(a.end.shooter)
    const snap = tape.sampleAt(a.start)!
    expect(Math.abs((side === 'home' ? snap.homeGoalie : snap.awayGoalie).y)).toBeGreaterThan(1)
    expect(tryMarks(takes, a.impact - .01, side, round)[round - 1]).toBe('pending')
    expect(tryMarks(takes, a.impact, side, round)[round - 1]).toBe(made ? 'made' : 'miss')
    expect(tape.scoreAt(a.impact + 2)).toEqual({ home: 0, away: 0 })
  }
  expect(tape.scoreAt(tape.duration)).toEqual({ home: out.homeGoals, away: out.awayGoals })
})

it('plays every try in all four watch modes', () => {
  for (const mode of ['key', 'extended', 'comprehensive', 'full'] as const) {
    const plan = planFor(out.stream, mode)
    for (const a of takes) for (let t = a.start; t <= a.impact + 2; t += .25) expect(currentSpeed(plan, t)).toBe(1)
  }
})

it('stays on one angle per try even in long sudden death', () => {
  const angles = Array.from({ length: 50 }, (_, i) => tryAngle(i))
  expect(angles.filter(a => a === 'shooter')).toHaveLength(2)
  expect(angles.filter(a => a === 'goalie')).toHaveLength(1)
  for (const side of ['home', 'away'] as const) expect(benchSpots(side, true).every(p => p.pose === 'standing')).toBe(true)
})

it('sounds only real attempts and only a home goal gets a horn', () => {
  const { cues } = planGameSfx(out.stream, { homeIds })
  expect(cues.some(c => c.src === 'goal')).toBe(false)
  for (const a of takes) {
    const sounds = cues.filter(c => c.src === 'shootoutEnd' && c.at >= a.start && c.at < a.impact + 2)
    expect(sounds.some(c => c.key === 'horn_goal')).toBe(a.end.side === 'home' && a.end.made)
    expect(sounds.some(c => c.key === 'shot_wrist' && c.at === a.end.releasePlayT)).toBe(!!a.end.shotType)
    expect(sounds.filter(c => c.at < a.impact).every(c => ['crowd_swell', 'shot_wrist'].includes(c.key))).toBe(true)
  }
})

it('challenges above the crease, retreats and leaves no suspended puck', () => {
  for (const a of takes) {
    const keeper = a.end.side === 'home' ? 'awayGoalie' : 'homeGoalie'
    const depth = (time: number) => 89 - Math.abs(tape.sampleAt(time)![keeper].x * 100)
    expect(depth((a.start + a.impact) / 2)).toBeGreaterThan(12)
    expect(depth(a.impact)).toBeLessThan(7)
    expect(tape.sampleAt(a.impact + .75)?.puckZ).toBe(0)
  }
})

it('raises both hands for a deciding stop only', () => {
  const a = takes.find(t => t.end.result === 'saved')!
  const after = tryShape(a, a.impact + 2, false, true)
  const ordinary = tryShape(a, a.impact + 2, false)
  for (const hand of ['glove', 'block'] as const) {
    expect(after[hand].p[1]).toBeGreaterThan(6)
    expect(ordinary[hand].p[1]).toBeLessThan(5)
  }
})

it('tightens the side shot in either direction', () => {
  for (const d of [-1, 1]) {
    expect(tryCamera('side', d, 70 * d, 0).fov).toBeLessThan(28)
  }
})
