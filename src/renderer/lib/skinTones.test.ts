import { expect, it } from 'vitest'
import type { WatchedGame } from '../../worker/protocol'
import { applyModSkinTones } from './skinTones'

it('a listed face replaces only the default tone', () => {
  const game = { playerSkinTones: { p1: 2, p2: 2, p3: 4 }, playerFaceIds: { p1: 'x', p2: 'unknown' } } as unknown as WatchedGame
  expect(applyModSkinTones(game, { x: 6 }).playerSkinTones).toEqual({ p1: 6, p2: 2, p3: 4 })
})
