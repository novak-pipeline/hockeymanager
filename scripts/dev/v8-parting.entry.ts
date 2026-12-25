/** v8-parting.mjs bundles this: the harness's league, club and game from one seed, with every Math call that a V8 version may answer differently written down in order. */
import { generateLeague } from '@data/generate'
import { Career } from '@engine/career/career'

type Hit = { n: number; f: string; a: number[]; r: number; at?: string }
const NAMES = ['sin', 'cos', 'tan', 'atan', 'atan2', 'asin', 'acos', 'exp', 'expm1', 'log', 'log2', 'log10', 'log1p', 'pow', 'sinh', 'cosh', 'tanh', 'cbrt', 'hypot'] as const
const f64 = new Float64Array(1), u32 = new Uint32Array(f64.buffer)
let h = 0x811c9dc5
const mix = (x: number): void => { f64[0] = x; h = Math.imul(h ^ u32[0]!, 0x01000193); h = Math.imul(h ^ u32[1]!, 0x01000193) }
const text = (s: string): string => { let k = 0x811c9dc5; for (let i = 0; i < s.length; i++) k = Math.imul(k ^ s.charCodeAt(i), 0x01000193); return (k >>> 0).toString(16) }

/** What this V8 answers to the calls another one made. */
const answer = (calls: Array<[string, number[]]>): number[] => calls.map(([f, a]) => (Math as unknown as Record<string, (...x: number[]) => number>)[f]!(...a))

/** `block`: calls to a block; `open`: this block is given back call by call; `round`: every answer cut to 24 bits, so that a last digit that differs cannot matter; `only`: ... of these functions alone. */
export function run(seed: number, fixture: number, block: number, open = -1, round = false, only: string[] = [...NAMES]): unknown {
  const M = Math as unknown as Record<string, (...a: number[]) => number>, was: Record<string, (...a: number[]) => number> = {}, samples: Array<[string, number[]]> = [], blocks: string[] = [], hits: Hit[] = [], count: Record<string, number> = {}
  let n = 0
  h = 0x811c9dc5
  for (const f of NAMES) {
    const real = (was[f] = M[f]!)
    M[f] = (...a) => {
      const r = round && only.includes(f) ? Math.fround(real(...a)) : real(...a)
      const c = (count[f] = (count[f] ?? 0) + 1)
      if (c % 97 === 1 && c < 97 * 20000) samples.push([f, a])
      for (const x of a) mix(x)
      mix(r)
      if (Math.floor(n / block) === open) hits.push({ n, f, a, r, at: (new Error().stack ?? '').split('\n').slice(2, 5).map((l) => l.trim().replace(/\(.*[\\/]/, '(')).join(' < ') })
      if (++n % block === 0) blocks.push((h >>> 0).toString(16))
      return r
    }
  }
  try {
    const marks: Record<string, unknown> = {}
    const data = generateLeague({ seed })
    marks.league = [n, text(JSON.stringify([...data.players.values()]))]
    const [a, b] = data.league.teams
    const career = new Career(data, seed, a!)
    marks.career = [n, text(JSON.stringify([...data.players.values()]))]
    const g = career.devExhibition(a!, b!, fixture, 'agent')!
    marks.game = [n, text(JSON.stringify(g.stream))]
    return { marks, count, blocks, hits, samples, events: g.stream.map((e) => JSON.stringify(e)) }
  } finally { for (const f of NAMES) M[f] = was[f]! }
}
Object.assign(globalThis, { __parting: run, __answer: answer })
