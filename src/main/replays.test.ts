/** Saved replays on disk: their own folder, atomic, ids that can't leave it. */
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

const dataDir = mkdtempSync(join(tmpdir(), 'hm-replays-test-'))
vi.mock('electron', () => ({ app: { getPath: () => dataDir }, dialog: {}, BrowserWindow: {} }))

import { deleteReplay, listReplays, readReplay, renameReplay, replaysDir, writeReplay } from './replays'

const replay = (id: string, savedAt: number): string => JSON.stringify({ v: 1, id, name: 'Goal', savedAt, stream: [{ type: 'frame' }], names: { p1: 'A B' } })

describe('replays on disk', () => {
  it('writes, lists newest first without the stream, renames and deletes', async () => {
    await writeReplay('r-1', replay('r-1', 10))
    await writeReplay('r-2', replay('r-2', 20))
    expect(readdirSync(dataDir)).toEqual(['replays'])
    const l = await listReplays()
    expect(l.map((r) => r['id'])).toEqual(['r-2', 'r-1'])
    expect(l[0]).not.toHaveProperty('stream')
    await renameReplay('r-1', '  The   winner ')
    expect(JSON.parse(await readReplay('r-1'))).toMatchObject({ name: 'The   winner', stream: [{ type: 'frame' }] })
    await expect(renameReplay('r-1', '   ')).rejects.toThrow()
    await deleteReplay('r-2')
    await deleteReplay('r-2')
    expect((await listReplays()).map((r) => r['id'])).toEqual(['r-1'])
    expect(readdirSync(replaysDir()).some((f) => f.endsWith('.tmp'))).toBe(false)
  })

  it('skips a damaged file and refuses a name that is a path', async () => {
    writeFileSync(join(replaysDir(), 'bad.json'), 'nope')
    expect((await listReplays()).map((r) => r['id'])).toEqual(['r-1'])
    for (const id of ['../saves/autosave', 'a/b', '', 'x'.repeat(61)]) await expect(writeReplay(id, replay(id, 1))).rejects.toThrow()
    await expect(writeReplay('r-3', replay('r-4', 1))).rejects.toThrow()
  })
})
