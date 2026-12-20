/**
 * Injury call-ups: the choice of who comes up, and the bookkeeping the career
 * keeps while he is up. The moves themselves live on Career, which owns rosters.
 */
import type { Player, Position } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'

export type PosGroup = 'F' | 'D' | 'G'

/** A man an injury brought up, and whose spot he took. */
export interface EmergencyCallup {
  teamId: string
  /** Absent when no injured man can be named (a trade made the hole). */
  forId?: string
  day: number
  /** The GM has been told this one needs waivers to go back down. */
  waiverNoted?: boolean
  /** Recalled with no cap room for him: the CBA's emergency-recall exemption.
   *  His hit doesn't count against compliance while the man he covers is still
   *  hurt (Career.capComplianceUsed); the club still can't add salary on it. */
  exempt?: boolean
}

/** The AGM's open note: an unread mail still taking lines, so a run of injuries
 *  reads as one piece of mail. */
export interface CallupNote {
  newsId: string
  day: number
  lines: string[]
  ups: string[]
  downs: string[]
  /** The first man covered for, for the headline. */
  firstFor?: string
}

/** A waiver-exempt man wins any near-tie: he can go back down without exposure. */
const WAIVER_DISCOUNT = 3
const CENTRES_NEEDED = 4
const WINGERS_NEEDED = 8

export const groupOf = (p: Player): PosGroup => (p.position === 'G' ? 'G' : p.position === 'D' ? 'D' : 'F')

/** The forward position the healthy roster is short of, if either. */
export function wantedForward(healthy: Player[]): Position | null {
  const count = (pos: Position): number => healthy.filter((p) => p.position === pos).length
  if (count('C') < CENTRES_NEEDED) return 'C'
  if (count('W') < WINGERS_NEEDED) return 'W'
  return null
}

/**
 * Who comes up: the best man who fits the cap, at the forward position the
 * roster is actually short of when the farm has one. When nobody fits the cap
 * the cheapest man comes up anyway, because a legal lineup outranks the cap
 * sheet, which is how emergency conditions work in the real NHL.
 */
export function pickCallup(args: {
  pool: Player[]
  want: Position | null
  capRoom: number
  needsWaivers: (p: Player) => boolean
}): Player | undefined {
  const { pool, want, capRoom, needsWaivers } = args
  const score = (p: Player): number => ratedOverall(p) - (needsWaivers(p) ? WAIVER_DISCOUNT : 0)
  const ranked = [...pool].sort((a, b) => score(b) - score(a) || (a.id < b.id ? -1 : 1))
  const fits = (p: Player): boolean => p.contract.salary <= capRoom
  return (
    ranked.find((p) => p.position === want && fits(p)) ??
    ranked.find(fits) ??
    [...ranked].sort((a, b) => a.contract.salary - b.contract.salary || (a.id < b.id ? -1 : 1))[0]
  )
}
