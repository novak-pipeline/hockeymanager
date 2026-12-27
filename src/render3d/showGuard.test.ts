/** A show that fails is taken down and the game goes on (rink3dRenderer.ts dropShow). The real viewer is tested by scripts/dev/show-guard.mjs. */
import { afterEach, expect, it, vi } from 'vitest'
import { Rink3dRenderer } from './rink3dRenderer'

type Inner = Record<string, unknown> & { animLoop(t: number): void; dropShow(e: unknown): void; afterShowOver: boolean; pre: unknown; chores: unknown[]; timeline: unknown; playing: boolean }
/** The renderer without a picture: only what the guard touches. */
function bare(after: boolean, takeDown: () => void): { r: Inner; seeks: number[]; game: object; told: () => number } {
  const r = Object.create(Rink3dRenderer.prototype) as Inner, game = { duration: 3600 }, seeks: number[] = []
  let emits = 0
  Object.assign(r, {
    pre: { show: after ? { after: { hold: 1 } } : {}, timeline: Object.create(game) }, timeline: null, chores: [() => {}], playing: true, clockPos: -5,
    drawFrame: () => { throw new Error('on purpose') }, endPregame: () => { r.pre = null; takeDown() }, seekFraction: (f: number) => { seeks.push(f) }, emit: () => { emits++ },
  })
  return { r, seeks, game, told: () => emits }
}
afterEach(() => { vi.restoreAllMocks() })

it.each([['taken down cleanly', () => {}], ['and taking it down fails too', () => { throw new Error('again') }]])('before a game, %s: the opening faceoff, still playing', (_n, takeDown) => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const { r, seeks, game } = bare(false, takeDown)
  expect(() => r.animLoop(0)).not.toThrow()
  expect([r.pre, seeks, r.playing, r.chores.length, r.afterShowOver]).toEqual([null, [0], true, 0, false])
  expect(r.timeline).toBe(game)
})
it('after a game the scenes are over, and the viewer is told', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const { r, seeks, told } = bare(true, () => {})
  r.animLoop(0)
  expect([seeks, r.playing, r.afterShowOver, told()]).toEqual([[1], false, true, 1])
})
it('an error in the game itself is not swallowed', () => {
  const { r } = bare(false, () => {})
  r.pre = null
  expect(() => r.animLoop(0)).toThrow('on purpose')
})
