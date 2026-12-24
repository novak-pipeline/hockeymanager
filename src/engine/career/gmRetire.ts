/**
 * The GM retires (docs/GM-CAREER-AUDIT.md, "Retirement"): the farewell written
 * from his record, and the Hall's verdict on it. The career ends there: the
 * save keeps the record and the farewell, and the calendar no longer moves.
 *
 * The verdict reads the same builders' bar the June committee uses (hall.ts
 * BUILDER_BAR: 3 a season, 12 a Cup) and the same two-a-year builder cap:
 *  - member: the committee already voted him in while he was in the chair;
 *  - firstBallot: his record clears the bar and no builder on file has more,
 *    so next June's class takes him;
 *  - waits: he clears the bar, but more builders with bigger records than
 *    the two a year the Hall takes are ahead of him;
 *  - short: he does not clear the bar.
 *
 * Pure, deterministic and JSON-safe: plain facts in, words out. Variant pools
 * at equal specificity; selection is `pickStable` on the name and the year.
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import { renderTemplate } from '@engine/story/contentEngine'
import { pickStable, prosaicList } from '@engine/story/prose'
import { BUILDER_BAR, BUILDER_PER_CUP, BUILDER_PER_SEASON, HALL_MAX_BUILDERS } from '@engine/story/hall'
import { seasonLabel } from '@engine/shared/seasonLabel'

export type GMHallVerdict = 'member' | 'firstBallot' | 'waits' | 'short'

export interface GMFarewellFacts {
  name: string
  /** The last season he ran (the year it opened in). */
  year: number
  seasons: number
  /** Clubs he ran, in order. */
  clubs: string[]
  wins: number
  losses: number
  playoffApps: number
  cups: number
  /** His best trade by hindsight, when one aged in his favour. */
  bestTrade: { name: string; year: number; partnerAbbr: string } | null
  /** His draft pick with the most NHL games, when one has played. */
  draftee: { name: string; gp: number } | null
  /** Already voted into the Hall (the class year), or null. */
  hallClassYear: number | null
  /** Builder scores of the other men waiting on the committee (not yet in). */
  rivalScores: number[]
  /** The class the committee's next June vote names. */
  nextClassYear: number
}

export interface GMFarewell {
  headline: string
  body: string
  verdict: GMHallVerdict
  score: number
  bar: number
  /** Builders on file with more than him (only meaningful when he clears the bar). */
  ahead: number
  /** The class he goes in with: already named, or next June's when he is a first-ballot man. */
  classYear: number | null
  /** The verdict in one sentence (the farewell's last line). */
  verdictLine: string
}

/** The committee's read of a retiring GM. */
export function gmHallVerdict(f: Pick<GMFarewellFacts, 'seasons' | 'cups' | 'hallClassYear' | 'rivalScores'>): { verdict: GMHallVerdict; score: number; ahead: number } {
  const score = f.seasons * BUILDER_PER_SEASON + f.cups * BUILDER_PER_CUP
  const ahead = f.rivalScores.filter((s) => s >= BUILDER_BAR && s > score).length
  if (f.hallClassYear !== null) return { verdict: 'member', score, ahead: 0 }
  if (score < BUILDER_BAR) return { verdict: 'short', score, ahead }
  return { verdict: ahead < HALL_MAX_BUILDERS ? 'firstBallot' : 'waits', score, ahead }
}

const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const word = (n: number): string => NUM[n] ?? String(n)
const cupWords = (n: number): string => n === 1 ? 'a Cup' : `${word(n)} Cups`
const appsWords = (n: number): string => n === 0 ? 'no trips to the playoffs' : n === 1 ? 'one trip to the playoffs' : `${word(n)} trips to the playoffs`
const seasonsWords = (n: number): string => n === 1 ? 'one season' : `${word(n)} seasons`
function clubWords(clubs: string[]): string {
  return clubs.length === 0 ? 'nobody' : prosaicList(clubs.map((c) => `the ${c}`))
}

const BODY_POOL: ContentVariant[] = [
  // a Cup on the record
  { id: 'gr.cup.a', conditions: { cups: true }, text: `You leave the chair after {seasons} running {clubs}: {record}, {apps} and {cupWords}. {trade}{draftee}{verdict}` },
  { id: 'gr.cup.b', conditions: { cups: true }, text: `It ends here, after {seasons} running {clubs}. The record reads {record}, with {cupWords} and {apps}. {trade}{draftee}{verdict}` },
  // a long career without one
  { id: 'gr.long.a', conditions: { cups: false, long: true }, text: `You hand in the keys after {seasons} running {clubs}: {record} and {apps}, no Cup. {trade}{draftee}{verdict}` },
  { id: 'gr.long.b', conditions: { cups: false, long: true }, text: `That's {seasons} in the chair at {clubs}: {record}, {apps}, and the Cup never came. {trade}{draftee}{verdict}` },
  // a short one
  { id: 'gr.short.a', conditions: { cups: false, long: false, played: true }, text: `You're done after {seasons} with {clubs}. The record reads {record}, with {apps}. {trade}{draftee}{verdict}` },
  { id: 'gr.short.b', conditions: { cups: false, long: false, played: true }, text: `You walk away after {seasons} with {clubs}: {record} and {apps}. {trade}{draftee}{verdict}` },
  // before a season was finished
  { id: 'gr.none.a', conditions: { played: false }, text: `You walk away from {clubs} before a season is in the books. {verdict}` },
  { id: 'gr.none.b', conditions: { played: false }, text: `No season finished, and you're gone from {clubs}. {verdict}` },
]

const HEAD_POOL: ContentVariant[] = [
  { id: 'grh.a', conditions: {}, text: `{name} retires as a general manager` },
  { id: 'grh.b', conditions: {}, text: `{name} steps away from the GM's chair` },
]

/** The verdict in one sentence, true to the committee's arithmetic. */
export function verdictLine(v: GMHallVerdict, f: Pick<GMFarewellFacts, 'seasons' | 'cups' | 'hallClassYear' | 'nextClassYear'>, score: number, ahead: number): string {
  if (v === 'member') return `The Hall already has your plaque: the committee took you as a builder in ${f.hallClassYear}.`
  if (v === 'firstBallot') return `The builders' committee meets in June, and no man waiting on it has a bigger record. You go into the Hall with the class of ${f.nextClassYear}.`
  if (v === 'waits') return `Your record clears the Hall's bar for builders, but ${word(ahead)} men with more are waiting and the Hall takes two a year. Your turn will come.`
  const short = BUILDER_BAR - score
  const seasons = Math.ceil(short / BUILDER_PER_SEASON)
  const cups = Math.ceil(short / BUILDER_PER_CUP)
  const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth']
  const cupPart = f.cups === 0
    ? (cups === 1 ? 'or a Cup' : `or ${word(cups)} Cups`)
    : (cups === 1 ? `or a ${ORD[f.cups] ?? 'another'} Cup` : `or ${word(cups)} more Cups`)
  const more = seasons === 1 ? 'one more season' : `${word(seasons)} more seasons`
  return `The Hall won't call. It would have taken ${more} in the chair, ${cupPart}.`
}

/** The farewell: the record, the trade and the pick they will remember, and the Hall's verdict. */
export function gmFarewell(f: GMFarewellFacts): GMFarewell {
  const { verdict, score, ahead } = gmHallVerdict(f)
  const vLine = verdictLine(verdict, f, score, ahead)
  const trade = f.bestTrade ? `The trade they'll remember is ${f.bestTrade.name} with ${f.bestTrade.partnerAbbr} in ${seasonLabel(f.bestTrade.year)}, and it aged your way. ` : ''
  const draftee = f.draftee && f.draftee.gp > 0 ? `${f.draftee.name}, your pick, has ${f.draftee.gp} NHL games. ` : ''
  const ctx = { cups: f.cups > 0, long: f.seasons >= 5, played: f.seasons > 0 }
  const key = `gmretire|${f.name}|${f.year}`
  const v = pickStable(BODY_POOL, ctx, key)
  const h = pickStable(HEAD_POOL, {}, key)
  const slots: Record<string, string> = {
    name: f.name,
    seasons: seasonsWords(f.seasons),
    clubs: clubWords(f.clubs),
    record: `${f.wins}-${f.losses}`,
    apps: appsWords(f.playoffApps),
    cupWords: cupWords(f.cups),
    trade,
    draftee,
    verdict: vLine,
  }
  const body = (v ? renderTemplate(v.text, slots) : `You retire after ${slots.seasons}. ${vLine}`).replace(/\s+/g, ' ').trim()
  return {
    headline: h ? renderTemplate(h.text, slots) : `${f.name} retires`,
    body,
    verdict,
    score,
    bar: BUILDER_BAR,
    ahead,
    classYear: verdict === 'member' ? f.hallClassYear : verdict === 'firstBallot' ? f.nextClassYear : null,
    verdictLine: vLine,
  }
}
