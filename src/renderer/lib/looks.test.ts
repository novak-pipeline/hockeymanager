import { afterEach, expect, it, vi } from 'vitest'
import type { WatchedGame } from '../../worker/protocol'
import { looksOf, modLooks, withModLooks } from './looks'

afterEach(() => { vi.unstubAllGlobals() })
const game = { playerPhotos: { p1: 'x', p2: 'nobody' } } as unknown as WatchedGame

it('gives the men of a game what the mod says of their pictures, and nobody else anything', async () => {
  vi.stubGlobal('hockey', { mods: { looks: () => Promise.resolve({ x: { hair: 'red' }, other: { hair: 'grey' } }) } })
  expect((await withModLooks(game)).playerLooks).toEqual({ p1: { hair: 'red' } })
  expect(looksOf({ p9: 'other' })).toEqual({ p9: { hair: 'grey' } })
  expect(looksOf(undefined)).toEqual({})
})
it('a game without mods, or with an old app around it, goes on without', async () => {
  vi.stubGlobal('hockey', { mods: { looks: () => Promise.reject(new Error('no')) } })
  expect((await withModLooks(game)).playerLooks).toEqual({})
  vi.stubGlobal('hockey', undefined)
  expect(await modLooks(true)).toEqual({})
})
