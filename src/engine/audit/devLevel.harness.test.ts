/**
 * Development level lab (2026-12-21). STANDALONE — skipped unless DEVL_RUN=1.
 *
 * Minutes, not hours: ages a whole imported league (every player in the mod database plus a
 * new draft class a year) through the real in-season and summer development passes for 14
 * seasons WITHOUT playing the games, over several seeds, and reads the league's talent level
 * each season (best 600 skaters, 6 F / 4 D / 1 G a club) and when goalies peak. Ice time and
 * production are drawn to match what the full simulation feeds development. Run the same file
 * on two versions of the code and compare: it is for tuning a change to be talent-neutral
 * before the full autopilot confirmation (devAudit.harness.test.ts).
 *
 *   DEVL_RUN=1 DEVL_SEEDS=101,102,103 DEVL_OUT=<file.json> DEV_MOD=<path to database.json> \
 *     nice -n 15 npx vitest run src/engine/audit/devLevel.harness.test.ts --no-file-parallelism
 *   (DEV_MOD left out: the shipped fictional world)
 */
import { describe, it } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import type { Player, PlayerId, Position } from '@domain'
import { validateModDatabase, loadModDatabase } from '@data'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { overall } from '@engine/ratings/composites'
import { Rng } from '@engine/shared/rng'
import { developPlayers, generateDraftClass } from '@engine/league/offseason'
import { tickInSeasonDevelopment } from '@engine/league/inSeasonDevelopment'

const SEEDS = (process.env.DEVL_SEEDS ?? '101').split(',').map(Number)
const SEASONS = 14
const mean = (v: number[]): number => v.reduce((s, x) => s + x, 0) / Math.max(1, v.length)

describe.skipIf(!process.env.DEVL_RUN)('development level lab', () => {
  it('reads the talent level by season', () => {
    // DEV_MOD absent: the shipped fictional world.
    const db = process.env.DEV_MOD ? validateModDatabase(JSON.parse(readFileSync(process.env.DEV_MOD, 'utf8'))) : null
    const result: Record<string, { all: number[]; F: number[]; D: number[]; G: number[]; peaks: Record<string, number[]> }> = {}
    for (const seed of SEEDS) {
      const { players } = db ? loadModDatabase(db, { seed }) : generateFictionalWorld({ seed })
      const rng = new Rng(seed)
      const all: number[] = [], F: number[] = [], D: number[] = [], G: number[] = []
      const series = new Map<PlayerId, Array<[number, number]>>()
      let n = 0
      for (let y = 0; y < SEASONS; y++) {
        const top = (pos: (p: Position) => boolean, k: number): number => mean([...players.values()].filter((p) => pos(p.position)).map((p) => overall(p.composites, p.position)).sort((a, b) => b - a).slice(0, k))
        all.push(top((p) => p !== 'G', 600)); F.push(top((p) => p !== 'G' && p !== 'D', 192)); D.push(top((p) => p === 'D', 128)); G.push(top((p) => p === 'G', 32))
        for (const p of players.values()) { const s = series.get(p.id) ?? []; s.push([p.age, overall(p.composites, p.position)]); series.set(p.id, s) }
        // This season's inputs, on the spread the full simulation produces (read back 2026-12-23: 1,066 NHL seasons of
        // the fictional world and 483 of the import; production against par centres on 1 in the mean at every age).
        const games = new Map<PlayerId, number>(), ratio = new Map<PlayerId, number>()
        for (const p of players.values()) {
          games.set(p.id, Math.max(0, Math.min(82, Math.round(p.position === 'G' ? rng.next() * 60 : 75 + rng.normal(0, 12)))))
          ratio.set(p.id, p.position === 'G' ? 1 + rng.normal(0.01, 0.025) : Math.exp(Math.log(0.95) + rng.normal(0, p.age >= 26 ? 0.4 : 0.45)))
        }
        const performance = (id: PlayerId): { points: number; gamesPlayed: number; position: Position; savePct?: number } => {
          const gp = games.get(id) ?? 0, position = players.get(id)!.position
          return position === 'G' ? { points: 0, gamesPlayed: gp, position, savePct: ratio.get(id)! } : { points: ratio.get(id)! * gp, gamesPlayed: gp, position }
        }
        const ids = new Set(players.keys())
        for (let k = 1; k <= 12; k++) {
          tickInSeasonDevelopment({ players, developIds: ids, gamesPlayedById: (id) => Math.round((games.get(id) ?? 0) * k / 12), rng: new Rng(rng.int(1e9)), performance: (id) => { const f = performance(id); return { ...f, points: f.points * k / 12, gamesPlayed: Math.round(f.gamesPlayed * k / 12) } }, expectations: () => 1 })
        }
        developPlayers({ players, gamesPlayedById: (id) => games.get(id) ?? 0, year: 2026 + y, rng: new Rng(rng.int(1e9)), growthScale: 0.65, performance, expectations: () => 1 })
        for (const p of [...players.values()]) if (p.age >= 38) players.delete(p.id)
        const cls = generateDraftClass({ year: 2027 + y, count: 224, rng: new Rng(rng.int(1e9)), nextPlayerNumber: () => 900000 + ++n })
        for (const p of cls.players as Player[]) players.set(p.id, p)
      }
      const peaks: Record<string, number[]> = { F: [], D: [], G: [] }
      const cut = { F: 13 * 32, D: 8 * 32, G: 2 * 32 }
      for (const g of ['F', 'D', 'G'] as const) {
        const rows = [...series].filter(([id]) => { const p = players.get(id); return p && (p.position === 'G' ? 'G' : p.position === 'D' ? 'D' : 'F') === g })
        const floor = rows.map(([, s]) => Math.max(...s.map((x) => x[1]))).sort((a, b) => b - a)[cut[g]] ?? 0
        for (const [, s] of rows) {
          if (s[0]![0] > (g === 'G' ? 25 : 23) || s[s.length - 1]![0] < 31 || Math.max(...s.map((x) => x[1])) < floor) continue
          let best = -1, at = 0
          for (let i = 0; i + 1 < s.length; i++) { const v = (s[i]![1] + s[i + 1]![1]) / 2; if (v > best) { best = v; at = s[i]![0] + 0.5 } }
          peaks[g]!.push(at)
        }
      }
      result[String(seed)] = { all, F, D, G, peaks }
    }
    writeFileSync(process.env.DEVL_OUT!, JSON.stringify(result))
  }, 60 * 60 * 1000)
})
