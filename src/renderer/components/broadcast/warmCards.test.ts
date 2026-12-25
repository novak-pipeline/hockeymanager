import { describe, expect, it } from 'vitest'
import type { BroadcastContext } from '@engine/story/broadcastStorylines'
import { warmCues } from './WarmCards'

const ctx = (men: Array<['home' | 'away', string]>): BroadcastContext =>
  ({ players: Object.fromEntries(men.map(([side, id]) => [id, { side, name: id }])) }) as unknown as BroadcastContext

describe('the graphics drawn once while the match opens', () => {
  it('has the goal tag, the assist, the lower third, the call and the faceoff plate, of men who are in the game', () => {
    const c = ctx([['away', 'a1'], ['home', 'h1'], ['home', 'h2'], ['home', 'h3']]), cues = warmCues(c)
    expect(cues.map((x) => x.data.kind)).toEqual(['playerTag', 'playerTag', 'lowerThird', 'penaltyCall', 'milestone', 'faceoffLines'])
    for (const { data: d } of cues) if ('playerId' in d && d.playerId) expect(c.players[d.playerId]).toBeDefined()
    expect(new Set(cues.map((x) => x.id)).size).toBe(cues.length)
  })
  it('draws nothing before the clubs are known', () => { expect(warmCues(ctx([]))).toEqual([]) })
})
