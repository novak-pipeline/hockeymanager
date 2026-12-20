import { describe, expect, it } from 'vitest'
import {
  diffSaveMods, orderMods, readSaveMods, resolveMods, satisfies, slugModId, validateManifest,
  type ModManifest, type ResolveInput,
} from './modManifest'

const base = {
  manifestVersion: 1, id: 'lakeland-league', title: 'Lakeland League', author: 'A Modder', version: '1.2.0', gameVersion: '>=0.0.1 <2.0.0', kind: 'database',
}

const mf = (over: Partial<ModManifest> & { id: string }): ModManifest => ({
  manifestVersion: 1, title: over.id, author: 'x', version: '1.0.0', gameVersion: '*', kind: 'facepack', dependencies: [], conflicts: [], loadOrder: 'normal', tags: [], ...over,
})

describe('validateManifest', () => {
  it('accepts a good manifest and fills defaults', () => {
    const r = validateManifest({ ...base, dependencies: ['base-faces@>=1.0.0', { id: 'kits-pack' }], extra: 'ignored' })
    expect(r.ok).toBe(true)
    expect(r.manifest).toMatchObject({ id: 'lakeland-league', loadOrder: 'normal', conflicts: [], tags: [] })
    expect(r.manifest!.dependencies).toEqual([{ id: 'base-faces', version: '>=1.0.0' }, { id: 'kits-pack', version: '*' }])
  })

  it('lists every problem with the field named', () => {
    const r = validateManifest({ manifestVersion: 2, id: 'Bad Id!', title: '', version: '1.0', gameVersion: 'soon', kind: 'cars', loadOrder: 'middle', preview: '../x.png' })
    expect(r.ok).toBe(false)
    const joined = r.errors.join('\n')
    for (const field of ['manifestVersion', 'id:', 'title:', 'author:', 'version:', 'gameVersion:', 'kind:', 'loadOrder:', 'preview:']) expect(joined).toContain(field)
  })

  it('rejects control characters, overlong text and self-dependencies', () => {
    expect(validateManifest({ ...base, title: 'Bad\u0007title' }).errors.join()).toContain('control characters')
    expect(validateManifest({ ...base, title: 'x'.repeat(129) }).errors.join()).toContain('at most 128')
    expect(validateManifest({ ...base, dependencies: ['lakeland-league'] }).errors.join()).toContain('itself')
  })

  it('rejects non-objects', () => {
    for (const v of [null, 3, 'x', []]) expect(validateManifest(v).ok).toBe(false)
  })
})

describe('versions', () => {
  it('checks ranges', () => {
    expect(satisfies('1.4.0', '>=1.0.0 <2.0.0')).toBe(true)
    expect(satisfies('2.0.0', '>=1.0.0 <2.0.0')).toBe(false)
    expect(satisfies('0.0.1', '*')).toBe(true)
    expect(satisfies('1.2.3', '1.2.3')).toBe(true)
    expect(satisfies('1.2.3', 'nonsense')).toBe(false)
  })
  it('slugs ids', () => {
    expect(slugModId('NHL EHM 2026')).toBe('nhl-ehm-2026')
    expect(slugModId('Société Été')).toBe('societe-ete')
    expect(slugModId('x')).toMatch(/^mod-/)
  })
})

describe('load order and resolution', () => {
  it('keeps the saved order and places new mods by hint', () => {
    const mods = [mf({ id: 'bbb' }), mf({ id: 'aaa' }), mf({ id: 'early', loadOrder: 'first' }), mf({ id: 'late', loadOrder: 'last' }), mf({ id: 'ccc' })]
    const ids = orderMods(mods.map((m) => ({ id: m.id, manifest: m })), ['ccc', 'bbb']).map((m) => m.id)
    expect(ids).toEqual(['early', 'ccc', 'bbb', 'aaa', 'late'])
  })

  it('places a new mod after the new mods it depends on', () => {
    const mods = [mf({ id: 'a-faces', dependencies: [{ id: 'z-league', version: '*' }] }), mf({ id: 'z-league', kind: 'database' })]
    expect(orderMods(mods.map((m) => ({ id: m.id, manifest: m })), []).map((m) => m.id)).toEqual(['z-league', 'a-faces'])
  })

  const run = (inputs: ResolveInput[]): Record<string, string> => Object.fromEntries(resolveMods(inputs, '1.0.0').map((r) => [r.id, r.status]))

  it('holds back missing, disabled and too-old dependencies, and cascades', () => {
    const s = run([
      { id: 'base', manifest: mf({ id: 'base', version: '1.0.0' }), enabled: false },
      { id: 'needs-base', manifest: mf({ id: 'needs-base', dependencies: [{ id: 'base', version: '*' }] }), enabled: true },
      { id: 'needs-new', manifest: mf({ id: 'needs-new', dependencies: [{ id: 'other', version: '>=2.0.0' }] }), enabled: true },
      { id: 'other', manifest: mf({ id: 'other', version: '1.5.0' }), enabled: true },
      { id: 'needs-ghost', manifest: mf({ id: 'needs-ghost', dependencies: [{ id: 'ghost', version: '*' }] }), enabled: true },
      { id: 'chain', manifest: mf({ id: 'chain', dependencies: [{ id: 'needs-ghost', version: '*' }] }), enabled: true },
    ])
    expect(s).toEqual({ base: 'disabled', 'needs-base': 'held', 'needs-new': 'held', other: 'active', 'needs-ghost': 'held', chain: 'held' })
  })

  it('holds the later of two conflicting mods; a dependency loading after is only a warning', () => {
    const res = resolveMods([
      { id: 'kits-a', manifest: mf({ id: 'kits-a', kind: 'kits', conflicts: ['kits-b'] }), enabled: true },
      { id: 'kits-b', manifest: mf({ id: 'kits-b', kind: 'kits' }), enabled: true },
      { id: 'uses-c', manifest: mf({ id: 'uses-c', dependencies: [{ id: 'c', version: '*' }] }), enabled: true },
      { id: 'c', manifest: mf({ id: 'c' }), enabled: true },
    ], '1.0.0')
    const by = Object.fromEntries(res.map((r) => [r.id, r]))
    expect(by['kits-a']!.status).toBe('active')
    expect(by['kits-b']!.status).toBe('held')
    expect(by['kits-b']!.problems).toContainEqual({ code: 'conflict', other: 'kits-a' })
    expect(by['uses-c']!.status).toBe('active')
    expect(by['uses-c']!.problems).toContainEqual({ code: 'depLoadsAfter', dep: 'c' })
  })

  it('holds a mod made for another game version or with a broken manifest', () => {
    expect(run([
      { id: 'future', manifest: mf({ id: 'future', gameVersion: '>=3.0.0' }), enabled: true },
      { id: 'broken', enabled: true, problems: [{ code: 'invalid', errors: ['id: bad'] }] },
    ])).toEqual({ future: 'held', broken: 'held' })
  })
})

describe('save mods', () => {
  const db = { id: 'lakeland-league', title: 'Lakeland', version: '1.0.0', kind: 'database' as const }
  const faces = { id: 'lake-faces', title: 'Faces', version: '2.0.0', kind: 'facepack' as const }
  it('reports missing, changed and added mods', () => {
    expect(diffSaveMods([db, faces], [db, faces])).toEqual([])
    expect(diffSaveMods(undefined, [faces])).toEqual([])
    expect(diffSaveMods([db, faces], [{ ...faces, version: '2.1.0' }]).map((d) => d.code)).toEqual(['missing', 'version'])
    expect(diffSaveMods([db], [db, faces, { ...db, id: 'other-db' }]).map((d) => d.code)).toEqual(['added'])
  })
  it('reads a save field defensively', () => {
    expect(readSaveMods('nope')).toBeUndefined()
    expect(readSaveMods([db, { id: '../x', version: '1', kind: 'database' }, null, { ...faces, kind: 'cars' }])).toEqual([db])
  })
})
