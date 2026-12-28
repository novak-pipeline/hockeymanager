import { describe, expect, it } from 'vitest'
import type { ClubCeremony } from './clubStatus'
import { NIGHT_HELD_POOL, NIGHT_SET_POOL, NIGHT_SOON_POOL, NIGHTS_APART, nightRows, nightYears, setNights, type HomeGame } from './numberNight'

const c = (n: number, over: Partial<ClubCeremony> = {}): ClubCeremony => ({ teamId: 't', year: 2030, number: n, name: `Man ${n}`, playerId: `p${n}`, ...over })
const home = (played = 0, outdoor: number[] = []): HomeGame[] => [3, 6, 12, 19, 25, 40].map((day) => ({ id: `g${day}`, day, played: day <= played, outdoor: outdoor.includes(day) }))

describe('the night a number goes up', () => {
  it('is the home opener, and the second number waits two weeks', () => {
    const two = [c(19), c(4)]
    expect(setNights(two, home(), false)).toEqual(two)
    expect(two.map((q) => q.gameId)).toEqual(['g3', 'g19'])
    expect(setNights(two, home(), false)).toEqual([])
  })
  it('leaves the opener to a title banner, and never goes outdoors', () => {
    const a = [c(19)], b = [c(19)]
    setNights(a, home(), true); setNights(b, home(0, [3]), false)
    expect(a[0]!.gameId).toBe('g19')
    expect(b[0]!.gameId).toBe('g6')
  })
  it('moves when its game goes outdoors, and stays put otherwise', () => {
    const a = [c(19, { gameId: 'g25', reminded: true })]
    expect(setNights(a, home(12), false)).toEqual([])
    expect(setNights(a, home(12, [25]), false)).toEqual(a)
    expect(a[0]).toMatchObject({ gameId: 'g19' })
    expect(a[0]!.reminded).toBeUndefined()
  })
  it('an old save: past the opener it was held, before it the night is still to come', () => {
    const past = [c(19)], ahead = [c(19)]
    expect(setNights(past, home(6), false)).toEqual([])
    expect(past[0]).toMatchObject({ held: true })
    setNights(ahead, home(), false)
    expect(ahead[0]!.gameId).toBe('g3')
  })
  it('finds some home game even when two weeks cannot be had', () => {
    const l = Array.from({ length: 5 }, (_, i) => c(i + 1))
    setNights(l, home(), false)
    expect(new Set(l.map((q) => q.gameId)).size).toBe(5)
    expect(NIGHTS_APART).toBeGreaterThan(7)
  })
  it('counts only what he did', () => {
    const t = { games: 1012, goals: 412, points: 988, wins: 301, shutouts: 1 }
    expect(nightRows('C', t)).toEqual([['Games', '1,012'], ['Goals', '412'], ['Points', '988']])
    expect(nightRows('G', t).map((r) => r[0])).toEqual(['Games', 'Wins', 'Shutouts'])
    expect(nightYears({ firstYear: 2009, lastYear: 2027, seasons: 19 })).toBe('2009 to 2028')
    expect(nightYears({ firstYear: 2009, lastYear: 2027, seasons: 12 })).toBe('12 seasons')
  })
  it('is written three ways or more from its own slots', () => {
    for (const [pool, slots] of [[NIGHT_SET_POOL, 'name last n date opp'], [NIGHT_SOON_POOL, 'name last n date opp'], [NIGHT_HELD_POOL, 'name last n opp line']] as const) {
      const by = new Map<string, number>()
      for (const v of pool) {
        for (const m of `${v.text} ${v.text2 ?? ''}`.matchAll(/\{(\w+)\}/g)) expect(slots.split(' '), v.id).toContain(m[1])
        const k = JSON.stringify(v.conditions); by.set(k, (by.get(k) ?? 0) + 1)
      }
      for (const n of by.values()) expect(n).toBeGreaterThanOrEqual(3)
    }
  })
})
