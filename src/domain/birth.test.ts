import { describe, expect, it } from 'vitest'
import { birthdayOf, lateBorn } from './birth'

describe('the day a man was born', () => {
  it('a real man has the day at the end of his photo name', () => {
    expect(birthdayOf({ id: 'x1', faceId: 'some_body_3_12_2008' })).toEqual({ month: 12, day: 3 })
    expect(birthdayOf({ id: 'x1', faceId: 'some_body_13_4_2005' })).toEqual({ month: 4, day: 13 })
  })

  it('15 September still goes this year, the 16th waits', () => {
    expect(lateBorn({ id: 'x', faceId: 'a_b_15_9_2008' })).toBe(false)
    expect(lateBorn({ id: 'x', faceId: 'a_b_16_9_2008' })).toBe(true)
    expect(lateBorn({ id: 'x', faceId: 'a_b_1_10_2008' })).toBe(true)
  })

  it('a made-up man keeps one day, by his id, spread over the year like real ones', () => {
    expect(birthdayOf({ id: 'p17', faceId: 'dhm-0090' })).toEqual(birthdayOf({ id: 'p17' }))
    const n = 20000, months = Array<number>(12).fill(0)
    let late = 0
    for (let i = 0; i < n; i++) {
      const b = birthdayOf({ id: `p${i}` })
      months[b.month - 1]!++
      if (lateBorn({ id: `p${i}` })) late++
      expect(new Date(Date.UTC(2007, b.month - 1, b.day)).getUTCDate()).toBe(b.day)
    }
    expect(months[0]! / n).toBeGreaterThan(0.09)
    expect(months[11]! / n).toBeLessThan(0.07)
    expect(late / n).toBeGreaterThan(0.16)
    expect(late / n).toBeLessThan(0.23)
  })
})
