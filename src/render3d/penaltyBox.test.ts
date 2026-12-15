import { expect, it } from 'vitest'
import type { GameStream } from '@domain'
import { boxPose, boxSchedule } from './penaltyBox'

const sides = new Map([['a', 'home'], ['b', 'home'], ['c', 'away']] as const)
const pen = { type: 'penalty', player: 'a', t: 10, period: 1, playT: 20, minutes: 2 }
const goal = { type: 'goal', t: 40, period: 1, playT: 55, scorer: 'c', strength: 'pp' }
const end = { type: 'frame', period: 1, t: 130, playT: 159 }
const schedule = (...events: object[]) => boxSchedule(events as GameStream, sides)

it('uses clock seconds, including across intermissions', () => {
  expect(schedule(pen, end)[0]?.end).toBe(159)
  expect(schedule({ ...pen, t: 1190, playT: 1440 }, { ...end, period: 2, t: 110, playT: 1600 })[0]?.end).toBe(1600)
})
it('releases one opposing minor per PP goal, never a major or on an even-strength goal', () => {
  const second = { ...pen, player: 'b' }
  expect(schedule(pen, second, goal, end).map(p => p.end)).toEqual([55, 159])
  expect(schedule({ ...pen, minutes: 5 }, second, goal, end).map(p => p.early)).toEqual([false, true])
  expect(schedule(pen, { ...goal, strength: 'ev' }, end)[0]?.end).toBe(159)
  expect(schedule(pen, { ...goal, scorer: 'b' }, end)[0]?.end).toBe(159)
})
it('separates the seats, leans, stands and exits through the gate', () => {
  const [a, b] = schedule(pen, { ...pen, player: 'b' }, end)
  const seat = boxPose(a!, 60, 0)
  expect(Math.abs(seat.x - boxPose(b!, 60, 0).x)).toBeGreaterThan(2)
  expect(boxPose(a!, 156, 0).look.lean).toBeGreaterThan(seat.look.lean)
  expect(boxPose(a!, 159, 0).look.standing).toBe(true)
  expect(boxPose(a!, 159.8, 0).z).toBeGreaterThan(-42.5)
})

it('starts rising on a PP goal without anticipating it', () => {
  const [p] = schedule(pen, goal, end)
  expect(boxPose(p!, 54.9, 0).look.at).toBe(0)
  expect(boxPose(p!, 55.3, 0).look.at).toBeGreaterThan(0)
  expect(boxPose(p!, 56.8, 0).z).toBeGreaterThan(-42.5)
})
