import { describe, expect, it } from 'vitest'
import { bladeAim, HABITS, engagement, newHabits, ownNumber, postureHip, postureLean, splitLook, stepHabits, strideSurge, wantPosture, type HabitInput } from './skaterHabits'
import { followStep, type Spring } from './springs'
import { newSkateEffort, stepSkateEffort } from './skateEffort'

const base: HabitInput = { drive: 0, speedFt: 12, puckFt: 70, puckAheadFt: 70, involved: false, foeFt: 40, job: 'free', backward: 0, dead: false, watch: 0, mark: null }
const run = (id: string, over: Partial<HabitInput>, secs: number, s = newHabits(id)) => {
  for (let t = 0; t < secs; t += 1 / 60) stepHabits(s, { ...base, ...over }, 1 / 60)
  return s
}
const ids = Array.from({ length: 40 }, (_, k) => `p${k}`)

describe('skater habits', () => {
  it('stands tall gliding off the play, medium when ready, low driving at the puck', () => {
    const rest = wantPosture(base, engagement(base), 0.5)
    const ready = { ...base, puckFt: 12, puckAheadFt: 12 }
    const battle = { ...ready, puckFt: 4, drive: 1 }
    expect(rest).toBeGreaterThan(0.85)
    expect(wantPosture(ready, engagement(ready), 0.5)).toBeGreaterThan(0.3)
    expect(wantPosture(ready, engagement(ready), 0.5)).toBeLessThan(0.75)
    expect(wantPosture(battle, engagement(battle), 0.5)).toBeLessThan(0.15)
    expect(postureLean(0)).toBeGreaterThan(postureLean(1) + 0.5)
    expect(postureHip(1, 3)).toBeGreaterThan(postureHip(0, 3))
    expect(postureHip(1, 3)).toBeLessThan(3) // a leg never locks
  })

  it('drops quicker than it rises', () => {
    const s = run('a', {}, 3)
    const top = s.posture[0]
    run('a', { involved: true, puckFt: 3, drive: 1 }, 0.3, s)
    const fell = top - s.posture[0]
    const low = run('a', { involved: true, puckFt: 3, drive: 1 }, 3, s).posture[0]
    run('a', {}, 0.3, s)
    expect(fell).toBeGreaterThan((s.posture[0] - low) * 1.5)
  })

  it('has both hands on and the blade down within a third of a second of a pass being on its way', () => {
    for (const id of ids) {
      const s = run(id, { dead: true }, 3)
      run(id, { involved: true }, 0.34, s)
      expect(Math.max(s.raise[0], s.oneHand[0])).toBeLessThan(0.15)
    }
  })

  it('men differ, by who they are and not by chance', () => {
    const off = ids.map((id) => run(id, { puckFt: 28, puckAheadFt: 28 }, 3))
    const one = off.filter((s) => s.raise[0] > 0.5).length
    expect(one).toBeGreaterThan(4)
    expect(one).toBeLessThan(36)
    expect(ids.map((id) => run(id, { puckFt: 28, puckAheadFt: 28 }, 3).raise[0])).toEqual(off.map((s) => s.raise[0]))
    expect(ownNumber('p1', 1)).not.toBe(ownNumber('p1', 2))
  })

  it('keeps both hands on the stick unless he is in a full sprint', () => {
    for (const id of ids) {
      for (const over of [{}, { dead: true }, { speedFt: 14, drive: 1 }, { speedFt: 24, drive: 0 }, { speedFt: 24, drive: 1, involved: true }]) {
        expect(run(id, over, 3).oneHand[0]).toBeLessThan(0.01)
      }
      const s = run(id, { speedFt: 24, drive: 1 }, 2)
      expect(s.oneHand[0]).toBeGreaterThan(0.9)
      run(id, { speedFt: 12 }, 2, s)
      expect(s.oneHand[0]).toBeLessThan(0.05)
    }
  })

  it('takes one hand off to poke at the carrier he is backing up in front of, however near the puck is', () => {
    for (const id of ids) {
      const s = run(id, { speedFt: 14, backward: 1, puckFt: 9, puckAheadFt: 8, guard: true }, 3)
      expect(s.oneHand[0]).toBeGreaterThan(0.9)
      run(id, { speedFt: 14, backward: 1, puckFt: 9, puckAheadFt: 8 }, 2, s)
      expect(s.oneHand[0]).toBeLessThan(0.05)
    }
  })

  it('men lay their blades differently off the puck, and in front of them when they work', () => {
    const rest = ids.map((id) => bladeAim(ownNumber(id, 2), 0, 0, 0, 1))
    expect(Math.max(...rest) - Math.min(...rest)).toBeGreaterThan(0.8)
    for (const id of ids) expect(Math.abs(bladeAim(ownNumber(id, 2), 0, 1, 1, 1))).toBeLessThan(0.2)
    for (const id of ids) for (const look of [-1, 0, 1]) for (const work of [0, 0.5, 1]) expect(bladeAim(ownNumber(id, 2), look, work, work, 1)).toBeGreaterThan(0.15) // no lance
    expect(bladeAim(0.3, 1, 0, 0, 1)).toBeGreaterThan(bladeAim(0.3, -1, 0, 0, 1))
    expect(bladeAim(0.3, 1, 0, 0, -1)).toBeLessThan(bladeAim(0.3, -1, 0, 0, -1))
  })

  it('does not fidget: a stick that has just come down stays down a while, whatever the puck does', () => {
    const s = newHabits('p3')
    let was = s.up.on
    let downAt = -Infinity
    let ups = 0
    for (let i = 0; i < 1200; i++) {
      stepHabits(s, { ...base, puckFt: 24 + 9 * Math.sin(i / 9), puckAheadFt: 60 }, 1 / 60)
      if (was && !s.up.on) downAt = i / 60
      if (!was && s.up.on) {
        ups++
        expect(i / 60 - downAt).toBeGreaterThan(HABITS.looseHoldS - 0.05)
      }
      was = s.up.on
    }
    expect(ups).toBeGreaterThan(1)
  })

  it('looks at the play within what a neck and back can do, and keeps its side when the play is behind him', () => {
    const s = run('a', { watch: 2.5 }, 1)
    expect(s.look[0]).toBeLessThanOrEqual(HABITS.chestMax + HABITS.neckMax + 1e-6)
    run('a', { watch: -3.1 }, 1, s)
    expect(s.look[0]).toBeGreaterThan(1)
    for (const a of [-1.5, -0.4, 0.4, 1.5]) {
      const { chest, neck } = splitLook(a, 1)
      expect(Math.abs(chest)).toBeLessThanOrEqual(HABITS.chestMax)
      expect(Math.abs(neck)).toBeLessThanOrEqual(HABITS.neckMax)
    }
    expect(splitLook(1.5, 0).chest).toBe(0)
  })

  it('glances at the man he covers once that man has moved, then back to the puck', () => {
    const s = newHabits('a')
    let looked = 0
    for (let i = 0; i < 180; i++) {
      stepHabits(s, { ...base, job: 'cover', watch: 0.8, mark: { yaw: -1, x: i * 0.2, z: 0 } }, 1 / 60)
      if (s.look[0] < -0.5) looked++
    }
    expect(looked).toBeGreaterThan(10)
    expect(looked).toBeLessThan(120)
  })

  it('starts every change over a few frames, never at full force in one, and does not overshoot', () => {
    const s: Spring = [1, 0]
    let v = 0
    let least = 1
    for (let i = 0; i < 120; i++) {
      followStep(s, 0, HABITS.dropHl, 1 / 60, HABITS.posturePush)
      expect(Math.abs(s[1] - v) * 60).toBeLessThanOrEqual(HABITS.posturePush + 1e-6)
      v = s[1]
      least = Math.min(least, s[0])
      if (i === 24) expect(s[0]).toBeLessThan(0.2) // down within 0.4 s all the same
    }
    expect(least).toBeGreaterThan(-0.02)
    expect(Math.abs(s[0])).toBeLessThan(0.01)
  })

  it('after a whistle no two men have to stand the same: some upright, some bent, looking different ways', () => {
    const men = ids.map((id) => run(id, { dead: true, speedFt: 0 }, 4))
    const tall = men.map((s) => s.posture[0])
    const look = men.map((s) => s.look[0])
    expect(Math.max(...tall) - Math.min(...tall)).toBeGreaterThan(0.25)
    expect(Math.max(...look) - Math.min(...look)).toBeGreaterThan(1)
    expect(tall.filter((x) => x > 0.75).length).toBeGreaterThan(20)
  })

  it('the surge adds up to nothing over a push and never leaves the sim by more than its bound', () => {
    let sum = 0
    for (let i = 0; i < 100; i++) {
      const o = strideSurge((Math.PI * i) / 100, 1)
      expect(Math.abs(o)).toBeLessThanOrEqual(HABITS.surgeFt)
      sum += o
    }
    expect(Math.abs(sum)).toBeLessThan(1e-9)
    expect(Math.abs(strideSurge(1, 0))).toBe(0)
  })

  it('a man who holds his speed pushes, glides and pushes again; a man slowing down only glides', () => {
    const steady = newSkateEffort()
    let on = 0
    let starts = 0
    let was = false
    for (let i = 0; i < 1200; i++) {
      const d = stepSkateEffort(steady, 15, 0, 1 / 60, 0.5) > 0.35
      if (d) on++
      if (d && !was) starts++
      was = d
    }
    expect(on / 1200).toBeGreaterThan(0.15)
    expect(on / 1200).toBeLessThan(0.7)
    expect(starts).toBeGreaterThan(3)
    const slowing = newSkateEffort()
    let most = 0
    for (let i = 0; i < 120; i++) most = Math.max(most, stepSkateEffort(slowing, 20 - i * 0.07, 0, 1 / 60, 0.5))
    expect(most).toBeLessThan(0.3)
  })
})
