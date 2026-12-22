/**
 * The Free Agents market (docs/WORK-QUEUE.md K): one list for every man you can
 * get this summer, open-market UFAs and rival RFAs (the offer-sheet route), with
 * quick filters, the "Fill my needs" preset, an attribute filter (run through
 * the fog-aware player search) and saved searches kept per save.
 *
 * Pure (storage is passed in), so the filter logic is tested without a DOM.
 */
import type { FaHubRowView, NeedCriteriaView, RfaTargetView, RoleTierView } from '../../engine/career/views'
import { overallToStars } from '../../engine/ratings/composites'
import type { KeyValueStore } from './playerSearchFilters'

/** One row of the market: an open-market man, or another club's RFA. */
export type MarketRow =
  | { kind: 'ufa'; id: string; fa: FaHubRowView }
  | { kind: 'rfa'; id: string; rfa: RfaTargetView }

export function marketRows(ufa: readonly FaHubRowView[], rfa: readonly RfaTargetView[]): MarketRow[] {
  return [
    ...ufa.map((fa) => ({ kind: 'ufa' as const, id: fa.playerId, fa })),
    ...rfa.map((r) => ({ kind: 'rfa' as const, id: r.playerId, rfa: r })),
  ]
}

/** The badge/terms both kinds share. */
export function rowBase(r: MarketRow): FaHubRowView | RfaTargetView {
  return r.kind === 'ufa' ? r.fa : r.rfa
}

/** Our read, in the stars the UI draws (the scouts' midpoint, never the truth). */
export function readStars(r: MarketRow): number {
  return overallToStars(rowBase(r).overall)
}

export type PosKey = 'all' | 'F' | 'C' | 'W' | 'D' | 'G'
export type AgeKey = 'any' | 'u23' | '23-27' | '28-31' | '32+'
export type AskKey = 'any' | '1' | '2.5' | '5' | 'room'
export type TermKey = 'any' | '1' | '2-3' | '4+'
export type StatusKey = 'all' | 'ufa' | 'rfa' | 'shortlist'
export type RoleKey = 'any' | RoleTierView['key'] | 'depthOrFringe'

/** One attribute rule (profile's 1–20 scale, on our read). */
export interface MarketAttrRule {
  key: string
  op: 'gte' | 'lte'
  /** Kept as typed. */
  value: string
}

export interface MarketFilters {
  text: string
  pos: PosKey
  age: AgeKey
  ask: AskKey
  term: TermKey
  hand: '' | 'L' | 'R'
  role: RoleKey
  /** Archetype key, '' for any, 'unread' for men we can't type yet. */
  type: string
  /** Minimum stars of our read, '' for any. */
  read: string
  status: StatusKey
  /** "Fill my needs": a row passes when it answers any slot need. */
  needs: boolean
  attrs: MarketAttrRule[]
}

export const DEFAULT_MARKET_FILTERS: MarketFilters = {
  text: '', pos: 'all', age: 'any', ask: 'any', term: 'any', hand: '', role: 'any',
  type: '', read: '', status: 'all', needs: false, attrs: [],
}

function posPasses(pos: string, k: PosKey): boolean {
  switch (k) {
    case 'all': return true
    case 'F': return pos === 'C' || pos === 'W' || pos === 'LW' || pos === 'RW'
    case 'C': return pos === 'C'
    case 'W': return pos === 'W' || pos === 'LW' || pos === 'RW'
    case 'D': return pos === 'D'
    case 'G': return pos === 'G'
  }
}

function agePasses(age: number, k: AgeKey): boolean {
  switch (k) {
    case 'any': return true
    case 'u23': return age < 23
    case '23-27': return age >= 23 && age <= 27
    case '28-31': return age >= 28 && age <= 31
    case '32+': return age >= 32
  }
}

function termPasses(years: number, k: TermKey): boolean {
  switch (k) {
    case 'any': return true
    case '1': return years <= 1
    case '2-3': return years >= 2 && years <= 3
    case '4+': return years >= 4
  }
}

/** What a signing costs per year: his ask, or (for an RFA) the sheet you'd tender. */
export function rowCost(r: MarketRow): { salary: number; years: number } {
  return r.kind === 'ufa'
    ? { salary: r.fa.askSalary, years: r.fa.askYears }
    : { salary: r.rfa.offerSalary, years: r.rfa.offerYears }
}

/** Does a row answer a slot need (group, natural centre, shot, the tier in stars)? */
export function answersNeed(r: MarketRow, c: NeedCriteriaView): boolean {
  const b = rowBase(r)
  const g = b.position === 'D' ? 'D' : b.position === 'G' ? 'G' : 'F'
  if (g !== c.group) return false
  if (c.position && b.position !== c.position) return false
  if (c.hand && b.handedness !== c.hand) return false
  return readStars(r) >= c.minStars
}

/** The quick filters, applied in the screen (the attribute rules run in the worker). */
export function filterMarket(rows: readonly MarketRow[], f: MarketFilters, opts: { capRoom: number; needs: readonly NeedCriteriaView[] }): MarketRow[] {
  const text = f.text.trim().toLowerCase()
  const askMax = f.ask === 'any' ? Infinity : f.ask === 'room' ? opts.capRoom : Number(f.ask) * 1_000_000
  const readMin = f.read === '' ? 0 : Number(f.read)
  return rows.filter((r) => {
    const b = rowBase(r)
    if (f.status === 'ufa' && r.kind !== 'ufa') return false
    if (f.status === 'rfa' && r.kind !== 'rfa') return false
    if (f.status === 'shortlist' && !(r.kind === 'ufa' && r.fa.shortlisted)) return false
    if (text && !b.name.toLowerCase().includes(text)) return false
    if (!posPasses(b.position, f.pos)) return false
    if (!agePasses(b.age, f.age)) return false
    const cost = rowCost(r)
    if (cost.salary > askMax) return false
    if (!termPasses(cost.years, f.term)) return false
    if (f.hand && b.handedness !== f.hand) return false
    if (f.role !== 'any') {
      const k = b.roleTier?.key
      if (f.role === 'depthOrFringe' ? !(k === 'depth' || k === 'fringe') : k !== f.role) return false
    }
    if (f.type === 'unread' && b.archetype) return false
    if (f.type && f.type !== 'unread' && b.archetype?.key !== f.type) return false
    if (readMin > 0 && readStars(r) < readMin) return false
    if (f.needs && opts.needs.length > 0 && !opts.needs.some((c) => answersNeed(r, c))) return false
    return true
  })
}

/** Attribute rules complete enough to send to the worker. */
export function liveMarketAttrs(f: MarketFilters): Array<{ key: string; op: 'gte' | 'lte'; value: number }> {
  return f.attrs.flatMap((r) => {
    const raw = r.value.replace(/[^0-9]/g, '')
    if (!r.key || raw === '') return []
    return [{ key: r.key, op: r.op, value: Math.max(1, Math.min(20, Number(raw))) }]
  })
}

/** How many filters differ from the defaults (for the Clear button). */
export function activeFilterCount(f: MarketFilters): number {
  const d = DEFAULT_MARKET_FILTERS
  return [
    f.text.trim() !== '', f.pos !== d.pos, f.age !== d.age, f.ask !== d.ask, f.term !== d.term, f.hand !== '',
    f.role !== d.role, f.type !== '', f.read !== '', f.status !== d.status, f.needs, liveMarketAttrs(f).length > 0,
  ].filter(Boolean).length
}

/** A need, as a one-click filter: its group/centre, shot and tier. */
export function needToMarketFilters(c: NeedCriteriaView): MarketFilters {
  return {
    ...DEFAULT_MARKET_FILTERS,
    pos: c.position === 'C' ? 'C' : c.group,
    hand: c.hand ?? '',
    read: String(c.minStars),
  }
}

/* ── saved market searches (per save, in localStorage) ── */

export interface SavedMarketSearch {
  name: string
  filters: MarketFilters
}

export function marketSearchKey(careerKey: string): string {
  return `hockey.faMarketSearches.${careerKey}`
}

export function loadMarketSearches(store: KeyValueStore | undefined, careerKey: string): SavedMarketSearch[] {
  if (!store) return []
  try {
    const raw = store.getItem(marketSearchKey(careerKey))
    if (!raw) return []
    const list = JSON.parse(raw) as unknown
    if (!Array.isArray(list)) return []
    return list
      .filter((s): s is SavedMarketSearch => !!s && typeof (s as SavedMarketSearch).name === 'string' && typeof (s as SavedMarketSearch).filters === 'object')
      .map((s) => ({ name: s.name, filters: { ...DEFAULT_MARKET_FILTERS, ...s.filters } }))
  } catch {
    return []
  }
}

/** Save (or replace, by name) one search; returns the new list. */
export function storeMarketSearch(store: KeyValueStore | undefined, careerKey: string, list: SavedMarketSearch[], entry: SavedMarketSearch): SavedMarketSearch[] {
  const next = [...list.filter((s) => s.name !== entry.name), entry].sort((a, b) => a.name.localeCompare(b.name))
  try { store?.setItem(marketSearchKey(careerKey), JSON.stringify(next)) } catch { /* storage full or blocked */ }
  return next
}

export function deleteMarketSearch(store: KeyValueStore | undefined, careerKey: string, list: SavedMarketSearch[], name: string): SavedMarketSearch[] {
  const next = list.filter((s) => s.name !== name)
  try { store?.setItem(marketSearchKey(careerKey), JSON.stringify(next)) } catch { /* ignore */ }
  return next
}
