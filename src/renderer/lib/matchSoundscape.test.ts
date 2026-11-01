/**
 * The soundscape fires planned cues only in continuous live play: no SFX spam on a seek, a
 * fast-forward or a replay; the small stuff drops out when playback runs fast.
 */
import { describe, expect, it } from 'vitest'
import { MatchSoundscape, type SoundSink } from './matchSoundscape'
import type { PlannedCue, SfxKey, SfxPlan } from './sfxPlan'

function planOf(cues: Array<[number, SfxKey]>): SfxPlan {
  const c: PlannedCue[] = cues.map(([at, key]) => ({ at, key, gain: 1, x: 0, y: 0, bus: 'fx', src: 'pass', ...(key === 'whistle' ? { duck: 0.7 } : {}) }))
  c.sort((a, b) => a.at - b.at)
  return { cues: c, puckT: new Float32Array([0]), puckX: new Float32Array([0]) }
}

function sink(): SoundSink & { played: SfxKey[]; ducks: number } {
  const s = {
    played: [] as SfxKey[], ducks: 0,
    play(k: SfxKey) { s.played.push(k) },
    setCrowd() { /* level */ },
    duck() { s.ducks++ },
    chant() { /* chant */ },
  }
  return s
}

const view = { period: 1, clock: '15:00', homeScore: 0, awayScore: 0 }
// every second from 1 s to 120 s: a stick pass, and a skate stride at x.5
const cues: Array<[number, SfxKey]> = []
for (let t = 1; t <= 120; t++) { cues.push([t, 'stick_pass']); cues.push([t + 0.5, 'skate_stride']) }
cues.push([60.2, 'whistle'])

describe('match soundscape gating', () => {
  it('plays what continuous 1x playback crosses, once each', () => {
    const s = sink()
    const sc = new MatchSoundscape(planOf(cues), () => 0.3, s)
    for (let f = 0; f <= 10 * 60; f++) sc.update(f / 60, f / 60, view, true, false)
    expect(s.played.filter((k) => k === 'stick_pass').length).toBe(10)
    expect(s.played.filter((k) => k === 'skate_stride').length).toBe(9)
  })

  it('a seek, a fast-forward and a replay fire nothing they pass', () => {
    const s = sink()
    const sc = new MatchSoundscape(planOf(cues), () => 0.3, s)
    for (let f = 0; f <= 60; f++) sc.update(f / 60, f / 60, view, true, false) // 0..1 s
    const before = s.played.length
    sc.update(50, 1.1, view, true, false) // seek forward 49 s
    expect(s.played.length).toBe(before)
    // a fast-forward: the clock races but `live` is false
    for (let k = 0; k < 30; k++) sc.update(50 + k * 0.5, 1.2 + k / 60, view, false, false)
    expect(s.played.length).toBe(before)
    // a replay rewinds (backwards = resync, nothing fires), then plays not-live
    sc.update(40, 2, view, false, false)
    for (let k = 0; k < 120; k++) sc.update(40 + k / 60, 2 + k / 60, view, false, false)
    expect(s.played.length).toBe(before)
    // back live at 70 s: only what is crossed from there on
    sc.update(70, 5, view, true, false)
    for (let f = 1; f <= 60; f++) sc.update(70 + f / 60, 5 + f / 60, view, true, false)
    expect(s.played.length - before).toBe(2) // the pass at 71, the stride at 70.5
  })

  it('fast playback drops the skates and taps first, never the whistle', () => {
    const s = sink()
    const sc = new MatchSoundscape(planOf(cues), () => 0.3, s)
    // 3x: 3 game seconds per wall second
    for (let f = 0; f <= 70 * 20; f++) sc.update(f * 3 / 60, f / 60, view, true, false)
    expect(s.played.filter((k) => k === 'skate_stride').length).toBeLessThan(5) // only while the rate estimate warms up
    expect(s.played).toContain('whistle')
    expect(s.ducks).toBe(1)
  })
})
