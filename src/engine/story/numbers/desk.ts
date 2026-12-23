/** The numbers desk: what the save keeps about stories in the numbers. Everything is optional on load, so an older save simply starts with an empty desk. */
import type { NumbersFinding, NWeek } from './types'
import type { Told } from './finder'
import type { NumbersReport, ReportAsk } from './reports'

export type ClubTape = Record<string, [gp: number, pts: number, gf: number, xgf: number, ga: number, xga: number]>

export interface NumbersDesk {
  version: 1
  /** The season the tape below belongs to. */
  year: number
  /** Each club's running line, counted game by game. */
  clubs: ClubTape
  weeks: NWeek[]
  /** The public writer: what has been told, the lines used, and the pieces themselves (newest first). */
  told: Told[]
  lines: string[]
  pieces: NumbersFinding[]
  lastColumnDay: number
  /** Our analyst. */
  asks: Array<ReportAsk & { askedISO: string; dueISO: string; names: Record<string, string> }>
  reports: NumbersReport[]
  counter: number
}

/** A season has about twenty-five weeks: the pieces of the year stay readable, the ones before go. */
export const PIECES_MAX = 28
export const REPORTS_MAX = 24
export const ASKS_MAX = 3
export const TOLD_MAX = 80

export function emptyDesk(year: number): NumbersDesk {
  return { version: 1, year, clubs: {}, weeks: [], told: [], lines: [], pieces: [], lastColumnDay: 0, asks: [], reports: [], counter: 1 }
}

/** Defensive load: anything missing or malformed becomes an empty shelf, never a crash. */
export function normalizeDesk(raw: unknown, year: number): NumbersDesk {
  const base = emptyDesk(year)
  if (!raw || typeof raw !== 'object') return base
  const r = raw as Partial<NumbersDesk>
  const arr = <T>(v: T[] | undefined, ok: (x: T) => boolean): T[] => (Array.isArray(v) ? v.filter((x) => !!x && ok(x)) : [])
  return {
    ...base,
    year: typeof r.year === 'number' ? r.year : year,
    clubs: r.clubs && typeof r.clubs === 'object' ? r.clubs : {},
    weeks: arr(r.weeks, (w) => !!w.clubs),
    told: arr(r.told, (t) => typeof t.subject === 'string'),
    lines: arr(r.lines, (t) => typeof t === 'string'),
    pieces: arr(r.pieces, (x) => !!x.chart && typeof x.headline === 'string'),
    lastColumnDay: typeof r.lastColumnDay === 'number' ? r.lastColumnDay : 0,
    asks: arr(r.asks, (x) => Array.isArray(x.ids) && typeof x.dueISO === 'string'),
    reports: arr(r.reports, (x) => Array.isArray(x.sections)),
    counter: typeof r.counter === 'number' ? r.counter : 1,
  }
}

/** One club's night on the tape. */
export function tapeGame(clubs: ClubTape, teamId: string, g: { pts: number; gf: number; xgf: number; ga: number; xga: number }): void {
  const c = clubs[teamId] ?? [0, 0, 0, 0, 0, 0]
  const r = (n: number): number => Math.round(n * 100) / 100
  clubs[teamId] = [c[0] + 1, c[1] + g.pts, c[2] + g.gf, r(c[3] + g.xgf), c[4] + g.ga, r(c[5] + g.xga)]
}
