/**
 * find-deke.ts - plays home games of the store's club (MIN) on a generated league and keeps those where a man beats the goalie with a move and scores:
 * the trailer's opening. Processor only, about 15 s a game. The kept files are read by broadcast-film.mjs (`game`).
 *   node node_modules/esbuild/bin/esbuild scripts/release/store/find-deke.ts --bundle --platform=node --format=cjs --tsconfig=tsconfig.web.json --loader:.png=empty --loader:.webp=empty --outfile=<tmp>.cjs
 *   node <tmp>.cjs <league seed> <first game seed> <last + 1> <folder>
 */
import { writeFileSync } from 'node:fs'
import { generateLeague } from '@data/generate'
import { Career } from '@engine/career/career'
import { playAbsT } from '@domain'
const [seed, from, to, dir] = [Number(process.argv[2]), Number(process.argv[3]), Number(process.argv[4]), process.argv[5]!]
const tag = (_k: string, v: unknown): unknown => (v instanceof Map ? { $map: [...v] } : v instanceof Set ? { $set: [...v] } : v === Infinity ? { $inf: 1 } : v)
const data = generateLeague({ seed })
const teams = data.league.teams
const ab = (id: any): string => { const t = data.teams.get(id) as any; return t.abbreviation ?? t.abbrev ?? t.abbr }
const me = teams.find((t) => ab(t) === 'MIN')
if (!me) throw new Error('no MIN: ' + JSON.stringify(data.teams.get(teams[0])).slice(0, 300))
const career = new Career(data, seed, me)
career.advance(60)
const others = teams.filter((t) => t !== me)
let goals = 0, dekes = 0
for (let f = from; f < to; f++) {
  const opp = others[f % others.length]
  const g = career.devExhibition(me, opp, f, 'agent') as any
  const home = new Set<string>(g.homePlayerIds)
  const ev = g.stream.filter((e: any) => e.type !== 'frame')
  const hits: any[] = []
  ev.forEach((e: any, i: number) => {
    if (e.type !== 'goal' || !home.has(e.scorer) || e.strength === 'en') return
    goals++
    const T = playAbsT(e)
    const pre = ev.slice(Math.max(0, i - 14), i).filter((x: any) => T - playAbsT(x) < 9)
    const d = pre.filter((x: any) => x.type === 'deke' && x.by === e.scorer && x.success && ev.some((q: any) => q.type === 'save' && q.goalie === x.on) && T - playAbsT(x) < 3.5)
    if (!d.length) return
    dekes++
    hits.push({ T, scorer: e.scorer, spot: e.spot, strength: e.strength, dekes: d.map((x: any) => `${x.kind} on ${x.on} -${(T - playAbsT(x)).toFixed(1)} x${x.pos.x.toFixed(2)}`), pre: pre.map((x: any) => `${x.type}-${(T - playAbsT(x)).toFixed(1)}`).join(' ') })
  })
  if (hits.length) {
    for (const h of hits) console.log(seed, f, ab(opp), JSON.stringify(h))
    writeFileSync(`${dir}/deke-${seed}-${f}-${ab(opp)}.json`, JSON.stringify({ game: g, ctx: career.getBroadcastContext() }, tag))
  }
}
console.log('done', seed, from, to, 'goals', goals, 'deke goals', dekes)
