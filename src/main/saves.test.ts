/**
 * Persistence-layer tests. The save payload is gzip-compressed on disk; these
 * assert the write→read round-trip is lossless, that legacy uncompressed saves
 * still load (backward-compat via gzip-magic sniffing), and that listing lifts
 * headers out of a compressed file.
 */
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { extractHeader } from './saveHeader'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

// Mock Electron's app so savesDir() points at a throwaway temp directory.
const dataDir = mkdtempSync(join(tmpdir(), 'hm-saves-test-'))
vi.mock('electron', () => ({
  app: { getPath: () => dataDir }
}))

import { deleteSave, listSaves, readSave, savesDir, setHeaderReader, writeSave } from './saves'

const sampleSnapshot = (): string =>
  JSON.stringify({
    saveName: 'Test Save',
    savedAt: '2026-07-15T00:00:00.000Z',
    gameDateISO: '2031-11-04',
    phase: 'regularSeason',
    year: 2031,
    userTeamId: 't1',
    leagueData: { teams: [['t1', { name: 'Sample Club', abbreviation: 'SMP', colors: { primary: 0x123456, secondary: 0xabcdef } }]] },
    // Repetitive bulk that stands in for careerHistory — must survive intact.
    players: Array.from({ length: 50 }, (_, i) => ({
      id: `p${i}`,
      careerHistory: Array.from({ length: 12 }, (_, s) => ({
        season: 2019 + s,
        team: 'Junior Club',
        gp: 68,
        g: 20,
        a: 30,
        pts: 50
      }))
    }))
  })

afterEach(() => {
  vi.restoreAllMocks()
})

describe('save compression', () => {
  it('round-trips a snapshot losslessly', async () => {
    const json = sampleSnapshot()
    await writeSave('slot-1', json)
    const read = await readSave('slot-1')
    expect(read).toBe(json)
    // Parsed structure is preserved, including the bulky careerHistory arrays.
    expect(JSON.parse(read).players[0].careerHistory).toHaveLength(12)
  })

  it('writes a gzip file that is smaller than the raw JSON', async () => {
    const json = sampleSnapshot()
    await writeSave('slot-2', json)
    const onDisk = readFileSync(join(savesDir(), 'slot-2.json'))
    // gzip magic number — the file is compressed, not plain JSON.
    expect(onDisk[0]).toBe(0x1f)
    expect(onDisk[1]).toBe(0x8b)
    // Repetitive stat lines compress hard; well under the raw byte length.
    expect(onDisk.length).toBeLessThan(Buffer.byteLength(json, 'utf8') / 2)
  })

  it('still reads legacy uncompressed saves', async () => {
    const json = sampleSnapshot()
    // Simulate a save written before compression: plain UTF-8 JSON on disk.
    writeFileSync(join(savesDir(), 'legacy.json'), json, 'utf8')
    const read = await readSave('legacy')
    expect(read).toBe(json)
  })

  it('lists headers from a compressed save', async () => {
    await writeSave('slot-3', sampleSnapshot())
    const entries = await listSaves()
    const entry = entries.find((e) => e.slot === 'slot-3')
    expect(entry).toBeDefined()
    expect(entry?.header.saveName).toBe('Test Save')
    expect(entry?.header.teamName).toBe('Sample Club')
    expect(entry?.header.year).toBe(2031)
    // the save list shows the in-game date the save was written on
    expect(entry?.header.gameDateISO).toBe('2031-11-04')
    // the title screen's Continue crest
    expect(entry?.header.teamAbbr).toBe('SMP')
    expect(entry?.header.teamColors).toEqual({ primary: 0x123456, secondary: 0xabcdef })
    // nothing to show on an old save: no card, no ticker
    expect(entry?.header.record).toBeUndefined()
    expect(entry?.header.headlines).toBeUndefined()
  })

  it('lifts the record and the newest headlines for the title screen', async () => {
    const snap = JSON.parse(sampleSnapshot()) as Record<string, unknown>
    snap['standings'] = [
      ['t2', { gamesPlayed: 9, wins: 1, losses: 8, overtimeLosses: 0, points: 2 }],
      ['t1', { gamesPlayed: 10, wins: 6, losses: 3, overtimeLosses: 1, points: 13 }],
    ]
    // newest first, as the career keeps it
    snap['news'] = [
      { headline: 'Sample Club 4, Harbour 2' },
      { headline: 'Feed chatter', channel: 'feed' },
      { headline: 'Weekly digest', digest: true },
      { headline: 'Sample Club 4, Harbour 2' },
      { headline: 'Kowalski out two weeks' },
    ]
    await writeSave('slot-4', JSON.stringify(snap))
    const entry = (await listSaves()).find((e) => e.slot === 'slot-4')
    expect(entry?.header.record).toEqual({ gp: 10, w: 6, l: 3, otl: 1, pts: 13 })
    expect(entry?.header.headlines).toEqual(['Sample Club 4, Harbour 2', 'Kowalski out two weeks'])
  })
})

describe('save list header cache', () => {
  it('reads an unchanged save once, and reads it again after it is written', async () => {
    const { setHeaderReader } = await import('./saves')
    const read: string[] = []
    setHeaderReader(async (path) => { read.push(path); return { teamName: `Read ${read.length}` } })
    const of = async () => (await listSaves()).find((s) => s.slot === 'cache-1')?.header.teamName
    const mine = () => read.filter((p) => p.endsWith('cache-1.json')).length
    await writeSave('cache-1', sampleSnapshot())
    const first = await of()
    expect(await of()).toBe(first)
    expect(mine()).toBe(1)
    await writeSave('cache-1', JSON.stringify({ saveName: 'a different, longer career entirely', pad: 'x'.repeat(5000) }))
    expect(await of()).not.toBe(first)
    expect(mine()).toBe(2)
  })

  it('autosaves that only moved down one are not read again: just the new one is', async () => {
    const { rotateAutosaves } = await import('./saves')
    const read: string[] = []
    setHeaderReader(async (path) => { read.push(path); return extractHeader(JSON.parse(gunzipSync(readFileSync(path)).toString('utf8'))) })
    const names = async () => (await listSaves()).filter((s) => s.slot.startsWith('autosave')).sort((a, b) => a.slot.localeCompare(b.slot)).map((s) => s.header.saveName)
    const save = (n: number) => writeSave('autosave', JSON.stringify({ saveName: `Game ${n}`, pad: 'x'.repeat(n) }))
    for (let n = 1; n <= 3; n++) { await rotateAutosaves(5, 0); await save(n) }
    expect(await names()).toEqual(['Game 3', 'Game 2', 'Game 1'])
    read.length = 0
    await rotateAutosaves(5, 0); await save(4)
    expect(await names()).toEqual(['Game 4', 'Game 3', 'Game 2', 'Game 1'])
    expect(read.filter((p) => p.includes('autosave'))).toHaveLength(1)
  })
})

describe('Steam Cloud friendly save folder', () => {
  it('a write leaves exactly one .json per slot and no temp file behind', async () => {
    const { readdirSync } = await import('node:fs')
    await Promise.all([writeSave('cloud-a', sampleSnapshot()), writeSave('cloud-a', sampleSnapshot()), writeSave('cloud-b', sampleSnapshot())])
    const files = readdirSync(savesDir()).filter((f) => f.startsWith('cloud-'))
    expect(files.sort()).toEqual(['cloud-a.json', 'cloud-b.json'])
    expect(await readSave('cloud-a')).toBe(sampleSnapshot())
  })

  it('of two saves of one slot, the one asked for last is the one on disk', async () => {
    const big = JSON.stringify({ first: 'x'.repeat(4_000_000) }) // slower to pack than the second
    await Promise.all([writeSave('cloud-order', big), writeSave('cloud-order', '{"second":true}')])
    expect(await readSave('cloud-order')).toBe('{"second":true}')
  })

  it('only *.json files in the folder are saves: temp and other files are never listed', async () => {
    writeFileSync(join(savesDir(), 'cloud-c.json.1234-1.tmp'), 'half a save')
    writeFileSync(join(savesDir(), 'notes.txt'), 'x')
    const slots = (await listSaves()).map((s) => s.slot)
    expect(slots.some((s) => s.includes('tmp') || s.includes('notes'))).toBe(false)
  })

  it('a stale temp file from a killed write is cleared, a fresh one is left alone', async () => {
    const { existsSync, utimesSync } = await import('node:fs')
    const stale = join(savesDir(), 'cloud-d.json.99-1.tmp')
    const fresh = join(savesDir(), 'cloud-d.json.99-2.tmp')
    writeFileSync(stale, 'x')
    writeFileSync(fresh, 'x')
    const old = new Date(Date.now() - 2 * 60 * 60 * 1000)
    utimesSync(stale, old, old)
    await listSaves()
    expect(existsSync(stale)).toBe(false)
    expect(existsSync(fresh)).toBe(true)
  })
})

describe('an Ironman save', () => {
  it('is one row in the list, survives its file being damaged, and goes completely when deleted', async () => {
    setHeaderReader(async (path) => extractHeader(JSON.parse(gunzipSync(readFileSync(path)).toString('utf8'))))
    const slot = 'ironman-abc123'
    const at = (n: number): string => JSON.stringify({ saveName: `Day ${n}`, ironman: { id: 'abc123' } })
    await writeSave(slot, at(1))
    await writeSave(slot, at(2))
    const rows = (await listSaves()).filter((r) => r.slot.startsWith('ironman'))
    expect(rows.map((r) => [r.header.saveName, r.header.ironman])).toEqual([['Day 2', true]])
    writeFileSync(join(savesDir(), `${slot}.json`), Buffer.from([0x1f, 0x8b, 1, 2, 3]))
    expect(JSON.parse(await readSave(slot)).saveName).toBe('Day 1')
    await deleteSave(slot)
    await expect(readSave(slot)).rejects.toThrow('not found')
    expect(readdirSync(savesDir()).filter((f) => f.startsWith('ironman'))).toEqual([])
  })
})
