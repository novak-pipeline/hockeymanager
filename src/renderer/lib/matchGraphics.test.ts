import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFramePacing, readQuality, render3dPrefs, readFightBlood, writeFightBlood, writeFramePacing, writeMotionBlur, writeQuality } from './matchGraphics'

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

  it('has one look, TV Broadcast, whatever an older build stored', () => {
    expect(render3dPrefs()).toEqual({ artStyle: 'tvBroadcast', motionBlur: 1 })
    for (const old of ['current', 'arenaLights', 'cleanBroadcast', 'cartoony', 'neon']) {
      localStorage.setItem('hockeyMatchArtStyle', old)
      expect(render3dPrefs().artStyle).toBe('tvBroadcast')
    }
    writeMotionBlur(false)
    expect(render3dPrefs()).toEqual({ artStyle: 'tvBroadcast' })
  })

  it('blood in fights is on until switched off, and only then sent', () => {
    expect(readFightBlood()).toBe(true)
    expect(render3dPrefs()).not.toHaveProperty('fightBlood')
    writeFightBlood(false)
    expect(render3dPrefs().fightBlood).toBe(false)
    writeFightBlood(true)
    expect(render3dPrefs()).not.toHaveProperty('fightBlood')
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

  it('frame pacing: steady until Fastest is picked, kept and sent; garbage reads as steady', () => {
    expect(readFramePacing()).toBe('steady')
    expect(render3dPrefs()).not.toHaveProperty('steadyPace')
    writeFramePacing('fastest')
    expect(readFramePacing()).toBe('fastest')
    expect(render3dPrefs().steadyPace).toBe(false)
    writeFramePacing('steady')
    expect(render3dPrefs()).not.toHaveProperty('steadyPace')
    localStorage.setItem('hockeyMatchFramePacing', 'warp')
    expect(readFramePacing()).toBe('steady')
  })

  it('never turns on the experimental mocap clips, even for a player who had the old switch on', () => {
    localStorage.setItem('hockeyMatchMocap', 'on')
    expect(render3dPrefs()).toEqual({ artStyle: 'tvBroadcast', motionBlur: 1 })
  })

  it('falls back to defaults when storage throws', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } })
    expect(render3dPrefs()).toEqual({ artStyle: 'tvBroadcast', motionBlur: 1 })
    expect(() => writeMotionBlur(true)).not.toThrow()
  })
})
