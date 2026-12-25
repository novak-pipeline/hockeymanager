import { expect, it } from 'vitest'
import { SteadyPace } from './steadyPace'

/** A screen of `hz` with pictures of `cost(s)` ms: how many refreshes each picture stood for. */
function play(pace: SteadyPace, hz: number, secs: number, cost: (s: number) => number, from = 0): { stood: number[]; share: number[] } {
  const r = 1000 / hz, stood: number[] = [], share: number[] = []
  let last = -1
  for (let k = Math.round((from * 1000) / r); k * r < (from + secs) * 1000;) {
    const t = k * r
    if (!pace.due(t)) { k++; continue }
    const ms = cost(t / 1000)
    pace.done(ms)
    if (last >= 0) { stood.push(k - last); share.push(pace.share) }
    last = k
    k += Math.max(1, Math.ceil(ms / r))
  }
  return { stood, share }
}

it('leaves a 60 Hz screen alone', () => {
  const pace = new SteadyPace(), { stood } = play(pace, 60, 20, () => 8)
  expect(pace.share).toBe(1)
  expect(new Set(stood.slice(40))).toEqual(new Set([1]))
})

it('draws 8 ms pictures evenly on a 240 Hz screen: 80 a second, not two and three refreshes in turn', () => {
  const pace = new SteadyPace(), { stood } = play(pace, 240, 60, (s) => 7.6 + (Math.sin(s * 97) > 0 ? 1.2 : 0))
  expect(pace.share).toBe(3)
  expect(new Set(stood.slice(40))).toEqual(new Set([3]))
})

it('takes 120 when the pictures are quick enough, and does not try 240 when they are not', () => {
  const pace = new SteadyPace()
  play(pace, 240, 60, () => 5)
  expect(pace.share).toBe(2)
})

it('gives way when the pictures get dearer, comes back when they are cheap again, and not at once', () => {
  const pace = new SteadyPace()
  play(pace, 240, 30, () => 5)
  play(pace, 240, 10, () => 9.5, 30)
  expect(pace.share).toBe(3)
  play(pace, 240, 15, () => 5, 40)
  expect(pace.share).toBe(3)
  play(pace, 240, 60, () => 5, 55)
  expect(pace.share).toBe(2)
})

it('changes rarely when the load comes and goes', () => {
  const pace = new SteadyPace(), { share } = play(pace, 240, 600, (s) => (s % 40 < 8 ? 9.5 : 5))
  let changes = 0
  for (let i = 1; i < share.length; i++) if (share[i] !== share[i - 1]) changes++
  expect(changes).toBeLessThan(14)
})

it('needs no finding out on a screen that is known, and none of its pictures is left out at 60 Hz', () => {
  const { stood } = play(new SteadyPace({ refresh: 1000 / 60, share: 1 }), 60, 5, () => 8)
  expect(new Set(stood)).toEqual(new Set([1]))
  expect(new Set(play(new SteadyPace({ refresh: 1000 / 240, share: 3 }), 240, 5, () => 8).stood)).toEqual(new Set([3]))
})

it('gets over a window moved to a slower or a faster screen', () => {
  const pace = new SteadyPace({ refresh: 1000 / 240, share: 3 })
  expect(new Set(play(pace, 60, 20, () => 8).stood.slice(40))).toEqual(new Set([1]))
  // (sixty a second at first; back to eighty within the minute)
  expect(new Set(play(pace, 240, 60, () => 8, 21).stood.slice(-400))).toEqual(new Set([3]))
})

it('never chooses fewer than sixty', () => {
  const pace = new SteadyPace()
  play(pace, 240, 60, () => 30)
  expect(pace.share).toBe(4)
  const other = new SteadyPace()
  play(other, 144, 60, () => 30)
  expect(other.share).toBe(2)
})

it('costs a PC that cannot keep up not one picture', () => {
  for (const ms of [18, 24, 42]) {
    const { stood } = play(new SteadyPace({ refresh: 1000 / 240, share: 4 }), 240, 20, (s) => ms + (Math.sin(s * 97) > 0 ? 3 : 0))
    // (each drawn at the first refresh after the one before it was done)
    expect(Math.max(...stood)).toBe(Math.ceil((ms + 3) / (1000 / 240)))
    expect(new Set(stood)).toEqual(new Set([Math.ceil(ms / (1000 / 240)), Math.ceil((ms + 3) / (1000 / 240))]))
  }
})
