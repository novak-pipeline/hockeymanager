import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { isPackaged: true, getPath: () => '' }, ipcMain: { handle: vi.fn() } }))
import { ipcMain } from 'electron'
import { addLineFlag, registerLineFlags } from './lineFlags'

describe('flagged lines', () => {
  it('keeps every flag, tidies the text and ignores an empty one', () => {
    const f = join(mkdtempSync(join(tmpdir(), 'flags-')), 'text-flags.json')
    expect(addLineFlag(f, { text: ' He is\n off. ', screen: 'inbox', note: 'odd' }, '2026-01-01T00:00:00Z')).toBe(1)
    expect(addLineFlag(f, { text: 'Second', screen: 'feed' }, '2026-01-02T00:00:00Z')).toBe(2)
    expect(addLineFlag(f, { text: '  ' }, '2026-01-03T00:00:00Z')).toBe(2)
    expect(JSON.parse(readFileSync(f, 'utf8'))[0]).toEqual({ at: '2026-01-01T00:00:00Z', screen: 'inbox', text: 'He is off.', note: 'odd' })
  })
  it('sets a broken list aside instead of writing over it', () => {
    const d = mkdtempSync(join(tmpdir(), 'flags-')); const f = join(d, 'text-flags.json')
    writeFileSync(f, '{oops')
    expect(addLineFlag(f, { text: 'New' }, '2026-01-01T00:00:00Z')).toBe(1)
    expect(readdirSync(d).some((n) => n.endsWith('.bad'))).toBe(true)
  })
  it('is not there in a packaged game', () => {
    registerLineFlags()
    expect(ipcMain.handle).not.toHaveBeenCalled()
  })
})
