/**
 * How many reports the scouting department puts on the GM's desk, and how it
 * grades them.
 *
 * The desk used to take every young player whose file crossed the discovery
 * line the day it crossed: ninety-odd reports waiting, nearly all graded A
 * (owner, 2026-12-06: "there's always an insane amount of recruitment reports
 * that get backed up"). The rules here replace that, and they are pure so a
 * test can hold each one:
 *
 *  1. A scout files a report once a week, and only his best name. How many he
 *     files follows from his rating and from what he was sent to do
 *     ({@link weeklyQuota}); a man following one player or advancing the next
 *     opponent files none.
 *  2. Nobody files onto a full desk ({@link DESK_ROOM}): the department holds
 *     its next names until the GM has made room.
 *  3. A grade is a recommendation, and A is rare ({@link gradeFind}).
 *  4. A report the GM never answers goes stale and leaves on its own
 *     ({@link reportExpired}); the better it is, the longer it waits.
 */
import type { ScoutAssignment, ScoutRecommendation, ScoutTarget } from '@domain/scouting'

export type FindGrade = ScoutRecommendation['grade']

/** Reports that may wait on the desk at once. Past this the scouts hold theirs. */
export const DESK_ROOM = 8

/** The department never files more than this in one week, whatever its size. */
export const WEEKLY_CAP = 6

/** A scout this good (0-100 rating) finds a second name most weeks. */
export const SECOND_REPORT_RATING = 78

/** Days a second look takes before the report comes back. */
export const SECOND_LOOK_DAYS = 10

/** Does this brief produce finds at all? A scout on one player, on the next
 *  opponent or on the club's own prospects is not looking for new names. */
export function briefFindsPlayers(target: ScoutTarget): boolean {
  return target.kind !== 'player' && target.kind !== 'nextOpponent' && target.kind !== 'ownProspects'
}

/** Reports one scout files in a week. */
export function weeklyQuota(scout: Pick<ScoutAssignment, 'rating' | 'target'>): number {
  if (!briefFindsPlayers(scout.target)) return 0
  return scout.rating >= SECOND_REPORT_RATING ? 2 : 1
}

/** Reports the whole department files in a week when the desk is clear. */
export function departmentQuota(scouts: ReadonlyArray<Pick<ScoutAssignment, 'rating' | 'target'>>): number {
  return Math.min(WEEKLY_CAP, scouts.reduce((n, s) => n + weeklyQuota(s), 0))
}

/** Room left on the desk this week. */
export function deskRoom(waiting: number): number {
  return Math.max(0, DESK_ROOM - waiting)
}

export interface FindFacts {
  /** Our scouts' projection of his ceiling, 0-100 (the number behind the stars). */
  ceiling: number
  /** How well we know him, 0-100. */
  knowledge: number
  /** Our read sits clearly above the public lists. */
  sleeper: boolean
  /** He plays a position the roster is short at. */
  fitsNeed: boolean
}

/** Points of projection a scout gives back for each point of knowledge he lacks. */
export const THIN_FILE_DISCOUNT = 0.2
/** What being ahead of the public lists is worth on the grade. */
export const SLEEPER_BONUS = 3
/** The projection each grade asks for, after the thin-file discount. A+ and A
 *  are the star bands' own lines (5 and 4.5 stars); B sits a little under the
 *  4-star line so a top-six projection off a new file still earns it. */
export const GRADE_LINES: { 'A+': number; A: number; B: number } = { 'A+': 88, A: 82, B: 74 }

/**
 * The projection a scout will put his name to: what he sees, marked down for
 * how little he has seen. A report filed the week a name turns up rests on a
 * thin file, so a five-star guess off a handful of viewings is not an A+; the
 * same player after a second look can be.
 */
export function standBehind(f: Pick<FindFacts, 'ceiling' | 'knowledge' | 'sleeper'>): number {
  return f.ceiling - (100 - Math.max(0, Math.min(100, f.knowledge))) * THIN_FILE_DISCOUNT + (f.sleeper ? SLEEPER_BONUS : 0)
}

/**
 * The grade on a report: how hard the scout is pushing. The star bands alone
 * made nearly every report an A, because a scout only flags men he projects
 * well and a new file flatters. So the grade reads the projection he can stand
 * behind ({@link standBehind}):
 *
 *  A+  a franchise projection, held up by a thick file
 *  A   a first-line or top-pair projection he would defend today
 *  B   a top-six or top-four projection
 *  C   worth a report, and no more than that yet
 */
export function gradeFind(f: Pick<FindFacts, 'ceiling' | 'knowledge' | 'sleeper'>): FindGrade {
  const v = standBehind(f)
  return v >= GRADE_LINES['A+'] ? 'A+' : v >= GRADE_LINES.A ? 'A' : v >= GRADE_LINES.B ? 'B' : 'C'
}

/** What orders a scout's notebook: the projection he stands behind, then a
 *  nudge for a name that fills a hole on this roster. */
export function findScore(f: FindFacts): number {
  return standBehind(f) + (f.fitsNeed ? 2 : 0)
}

/** Days a report waits for an answer before it leaves the desk. */
export const REPORT_SHELF_DAYS: Record<FindGrade, number> = { 'A+': 56, A: 42, B: 21, C: 14 }

export function reportExpired(grade: FindGrade, ageDays: number): boolean {
  return ageDays > REPORT_SHELF_DAYS[grade]
}

export interface NotebookEntry {
  playerId: string
  scoutId?: string
  score: number
}

/**
 * This week's filings. Each scout files his best names up to his quota; names
 * nobody owns (seen by the department at large) share one slot. The whole is
 * cut to the department cap and to the room on the desk, best first.
 */
export function pickWeeklyFilings(args: {
  notebook: readonly NotebookEntry[]
  scouts: ReadonlyArray<Pick<ScoutAssignment, 'scoutId' | 'rating' | 'target'>>
  waiting: number
}): NotebookEntry[] {
  const room = Math.min(deskRoom(args.waiting), WEEKLY_CAP)
  if (room <= 0) return []
  const quota = new Map<string, number>()
  for (const s of args.scouts) quota.set(s.scoutId, weeklyQuota(s))
  let shared = args.scouts.some((s) => briefFindsPlayers(s.target)) ? 1 : 0
  const picked: NotebookEntry[] = []
  for (const e of [...args.notebook].sort((a, b) => b.score - a.score || a.playerId.localeCompare(b.playerId))) {
    const left = e.scoutId !== undefined ? quota.get(e.scoutId) : undefined
    if (left !== undefined) {
      if (left <= 0) continue
      quota.set(e.scoutId!, left - 1)
    } else {
      // His scout has left the club, or nobody's brief covers him.
      if (shared <= 0) continue
      shared--
    }
    picked.push(e)
  }
  return picked.slice(0, room)
}

/** "Your five scouts file up to six reports a week" in numbers, for the screen. */
export function supplyLine(scouts: ReadonlyArray<Pick<ScoutAssignment, 'rating' | 'target'>>): { filing: number; scouts: number; perWeek: number } {
  return {
    filing: scouts.filter((s) => weeklyQuota(s) > 0).length,
    scouts: scouts.length,
    perWeek: departmentQuota(scouts),
  }
}

/* ─────────────────────────── roster needs ─────────────────────────── */

export type NeedGroup = 'C' | 'W' | 'D' | 'G'

export const needGroupOf = (pos: string): NeedGroup =>
  pos === 'G' ? 'G' : pos === 'D' || pos === 'LD' || pos === 'RD' ? 'D' : pos === 'C' ? 'C' : 'W'

/** NHL-quality bodies a roster wants at each group before it stops being thin. */
export const NEED_QUALITY_BAR = 68
export const NEED_TARGET: Record<NeedGroup, number> = { C: 3, W: 5, D: 5, G: 2 }

/** The position groups a roster is thin at: the Reports "fills a need" flag and
 *  the grade both read this one answer. */
export function rosterNeedGroups(roster: ReadonlyArray<{ position: string; overall: number }>): Set<NeedGroup> {
  const count: Record<NeedGroup, number> = { C: 0, W: 0, D: 0, G: 0 }
  for (const p of roster) if (p.overall >= NEED_QUALITY_BAR) count[needGroupOf(p.position)]++
  return new Set((['C', 'W', 'D', 'G'] as const).filter((g) => count[g] < NEED_TARGET[g]))
}

/** Whole days between two ISO dates (yyyy-mm-dd), later minus earlier. */
export function daysBetweenISO(earlier: string, later: string): number {
  const a = Date.parse(`${earlier.slice(0, 10)}T00:00:00Z`)
  const b = Date.parse(`${later.slice(0, 10)}T00:00:00Z`)
  if (Number.isNaN(a) || Number.isNaN(b)) return 0
  return Math.round((b - a) / 86_400_000)
}
