/**
 * "Prepare for upload" on fictional fixture mods: what is kept, what is stripped and why, the manifest and preview it writes, and that the source folder is left alone.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { validateModDatabase } from '../data/modSchema'
import { imageInfo } from './modFiles'
import { makePreviewPng, prepareMod } from './modPackage'

let root: string
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'dhm-prep-')) })
afterEach(() => { rmSync(root, { recursive: true, force: true }) })

const PNG = makePreviewPng('facepack', 32)

function folder(name: string, files: Record<string, string | Buffer>): string {
  const dir = join(root, name)
  mkdirSync(dir, { recursive: true })
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(join(dir, rel, '..'), { recursive: true })
    writeFileSync(join(dir, rel), body)
  }
  return dir
}

/** A loadable fictional league: 4 clubs, 20 skaters + 2 goalies each. */
function fictionalDb(): string {
  const team = (t: number) => ({
    externalId: `lk-${t}`, city: `Town ${t}`, nickname: `Herons ${t}`, abbreviation: `LK${t}`, primary: '#204080', secondary: '#E0E0E0',
    players: [
      ...Array.from({ length: 20 }, (_, i) => ({ externalId: `lk-${t}-${i}`, name: `Skater ${t}-${i}`, age: 25, position: (['C', 'W', 'W', 'D'] as const)[i % 4], handedness: 'L', overall: 60 })),
      ...[0, 1].map((g) => ({ externalId: `lk-${t}-g${g}`, name: `Keeper ${t}-${g}`, age: 28, position: 'G', handedness: 'L', overall: 65 })),
    ],
  })
  return JSON.stringify({ formatVersion: 1, meta: { name: 'Lakeland Test League', author: 'Fixture' }, conferences: [
    { name: 'North', divisions: [{ name: 'A', teams: [team(1), team(2)] }] },
    { name: 'South', divisions: [{ name: 'B', teams: [team(3), team(4)] }] },
  ] })
}

const opts = { gameVersion: '1.0.0', validateDatabase: (d: unknown) => { validateModDatabase(d) } }

describe('prepare for upload', () => {
  it('strips what a mod may not carry and keeps the data', () => {
    const src = folder('messy-mod', {
      'database.json': fictionalDb(),
      'faces/lk-1-0.png': PNG,
      'faces/wide.png': makePreviewPng('facepack', 32).subarray(0), // square, fine
      'faces/fake.png': Buffer.from('MZ not an image'),
      'faces/real-jpeg-named.png': Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x10, 0x00, 0x10, 0x03, 0, 0, 0, 0, 0, 0]),
      'logos/big.png': Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]),
      'run.exe': Buffer.from('MZ'),
      'scripts/hack.js': 'process.exit(1)',
      'notes.docx': 'binary-ish',
      'database.pre-hall.bak.json': '{}',
      '.DS_Store': 'x',
      'broken.json': '{ nope',
      'readme.txt': 'Fictional league for testing.',
      'bad.txt': Buffer.from([0x41, 0x00]),
    })
    mkdirSync(join(root, 'outside'))
    symlinkSync(join(root, 'outside'), join(src, 'link'), 'junction')
    const before = readdirSync(src).sort()
    const out = join(root, 'upload')
    const r = prepareMod(src, out, opts)

    expect(r.ok).toBe(true)
    const reasons = Object.fromEntries(r.stripped.map((s) => [s.path, s.reason]))
    expect(reasons).toMatchObject({
      'run.exe': 'executable', 'scripts/hack.js': 'executable', 'notes.docx': 'notAllowed', 'database.pre-hall.bak.json': 'junk', '.DS_Store': 'junk',
      'broken.json': 'badJson', 'faces/fake.png': 'badContent', 'faces/real-jpeg-named.png': 'badContent', 'logos/big.png': 'tooBig', 'bad.txt': 'badContent', link: 'link',
    })
    const content = join(out, 'content')
    expect(readdirSync(content).sort()).toEqual(['database.json', 'faces', 'mod.json', 'preview.png', 'readme.txt'])
    expect(readdirSync(join(content, 'faces')).sort()).toEqual(['lk-1-0.png', 'wide.png'])
    // The manifest was made from the folder, and says so.
    const mf = JSON.parse(readFileSync(join(content, 'mod.json'), 'utf8'))
    expect(mf).toMatchObject({ manifestVersion: 1, id: 'messy-mod', title: 'Lakeland Test League', author: 'Fixture', kind: 'database', gameVersion: '>=1.0.0', preview: 'preview.png' })
    expect(r.checks.map((c) => c.code)).toEqual(expect.arrayContaining(['manifestWritten', 'databaseOk', 'filesKept', 'stripped', 'previewMade', 'rights']))
    expect(imageInfo(readFileSync(join(out, 'preview.png')))).toEqual({ format: 'png', width: 512, height: 512 })
    expect(readFileSync(join(out, 'checklist.txt'), 'utf8')).toContain('run.exe: a program or script')
    // Source untouched (no mod.json written without the flag).
    expect(readdirSync(src).sort()).toEqual(before)
  })

  it('fails a database that does not load, and writes nothing', () => {
    const src = folder('bad-db', { 'mod.json': JSON.stringify({ manifestVersion: 1, id: 'bad-db', title: 'Bad', author: 'Me', version: '1.0.0', gameVersion: '*', kind: 'database', description: 'x' }), 'database.json': '{"formatVersion":1,"meta":{"name":"x"},"conferences":[]}' })
    const out = join(root, 'out')
    const r = prepareMod(src, out, opts)
    expect(r.ok).toBe(false)
    expect(r.checks.find((c) => c.code === 'databaseInvalid')).toBeTruthy()
    expect(existsSync(join(out, 'content'))).toBe(false)
  })

  it('fails an invalid manifest with every problem listed', () => {
    const src = folder('bad-mf', { 'mod.json': '{"manifestVersion":1,"id":"x","kind":"cars"}', 'faces/a.png': PNG })
    const r = prepareMod(src, join(root, 'o'), opts)
    expect(r.ok).toBe(false)
    const text = r.checks.find((c) => c.code === 'manifestInvalid')!.text
    for (const f of ['id:', 'title:', 'author:', 'version:', 'kind:']) expect(text).toContain(f)
  })

  it('keeps a good preview and the manifest as written; can save a made-up manifest into the source', () => {
    const src = folder('faces-only', { 'faces/a.png': PNG, 'shot.png': PNG })
    const r = prepareMod(src, join(root, 'o1'), { ...opts, manifestDefaults: { title: 'Lake Faces', author: 'Tester' }, writeManifestInPlace: true })
    expect(r.ok).toBe(true)
    expect(r.manifest).toMatchObject({ id: 'faces-only', kind: 'facepack', title: 'Lake Faces', author: 'Tester' })
    expect(JSON.parse(readFileSync(join(src, 'mod.json'), 'utf8')).title).toBe('Lake Faces')
    // Second run reads the saved manifest; a preview that points at a real image is kept.
    writeFileSync(join(src, 'mod.json'), JSON.stringify({ ...JSON.parse(readFileSync(join(src, 'mod.json'), 'utf8')), preview: 'shot.png', description: 'Faces.' }))
    const r2 = prepareMod(src, join(root, 'o1'), opts)
    expect(r2.checks.map((c) => c.code)).toEqual(expect.arrayContaining(['manifestOk', 'previewOk']))
  })

  it('never clears a folder it did not make, nor writes inside the mod', () => {
    const src = folder('m', { 'faces/a.png': PNG })
    const theirs = folder('theirs', { 'important.doc': 'keep me' })
    expect(prepareMod(src, theirs, opts).checks[0]!.code).toBe('outNotOurs')
    expect(existsSync(join(theirs, 'important.doc'))).toBe(true)
    expect(prepareMod(src, join(src, 'upload'), opts).checks[0]!.code).toBe('outInside')
    expect(prepareMod(join(root, 'nope'), join(root, 'x'), opts).checks[0]!.code).toBe('noFolder')
  })
})
