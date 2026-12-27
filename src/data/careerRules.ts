/**
 * Custom league rules, chosen when a career starts and kept in its save (docs/WORKSHOP.md, "Custom league rules").
 * Only rules the engine already reads as data are here, and every one holds for all clubs and every season. A rule
 * left out of the object is the real one, so a career with none of them is exactly the career it always was.
 *
 * They cover the big league only: the farm league, the feeder leagues and national teams keep their own formats.
 */
import type { League, Team, TeamId } from '@domain'
import { applyTiers } from '@engine/league/tiers'
import { buildWeightedSchedule, type LeagueData, type ScheduleTeam } from './generate'

export interface CareerRules {
  /** Regular-season games per club, every season. */
  games?: 56 | 70 | 82
  /** Tied regular-season games: ten minutes of 3-on-3 then a shootout, or 3-on-3 until someone scores. */
  overtime?: 'tenMinutes' | 'untilGoal'
  /** What the salary cap does each summer, in per cent. */
  capGrowth?: 0 | 8
  /** Longest contract a club may give its own player; one year less for anyone else's. */
  maxTerm?: 5 | 8
  /** Rounds in the entry draft. */
  draftRounds?: 4 | 5
  /** What a result pays: 3-2-1-0, or two for any win and nothing for any loss. */
  points?: 'threeTwoOne' | 'winOnly'
  /** Playoff series: best of this many. */
  series?: 5
  /** The ceiling, in per cent of the real one. The floor and what players ask stay where the real cap puts them. */
  capSize?: 120 | 150
  /** The trade deadline: middle of January, or late March. */
  deadline?: 'early' | 'late'
  /** Men sent to the farm pass no waivers. */
  waivers?: 'off'
  /** No contract carries a no-trade or no-move clause. */
  noTradeClauses?: 'off'
  /** Two divisions of sixteen, three clubs up and three down every summer. */
  tiers?: 'three'
}

export type CareerRuleKey = keyof CareerRules

/** Every choice besides the real rule, in the order the screen shows them. */
export const CAREER_RULE_CHOICES = {
  games: [56, 70, 82],
  points: ['threeTwoOne', 'winOnly'],
  overtime: ['tenMinutes', 'untilGoal'],
  series: [5],
  capSize: [120, 150],
  capGrowth: [0, 8],
  maxTerm: [5, 8],
  noTradeClauses: ['off'],
  waivers: ['off'],
  deadline: ['early', 'late'],
  draftRounds: [4, 5],
  tiers: ['three'],
} as const satisfies { [K in CareerRuleKey]: ReadonlyArray<NonNullable<CareerRules[K]>> }

export const CAREER_RULE_KEYS = Object.keys(CAREER_RULE_CHOICES) as CareerRuleKey[]

/** Keep only known rules with an offered value; undefined when nothing differs from the real rules. */
export function cleanCareerRules(raw: unknown): CareerRules | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const out: Record<string, unknown> = {}
  for (const k of CAREER_RULE_KEYS) {
    const v = Object.hasOwn(raw, k) ? (raw as Record<string, unknown>)[k] : undefined
    if ((CAREER_RULE_CHOICES[k] as readonly unknown[]).includes(v)) out[k] = v
  }
  return Object.keys(out).length > 0 ? (out as CareerRules) : undefined
}

/** The season length is dealt out per division rival, conference rival and the rest, which only comes out even in the
 *  real shape: two conferences, four divisions of eight. One entry per club: its conference and its division. */
export function canSetGames(clubs: ReadonlyArray<{ conference: string; division: string }>): boolean {
  const size = (key: 'conference' | 'division'): string => {
    const n = new Map<string, number>()
    for (const c of clubs) n.set(c[key], (n.get(c[key]) ?? 0) + 1)
    return [...n.values()].join()
  }
  return size('conference') === '16,16' && size('division') === '8,8,8,8'
}

const seats = (data: { league: Pick<League, 'teams'>; teams: Map<TeamId, Team> }): Array<{ conference: string; division: string }> =>
  data.league.teams.map((id) => ({ conference: String(data.teams.get(id)?.conferenceId), division: String(data.teams.get(id)?.divisionId) }))

/** Put the chosen rules into a league that has not started yet (before `new Career`). No rules: the data is untouched. */
export function applyCareerRules(data: LeagueData, raw: unknown): void {
  const rules = cleanCareerRules(raw)
  if (!rules) return
  const { league } = data
  if (!canSetGames(seats(data))) { delete rules.games; delete rules.tiers }
  if (Object.keys(rules).length === 0) return
  league.careerRules = rules
  if (rules.maxTerm !== undefined) {
    league.ownContractRules = { ...league.ownContractRules, maxTermOwnClub: rules.maxTerm, maxTermFreeAgent: rules.maxTerm - 1 }
  }
  if (rules.capSize !== undefined) {
    for (const id of league.teams) {
      const f = data.teams.get(id)!.finances
      f.salaryCap = Math.round((f.salaryCap * rules.capSize) / 100 / 100_000) * 100_000
    }
  }
  if (rules.games !== undefined) {
    league.gamesPerSeason = rules.games
    const clubs: ScheduleTeam[] = league.teams.map((id) => {
      const t = data.teams.get(id)!
      return { id, conferenceId: t.conferenceId, divisionId: t.divisionId }
    })
    league.schedule = buildWeightedSchedule(clubs, league.season.year, { gamesPerSeason: rules.games })
  }
  if (rules.tiers !== undefined) applyTiers(data)
}
