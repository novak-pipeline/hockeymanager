/** A portrait's shirt mask: found beside the face in the same mod, absent for a plain photo pack, never counted as a face. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ root: '' }))
vi.mock('electron', () => ({ app: { getPath: () => state.root }, shell: {} }))

import { makePreviewPng } from './modPackage'
import { getCatalog, readFace, readFaceMask } from './mods'

beforeAll(() => {
  state.root = mkdtempSync(join(tmpdir(), 'dhm-mask-'))
  const faces = join(state.root, 'mods', 'portraits', 'faces')
  mkdirSync(faces, { recursive: true })
  writeFileSync(join(faces, '..', 'mod.json'), JSON.stringify({ manifestVersion: 1, id: 'portraits', title: 'Portraits', author: 'Fixture', version: '1.0.0', gameVersion: '*', kind: 'facepack' }))
  const png = makePreviewPng('facepack', 16)
  for (const f of ['gen-1.png', 'gen-1.mask.png', 'photo-1.png']) writeFileSync(join(faces, f), png)
  getCatalog(true)
})
afterAll(() => { rmSync(state.root, { recursive: true, force: true }) })

describe('portrait masks', () => {
  it('returns the mask beside a generated portrait and nothing for a plain photo', async () => {
    expect(await readFace('gen-1')).toMatch(/^data:image\/png;base64,/)
    expect(await readFaceMask('gen-1')).toMatch(/^data:image\/png;base64,/)
    expect(await readFace('photo-1')).toMatch(/^data:image\/png;base64,/)
    expect(await readFaceMask('photo-1')).toBeNull()
    expect(await readFace('nobody')).toBeNull()
    expect(await readFaceMask('nobody')).toBeNull()
  })

  it('refuses a path instead of an id', async () => {
    await expect(readFaceMask('../gen-1')).rejects.toThrow()
  })

  it('counts faces without their masks', () => {
    expect(getCatalog().find((m) => m.id === 'portraits')!.contents.faces).toBe(2)
  })
})
