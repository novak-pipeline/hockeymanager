/** The built-in pack behind the mods: the stage for his age, a mod's picture first and whole, and nothing at all without a pack. */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ root: '' }))
vi.mock('electron', () => ({ app: { getPath: () => state.root, isPackaged: false }, shell: {} }))

import { gzipSync } from 'node:zlib'
import { sealHeads } from '../../scripts/release/sealHeads'
import { readFaceIndex, readHead } from './facesArt'
import { getCatalog, readFace, readPortrait } from './mods'

const text = (url: string | null | undefined): string => (url ? Buffer.from(url.split(',')[1]!, 'base64').toString() : '')
const before = process.env.HOCKEY_FACES_ART

beforeAll(() => {
  state.root = mkdtempSync(join(tmpdir(), 'dhm-pack-'))
  const pack = join(state.root, 'pack')
  mkdirSync(join(pack, 'faces'), { recursive: true })
  writeFileSync(join(pack, 'faces.json'), JSON.stringify({ version: 1, faces: { 'dhm-0001': { tone: 1, stages: [20, 28, 36, 55] } } }))
  for (const id of ['dhm-0001', 'dhm-0002']) for (const a of [20, 28, 36, 55]) {
    writeFileSync(join(pack, 'faces', `${id}.a${a}.webp`), `${id} at ${a}`)
    writeFileSync(join(pack, 'faces', `${id}.a${a}.mask.png`), `mask ${a}`)
  }
  mkdirSync(join(pack, 'large'))
  writeFileSync(join(pack, 'large', 'dhm-0001.a28.webp'), 'dhm-0001 at 28, large')
  writeFileSync(join(pack, 'large', 'dhm-0001.a28.mask.webp'), 'large mask')
  mkdirSync(join(pack, 'heads'))
  writeFileSync(join(pack, 'heads', 'dhm-0001.shape.gz'), gzipSync('his shape'))
  writeFileSync(join(pack, 'heads', 'dhm-0001.a28.webp'), 'his skin')
  writeFileSync(join(pack, 'heads', 'dhm-0001.json'), JSON.stringify({ ages: { 28: { skin: [1, 1, 1] } } }))
  const mod = join(state.root, 'mods', 'mine')
  mkdirSync(join(mod, 'faces'), { recursive: true })
  writeFileSync(join(mod, 'mod.json'), JSON.stringify({ manifestVersion: 1, id: 'mine', title: 'Mine', author: 'Fixture', version: '1.0.0', gameVersion: '*', kind: 'facepack' }))
  writeFileSync(join(mod, 'faces', 'dhm-0002.png'), 'my own man')
  process.env.HOCKEY_FACES_ART = pack
  getCatalog(true)
})
afterAll(() => {
  if (before === undefined) delete process.env.HOCKEY_FACES_ART
  else process.env.HOCKEY_FACES_ART = before
  rmSync(state.root, { recursive: true, force: true })
})

describe('the built-in face pack', () => {
  it('shows a man at his age, with the mask of the same picture', async () => {
    for (const [age, stage] of [[18, 20], [27, 28], [40, 36], [61, 55]] as const) {
      const p = await readPortrait('dhm-0001', age)
      expect(p?.url).toMatch(/^data:image\/webp;base64,/)
      expect([text(p?.url), text(p?.mask), p?.staged]).toEqual([`dhm-0001 at ${stage}`, `mask ${stage}`, true])
    }
    expect(text(await readFace('dhm-0001'))).toBe('dhm-0001 at 28')
  })

  it('has a bigger picture for a card, and the small one where there is none', async () => {
    const at = async (id: string, age: number): Promise<string[]> => { const p = await readPortrait(id, age, true); return [text(p?.url), p?.mask ? text(p.mask) : ''] }
    expect(await at('dhm-0001', 27)).toEqual(['dhm-0001 at 28, large', 'large mask'])
    expect(await at('dhm-0001', 40)).toEqual(['dhm-0001 at 36', 'mask 36'])
    expect(await at('dhm-0002', 28)).toEqual(['my own man', ''])
  })

  it('gives men who share a face the same picture, and the 3D view his head at an age the pack has', async () => {
    expect(text((await readPortrait('dhm-0001b', 27))?.url)).toBe('dhm-0001 at 28')
    const h = await readHead('dhm-0001', 28)
    expect([Buffer.from(h!.shape).toString(), Buffer.from(h!.picture).toString(), h!.info]).toEqual(['his shape', 'his skin', { skin: [1, 1, 1] }])
    for (const [id, age] of [['dhm-0001', 36], ['dhm-0002', 28], ['../dhm-0001', 28], ['dhm-0001a', 28]] as const) expect(await readHead(id, age)).toBeNull()
  })

  it('gives him the shape of his age where the pack has one', async () => {
    const heads = join(process.env.HOCKEY_FACES_ART!, 'heads'), at28 = Buffer.from(Uint16Array.of(5, 65535, 40).buffer), at36 = [7, 2, 40], files = ['dhm-0001.a36.webp', 'dhm-0001.a36.shape.gz'].map((f) => join(heads, f)), was = ['dhm-0001.shape.gz', 'dhm-0001.json'].map((f) => [join(heads, f), readFileSync(join(heads, f))] as const)
    writeFileSync(was[0]![0], gzipSync(at28)); writeFileSync(was[1]![0], JSON.stringify({ ages: { 28: { skin: [1, 1, 1] }, 36: { skin: [1, 1, 1] } } }))
    writeFileSync(files[0]!, 'his skin at 36'); writeFileSync(files[1]!, gzipSync(Buffer.from(Uint16Array.of(2, 3, 0).buffer)))
    const shape = async (age: number): Promise<number[]> => [...new Uint16Array(Uint8Array.from((await readHead('dhm-0001', age))!.shape).buffer)]
    expect(await shape(28)).toEqual([5, 65535, 40])
    expect(await shape(36)).toEqual(at36)
    for (const f of files) rmSync(f)
    for (const [f, b] of was) writeFileSync(f, b)
  })

  it('ships a head sealed, one file a man, and opens it only with the key of the build', async () => {
    const pack = process.env.HOCKEY_FACES_ART!, owner = join(state.root, 'owner'), loose = join(pack, 'heads'), sealed = join(owner, 'sealed', 'heads')
    writeFileSync(join(loose, 'dhm-0009.json'), '{}') // (not in the index: he does not ship)
    const key = sealHeads(pack, owner)
    expect(Buffer.from(key, 'base64').length).toBe(32)
    expect(sealHeads(pack, owner)).toBe(key)
    expect(existsSync(join(sealed, 'dhm-0009.head'))).toBe(false)
    const file = readFileSync(join(sealed, 'dhm-0001.head'))
    expect([file.toString('latin1', 0, 5), file.includes('his skin')]).toEqual(['DHMS1', false])
    const shipped = join(state.root, 'shipped')
    cpSync(join(pack, 'faces.json'), join(shipped, 'faces.json'))
    cpSync(sealed, join(shipped, 'heads'), { recursive: true })
    process.env.HOCKEY_FACES_ART = shipped
    try {
      const h = await readHead('dhm-0001', 28, key)
      expect([Buffer.from(h!.shape).toString(), Buffer.from(h!.picture).toString(), h!.info]).toEqual(['his shape', 'his skin', { skin: [1, 1, 1] }])
      expect([await readHead('dhm-0001', 36, key), await readHead('dhm-0001', 28, ''), await readHead('dhm-0001', 28, Buffer.alloc(32).toString('base64'))]).toEqual([null, null, null])
    } finally {
      process.env.HOCKEY_FACES_ART = pack
      rmSync(join(loose, 'dhm-0009.json'))
    }
    expect(sealHeads(join(state.root, 'nowhere'), owner)).toBe('')
  })

  it("lets a mod's picture win, without the pack's mask over it", async () => {
    const p = await readPortrait('dhm-0002', 30)
    expect([text(p?.url), p?.mask, p?.staged]).toEqual(['my own man', null, false])
  })

  it('has an index, and is simply absent when it is not installed', async () => {
    expect(readFaceIndex()).toMatchObject({ faces: { 'dhm-0001': { tone: 1 } } })
    process.env.HOCKEY_FACES_ART = join(state.root, 'nowhere')
    process.env.FACE_LAB = join(state.root, 'nowhere')
    getCatalog(true)
    expect(readFaceIndex()).toBeNull()
    expect(await readPortrait('dhm-0001', 30)).toBeNull()
    delete process.env.FACE_LAB
  })
})
