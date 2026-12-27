import { describe, expect, it } from 'vitest'
import { normalTemp, officeMood, officeSky, type MoodInput } from './officeMood'

const base: MoodInput = { date: '2026-11-12', city: 'Boston', homeGameNext: false, streak: 'W1', inSeason: true, cupSummer: false, boxes: 0 }
const days = (from: string, n: number): string[] => [...Array(n).keys()].map((k) => new Date(Date.parse(`${from}T00:00:00Z`) + k * 86_400_000).toISOString().slice(0, 10))

describe('the day in the office', () => {
  it('is the same day every time it is asked', () => {
    for (const d of days('2026-10-01', 60)) expect(officeSky('Chicago', d)).toEqual(officeSky('Chicago', d))
  })
  it('snows in Winnipeg in January, never in Florida, never anywhere in July', () => {
    const jan = days('2027-01-01', 31), jul = days('2027-07-01', 31)
    expect(jan.some((d) => officeSky('Winnipeg', d).sky === 'snow')).toBe(true)
    expect(jan.every((d) => officeSky('Winnipeg', d).sky !== 'rain')).toBe(true)
    expect(jan.every((d) => officeSky('Florida', d).sky !== 'snow' && !officeSky('Florida', d).snowOnRoofs)).toBe(true)
    for (const c of ['Winnipeg', 'Boston', 'Florida']) expect(jul.every((d) => officeSky(c, d).sky !== 'snow' && !officeSky(c, d).snowOnRoofs)).toBe(true)
  })
  it('has all kinds of weather over a season', () => {
    const seen = new Set(days('2026-10-01', 200).map((d) => officeSky('Boston', d).sky))
    expect([...seen].sort()).toEqual(['clear', 'cloud', 'rain', 'snow'])
  })
  it('knows summer from winter', () => {
    expect(normalTemp('Winnipeg', '2027-07-15')).toBeGreaterThan(15)
    expect(normalTemp('Winnipeg', '2027-01-15')).toBeLessThan(-10)
  })
  it('turns to evening for a home game and for a losing run of three, not two', () => {
    expect(officeMood({ ...base, homeGameNext: true })).toMatchObject({ light: 'evening', tone: 'gameNight' })
    expect(officeMood({ ...base, streak: 'L3' })).toMatchObject({ light: 'evening', tone: 'skid', sun: 0 })
    expect(officeMood({ ...base, streak: 'L2' })).toMatchObject({ light: 'day', tone: 'plain' })
  })
  it('a losing run ends with the season, and a Cup summer outranks everything', () => {
    expect(officeMood({ ...base, streak: 'L5', inSeason: false }).tone).toBe('plain')
    expect(officeMood({ ...base, date: '2027-06-20', streak: 'L1', inSeason: false, cupSummer: true, boxes: 2 })).toMatchObject({ tone: 'cupSummer', light: 'day', sky: 'clear', sun: 1 })
  })
})
