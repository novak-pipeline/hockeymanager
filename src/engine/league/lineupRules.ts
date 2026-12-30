/**
 * The GM's standing lineup rules (docs/PHONE.md, "Your coach"): what he told his coach to always do.
 * Pure: laid over whatever lines the coach, the auto-lineup or an injury left, and the same twice in a row.
 * A rule whose man cannot play is skipped, never bent; the career says why and tells the GM.
 */
import type { Lines, Player, PlayerId } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import { standIn, type SpecialKind } from './specialUnits'

export type LineupRuleKind =
  | 'line' | 'pp' | 'pk' | 'noPp' | 'noPk' | 'together' | 'apart' | 'dress' | 'sit' | 'minutes'
  /** Goalies: the second night of a back to back; a share of the starts (`n` of `of`). */
  | 'b2b' | 'share'
export interface LineupRuleAsk {
  kind: LineupRuleKind
  playerId: string
  mateId?: string
  /** Line, pair or unit, from 0. For a share: this many starts of `of`. */
  n?: number
  of?: number
}
export type RulePause = 'hurt' | 'away' | 'farm' | 'rest' | 'scratched'
export interface LineupRule extends LineupRuleAsk {
  id: string
  /** The day you said it, and to whom. */
  on: string
  coachId?: string
  paused?: RulePause
  pausedOn?: string
  /** What he thought of it, and what it is judged against later. */
  said: 'agree' | 'warn' | 'push'
  base: { year: number; gp: number; starts: number; pts: number; pm: number; men: number }
  judged?: true
  /** Only until the club has played this many games ("try him there next game"). */
  untilGp?: number
  /** The day he last wrote about a pause. */
  toldOn?: string
}
export const MAX_LINEUP_RULES = 6
const GOALIE: ReadonlySet<LineupRuleKind> = new Set(['b2b', 'share'])
export const isGoalieRule = (k: LineupRuleKind): boolean => GOALIE.has(k)

export interface RuleCtx {
  player: (id: string) => Player | undefined
  /** On the roster and fit to dress tonight. */
  can: (id: string) => boolean
  roster: readonly string[]
}
type Rows = PlayerId[][]
const isD = (p: Player): boolean => p.position === 'D'
const rowsOf = (l: Lines, p: Player): Rows => (isD(p) ? l.defensePairs : l.forwards) as unknown as Rows
const rowOf = (rows: Rows, id: string): number => rows.findIndex((r) => r.includes(id as PlayerId))
/** The lowest a protected kid may play: the third line, the second pair. */
export const kidFloor = (p: Player): number => (isD(p) ? 1 : 2)

/** Both men can play: the rule is live tonight. */
export const ruleLive = (r: LineupRuleAsk, c: RuleCtx): boolean => c.can(r.playerId) && (r.mateId === undefined || c.can(r.mateId))

/** Two orders that cannot both be followed. */
export function rulesClash(a: LineupRuleAsk, b: LineupRuleAsk): boolean {
  const pair = (r: LineupRuleAsk): string => [r.playerId, r.mateId ?? ''].sort().join('|')
  if (a.mateId && b.mateId) return a.kind !== b.kind && pair(a) === pair(b)
  if (a.playerId !== b.playerId) {
    // The nights are only there once.
    return a.kind === b.kind && isGoalieRule(a.kind)
  }
  const is = (x: LineupRuleKind, y: LineupRuleKind): boolean => (a.kind === x && b.kind === y) || (a.kind === y && b.kind === x)
  if (a.kind === b.kind) return !a.mateId
  const sits = a.kind === 'sit' ? b : b.kind === 'sit' ? a : null
  if (sits) return true
  return is('pp', 'noPp') || is('pk', 'noPk')
}

/** Is it so on this board? (Not asked of the goalie rules: they pick tonight's man, not a slot.) */
export function ruleHolds(l: Lines, r: LineupRuleAsk, c: RuleCtx): boolean {
  const p = c.player(r.playerId)
  if (!p) return false
  const id = r.playerId as PlayerId
  const rows = rowsOf(l, p)
  const at = rowOf(rows, r.playerId)
  switch (r.kind) {
    case 'line': return at === (r.n ?? 0)
    case 'minutes': return at >= 0 && at <= kidFloor(p)
    case 'dress': return p.position === 'G' ? l.goalies.includes(id) : at >= 0
    case 'sit': return p.position === 'G' ? l.goalies[0] !== id : at < 0
    case 'together': return at >= 0 && at === rowOf(rows, r.mateId ?? '')
    case 'apart': return at < 0 || !rows[at]!.includes(r.mateId as PlayerId)
    case 'pp': return !!l.powerPlayUnits[r.n ?? 0]?.includes(id)
    case 'pk': return !!l.penaltyKillUnits[r.n ?? 0]?.includes(id)
    case 'noPp': return !l.powerPlayUnits.some((u) => u.includes(id))
    case 'noPk': return !l.penaltyKillUnits.some((u) => u.includes(id))
    default: return true
  }
}

/** Lay the rules over the lines, in place. True when anything moved. */
export function applyLineupRules(l: Lines, rules: readonly LineupRuleAsk[], c: RuleCtx): boolean {
  const live = rules.filter((r) => ruleLive(r, c))
  if (live.length === 0) return false
  const was = JSON.stringify(l)
  const man = (id: string): Player => c.player(id)!
  const sits = new Set(live.filter((r) => r.kind === 'sit').map((r) => r.playerId))
  const must = (id: string, ...kinds: LineupRuleKind[]): boolean => live.some((r) => kinds.includes(r.kind) && (r.playerId === id || r.mateId === id))
  const rated = (id: string): number => { const p = c.player(id); return p ? ratedOverall(p) : -1 }
  const byWeak = (a: { id: string }, b: { id: string }): number => rated(a.id) - rated(b.id) || (a.id < b.id ? -1 : 1)
  const dressed = (): Set<string> => new Set([...l.forwards.flat(), ...l.defensePairs.flat()] as string[])

  /** He takes over a man's place on the special teams with his place in the lineup. */
  const inFor = (out: string, id: string): void => {
    for (const u of [...l.powerPlayUnits, ...l.penaltyKillUnits]) {
      const j = u.indexOf(out as PlayerId)
      if (j >= 0 && !u.includes(id as PlayerId)) u[j] = id as PlayerId
    }
  }
  /** Give him this slot; the man in it goes where he came from, or out. */
  const seat = (rows: Rows, id: string, row: number, col: number): void => {
    const off = rows[row]![col]!
    const from = rowOf(rows, id)
    rows[row]![col] = id as PlayerId
    if (from >= 0 && from !== row) {
      const k = rows[from]!.lastIndexOf(id as PlayerId)
      rows[from]![k] = off
    } else if (from < 0) inFor(off as string, id)
  }
  /** The slots of a row he could take, the weakest unprotected man first; his own kind of slot before the other. */
  const place = (rows: Rows, id: string, row: number, keep: (x: string) => boolean): number => {
    const p = man(id)
    const from = rowOf(rows, id)
    const centre = from >= 0 ? rows[from]!.indexOf(id as PlayerId) === 1 : p.position === 'C'
    const own = (col: number): number => (isD(p) || (col === 1) === centre ? 0 : 1)
    return (rows[row] ?? []).map((x, col) => ({ id: x as string, col })).filter((x) => x.id !== id && !keep(x.id))
      .sort((a, b) => own(a.col) - own(b.col) || byWeak(a, b))[0]?.col ?? -1
  }
  const toRow = (id: string, row: number, keep: (x: string) => boolean): boolean => {
    const rows = rowsOf(l, man(id))
    if (rowOf(rows, id) === row) return true
    const col = place(rows, id, row, keep)
    if (col < 0) return false
    seat(rows, id, row, col)
    return true
  }

  // The second pass settles what a later rule moved for an earlier one.
  for (let pass = 0; pass < 3; pass++) {
    const before = JSON.stringify(l)
    for (const r of live) {
      const p = man(r.playerId)
      if (r.kind === 'sit') {
        if (p.position === 'G') {
          const other = l.goalies.find((g) => (g as string) !== r.playerId && c.can(g as string))
          const third = c.roster.find((x) => x !== r.playerId && x !== (other as string) && c.player(x)?.position === 'G' && c.can(x) && !sits.has(x))
          if (other) l.goalies = [other, third ? (third as PlayerId) : (r.playerId as PlayerId)]
          continue
        }
        const rows = rowsOf(l, p)
        const at = rowOf(rows, r.playerId)
        if (at < 0) continue
        const on = dressed()
        const col = rows[at]!.indexOf(r.playerId as PlayerId)
        const wants = !isD(p) && col === 1 ? 'C' : p.position
        const inn = c.roster.filter((x) => c.can(x) && !on.has(x) && !sits.has(x)).map(man).filter((x) => x.position !== 'G' && isD(x) === isD(p))
          .sort((a, b) => Number(b.position === wants) - Number(a.position === wants) || ratedOverall(b) - ratedOverall(a) || (a.id < b.id ? -1 : 1))[0]
        if (!inn) continue // nobody else to dress: he plays, and the list says so
        rows[at]![col] = inn.id
        inFor(r.playerId, inn.id as string)
      } else if (r.kind === 'dress' && p.position === 'G') {
        if (!l.goalies.includes(p.id)) l.goalies = [l.goalies[0], p.id]
      } else if (r.kind === 'dress' || r.kind === 'minutes' || r.kind === 'line') {
        const rows = rowsOf(l, p)
        const at = rowOf(rows, r.playerId)
        if (r.kind === 'line') toRow(r.playerId, r.n ?? 0, (x) => live.some((q) => q.kind === 'line' && q.playerId === x && (q.n ?? 0) === (r.n ?? 0)))
        else if (at < 0 || (r.kind === 'minutes' && at > kidFloor(p))) {
          const row = r.kind === 'minutes' ? kidFloor(p) : rows.length - 1
          toRow(r.playerId, row, (x) => must(x, 'line', 'dress', 'minutes'))
        }
      }
    }
    for (const r of live) {
      if (r.kind !== 'together' && r.kind !== 'apart') continue
      const a = man(r.playerId), b = man(r.mateId!)
      if (a.position === 'G' || isD(a) !== isD(b)) continue
      const rows = rowsOf(l, a)
      const ra = rowOf(rows, r.playerId), rb = rowOf(rows, r.mateId!)
      const fixed = (x: string): boolean => must(x, 'line')
      if (r.kind === 'together') {
        if (ra >= 0 && ra === rb) continue
        // The one with a place of his own stays; else the one who plays more.
        const stay = fixed(r.playerId) ? r.playerId : fixed(r.mateId!) ? r.mateId! : rb < 0 || (ra >= 0 && ra < rb) ? r.playerId : r.mateId!
        const go = stay === r.playerId ? r.mateId! : r.playerId
        let row = rowOf(rows, stay)
        if (row < 0) { row = rows.length - 1; toRow(stay, row, (x) => must(x, 'line', 'dress', 'minutes', 'together')) }
        toRow(go, row, (x) => x === stay || fixed(x) || (must(x, 'together') && live.some((q) => q.kind === 'together' && [q.playerId, q.mateId].includes(x) && [q.playerId, q.mateId].includes(stay))))
      } else if (ra >= 0 && ra === rb) {
        const go = fixed(r.mateId!) ? r.playerId : r.mateId!
        if (fixed(go)) continue
        const stay = go === r.playerId ? r.mateId! : r.playerId
        for (const row of rows.map((_, i) => i).filter((i) => i !== ra).sort((x, y) => Math.abs(x - ra) - Math.abs(y - ra) || y - x)) {
          const keep = (x: string): boolean => must(x, 'line', 'together') || live.some((q) => q.kind === 'apart' && ((q.playerId === x && q.mateId === stay) || (q.mateId === x && q.playerId === stay)))
          const col = place(rows, go, row, keep)
          if (col < 0) continue
          seat(rows, go, row, col)
          break
        }
      }
    }
    if (JSON.stringify(l) === before) break
  }

  // Special teams last: from the men who dress.
  const on = dressed()
  const team = (kind: SpecialKind): void => {
    const units = (kind === 'pp' ? l.powerPlayUnits : l.penaltyKillUnits) as unknown as Rows
    const off = kind === 'pp' ? 'noPp' : 'noPk'
    const barred = new Set(live.filter((r) => r.kind === off).map((r) => r.playerId))
    for (const r of live) {
      if (r.kind === off) {
        for (const u of units) {
          const j = u.indexOf(r.playerId as PlayerId)
          if (j < 0) continue
          const mates = u.filter((x) => (x as string) !== r.playerId).map((x) => c.player(x as string)).filter((x): x is Player => !!x)
          const inn = standIn(kind, man(r.playerId), mates, new Set(units.flat() as string[]), [...on].filter((x) => !barred.has(x) && c.can(x)).map(man))
          if (inn) u[j] = inn.id
        }
      } else if (r.kind === kind && on.has(r.playerId)) {
        const u = units[r.n ?? 0]
        if (!u || u.includes(r.playerId as PlayerId)) continue
        const p = man(r.playerId)
        const held = (x: string): boolean => live.some((q) => q.kind === kind && q.playerId === x && (q.n ?? 0) === (r.n ?? 0))
        const j = u.map((x, col) => ({ id: x as string, col })).filter((x) => !held(x.id))
          .sort((a, b) => Number(isD(man(a.id)) !== isD(p)) - Number(isD(man(b.id)) !== isD(p)) || byWeak(a, b))[0]?.col ?? -1
        if (j < 0) continue
        const out = u[j]!
        for (const o of units) if (o !== u) { const k = o.indexOf(r.playerId as PlayerId); if (k >= 0) o[k] = out }
        u[j] = r.playerId as PlayerId
      }
    }
  }
  team('pp')
  team('pk')
  return JSON.stringify(l) !== was
}

/** Who starts tonight by the GM's word, or null when no rule speaks. `starts` and `games` count from the day it was said. */
export function ruledStarter(l: Lines, rules: readonly LineupRule[], c: RuleCtx, night: { second: boolean; since: (r: LineupRule) => { games: number; starts: number } }): string | null {
  const pair = [l.goalies[0], l.goalies[1]] as string[]
  if (!pair[0] || !pair[1] || pair[0] === pair[1]) return null
  const live = rules.filter((r) => ruleLive(r, c) && pair.includes(r.playerId))
  const b2b = live.find((r) => r.kind === 'b2b')
  if (b2b && night.second) return b2b.playerId
  const sit = live.find((r) => r.kind === 'sit')
  const share = live.find((r) => r.kind === 'share')
  if (share) {
    const s = night.since(share)
    // Ahead of or behind his share after tonight.
    return s.starts / (s.games + 1) < (share.n ?? 1) / (share.of ?? 2) ? share.playerId : pair.find((x) => x !== share.playerId)!
  }
  return sit ? pair.find((x) => x !== sit.playerId)! : null
}
