/**
 * "Why?" (docs/PHONE.md, "Your coach"): what he changed when he set the lines and the reason for each spot, out of the sums he
 * decided with (LineupTrace). On Tactics beside the board, and in his thread. The words are in phone/coachWhy.ts.
 */
import type { Lines, Player } from '@domain'
import { decide, movesBetween, sumOf, type SwapCause, type WhyTerm } from '@engine/league/lineupWhy'
import type { LineupRuleAsk } from '@engine/league/lineupRules'
import { ruleHolds, ruleLive } from '@engine/league/lineupRules'
import { sayMine, tell } from '@engine/phone/desk'
import { ruleWords } from '@engine/phone/coachRules'
import { ASK_ALL, ASK_OUT, ASK_WHY, TRY_NO, TRY_ONCE, TRY_RULE, WHY, WHY_CLOSE, WHY_NONE } from '@engine/phone/coachWhy'
import { fillable, pickFresh, pickStable } from '@engine/story/prose'
import { renderTemplate, type ContentVariant } from '@engine/story/contentEngine'
import { slotsOf } from '@engine/phone/desk'
import type { CoachLinesMemo, PhoneFacts } from '@engine/phone/types'
import { bookOf, rulesInForce, shortName, type CoachDeskHost } from './coachDesk'

export interface WhyHost extends CoachDeskHost {
  memo: CoachLinesMemo
  /** His system by name, in a sentence. */
  system: string
  lean: 'kid' | 'offence' | 'defence' | null
  /** The GM has drawn a board of his own since. */
  yours: boolean
  /** Men a staff meeting gave a job to, and the pairs a feud keeps apart. */
  held: (id: string) => boolean
  split: (id: string) => string | null
}
export type WhyKey = WhyTerm | SwapCause | 'only' | 'since' | 'yours' | 'hurt' | 'rest' | 'rule' | 'hold' | 'feud'
export interface WhyRead {
  why: WhyKey
  second?: WhyTerm
  /** The man who has the spot, and the one who does not. */
  winner: string
  loser?: string
  /** About even: what "try the other one" would ask for. */
  other?: { id: string; ask: LineupRuleAsk }
  f: PhoneFacts
}
const rowIn = (l: Lines, id: string): { kind: 'F' | 'D' | 'G'; row: number; col: number } | null => {
  for (const [kind, rows] of [['F', l.forwards], ['D', l.defensePairs], ['G', l.goalies.map((g) => [g])]] as Array<['F' | 'D' | 'G', string[][]]>) {
    const row = rows.findIndex((r) => r.includes(id))
    if (row >= 0) return { kind, row, col: rows[row]!.indexOf(id) }
  }
  return null
}

/** The part of his sum that decided it. */
export function readWhy(h: WhyHost, id: string): WhyRead | null {
  const p = h.ctx.player(id)
  if (!p) return null
  const { trace, now } = h.memo
  const n = (x: string): string => shortName(h.ctx, x)
  const base = (why: WhyKey, winner: string, loser?: string, f: PhoneFacts = {}): WhyRead => ({ why, winner, ...(loser ? { loser } : {}), f: { why, last: n(winner), ...(loser ? { other: n(loser) } : {}), ...f } })
  const at = rowIn(h.lines, id), then = rowIn(now, id), own = trace.own ? rowIn(trace.own, id) : null
  const out = h.whyOut(id)
  if (!at && (out === 'hurt' || out === 'rest')) return base(out, id)
  // Your own words first: a rule that is why he is where he is, a staff meeting, a pair kept apart.
  const rule = rulesInForce(h.st).find((r) => (r.playerId === id || r.mateId === id) && ['line', 'together', 'apart', 'dress', 'sit', 'minutes'].includes(r.kind) && ruleLive(r, h.ctx) && ruleHolds(h.lines, r, h.ctx) && !(trace.own && ruleHolds(trace.own, r, h.ctx)))
  if (rule) return base('rule', id, undefined, { rule: ruleWords(rule, { last: n(rule.playerId), ...(rule.mateId ? { mate: n(rule.mateId) } : {}), d: h.ctx.player(rule.playerId)?.position === 'D' }) })
  if ((at?.row ?? -1) !== (then?.row ?? -1)) return base(h.yours ? 'yours' : 'since', id)
  if ((own?.row ?? -1) !== (at?.row ?? -1)) {
    if (h.held(id)) return base('hold', id)
    const from = h.split(id)
    if (from) return base('feud', id, from)
    return base('since', id)
  }
  if (!own) {
    const ahead = trace.ahead[id]
    return ahead ? weigh(h, base, ahead, id, 'dress', { kind: 'dress', playerId: id }) : base('since', id)
  }
  const mates = (rows: string[][]): Array<{ id: string; row: number; col: number }> => rows.flatMap((r, row) => r.map((x, col) => ({ id: x, row, col })))
  const board = trace.own!
  if (own.kind === 'G') {
    const [a, b] = board.goalies as unknown as string[]
    if (!a || !b || a === b) return base('only', id)
    return weigh(h, base, a, b, 'dress', { kind: 'share', playerId: b, n: 1, of: 2 })
  }
  const swap = trace.swap[id]
  if (swap && trace.depthRow[id] !== own.row) return base(swap.cause, own.row < (rowIn(board, swap.with)?.row ?? 9) ? id : swap.with, own.row < (rowIn(board, swap.with)?.row ?? 9) ? swap.with : id)
  // Measured against the next man of his kind in the same order: the first one below him, or the one who kept him out of a higher line.
  const kin = mates((own.kind === 'D' ? board.defensePairs : board.forwards) as unknown as string[][])
    .filter((x) => x.id !== id && (own.kind === 'D' || (x.col === 1) === (own.col === 1)) && trace.depth[x.id] !== undefined && trace.depthRow[x.id] === x.row)
  const sum = (x: string): number => sumOf(trace.depth[x] ?? {})
  const was = rowIn(h.memo.was, id)
  const down = was !== null && was.row < own.row
  if (down) {
    const up = kin.filter((x) => x.row < own.row && sum(x.id) >= sum(id)).sort((a, b) => sum(a.id) - sum(b.id))[0]
    if (up) return weigh(h, base, up.id, id, 'depth', { kind: 'line', playerId: id, n: up.row })
  }
  const below = kin.filter((x) => x.row > own.row && sum(x.id) <= sum(id)).sort((a, b) => sum(b.id) - sum(a.id))[0]
  if (below) return weigh(h, base, id, below.id, 'depth', { kind: 'line', playerId: below.id, n: own.row })
  const bench = Object.keys(trace.ahead).filter((x) => (h.ctx.player(x)?.position === 'D') === (own.kind === 'D') && h.ctx.player(x)?.position !== 'G').sort((a, b) => sumOf(trace.dress[b] ?? {}) - sumOf(trace.dress[a] ?? {}))[0]
  return bench ? weigh(h, base, id, bench, 'dress', { kind: 'dress', playerId: bench }) : base('only', id)
}

function weigh(h: WhyHost, base: (why: WhyKey, winner: string, loser?: string, f?: PhoneFacts) => WhyRead, a: string, b: string, book: 'dress' | 'depth', ask: LineupRuleAsk): WhyRead {
  const [ta, tb] = [h.memo.trace[book][a] ?? {}, h.memo.trace[book][b] ?? {}]
  const d = decide(ta, tb)
  const r = base(d.first, a, b, termFacts(h, d.first, a, b))
  if (d.second) r.second = d.second
  if (d.close) r.other = { id: b, ask }
  return r
}

/** What the words need to know about one part of the sum: whose doing it is. */
function termFacts(h: WhyHost, k: WhyTerm, a: string, b: string): PhoneFacts {
  const t = (id: string): number => h.memo.trace.dress[id]?.[k] ?? h.memo.trace.depth[id]?.[k] ?? 0
  const p = h.ctx.player(a) as Player
  switch (k) {
    case 'form': return { how: t(a) >= -t(b) ? 'hot' : 'cold' }
    case 'mood': return { how: t(a) >= -t(b) ? 'high' : 'low' }
    case 'status': return { how: t(a) >= -t(b) ? 'up' : 'down' }
    case 'lean': return { lean: h.lean ?? 'offence', age: p.age }
    case 'fit': return { system: h.system }
    default: return {}
  }
}

function wordsFor(r: WhyRead, key: string): string {
  const slots = slotsOf(r.f)
  const v = pickStable(WHY.filter((x) => fillable(x, slots)), r.f, key)
  return v ? cap(renderTemplate(v.text, slots)) : ''
}
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
/** One spot in his words: the reason, a second one when it weighed too, and the other man when it was close. */
export function whyText(h: WhyHost, id: string): { text: string[]; read: WhyRead } | null {
  const r = readWhy(h, id)
  if (!r) return null
  const key = `${h.memo.on}|${id}`
  const out = [wordsFor(r, key)]
  if (r.second && r.loser) out.push(wordsFor({ ...r, why: r.second, f: { ...r.f, why: r.second, ...termFacts(h, r.second, r.winner, r.loser) } }, `${key}|2`))
  if (r.other) { const v = pickStable(WHY_CLOSE, {}, `${key}|close`); if (v) out.push(cap(renderTemplate(v.text, slotsOf({ other: shortName(h.ctx, r.other.id) })))) }
  return { text: out.filter(Boolean), read: r }
}

export interface CoachWhyView {
  on: string
  /** Who changed line, pair or net, came in or went out: from and to count from 1, 0 = not dressed. */
  moves: Array<{ id: string; name: string; pos: string; from: number; to: number; why: string[]; try?: { id: string; name: string } }>
  /** Every man he had to choose about, by id: the same words for a spot that did not change. */
  spots: Record<string, { why: string[]; try?: { id: string; name: string } }>
  undo: boolean
}
export function whyView(h: WhyHost, undo: boolean): CoachWhyView {
  const spots: CoachWhyView['spots'] = {}
  for (const id of h.ctx.roster) {
    const w = whyText(h, id)
    if (w) spots[id] = { why: w.text, ...(w.read.other ? { try: { id: w.read.other.id, name: shortName(h.ctx, w.read.other.id) } } : {}) }
  }
  const moves = movesBetween(h.memo.was, h.memo.now).filter((m) => spots[m.id]).map((m) => ({ id: m.id, name: h.ctx.player(m.id)!.name, pos: h.ctx.player(m.id)!.position as string, from: m.from + 1, to: m.to + 1, ...spots[m.id]! }))
    // The biggest changes first: in or out of the lineup, then by lines moved.
    .sort((a, b) => size(b) - size(a) || (a.to || 9) - (b.to || 9))
  return { on: h.memo.on, moves, spots, undo }
}
const size = (m: { from: number; to: number }): number => (m.from === 0 || m.to === 0 ? 10 : Math.abs(m.from - m.to))

/** You ask in his thread: the whole lineup (his two biggest changes), or one man. */
export function askWhy(h: Omit<WhyHost, 'memo'> & { memo: CoachLinesMemo | undefined }, id?: string): void {
  const line = (pool: ContentVariant[], f: PhoneFacts, key: string): string => { const v = pickFresh(pool, f, key, slotsOf(f), { ledger: h.st.ledger, year: 0, day: h.phone.day }); return v ? cap(renderTemplate(v.text, slotsOf(f))) : '' }
  const key = `why|${h.phone.today}|${id ?? 'all'}`
  const b = bookOf(h.st)
  const f: PhoneFacts = id ? { last: shortName(h.ctx, id) } : {}
  sayMine(h.st, h.phone, 'coach', line(id ? (rowIn(h.lines, id) ? ASK_WHY : ASK_OUT) : ASK_ALL, f, key))
  const memo = h.memo
  if (!memo) { tell(h.st, h.phone, WHY_NONE, {}, key, 'coach'); return }
  const full: WhyHost = { ...h, memo }
  const raw = (text: string, i: number): void => tell(h.st, h.phone, [{ id: `cw.said.${i}`, text: text.replace(/[{}]/g, '') }], {}, `${key}|${i}`, 'coach')
  if (!id) {
    const moves = whyView(full, false).moves.slice(0, 2)
    if (moves.length === 0) { raw(line(WHY.filter((v) => v.conditions?.why === 'same'), { why: 'same' }, key), 0); return }
    moves.forEach((m, i) => raw(m.why[0]!, i))
    return
  }
  const w = whyText(full, id)
  if (!w) return
  w.text.forEach(raw)
  const o = w.read.other
  if (!o) return
  const of: PhoneFacts = { other: shortName(h.ctx, o.id) }
  b.asks = b.asks.filter((a) => a.kind !== 'try')
  b.asks.unshift({
    id: `cr:try${b.n++}`, kind: 'try', on: h.phone.today,
    rule: { ...o.ask, id: `lr${b.n++}`, on: h.phone.today, coachId: h.coachId, said: 'agree', base: h.base([o.ask.playerId]) },
    options: [
      { id: 'once', tone: 'straight', text: line(TRY_ONCE, of, `${key}|once`) },
      { id: 'always', tone: 'push', text: line(TRY_RULE, of, `${key}|always`) },
      { id: 'no', tone: 'warm', text: line(TRY_NO, of, `${key}|no`) },
    ],
  })
}
