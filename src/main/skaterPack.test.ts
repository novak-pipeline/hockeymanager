import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { RAW_SKATER, SKATER_FILES, keepRawSkaterOut, sealSkater } from '../../scripts/release/sealSkater'
import { openPack, sealPack } from './skaterPack'

const at = vi.hoisted(() => ({ packaged: false, app: '' }))
vi.mock('electron', () => ({ app: { getPath: () => 'C:/nowhere', getAppPath: () => at.app, get isPackaged() { return at.packaged } } }))

let dir = ''
const put = (f: string, b: string | Uint8Array = 'x'): void => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), b) }
beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'skater-')) })
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const files = { 'a.bin': new TextEncoder().encode('MESHMESHMESH'.repeat(50)), 'b.avif': new Uint8Array(randomBytes(300)) }

describe('the sealed skater', () => {
  it('opens to what went in, and nothing of it can be read from outside', () => {
    const key = randomBytes(32), pack = sealPack(files, key), out = openPack(pack, key)
    expect(Object.keys(out)).toEqual(['a.bin', 'b.avif'])
    for (const k of ['a.bin', 'b.avif'] as const) { expect([...out[k]!]).toEqual([...files[k]]); expect(out[k]!.byteOffset).toBe(0) }
    for (const word of ['MESH', 'a.bin', 'avif']) expect(pack.includes(word)).toBe(false)
  })

  it('refuses a wrong key, a changed byte and a file that is not one', () => {
    const key = randomBytes(32), pack = sealPack(files, key)
    expect(() => openPack(pack, randomBytes(32))).toThrow()
    pack[pack.length - 1]! ^= 1
    expect(() => openPack(pack, key)).toThrow()
    expect(() => openPack(files['a.bin'], key)).toThrow('not a sealed skater')
  })

  it('is made by a build when his files are there; without them there is no key and today\'s man plays', async () => {
    const { readSkater, skaterPackPath } = await import('./skaterArt')
    at.app = dir
    const owner = join(dir, 'src/render3d/assets/owner')
    expect(sealSkater(owner)).toBe('')
    expect(await readSkater('')).toBeNull()
    for (const f of SKATER_FILES) put(`src/render3d/assets/owner/${f}`, `inside ${f}`)
    const key = sealSkater(owner)
    expect(Buffer.from(key, 'base64').length).toBe(32)
    expect(sealSkater(owner)).toBe(key) // (nothing newer: the same pack)
    const got = await readSkater(key)
    expect(Object.keys(got!)).toEqual(SKATER_FILES)
    expect(Buffer.from(got![SKATER_FILES[0]!]!).toString()).toBe(`inside ${SKATER_FILES[0]}`)
    const pak = skaterPackPath()
    at.app = join(dir, 'out', 'main') // (a tool that starts out/main/index.js finds the same file)
    expect(skaterPackPath()).toBe(pak)
    writeFileSync(pak, 'damaged')
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await readSkater(key)).toBeNull()
  })

  it('an installed game looks for him in its resources', async () => {
    const { skaterPackPath } = await import('./skaterArt')
    Object.defineProperty(process, 'resourcesPath', { value: 'C:/game/resources', configurable: true })
    at.packaged = true
    expect(skaterPackPath()).toBe(join('C:/game/resources', 'art/skater/skater.pak'))
    at.packaged = false
    expect(readFileSync('electron-builder.yml', 'utf8')).toMatch(/owner\/sealed\s+to: art\/skater\s+filter: \[skater\.pak\]/)
  })

  it('a build reads his loose files as missing, and leaves the other models alone', () => {
    const { load, apply } = keepRawSkaterOut()
    expect(apply).toBe('build')
    for (const f of [...SKATER_FILES, 'cgt_skater.bin', 'cgt_face_d.png', 'new_gear_n.png']) { expect(RAW_SKATER.test(`./assets/owner/${f}`), f).toBe(true); expect(load(`K:/x/owner/${f}?url`)).toBe('export default null') }
    for (const f of ['skater.glb', 'goalie_clothes_d.jpg', 'skater_dress.bin', 'owner_layout.json']) expect(load(`K:/x/owner/${f}?url`), f).toBeNull()
  })
})

describe('the package check', () => {
  const run = (): string => { const r = spawnSync(process.execPath, ['scripts/release/check-package.mjs', join(dir, 'res')], { encoding: 'utf8' }); return `${r.status} ${r.stdout}${r.stderr}` }
  it('passes with the sealed skater, and fails when he is loose, unsealed or missing', () => {
    for (const f of ['app/THIRD-PARTY-NOTICES.txt', 'app/out/renderer/index.html', 'app/out/renderer/assets/skater_clothes_d-abc.jpg', 'app/node_modules/electron-updater/package.json', 'app/assets/scenes/fe-ice.png', 'art/office/office.glb', 'art/office/lm_day_SHELL.webp', 'art/office/lm_evening_SHELL.webp', 'art/office/office_items.glb', 'art/arena/crowd_mask.png', 'art/sfx/manifest.json']) put(`res/${f}`)
    expect(run()).toMatch(/^1[^]*missing: the new skater/)
    put('res/art/skater/skater.pak', sealPack(files, randomBytes(32)))
    expect(run()).toMatch(/^0/)
    const mesh = Buffer.concat([Buffer.from([9, 0, 0, 0]), Buffer.from('{"whole": 1, "count": 3'), Buffer.alloc(1.1e6)])
    for (const [f, b] of [['app/out/renderer/assets/whole_skater-Bx1.bin', 'x'], ['app/out/renderer/assets/whole_gear_d-Bx1.avif', 'x'], ['app/out/renderer/assets/cgt_face_d-q.png', 'x'], ['art/skater/GODOT RIG.glb', 'x'], ['art/skater/skater.key', 'x'], ['app/out/renderer/assets/body-1.bin', mesh]] as const) {
      put(`res/${f}`, b)
      expect(run(), f).toMatch(/^1[^]*the bought skater/)
      rmSync(join(dir, 'res', f))
    }
    const face = (f: string, b: string | Uint8Array = 'x'): void => put(`res/art/faces/${f}`, b)
    face('faces.json', '{"faces":{"dhm-0001":{"stages":[28]}}}'); face('faces/dhm-0001.a28.webp'); face('faces/dhm-0001.a28.mask.png'); face('large/dhm-0001.a28.webp'); face('large/dhm-0001.a28.mask.webp'); face('heads/dhm-0001.head', sealPack(files, randomBytes(32)))
    expect(run()).toMatch(/^0[^]*1 with a 3D head/)
    face('heads/dhm-0001.head', 'open')
    expect(run()).toMatch(/^1[^]*not sealed: 1 heads/)
    rmSync(join(dir, 'res/art/faces/heads/dhm-0001.head')); face('heads/dhm-0001.shape.gz')
    expect(run()).toMatch(/^1[^]*should not ship: 1/)
    rmSync(join(dir, 'res/art/faces'), { recursive: true })
    put('res/art/skater/skater.pak', 'PK zip')
    expect(run()).toMatch(/^1[^]*not sealed/)
  })
})
