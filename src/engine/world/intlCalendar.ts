/**
 * THE INTERNATIONAL CALENDAR — which tournaments a season holds, and when.
 *
 * One source of truth for the career's clock, the calendar's painted windows
 * and the World screen's "coming up" table. Everything is a day index on the
 * season's match-day clock (day 1 = Oct 1 of the season's opening year), the
 * same clock the NHL schedule, the playoffs and (converted from its dated
 * stages) the summer all read, so an event is placed once and every phase
 * agrees on it:
 *
 *   World Juniors       named Dec 15   plays Dec 26 – Jan 5     every season
 *   Olympics            named Jan 18   plays ~Feb 8 (17-day NHL pause)   2025-26, 2029-30, …
 *   Nations Cup         named Jan 18   plays ~Feb 8 (10-day NHL pause)   2027-28, 2031-32, …
 *   U18 Worlds          named Apr 16   plays Apr 23 – May 3     every season
 *   World Championship  named May 5    plays May 15 – May 31    every season, Olympic years too
 *   Summer U18 Cup      named Jul 5    plays Aug 4 – Aug 9      every summer
 *
 * The spring and summer events fall after the regular season. The playoffs
 * keep the match-day clock running, and the summer's dated stages convert onto
 * it (Career.intlClockDay), so an event fires at its date whichever phase the
 * career is in. The summer clock jumps (Jul 8 → Sep 15), so the August event
 * is played the moment the clock passes it (its squads are named during free
 * agency, so the World screen shows them first); the career dates its news on the
 * real days.
 *
 * Pure: no career state.
 */
import type { IntlEventKind } from '@domain'
import { INTL_NAMES, SENIOR_EVENT_DAY, WJC_DAY, seniorEventFor } from './international'
import { INTL_LENGTH_DAYS } from './intlStages'

export interface IntlCalendarEntry {
  kind: IntlEventKind
  /** The season the event belongs to (the year the season OPENS in). */
  year: number
  /** "2026 U18 Worlds" — the calendar year the tournament finishes in. */
  label: string
  /** Day index squads are announced. */
  selectionDay: number
  /** Day index of the opening game. */
  startDay: number
  /** Day index of the final. */
  finalDay: number
}

const DAY_MS = 86_400_000

/** Day index (Oct 1 of `seasonYear` = 1) of an ISO date. */
export function dayIndexOfISO(seasonYear: number, iso: string): number {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number]
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(seasonYear, 9, 1)) / DAY_MS) + 1
}

/** Day index of month/day in the calendar year after the season opens. */
function springDay(seasonYear: number, month: number, day: number): number {
  return Math.round((Date.UTC(seasonYear + 1, month - 1, day) - Date.UTC(seasonYear, 9, 1)) / DAY_MS) + 1
}

/** Calendar-year label for a season's event: every one finishes in year+1. */
export function intlEventLabel(kind: IntlEventKind, seasonYear: number): string {
  return `${seasonYear + 1} ${INTL_NAMES[kind]}`
}

/** The events of one season, in the order they are played. `hasWorld` false
 *  (a single-league DB with no world to pick from) → none. */
export function intlCalendar(seasonYear: number, hasWorld = true): IntlCalendarEntry[] {
  if (!hasWorld) return []
  const out: IntlCalendarEntry[] = []
  const add = (kind: IntlEventKind, selectionDay: number, startDay: number): void => {
    out.push({ kind, year: seasonYear, label: intlEventLabel(kind, seasonYear), selectionDay, startDay, finalDay: startDay + INTL_LENGTH_DAYS[kind] })
  }
  add('worldJuniors', WJC_DAY - 11, WJC_DAY)
  const senior = seniorEventFor(seasonYear)
  if (senior) add(senior, SENIOR_EVENT_DAY - 21, SENIOR_EVENT_DAY)
  add('u18Worlds', springDay(seasonYear, 4, 16), springDay(seasonYear, 4, 23))
  add('worldChampionship', springDay(seasonYear, 5, 5), springDay(seasonYear, 5, 15))
  add('u18Summer', springDay(seasonYear, 7, 5), springDay(seasonYear, 8, 4))
  return out
}

/** One season's entry for an event kind, if it is held that season. */
export function intlEntry(seasonYear: number, kind: IntlEventKind): IntlCalendarEntry | null {
  return intlCalendar(seasonYear).find((e) => e.kind === kind) ?? null
}

/** Under-18 events are draft scouting stops. */
export function isU18Event(kind: IntlEventKind): boolean {
  return kind === 'u18Worlds' || kind === 'u18Summer'
}

/** Youth events (no NHL regulars, an age cap). */
export function isYouthEvent(kind: IntlEventKind): boolean {
  return kind === 'worldJuniors' || isU18Event(kind)
}
