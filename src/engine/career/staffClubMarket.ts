/**
 * THE OTHER CLUBS ON THE STAFF MARKET (docs/STAFF-CONTRACTS.md, "One market for everybody"): when a man leaves his club, who gets to
 * choose first, what a club sees in a man, and how good he has to be this week. PURE: the career finds the men and moves them.
 */
import { stableSeed } from '@engine/story/prose'
import type { StaffMember } from '@engine/league/staff'
import type { StaffRole } from './staffDeals'

const roll = (key: string): number => (stableSeed(key) % 10_000) / 10_000
const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n))

/** A job another club has to fill. */
export interface OpenChair {
  club: string
  role: StaffRole
  since: string
  /** The man still in it: he works until somebody takes over, so no club is ever without. */
  holds?: string
}

/** A man on another club whose deal is up and who will not be back, and the day he goes. */
export interface StaffExit { club: string; id: string; on: string }

/** Somebody signed, for the strip on the Job Market. */
export interface StaffMove {
  on: string
  id: string
  name: string
  role: StaffRole
  /** The club he joined, by id, and the club he left, by name. */
  club: string
  was?: string
}

/** A man who stopped when his job ended. `club` is the last one he worked for; `stars` as the league knew him. */
export interface StaffRetired { on: string; id: string; name: string; role: StaffRole; club: string; seasons: number; stars: number }

/** Another club's offer to a man the GM is talking to. It waits until `by`. */
export interface RivalOffer { club: string; by: string }

export const DAY = 86_400_000
export const plusDays = (iso: string, n: number): string => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
export const daysFrom = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY)

/** Clubs look at the list once a week. */
export const ROUND_DAYS = 7
/** How long a man with another offer waits for the GM. */
export const ANSWER_DAYS = 7
/** Talks nobody has touched for this long have gone cold: he owes the GM no call. */
export const TALK_DAYS = 21
/** Chance that a club with an empty chair gets round to it this week. */
export const LOOKS_THIS_WEEK = 0.6
/** Chance a week that a club changes a weak man in the middle of a season. */
export const SEASON_CHANGE = 0.006
/** Chance a week, from April to June, that a club compares a man whose deal is up with the best on the list, and how much
 *  better that one has to look. This is where the good men go first. */
export const SPRING_LOOK = 0.25
export const CLEARLY_BETTER = 11
/** From this many seasons in the game a man whose deal is up may stop working. */
export const RETIRES_AFTER = 24
/** A new name is at the start of a career in this league, so he is a step below the men who have been in it for years. This is
 *  what keeps the league level: clubs always sign the better half of the list, and the good men stay in the game. */
export const newNameRating = (role: StaffRole, dealt: number): number => {
  const [mid, step] = role === 'headCoach' ? [60, 9.5] : role === 'scout' ? [55, 5] : [55, 4]
  return Math.round(mid - step + (dealt - mid) * 0.8)
}

/** The day he goes: spread from the end of the regular season to the middle of July. */
export function exitDate(from: string, r: number): string {
  const july = `${from.slice(0, 4)}-07-14`
  const span = Math.max(14, daysFrom(from, july))
  return plusDays(from, 1 + Math.floor(r * span))
}

/** New names a year, the fewest a job ever has on the list, and the most it holds. */
export const LIST: Record<Exclude<StaffRole, 'dataAnalyst'>, { fresh: number; least: number; most: number }> = {
  headCoach: { fresh: 5, least: 8, most: 18 },
  assistantGM: { fresh: 3, least: 4, most: 8 },
  assistantCoach: { fresh: 6, least: 5, most: 16 },
  scout: { fresh: 14, least: 10, most: 30 },
  physio: { fresh: 4, least: 4, most: 10 },
}

/** How attractive a club is, 0 to 1: money, where it finished, and how well it is run. */
export function clubPull(f: { revenueShare: number; place: number; clubs: number; office: number }): number {
  const money = clamp((f.revenueShare - 0.7) / 0.6, 0, 1)
  const table = 1 - (f.place - 1) / Math.max(1, f.clubs - 1)
  return clamp(0.4 * money + 0.35 * table + 0.25 * clamp((f.office - 40) / 45, 0, 1), 0, 1)
}

/** What a club makes of a man it has not worked with: his name in the league, and its own eye. A sharp office is closer, never exact. */
export function seenRating(club: string, m: Pick<StaffMember, 'id' | 'rating'>, judgment: number): number {
  const name = (roll(`rep|${m.id}`) - 0.5) * 12
  const spread = 20 - clamp((judgment - 40) / 50, 0, 1) * 11
  return m.rating + name * 0.5 + (roll(`eye|${club}|${m.id}`) - 0.5) * spread
}

/** How good he has to look, by how many weeks the chair has been empty. A club people want to work for starts higher. */
export const barAfter = (weeks: number, pull: number): number => 60 + pull * 8 - weeks * 5

/** What a man brings that the club lacks. */
export function fitPoints(m: Pick<StaffMember, 'role' | 'specialty'>, staff: ReadonlyArray<Pick<StaffMember, 'role' | 'specialty'>>): number {
  if (!m.specialty || (m.role !== 'assistantCoach' && m.role !== 'scout')) return 0
  return staff.some((x) => x.role === m.role && x.specialty === m.specialty) ? 0 : 3
}
/** A head coach: how his system suits the roster (0 to 100), and for a club building with kids, how he is with them (1 to 20). */
export const benchPoints = (fit: number, young: number | undefined, rebuilding: boolean): number =>
  (fit - 60) * 0.2 + (rebuilding && young !== undefined ? (young - 10) * 0.6 : 0)
