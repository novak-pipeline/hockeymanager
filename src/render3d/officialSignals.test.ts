import { expect, it } from 'vitest'
import { signal, type Call } from './officialSignals'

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
