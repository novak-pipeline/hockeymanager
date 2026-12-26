import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BroadcastContext } from '@engine/story/broadcastStorylines'
import { warmCardsOn, warmCues } from './WarmCards'

const ctx = (men: Array<['home' | 'away', string]>): BroadcastContext =>
  ({ players: Object.fromEntries(men.map(([side, id]) => [id, { side, name: id }])) }) as unknown as BroadcastContext

describe('the graphics drawn once while the match opens', () => {
  it('has the pregame, the goal, the call and the faceoff plate, of men who are in the game', () => {
    const c = ctx([['away', 'a1'], ['home', 'h1'], ['home', 'h2'], ['home', 'h3']]), steps = warmCues(c), cues = steps.flat()
    const kinds = new Set(cues.map((x) => x.data.kind))
    for (const k of ['showTitle', 'manPlate', 'headToHead', 'storyCard', 'playerTag', 'lowerThird', 'penaltyCall', 'faceoffLines'] as const) expect(kinds.has(k), k).toBe(true)
    // (the faceoff plate gives way to the other cards: alone, or it is not drawn at all)
    expect(steps.find((s) => s.some((x) => x.data.kind === 'faceoffLines'))).toHaveLength(1)
    for (const { data: d } of cues) if ('playerId' in d && d.playerId) expect(c.players[d.playerId]).toBeDefined()
    expect(new Set(cues.map((x) => x.id)).size).toBe(cues.length)
  })
  afterEach(() => { vi.unstubAllGlobals() })
  it('is on unless it was turned off', () => {
    const say = (v: string | null): void => { vi.stubGlobal('localStorage', { getItem: () => v }) }
    say(null); expect(warmCardsOn()).toBe(true)
    say('off'); expect(warmCardsOn()).toBe(false)
  })
  it('draws nothing before the clubs are known', () => { expect(warmCues(ctx([]))).toEqual([]) })
})
