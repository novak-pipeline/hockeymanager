/**
 * STAFF DEALS: what a staff member is paid, what he asks for, how he answers an offer, and what the assistant GM would do
 * about him (docs/STAFF-CONTRACTS.md). PURE: the career gathers the facts and moves the men; this holds the numbers.
 */
import { stableSeed } from '@engine/story/prose'
import type { StaffContract, StaffMember } from '@engine/league/staff'
import type { OpenChair, RivalOffer, StaffExit, StaffMove, StaffRetired } from './staffClubMarket'

export type StaffRole = Exclude<StaffMember['role'], 'owner'>

/** [pay at the bottom of the job, dollars per point of quality over 45]. */
const PAY: Record<StaffRole, readonly [number, number]> = {
  headCoach: [1_100_000, 80_000],
  assistantGM: [300_000, 20_000],
  assistantCoach: [250_000, 13_000],
  scout: [85_000, 0],
  physio: [95_000, 3_000],
  dataAnalyst: [110_000, 5_000],
}

const STEP: Record<StaffRole, number> = {
  headCoach: 50_000, assistantGM: 25_000, assistantCoach: 25_000, scout: 5_000, physio: 5_000, dataAnalyst: 5_000,
}

/** The step an offer moves in for this job. */
export const payStep = (role: StaffRole): number => STEP[role]
const roundTo = (n: number, step: number): number => Math.round(n / step) * step
const roll = (key: string): number => (stableSeed(key) % 10_000) / 10_000

/** Scouts are paid for their years in the game, not for how good their eye is (Max, 2026-12-23). */
export const SCOUT_PAY = { low: 85_000, high: 205_000, fullAfter: 22 } as const

/** Seasons a man has behind him the first time we meet him. Good men have usually been at it longer, but not always. */
export function seasonsBehind(m: Pick<StaffMember, 'id' | 'rating' | 'formerPlayerId'>): number {
  if (m.formerPlayerId !== undefined) return 0
  return Math.round(Math.max(0, (m.rating - 45) * 0.22) + roll(`seasons|${m.id}`) * 17)
}

/** Seasons in this line of work, counted to `season`. */
export function seasonsIn(m: StaffMember, season: number): number {
  return m.startedYear !== undefined ? Math.max(0, season - m.startedYear) : seasonsBehind(m)
}

/** The going rate for this man, in this season. */
export function payRate(m: StaffMember, season: number): number {
  return goingRate(m.role as StaffRole, m.rating, m.id, seasonsIn(m, season))
}

/** The going rate for a man of this quality in this job. `seasons` is what a scout is paid by. */
export function goingRate(role: StaffRole, rating: number, id = '', seasons = 0): number {
  if (role === 'scout') {
    const { low, high, fullAfter } = SCOUT_PAY
    const n = low + (high - low) * Math.min(1, seasons / fullAfter) + (id ? (roll(`pay|${id}`) - 0.5) * 14_000 : 0)
    return roundTo(Math.max(low, Math.min(high, n)), STEP.scout)
  }
  const [base, per] = PAY[role]
  if (role === 'headCoach' && id) {
    // Two coaches of the same quality can be millions apart: a big name, a long wait for a first job, a good agent.
    const n = (base + Math.max(0, rating - 45) * per) * (0.6 + roll(`pay|${id}`) * 0.85)
    return roundTo(Math.max(900_000, Math.min(6_000_000, n)), STEP.headCoach)
  }
  const noise = id ? 0.92 + roll(`pay|${id}`) * 0.16 : 1
  return roundTo((base + Math.max(0, rating - 45) * per) * noise, STEP[role])
}

/** A first deal for a man who has none on file. `stagger`: he is already some way into it. */
export function freshContract(m: StaffMember, firstSeason: number, stagger: boolean): StaffContract {
  const role = m.role as StaffRole
  const r = roll(`term|${m.id}|${firstSeason}`)
  const long = role === 'headCoach' ? 1 : 0
  const seasons = stagger ? 1 + Math.floor(r * (3 + long)) : 2 + long + Math.floor(r * 2)
  return { salary: payRate(m, firstSeason), through: firstSeason + seasons - 1 }
}

/* ────────────────────────── what he has shown ────────────────────────── */

export interface StaffFacts {
  finds?: number
  topFinds?: number
  misses?: number
  wrongDown?: number
  drafts?: number
  callsRight?: number
  callsWrong?: number
  /** Meeting calls where the GM went his way, and where he did not. */
  heard?: number
  overruled?: number
  /** The unit he runs, where it ranked, out of how many clubs. */
  unit?: { what: 'power play' | 'penalty kill'; rank: number; teams: number }
  /** The club's finish against the September projection. */
  season?: { finish: number; projected: number; teams: number; playoffs: boolean; cup: boolean }
}

/** His standing from what the GM can see, about -2 to +3. Zero: nothing either way. */
export function standing(f: StaffFacts): number {
  let s = (f.finds ?? 0) * 0.6 + (f.topFinds ?? 0) * 0.5 - (f.misses ?? 0) * 0.5 - (f.wrongDown ?? 0) * 0.15
  const calls = (f.callsRight ?? 0) + (f.callsWrong ?? 0)
  if (calls >= 4) s += Math.max(-1, Math.min(1, ((f.callsRight ?? 0) - (f.callsWrong ?? 0)) / calls * 1.5))
  if (f.unit) s += f.unit.rank <= 8 ? 1 : f.unit.rank > f.unit.teams - 8 ? -1 : 0
  if (f.season) {
    const beat = f.season.projected - f.season.finish
    s += f.season.cup ? 2 : beat >= 6 ? 1 : beat <= -8 ? -1 : 0
  }
  return Math.max(-2, Math.min(3, s))
}

export type Mood = 'heard' | 'ignored' | 'none'
/** How the GM has treated his word, once there is a pattern. */
export function moodOf(f: StaffFacts): Mood {
  const n = (f.heard ?? 0) + (f.overruled ?? 0)
  if (n < 4) return 'none'
  const share = (f.heard ?? 0) / n
  return share >= 0.6 ? 'heard' : share <= 0.3 ? 'ignored' : 'none'
}

/* ────────────────────────── the talks ────────────────────────── */

export interface StaffCase {
  staffId: string
  /** What he asks a season, and for how many seasons. */
  ask: number
  years: number
  /** The least he takes at his own term. Never shown. */
  floor: number
  /** A club that has called about him, by id. Gone by July 1 without a new deal. */
  suitor?: string
  offers: number
  /** The ask is his last number. */
  final?: true
  /** His place in the summer's list, so no two men get the same line. */
  nth?: number
  /** What he said last. */
  said?: string
  /** The day the GM last made him an offer (men on the market). */
  talkedOn?: string
  /** Another club wants him too, and how long he waits for the GM. */
  rival?: RivalOffer
}

/** Chance that another club calls about him. Only men a club would go out of its way for. */
export function suitorChance(role: StaffRole, rating: number, stand: number): number {
  if (role !== 'scout' && role !== 'assistantCoach' && role !== 'assistantGM') return 0
  return Math.max(0, Math.min(0.65, 0.05 + (rating - 55) * 0.012 + Math.max(0, stand) * 0.18))
}

export function openCase(m: StaffMember, f: StaffFacts, year: number, clubs: readonly string[]): StaffCase {
  const role = m.role as StaffRole
  const k = `case|${m.id}|${year}`
  const stand = standing(f)
  const mood = moodOf(f)
  const step = STEP[role]
  const rate = payRate(m, year + 1)
  const now = m.contract?.salary ?? rate
  const suitor = clubs.length > 0 && roll(`${k}|suitor`) < suitorChance(role, m.rating, stand)
    ? clubs[stableSeed(`${k}|club`) % clubs.length] : undefined
  const worth = rate * (1 + stand * 0.1) * (suitor ? 1.06 : 1) * (mood === 'heard' ? 0.97 : mood === 'ignored' ? 1.05 : 1)
  // Nobody doubles his pay in one summer, and nobody signs for half.
  const [least, most] = role === 'scout' ? [SCOUT_PAY.low, SCOUT_PAY.high] : [step, Infinity]
  const floor = Math.max(least, Math.min(most - step, roundTo(Math.max(now * 0.88, Math.min(now * 1.5, worth)), step)))
  const ask = Math.max(floor + step, Math.min(most, roundTo(floor * (1.07 + roll(`${k}|ask`) * 0.08), step)))
  const years = Math.max(1, Math.min(4, (role === 'headCoach' ? 3 : 2) + (stand >= 1.5 ? 1 : 0) + (roll(`${k}|yrs`) < 0.25 ? -1 : 0)))
  return { staffId: m.id, ask, years, floor, ...(suitor ? { suitor } : {}), offers: 0 }
}

export const MAX_TERM = 4
/** Offers before he names his last number. */
export const ROUNDS = 3

/** The least he takes for this many seasons. */
export function leastFor(c: StaffCase, years: number, step: number): number {
  const off = Math.abs(years - c.years) * 0.04
  return Math.ceil((c.floor * (1 + off)) / step - 1e-9) * step
}

/** 'term': the money is there, the number of seasons is not. */
export type OfferAnswer = 'signed' | 'close' | 'far' | 'term' | 'final'

/** He answers an offer. Mutates the case (his ask comes down, the round counts). */
export function answerStaffOffer(c: StaffCase, salary: number, years: number, role: StaffRole): OfferAnswer {
  const step = STEP[role]
  if (salary >= Math.min(leastFor(c, years, step), years === c.years ? c.ask : Infinity)) return 'signed'
  c.offers++
  const term = years !== c.years && salary >= c.floor
  // A lowball does not move him; a real offer brings him part of the way.
  const serious = salary >= c.floor * 0.85
  if (c.offers >= ROUNDS) {
    if (serious) c.ask = c.floor
    c.final = true
    return 'final'
  }
  if (serious) c.ask = Math.max(c.floor, roundTo(c.ask - (c.ask - c.floor) * 0.5, step))
  if (term) return 'term'
  return serious ? 'close' : 'far'
}

/** What a fair haggle ends at: the assistant GM's price. */
export function settledPrice(c: StaffCase, role: StaffRole): number {
  return c.final ? c.ask : Math.min(c.ask, roundTo(c.floor + (c.ask - c.floor) * 0.4, STEP[role]))
}

/** The club's staff business: on the save, additive. The deals themselves sit on the men. */
export interface StaffDesk {
  /** Who does the deals: the GM, or his assistant GM. */
  mode: 'gm' | 'agm'
  /** The owner's staff budget for the year, head coach apart. */
  budget: number
  cases: StaffCase[]
  /** Men let go with seasons left on their deals. */
  owed: Array<{ name: string; role: string; salary: number; through: number; id?: string }>
  /** Chairs men walked away from, waiting on the GM. */
  emptyDesks: Array<{ role: string; who: string }>
  /** Men between jobs, league-wide. */
  market: StaffMember[]
  /** Talks with men on the market, this season's only. Additive. */
  jobTalks?: { season: number; cases: StaffCase[] }
  log: Array<{ year: number; line: string }>
  /* The one market (staffClubMarket.ts). All additive: a save without them gets the list filled when it loads. */
  /** The year the last new names came in. */
  stocked?: number
  /** The week the other clubs last looked at the list. */
  lookedOn?: string
  /** Other clubs' empty chairs, and the men who are about to leave one. */
  chairs?: OpenChair[]
  exits?: StaffExit[]
  /** The season whose leavers are settled. */
  exitsFor?: number
  /** Who signed where, the latest first. */
  moves?: StaffMove[]
  /** Men who stopped after a long career, the latest first. */
  retired?: StaffRetired[]
  /** The summer whose round-up has been written. */
  roundUp?: number
  /** Men on the market the GM has starred. */
  short?: string[]
  /** Clubs that changed their bench during a season, and which. */
  benchHired?: Record<string, number>
}

/* ────────────────────────── stars and the staff's call ────────────────────────── */

/** Half-star steps for staff quality (40 to 90). */
export function staffStars(rating: number): number {
  return rating >= 84 ? 5 : rating >= 79 ? 4.5 : rating >= 73 ? 4 : rating >= 67 ? 3.5 : rating >= 61 ? 3 : rating >= 55 ? 2.5 : rating >= 49 ? 2 : rating >= 44 ? 1.5 : 1
}

/** A stranger's reputation: what people in the league say, which can be off by a step or so either way. */
export function reputationStars(id: string, rating: number): number {
  return staffStars(rating + Math.round((roll(`rep|${id}`) - 0.5) * 12))
}

export type AgmCall = 'keep' | 'look' | 'either'
/** The assistant GM's view of a man, from his record and his work. */
export function agmCall(f: StaffFacts, rating: number, role: StaffRole): AgmCall {
  const s = standing(f)
  if (s >= 0.6) return 'keep'
  if (s <= -1 || (rating < 50 && s <= 0)) return 'look'
  // A scout with four drafts behind him and nothing to show for them.
  if (role === 'scout' && (f.drafts ?? 0) >= 6 && (f.finds ?? 0) === 0) return 'look'
  return rating >= 62 ? 'keep' : 'either'
}

/* ────────────────────────── the owner's money ────────────────────────── */

/** The staff budget (everybody but the head coach): over what clubs spend on average, never under what we already pay. */
export function staffBudget(leagueAverage: number, bill: number): number {
  return roundTo(Math.max(3_600_000, leagueAverage * 1.2, bill * 1.08), 50_000)
}

/** The most the owner pays a head coach. */
export function coachCeiling(revenueShare: number): number {
  return roundTo(4_800_000 * Math.max(0.85, Math.min(1.25, revenueShare)), 50_000)
}

/* ────────────────────────── the other clubs ────────────────────────── */

/** Chance a man whose deal is up on another club does not go back there. */
export const LEAVE_CHANCE: Record<Exclude<StaffRole, 'headCoach' | 'dataAnalyst'>, number> = {
  assistantCoach: 0.35, assistantGM: 0.25, scout: 0.3, physio: 0.2,
}
/** Chance a new head coach moves an assistant out, whatever his deal says. */
export const NEW_COACH_SWEEP = 0.5
/** "$145,000", "$2.4 million". */
export function payWords(n: number): string {
  return n >= 1_000_000 ? `$${(n / 1e6).toFixed(2).replace(/0$/, '').replace(/\.0$/, '')} million` : `$${n.toLocaleString('en-US')}`
}
