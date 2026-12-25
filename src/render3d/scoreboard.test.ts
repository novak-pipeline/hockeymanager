import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { boardKey, periodLabel, Scoreboard, screenColour } from './scoreboard'

describe('centre-hung scoreboard', () => {
  const s = { homeScore: 2, awayScore: 1, period: 2, clock: '12:34', goalFlash: 0 }
  it('repaints when the score or the clock changes, and only shouts for the home club', () => {
    expect(boardKey(s)).toBe(boardKey({ ...s }))
    expect(boardKey({ ...s, clock: '12:33' })).not.toBe(boardKey(s))
    expect(boardKey({ ...s, homeScore: 3 })).not.toBe(boardKey(s))
    expect(boardKey({ ...s, goalFlash: 3, goalSide: 'away' })).toBe(boardKey(s))
    expect(boardKey({ ...s, goalFlash: 3, goalSide: 'home' })).not.toBe(boardKey(s))
  })
  it('names overtime', () => {
    expect([1, 2, 3, 4, 5].map(periodLabel)).toEqual(['1st', '2nd', '3rd', 'OT', '2OT'])
  })
  it('a white or a black club still gets a panel white figures read on', () => {
    const level = (c: string): number => parseInt(c.slice(3, 5), 16)
    expect(level(screenColour(0xffffff))).toBeLessThan(140)
    expect(level(screenColour(0x000000))).toBeGreaterThan(30)
  })
})

describe('the board in the home club\'s show', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  it('has no visitors on any panel while the show has it, also when the crests load late; they are back with the score', () => {
    let drawn: unknown[] = []
    const pen = new Proxy({ drawImage: (a: unknown) => { drawn.push(a) } } as Record<string, unknown>, { get: (o, k: string) => o[k] ?? (() => ({ addColorStop: () => {}, width: 10 })), set: () => true })
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => pen }) })
    const home = { width: 100, height: 100 } as never, away = { width: 90, height: 90 } as never, clubs = { homeColor: 0xffb81c, awayColor: 0x003087 }
    const after = (run: () => void): unknown[] => { drawn = []; run(); return drawn }
    const board = new Scoreboard({ ...clubs, homeLogo: home, awayLogo: away }, 1, { surface: () => new THREE.MeshBasicMaterial() } as unknown as ConstructorParameters<typeof Scoreboard>[2]), guest = (key: string) => ({ key, live: () => {} })
    const show = after(() => board.setGuest(guest('3')))
    expect(show).toContain(home)
    expect(show).not.toContain(away)
    expect(after(() => board.setGuest(guest('2')))).not.toContain(away)
    expect(after(() => board.setClubs({ ...clubs, homeLogo: home, awayLogo: away }))).not.toContain(away)
    expect(after(() => board.setGuest(null))).toContain(away)
  })
})
