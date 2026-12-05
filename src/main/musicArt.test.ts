import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => 'C:/nowhere', getAppPath: () => 'C:/nowhere-app', isPackaged: true } }))

describe('music file whitelist', () => {
  it('serves only <slug>.ogg names', async () => {
    const { MUSIC_FILE } = await import('./musicArt')
    for (const ok of ['last-change.ogg', 'bag-skate.ogg', 'track-01.ogg', 'a.ogg'])
      expect(MUSIC_FILE.test(ok), ok).toBe(true)
    for (const bad of ['../last-change.ogg', 'a/b.ogg', 'last_change.ogg', 'x.mp3', 'C:\\x.ogg', 'manifest.json', 'x.ogg.bak', 'Last-Change.ogg', '-x.ogg', 'x--y.ogg', '.ogg'])
      expect(MUSIC_FILE.test(bad), bad).toBe(false)
  })

  it('HOCKEY_MUSIC=off means no music; a folder goes first', async () => {
    const { musicDirs } = await import('./musicArt')
    const prev = process.env.HOCKEY_MUSIC
    process.env.HOCKEY_MUSIC = 'off'
    expect(musicDirs()).toEqual([])
    process.env.HOCKEY_MUSIC = 'D:/pack'
    expect(musicDirs()[0]).toBe('D:/pack')
    if (prev === undefined) delete process.env.HOCKEY_MUSIC
    else process.env.HOCKEY_MUSIC = prev
  })

  it('lists only track files, and an empty or missing folder is no music', async () => {
    const { listTracks, resolveMusicDir } = await import('./musicArt')
    const dir = mkdtempSync(join(tmpdir(), 'music-'))
    expect(listTracks(dir)).toEqual([])
    expect(listTracks(join(dir, 'missing'))).toEqual([])
    for (const f of ['short-side.ogg', 'bag-skate.ogg', 'notes.txt', 'Bad Name.ogg']) writeFileSync(join(dir, f), 'x')
    expect(listTracks(dir)).toEqual(['bag-skate.ogg', 'short-side.ogg'])
    const prev = process.env.HOCKEY_MUSIC
    process.env.HOCKEY_MUSIC = dir
    expect(resolveMusicDir()?.files).toEqual(['bag-skate.ogg', 'short-side.ogg'])
    process.env.HOCKEY_MUSIC = 'off'
    expect(resolveMusicDir()).toBeNull()
    if (prev === undefined) delete process.env.HOCKEY_MUSIC
    else process.env.HOCKEY_MUSIC = prev
  })
})
