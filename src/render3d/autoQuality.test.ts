import { expect, it } from 'vitest'
import { AutoQuality } from './autoQuality'

/** `secs` of pictures of `dt` s with a cut every ten seconds; returns the steps taken and when. */
function play(a: AutoQuality, secs: number, dt: number, work = 5, canRise = true): Array<[number, number]> {
  const out: Array<[number, number]> = []
  for (let t = 0, k = 0; t < secs; t += dt, k++) { const s = a.step(dt, work, Math.floor(t / 10) !== Math.floor((t - dt) / 10), canRise); if (s) out.push([s, t]) }
  return out
}
const climber = (): AutoQuality => { const a = new AutoQuality(); a.climbs = true; return a }

it('steps down after about three slow seconds from the start', () => {
  for (const a of [new AutoQuality(), climber()]) {
    const s = play(a, 6, 1 / 40)
    expect(s.length).toBe(1)
    expect(s[0]![0]).toBe(-1)
    expect(s[0]![1]).toBeLessThan(4.5)
  }
})

it('sits out a burst of eight seconds on a step that ran well, and gives way to a real change', () => {
  const a = climber()
  expect(play(a, 60, 1 / 80, 5, false)).toEqual([])
  expect(play(a, 8, 1 / 40, 5, false)).toEqual([])
  expect(play(a, 30, 1 / 80, 5, false)).toEqual([])
  expect(play(a, 13, 1 / 40, 5, false).map((s) => s[0])).toEqual([-1])
})

it('comes back up at a cut after a long calm stretch, never when the pictures have no time to spare', () => {
  const a = climber()
  expect(play(a, 85, 1 / 80)).toEqual([])
  expect(play(a, 20, 1 / 80).map((s) => s[0])).toEqual([1])
  expect(play(climber(), 400, 1 / 80, 14)).toEqual([])
  expect(play(new AutoQuality(), 400, 1 / 80)).toEqual([])
})

it('does not go up and down: a step up that did not hold waits three times as long', () => {
  const a = climber()
  let ups = 0
  for (let k = 0; k < 10; k++) { if (play(a, 120, 1 / 80).some((s) => s[0] === 1)) { ups++; play(a, 20, 1 / 40) } }
  expect(ups).toBeLessThanOrEqual(3)
})
