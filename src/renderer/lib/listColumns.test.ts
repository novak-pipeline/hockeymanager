import { describe, expect, it } from 'vitest'
import type { ListRow } from '../../worker/protocol'
import {
  columnNeeds, DEFAULT_COLUMNS, deleteColumnSet, eyesText, filterListRows, listColumn, listCsv, LIST_COLUMNS, loadColumns, loadColumnSets, NO_FILTERS, scoutColumns,
  sortListRows, storeColumns, storeColumnSet, waveOffer, loadWavedOffers,
} from './listColumns'

const row = (over: Partial<ListRow>): ListRow => ({
  playerId: 'p', name: 'Test Man', position: 'C', age: 26, teamAbbr: 'AAA', currentStars: 3, potentialStars: 3.5, readLabel: 'Partial read', knowledge: 50,
  gp: 10, goals: 1, assists: 1, points: 2, contractLabel: '2 yrs left', salary: 1e6, onBlock: false, pinned: false, addedDate: '2026-11-01', seenDate: '', changes: [],
  triage: 'watch', triageWhy: 'Nothing new', score: 0, order: 0, tier: 0, tags: [], own: false, handedness: 'L', eyes: 2, plusMinus: 0, penaltyMinutes: 0, shots: 0,
  toiPerGame: 0, yearsLeft: 2, noTrade: false, draftEligible: false, ...over,
})
const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } } }

/** Rows across the ranges a list can hold, seeded so every column sees ties and gaps. */
const VARIED: ListRow[] = Array.from({ length: 120 }, (_, i) => {
  const seen = i % 4 !== 0
  const half = (n: number): number => (n % 10) / 2 + 0.5
  return row({
    playerId: `p${i}`, name: `Man ${i}`, position: ['C', 'W', 'D', 'G'][i % 4]!, age: 18 + (i % 9), order: i, gp: i % 5 === 0 ? 0 : i % 30, goals: i % 7, assists: i % 5, points: (i % 7) + (i % 5),
    plusMinus: (i % 9) - 4, salary: 800_000 + (i % 6) * 311_111, yearsLeft: i % 4, contractLabel: i % 4 === 0 ? 'Free agent' : `${i % 4} yrs left`, heightCm: 178 + (i % 12), weightKg: 80 + (i % 15),
    toiPerGame: (i % 8) * 131, eyes: seen ? i % 5 : 0, noTrade: i % 11 === 0, onBlock: i % 9 === 0, expiryYear: 2027 + (i % 3), expiryStatus: i % 2 ? 'UFA' : 'RFA',
    savePct: i % 4 === 3 ? 0.9 + (i % 20) / 1000 + 0.00013 * i : null, tags: i % 6 === 0 ? ['deadline'] : [], readLabel: seen ? 'Partial read' : 'Unscouted',
    currentStars: seen ? half(i) : null, potentialStars: seen ? half(i + 3) : null,
    ...(seen ? { curLo: half(i) - 0.5, curHi: half(i) + (i % 2) * 0.5, potLo: half(i + 3), potHi: half(i + 3) + 0.5, valueLabel: ['Fringe', 'Depth', 'Star'][i % 3]!, valueTier: [0, 1, 5][i % 3]!, attrs: { speed: { v: 8 + (i % 7), lo: 7, hi: 16 } } } : { attrs: {} }),
    ...(i % 3 === 0 ? { draft: { ...(seen ? { ourRank: i % 20 } : {}), publicRank: i % 40, scoutRanks: seen ? [{ name: 'Lind', rank: i % 30 }] : [], spread: i % 13, lastsTo: `Our ${i % 3}`, lastsKey: i % 3 } } : {}),
    ...(i % 3 === 1 ? { trade: { stance: ['Rebuilding', 'Retooling'][i % 2]!, ...(seen ? { fits: 'centre' } : {}), clubWants: 'draft picks' } } : {}),
    ...(i % 3 === 2 ? { fa: { onMarket: i % 2 === 0, ...(i % 2 === 0 ? { askSalary: 900_000 + (i % 5) * 250_000, askYears: 1, interest: 'warm' as const, rivals: ['AAA'] } : {}) } } : {}),
    form: [i % 2, i % 3, 1], readTrend: seen ? [half(i), half(i + 1)] : undefined as never,
  })
})

describe('list columns — a sort knows no more than the cell says', () => {
  const cols = [...LIST_COLUMNS, ...scoutColumns(VARIED)]
  it.each(cols.map((c) => [c.id, c] as const))('%s: same text, same sort value; nothing printed, nothing sorted', (_id, c) => {
    const byText = new Map<string, unknown>()
    for (const r of VARIED) {
      const t = c.text(r)
      const v = c.sort(r)
      if (t === '') { expect(v).toBeNull(); continue }
      if (byText.has(t)) expect(v).toEqual(byText.get(t))
      byText.set(t, v)
    }
  })

  it('no ability column says anything about a man nobody has seen', () => {
    const blind = VARIED.filter((r) => r.readLabel === 'Unscouted')
    const ability = cols.filter((c) => (c.group === 'Our read' && !['read', 'eyes'].includes(c.id)) || c.group === 'Attributes' || c.group === 'Scouts' || ['ourRank', 'fits'].includes(c.id))
    expect(ability.length).toBeGreaterThan(35)
    for (const c of ability) for (const r of blind) { expect(c.text(r)).toBe(''); expect(c.sort(r)).toBeNull() }
    for (const id of ['now', 'ceiling', 'value', 'attr:speed']) {
      for (const desc of [true, false]) {
        const tail = sortListRows(VARIED, { id, desc }).slice(-blind.length)
        // Unseen men sit last in plain name order whichever way it is sorted.
        expect(tail.map((r) => r.name)).toEqual(blind.map((r) => r.name).sort((a, b) => a.localeCompare(b)))
      }
    }
  })

  it('a rule does not sweep unseen men in or out by a number nobody has', () => {
    const f = { ...NO_FILTERS, rules: [{ col: 'ceiling', op: 'lte' as const, value: '5' }] }
    expect(filterListRows(VARIED, f).some((r) => r.potentialStars === null)).toBe(false)
  })
})

describe('list columns — using them', () => {
  it('every default column exists, and asks the engine only for what it shows', () => {
    for (const ids of Object.values(DEFAULT_COLUMNS)) for (const id of ids) expect(listColumn(id), id).toBeDefined()
    expect(columnNeeds(['pos', 'attr:speed', 'form', 'ourRank'])).toEqual({ attrs: ['speed'], groups: ['trend', 'draft'] })
    expect(columnNeeds(DEFAULT_COLUMNS.watching)).toEqual({ attrs: [], groups: [] })
  })

  it('finds by name, note, tag and club, and by rules on any column', () => {
    const rows = [row({ playerId: 'a', name: 'Ann Lee', note: 'Heavy skating stride' }), row({ playerId: 'b', name: 'Bo', tags: ['right side'], teamAbbr: 'WIN', age: 19 }), row({ playerId: 'c', name: 'Cy', position: 'D', salary: 5e6 })]
    const find = (f: Partial<typeof NO_FILTERS>): string[] => filterListRows(rows, { ...NO_FILTERS, ...f }).map((r) => r.playerId)
    expect(find({ text: 'SKATING' })).toEqual(['a'])
    expect(find({ text: 'right' })).toEqual(['b'])
    expect(find({ text: 'win' })).toEqual(['b'])
    expect(find({ positions: ['D'] })).toEqual(['c'])
    expect(find({ rules: [{ col: 'capHit', op: 'gte', value: '4.5' }] })).toEqual(['c'])
    expect(find({ rules: [{ col: 'age', op: 'lte', value: '20' }] })).toEqual(['b'])
    expect(find({ rules: [{ col: 'note', op: 'has', value: 'stride' }] })).toEqual(['a'])
    expect(find({ rules: [{ col: 'age', op: 'lte', value: '' }] })).toHaveLength(3)
  })

  it('remembers columns per list and named sets, and survives junk', () => {
    const s = store()
    storeColumns(s, 'c1', 'trade', ['pos', 'nonsense', 'attr:speed'])
    expect(loadColumns(s, 'c1', 'trade', 'trade')).toEqual(['pos', 'attr:speed'])
    expect(loadColumns(s, 'c2', 'trade', 'trade')).toEqual(DEFAULT_COLUMNS.trade)
    storeColumnSet(s, { name: 'Deadline', columns: ['pos'] }); storeColumnSet(s, { name: 'Deadline', columns: ['age'] })
    expect(loadColumnSets(s)).toEqual([{ name: 'Deadline', columns: ['age'] }])
    expect(deleteColumnSet(s, 'Deadline')).toEqual([])
    s.setItem('hm.lists.columnSets', '{broken')
    expect(loadColumnSets(s)).toEqual([])
    waveOffer(s, 'c1', 'x')
    expect(loadWavedOffers(s, 'c1')).toEqual(['x'])
  })

  it('exports what the screen shows, safe to open in a spreadsheet', () => {
    const csv = listCsv([row({ name: 'Lee, Ann', tier: 1, note: '=HYPERLINK("x")', plusMinus: -3 }), row({ name: 'Bo', currentStars: null })], ['pos', 'now', 'plusMinus'])
    const lines = csv.split('\r\n')
    expect(lines[0]).toBe('Player,Tier,Position,"What he is today, in stars",Plus/minus,Your note')
    expect(lines[1]).toBe(`"Lee, Ann",Tier 1,C,3,-3,"'=HYPERLINK(""x"")"`)
    expect(lines[2]).toBe('Bo,,C,,0,')
  })
})

describe('seen by (4d)', () => {
  it('never puts a bare 0 beside a read', () => {
    expect(eyesText(row({ eyes: 0, currentStars: 4, own: true }))).toBe('Our man')
    expect(eyesText(row({ eyes: 0, currentStars: 4, own: false }))).not.toBe('0')
    expect(eyesText(row({ eyes: 0, currentStars: null }))).toBe('0')
    expect(eyesText(row({ eyes: 2, currentStars: 4 }))).toBe('2')
  })
})
