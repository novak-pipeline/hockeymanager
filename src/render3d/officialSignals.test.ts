import { expect, it } from 'vitest'
import { officialCalls, signal, type Call } from './officialSignals'

const call: Call = { t: 5, kind: 'penalty', name: 'holding', end: 0 }
it('raises first, then gives the infraction and eases out', () => {
  expect(signal(call, 4, false)).toBeNull()
  expect(signal(call, 5.19, false)?.weight).toBeCloseTo(0.5)
  expect(signal(call, 6, false)?.right[1]).toBe(3)
  expect(signal(call, 6, true)!.right[2]).toBeGreaterThan(signal(call, 6, false)!.right[2])
  expect(signal(call, 7, false)?.left).toBeDefined()
  expect(signal(call, 8.3, false)?.weight).toBeLessThan(0.2)
  expect(signal(call, 9, false)).toBeNull()
})
it('keeps the linesman up and points through the goal hold', () => {
  expect(signal({ ...call, kind: 'line', name: 'icing' }, 7, false)?.raised).toBe(1)
  const goal = { ...call, kind: 'goal' as const, name: '' }
  expect(signal(goal, 6, false)?.right[2]).toBe(3)
  expect(signal(goal, 7.3, false)).toBeNull()
})
it('distinguishes each call and points for an unlisted penalty', () => {
  const names = ['holding', 'hooking', 'tripping', 'highsticking', 'slashing', 'interference', 'roughing', 'boarding']
  const poses = names.map(name => signal({ ...call, name }, 7.6, false)!)
  expect(new Set(poses.map(p => JSON.stringify(p.right))).size).toBe(names.length)
  expect(poses.filter(p => p.point)).toHaveLength(1)
})

it('repeats the two strokes and releases both hands for the box point', () => {
  for (const name of ['slashing', 'hooking', 'crosschecking', 'elbowing']) {
    const at = (t: number) => signal({ ...call, name }, 5+t, false)!
    expect(at(1.68).right).toEqual(at(2.23).right)
    expect(at(1.68).right).not.toEqual(at(1.99).right)
    expect(at(3).leftWeight).toBe(0)
    expect(at(3).point).toBe(true)
  }
})
it('sweeps both arms out and brings the offside arm down to the line', () => {
  for (const name of ['washout', 'nogoal']) {
    const s = signal({ ...call, name, kind: name === 'washout' ? 'line' : 'goal' }, 6, false)!
    expect(s.right[0]).toBeLessThan(-2)
    expect(s.left![0]).toBeGreaterThan(2)
  }
  expect(signal({ ...call, kind: 'line', name: 'offside' }, 6.6, false)!.right[1]).toBeLessThan(-1)
})

it('keeps the arm up until a delayed offside clears or gets whistled', () => {
  const frame = { type: 'frame', period: 1, t: 5, delayedOffside: 'home' }
  for (const last of [{ type: 'frame' }, { type: 'whistle', reason: 'offside' }]) {
    const [cue] = officialCalls([frame, { ...last, period: 1, t: 9 }] as unknown as Parameters<typeof officialCalls>[0])
    expect(cue!.name).toBe(last.type === 'frame' ? 'washout' : 'offside')
    expect(signal(cue!, 8, false)!.raised).toBe(1)
    expect(signal(cue!, 10, false)!.raised).toBe(0)
  }
})
