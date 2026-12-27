import { describe, expect, it } from 'vitest'
import { boardKeyOf, boardPicture, clockText, type BoardFacts, type BoardNow } from './boardShow'

/** Notes every word painted and where the largest letters are. */
const paper = () => {
  const words: string[] = [], pics: unknown[] = []
  const x = { fillText: (t: string) => { words.push(t) }, fillRect: () => {}, drawImage: (a: unknown) => { pics.push(a) }, createLinearGradient: () => ({ addColorStop: () => {} }) }
  return { x: x as unknown as CanvasRenderingContext2D, words, pics }
}
const crest = { width: 100, height: 100 } as never, face = { width: 256, height: 256 } as never
const facts = (over: Partial<BoardFacts> = {}): BoardFacts => ({ home: 'Harbour City', colour: 0x7a1020, accent: 0xd8b04a, crest, man: (id) => (id === 'a' ? { name: 'Lindqvist', number: 17 } : id === 'b' ? { name: 'Moran' } : undefined), face: (id) => (id === 'a' ? face : null), ...over })
const painted = (n: BoardNow, f = facts()) => { const p = paper(), b = boardPicture(n, f); b.live(p.x, 1024, 576, 576, 256); const u = paper(); b.under(u.x, 512, 512); return { live: p, under: u, key: b.key } }

describe('the scoreboard before the game', () => {
  it('a starter has his own name, number and face, and nothing made up when one is missing', () => {
    const a = painted({ kind: 'man', id: 'a' })
    expect(a.live.words).toEqual(['17', 'LINDQVIST', 'LINDQVIST'])
    expect(a.live.pics).toEqual([face])
    expect(a.under.words).toEqual(['17'])
    const b = painted({ kind: 'man', id: 'b' })
    expect(b.live.words.filter(Boolean)).toEqual(['MORAN', 'MORAN'])
    expect(b.live.pics).toEqual([crest])
  })
  it('a man it does not know is the club\'s crest', () => {
    expect(painted({ kind: 'man', id: 'zz' }).live.words).toEqual(['HARBOUR CITY', 'HARBOUR CITY'])
  })
  it('counts 3, 2, 1 and changes once a second', () => {
    expect([3, 2.5, 2, 1.2, 1, 0.1].map((left) => painted({ kind: 'count', left }).live.words[0])).toEqual(['3', '3', '2', '2', '1', '1'])
    const f = facts(), keys = new Set<string>()
    for (let left = 14; left > 4; left -= 0.05) keys.add(boardKeyOf({ kind: 'clock', left }, f))
    expect(keys.size).toBeLessThanOrEqual(11)
    expect([75, 60, 9.4, 0].map(clockText)).toEqual(['1:15', '1:00', '0:10', '0:00'])
  })
  it('is painted again when the crest or his portrait arrives', () => {
    expect(boardKeyOf({ kind: 'crest' }, facts({ crest: null }))).not.toBe(boardKeyOf({ kind: 'crest' }, facts()))
    expect(boardKeyOf({ kind: 'man', id: 'a' }, facts({ face: () => null }))).not.toBe(boardKeyOf({ kind: 'man', id: 'a' }, facts()))
  })
})
