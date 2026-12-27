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

  const goal = { mood: 'up', amount: 1, hold: 3, tau: 4 } as const
  const withGoal = (): SfxPlan => ({ cues: [{ at: 5, key: 'crowd_roar', gain: 1, x: 0, y: 0, bus: 'crowd', src: 'goal', moods: [goal] }], puckT: new Float32Array([0]), puckX: new Float32Array([0]) })

  it('the roar goes on dying away under the replay of the goal', () => {
    const mixes: number[] = []
    const sc = new MatchSoundscape(withGoal(), () => 0.3, { play() { /* - */ }, duck() { /* - */ }, setCrowd: (m) => { mixes.push(m.bed_roar) } })
    let w = 0
    for (; w <= 6; w += 1 / 60) sc.update(w, w, view, true, false)
    const top = Math.max(...mixes)
    expect(top).toBeGreaterThan(1.5)
    // the replay: the game clock goes back and creeps, the wall runs on
    const at = (wall: number): number => { for (; w <= wall; w += 1 / 60) sc.update(2 + (w % 1), w, view, false, false); return sc.mix!.bed_roar }
    const six = at(12), twelve = at(18), late = at(40)
    expect(six).toBeLessThan(top * 0.6)
    expect(six).toBeGreaterThan(top * 0.05) // still in the air
    expect(twelve).toBeLessThan(six)
    expect(late).toBeLessThan(0.02)
  })

  it('a jump to another part of the game leaves the last cheer behind', () => {
    const sc = new MatchSoundscape(withGoal(), () => 0.3, sink())
    let w = 0
    for (; w <= 6; w += 1 / 60) sc.update(w, w, view, true, false)
    sc.update(900, w + 0.2, view, true, false)
    expect(sc.mix!.bed_roar).toBe(0)
  })

  it('a show has the floor until it ends', () => {
    const s = sink()
    const sc = new MatchSoundscape(planOf(cues), () => 0.3, s)
    sc.startShow({ cues: [{ at: 1, key: 'lights_out', gain: 1, x: 0, y: 0, bus: 'fx' }, { at: 30, key: 'crowd_roar', gain: 1, x: 0, y: 0, bus: 'crowd' }], mood: () => ({ hush: 1 }) })
    for (let w = 0; w < 3; w += 1 / 60) { sc.showAt(w, w); sc.update(w, w, view, true, false) }
    expect(s.played).toEqual(['lights_out'])
    expect(sc.mix!.bed_hot).toBeLessThan(0.05)
    sc.endShow()
    for (let w = 3; w < 5.2; w += 1 / 60) sc.update(w, w, view, true, false)
    expect(s.played).toContain('stick_pass')
    expect(s.played).not.toContain('crowd_roar')
  })

  it('the horn and the roar of the last goal are heard though the picture has stopped, and then it quietens', () => {
    const s = sink()
    const sc = new MatchSoundscape({ cues: [
      { at: 5, key: 'whistle', gain: 1, x: 0, y: 0, bus: 'fx', src: 'whistle' },
      { at: 5.5, key: 'horn_goal', gain: 1, x: 0, y: 0, bus: 'fx', src: 'goal', moods: [goal] },
      { at: 10, key: 'crowd_roar', gain: 1, x: 0, y: 0, bus: 'crowd', src: 'gameEnd' },
    ], puckT: new Float32Array([0]), puckX: new Float32Array([0]) }, () => 0.3, s)
    let w = 0
    for (; w < 5; w += 1 / 60) sc.update(w, w, view, true, false)
    sc.update(5, w, { ...view, ended: true }, true, false) // the last report
    expect(s.played).toEqual(['whistle'])
    const idleTo = (t: number): void => { for (; w < t; w += 0.05) sc.idle(w) }
    idleTo(7)
    expect(s.played).toEqual(['whistle', 'horn_goal'])
    const loud = sc.mix!.bed_roar
    idleTo(40)
    expect(s.played).toEqual(['whistle', 'horn_goal', 'crowd_roar'])
    expect(sc.mix!.bed_roar).toBeLessThan(loud * 0.05)
  })

  it('a pause in the middle of a roar does not hold it for ever', () => {
    const sc = new MatchSoundscape(withGoal(), () => 0.3, sink())
    let w = 0
    for (; w <= 6; w += 1 / 60) sc.update(w, w, view, true, false)
    const loud = sc.mix!.bed_roar
    for (; w < 40; w += 0.1) sc.idle(w)
    expect(loud).toBeGreaterThan(1)
    expect(sc.mix!.bed_roar).toBeLessThan(0.05)
  })
})
