import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => tmpdir(), getAppPath: () => tmpdir(), isPackaged: false }, ipcMain: { handle: () => {} } }))

it('reads good entries, skips bad ones and survives a broken file', async () => {
  const { readSkinTones } = await import('./mods')
  const dir = mkdtempSync(join(tmpdir(), 'tones-'))
  try {
    for (const m of ['a', 'b', 'c']) mkdirSync(join(dir, m))
    writeFileSync(join(dir, 'a', 'skin-tones.json'), '{"x":6,"y":9,"z":"2"}')
    writeFileSync(join(dir, 'b', 'skin-tones.json'), '{broken')
    expect(readSkinTones([dir, join(dir, 'missing')])).toEqual({ x: 6 })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

it('reads hair and beards in words, leaves out words it does not know, and survives a broken file', async () => {
  const { readLooks } = await import('./mods')
  const dir = mkdtempSync(join(tmpdir(), 'looks-'))
  try {
    for (const m of ['a', 'b']) mkdirSync(join(dir, m))
    writeFileSync(join(dir, 'a', 'looks.json'), '{"x":{"hair":"red","cut":"long","beard":"unknown","read":"red, long, unknown"},"y":{"hair":"green"},"z":7}')
    writeFileSync(join(dir, 'b', 'looks.json'), '{broken')
    expect(readLooks([dir])).toEqual({ x: { hair: 'red', cut: 'long' } })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
