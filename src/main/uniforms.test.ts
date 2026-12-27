import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { makePreviewPng } from './modPackage'
import { myFolder, readMine, readPicked, readUniforms, saveMine } from './uniforms'

let dir: string
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'uniforms-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))
const PNG = makePreviewPng('kits', 512)
/** A PNG header that claims a size it does not have. */
const claims = (w: number, h: number): Buffer => { const b = Buffer.from(PNG); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b }
const mod = (files: Record<string, string | Buffer>): string => { for (const [f, d] of Object.entries(files)) { mkdirSync(dirname(join(dir, 'm', f)), { recursive: true }); writeFileSync(join(dir, 'm', f), d) } return join(dir, 'm') }
const kits = (uniforms: unknown): string => JSON.stringify({ teams: { 'Ice Town Owls': { uniforms } } })

describe('reading a kits mod', () => {
  it('the example mod reads clean, picture and all', () => {
    const u = readUniforms('examples/mod-examples/lakeland-kits')
    expect(u.notes).toEqual([])
    expect(u.clubs.map((c) => c.club)).toEqual(['lhl-team-1', 'WPT'])
    expect(Object.keys(u.pictures)).toEqual(['sheets/westpoint-third.png'])
  })
  it('each bad picture is named and left out, the rest of the sweater stays', () => {
    const root = mod({
      'kits.json': kits({ home: { base: 'black', sheet: 'a.png', patchImage: 'b.png' }, away: { sheet: 'c.png' }, third: { sheet: 'd.png', patchImage: 'none.png' } }),
      'a.png': 'MZ not a picture', 'b.png': claims(60000, 60000), 'c.png': claims(1024, 512), 'd.png': Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]),
    })
    const u = readUniforms(root)
    expect(u.notes.map((n) => [n.where, n.code])).toEqual([['home.sheet', 'notPng'], ['home.patchImage', 'pixels'], ['away.sheet', 'square'], ['third.sheet', 'tooBig'], ['third.patchImage', 'missing']])
    expect(u.clubs[0]!.set.home).toEqual({ base: 'black' })
    expect(u.pictures).toEqual({})
  })
  it('a picture passed as a patch is still checked as a sheet', () => {
    const u = readUniforms(mod({ 'kits.json': kits({ home: { patchImage: 'p.png' }, away: { sheet: 'p.png' } }), 'p.png': claims(64, 64) }))
    expect(u.notes.map((n) => n.code)).toEqual(['pixels'])
  })
  it('broken, huge and odd files give one plain note and no uniforms', () => {
    for (const [text, code] of [['{ "teams": ', 'json'], ['[]', 'shape'], ['{"teams":[]}', 'shape'], [' '.repeat(9 * 1024 * 1024), 'tooBig']] as const) {
      const u = readUniforms(mod({ 'kits.json': text }))
      expect([u.clubs, u.notes.map((n) => n.code)]).toEqual([[], [code]])
    }
    expect(() => readUniforms(mod({ 'kits.json': '{"teams":{"__proto__":{"uniforms":{"home":{"base":"black"}}},"constructor":{"uniforms":{"home":{"base":"black"}}}}}' }))).not.toThrow()
    expect(({} as Record<string, unknown>)['uniforms']).toBeUndefined()
  })
  it('does not follow a link out of the folder', () => {
    const root = mod({ 'kits.json': kits({ home: { sheet: 'out/secret.png' } }) })
    mkdirSync(join(dir, 'else')); writeFileSync(join(dir, 'else', 'secret.png'), PNG)
    try { symlinkSync(join(dir, 'else'), join(root, 'out'), 'junction') } catch { return }
    expect(readUniforms(root).pictures).toEqual({})
  })
})

describe('the editor\'s own mod', () => {
  const url = `data:image/png;base64,${PNG.toString('base64')}`
  it('saves, reads back, and takes a club off again with its pictures', () => {
    saveMine(dir, 'Ice Town Owls', { home: { base: '#123456', sheet: 'sheets/owls.png' } }, { 'sheets/owls.png': url })
    saveMine(dir, 'Lake Bears', { away: { base: 'black' } })
    const m = readMine(dir)
    expect(m.clubs.map((c) => c.club).sort()).toEqual(['Ice Town Owls', 'Lake Bears'])
    expect(m.notes).toEqual([])
    expect(JSON.parse(readFileSync(join(dir, 'my-uniforms', 'mod.json'), 'utf8')).kind).toBe('kits')
    saveMine(dir, 'Ice Town Owls', null)
    expect(readMine(dir).clubs.map((c) => c.club)).toEqual(['Lake Bears'])
    expect(existsSync(join(dir, 'my-uniforms', 'sheets', 'owls.png'))).toBe(false)
  })
  it('never writes into a folder it did not make', () => {
    mkdirSync(join(dir, 'my-uniforms')); writeFileSync(join(dir, 'my-uniforms', 'kits.json'), 'mine')
    expect(myFolder(dir).id).toBe('my-uniforms-2')
    saveMine(dir, 'Lake Bears', { away: { base: 'black' } })
    expect(readFileSync(join(dir, 'my-uniforms', 'kits.json'), 'utf8')).toBe('mine')
  })
  it('refuses a picture that is none', () => {
    expect(() => saveMine(dir, 'Lake Bears', { home: { sheet: 'x.png' } }, { 'x.png': `data:image/png;base64,${Buffer.from('nope').toString('base64')}` })).toThrow(/notPng/)
    expect(existsSync(join(dir, 'my-uniforms'))).toBe(false)
    writeFileSync(join(dir, 'x.png'), 'nope')
    expect(() => readPicked(join(dir, 'x.png'), 'sheet')).toThrow(/uniform:notPng/)
  })
})
