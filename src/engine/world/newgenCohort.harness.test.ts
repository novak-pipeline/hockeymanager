/**
 * Newgen cohort census: the imported world's own birth cohorts against what the
 * youth intake generates. Static (no season played), gated:
 *
 *   NG_COHORT=1 npx vitest run src/engine/world/newgenCohort.harness.test.ts --no-file-parallelism
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadModDatabase, validateModDatabase } from '@data'
import { synthesiseAttributes } from '@data/modSchema'
import { computeComposites, overall, ratedOverall, ratedPotential } from '@engine/ratings/composites'
import type { Player, PlayerId, Position } from '@domain'
import { Rng } from '@engine/shared/rng'
import { runYouthIntake } from './youthIntake'

const MOD_DB = process.env.AP_MOD_DB ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')

function line(label: string, ps: Player[], pot: (p: Player) => number, cur: (p: Player) => number): string {
  const n = ps.length
  const c = (f: (p: Player) => boolean): number => ps.filter(f).length
  const pos = (x: Position): number => c((p) => p.position === x)
  return [label, n, `C${pos('C')} W${pos('W')} D${pos('D')} G${pos('G')}`,
    `pot60 ${c((p) => pot(p) >= 60)} pot70 ${c((p) => pot(p) >= 70)} pot80 ${c((p) => pot(p) >= 80)}`,
    `cur60 ${c((p) => cur(p) >= 60)} cur70 ${c((p) => cur(p) >= 70)} cur80 ${c((p) => cur(p) >= 80)}`,
    `D share of pot70 ${c((p) => pot(p) >= 70 && p.position === 'D')}/${c((p) => pot(p) >= 70)}`,
    `rank1/10/32/64/100/224 ${topK(ps, pot)}`,
    `top32 D/G ${topPos(ps, pot, 32)} top64 D/G ${topPos(ps, pot, 64)}`,
    `dr ${c((p) => p.nhlDrafted === true)}`,
    `cur rank1/10/32/64/100/224 ${topK(ps, cur)}`,
  ].join(' | ')
}

function topK(ps: Player[], pot: (p: Player) => number): string {
  const v = ps.map(pot).sort((a, b) => b - a)
  return [1, 10, 32, 64, 100, 224].map((k) => v[k - 1] ?? '-').join('/')
}

function topPos(ps: Player[], pot: (p: Player) => number, k: number): string {
  const top = [...ps].sort((a, b) => pot(b) - pot(a)).slice(0, k)
  return `${top.filter((p) => p.position === 'D').length}/${top.filter((p) => p.position === 'G').length}`
}

describe.skipIf(!process.env.NG_COHORT)('newgen cohort census', () => {
  it('compares', () => {
    // 1. What synthesiseAttributes(caliber) reads back as on the composite scale.
    const rng = new Rng(7)
    const out: string[] = ['caliber -> composite overall (mean of 400), by position']
    for (const cal of [30, 40, 50, 60, 70, 80, 90]) {
      const row: string[] = [String(cal)]
      for (const pos of ['C', 'W', 'D', 'G'] as const) {
        let s = 0
        for (let i = 0; i < 400; i++) {
          const raw = synthesiseAttributes(rng, cal, pos, {})
          const role = pos === 'G' ? 'starter' : pos === 'D' ? 'shutdownD' : 'twoWay'
          s += overall(computeComposites(raw, role, pos), pos)
        }
        row.push(`${pos} ${(s / 400).toFixed(1)}`)
      }
      out.push(row.join('  '))
    }

    expect(existsSync(MOD_DB)).toBe(true)
    const data = loadModDatabase(validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8'))), { seed: 2029 })
    const all = [...data.players.values()].filter((p) => p.retiredYear === undefined)
    out.push(`players ${all.length}`)
    const imported = all
    out.push('IMPORTED by age (ratedPotential / ratedOverall)')
    for (let age = 16; age <= 30; age++) {
      const ps = imported.filter((p) => p.age === age)
      out.push(line(`age ${age}`, ps, (p) => ratedPotential(p), (p) => ratedOverall(p)))
    }
    out.push('IMPORTED by age (computed potential composite / composite overall)')
    for (let age = 16; age <= 30; age++) {
      const ps = imported.filter((p) => p.age === age)
      out.push(line(`age ${age}`, ps, (p) => overall(computeComposites(p.potential, p.role, p.position), p.position), (p) => overall(p.composites, p.position)))
    }
    out.push('IMPORTED: mean(baseOverall - composite) and mean(ratedPotential - computedPot) by age')
    for (let age = 17; age <= 34; age++) {
      const ps = imported.filter((p) => p.age === age && p.baseOverall !== undefined)
      const d = ps.reduce((s, p) => s + (p.baseOverall! - overall(p.composites, p.position)), 0) / Math.max(1, ps.length)
      const r = ps.reduce((s, p) => s + (ratedOverall(p) - overall(p.composites, p.position)), 0) / Math.max(1, ps.length)
      const q = ps.reduce((s, p) => s + (ratedPotential(p) - overall(computeComposites(p.potential, p.role, p.position), p.position)), 0) / Math.max(1, ps.length)
      const top = ps.filter((p) => (p.baseOverall ?? 0) >= 70)
      const dt = top.reduce((s, p) => s + (p.baseOverall! - overall(p.composites, p.position)), 0) / Math.max(1, top.length)
      out.push(`age ${age} n ${ps.length}: bo-comp ${d.toFixed(2)}  rated-comp ${r.toFixed(2)}  ratedPot-compPot ${q.toFixed(2)}  (bo>=70 n ${top.length}: bo-comp ${dt.toFixed(2)})`)
    }

    // 2. What the intake generates into this world: one bootstrap summer, then a normal one.
    let n = 0
    const nextId = (): PlayerId => `ng${n++}` as PlayerId
    const comps = data.league.competitions ?? []
    const boot = runYouthIntake({ competitions: comps, teams: data.teams, players: data.players, year: 2026, rng: new Rng(11), nextId, bootstrap: true })
    out.push(`bootstrap intake ${boot.created.length}`)
    for (const age of [16, 17]) {
      const ps = boot.created.filter((p) => p.age === age)
      out.push(line(`newgen boot age ${age}`, ps, (p) => ratedPotential(p), (p) => ratedOverall(p)))
    }
    const steady = runYouthIntake({ competitions: comps, teams: data.teams, players: data.players, year: 2027, rng: new Rng(12), nextId })
    out.push(`steady intake ${steady.created.length}`)
    out.push(line('newgen steady all', steady.created, (p) => ratedPotential(p), (p) => ratedOverall(p)))
    writeFileSync(process.env.NG_OUT ?? 'ng-cohort.txt', out.join('\n'))
  }, 600_000)
})
