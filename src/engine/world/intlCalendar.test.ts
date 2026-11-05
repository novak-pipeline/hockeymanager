/**
 * The international calendar over ten seasons: which events each season holds
 * and on which days — the real-life yearly cadence.
 */
import { describe, expect, it } from 'vitest'
import { dayToDateISO } from '@engine/career/views'
import { intlCalendar, dayIndexOfISO } from './intlCalendar'
import { SENIOR_EVENT_DAY, WJC_DAY } from './international'

describe('international calendar, 2025-26 → 2034-35', () => {
  const seasons = Array.from({ length: 10 }, (_, i) => 2025 + i)

  it('holds the right events each season', () => {
    const table = seasons.map((y) => [y, intlCalendar(y).map((e) => e.kind)])
    expect(table).toEqual([
      [2025, ['worldJuniors', 'olympics', 'u18Worlds', 'worldChampionship', 'u18Summer']],
      [2026, ['worldJuniors', 'u18Worlds', 'worldChampionship', 'u18Summer']],
      [2027, ['worldJuniors', 'nationsCup', 'u18Worlds', 'worldChampionship', 'u18Summer']],
      [2028, ['worldJuniors', 'u18Worlds', 'worldChampionship', 'u18Summer']],
      [2029, ['worldJuniors', 'olympics', 'u18Worlds', 'worldChampionship', 'u18Summer']],
      [2030, ['worldJuniors', 'u18Worlds', 'worldChampionship', 'u18Summer']],
      [2031, ['worldJuniors', 'nationsCup', 'u18Worlds', 'worldChampionship', 'u18Summer']],
      [2032, ['worldJuniors', 'u18Worlds', 'worldChampionship', 'u18Summer']],
      [2033, ['worldJuniors', 'olympics', 'u18Worlds', 'worldChampionship', 'u18Summer']],
      [2034, ['worldJuniors', 'u18Worlds', 'worldChampionship', 'u18Summer']],
    ])
  })

  it('puts each event at its real time of year, every season', () => {
    for (const y of seasons) {
      const at = (kind: string): { sel: string; start: string; end: string } => {
        const e = intlCalendar(y).find((x) => x.kind === kind)!
        return { sel: dayToDateISO(y, e.selectionDay), start: dayToDateISO(y, e.startDay), end: dayToDateISO(y, e.finalDay) }
      }
      expect(at('worldJuniors')).toEqual({ sel: `${y}-12-15`, start: `${y}-12-26`, end: `${y + 1}-01-05` })
      expect(at('u18Worlds')).toEqual({ sel: `${y + 1}-04-16`, start: `${y + 1}-04-23`, end: `${y + 1}-05-03` })
      expect(at('worldChampionship')).toEqual({ sel: `${y + 1}-05-05`, start: `${y + 1}-05-15`, end: `${y + 1}-05-31` })
      expect(at('u18Summer')).toEqual({ sel: `${y + 1}-07-05`, start: `${y + 1}-08-04`, end: `${y + 1}-08-09` })
      const senior = intlCalendar(y).find((x) => x.kind === 'olympics' || x.kind === 'nationsCup')
      if (senior) {
        expect(senior.startDay).toBe(SENIOR_EVENT_DAY)
        expect(dayToDateISO(y, senior.startDay).slice(5, 7)).toBe('02')
      }
      expect(intlCalendar(y)[0]!.startDay).toBe(WJC_DAY)
    }
  })

  it('never overlaps: each event is over before the next opens, and squads come first', () => {
    for (const y of seasons) {
      const cal = intlCalendar(y)
      for (const e of cal) {
        expect(e.selectionDay).toBeLessThan(e.startDay)
        expect(e.startDay).toBeLessThan(e.finalDay)
      }
      for (let i = 1; i < cal.length; i++) expect(cal[i]!.startDay).toBeGreaterThan(cal[i - 1]!.finalDay)
      // The summer event closes before training camp (Sep 15) — before the rollover.
      expect(cal[cal.length - 1]!.finalDay).toBeLessThan(dayIndexOfISO(y, `${y + 1}-09-15`))
      // The spring events come after the draft-year's World Juniors and before the draft (Jun 20).
      const wc = cal.find((e) => e.kind === 'worldChampionship')!
      expect(wc.finalDay).toBeLessThan(dayIndexOfISO(y, `${y + 1}-06-20`))
    }
  })

  it('labels every event by the calendar year it finishes in', () => {
    expect(intlCalendar(2025).map((e) => e.label)).toEqual([
      '2026 World Juniors', '2026 Winter Olympics', '2026 U18 Worlds', '2026 World Championship', '2026 Summer U18 Cup',
    ])
    expect(intlCalendar(2025, false)).toEqual([])
  })
})
