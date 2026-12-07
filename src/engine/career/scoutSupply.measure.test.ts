/**
 * How many scouting reports land on the GM's desk each week, and how they are
 * graded. A measure, not a gate: it runs only when asked, plays one regular
 * season on the imported database (the vanilla league when there is none) and
 * writes what the GM would have faced.
 *
 * Owner, 2026-12-06: "there's always an insane amount of recruitment reports
 * that get backed up" (a queue of 92, nearly every row graded A).
 *
 * Two GMs are measured in one run each: one who never opens the Reports tab
 * (how deep the pile gets) and one who clears it every week (how much arrives).
 *
 *   SS_RUN=1 SS_TAG=before npx vitest run src/engine/career/scoutSupply.measure.test.ts --no-file-parallelism
 */
import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague, type LeagueData } from '@data/generate'
import { loadModDatabase, validateModDatabase } from '@data'
import { Career } from './career'

const SEED = Number(process.env.SS_SEED ?? 2029)
const MOD_DB = join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')

function loadLeague(): { data: LeagueData; source: string } {
  if (existsSync(MOD_DB) && !process.env.SS_VANILLA) {
    try {
      const db = validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8')))
      return { data: loadModDatabase(db, { seed: SEED }), source: `imported: ${db.meta?.name ?? 'nhl-ehm'}` }
    } catch { /* fall through */ }
  }
  return { data: generateLeague({ seed: SEED }), source: 'vanilla generated league' }
}

interface Week { week: number; arrived: number; queue: number }

function season(clears: boolean): { weeks: Week[]; grades: Record<string, number>; source: string; scouts: number } {
  const { data, source } = loadLeague()
  const career = new Career(data, SEED, data.league.teams[3]!)
  const weeks: Week[] = []
  const grades: Record<string, number> = {}
  const counted = new Set<string>()
  let lastWeek = -1
  let arrived = 0
  for (let i = 0; i < 400 && career.seasonPhase === 'regularSeason'; i++) {
    career.step()
    const view = career.getScouting()
    const waiting = view.recommendations.filter((r) => !r.shortlisted)
    for (const r of waiting) {
      if (counted.has(r.playerId)) continue
      counted.add(r.playerId)
      arrived++
      grades[r.grade] = (grades[r.grade] ?? 0) + 1
    }
    const week = Math.floor(i / 7)
    if (i % 7 === 6 && week !== lastWeek) {
      lastWeek = week
      weeks.push({ week: week + 1, arrived, queue: waiting.length })
      arrived = 0
      if (clears) for (const r of waiting) career.dismissProspect(r.playerId)
    }
  }
  return { weeks, grades, source, scouts: career.getScouting().scouts.length }
}

describe.skipIf(!process.env.SS_RUN)('scout report supply (measure)', () => {
  it('one season, a GM who ignores the desk and one who clears it weekly', () => {
    const idle = season(false)
    const tidy = season(true)
    const stat = (xs: number[]): string => {
      const s = [...xs].sort((a, b) => a - b)
      const mean = s.reduce((n, v) => n + v, 0) / Math.max(1, s.length)
      return `mean ${mean.toFixed(1)}, median ${s[Math.floor(s.length / 2)] ?? 0}, max ${s[s.length - 1] ?? 0}`
    }
    const gradeLine = (g: Record<string, number>): string => {
      const total = Object.values(g).reduce((n, v) => n + v, 0)
      return ['A+', 'A', 'B', 'C'].map((k) => `${k} ${g[k] ?? 0} (${total ? Math.round((100 * (g[k] ?? 0)) / total) : 0}%)`).join(', ') + `; ${total} reports`
    }
    const L: string[] = []
    L.push(`# Scout report supply: ${idle.source} · seed ${SEED} · ${idle.scouts} scouts`, '')
    L.push(`- GM clears the desk weekly: reports arriving per week: ${stat(tidy.weeks.map((w) => w.arrived))}`)
    L.push(`- GM clears the desk weekly: grades over the season: ${gradeLine(tidy.grades)}`)
    L.push(`- GM never opens Reports: queue at week's end: ${stat(idle.weeks.map((w) => w.queue))}; at season's end ${idle.weeks[idle.weeks.length - 1]?.queue ?? 0}`)
    L.push(`- GM never opens Reports: grades over the season: ${gradeLine(idle.grades)}`, '')
    L.push('| week | arrived (tidy GM) | queue (tidy GM, before clearing) | queue (idle GM) |', '|---:|---:|---:|---:|')
    for (let i = 0; i < Math.max(idle.weeks.length, tidy.weeks.length); i++) {
      L.push(`| ${i + 1} | ${tidy.weeks[i]?.arrived ?? ''} | ${tidy.weeks[i]?.queue ?? ''} | ${idle.weeks[i]?.queue ?? ''} |`)
    }
    mkdirSync(join(process.cwd(), 'docs', 'autopilot'), { recursive: true })
    writeFileSync(join(process.cwd(), 'docs', 'autopilot', `scout-supply-${process.env.SS_TAG ?? 'latest'}.md`), L.join('\n') + '\n')
    console.log('\n' + L.slice(0, 8).join('\n'))
    expect(idle.weeks.length).toBeGreaterThan(10)
  }, 3_600_000)
})
