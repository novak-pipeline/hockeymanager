/**
 * The GM's lists (docs/LISTS-DESIGN.md): the rules that are not Watching's.
 * What each kind of list is for, the "Sort for me" proposal with its reasons,
 * which pick a kid should last to, how a past draft list did, and the log.
 *
 * Pure and deterministic. `proposeSort` works from the rows the screen shows,
 * so it can never use a number the GM cannot see.
 */
import type { ListLogLine, ListPurpose, PlayerList, WatchSnapshot } from '@domain/scouting'
import type { ListMoveView, ListRecordView, ListRow } from './views'
import { moneyProse, ordinal, type WatchFacts } from './watching'

export const LIST_NAMES: Record<Exclude<ListPurpose, 'custom' | 'live'>, string> = {
  draft: 'Draft class', trade: 'Trade targets', freeAgents: 'Free agents',
}

export const TIER_NAMES = ['Not sorted', 'Tier 1', 'Tier 2', 'Maybe'] as const

export const LOG_MAX = 150
export const LIST_NAME_MAX = 40
export const TAG_MAX = 20
export const NOTE_MAX = 400
/** A live list has to be a list: past this many matches it is the database. */
export const LIVE_MAX = 1000
/** Rows a live list shows. */
export const LIVE_ROWS = 300

export function logLine(list: PlayerList, date: string, text: string): void {
  list.log.push({ date, text } satisfies ListLogLine)
  if (list.log.length > LOG_MAX) list.log.splice(0, list.log.length - LOG_MAX)
}

/** "Skating " → "skating": one spelling per tag. */
export function cleanTag(tag: string): string {
  return tag.replace(/\s+/g, ' ').trim().toLowerCase().slice(0, TAG_MAX)
}

/** A free agent target who took a new deal where he was is off the board too. */
export function reSigned(prev: WatchSnapshot, f: WatchFacts): string | null {
  if (!prev.teamId || prev.teamId !== f.teamId || f.expiryYear <= prev.expiryYear) return null
  return `Re-signed with ${f.teamAbbr}, ${f.yearsRemaining} ${f.yearsRemaining === 1 ? 'year' : 'years'} at ${moneyProse(f.salary)}`
}

/** One of our picks: known once the order is drawn, a guess off the table before it. */
export interface OurPick { overall: number; round: number; about: boolean }

/** The latest of our picks a kid should still be there at, by the public list. */
export function lastsTo(publicRank: number | undefined, picks: readonly OurPick[]): { text: string; key: number } {
  if (publicRank === undefined) return { text: 'Late, or not drafted', key: 99 }
  if (picks.length === 0) return { text: 'We have no picks', key: 99 }
  let at = -1
  for (let i = picks.length - 1; i >= 0; i--) if (publicRank >= picks[i]!.overall - 2) { at = i; break }
  if (at < 0) return { text: 'Gone before we pick', key: -1 }
  const p = picks[at]!
  return { text: p.about ? `Our ${ordinal(p.round)}-rounder (about ${ordinal(p.overall)})` : `Our ${ordinal(p.overall)}`, key: at }
}

type Verdict = { tier: 1 | 2 | 3; reason: string; key: number }

const down = (v: Verdict, reason: string): Verdict => ({ tier: Math.min(3, v.tier + 1) as 1 | 2 | 3, reason, key: v.key })

function draftVerdict(r: ListRow): Verdict {
  const d = r.draft
  const key = (d?.ourRank ?? 500) + (d?.publicRank ?? 500) / 1000
  if (!d) return { tier: 3, reason: 'Not in this draft', key: 9999 }
  // No scout of ours on him and no read either. With a read, an old report or the league's word got us there.
  if (r.eyes === 0 && r.currentStars === null) return { tier: 3, reason: 'Nobody of ours has seen him', key }
  if (d.lastsKey === -1) return { tier: 3, reason: `The public has him ${ordinal(d.publicRank!)}: gone before we pick`, key }
  if (d.ourRank === undefined) return { tier: 3, reason: r.eyes === 0 ? 'We have a file on him, and he is not in our top 64' : 'We have seen him, and he is not in our top 64', key }
  const where = d.publicRank !== undefined
    ? `We have him ${ordinal(d.ourRank)}, the public ${ordinal(d.publicRank)}`
    : `We have him ${ordinal(d.ourRank)}, and he is on no public list`
  const v: Verdict = { tier: d.lastsKey === 0 ? 1 : 2, reason: where, key }
  const doubt = r.changes.find((c) => c.kind === 'read' && c.tone === 'bad')
  if (doubt) return down(v, doubt.text)
  if ((d.spread ?? 0) >= 25) return { ...v, reason: `${where}. Our scouts are split by ${d.spread} places` }
  return v
}

/** "centre" → "We need a centre". */
const weNeed = (spot: string): string => (spot === 'defence' ? 'We need help on defence' : `We need a ${spot}`)

function tradeVerdict(r: ListRow): Verdict {
  const t = r.trade
  const got = r.onBlock ? 'he is on the block'
    : t?.blockReason ? `his club would move him (${t.blockReason})`
      : r.yearsLeft <= 1 && !r.own ? 'he is in the last year of his deal'
        : t?.stance === 'Rebuilding' && r.age >= 27 ? 'his club is rebuilding' : ''
  const key = (t?.fits ? 0 : 10) + (got ? 0 : 5) - (r.currentStars ?? 0)
  const said = t?.fits ? (got ? `${weNeed(t.fits)}, and ${got}` : `${weNeed(t.fits)}, but his club has no reason to sell`)
    : got ? `${got.charAt(0).toUpperCase()}${got.slice(1)}, but we are not short there` : ''
  const v: Verdict = t?.fits && got ? { tier: 1, reason: said, key }
    : t?.fits || got ? { tier: 2, reason: said, key }
      : { tier: 3, reason: r.currentStars === null ? 'We have no read on him' : 'We are not short there, and his club has no reason to sell', key }
  return r.noTrade && v.tier < 3 ? down(v, `${said}. He has a no-trade clause`) : v
}

function faVerdict(r: ListRow): Verdict {
  const f = r.fa
  const heat = f?.interest === 'keen' ? 0 : f?.interest === 'warm' ? 1 : f?.interest === 'cold' ? 3 : 2
  const key = heat + (f?.fits ? 0 : 5) - (r.currentStars ?? 0) / 10
  if (!f?.onMarket) {
    return f?.fits ? { tier: 2, reason: `${weNeed(f.fits)}, but he is still under contract`, key }
      : { tier: 3, reason: 'Still under contract, and we are not short there', key }
  }
  if (f.interest === 'cold') return { tier: 3, reason: 'His camp is cold on us', key }
  if (f.fits) return { tier: 1, reason: `${weNeed(f.fits)}, and his camp is ${f.interest ?? 'warm'} on us`, key }
  return { tier: 2, reason: `His camp is ${f.interest ?? 'warm'} on us, but we are not short there`, key }
}

function plainVerdict(r: ListRow): Verdict {
  return { tier: r.triage === 'look' ? 1 : r.triage === 'watch' ? 2 : 3, reason: r.triageWhy, key: -r.score }
}

/**
 * "Sort for me": where each name should sit by what the list is for, one line
 * of reason per man who would move, and the whole order. Nothing is applied:
 * the GM takes all of it, some of it, or none.
 */
export function proposeSort(rows: readonly ListRow[], purpose: ListPurpose | 'watching'): {
  moves: ListMoveView[]
  order: Array<{ playerId: string; tier: 1 | 2 | 3 }>
} {
  const judge = purpose === 'draft' ? draftVerdict : purpose === 'trade' ? tradeVerdict : purpose === 'freeAgents' ? faVerdict : plainVerdict
  const all = rows.map((r) => ({ r, v: judge(r) }))
    .sort((a, b) => a.v.tier - b.v.tier || a.v.key - b.v.key || a.r.order - b.r.order)
  return {
    moves: all.filter(({ r, v }) => r.tier !== v.tier)
      .map(({ r, v }) => ({ playerId: r.playerId, name: r.name, from: r.tier, to: v.tier, reason: v.reason })),
    order: all.map(({ r, v }) => ({ playerId: r.playerId, tier: v.tier })),
  }
}

/** "your 2029 list: 3 of your Tier 1 went before your pick". */
export function recordLine(rows: ListRecordView['rows'], ourFirst: number | undefined): string {
  const n = rows.length
  if (n === 0) return 'Nobody was on this list.'
  const ours = rows.filter((r) => r.ours && r.pick !== undefined).length
  const others = rows.filter((r) => !r.ours && r.pick !== undefined).length
  const never = n - ours - others
  const parts = [ours > 0 ? `we drafted ${ours}` : 'we drafted none of them']
  if (others > 0) parts.push(`other clubs took ${others}`)
  if (never > 0) parts.push(`${never} went undrafted`)
  const list = parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]!}`
  const top = rows.filter((r) => r.tier === 1)
  const before = ourFirst === undefined ? 0 : top.filter((r) => r.pick !== undefined && r.pick < ourFirst).length
  return `${n} ${n === 1 ? 'name' : 'names'}: ${list}.`
    + (before > 0 ? ` ${before} of your ${top.length} in Tier 1 went before our first pick (${ordinal(ourFirst!)}).` : '')
}
