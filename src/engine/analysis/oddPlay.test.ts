import { describe, expect, it } from 'vitest'
import type { GameEvent, GameStream } from '@domain'
import { oddPlay } from './oddPlay'

const at = (x: number, y: number): { x: number; y: number } => ({ x: x / 100, y: y / 42.5 })
type M = [string, number, number, number]
const base = (t: number): object => ({ t, period: 1, playT: t })
const frame = (t: number, home: M[], away: M[], carrier: string | null): GameEvent => {
  const s = (ms: M[]): object[] => ms.map(([player, x, y, facing]) => ({ player, pos: at(x, y), facing }))
  const c = [...home, ...away].find((m) => m[0] === carrier)
  return { ...base(t), type: 'frame', home: s(home), away: s(away), homeGoalie: { player: 'hg', pos: at(-86, 0) }, awayGoalie: { player: 'ag', pos: at(86, 0) }, puck: c ? at(c[1], c[2]) : at(0, 0), puckCarrier: carrier } as unknown as GameEvent
}
const pass = (t: number, a: [number, number], b: [number, number]): GameEvent => ({ ...base(t), type: 'pass', from: 'c', to: 'm', a: at(...a), b: at(...b), completed: true, kind: 'drop' }) as unknown as GameEvent
const run = (es: GameEvent[]): ReturnType<typeof oddPlay> => oddPlay([{ ...base(0), type: 'faceoff' } as unknown as GameEvent, ...es] as unknown as GameStream)

describe('oddPlay (the home side attacks toward +x)', () => {
  it('a drop pass is one to a mate coming on behind; the same pass from a standing man is blind', () => {
    const go = (v: number, mv: number): GameEvent[] => [0, 0.25, 0.5].map((t) => frame(t, [['c', 40 + v * t, 0, 0], ['m', 28 + mv * t, 0, 0]], [], t < 0.5 ? 'c' : null))
    const play = (v: number, mv: number): ReturnType<typeof run> => {
      const [a, b, c] = go(v, mv) as [GameEvent, GameEvent, GameEvent]
      return run([a, b, pass(0.3, [40 + v * 0.3, 0], [30, 0]), c])
    }
    expect(play(20, 20).blind.map((b) => b.trueDrop)).toEqual([true])
    expect(play(0, 0).blind.map((b) => b.trueDrop)).toEqual([false])
  })

  it('reads his facing as the puck leaves, not a quarter second before', () => {
    const f = (t: number, h: number): GameEvent => frame(t, [['c', 60, 0, h], ['m', 40, 0, 0]], [], 'c')
    expect(run([f(0, 0), f(0.25, 0.9), pass(0.49, [60, 0], [40, 0]), f(0.5, 2.4)]).blind).toHaveLength(0)
    expect(run([f(0, 0), f(0.25, 0.5), pass(0.49, [60, 0], [40, 0]), f(0.5, 0.5)]).blind).toHaveLength(1)
  })

  it('an open point man the pressed carrier finds, and one he does not', () => {
    const f = (t: number, who: string | null, cover = 0): GameEvent => frame(t, [['c', 80, 30, 0], ['m', 35, 10, 0]], [['d', 83, 30, 0], ['e', cover ? 36 : -20, 10, 0]], who)
    const open = [0, 0.25, 0.5].map((t) => f(t, 'c'))
    expect(run([...open, pass(0.6, [80, 30], [35, 10]), f(0.75, null)]).points.map((p) => p.end)).toEqual(['passed to him'])
    expect(run([...open, f(0.75, 'd')]).points.map((p) => p.end)).toEqual(['lost'])
    expect(run([0, 0.25, 0.5].map((t) => f(t, 'c', 1))).points).toHaveLength(0)
  })
})
