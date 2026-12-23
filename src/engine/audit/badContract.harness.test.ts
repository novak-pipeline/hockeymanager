/**
 * Good players on rich deals: how many read as negative, and by how much
 * (WORK-QUEUE 11e). BC_RUN=1 [BC_FICTIONAL=1] [BC_SEED=2029].
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'vitest'
import { loadModDatabase, validateModDatabase } from '@data'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { Career } from '@engine/career/career'
import { ratedOverall } from '@engine/ratings/composites'
import { payTolerance } from '@engine/league/economy'
import { contractBurden, fairSalaryFor, onIceValue, playerValue } from '@engine/league/trades'
import type { Player } from '@domain'

const SEED = Number(process.env.BC_SEED ?? 2029)
const say = (s: string): void => { process.stdout.write(`BC ${s}\n`) }

describe.skipIf(process.env.BC_RUN !== '1')('good players on rich contracts', () => {
  it('measures', () => {
    const mod = join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')
    const real = process.env.BC_FICTIONAL !== '1' && existsSync(mod)
    const data = real
      ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(mod, 'utf8'))), { seed: SEED })
      : generateFictionalWorld({ seed: SEED })
    const c = new Career(data, SEED, data.league.teams[5]!)
    const rows: Array<{ p: Player; rank: number }> = []
    const grp = (p: Player): string => (p.position === 'G' || p.position === 'D' ? p.position : 'F')
    const all = data.league.teams.flatMap((t) => c.data.teams.get(t)!.roster).map((id) => c.data.players.get(id)!)
    for (const g of ['F', 'D', 'G']) {
      const men = all.filter((p) => p && grp(p) === g).sort((a, b) => ratedOverall(b) - ratedOverall(a))
      men.forEach((p, i) => rows.push({ p, rank: i / men.length }))
    }
    say(`== ${real ? 'imported' : 'fictional'} seed ${SEED}, pay tolerance ${payTolerance().toFixed(2)}, ${rows.length} men`)
    for (const [name, lo, hi] of [['top sixth', 0, 1 / 6], ['next third', 1 / 6, 0.5], ['bottom half', 0.5, 1.01]] as const) {
      const s = rows.filter((r) => r.rank >= lo && r.rank < hi)
      const neg = s.filter((r) => playerValue(r.p) < 0)
      const half = s.filter((r) => contractBurden(r.p) > onIceValue(r.p) / 2)
      say(`${name}: ${s.length} men, negative ${neg.length} (${((100 * neg.length) / s.length).toFixed(0)}%), burden over half his worth ${half.length}`)
    }
    const bad = rows.filter((r) => r.rank < 0.5 && playerValue(r.p) < 0).sort((a, b) => a.rank - b.rank)
    for (const { p, rank } of bad.slice(0, 30)) {
      const fair = fairSalaryFor(ratedOverall(p)) / 1e6
      say(`${(rank * 100).toFixed(0).padStart(3)}% ${p.name.padEnd(22)} ${p.position} ${p.age} $${(p.contract.salary / 1e6).toFixed(2)}M x${p.contract.yearsRemaining} fair $${fair.toFixed(2)}M ice ${onIceValue(p).toFixed(1)} burden ${contractBurden(p).toFixed(1)} net ${playerValue(p).toFixed(1)}`)
    }
  })
})
