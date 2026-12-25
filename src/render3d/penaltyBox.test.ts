import { expect, it } from 'vitest'
import type { GameStream } from '@domain'
import { boxPose, boxSchedule, toBox } from './penaltyBox'
import { leaveStep } from './wayRound'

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

it('comes in, sits down and looks up at the clock; one who has been there a while just sits', () => {
  const [p] = schedule(pen, end)
  const at = (s: number) => boxPose(p!, 22 + s, 0.4, s)
  const sat = boxPose(p!, 60, 0.4)
  expect(at(0).look.standing).toBe(true)
  expect(at(0).z - sat.z).toBeGreaterThan(2)
  expect(at(1.2).look.standing).toBe(false)
  expect(at(1.2).z).toBeCloseTo(sat.z, 6)
  expect(at(1.7).look.headPitch).toBeLessThan(-0.5)
  expect(at(5)).toEqual({ ...sat, look: { ...sat.look } })
  // (no jump on the way)
  for (let s = 0; s < 4; s += 1 / 30) {
    const [a, b] = [at(s), at(s + 1 / 30)]
    expect(Math.abs(a.z - b.z)).toBeLessThan(0.3)
    expect(Math.abs(a.look.headPitch - b.look.headPitch)).toBeLessThan(0.08)
    expect(Math.abs(a.look.at - b.look.at)).toBeLessThan(0.13)
  }
})

it('a man sent off goes in by the door, from anywhere and at any speed, and never through the boards beside it', () => {
  for (const door of [-9, 9]) for (const led of [true, false]) for (const leftS of [4.5, 12]) for (let i = 0; i < 80; i++) {
    let x = -80 + (i * 37) % 160, z = -39 + (i * 23) % 78, t = 0
    if (leftS < 5 && Math.hypot(x - door, z + 42) > 45) continue
    const v = { x: 15 * Math.cos(i), z: Math.max(z < -30 ? -5 : -15, 15 * Math.sin(i)) }
    while (z > -45 && t < 20) {
      const to = toBox(x, z, door, 41, 45.5, led, leftS - t)
      leaveStep(v, to.x - x, to.z - z, to.speed, 48, 1 / 60, () => ({ x: 0, z: 0 }))
      x += v.x / 60; z += v.z / 60; t += 1 / 60
      if (z < -42.2) expect(Math.abs(x - door), `from ${i}, door ${door}`).toBeLessThan(2)
      if (led && leftS > 5 && t > 1) expect(Math.hypot(v.x, v.z)).toBeLessThan(15)
    }
    expect(t, `from ${i}, ${leftS} s left`).toBeLessThan(leftS > 5 ? 12 : 4.5)
  }
})
