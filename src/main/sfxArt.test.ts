import { join } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => 'C:/nowhere', isPackaged: true } }))

// Electron sets this in a real build; plain node has none.
beforeAll(() => { Object.defineProperty(process, 'resourcesPath', { value: 'C:/game/resources', configurable: true }) })

describe('sfx art whitelist', () => {
  it('serves only the manifest and <sound>_<n>.ogg names', async () => {
    const { SFX_FILE } = await import('./sfxArt')
    for (const ok of ['manifest.json', 'skate_stride_1.ogg', 'bed_chant_2.ogg', 'horn_goal_3.ogg', 'post_5.ogg'])
      expect(SFX_FILE.test(ok), ok).toBe(true)
    for (const bad of ['../manifest.json', 'a/b_1.ogg', 'skate_stride.ogg', 'x_1.mp3', 'C:\\x_1.ogg', 'check.json', 'manifest.json.bak', 'Skate_1.ogg'])
      expect(SFX_FILE.test(bad), bad).toBe(false)
  })

  it('HOCKEY_SFX=off forces the procedural sounds', async () => {
    const { sfxDirs } = await import('./sfxArt')
    const prev = process.env.HOCKEY_SFX
    process.env.HOCKEY_SFX = 'off'
    expect(sfxDirs()).toEqual([])
    process.env.HOCKEY_SFX = 'D:/pack'
    expect(sfxDirs()[0]).toBe('D:/pack')
    if (prev === undefined) delete process.env.HOCKEY_SFX
    else process.env.HOCKEY_SFX = prev
  })

  it('an installed game finds the shipped sound, office and arena art, never a lab folder', async () => {
    const { sfxDirs } = await import('./sfxArt')
    const { officeArtDirs } = await import('./officeArt')
    const { arenaArtDirs } = await import('./arenaArt')
    for (const [dirs, kind] of [[sfxDirs(), 'sfx'], [officeArtDirs(), 'office'], [arenaArtDirs(), 'arena']] as const) {
      expect(dirs).toContain(join('C:/game/resources', 'art', kind))
      expect(dirs.some((d) => d.includes('-lab'))).toBe(false)
    }
  })
})
