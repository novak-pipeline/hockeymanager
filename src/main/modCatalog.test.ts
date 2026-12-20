/**
 * The mod catalog and its safety rules (docs/WORKSHOP.md §Safety), on fictional fixture mods in a temp folder.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LocalFolderSource, WorkshopSource, activeMods, applyKits, buildCatalog, readKits, readModState, writeModState, EMPTY_STATE } from './modCatalog'

let root: string
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'dhm-mods-')) })
afterEach(() => { rmSync(root, { recursive: true, force: true }) })

/** A real 16×16 PNG. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAEElEQVR4nGNgGAWjYBTAAAADEAABPywr7AAAAABJRU5ErkJggg==', 'base64')

function mod(name: string, files: Record<string, string | Buffer>): string {
  const dir = join(root, 'mods', name)
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(join(dir, rel, '..'), { recursive: true })
    writeFileSync(join(dir, rel), body)
  }
  return dir
}

const manifest = (id: string, over: Record<string, unknown> = {}): string =>
  JSON.stringify({ manifestVersion: 1, id, title: `Title ${id}`, author: 'Fixture', version: '1.0.0', gameVersion: '*', kind: 'facepack', ...over })

const db = (name = 'Fixture League'): string => JSON.stringify({
  formatVersion: 1, meta: { name, author: 'Fixture', season: '1987-88' },
  conferences: [{ name: 'East', divisions: [{ name: 'A', teams: [
    { externalId: 'fx-1', city: 'Northport', nickname: 'Gulls', abbreviation: 'NPG', primary: '#111111', secondary: '#222222', players: [], affiliate: { externalId: 'fx-1a', primary: '#333333', secondary: '#444444' } },
    { externalId: 'fx-2', city: 'Southgate', nickname: 'Owls', abbreviation: 'SGO', primary: '#555555', secondary: '#666666', players: [] },
  ] }] }],
})

const catalog = (state = EMPTY_STATE) => buildCatalog([new LocalFolderSource([join(root, 'mods')]), new WorkshopSource()], state, '1.0.0')

describe('catalog', () => {
  it('reads manifests, makes one up for an old folder, and counts what is inside', () => {
    mod('faces-pack', { 'mod.json': manifest('faces-pack'), 'faces/a_b_1_1_1990.png': PNG, 'faces/c.png': PNG })
    mod('nhl-old', { 'database.json': db('Old Roster'), 'logos/X.png': PNG, 'skin-tones.json': '{"a":1}' })
    const cat = catalog()
    const faces = cat.find((m) => m.id === 'faces-pack')!
    expect(faces).toMatchObject({ legacy: false, status: 'active', contents: { faces: 2 } })
    const old = cat.find((m) => m.id === 'nhl-old')!
    expect(old).toMatchObject({ legacy: true, status: 'active', manifest: { kind: 'database', title: 'Old Roster', season: '1987-88' }, contents: { teamCount: 2, logos: 1, skinTones: true } })
  })

  it('applies disable and load order from the saved state, and the Workshop source stays empty until switched on', () => {
    mod('aaa', { 'mod.json': manifest('aaa'), 'faces/x.png': PNG })
    mod('bbb', { 'mod.json': manifest('bbb'), 'faces/x.png': PNG })
    const cat = catalog({ version: 1, disabled: ['aaa'], order: ['bbb', 'aaa'] })
    expect(cat.map((m) => [m.id, m.status])).toEqual([['bbb', 'active'], ['aaa', 'disabled']])
    expect(new WorkshopSource(() => [{ itemId: '123', folder: root }]).folders()).toEqual([])
  })

  it('lists a broken manifest plainly and holds the mod back', () => {
    mod('broken', { 'mod.json': '{"manifestVersion":1,"id":"Bad!"', 'faces/x.png': PNG })
    mod('wrong', { 'mod.json': manifest('wrong', { kind: 'cars' }), 'faces/x.png': PNG })
    const cat = catalog()
    for (const m of cat) {
      expect(m.status).toBe('held')
      expect(m.problems[0]!.code).toBe('invalid')
    }
  })

  it('holds back the second copy of the same id', () => {
    mod('one', { 'mod.json': manifest('same-id'), 'faces/x.png': PNG })
    mod('two', { 'mod.json': manifest('same-id'), 'faces/x.png': PNG })
    const cat = catalog()
    expect(activeMods(cat)).toHaveLength(1)
    expect(cat.find((m) => m.status === 'held')!.problems).toContainEqual({ code: 'duplicate', otherSource: 'local' })
  })

  it('survives a garbage state file', () => {
    const p = join(root, 'state.json')
    writeFileSync(p, '{"disabled":"all","order":[1,"ok-id","../x"]}')
    expect(readModState(p)).toEqual({ version: 1, disabled: [], order: ['ok-id'] })
    writeFileSync(p, 'not json')
    expect(readModState(p)).toEqual(EMPTY_STATE)
    writeModState(p, { version: 1, disabled: ['a-b'], order: ['a-b'] })
    expect(readModState(p).disabled).toEqual(['a-b'])
  })
})

describe('kits', () => {
  it('reads kits.json defensively and applies later mods last', () => {
    const k1 = mod('kits1', { 'kits.json': JSON.stringify({ teams: { 'fx-1': { primary: '#AA0000', secondary: 'red', logoId: '../evil' }, SGO: { secondary: '#00BB00' }, __proto__: { primary: '#FFFFFF' } } }) })
    const k2 = mod('kits2', { 'kits.json': JSON.stringify({ teams: { 'fx-1': { primary: '#0000CC' }, 'fx-1a': { primary: '#123456' } } }) })
    const sets = [readKits(k1), readKits(k2)]
    expect(sets[0]).toEqual({ 'fx-1': { primary: '#AA0000' }, SGO: { secondary: '#00BB00' } })
    const out = applyKits(JSON.parse(db()), sets) as { conferences: Array<{ divisions: Array<{ teams: Array<Record<string, unknown>> }> }> }
    const [a, b] = out.conferences[0]!.divisions[0]!.teams
    expect(a).toMatchObject({ primary: '#0000CC', secondary: '#222222', affiliate: { primary: '#123456' } })
    expect(b).toMatchObject({ secondary: '#00BB00' })
    expect(readKits(join(root, 'nowhere'))).toEqual({})
  })
})

describe('the example mods (examples/mod-examples)', () => {
  it('both load, the kits mod depends on the league and recolours two clubs', async () => {
    const { validateModDatabase } = await import('../data/modSchema')
    const dir = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', 'examples', 'mod-examples')
    const cat = buildCatalog([new LocalFolderSource([dir])], EMPTY_STATE, '0.0.1')
    expect(cat.map((m) => [m.id, m.status, m.legacy])).toEqual([['lakeland-league', 'active', false], ['lakeland-kits', 'active', false]])
    const league = cat[0]!
    const raw = JSON.parse(readFileSync(join(league.folder.path, 'database.json'), 'utf8'))
    const db = applyKits(raw, [readKits(cat[1]!.folder.path)]) as { conferences: Array<{ divisions: Array<{ teams: Array<{ abbreviation: string; primary: string }> }> }> }
    expect(() => validateModDatabase(db)).not.toThrow()
    const teams = db.conferences.flatMap((c) => c.divisions.flatMap((d) => d.teams))
    expect(teams.find((t) => t.abbreviation === 'NGL')!.primary).toBe('#111111')
    expect(teams.find((t) => t.abbreviation === 'WPT')!.primary).toBe('#007A78')
    // Switch the league off and the kits mod is held back, saying why.
    const off = buildCatalog([new LocalFolderSource([dir])], { version: 1, disabled: ['lakeland-league'], order: [] }, '0.0.1')
    expect(off[1]!.problems).toContainEqual({ code: 'depDisabled', dep: 'lakeland-league' })
  })
})
