import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ART_STYLE_OPTIONS, readArtStyle, readMocap, render3dPrefs, writeArtStyle, writeMocap, writeMotionBlur } from './matchGraphics'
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

  it('defaults to Clean Broadcast with mocap off', () => {
    expect(readArtStyle()).toBe('cleanBroadcast')
    expect(readMocap()).toBe(false)
    expect(render3dPrefs()).toEqual({ artStyle: 'cleanBroadcast', motionBlur: 1 })
  })

  it('labels every renderer style, Classic first', () => {
    expect(ART_STYLE_OPTIONS.map((o) => o.value)).toEqual([...ART_STYLES])
    expect(ART_STYLE_OPTIONS.map((o) => o.label)).toEqual(['Classic', 'Arena Lights', 'Clean Broadcast', 'Cartoon'])
  })

  it('persists the choice and hands it to the 3D renderer', () => {
    writeArtStyle('cartoony')
    writeMocap(true)
    expect(readArtStyle()).toBe('cartoony')
    expect(render3dPrefs()).toEqual({ artStyle: 'cartoony', mocap: true, motionBlur: 1 })
    writeArtStyle('current')
    writeMocap(false)
    writeMotionBlur(false)
    expect(render3dPrefs()).toEqual({})
  })

  it('ignores a stale or garbage stored value', () => {
    localStorage.setItem('hockeyMatchArtStyle', 'neon')
    expect(readArtStyle()).toBe('cleanBroadcast')
  })

  it('falls back to defaults when storage throws', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } })
    expect(readArtStyle()).toBe('cleanBroadcast')
    expect(readMocap()).toBe(false)
    expect(() => writeArtStyle('cleanBroadcast')).not.toThrow()
  })
})
