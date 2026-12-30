/**
 * Why the coach put a man where he did (docs/PHONE.md, "Your coach"). coachSetLineup writes down the sums it decides with
 * while it decides (LineupTrace); this reads the deciding part out of them. A reason is never made up afterwards: it is the
 * part of the sum without which the other man would have had the spot.
 */
import type { Lines } from '@domain'

/** The parts of the coach's sums, in overall points. `lean`: his specialty (kids, offence, defence). `eye`: how he misjudges. */
export type WhyTerm = 'rating' | 'lean' | 'eye' | 'form' | 'mood' | 'tired' | 'rust' | 'status' | 'fit'
export type Terms = Partial<Record<WhyTerm, number>>
/** What a change of places between two lines was worth: ability by ice time, roles that go together, a finisher where there was none, a checker for the fourth line. */
export type SwapCause = 'skill' | 'chem' | 'finisher' | 'checker'
export interface LineupTrace {
  /** Who dresses. */
  dress: Record<string, Terms>
  /** Who plays higher. */
  depth: Record<string, Terms>
  /** The line or pair the depth order alone gave him. */
  depthRow: Record<string, number>
  /** The last change of lines that moved him, and what it was for. */
  swap: Record<string, { cause: SwapCause; with: string }>
  /** Out although healthy: the last man of his kind who dressed ahead of him. */
  ahead: Record<string, string>
  /** The lines as he had them, before any standing rule of yours. */
  own: Lines | null
}
export const emptyTrace = (): LineupTrace => ({ dress: {}, depth: {}, depthRow: {}, swap: {}, ahead: {}, own: null })
export const sumOf = (t: Terms): number => Object.values(t).reduce((n, x) => n + (x ?? 0), 0)
/** Below this the two are about even in his book, and he says so. */
export const CLOSE_CALL = 2.5

export interface Decision { /** How far ahead, in his own points. */ by: number; close: boolean; first: WhyTerm; second?: WhyTerm }
/** What put `a` ahead of `b`. */
export function decide(a: Terms, b: Terms): Decision {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])] as WhyTerm[]
  const d = keys.map((k) => ({ k, v: (a[k] ?? 0) - (b[k] ?? 0) })).filter((x) => x.v > 0.05).sort((x, y) => y.v - x.v || (x.k < y.k ? -1 : 1))
  const by = sumOf(a) - sumOf(b)
  // Take a part away: does the other man go past him? Of those the biggest counts; when none alone turns it, the biggest there is.
  const turns = d.filter((x) => by - x.v <= 0)
  const first = turns[0] ?? d[0]
  const second = first ? d.find((x) => x.k !== first.k && x.v >= first.v * 0.4 && x.v >= 0.8) : undefined
  return { by, close: Math.abs(by) < CLOSE_CALL, first: first?.k ?? 'rating', ...(second ? { second: second.k } : {}) }
}

export interface LineMove { id: string; from: number; to: number }
/** Who changed line or pair, or came in or out (-1), between two boards. */
export function movesBetween(was: Lines, now: Lines): LineMove[] {
  const at = (l: Lines): Map<string, number> => new Map([
    ...l.forwards.flatMap((r, i) => r.map((id): [string, number] => [id as string, i])),
    ...l.defensePairs.flatMap((r, i) => r.map((id): [string, number] => [id as string, i])),
    ...l.goalies.map((id, i): [string, number] => [id as string, i]).reverse(),
  ])
  const a = at(was), b = at(now)
  return [...new Set([...b.keys(), ...a.keys()])].filter((id) => id !== '' && (a.get(id) ?? -1) !== (b.get(id) ?? -1))
    .map((id) => ({ id, from: a.get(id) ?? -1, to: b.get(id) ?? -1 }))
}
