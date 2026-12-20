/**
 * Mods are data only (docs/WORKSHOP.md §Safety): no code runs from a mod, paths stay inside the mod folder (no ../ escapes, no links out), files are capped and sniffed, and JSON is parsed defensively. Fictional fixtures in a temp folder.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { isSafeRelativePath, parseJsonSafe } from '../domain/modManifest'
import { EMPTY_STATE, LocalFolderSource, buildCatalog, readModFolder } from './modCatalog'
import { imageInfo, isCleanText, resolveInside, walkMod } from './modFiles'
import { makePreviewPng } from './modPackage'

let root: string
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'dhm-safe-')) })
afterEach(() => { rmSync(root, { recursive: true, force: true }) })

const PNG = makePreviewPng('facepack', 16)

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

const catalog = () => buildCatalog([new LocalFolderSource([join(root, 'mods')])], EMPTY_STATE, '1.0.0')

describe('safety', () => {
  it('flags programs and scripts in an installed mod and never runs them', () => {
    const sentinel = join(root, 'ran.txt')
    const dir = mod('sneaky', {
      'mod.json': manifest('sneaky'), 'faces/x.png': PNG,
      'install.js': `require('fs').writeFileSync(${JSON.stringify(sentinel)}, 'ran')`,
      'faces/setup.exe': Buffer.from('MZ'), 'tools/run.bat': 'echo hi',
    })
    const cat = catalog()
    const m = cat.find((x) => x.id === 'sneaky')!
    expect(m.problems).toContainEqual({ code: 'unsafeFiles', files: expect.arrayContaining(['install.js', 'faces/setup.exe', 'tools/run.bat']) })
    // Flagged, still loads (the game only reads its data files).
    expect(m.status).toBe('active')
    expect(m.contents.faces).toBe(1)
    expect(existsSync(sentinel)).toBe(false)
    expect(readdirSync(dir)).toContain('install.js')
  })

  it('the mod code never loads modules, evaluates text or starts processes', () => {
    for (const f of ['modCatalog.ts', 'modFiles.ts', 'modPackage.ts', 'mods.ts', '../domain/modManifest.ts']) {
      const src = readFileSync(join(fileURLToPath(new URL('.', import.meta.url)), f), 'utf8')
      expect(src, f).not.toMatch(/\brequire\s*\(|\bimport\s*\(|\beval\s*\(|new Function|child_process|node:vm|from 'vm'|\.execFile|\bspawn\(/)
    }
  })

  it('refuses paths that leave the mod folder, including through a link', () => {
    const dir = mod('paths', { 'faces/a.png': PNG })
    mkdirSync(join(root, 'outside'))
    writeFileSync(join(root, 'outside', 'secret.json'), '{}')
    expect(resolveInside(dir, 'faces/a.png')).toBe(join(dir, 'faces', 'a.png'))
    expect(resolveInside(dir, '../outside/secret.json')).toBeNull()
    expect(resolveInside(dir, 'faces/../../outside/secret.json')).toBeNull()
    expect(resolveInside(dir, join(root, 'outside', 'secret.json'))).toBeNull()
    symlinkSync(join(root, 'outside'), join(dir, 'escape'), 'junction')
    expect(resolveInside(dir, 'escape/secret.json')).toBeNull()
    expect(walkMod(dir).files.find((f) => f.rel === 'escape')).toMatchObject({ link: true })
  })

  it('a manifest preview cannot point outside the folder', () => {
    mod('peek', { 'mod.json': manifest('peek', { preview: '../../secret.png' }), 'faces/x.png': PNG })
    const m = catalog().find((x) => x.folder.folderName === 'peek')!
    expect(m.status).toBe('held')
    expect(JSON.stringify(m.problems)).toContain('preview')
  })

  it('an oversize manifest or database is not parsed', () => {
    mod('huge', { 'mod.json': manifest('huge', { description: 'x'.repeat(70 * 1024) }), 'faces/x.png': PNG })
    const m = readModFolder({ folderName: 'huge', path: join(root, 'mods', 'huge'), origin: 'local' })
    expect(m.problems[0]).toMatchObject({ code: 'invalid' })
  })

  it('sniffs content, not names', () => {
    expect(imageInfo(PNG)).toEqual({ format: 'png', width: 16, height: 16 })
    expect(imageInfo(Buffer.from('MZ\x90\x00 this is a program'))).toBeNull()
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x20, 0x00, 0x40, 0x03, 0, 0, 0, 0, 0, 0])
    expect(imageInfo(jpeg)).toEqual({ format: 'jpeg', width: 64, height: 32 })
    expect(isCleanText(Buffer.from('plain words ü'))).toBe(true)
    expect(isCleanText(Buffer.from([0x41, 0x00, 0x42]))).toBe(false)
    expect(isCleanText(Buffer.from([0xc3, 0x28]))).toBe(false)
  })
})

describe('safety: paths', () => {
  it('confines paths to the mod folder', () => {
    for (const ok of ['preview.png', 'faces/a.b_c.png', 'logos/sub/x.png']) expect(isSafeRelativePath(ok)).toBe(true)
    for (const bad of ['../secret.json', 'faces/../../x', '/etc/passwd', 'C:\\Windows\\x', 'C:x', '..\\..\\x', 'faces\\..\\..\\x', '', '.', 'a//b',
      'con.png', 'faces/NUL', 'file.json:stream', 'a\0b', '~/x', 'trailing.', 'a/b/c/d/e/f/g/h/i.png']) {
      expect(isSafeRelativePath(bad), bad).toBe(false)
    }
  })
})

describe('safety: JSON', () => {
  it('caps size before parsing', () => {
    const r = parseJsonSafe(JSON.stringify({ a: 'x'.repeat(2000) }), { maxBytes: 1000 })
    expect(r.ok).toBe(false)
  })
  it('caps depth without blowing the stack', () => {
    const deep = '['.repeat(5000) + ']'.repeat(5000)
    const r = parseJsonSafe(deep, { maxBytes: 1e6, maxDepth: 64 })
    expect(r).toMatchObject({ ok: false })
  })
  it('drops prototype-poisoning keys and tolerates a BOM', () => {
    const r = parseJsonSafe('\uFEFF{"__proto__":{"polluted":1},"constructor":{"x":1},"ok":true}', { maxBytes: 1e4 })
    expect(r.ok).toBe(true)
    const v = (r as { value: Record<string, unknown> }).value
    expect(Object.keys(v)).toEqual(['ok'])
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined()
  })
  it('never throws on garbage', () => {
    for (const s of ['', '{', 'undefined', '\u0000', '{"a":}']) expect(parseJsonSafe(s, { maxBytes: 100 }).ok).toBe(false)
  })
})
