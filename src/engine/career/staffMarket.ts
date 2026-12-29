/**
 * THE STAFF JOB MARKET (queue 11b): the 1 to 20 sheet every staff man has, what the league says about a man who is not
 * ours yet, and the talks with him. PURE: the career finds the men and seats them.
 */
import { stableSeed } from '@engine/story/prose'
import type { StaffAttributes, StaffMember } from '@engine/league/staff'
import { payRate, payStep, SCOUT_PAY, type StaffCase, type StaffRole } from './staffDeals'

type Key = keyof StaffAttributes
const roll = (key: string): number => (stableSeed(key) % 10_000) / 10_000

/** What each job is measured on. `eye`: read from his judgment, not from how well he does the job as a whole. */
const SHEET: Record<StaffRole, readonly Key[]> = {
  headCoach: ['tactics', 'lineMatching', 'powerplay', 'penaltyKill', 'manManagement', 'motivating', 'discipline', 'developingYoungsters'],
  assistantCoach: ['coachingForwards', 'coachingDefensemen', 'coachingGoaltenders', 'coachingTechnique', 'powerplay', 'penaltyKill', 'manManagement', 'developingYoungsters'],
  assistantGM: ['judgingPlayers', 'judgingPotential', 'business', 'patience', 'manManagement'],
  scout: ['judgingPlayers', 'judgingPotential', 'tactics', 'developingYoungsters', 'patience', 'discipline'],
  physio: ['physiotherapy', 'manManagement', 'patience', 'discipline'],
  dataAnalyst: ['judgingPlayers', 'judgingPotential', 'tactics'],
}
const EYE = new Set<Key>(['judgingPlayers', 'judgingPotential'])
/** The heart of the job: it follows how good he is closely. The rest is who he happens to be. */
const CORE: Record<StaffRole, readonly Key[]> = {
  headCoach: ['tactics', 'lineMatching', 'manManagement'], assistantCoach: ['coachingTechnique'], assistantGM: ['business'],
  scout: [], physio: ['physiotherapy'], dataAnalyst: ['tactics'],
}
/** A specialist is a specialist: these words in his job title lift one line of the sheet. */
const SPECIAL: Array<[RegExp, Key]> = [
  [/power play/i, 'powerplay'], [/penalty kill/i, 'penaltyKill'], [/goalt/i, 'coachingGoaltenders'], [/defen[sc]/i, 'coachingDefensemen'],
  [/forward|offen[sc]/i, 'coachingForwards'], [/skill/i, 'coachingTechnique'], [/develop|prospect/i, 'developingYoungsters'],
]
const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n))

/** His 1 to 20 sheet: the one on file, or one drawn from how good he is. The same every time. */
export function staffSheet(m: StaffMember): StaffAttributes {
  if (m.attributes && Object.keys(m.attributes).length > 0) return m.attributes
  if (m.role === 'owner') return {}
  const role = m.role as StaffRole
  const out: StaffAttributes = {}
  for (const k of SHEET[role]) {
    const core = EYE.has(k) || CORE[role].includes(k)
    const base = EYE.has(k) ? m.judgment / 5 : 5 + (m.rating - 40) * 0.26
    const wander = (roll(`sheet|${m.id}|${k}`) - 0.5) * (core || m.leans?.[k] !== undefined ? 3 : 8)
    const lift = m.specialty && SPECIAL.some(([re, key]) => key === k && re.test(m.specialty!)) ? 3 : 0
    out[k] = Math.round(clamp(base + wander + lift + (m.leans?.[k] ?? 0), 1, 20))
  }
  return out
}

/** The sheet as the league tells it, for a man who has not worked here: each line up to two off, either way. */
export function heardSheet(m: StaffMember): StaffAttributes {
  const out: StaffAttributes = {}
  for (const [k, v] of Object.entries(staffSheet(m)) as Array<[Key, number]>) {
    out[k] = Math.round(clamp(v + Math.round((roll(`heard|${m.id}|${k}`) - 0.5) * 5), 1, 20))
  }
  return out
}

/** Talks with a man on the market: he asks the going rate and has a little room under it. */
export function openJobCase(m: StaffMember, ask: number, years: number, season: number): StaffCase {
  const step = payStep(m.role as StaffRole)
  const least = m.role === 'scout' ? SCOUT_PAY.low : step
  const room = 0.05 + roll(`job|${m.id}|${season}`) * 0.08
  return { staffId: m.id, ask, years, floor: Math.min(ask, Math.max(least, Math.round((ask * (1 - room)) / step) * step)), offers: 0 }
}

/** What he asks to come to a club. `lessPct`: he wants to work for this GM and asks that much less. */
export const jobAsk = (m: StaffMember, season: number, ceiling = Infinity, lessPct = 0): number => {
  const rate = payRate(m, season)
  if (lessPct <= 0) return Math.min(rate, ceiling)
  const step = payStep(m.role as StaffRole)
  const less = Math.round((rate * (1 - lessPct / 100)) / step) * step
  return Math.min(m.role === 'scout' ? Math.max(SCOUT_PAY.low, less) : less, ceiling)
}
