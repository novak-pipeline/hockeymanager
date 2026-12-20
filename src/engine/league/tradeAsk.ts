/**
 * The ASK: what a club would actually take for one of its men, built from the
 * same judgement that says yes (`evaluateProposal`), never from a table.
 *
 * Owner rule (2026-12-06): "the block's stated ask and a GM's text answer must
 * be the same thing the acceptance math says yes to." So an ask is not a
 * sentence with a price in it. It is a concrete package out of the asking
 * club's would-be partner's own assets that the evaluator ACCEPTS at the
 * seller's firmest mood, described afterwards in words. Offer it and it goes
 * through; that is the definition, and the tests hold it across the league.
 *
 * Two shapes, the two a real GM names:
 *  - a HOCKEY TRADE: led by a player who takes a job in his lineup;
 *  - FUTURES: picks and prospects.
 * A contender's core piece only has the first; a rebuilder's veteran usually
 * leads with the second.
 *
 * Pure: the caller supplies the candidates and an `evaluate` closure (the real
 * evaluation with the mood pinned), so the search is the same in the game, on
 * the league block and in the tests.
 */
import type { DraftPick, Player } from '@domain'
import type { ClubRole, PositionGroup, ProposalEvaluation } from './trades'

export interface AskCandidatePlayer {
  kind: 'player'
  player: Player
  /** A farm or rights asset: no cap hit, no roster spot. */
  farm: boolean
  /** Market value (the buyer's own book). */
  value: number
}
export interface AskCandidatePick {
  kind: 'pick'
  pick: DraftPick
  value: number
}
export type AskCandidate = AskCandidatePlayer | AskCandidatePick

export interface AskPackage {
  players: Player[]
  picks: DraftPick[]
}

export interface AskOption extends AskPackage {
  /** What the package is led by. */
  shape: 'hockey' | 'futures'
  /** The pieces in the order a GM would say them (best first). */
  pieces: AskCandidate[]
  /** Summed market value of the pieces. */
  total: number
}

const MAX_PIECES = 5
const key = (c: AskCandidate): string =>
  c.kind === 'player' ? `p:${c.player.id as string}` : `k:${c.pick.year}:${c.pick.round}:${c.pick.originalTeamId as string}:${c.pick.ownerTeamId as string}`

const toPackage = (pieces: AskCandidate[]): AskPackage => ({
  players: pieces.filter((c): c is AskCandidatePlayer => c.kind === 'player').map((c) => c.player),
  picks: pieces.filter((c): c is AskCandidatePick => c.kind === 'pick').map((c) => c.pick),
})

/**
 * The cheapest package from `pool` (optionally forced to start with `lead`)
 * that the club accepts. Greedy with the evaluator in the loop: add the piece
 * nearest the gap he names, then shave every piece down to the smallest one
 * that still gets a yes. Null when nothing in the pool gets there.
 */
function solve(
  pool: AskCandidate[],
  lead: AskCandidate | null,
  evaluate: (give: AskPackage) => ProposalEvaluation,
  fits: (give: AskPackage) => boolean,
  /** The package is an ADDITION to one already on the table: an empty
   *  addition is a real question (what is still missing?), not "nothing". */
  fromBase = false,
  maxPieces = MAX_PIECES,
): AskCandidate[] | null {
  const accepts = (pieces: AskCandidate[]): boolean =>
    pieces.length > 0 && fits(toPackage(pieces)) && evaluate(toPackage(pieces)).verdict === 'accept'
  const chosen: AskCandidate[] = lead ? [lead] : []
  const used = new Set(chosen.map(key))
  for (let step = 0; step < maxPieces + 1; step++) {
    if (chosen.length > 0 || fromBase) {
      if (!fits(toPackage(chosen))) return null
      const ev = evaluate(toPackage(chosen))
      if (ev.verdict === 'accept') break
      // A rule no added piece changes (cap, clause, a gutted position).
      if (ev.counterAskValue <= 0) return null
      if (chosen.length >= maxPieces) return null
      const gap = ev.counterAskValue
      const rest = pool.filter((c) => !used.has(key(c)))
      if (rest.length === 0) return null
      // The market value of a piece is only a guide to what HE makes of it, so
      // the short list is put to him: the few smallest pieces that should cover
      // what he says is missing, and the biggest ones left. Take the smallest
      // that gets a yes; failing that, whichever leaves him closest.
      const covering = rest.filter((c) => c.value >= gap).sort((a, b) => a.value - b.value).slice(0, 4)
      const biggest = [...rest].sort((a, b) => b.value - a.value).slice(0, 2)
      const tries = [...new Set([...covering, ...biggest])].sort((a, b) => a.value - b.value)
      let next: AskCandidate | null = null
      let nearest = Infinity
      for (const c of tries) {
        const trial = [...chosen, c]
        if (!fits(toPackage(trial))) continue
        const t = evaluate(toPackage(trial))
        if (t.verdict === 'accept') { next = c; break }
        if (t.counterAskValue > 0 && t.counterAskValue < nearest) { nearest = t.counterAskValue; next = c }
      }
      if (!next) return null
      chosen.push(next)
      used.add(key(next))
    } else {
      const first = [...pool].sort((a, b) => b.value - a.value)[0]
      if (!first) return null
      chosen.push(first)
      used.add(key(first))
    }
  }
  if (!accepts(chosen)) return null
  // Drop anything the deal does not need (never the lead), smallest first.
  for (const c of [...chosen].sort((a, b) => a.value - b.value)) {
    if (c === lead || chosen.length === 1) continue
    const without = chosen.filter((x) => x !== c)
    if (accepts(without)) { chosen.splice(chosen.indexOf(c), 1); used.delete(key(c)) }
  }
  // Shave each piece to the smallest of its kind that still gets the yes.
  for (let i = 0; i < chosen.length; i++) {
    const cur = chosen[i]!
    if (cur === lead) continue
    const smaller = pool
      .filter((c) => c.kind === cur.kind && c.value < cur.value && !used.has(key(c)))
      .sort((a, b) => a.value - b.value)
    for (const s of smaller) {
      const trial = chosen.map((x, j) => (j === i ? s : x))
      if (accepts(trial)) { used.delete(key(cur)); used.add(key(s)); chosen[i] = s; break }
    }
  }
  return chosen.sort((a, b) => b.value - a.value)
}

/**
 * Up to two packages the club would say yes to for its man: a hockey trade and
 * a futures deal, cheapest first. Empty when the buyer has nothing that gets
 * there (or the man is not for sale; ask {@link availabilityOf} first).
 */
export function buildAsk(args: {
  /** Everything the buyer could send. */
  candidates: AskCandidate[]
  /** The seller's real evaluation of a package for the man, mood pinned. */
  evaluate: (give: AskPackage) => ProposalEvaluation
  /** Could the buyer complete it (his own cap)? Default: always. */
  fits?: (give: AskPackage) => boolean
  /** The man's market value, to keep the lead of a hockey trade in his class. */
  targetValue: number
  /** Who may lead a hockey trade for him (a skater for a skater, a goalie for
   *  a goalie). Default: any roster player. */
  leadFilter?: (p: Player) => boolean
}): AskOption[] {
  const fits = args.fits ?? (() => true)
  const cands = args.candidates.filter((c) => c.value > 0)
  const out: AskOption[] = []
  const total = (pieces: AskCandidate[]): number => pieces.reduce((s, c) => s + c.value, 0)

  // FUTURES: picks and farm prospects only.
  const futures = cands.filter((c) => c.kind === 'pick' || c.farm)
  const fut = solve(futures, null, args.evaluate, fits)
  if (fut) out.push({ ...toPackage(fut), shape: 'futures', pieces: fut, total: total(fut) })

  // A HOCKEY TRADE: one roster player in the man's class leads; futures top it
  // up. Try leads from just under his value upward, then downward, and keep
  // the cheapest package that works.
  const roster = cands
    .filter((c): c is AskCandidatePlayer => c.kind === 'player' && !c.farm && c.value >= args.targetValue * 0.35 && (args.leadFilter?.(c.player) ?? true))
    .sort((a, b) => Math.abs(a.value - args.targetValue * 0.9) - Math.abs(b.value - args.targetValue * 0.9))
    .slice(0, 6)
  let best: AskCandidate[] | null = null
  for (const lead of roster) {
    const got = solve(futures, lead, args.evaluate, fits)
    if (got && (!best || total(got) < total(best))) best = got
  }
  if (best) out.push({ ...toPackage(best), shape: 'hockey', pieces: best, total: total(best) })

  out.sort((a, b) => a.total - b.total)
  // A second way to do it is only worth saying when it is a real alternative:
  // nobody offers "a 7th, or your second-line winger".
  if (out.length === 2 && (out[0]!.total < ALT_MIN_VALUE || out[1]!.total > out[0]!.total * ALT_MAX_RATIO + 2)) out.pop()
  return out
}

/**
 * A COUNTER: the cheapest ADDITION to a package already on the table that the
 * club then accepts, out of the proposer's own assets. `evaluate` judges the
 * whole deal (the package on the table plus the addition), mood pinned at the
 * club's firmest, so the counter it names is one it takes on any day.
 * Empty array: it already accepts. Null: no addition of up to `maxPieces`
 * pieces gets there (or a rule no piece changes stands in the way).
 *
 * The gap a club states is in ITS currency (its lens, a quality ladder that
 * counts a second piece for less than the first), so "add X worth the gap"
 * used to fall short of a yes. This searches with the evaluator in the loop.
 */
export function cheapestAddition(args: {
  candidates: AskCandidate[]
  evaluate: (add: AskPackage) => ProposalEvaluation
  fits?: (add: AskPackage) => boolean
  maxPieces?: number
}): AskCandidate[] | null {
  const fits = args.fits ?? (() => true)
  const base = args.evaluate({ players: [], picks: [] })
  if (base.verdict === 'accept') return []
  if (base.counterAskValue <= 0) return null
  return solve(args.candidates.filter((c) => c.value > 0), null, args.evaluate, fits, true, args.maxPieces ?? 3)
}

/** The dearer of two asks is named only within this multiple of the cheaper. */
export const ALT_MAX_RATIO = 1.75
/** Under this (a late pick, a spare body) the cheap way is the only one said. */
export const ALT_MIN_VALUE = 6

/* ───────────────────────────── in words ───────────────────────────── */

const POS_WORD: Record<PositionGroup, string> = { F: 'forward', D: 'defenceman', G: 'goalie' }

/** A pick as a GM says its class. */
export function pickClassWords(round: number): string {
  if (round === 1) return 'a first'
  if (round === 2) return 'a second'
  if (round <= 4) return 'a mid-round pick'
  return 'a late pick'
}

/** The league-block column's wording: the round itself. The ask is a real
 *  pick the club would take, so the column says which one. A board that reads
 *  "a late pick" down every depth row tells the GM nothing about which man is
 *  the cheaper one. */
export function pickClassLong(round: number): string {
  const ord = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th'][round - 1] ?? `${round}th`
  return `a ${ord}-round pick`
}

/** An arriving roster player by the job the asking club would give him. */
export function playerClassWords(player: Player, role: ClubRole, group: PositionGroup): string {
  const pos = player.position === 'C' ? 'centre' : player.position === 'W' ? 'winger' : POS_WORD[group]
  if (group === 'G') return role === 'key' || role === 'core' ? 'a starting goalie' : 'a goalie'
  if (role === 'key' || role === 'core') return group === 'D' ? 'a top-four defenceman' : `a top-six ${pos}`
  if (role === 'regular') return group === 'D' ? 'a third-pair defenceman' : `a middle-six ${pos}`
  return group === 'D' ? 'a depth defenceman' : 'a depth forward'
}

/** A farm piece by how much of a prospect he is on the market. */
export function prospectClassWords(value: number): string {
  if (value >= 30) return 'a top prospect'
  if (value >= 12) return 'a real prospect'
  return 'a prospect'
}

/** "a first, a second and a real prospect" — two of a kind fold ("two firsts"). */
export function joinClassWords(words: string[]): string {
  const counts = new Map<string, number>()
  for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1)
  const NUM = ['', '', 'two', 'three', 'four']
  const plural = (w: string): string => {
    const bare = w.replace(/^an? /, '')
    if (bare.endsWith('pick')) return `${bare}s`
    if (bare.endsWith('man')) return `${bare.slice(0, -3)}men`
    return `${bare}s`
  }
  const parts = [...counts.entries()].map(([w, n]) => (n === 1 ? w : `${NUM[n] ?? String(n)} ${plural(w)}`))
  if (parts.length <= 1) return parts[0] ?? ''
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}
