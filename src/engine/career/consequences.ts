/**
 * CONSEQUENCES — the world answering the GM's choices (docs/CONSEQUENCES.md).
 *
 * Pure + deterministic + JSON-safe. The career layer owns `ConsequencesState`
 * (saved additively in CareerSnapshot.consequences) and calls in at the moments
 * a choice is made or judged; this module holds the rules:
 *
 *   1. Trade trust — rival GMs remember lopsided deals by the shared market
 *      currency (playerValue + pickValue). Fair deals build trust; one fleecing
 *      costs trust with THAT GM; a pattern of them makes him charge a premium.
 *   2. Revenge games — a traded player's first meeting with his old club.
 *   3. Trade hindsight — 1- and 3-year re-grades of every significant deal.
 *   4. Coach hires — graded against the roster he inherited.
 *   5. GM identity — labels derived from habits, never asserted.
 *
 * Fun over realism: normal play and autopilot are never penalised; only an
 * exploit pattern (repeat fleecing, repeat broken promises) costs anything,
 * and it fades.
 */
import { emptyGMMoney, type GMMoneyState, type GMApproach } from '@engine/league/gmContract'
import { seasonLabel } from '@engine/shared/seasonLabel'

/* ═══════════════════════════ 1. trade trust ═══════════════════════════ */

/** One done deal as the partner remembers it. */
export interface DealMemory {
  year: number
  day: number
  /** User's edge by the market currency: (got − gave) / scale. >0 = user won. */
  margin: number
  /** "Smith for Jones and a 2nd" — for the relationship view and the phone. */
  label: string
}

/** A deal this lopsided (about 1.5x by market value) is a fleecing. */
export const FLEECE_MARGIN = 0.4
/** How long a fleecing is remembered, in seasons (this one and the next two). */
export const GRUDGE_SEASONS = 3

/** The user's edge in a done deal by the shared market currency. */
export function dealMargin(userGave: number, userGot: number): number {
  const scale = Math.max(15, (Math.abs(userGave) + Math.abs(userGot)) / 2)
  return (userGot - userGave) / scale
}

/** How the partner's trust moves on a done deal. Fair deals (and overpays)
 *  build it like they always did; a lopsided one costs trust proportionally. */
export function trustDelta(margin: number): number {
  if (margin <= 0.15) return margin < -0.25 ? 8 : 6
  return Math.max(-14, Math.round(6 - 30 * (margin - 0.15)))
}

/** Fleecings of this club still remembered this season. */
export function fleecesRemembered(deals: readonly DealMemory[] | undefined, year: number): DealMemory[] {
  return (deals ?? []).filter((d) => d.margin >= FLEECE_MARGIN && year - d.year < GRUDGE_SEASONS)
}

/** Extra bar a burned GM sets on your next offer (added to his acceptance
 *  threshold). One fleecing is fine; the second and third cost. */
export function grudgePremium(fleeces: number): number {
  if (fleeces <= 1) return 0
  return fleeces === 2 ? 0.08 : 0.15
}

/** League-wide standing change on a done deal. */
export function standingDelta(margin: number, fleecesBefore: number): number {
  if (margin < FLEECE_MARGIN) return 1
  return fleecesBefore >= 1 ? -1 : 0
}

/* ═══════════════════════════ 2. revenge games ═══════════════════════════ */

/** Form points a player carries into the first meeting with the club that
 *  traded him (condition.ts reads form at 1% per point, so +2 = ×1.02). */
export const REVENGE_FORM_BUMP = 2
/** A trade older than this many seasons is not a revenge game any more. */
export const REVENGE_SEASONS = 2

/** Did he star tonight? Goal, or two points, or a goalie win on 30+ saves. */
export function starredTonight(s: { goals: number; assists: number; saves?: number; win?: boolean }): boolean {
  return s.goals >= 1 || s.goals + s.assists >= 2 || ((s.saves ?? 0) >= 30 && s.win === true)
}

/* ═══════════════════════════ 3. trade hindsight ═══════════════════════════ */

export interface TradeSide {
  playerIds: string[]
  /** Pick labels at the time ("2028 2nd (NYR)"). */
  picks: string[]
  /** Pick refs to follow into the draft (`${year}-R${round}-${originalTeamId}`). */
  pickRefs: string[]
}

export interface TradeRecord {
  id: string
  year: number
  day: number
  partnerId: string
  partnerAbbr: string
  partnerName: string
  gave: TradeSide
  got: TradeSide
  /** Market value of each side on the day. */
  valueGave: number
  valueGot: number
  label: string
  /** "the Chmelar trade" — named for the biggest name in it. Absent on early records. */
  name?: string
  /** Production with the acquiring club since the deal, by player id. */
  prod: Record<string, { gp: number; pts: number; wins: number }>
  regrades: Array<{ years: number; verdict: RegradeVerdict; userScore: number; partnerScore: number }>
}

export type RegradeVerdict = 'wonBig' | 'won' | 'even' | 'lost' | 'lostBig'

export const TRADE_REGRADE_YEARS = [1, 3] as const
/** A trade is worth re-grading when either side carried a real player or a
 *  first-round-class pick (market value). */
export const SIGNIFICANT_TRADE_VALUE = 20

export function isSignificant(valueGave: number, valueGot: number): boolean {
  return Math.max(Math.abs(valueGave), Math.abs(valueGot)) >= SIGNIFICANT_TRADE_VALUE
}

/** A side's worth in hindsight: what its pieces are worth now plus what they
 *  produced for the club that got them. */
export function hindsightScore(nowValue: number, prod: Array<{ gp: number; pts: number; wins: number }>): number {
  let s = Math.max(0, nowValue)
  for (const p of prod) s += p.pts * 0.3 + p.wins * 0.6
  return s
}

export function regradeVerdict(userScore: number, partnerScore: number): RegradeVerdict {
  const r = (userScore + 5) / (partnerScore + 5)
  if (r >= 1.4) return 'wonBig'
  if (r >= 1.12) return 'won'
  if (r > 0.89) return 'even'
  if (r > 0.71) return 'lost'
  return 'lostBig'
}

export const VERDICT_WORD: Record<RegradeVerdict, string> = {
  wonBig: 'a clear win', won: 'a win', even: 'even', lost: 'a loss', lostBig: 'a clear loss',
}

/* ═══════════════════════════ 4. coach hires ═══════════════════════════ */

export interface CoachHire {
  coachId: string
  name: string
  year: number
  day: number
  teamId: string
  /** Roster strength rank on the day he took the bench (1 = best). */
  inheritedRank: number
  grades: Array<{ year: number; letter: string; finalRank: number }>
}

/** Grade a coach against the roster he inherited: finishing above the roster's
 *  rank is coaching, finishing below it is not. */
export function coachLetter(inheritedRank: number, finalRank: number): string {
  const d = inheritedRank - finalRank
  if (d >= 6) return 'A'
  if (d >= 3) return 'B'
  if (d >= -2) return 'C'
  if (d >= -5) return 'D'
  return 'F'
}

/* ═══════════════════════════ 5. GM identity ═══════════════════════════ */

export type GMLabel =
  | 'wheelerDealer' | 'drafter' | 'capWizard' | 'playersGm' | 'patientBuilder' | 'winNowGambler' | 'promiseBreaker' | 'hardBargainer'

export const GM_LABEL_NAME: Record<GMLabel, string> = {
  wheelerDealer: 'Wheeler-dealer',
  drafter: 'Drafter',
  capWizard: 'Cap wizard',
  playersGm: "Players' GM",
  patientBuilder: 'Patient builder',
  winNowGambler: 'Win-now gambler',
  promiseBreaker: 'Promise-breaker',
  hardBargainer: 'Hard bargainer',
}

/** One finished season of the GM's habits. */
export interface HabitSeason {
  year: number
  teamId: string
  trades: number
  /** First- and second-round picks traded away. */
  topPicksOut: number
  /** Players 30+ brought in by trade. */
  vetsIn: number
  promisesKept: number
  promisesBroken: number
  fleeces: number
  /** League finish and payroll rank (1 = highest payroll). */
  finalRank: number
  payrollRank: number
  teams: number
  roomMorale: number
}

export interface IdentityInput {
  habits: readonly HabitSeason[]
  /** The GM's re-graded draft classes: B+ or better (hits), C or worse (misses). */
  draftHits: number
  draftPublicHits: number
  draftClassesJudged: number
  /** Seasons with the current club. */
  tenure: number
}

export interface GMIdentity {
  labels: GMLabel[]
  /** Why each label is on him, in plain words with the numbers. */
  why: Partial<Record<GMLabel, string>>
}

/** Labels from the last three seasons of habits (the in-progress season is
 *  passed as a habit row too, so a label can appear mid-year). */
export function deriveIdentity(i: IdentityInput): GMIdentity {
  const recent = i.habits.slice(-3)
  const seasons = Math.max(1, recent.length)
  const sum = (k: keyof HabitSeason): number => recent.reduce((s, h) => s + (h[k] as number), 0)
  const labels: GMLabel[] = []
  const why: Partial<Record<GMLabel, string>> = {}
  const add = (l: GMLabel, w: string): void => { labels.push(l); why[l] = w }

  const trades = sum('trades')
  if (trades >= 8 && trades / seasons >= 5) add('wheelerDealer', `${trades} trades in ${seasons === 1 ? 'one season' : `${seasons} seasons`}`)
  if (i.draftClassesJudged >= 1 && i.draftHits >= 1 && i.draftHits > i.draftPublicHits) {
    add('drafter', `${i.draftHits} of his ${i.draftClassesJudged} judged draft class${i.draftClassesJudged === 1 ? '' : 'es'} re-graded B+ or better`)
  }
  const wizard = recent.filter((h) => h.finalRank <= Math.ceil(h.teams / 3) && h.payrollRank > Math.ceil(h.teams / 2))
  if (wizard.length >= 1) {
    const h = wizard[wizard.length - 1]!
    add('capWizard', `finished ${ordinal(h.finalRank)} in ${seasonLabel(h.year)} with the ${ordinal(h.payrollRank)}-highest payroll`)
  }
  const kept = sum('promisesKept'), broken = sum('promisesBroken')
  const morale = recent.length ? recent.reduce((s, h) => s + h.roomMorale, 0) / recent.length : 0
  if (kept >= 3 && broken <= 1 && morale >= 60) add('playersGm', `${kept} promises kept, ${broken} broken`)
  if (broken >= 3 && broken > kept + 1) add('promiseBreaker', `${broken} promises broken, ${kept} kept`)
  const picksOut = sum('topPicksOut'), vets = sum('vetsIn')
  if (picksOut >= 3 && vets >= 2) add('winNowGambler', `${picksOut} first- and second-round picks out, ${vets} veterans in`)
  if (i.tenure >= 3 && trades / seasons <= 3 && picksOut <= 1) add('patientBuilder', `${i.tenure} seasons in the chair, ${trades} trade${trades === 1 ? '' : 's'} in the last ${seasons}`)
  const fleeces = sum('fleeces')
  if (fleeces >= 2) add('hardBargainer', `${fleeces} deals that rival GMs felt they lost badly`)
  return { labels, why }
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`
}

/** Free-agent pull of the GM's name: a players' GM draws free agents, a
 *  promise-breaker makes agents ask for more. Returns an asking-salary factor. */
export function agentAskFactor(labels: readonly GMLabel[]): number {
  if (labels.includes('promiseBreaker')) return 1.06
  if (labels.includes('playersGm')) return 0.97
  return 1
}

/* ═══════════════════════════ the saved state ═══════════════════════════ */

export interface ConsequencesState {
  /** Done-deal memory per partner club. */
  deals: Record<string, DealMemory[]>
  /** Every user trade worth re-grading. */
  trades: TradeRecord[]
  /** `${playerId}|${oppTeamId}` revenge meetings already played. */
  revengeDone: string[]
  coachHires: CoachHire[]
  /** Habit rows, one per finished season, plus the live one (`year` = now). */
  habits: HabitSeason[]
  identity: GMIdentity
  /** Labels announced in the press already (once per label per club). */
  labelsAnnounced: string[]
  money: GMMoneyState
  /** Career setting: the board may dismiss the GM. Default true. */
  boardCanFire: boolean
  /** Open approaches from other clubs (lapse when the draft opens). */
  approaches: GMApproach[]
  /** Why the GM is between jobs, when he is. */
  betweenJobs: 'fired' | 'resigned' | null
  /** The pitch from the job interview: the board holds him to it next season. */
  pitch: { mandate: string; forYear: number; teamId: string } | null
  /** "The one that got away" callbacks already written, by key. */
  gotAway: string[]
  /** Counters for the measurement harness (fires per season). */
  fires: Record<string, number>
  /** Re-graded trades waiting for the next staff meeting. */
  followUps: Array<{ id: string; years: number; verdict: RegradeVerdict; deal: string; facts: string }>
  /** GM job interviews, one per club per summer (gmInterview.ts). Additive. */
  interviews?: InterviewRecord[]
}

/** One job interview as it went: his answers, the owner's replies, the call. */
export interface InterviewRecord {
  teamId: string
  year: number
  offered: boolean
  answers: Record<string, string>
  /** The owner's reply to each answer, then his decision. */
  lines: Array<{ speakerId: 'owner'; text: string }>
  summary: string
  /** The man who got the job instead. */
  rival?: string
}

export function emptyConsequences(): ConsequencesState {
  return {
    deals: {}, trades: [], revengeDone: [], coachHires: [], habits: [], identity: { labels: [], why: {} },
    labelsAnnounced: [], money: emptyGMMoney(), boardCanFire: true, approaches: [], betweenJobs: null, pitch: null,
    gotAway: [], fires: {}, followUps: [],
  }
}

/** Old saves: fill every field the snapshot lacks. */
export function restoreConsequences(raw: Partial<ConsequencesState> | undefined): ConsequencesState {
  const base = emptyConsequences()
  if (!raw) return base
  return {
    ...base,
    ...raw,
    identity: raw.identity ?? base.identity,
    money: { ...base.money, ...(raw.money ?? {}) },
    boardCanFire: raw.boardCanFire ?? true,
    fires: raw.fires ?? {},
    followUps: raw.followUps ?? [],
  }
}

/** Count a fire for the measurement harness (key|year). */
export function countFire(s: ConsequencesState, key: string, year: number): void {
  const k = `${key}|${year}`
  s.fires[k] = (s.fires[k] ?? 0) + 1
}
