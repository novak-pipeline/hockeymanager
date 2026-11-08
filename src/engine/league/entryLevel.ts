/**
 * Entry-level contracts and draft rights.
 *
 * A first pro contract is its own animal: the term is set by the player's age,
 * the money has a ceiling that moves with the cap, it carries performance
 * bonuses and a minor-league wage, and a very young player's deal can slide. A
 * club holds an unsigned pick's rights for a set time, and how long depends on
 * where he plays.
 *
 * Every club plays by these rules. The career layer owns the clock and the
 * roster moves; this module is pure so the same rules answer the Actions menu,
 * the negotiating table, the staff's advice, the AGM and all the AI clubs. An AI
 * club decides for itself; on the GM's own club nothing is signed unless he
 * signs it, or he has told the AGM to close that one man. Decisions that need
 * chance are hash-derived from (player, year), so a save replays the same and
 * the answer the menu gives is the answer the deadline gets.
 *
 * All money is base-year dollars moved with the cap ({@link indexed}).
 */
import type { Contract, Player } from '@domain'
import { ratedPotential } from '@engine/ratings/composites'
import { indexed } from './economy'
import { leagueMinSalary } from './contracts'
import { flatStructure, rightsLapseDate } from './contractStructure'

/** Where an amateur plays decides how long his rights last. */
export type ProspectPath = 'junior' | 'college' | 'europe'

/** Seasons a club holds an unsigned pick. College kids and Europeans get longer
 *  because their programmes run longer. */
export const RIGHTS_YEARS: Record<ProspectPath, number> = { junior: 2, college: 4, europe: 4 }

/** Canadian major junior is the short clock. The US development leagues feed
 *  college, so they run on the college clock; anywhere else is Europe. */
const JUNIOR_KEYS = new Set(['OHL', 'WHL', 'QMJHL'])
const COLLEGE_KEYS = new Set(['NCAA', 'USHL', 'NTDP', 'NAHL', 'BCHL'])

export function pathForLeague(leagueKey: string): ProspectPath {
  if (JUNIOR_KEYS.has(leagueKey)) return 'junior'
  if (COLLEGE_KEYS.has(leagueKey)) return 'college'
  return 'europe'
}

export function rightsDeadline(draftYear: number, path: ProspectPath): number {
  return draftYear + RIGHTS_YEARS[path]
}

/** The day rights run out in a deadline year, as the GM reads it. One calendar:
 *  {@link rightsLapseDate} in contractStructure owns the dates. */
export const rightsDeadlineDate = (year: number, where?: string): string => rightsLapseDate(year, where)

/** Term by age at signing. 25 and up signs a normal contract. */
export function elcTermForAge(age: number): number {
  if (age <= 21) return 3
  if (age <= 23) return 2
  if (age === 24) return 1
  return 0
}

export const elcEligibleAge = (age: number): boolean => elcTermForAge(age) > 0

/** The most an entry-level deal may count on the cap. */
export const elcCeiling = (): number => indexed(950_000)
/** Signing bonus limit on an entry-level deal, as a share of the deal. */
export const ELC_BONUS_MAX_PCT = 10
/** The most a man can earn in performance bonuses in a season. */
export const elcPerfBonusCeiling = (): number => indexed(850_000)
/** The cheapest minor-league wage a two-way entry-level deal may carry. */
export const elcMinorFloor = (): number => indexed(70_000)
/** The richest minor-league wage on an entry-level deal. */
export const elcMinorCeiling = (): number => indexed(125_000)
/** Share of the ceiling a club's outstanding performance bonuses may reach. */
export const BONUS_CUSHION_SHARE = 0.075
/** Fewer big-club games than this and a slide-eligible deal does not burn a year. */
export const SLIDE_GAMES = 10
/** Last age at which a season can slide. */
const SLIDE_MAX_AGE = 19

/** Seasons this deal can slide, from the age he signed. */
export function slidesAllowed(signedAge: number): number {
  return Math.max(0, SLIDE_MAX_AGE - signedAge + 1)
}

/**
 * Does the season just finished slide? He has to have been young enough that
 * season and played too few big-club games for the year to count.
 */
export function deadSeasonSlides(c: Contract, nhlGames: number): boolean {
  const e = c.entryLevel
  if (!e) return false
  if (e.slidesUsed >= slidesAllowed(e.signedAge)) return false
  return nhlGames < SLIDE_GAMES
}

/** Give the year back. Run after the contract clock has ticked. */
export function applySlide(c: Contract): void {
  if (!c.entryLevel) return
  c.entryLevel = { ...c.entryLevel, slidesUsed: c.entryLevel.slidesUsed + 1 }
  c.yearsRemaining += 1
  c.expiryYear += 1
}

/* ─────────────────────────── what he is worth ─────────────────────────── */

const to25k = (n: number): number => Math.round(n / 25_000) * 25_000
const to5k = (n: number): number => Math.round(n / 5_000) * 5_000

/** FNV-1a → 0..1, salted. Stable forever; no Rng stream consumed. */
function stable01(id: string, salt: number): number {
  let h = (0x811c9dc5 ^ salt) >>> 0
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0) / 0xffffffff
}

/**
 * Standing as a first contract, 0–1: 1 is the top of a draft. Slot sets the
 * price; a late pick who has blown past his slot is paid for what he became, and
 * an undrafted man is priced on his ceiling.
 */
export function prospectStanding(p: Pick<Player, 'draftOverall'> & Parameters<typeof ratedPotential>[0]): number {
  const pot = ratedPotential(p)
  const byPot = Math.max(0, Math.min(1, (pot - 60) / 24))
  const slot = p.draftOverall
  const bySlot = slot === undefined ? 0 : slot <= 3 ? 1 : Math.max(0, 1 - Math.log(slot / 3) / Math.log(224 / 3))
  return Math.max(bySlot, byPot)
}

export interface EntryLevelAsk {
  salary: number
  years: number
  signingBonusPct: number
  perfBonus: number
  minorSalary: number
}

/** What his camp opens at. A holdout's camp wants everything the rules allow. */
export function entryLevelAsk(p: Player, holdout = false): EntryLevelAsk {
  const t = prospectStanding(p)
  const floor = leagueMinSalary()
  const ceil = Math.max(floor, elcCeiling())
  const years = Math.max(1, elcTermForAge(p.age))
  if (holdout) {
    return {
      salary: ceil, years, signingBonusPct: ELC_BONUS_MAX_PCT,
      perfBonus: to25k(elcPerfBonusCeiling() * Math.max(0.5, t)), minorSalary: elcMinorCeiling(),
    }
  }
  return {
    salary: Math.min(ceil, to25k(floor + (ceil - floor) * Math.min(1, 0.15 + t * 1.1))),
    years,
    signingBonusPct: t >= 0.75 ? ELC_BONUS_MAX_PCT : t >= 0.4 ? 5 : 0,
    perfBonus: t < 0.35 ? 0 : to25k(elcPerfBonusCeiling() * t * t),
    minorSalary: to5k(elcMinorFloor() + (elcMinorCeiling() - elcMinorFloor()) * t),
  }
}

/** An entry-level contract as a club signs it. */
export function entryLevelContract(args: {
  age: number
  year: number
  salary: number
  signingBonusPct: number
  perfBonus: number
  minorSalary: number
  years?: number
}): Contract {
  const years = args.years ?? Math.max(1, elcTermForAge(args.age))
  return {
    salary: args.salary,
    yearsRemaining: years,
    termYears: years,
    expiryYear: args.year + years,
    noTradeClause: false,
    twoWay: true,
    clause: 'none',
    ...(args.signingBonusPct > 0 ? { signingBonusPct: args.signingBonusPct } : {}),
    payYears: flatStructure(args.salary, years, args.signingBonusPct),
    minorSalary: args.minorSalary,
    signedAge: args.age,
    entryLevel: { signedAge: args.age, perfBonusMax: args.perfBonus, slidesUsed: 0 },
  }
}

/** The standard deal the AGM or an AI club writes: exactly what the camp asked. */
export function standardEntryLevel(p: Player, year: number): Contract {
  const ask = entryLevelAsk(p)
  return entryLevelContract({
    age: p.age, year, salary: ask.salary, signingBonusPct: ask.signingBonusPct,
    perfBonus: ask.perfBonus, minorSalary: ask.minorSalary, years: ask.years,
  })
}

/* ───────────────────────── his side of the table ───────────────────────── */

/**
 * Where a prospect's camp stands this year.
 *  ready      will sign a fair deal
 *  wantsPath  will sign, if the club shows him a way onto the big roster
 *  holdout    will sign, but only at the top of the scale
 *  returning  not this year: back to school, or staying in Europe. In his
 *             final year it means he is running the clock out to go free.
 */
export type ProspectStance = 'ready' | 'wantsPath' | 'holdout' | 'returning'

export function prospectStance(args: {
  playerId: string
  year: number
  path: ProspectPath
  /** His rights run out at the coming deadline. */
  finalYear: boolean
  /** The club is deep at his position, so the road up looks long. */
  blocked: boolean
  loyalty: number
  ambition: number
}): ProspectStance {
  const { playerId, year, path, finalYear, blocked, loyalty, ambition } = args
  const roll = stable01(playerId, 7001 + year * 13)
  // Loyal kids sign with the club that drafted them; ambitious ones push.
  const lean = (ambition - loyalty) / 19 // −1 … +1
  const returning = finalYear
    ? { junior: 0.01, college: 0.07, europe: 0.05 }[path] * (1 + lean * 0.5)
    : { junior: 0, college: 0.26, europe: 0.2 }[path]
  if (roll < returning) return 'returning'
  const holdout = 0.05 + Math.max(0, lean) * 0.04
  if (roll < returning + holdout) return 'holdout'
  const wantsPath = (blocked ? 0.16 : 0.06) + (finalYear ? 0.02 : 0)
  if (roll < returning + holdout + wantsPath) return 'wantsPath'
  return 'ready'
}

/**
 * Does a club want to keep him? Not every late pick is worth a contract slot.
 * The same answer for every club, the AGM included: round sets the prior and
 * what he has become since moves it. Hash-derived so it never re-rolls.
 */
export function clubWantsToSign(p: Player, year: number): boolean {
  const round = p.draftRound ?? 7
  const prior = [0.995, 0.93, 0.8, 0.68, 0.6, 0.52, 0.45][Math.max(0, Math.min(6, round - 1))]!
  const t = prospectStanding(p)
  const chance = Math.min(1, prior + Math.max(0, t - 0.25) * 0.5)
  return stable01(p.id as string, 7003 + year * 7) < chance
}

/** Will the club meet this camp where it stands? Used by AI clubs, the AGM and
 *  the staff's advice: none goes to the wall for a depth pick, all will for a
 *  real prospect. */
export function clubMeetsStance(p: Player, stance: ProspectStance): boolean {
  if (stance === 'ready') return true
  if (stance === 'returning') return false
  const t = prospectStanding(p)
  return stance === 'holdout' ? t >= 0.55 : t >= 0.3
}

/**
 * What the staff tell the GM about an unsigned prospect. Advice only: nothing
 * here signs anyone.
 *  sign         ready, and it is time
 *  lastChance   not ready for pro hockey, but his rights are up: now or never
 *  wantsPath    will sign if the club shows him a road to the roster
 *  holdoutPay   wants the top of the scale, and the staff would pay it
 *  holdoutPass  wants the top of the scale, and the staff would not
 *  returning    his camp says no this year
 *  walking      in his last year, and he means to run the rights out
 *  anotherYear  no hurry: he needs more time where he is
 *  noContract   the staff don't see a contract in him
 */
export type ProspectAdvice =
  | 'sign' | 'lastChance' | 'wantsPath' | 'holdoutPay' | 'holdoutPass'
  | 'returning' | 'walking' | 'anotherYear' | 'noContract'

/** Advice the autopilot, and any GM taking it, would act on with an offer. */
export const ADVICE_TO_SIGN: ReadonlySet<ProspectAdvice> = new Set<ProspectAdvice>(['sign', 'lastChance', 'wantsPath', 'holdoutPay'])

export function prospectAdvice(args: {
  stance: ProspectStance
  /** The club's own read: {@link clubWantsToSign}. */
  worthContract: boolean
  /** {@link clubMeetsStance} for a holdout. */
  meetsHoldout: boolean
  /** His rights run out at the coming deadline. */
  finalYear: boolean
  /** The staff think he has outgrown where he is playing. */
  proReady: boolean
}): ProspectAdvice {
  const { stance, worthContract, meetsHoldout, finalYear, proReady } = args
  if (stance === 'returning') return finalYear ? 'walking' : 'returning'
  if (!worthContract) return 'noContract'
  if (stance === 'holdout') return meetsHoldout ? 'holdoutPay' : 'holdoutPass'
  if (!finalYear && !proReady) return 'anotherYear'
  if (stance === 'wantsPath') return 'wantsPath'
  return proReady ? 'sign' : 'lastChance'
}

/* ─────────────────────────── performance bonuses ─────────────────────────── */

export interface SeasonLine {
  position: string
  gp: number
  goals: number
  assists: number
  /** Goalies only. */
  wins?: number
  savePct?: number
  shutouts?: number
}

export interface BonusTest {
  label: string
  met: boolean
}

/** The four tests a season's bonus is split across, shown on the contract view. */
export function perfBonusTests(line: SeasonLine): BonusTest[] {
  if (line.position === 'G') {
    return [
      { label: '25 games', met: line.gp >= 25 },
      { label: '15 wins', met: (line.wins ?? 0) >= 15 },
      { label: '.910 save percentage over 20 games', met: line.gp >= 20 && (line.savePct ?? 0) >= 0.91 },
      { label: '3 shutouts', met: (line.shutouts ?? 0) >= 3 },
    ]
  }
  const pts = line.goals + line.assists
  const d = line.position === 'D'
  return [
    { label: '60 games', met: line.gp >= 60 },
    { label: d ? '10 goals' : '20 goals', met: line.goals >= (d ? 10 : 20) },
    { label: d ? '25 assists' : '35 assists', met: line.assists >= (d ? 25 : 35) },
    { label: d ? '35 points' : '60 points', met: pts >= (d ? 35 : 60) },
  ]
}

/** What a season's line earned him, against his maximum. */
export function perfBonusEarned(perfBonusMax: number, line: SeasonLine): number {
  if (perfBonusMax <= 0) return 0
  const met = perfBonusTests(line).filter((t) => t.met).length
  return Math.round((perfBonusMax * met) / 4)
}

/**
 * What a season's earned bonuses do to the books. Earned money goes on the cap
 * in the year it is earned; the part that doesn't fit under the ceiling rolls
 * onto next season's. A club with the room pays it and hears no more about it.
 */
export function bonusOverage(args: { capUsed: number; ceiling: number; earned: number }): number {
  return Math.max(0, Math.min(args.earned, args.capUsed + args.earned - args.ceiling))
}
