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
