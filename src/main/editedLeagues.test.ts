/**
 * Where edited leagues live, and what an imported file has to survive. Everything runs in a temp folder.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { generateFictionalWorld } from '../data/fictionalWorld'
import { databaseFromLeague } from '../data/leagueDatabase'
import { RosterEdit } from '../data/rosterEdit'
import { validateModDatabase, type ModDatabase } from '../data/modSchema'
import { deleteEdited, EDITOR_FILE, listEdited, readDatabaseFile, readMarker, saveEdited, writeDatabaseFile } from './editedLeagues'
import { LocalFolderSource, buildCatalog } from './modCatalog'

const root = mkdtempSync(join(tmpdir(), 'edited-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))
const mods = join(root, 'mods')
const DB = validateModDatabase(databaseFromLeague(generateFictionalWorld({ seed: 12 }), 12))
const base = { kind: 'fictional', seed: 12 }

describe('saving', () => {
  it('save, list, load, save over, delete', () => {
    const e = new RosterEdit(DB)
    e.setMan(e.roster('b0.0.0')[0]!.id, (p) => ({ ...p, name: 'Arvo Test' }))
    const a = saveEdited(mods, [], { title: 'Max: my league', base, db: e.toDatabase('Max: my league') }, new Date('2026-12-01'))
    expect(a.id).toBe('edited-max-my-league')
    const b = saveEdited(mods, [], { title: 'Max: my league', base, db: DB }, new Date('2026-12-02'))
    expect(b.id).toBe('edited-max-my-league-2')
    expect(listEdited(mods)).toEqual([b, a])
    const file = JSON.parse(readFileSync(join(mods, a.id, 'database.json'), 'utf8')) as ModDatabase
    expect(file.conferences[0]!.divisions[0]!.teams[0]!.players[0]!.name).toBe('Arvo Test')
    saveEdited(mods, [], { id: a.id, title: 'Renamed', base, db: DB }, new Date('2026-12-03'))
    expect(listEdited(mods).map((l) => l.title)).toEqual(['Renamed', 'Max: my league (2)'])
    // It is a mod like any other: the catalog reads and runs it.
    const cat = buildCatalog([new LocalFolderSource([mods])], { version: 1, disabled: [], order: [] }, '1.0.0')
    expect(cat.map((m) => [m.id, m.status, m.contents.teamCount])).toContainEqual([a.id, 'active', 32])
    deleteEdited(mods, b.id)
    expect(existsSync(join(mods, b.id))).toBe(false)
  })

  it('only its own folders: an installed mod, a path and an unmarked folder are all refused', () => {
    mkdirSync(join(mods, 'edited-by-hand'), { recursive: true })
    writeFileSync(join(mods, 'edited-by-hand', 'database.json'), 'mine')
    for (const id of ['edited-by-hand', 'nhl-ehm', '../edited-x', 'edited-..', 'edited-../../x', 5, null]) {
      expect(() => deleteEdited(mods, id)).toThrow(/roster editor/)
      expect(() => saveEdited(mods, [], { id, title: 'x', base, db: DB })).toThrow(/roster editor/)
    }
    expect(readFileSync(join(mods, 'edited-by-hand', 'database.json'), 'utf8')).toBe('mine')
    // A new league never lands on a folder or id that exists.
    expect(saveEdited(mods, ['edited-taken'], { title: 'Taken', base, db: DB }).id).toBe('edited-taken-2')
    expect(saveEdited(mods, [], { title: 'By hand', base, db: DB }).id).toBe('edited-by-hand-2')
    expect(readMarker(join(mods, 'edited-by-hand'))).toBeNull()
    expect(existsSync(join(mods, 'edited-taken-2', EDITOR_FILE))).toBe(true)
  })

  it('needs a name and a league', () => {
    expect(() => saveEdited(mods, [], { title: '  ', base, db: DB })).toThrow(/name/)
    for (const db of [null, 'x', {}, { formatVersion: 2, conferences: [] }]) expect(() => saveEdited(mods, [], { title: 'x', base, db })).toThrow(/no league/)
  })
})

describe('files', () => {
  const file = (name: string, text: string): string => { const p = join(root, name); writeFileSync(p, text); return p }

  it('export and import give the same league', () => {
    const p = join(root, 'out.json')
    writeDatabaseFile(p, DB)
    expect(readDatabaseFile(p)).toEqual(JSON.parse(JSON.stringify(DB)))
  })

  it('refuses what is not a league, and says why', () => {
    expect(() => readDatabaseFile(file('a.json', 'not json'))).toThrow(/not a league database/)
    expect(() => readDatabaseFile(file('b.json', '[1,2]'))).toThrow(/no conferences/)
    expect(() => readDatabaseFile(file('c.json', '{"hello":1}'))).toThrow(/no conferences/)
    expect(() => readDatabaseFile(file('d.json', '{"conferences":'.repeat(40) + '1' + '}'.repeat(40)))).toThrow(/not a league database/)
    const broken = (change: (d: ModDatabase) => void): string => {
      const d = JSON.parse(JSON.stringify(DB)) as ModDatabase
      change(d)
      return file('e.json', JSON.stringify(d))
    }
    const club = (d: ModDatabase) => d.conferences[0]!.divisions[0]!.teams[0]!
    expect(() => readDatabaseFile(broken((d) => { club(d).players.length = 5 }))).toThrow(/broken: .*skaters/)
    expect(() => readDatabaseFile(broken((d) => { club(d).primary = 'url(x)' }))).toThrow(/broken: .*#RRGGBB/)
    expect(() => readDatabaseFile(broken((d) => { club(d).players[0]!.jerseyNumber = 'x' as never }))).toThrow(/broken: .*jerseyNumber/)
    expect(() => readDatabaseFile(broken((d) => { club(d).players[0]!.name = 'x'.repeat(5000) }))).toThrow(/far too long/)
    expect(() => readDatabaseFile(broken((d) => { d.generated = { seed: 'x' as never } }))).toThrow(/seed/)
  })

  it('a broken league is not exported', () => {
    const p = join(root, 'never.json')
    expect(() => writeDatabaseFile(p, { ...DB, conferences: [] })).toThrow()
    expect(existsSync(p)).toBe(false)
  })
})
