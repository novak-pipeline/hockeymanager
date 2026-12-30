import { expect, it } from 'vitest'
import type { FightBeat, WornMark } from '@domain'
import { blowsOn } from '@domain'
import { MARK_PLACES, markedAt, type MarkedFight } from './faceMarks'

const punch = (at: number, by: 'home' | 'away', heavy = false): FightBeat => ({ at, kind: 'punch', by, hand: 'R', landed: true, ...(heavy ? { heavy } : {}) }) as FightBeat
// a first punch that opens him up: searched for, since where it lands comes out of its own time
const opens = (): number => { for (let at = 1; ; at += 0.01) if (blowsOn([punch(at, 'home', true)], 'away')[0]!.cut) return at }
const at = opens(), fight = (): MarkedFight => ({ absT: 100, home: 'h', away: 'a', beats: [punch(at, 'home', true), punch(at + 1, 'away')], boxAt: 14 })
const wet = (m: ReturnType<typeof markedAt>): number => Math.max(...m!.cuts.map((c) => c.y))
const any = (v: { x: number; y: number; z: number; w: number }[]): boolean => v.some((q) => q.x + q.y + q.z + q.w > 0)

it('nobody is marked before the punch lands, nor a man who was not in it', () => {
  expect(markedAt('a', 99, undefined, [fight()])).toBeNull()
  expect(markedAt('a', 100 + at - 0.05, undefined, [fight()])).toBeNull()
  expect(markedAt('x', 130, undefined, [fight()])).toBeNull()
})

it('blood runs while they fight, is wiped in the box, and the cut stays for the night', () => {
  const f = [fight()]
  expect(wet(markedAt('a', 113, undefined, f))).toBeGreaterThan(0.9)
  const later = markedAt('a', 400, undefined, f)!
  expect(wet(later)).toBe(0)
  expect(Math.max(...later.cuts.map((c) => c.x))).toBe(1)
  expect(later.drops).toBeGreaterThan(0)
})

it('the same moment looks the same whichever way the clock got there', () => {
  const f = [fight()], first = JSON.stringify(markedAt('a', 112, undefined, f))
  markedAt('a', 900, undefined, f); markedAt('a', 101, undefined, f)
  expect(JSON.stringify(markedAt('a', 112, undefined, f))).toBe(first)
})

it('the switch takes the blood away and leaves the bruise', () => {
  const m = markedAt('a', 113, undefined, [fight()], false)!
  expect(any(m.cuts)).toBe(false)
  expect(m.drops).toBe(0)
  expect(any(m.marks)).toBe(true)
})

it('an old mark is worn from the first minute, on its own side, with nothing fresh in the cut', () => {
  const worn: WornMark[] = [{ place: 'brow', side: 'R', force: 0.8, cut: true, days: 3 }], m = markedAt('a', 0, worn, [])!
  const k = MARK_PLACES.indexOf('brow') + MARK_PLACES.length
  expect(m.marks[k]!.y).toBeGreaterThan(0)
  expect(m.cuts[k]).toMatchObject({ y: 0, z: 0, w: 0 })
  expect(m.cuts[k]!.x).toBeGreaterThan(0)
  expect(m.drops).toBe(0)
  // (every other place is empty: a slot left at three's w = 1 would swell and dry the whole face)
  expect([...m.marks, ...m.cuts].filter((v) => v.x + v.y + v.z + v.w > 0)).toHaveLength(2)
})
