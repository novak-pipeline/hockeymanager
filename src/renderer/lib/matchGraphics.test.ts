import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ART_STYLE_OPTIONS, readArtStyle, readQuality, render3dPrefs, writeArtStyle, writeMotionBlur, writeQuality } from './matchGraphics'
import { ART_STYLES } from '../../render3d/artStyle'

function memoryStorage(): Storage {
  const m = new Map<string, string>()
  return {
    get length() { return m.size },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => { m.delete(k) },
    setItem: (k, v) => { m.set(k, String(v)) },
  }
}

describe('match graphics settings', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', memoryStorage()) })
  afterEach(() => { vi.unstubAllGlobals() })

  it('defaults to Arena Lights with mocap off', () => {
    expect(readArtStyle()).toBe('arenaLights')
    expect(render3dPrefs()).not.toHaveProperty('mocap')
    expect(render3dPrefs()).toEqual({ artStyle: 'arenaLights', motionBlur: 1 })
  })

  it('labels every renderer style, Classic first', () => {
    expect(ART_STYLE_OPTIONS.map((o) => o.value)).toEqual([...ART_STYLES])
    expect(ART_STYLE_OPTIONS.map((o) => o.label)).toEqual(['Classic', 'Arena Lights', 'TV Broadcast', 'Clean Broadcast', 'Cartoon'])
  })

  it('persists the choice and hands it to the 3D renderer', () => {
    writeArtStyle('cartoony')
    expect(readArtStyle()).toBe('cartoony')
    expect(render3dPrefs()).toEqual({ artStyle: 'cartoony', motionBlur: 1 })
    writeArtStyle('current')
    writeMotionBlur(false)
    expect(render3dPrefs()).toEqual({})
  })

  it('3D quality: auto until picked and never sent then; a pick is kept and sent; garbage reads as auto', () => {
    expect(readQuality()).toBe('auto')
    expect(render3dPrefs()).not.toHaveProperty('quality')
    for (const q of ['high', 'medium', 'low'] as const) {
      writeQuality(q)
      expect(readQuality()).toBe(q)
      expect(render3dPrefs().quality).toBe(q)
    }
    writeQuality('auto')
    expect(render3dPrefs()).not.toHaveProperty('quality')
    localStorage.setItem('hockeyMatchQuality', 'ultra')
    expect(readQuality()).toBe('auto')
  })

  it('never turns on the experimental mocap clips, even for a player who had the old switch on', () => {
    localStorage.setItem('hockeyMatchMocap', 'on')
    expect(render3dPrefs()).toEqual({ artStyle: 'arenaLights', motionBlur: 1 })
  })

  it('ignores a stale or garbage stored value', () => {
    localStorage.setItem('hockeyMatchArtStyle', 'neon')
    expect(readArtStyle()).toBe('arenaLights')
  })

  it('falls back to defaults when storage throws', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } })
    expect(readArtStyle()).toBe('arenaLights')
    expect(render3dPrefs()).not.toHaveProperty('mocap')
    expect(() => writeArtStyle('cleanBroadcast')).not.toThrow()
  })
})
