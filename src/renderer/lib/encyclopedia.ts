/**
 * GM encyclopedia topics (screens/EncyclopediaScreen.tsx) and the engine files each article is written from. When
 * one of those files changes a rule, the article's text in the i18n tables (ency.<topic>.*) must change with it.
 */
import type { CareerRuleKey, CareerRules } from '@data/careerRules'

export const ENCYCLOPEDIA_TOPICS = [
  'season', 'cap', 'waivers', 'rfaUfa', 'arbitration', 'offerSheets', 'ltir', 'elc', 'draft', 'trades', 'scouting', 'development', 'ratings',
] as const

export type EncyclopediaTopic = (typeof ENCYCLOPEDIA_TOPICS)[number]

export function isEncyclopediaTopic(x: unknown): x is EncyclopediaTopic {
  return typeof x === 'string' && (ENCYCLOPEDIA_TOPICS as readonly string[]).includes(x)
}

/** The career's own league rules that change an article: it opens with what this career does instead. */
const TOPIC_RULES: Partial<Record<EncyclopediaTopic, readonly CareerRuleKey[]>> = {
  season: ['games', 'points', 'overtime', 'series', 'tiers'],
  cap: ['capSize', 'capGrowth'],
  waivers: ['waivers'],
  rfaUfa: ['maxTerm'],
  draft: ['draftRounds'],
  trades: ['deadline', 'noTradeClauses'],
}

/** The career's rules an article has to open with; empty when it stands as written. */
export function rulesFor(topic: EncyclopediaTopic, own: CareerRules | null): CareerRules {
  return Object.fromEntries((TOPIC_RULES[topic] ?? []).filter((k) => own?.[k] !== undefined).map((k) => [k, own![k]])) as CareerRules
}

export const ENCYCLOPEDIA_SOURCES: Record<EncyclopediaTopic, readonly string[]> = {
  season: ['src/engine/league/playoffs.ts (seeding, series)', 'src/engine/shared/rules.ts (overtime)', 'src/engine/league/customRules.ts (points)', 'src/engine/league/tiers.ts (promotion and relegation)'],
  cap: ['src/engine/league/contracts.ts (capUsedFor, cap growth, floor)', 'src/engine/league/economy.ts (max contract)', 'src/engine/career/career.ts (ROSTER_HARD_CAP, roster minimums, LTIR relief)'],
  waivers: ['src/engine/league/contracts.ts (waiver eligibility)', 'src/engine/career/career.ts (send-down claims, WAIVER_WINDOW_DAYS, claimWaiver)'],
  rfaUfa: ['src/engine/league/contracts.ts (status, qualifying offer, RFA discount, FRENZY)', 'src/engine/career/seasonSpans.ts (windows)', 'src/engine/career/career.ts (QO deadline, AGM cap limit, term limits)'],
  arbitration: ['src/engine/league/contracts.ts (eligibility)', 'src/engine/career/career.ts (filing, comparables, award, settle, walk-away)'],
  offerSheets: ['src/engine/career/career.ts (compensation tiers, OFFER_SHEET_WINDOW, match chance, AI sheets)'],
  ltir: ['src/engine/career/career.ts (LTIR_MIN_GAMES, relief, emergency recalls)'],
  elc: ['src/engine/league/entryLevel.ts (length, cap, bonuses, slide, rights)'],
  draft: ['src/engine/career/career.ts (rounds, pick horizon, eligibility, order)', 'src/engine/career/tentpoles.ts (lottery)'],
  trades: ['src/engine/career/career.ts (deadline)', 'src/engine/career/seasonSpans.ts (holiday freeze)', 'src/engine/league/trades.ts (retention)', 'src/engine/league/contracts.ts (no-trade clauses)'],
  scouting: ['src/engine/league/scouting.ts (knowledge, decay, gain, bands)', 'src/domain/scouting.ts (assignments)'],
  development: ['src/engine/league/offseason.ts (growth, peak, decline)', 'src/engine/league/inSeasonDevelopment.ts', 'src/engine/league/practice.ts (focus)', 'src/engine/career/career.ts (mentors, coach, load)'],
  ratings: ['src/engine/career/profileAttributes.ts (1–20 scale)', 'src/engine/ratings/composites.ts (stars)', 'src/engine/ratings/radar.ts'],
}
