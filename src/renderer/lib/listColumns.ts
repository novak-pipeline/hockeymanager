/**
 * The Lists screen's columns, filters, column sets and CSV (docs/LISTS-DESIGN.md).
 *
 * A column says what it prints (`text`) and what it sorts by (`sort`). The rule
 * that keeps the fog: `sort` reads only what `text` prints. Two men whose cells
 * read the same sort the same, and a man with nothing to print has nothing to
 * sort by and sinks. listColumns.test.ts checks every column against it.
 *
 * Pure: no React, no DOM.
 */
import { PROFILE_ATTRIBUTE_GROUPS, profileAttributeLabel } from '@engine/career/profileAttributes'
import type { ListPurpose, ListRow } from '../../worker/protocol'
import { fmtDate, fmtMoney } from '../components/format'
import { t } from '../i18n'
import type { KeyValueStore } from './playerSearchFilters'
import { attrAbbr } from './playerSearchFilters'

export type ListKind = ListPurpose | 'watching'
export type ColGroup = 'Player' | 'Our read' | 'Season' | 'Contract' | 'Draft' | 'Trade' | 'Free agency' | 'This list' | 'Attributes' | 'Scouts'
type SortVal = number | string | null

export interface ListColumn {
  id: string
  /** Header text. */
  label: string
  /** Name in the column picker. */
  long: string
  group: ColGroup
  num?: boolean
  /** What the cell reads as in words: the CSV cell, and what a sort is allowed to know. '' = nothing to show. */
  text: (r: ListRow) => string
  sort: (r: ListRow) => SortVal
  /** First click sorts low to high. */
  asc?: boolean
  /** Rows need this group from the engine. */
  needs?: 'draft' | 'trade' | 'fa' | 'trend'
}

const stars = (v: number | null | undefined): string => (v === null || v === undefined ? '' : String(v))
const range = (lo: number | undefined, hi: number | undefined): string => (lo === undefined || hi === undefined ? '' : lo === hi ? String(lo) : `${lo} to ${hi}`)
const isG = (r: ListRow): boolean => r.position === 'G'
const sv = (v: number): string => v.toFixed(3).replace(/^0/, '')
const count = (id: string, label: string, long: string, get: (r: ListRow) => number, skaterOnly = true): ListColumn => ({
  id, label, long, group: 'Season', num: true,
  text: (r) => (r.gp === 0 || (skaterOnly && isG(r)) ? '' : String(get(r))),
  sort: (r) => (r.gp === 0 || (skaterOnly && isG(r)) ? null : get(r)),
})
const INTEREST = { keen: 3, warm: 2, cold: 1 } as const
const TRIAGE = { look: 'Worth a look', watch: 'Keep watching', drop: 'Probably drop' } as const
const TRIAGE_KEY = { look: 3, watch: 2, drop: 1 } as const
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
const ftIn = (cm: number): string => { const i = Math.round(cm / 2.54); return `${Math.floor(i / 12)}'${i % 12}"` }
const toi = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

const BASE: ListColumn[] = [
  { id: 'pos', label: 'Pos', long: 'Position', group: 'Player', text: (r) => r.position, sort: (r) => r.position, asc: true },
  { id: 'age', label: 'Age', long: 'Age', group: 'Player', num: true, text: (r) => String(r.age), sort: (r) => r.age, asc: true },
  { id: 'hand', label: 'Shoots', long: 'Shoots or catches', group: 'Player', text: (r) => r.handedness, sort: (r) => r.handedness, asc: true },
  { id: 'height', label: 'Ht', long: 'Height', group: 'Player', num: true, text: (r) => (r.heightCm ? ftIn(r.heightCm) : ''), sort: (r) => (r.heightCm ? Math.round(r.heightCm / 2.54) : null) },
  { id: 'weight', label: 'Wt', long: 'Weight', group: 'Player', num: true, text: (r) => (r.weightKg ? `${Math.round(r.weightKg * 2.2046)} lb` : ''), sort: (r) => (r.weightKg ? Math.round(r.weightKg * 2.2046) : null) },
  { id: 'club', label: 'Club', long: 'Club', group: 'Player', text: (r) => r.teamAbbr, sort: (r) => r.teamAbbr, asc: true },
  { id: 'league', label: 'League', long: 'League', group: 'Player', text: (r) => r.leagueAbbr ?? '', sort: (r) => r.leagueAbbr ?? null, asc: true },
  { id: 'nation', label: 'Nation', long: 'Nationality', group: 'Player', text: (r) => r.nationality ?? '', sort: (r) => r.nationality ?? null, asc: true },
  { id: 'injury', label: 'Health', long: 'Injury', group: 'Player', text: (r) => r.injury ?? '', sort: (r) => r.injury ?? null, asc: true },

  { id: 'now', label: 'Now', long: 'What he is today, in stars', group: 'Our read', text: (r) => stars(r.currentStars), sort: (r) => r.currentStars },
  { id: 'nowRange', label: 'Now, range', long: 'Today, low to high', group: 'Our read', text: (r) => range(r.curLo, r.curHi), sort: (r) => (r.curLo === undefined || r.curHi === undefined ? null : r.curLo * 10 + r.curHi) },
  { id: 'ceiling', label: 'Ceiling', long: 'Ceiling, in stars', group: 'Our read', text: (r) => stars(r.potentialStars), sort: (r) => r.potentialStars },
  { id: 'ceilingRange', label: 'Ceiling, range', long: 'Ceiling, low to high', group: 'Our read', text: (r) => range(r.potLo, r.potHi), sort: (r) => (r.potLo === undefined || r.potHi === undefined ? null : r.potLo * 10 + r.potHi) },
  { id: 'value', label: 'Value', long: 'Trade value, as we read him', group: 'Our read', text: (r) => r.valueLabel ?? '', sort: (r) => r.valueTier ?? null },
  { id: 'read', label: 'Read', long: 'How well we know him', group: 'Our read', text: (r) => r.readLabel, sort: (r) => READ_ORDER.indexOf(r.readLabel) },
  { id: 'eyes', label: 'Seen by', long: 'How many of our scouts have seen him', group: 'Our read', num: true, text: eyesText, sort: (r) => r.eyes },
  { id: 'report', label: 'Report', long: 'Newest report grade', group: 'Our read', text: (r) => r.report?.grade ?? '', sort: (r) => (r.report ? ['C', 'B', 'A', 'A+'].indexOf(r.report.grade) : null) },
  { id: 'readTrend', label: 'Ceiling, trend', long: 'Our ceiling read over time', group: 'Our read', needs: 'trend', text: (r) => (r.readTrend ?? []).join(' '), sort: (r) => (r.readTrend?.length ? r.readTrend[r.readTrend.length - 1]! - r.readTrend[0]! : null) },

  { id: 'season', label: 'Season', long: 'Season line', group: 'Season', num: true,
    text: (r) => (isG(r) ? `${r.gp} GP${r.savePct != null ? ` ${sv(r.savePct)}` : ''}` : `${r.gp} GP ${r.goals}-${r.assists}-${r.points}`), sort: (r) => (isG(r) ? null : r.points) },
  count('gp', 'GP', 'Games played', (r) => r.gp, false),
  count('goals', 'G', 'Goals', (r) => r.goals),
  count('assists', 'A', 'Assists', (r) => r.assists),
  count('points', 'P', 'Points', (r) => r.points),
  { id: 'ppg', label: 'P/GP', long: 'Points per game', group: 'Season', num: true, text: (r) => (r.gp > 0 && !isG(r) ? (r.points / r.gp).toFixed(2) : ''), sort: (r) => (r.gp > 0 && !isG(r) ? Math.round((r.points / r.gp) * 100) / 100 : null) },
  count('plusMinus', '+/-', 'Plus/minus', (r) => r.plusMinus),
  count('pim', 'PIM', 'Penalty minutes', (r) => r.penaltyMinutes, false),
  count('shots', 'S', 'Shots', (r) => r.shots),
  { id: 'toi', label: 'TOI', long: 'Ice time per game', group: 'Season', num: true, text: (r) => (r.toiPerGame > 0 ? toi(r.toiPerGame) : ''), sort: (r) => (r.toiPerGame > 0 ? r.toiPerGame : null) },
  { id: 'savePct', label: 'SV%', long: 'Save percentage', group: 'Season', num: true, text: (r) => (r.savePct != null ? sv(r.savePct) : ''), sort: (r) => (r.savePct != null ? Math.round(r.savePct * 1000) / 1000 : null) },
  { id: 'form', label: 'Form', long: 'Points in each of his last games', group: 'Season', needs: 'trend',
    text: (r) => (r.form ?? []).map((v) => (isG(r) ? sv(v) : String(v))).join(' '), sort: (r) => (r.form?.length && !isG(r) ? r.form.reduce((a, b) => a + b, 0) / r.form.length : null) },

  { id: 'contract', label: 'Contract', long: 'Contract', group: 'Contract',
    text: (r) => (r.contractLabel === 'Unsigned' || r.contractLabel === 'Free agent' || r.salary <= 0 ? r.contractLabel : `${r.contractLabel}, ${fmtMoney(r.salary)}`),
    sort: (r) => (r.contractLabel === 'Unsigned' || r.contractLabel === 'Free agent' ? 0 : r.salary) },
  { id: 'capHit', label: 'Cap hit', long: 'Cap hit', group: 'Contract', num: true, text: (r) => (r.yearsLeft > 0 && r.salary > 0 ? fmtMoney(r.salary) : ''), sort: (r) => (r.yearsLeft > 0 && r.salary > 0 ? r.salary : null) },
  { id: 'yearsLeft', label: 'Years', long: 'Years left', group: 'Contract', num: true, text: (r) => (r.yearsLeft > 0 ? String(r.yearsLeft) : ''), sort: (r) => (r.yearsLeft > 0 ? r.yearsLeft : null), asc: true },
  { id: 'expiry', label: 'Expires', long: 'When it runs out, and as what', group: 'Contract', text: (r) => (r.yearsLeft > 0 && r.expiryYear ? `${r.expiryYear} ${r.expiryStatus ?? ''}`.trim() : ''), sort: (r) => (r.yearsLeft > 0 && r.expiryYear ? `${r.expiryYear} ${r.expiryStatus ?? ''}` : null), asc: true },
  { id: 'ntc', label: 'NTC', long: 'No-trade clause', group: 'Contract', text: (r) => (r.noTrade ? 'Yes' : ''), sort: (r) => (r.noTrade ? 1 : null) },

  { id: 'ourRank', label: 'Our rank', long: 'Our board', group: 'Draft', num: true, needs: 'draft', asc: true, text: (r) => (r.draft?.ourRank !== undefined ? String(r.draft.ourRank) : ''), sort: (r) => r.draft?.ourRank ?? null },
  { id: 'publicRank', label: 'Public', long: 'Public list', group: 'Draft', num: true, needs: 'draft', asc: true, text: (r) => (r.draft?.publicRank !== undefined ? String(r.draft.publicRank) : ''), sort: (r) => r.draft?.publicRank ?? null },
  { id: 'spread', label: 'Spread', long: 'Places between our highest scout and our lowest', group: 'Draft', num: true, needs: 'draft', text: (r) => (r.draft?.spread !== undefined ? String(r.draft.spread) : ''), sort: (r) => r.draft?.spread ?? null },
  { id: 'lastsTo', label: 'Should last to', long: 'Our latest pick he should still be there for', group: 'Draft', needs: 'draft', asc: true, text: (r) => r.draft?.lastsTo ?? '', sort: (r) => r.draft?.lastsKey ?? null },

  { id: 'block', label: 'Block', long: 'On the trade block', group: 'Trade', text: (r) => (r.onBlock ? (r.trade?.blockReason ? `Yes: ${r.trade.blockReason}` : 'Yes') : ''), sort: (r) => (r.onBlock ? (r.trade?.blockReason ? 2 : 1) : null) },
  { id: 'stance', label: 'His club', long: 'What his club is doing', group: 'Trade', needs: 'trade', asc: true, text: (r) => r.trade?.stance ?? '', sort: (r) => r.trade?.stance ?? null },
  { id: 'clubWants', label: 'They want', long: 'What his club is after', group: 'Trade', needs: 'trade', asc: true, text: (r) => cap(r.trade?.clubWants ?? ''), sort: (r) => r.trade?.clubWants ?? null },
  { id: 'fits', label: 'Fills', long: 'The hole of ours he fills', group: 'Trade', needs: 'trade', asc: true, text: (r) => cap(r.trade?.fits ?? r.fa?.fits ?? ''), sort: (r) => r.trade?.fits ?? r.fa?.fits ?? null },

  { id: 'market', label: 'Market', long: 'On the market today', group: 'Free agency', needs: 'fa', text: (r) => (r.fa ? (r.fa.onMarket ? 'On the market' : 'Under contract') : ''), sort: (r) => (r.fa ? (r.fa.onMarket ? 1 : 0) : null) },
  { id: 'ask', label: 'Asks', long: 'What his camp asks', group: 'Free agency', num: true, needs: 'fa', text: (r) => (r.fa?.askSalary ? `${fmtMoney(r.fa.askSalary)} x ${r.fa.askYears ?? 1}` : ''), sort: (r) => r.fa?.askSalary ?? null },
  { id: 'interest', label: 'On us', long: 'How his camp feels about us', group: 'Free agency', needs: 'fa', text: (r) => cap(r.fa?.interest ?? ''), sort: (r) => (r.fa?.interest ? INTEREST[r.fa.interest] : null) },
  { id: 'rivals', label: 'Rivals', long: 'Clubs with an offer in', group: 'Free agency', needs: 'fa', num: true, text: (r) => (r.fa?.rivals ?? []).join(' '), sort: (r) => r.fa?.rivals?.length ?? null },

  { id: 'triage', label: 'Triage', long: 'Look now, keep watching or drop', group: 'This list', text: (r) => TRIAGE[r.triage], sort: (r) => TRIAGE_KEY[r.triage] },
  { id: 'news', label: 'News', long: 'What changed since you looked', group: 'This list', text: (r) => r.changes.map((c) => c.text).join('; '), sort: (r) => (r.changes.length ? r.changes.length : null) },
  { id: 'tags', label: 'Tags', long: 'Your tags', group: 'This list', asc: true, text: (r) => r.tags.join(', '), sort: (r) => (r.tags.length ? r.tags.join(', ') : null) },
  { id: 'note', label: 'Note', long: 'Your note', group: 'This list', asc: true, text: (r) => r.note ?? '', sort: (r) => r.note ?? null },
  { id: 'why', label: 'Added by', long: 'Who put him here, and why', group: 'This list', asc: true, text: (r) => (r.by ? (r.why ? `${r.by}: ${r.why}` : r.by) : 'You'), sort: (r) => (r.by ? `${r.by}: ${r.why ?? ''}` : 'You') },
  { id: 'added', label: 'Added', long: 'Date added', group: 'This list', text: (r) => fmtDate(r.addedDate), sort: (r) => r.addedDate },
]
/** Who the read rests on. A known pro is read off league games and his name around the league, with no scout of ours sent:
 *  a bare 0 beside "Strong read" said the opposite. */
export function eyesText(r: Pick<ListRow, 'eyes' | 'currentStars' | 'own'>): string {
  return r.eyes > 0 || r.currentStars === null ? String(r.eyes) : r.own ? t('lists.eyes.own') : t('lists.eyes.league')
}
const READ_ORDER = ['Unscouted', 'Name only', 'Partial read', 'Strong read', 'Known']

const attrText = (r: ListRow, key: string): string => {
  const a = r.attrs?.[key]
  return !a ? '' : a.lo === a.hi ? String(a.v) : `${a.v} (${a.lo}-${a.hi})`
}
const ATTRS: ListColumn[] = PROFILE_ATTRIBUTE_GROUPS.flatMap((g) => g.attributes.map(([key]): ListColumn => ({
  id: `attr:${key}`, label: attrAbbr(key), long: profileAttributeLabel(key), group: 'Attributes', num: true,
  text: (r) => attrText(r, key), sort: (r) => r.attrs?.[key]?.v ?? null,
})))

/** Every column that is not a scout's own ranking. */
export const LIST_COLUMNS: readonly ListColumn[] = [...BASE, ...ATTRS]
const BY_ID = new Map(LIST_COLUMNS.map((c) => [c.id, c]))

const scoutCol = (name: string): ListColumn => ({
  id: `scout:${name}`, label: name.split(' ').slice(-1)[0] ?? name, long: `${name}'s own ranking`, group: 'Scouts', num: true, needs: 'draft', asc: true,
  text: (r) => { const n = r.draft?.scoutRanks.find((s) => s.name === name)?.rank; return n === undefined ? '' : String(n) },
  sort: (r) => r.draft?.scoutRanks.find((s) => s.name === name)?.rank ?? null,
})

export function listColumn(id: string): ListColumn | undefined {
  return id.startsWith('scout:') ? scoutCol(id.slice(6)) : BY_ID.get(id)
}

/** A column for each scout who has ranked somebody on the list. */
export function scoutColumns(rows: readonly ListRow[]): ListColumn[] {
  return [...new Set(rows.flatMap((r) => (r.draft?.scoutRanks ?? []).map((s) => s.name)))].sort().map(scoutCol)
}

/** What each kind of list shows until the GM picks his own columns. */
export const DEFAULT_COLUMNS: Record<ListKind, readonly string[]> = {
  watching: ['pos', 'age', 'club', 'now', 'ceiling', 'season', 'contract', 'triage'],
  draft: ['pos', 'age', 'club', 'ceiling', 'ourRank', 'publicRank', 'spread', 'eyes', 'lastsTo'],
  trade: ['pos', 'age', 'club', 'now', 'value', 'contract', 'fits', 'stance', 'clubWants'],
  freeAgents: ['pos', 'age', 'club', 'now', 'fits', 'market', 'interest', 'ask', 'rivals'],
  custom: ['pos', 'age', 'club', 'now', 'ceiling', 'season', 'contract'],
  live: ['pos', 'age', 'club', 'now', 'ceiling', 'season', 'contract'],
}

/** The heavier data the shown columns need from the engine. */
export function columnNeeds(ids: readonly string[]): { attrs: string[]; groups: Array<'draft' | 'trade' | 'fa' | 'trend'> } {
  const groups = new Set<'draft' | 'trade' | 'fa' | 'trend'>()
  for (const id of ids) { const n = listColumn(id)?.needs; if (n) groups.add(n) }
  return { attrs: ids.filter((id) => id.startsWith('attr:')).map((id) => id.slice(5)), groups: [...groups] }
}

/** A steady colour per tag, the same on every list. */
export function tagHue(tag: string): number {
  let h = 0
  for (const ch of tag) h = (h * 31 + ch.charCodeAt(0)) % 360
  return h
}

/* ── sort ── */

export interface ListSort { id: string; desc: boolean }

/** Sort by one column. A man with nothing in it goes last either way; ties go by name. */
export function sortListRows(rows: readonly ListRow[], sort: ListSort): ListRow[] {
  if (sort.id === 'news-first') return [...rows]
  if (sort.id === 'mine') return [...rows].sort((a, b) => a.order - b.order)
  const value: (r: ListRow) => SortVal = sort.id === 'name' ? (r) => r.name : listColumn(sort.id)?.sort ?? ((r) => r.name)
  const dir = sort.desc ? -1 : 1
  return rows.map((r) => ({ r, v: value(r) })).sort((a, b) => {
    if (a.v === null || b.v === null) { if (a.v !== b.v) return a.v === null ? 1 : -1 }
    else {
      const d = typeof a.v === 'number' && typeof b.v === 'number' ? a.v - b.v : String(a.v).localeCompare(String(b.v))
      if (d !== 0) return dir * d
    }
    return a.r.name.localeCompare(b.r.name)
  }).map((x) => x.r)
}

/* ── filters ── */

export interface ListRule { col: string; op: 'gte' | 'lte' | 'has'; value: string }
export interface ListFilters {
  /** Finds names, notes, tags and clubs. */
  text: string
  positions: Array<'F' | 'D' | 'G'>
  newsOnly: boolean
  tag: string
  rules: ListRule[]
}
export const NO_FILTERS: ListFilters = { text: '', positions: [], newsOnly: false, tag: '', rules: [] }
export const filterCount = (f: ListFilters): number => (f.text.trim() ? 1 : 0) + (f.positions.length ? 1 : 0) + (f.newsOnly ? 1 : 0) + (f.tag ? 1 : 0) + f.rules.filter((r) => r.value.trim()).length

/** Columns a "at least / at most" rule works on: their sort value is the number they print. */
const RULE_NUMBER = new Set(['age', 'now', 'ceiling', 'eyes', 'gp', 'goals', 'assists', 'points', 'ppg', 'plusMinus', 'pim', 'shots', 'yearsLeft', 'ourRank', 'publicRank', 'spread'])
export const isNumberColumn = (id: string): boolean => RULE_NUMBER.has(id) || id === 'capHit' || id.startsWith('attr:') || id.startsWith('scout:')
/** Cap hits are typed in millions. */
const ruleScale = (id: string): number => (id === 'capHit' ? 1_000_000 : 1)

export function filterListRows(rows: readonly ListRow[], f: ListFilters): ListRow[] {
  const text = f.text.trim().toLowerCase()
  const rules = f.rules.flatMap((r) => {
    const col = listColumn(r.col)
    const typed = r.value.trim()
    if (!col || !typed) return []
    if (r.op === 'has') return [(row: ListRow) => col.text(row).toLowerCase().includes(typed.toLowerCase())]
    const n = Number(typed.replace(',', '.')) * ruleScale(r.col)
    if (!Number.isFinite(n) || !isNumberColumn(r.col)) return []
    // A man with no number there is not "under" it: he is out, as in the search.
    return [(row: ListRow) => { const v = col.sort(row); return typeof v === 'number' && (r.op === 'gte' ? v >= n : v <= n) }]
  })
  return rows.filter((r) =>
    (!text || r.name.toLowerCase().includes(text) || (r.note ?? '').toLowerCase().includes(text) || r.tags.some((t) => t.includes(text)) || r.teamAbbr.toLowerCase() === text)
    && (f.positions.length === 0 || f.positions.includes(r.position === 'G' ? 'G' : r.position === 'D' ? 'D' : 'F'))
    && (!f.newsOnly || r.changes.length > 0)
    && (!f.tag || r.tags.includes(f.tag))
    && rules.every((ok) => ok(r)))
}

/* ── what this machine remembers: columns per list, named column sets, offers waved off ── */

const read = <T>(s: KeyValueStore | undefined, key: string, ok: (v: unknown) => v is T): T | null => {
  try { const v: unknown = JSON.parse(s?.getItem(key) ?? 'null'); return ok(v) ? v : null } catch { return null }
}
const write = (s: KeyValueStore | undefined, key: string, v: unknown): void => { try { s?.setItem(key, JSON.stringify(v)) } catch { /* full or private */ } }
const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string')

export function loadColumns(s: KeyValueStore | undefined, careerKey: string, listId: string, kind: ListKind): string[] {
  const got = read(s, `hm.lists.cols.${careerKey}.${listId}`, isIds)?.filter((id) => listColumn(id))
  return got?.length ? got : [...DEFAULT_COLUMNS[kind]]
}
export function storeColumns(s: KeyValueStore | undefined, careerKey: string, listId: string, ids: readonly string[]): void {
  write(s, `hm.lists.cols.${careerKey}.${listId}`, ids)
}

export interface ColumnSet { name: string; columns: string[] }
const SETS = 'hm.lists.columnSets'
const isSets = (v: unknown): v is ColumnSet[] => Array.isArray(v) && v.every((x) => typeof (x as ColumnSet)?.name === 'string' && isIds((x as ColumnSet).columns))
/** Named sets work in every career: they are how he likes to read, not who he is watching. */
export const loadColumnSets = (s: KeyValueStore | undefined): ColumnSet[] => read(s, SETS, isSets) ?? []
export function storeColumnSet(s: KeyValueStore | undefined, set: ColumnSet): ColumnSet[] {
  const next = [...loadColumnSets(s).filter((x) => x.name !== set.name), set].sort((a, b) => a.name.localeCompare(b.name))
  write(s, SETS, next)
  return next
}
export function deleteColumnSet(s: KeyValueStore | undefined, name: string): ColumnSet[] {
  const next = loadColumnSets(s).filter((x) => x.name !== name)
  write(s, SETS, next)
  return next
}

export const loadWavedOffers = (s: KeyValueStore | undefined, careerKey: string): string[] => read(s, `hm.lists.noOffer.${careerKey}`, isIds) ?? []
export function waveOffer(s: KeyValueStore | undefined, careerKey: string, name: string): string[] {
  const next = [...new Set([...loadWavedOffers(s, careerKey), name])]
  write(s, `hm.lists.noOffer.${careerKey}`, next)
  return next
}

/* ── export ── */

/** A cell a spreadsheet reads as text: quoted when it has to be, and never as a formula. */
function csvCell(v: string): string {
  const s = /^[=+@\t]/.test(v) || (/^-/.test(v) && Number.isNaN(Number(v))) ? `'${v}` : v
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** The list as it stands on screen, shown columns only, with the tier, tags and note. */
export function listCsv(rows: readonly ListRow[], ids: readonly string[], sep = ','): string {
  const cols = ids.flatMap((id) => { const c = listColumn(id); return c ? [c] : [] })
  const extra = (['tags', 'note'] as const).filter((id) => !ids.includes(id) && rows.some((r) => BY_ID.get(id)!.text(r))).map((id) => BY_ID.get(id)!)
  const tiers = rows.some((r) => r.tier > 0)
  const cell = sep === ',' ? csvCell : (v: string) => csvCell(v.replace(/[\t\r\n]+/g, ' '))
  const line = (cells: string[]): string => cells.map(cell).join(sep)
  const all = [...cols, ...extra]
  return [
    line(['Player', ...(tiers ? ['Tier'] : []), ...all.map((c) => c.long)]),
    ...rows.map((r) => line([r.name, ...(tiers ? [r.tier === 0 ? '' : r.tier === 3 ? 'Maybe' : `Tier ${r.tier}`] : []), ...all.map((c) => c.text(r))])),
  ].join('\r\n')
}
