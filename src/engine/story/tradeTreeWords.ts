/**
 * Trade trees in words (docs/CHRONICLE.md): the view lines for every branch,
 * the side summaries, the verdict, the profile's "came from" line and the
 * five-years-on news. Every clause is read off a TradeTree; nothing guessed.
 */
import type { ContentVariant } from './contentEngine'
import { prosaicList } from './prose'
import { seasonLabel } from '@engine/shared/seasonLabel'
import { treeVerdict, treeWeight, type TradeTree, type TreeNode, type TreeTotals } from './tradeTree'
import type { TradeTreeNodeView, TradeTreeView } from '@engine/career/views'

export interface TreeNames {
  abbr: (teamId: string) => string
  name: (teamId: string) => string
}

const fmt = (n: number): string => n.toLocaleString('en-US')
const ROUND = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh']

/** "2028 R1 (PHI)" → "PHI's 2028 first-round pick". Anything else passes through. */
export function pickWords(label: string): string {
  const m = /^(\d{4}) R(\d+) \(([^)]+)\)$/.exec(label)
  if (!m) return label
  const r = Number(m[2])
  return `${m[3]}'s ${m[1]} ${ROUND[r] ?? `round-${r}`}${ROUND[r] ? '-round' : ''} pick`
}
const pl = (n: number, one: string, many = `${one}s`): string => `${fmt(n)} ${n === 1 ? one : many}`

/** When the deal was made, as a fan would say it. */
export function dealWhen(year: number, day: number, phase?: string): string {
  if (day > 0) return `during the ${seasonLabel(year)} season`
  if (phase === 'preseason') return `before the ${seasonLabel(year)} season`
  return `in the summer of ${year + 1}`
}

/** "212 points in 340 games" / "88 wins in 160 games" / null when he never played for them. */
export function productionPhrase(t: TreeTotals, goalie: boolean): string | null {
  if (t.gp <= 0) return null
  return goalie ? `${pl(t.wins, 'win')} in ${pl(t.gp, 'game')}` : `${pl(t.points, 'point')} in ${pl(t.gp, 'game')}`
}

function nodeView(n: TreeNode, names: TreeNames): TradeTreeNodeView {
  const at = names.abbr(n.holderTeamId)
  if (n.kind === 'pick') {
    n = { ...n, label: pickWords(n.label) }
    if (n.outcome === 'pickUsed' && n.drafted) {
      const d = n.drafted
      const slot = d.overall ? `at No. ${d.overall}` : `in round ${d.round ?? '?'}`
      const child = nodeView(d, names)
      return {
        label: n.label,
        line: `Used ${slot} in ${d.draftYear ?? ''} on ${d.label}.`.replace(' in  on', ' on'),
        children: [child],
      }
    }
    if (n.outcome === 'tradedOn' && n.next) {
      return {
        label: n.label,
        line: `Traded on to ${names.abbr(n.next.partnerId)} ${dealWhen(n.next.year, n.next.day)}.`,
        via: `${at} got back:`,
        children: n.next.received.map((c) => nodeView(c, names)),
      }
    }
    if (n.outcome === 'tradedOn') return { label: n.label, line: `Traded on in ${n.exitYear ?? ''}.` }
    if (n.outcome === 'pickHeld') return { label: n.label, line: `Still on ${at}'s books.` }
    return { label: n.label, line: 'The record does not say what became of it.' }
  }
  const goalie = n.position === 'G'
  const prod = productionPhrase(n.own, goalie)
  // Seasons count only after the deal's year, so "no games" could be false
  // for a man who played out the deal season there: say what was counted.
  const did = prod ? `${prod} for ${at}` : `No full season for ${at}`
  const base: TradeTreeNodeView = { label: n.label, ...(n.playerId ? { playerId: n.playerId } : {}), ...(n.position ? { position: n.position } : {}), line: '' }
  switch (n.outcome) {
    case 'stayed': base.line = prod ? `${did}, and still there.` : `Still with ${at}.`; break
    case 'retired': base.line = `${did}. Retired in ${n.exitYear}.`; break
    case 'left': base.line = n.leftTo ? `${did}, then left for ${names.abbr(n.leftTo)}.` : `${did}, then left.`; break
    case 'tradedOn':
      base.line = n.next ? `${did}, then traded to ${names.abbr(n.next.partnerId)} ${dealWhen(n.next.year, n.next.day)}.` : `${did}, then traded on.`
      if (n.next) { base.via = `${at} got back:`; base.children = n.next.received.map((c) => nodeView(c, names)) }
      break
    default: base.line = `${did}.`
  }
  return base
}

function totalsPhrase(t: TreeTotals): string {
  const parts: string[] = []
  if (t.points > 0) parts.push(pl(t.points, 'point'))
  if (t.wins > 0) parts.push(pl(t.wins, 'goalie win'))
  return parts.length > 0 ? prosaicList(parts) : 'nothing on the ice yet'
}

/** The tree as the History screen shows it. */
export function tradeTreeView(tree: TradeTree, names: TreeNames, phase?: string): TradeTreeView {
  const [a, b] = tree.sides
  const v = treeVerdict(tree)
  const verdict =
    v === 'early' ? 'Too early to call: neither side has much on the ice from it yet.'
      : v === 'even' ? `Close so far: ${names.abbr(a.teamId)} ${totalsPhrase(a.totals)}, ${names.abbr(b.teamId)} ${totalsPhrase(b.totals)}.`
        : `${names.name(v === 'aWon' ? a.teamId : b.teamId)} have had the better of it.`
  return {
    eventId: tree.eventId,
    when: dealWhen(tree.year, tree.day, phase),
    year: tree.year,
    headline: tree.headline,
    userInvolved: tree.userInvolved,
    verdict,
    sides: tree.sides.map((s) => ({
      teamId: s.teamId,
      abbr: names.abbr(s.teamId),
      name: names.name(s.teamId),
      summary: `${names.abbr(s.teamId)} got ${totalsPhrase(s.totals)} from it${s.depth > 0 ? `, ${s.depth === 1 ? 'one flip' : `${s.depth} flips`} deep` : ''}.`,
      nodes: s.received.map((n) => nodeView(n, names)),
    })),
  }
}

/* ───────────────────────── five years on (news) ───────────────────────── */

/**
 * ctx: { verdict: 'paidOff' | 'burned' | 'league', years: 5 | 10 }
 * Slots: deal ("the summer-2027 deal that sent Jake Smith to Boston"), Deal, years ("Five years"),
 *   winner, loser, winnerLine, loserLine (side totals in words), branch (one line from the
 *   winning side's best branch, ends with a full stop), club (the GM's club)
 */
export const TRADE_TREE_POOL: ContentVariant[] = [
  { id: 'tt.paid.a', conditions: { verdict: 'paidOff' },
    text: `{years} on, {deal} has paid off`,
    text2: `{winner} got {winnerLine} out of it; {loser} got {loserLine}. {branch}` },
  { id: 'tt.paid.b', conditions: { verdict: 'paidOff' },
    text: `{Deal}, {years} later: the {club} won it`,
    text2: `{branch} On the other side, {loser} have {loserLine} to show.` },
  { id: 'tt.paid.c', conditions: { verdict: 'paidOff' },
    text: `{years} later, the books on {deal}`,
    text2: `{winnerLine} for {winner}, {loserLine} for {loser}. {branch}` },
  { id: 'tt.burn.a', conditions: { verdict: 'burned' },
    text: `{years} on, {deal} still stings`,
    text2: `{winner} got {winnerLine} out of it. The {club} got {loserLine}. {branch}` },
  { id: 'tt.burn.b', conditions: { verdict: 'burned' },
    text: `{Deal}, {years} later: {winner} won it`,
    text2: `{branch} The {club} side of the ledger reads {loserLine}.` },
  { id: 'tt.burn.c', conditions: { verdict: 'burned' },
    text: `The one that got away: {deal}, {years} on`,
    text2: `{winnerLine} for {winner}; {loserLine} for the {club}. {branch}` },
  { id: 'tt.league.a', conditions: { verdict: 'league' },
    text: `{years} on, {winner} won {deal}`,
    text2: `{winner} got {winnerLine} from it, {loser} {loserLine}. {branch}` },
  { id: 'tt.league.b', conditions: { verdict: 'league' },
    text: `Looking back: {deal}`,
    text2: `{years} later it reads {winnerLine} for {winner} and {loserLine} for {loser}. {branch}` },
  { id: 'tt.league.c', conditions: { verdict: 'league' },
    text: `{Deal} belongs to {winner}, {years} later`,
    text2: `{branch} {loser} have {loserLine} to show for their half.` },
]

/** The headline branch of a side: its most productive player, said in a sentence. */
export function bestBranchLine(tree: TradeTree, sideIdx: 0 | 1, names: TreeNames): string {
  let best: { n: TreeNode; via?: string } | null = null
  const walk = (n: TreeNode, via?: string): void => {
    if (n.kind === 'player' && (!best || treeWeight(n.own) > treeWeight(best.n.own))) best = { n, ...(via ? { via } : {}) }
    if (n.drafted) walk(n.drafted, `drafted with ${pickWords(n.label)}`)
    if (n.next) for (const c of n.next.received) walk(c, `came back for ${n.kind === 'pick' ? pickWords(n.label) : n.label}`)
  }
  for (const n of tree.sides[sideIdx].received) walk(n)
  if (!best) return ''
  const b = best as { n: TreeNode; via?: string }
  const prod = productionPhrase(b.n.own, b.n.position === 'G')
  if (!prod) return ''
  const club = names.abbr(tree.sides[sideIdx].teamId)
  const how = b.via ? ` (${b.via})` : ''
  return `${b.n.label}${how}: ${prod} for ${club}.`
}

export { totalsPhrase as treeTotalsPhrase }
