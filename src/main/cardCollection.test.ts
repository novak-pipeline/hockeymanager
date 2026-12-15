/** The All Careers binder: filed once, never farmed, survives a lost save and a damaged file. */
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const dir = mkdtempSync(join(tmpdir(), 'hm-cards-test-'))
vi.mock('electron', () => ({ app: { getPath: () => dir } }))

import { collectionBackupPath, collectionPath, readCollection, syncCollection } from './cardCollection'
import { deleteSave, savesDir, writeSave } from './saves'
import type { CollectionCardIn, CollectionReport } from '../domain/cardCollection'

const card = (n: number, value = 10, over: Partial<CollectionCardIn> & { view?: Record<string, unknown> } = {}): CollectionCardIn => ({
  key: `p${n}:2027:base`, slot: `opening#${n}`, value, ...over,
  view: { id: `c${n}`, name: `Man ${n}`, tier: 1, print: 'base', year: 2027, lines: [], bio: [], marks: [value], ...(over.view ?? {}) },
})
const report = (cards: CollectionCardIn[], over: Partial<CollectionReport['career']> = {}): CollectionReport => ({
  career: { id: 'A', club: 'Club A', abbr: 'AAA', colors: { primary: 1, secondary: 2 }, gm: 'Pat Lund', firstYear: 2026, year: 2027, ...over }, cards,
})

beforeEach(() => { for (const f of readdirSync(dir)) rmSync(join(dir, f), { recursive: true, force: true }) })

describe('the collection file', () => {
  it('files a card once however often the career is loaded, and remembers career, club and season', async () => {
    await syncCollection(report([card(1), card(2)]))
    await syncCollection(report([card(1), card(2)]))
    const col = await syncCollection(report([card(1), card(2), card(3)]))
    expect(col.cards.map((c) => c.key)).toEqual(['p1:2027:base', 'p2:2027:base', 'p3:2027:base'])
    expect(col.cards[0]).toMatchObject({ career: 'A', club: 'Club A', year: 2027 })
    expect(col.careers).toMatchObject([{ id: 'A', club: 'Club A', gm: 'Pat Lund', firstYear: 2026, lastYear: 2027 }])
    expect(await readCollection()).toEqual(col)
  })

  it('cannot be farmed: an old save played again fills no pack twice and upgrades nothing', async () => {
    await syncCollection(report([card(1), card(2)]))
    // the same pack on another timeline, with another man in it
    const other = card(9, 900, { slot: 'opening#1' })
    // the same man and print, this time in gold
    const gilded = card(2, 900, { view: { finish: 'gold' } })
    const col = await syncCollection(report([other, gilded]))
    expect(col.cards.map((c) => [c.key, c.value])).toEqual([['p1:2027:base', 10], ['p2:2027:base', 10]])
  })

  it('keeps careers apart and freezes a career that is not loaded', async () => {
    await syncCollection(report([card(1, 10)]))
    await syncCollection(report([card(1, 55)], { id: 'B', club: 'Club B' }))
    let col = await syncCollection(report([card(1, 80)], { id: 'B', club: 'Club B', year: 2029 }))
    expect(col.cards.map((c) => [c.career, c.value])).toEqual([['A', 10], ['B', 80]])
    col = await syncCollection(report([card(1, 30)], { id: 'B', club: 'Club B', year: 2030 }))
    expect(col.cards[1]).toMatchObject({ value: 30, peak: 80 })
  })

  it('reads the best a card was ever worth off its own marks', async () => {
    const col = await syncCollection(report([card(1, 20, { view: { marks: [5, 140, 20] } })]))
    expect(col.cards[0]).toMatchObject({ value: 20, peak: 140 })
  })

  it('outlives its save, and never touches one', async () => {
    await writeSave('slot-1', '{"a":1}')
    const before = readFileSync(join(savesDir(), 'slot-1.json'))
    await syncCollection(report([card(1)]))
    expect(readFileSync(join(savesDir(), 'slot-1.json')).equals(before)).toBe(true)
    expect(readdirSync(savesDir())).toEqual(['slot-1.json'])
    await deleteSave('slot-1')
    expect((await readCollection()).cards).toHaveLength(1)
  })

  it('falls back to the last good copy when the file is damaged, and keeps the damaged one', async () => {
    await syncCollection(report([card(1)]))
    await syncCollection(report([card(1), card(2)])) // the one-card copy is now the backup
    writeFileSync(collectionPath(), 'not a collection')
    expect((await readCollection()).cards).toHaveLength(1)
    expect(existsSync(join(dir, 'card-collection.damaged.json'))).toBe(true)
    // the career puts back what the backup had not seen, and the backup is not overwritten by the bad file
    expect((await syncCollection(report([card(1), card(2)]))).cards).toHaveLength(2)
    expect(existsSync(collectionBackupPath())).toBe(true)
    writeFileSync(collectionPath(), readFileSync(collectionPath()).subarray(0, 40)) // cut short mid-gzip
    expect((await readCollection()).cards).toHaveLength(1)
  })

  it('starts empty with no file, or with nothing left to recover', async () => {
    expect((await readCollection()).cards).toEqual([])
    writeFileSync(collectionPath(), '{}')
    writeFileSync(collectionBackupPath(), 'x')
    expect((await readCollection()).cards).toEqual([])
    expect((await syncCollection(report([card(1)]))).cards).toHaveLength(1)
    expect((await readCollection()).cards).toHaveLength(1)
  })

  it('takes reports in turn and refuses anything that is not one', async () => {
    await Promise.all([1, 2, 3, 4, 5].map((n) => syncCollection(report([card(n)], { id: `C${n}` }))))
    expect((await readCollection()).cards).toHaveLength(5)
    await expect(syncCollection({ cards: [] })).rejects.toThrow(/report/)
    await expect(syncCollection(null)).rejects.toThrow(/report/)
    expect((await syncCollection(report([card(1), { key: 'x' } as unknown as CollectionCardIn], { id: 'D' }))).cards).toHaveLength(6)
  })
})
