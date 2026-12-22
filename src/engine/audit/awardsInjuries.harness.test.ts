/**
 * Awards + injuries audit harness (2026-12-22). STANDALONE — excluded from `npm test`.
 *
 * Sims N seasons on the real-roster mod league (vanilla if absent) under the
 * autopilot and records, per season:
 *   - the award lines at the end of the regular season → the Hart winner and
 *     top-3 by position under the current scoring AND the pre-2026-12-22 one
 *     (legacyHartWinner), plus Vezina / Norris winners;
 *   - every injury that started in the regular season on an NHL club → man-games
 *     lost per club, mean games by kind, and the description/length pairs.
 *
 *   AW_RUN=1 AW_SEASONS=20 PATH="/c/Program Files/nodejs:$PATH" \
 *     npx vitest run src/engine/audit/awardsInjuries.harness.test.ts --no-file-parallelism
 *
 * Writes docs/autopilot/awards-injuries-<AW_TAG|latest>.md.
 */
import { describe, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague } from '@data/generate'
import type { LeagueData } from '@data/generate'
import { validateModDatabase, loadModDatabase } from '@data'
import type { Injury } from '@domain'
import { Career } from '../career/career'
import { runAutopilot } from '../career/autopilot/autopilot'
import { hartRanking, legacyHartWinner, pickSeasonAwards, type AwardLine } from '../career/awardScoring'

const SEED = Number(process.env.AW_SEED ?? 2031)
const SEASONS = Number(process.env.AW_SEASONS ?? 20)
const MOD_DB = join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')

function loadLeague(): { data: LeagueData; source: string } {
  if (process.env.AW_VANILLA !== '1' && existsSync(MOD_DB)) {
    try {
      const db = validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8')))
      return { data: loadModDatabase(db, { seed: SEED }), source: `imported: ${db.meta?.name ?? 'nhl-ehm'}` }
    } catch { /* vanilla */ }
  }
  return { data: generateLeague({ seed: SEED }), source: 'vanilla generated league' }
}

const posGroup = (p: string): 'F' | 'D' | 'G' => (p === 'G' ? 'G' : p === 'D' ? 'D' : 'F')

describe.skipIf(!process.env.AW_RUN)('awards + injuries audit', () => {
  it(`audits ${SEASONS} seasons`, () => {
    const { data, source } = loadLeague()
    const career = new Career(data, SEED, data.league.teams[Math.min(3, data.league.teams.length - 1)]!)
    const self = career as unknown as { seasonAwardLines: () => AwardLine[]; year: number }
    const seasons: Array<{ year: number; lines: AwardLine[] }> = []
    const seen = new WeakSet<Injury>()
    const injuries: Array<{ year: number; team: string; kind: string; desc: string; games: number }> = []
    let lastPhase = career.seasonPhase
    runAutopilot(career, {
      seasons: SEASONS,
      source,
      onStep: () => {
        const ph = career.seasonPhase
        if (ph === 'regularSeason') {
          for (const tid of data.league.teams) {
            for (const pid of data.teams.get(tid)?.roster ?? []) {
              const inj = data.players.get(pid)?.injuryStatus
              if (!inj || seen.has(inj)) continue
              seen.add(inj)
              injuries.push({ year: self.year, team: tid as string, kind: inj.kind, desc: inj.description, games: inj.totalGames ?? inj.gamesRemaining })
            }
          }
        }
        if (lastPhase === 'regularSeason' && ph !== 'regularSeason') seasons.push({ year: self.year, lines: self.seasonAwardLines() })
        lastPhase = ph
      },
    })

    const name = (id: string): string => data.players.get(id as never)?.name ?? id
    const tally = (): Record<'F' | 'D' | 'G', number> => ({ F: 0, D: 0, G: 0 })
    const hartNew = tally(), hartOld = tally(), top3 = tally(), norrisPos = tally()
    const rows: string[] = []
    for (const s of seasons) {
      const pos = new Map(s.lines.map((l) => [l.id, l]))
      const w = pickSeasonAwards(s.lines)
      const by = new Map(w.map((x) => [x.award, x]))
      const mvp = by.get('Most Valuable Player')
      const old = legacyHartWinner(s.lines)
      if (mvp) hartNew[posGroup(pos.get(mvp.id)!.position)]++
      if (old) hartOld[posGroup(pos.get(old)!.position)]++
      for (const r of hartRanking(s.lines, 3)) top3[posGroup(r.position)]++
      const nor = by.get('Best Defenseman')
      if (nor) norrisPos[posGroup(pos.get(nor.id)!.position)]++
      const vez = by.get('Best Goaltender')
      const artRoss = by.get('Art Ross Trophy')
      const oldL = old ? pos.get(old)! : null
      const oldTxt = oldL ? `${name(old!)} (${oldL.position}${oldL.position === 'G' ? ` .${Math.round((oldL.saves / Math.max(1, oldL.shotsAgainst)) * 1000)}` : ` ${oldL.goals + oldL.assists}p`})` : '-'
      const fin = hartRanking(s.lines, 3).map((r) => `${name(r.id)} ${pos.get(r.id)!.position} ${r.score.toFixed(1)}`).join('; ')
      rows.push(`${s.year} | ${mvp ? `${name(mvp.id)} (${pos.get(mvp.id)!.position} ${mvp.value})` : '-'} | ${oldTxt} | ${fin} | ${artRoss ? `${name(artRoss.id)} ${artRoss.value}` : '-'} | ${vez ? `${name(vez.id)} ${vez.value}` : '-'} | ${nor ? `${name(nor.id)} ${nor.value}` : '-'}`)
    }

    // Injuries.
    // (only regular seasons that finished: the last one the autopilot opens is partial)
    const done = new Set(seasons.map((s) => s.year))
    injuries.splice(0, injuries.length, ...injuries.filter((i) => done.has(i.year)))
    const clubs = data.league.teams.length
    const years = [...done]
    const perClubSeason = injuries.reduce((a, i) => a + i.games, 0) / Math.max(1, clubs * years.length)
    const byKind = new Map<string, { n: number; g: number }>()
    const byDesc = new Map<string, { n: number; min: number; max: number; g: number }>()
    for (const i of injuries) {
      const k = byKind.get(i.kind) ?? { n: 0, g: 0 }
      k.n++; k.g += i.games; byKind.set(i.kind, k)
      const d = byDesc.get(i.desc) ?? { n: 0, min: 999, max: 0, g: 0 }
      d.n++; d.g += i.games; d.min = Math.min(d.min, i.games); d.max = Math.max(d.max, i.games); byDesc.set(i.desc, d)
    }
    const pct = (n: number, d: number): string => `${((100 * n) / Math.max(1, d)).toFixed(0)}%`
    const out = [
      `# Awards + injuries audit — ${source} · seed ${SEED} · ${seasons.length} seasons`,
      '',
      `Hart winner by position, current scoring: F ${hartNew.F} · D ${hartNew.D} · G ${hartNew.G} (G ${pct(hartNew.G, seasons.length)})`,
      `Hart winner by position, legacy scoring:  F ${hartOld.F} · D ${hartOld.D} · G ${hartOld.G} (G ${pct(hartOld.G, seasons.length)})`,
      `Hart top-3 slots, current: F ${top3.F} · D ${top3.D} · G ${top3.G}`,
      `Norris winner position: ${JSON.stringify(norrisPos)}`,
      '',
      'year | Hart (now) | Hart (legacy) | Hart top 3 (now) | Art Ross | Vezina | Norris',
      '---|---|---|---|---|---|---',
      ...rows,
      '',
      `## Injuries — ${injuries.length} in ${years.length} regular seasons`,
      '',
      `Man-games lost per club per season: ${perClubSeason.toFixed(0)}`,
      `Injuries per club per season: ${(injuries.length / Math.max(1, clubs * years.length)).toFixed(1)}`,
      '',
      'kind | share | mean games',
      '---|---|---',
      ...[...byKind].map(([k, v]) => `${k} | ${pct(v.n, injuries.length)} | ${(v.g / v.n).toFixed(1)}`),
      '',
      'description | n | mean | min | max',
      '---|---|---|---|---',
      ...[...byDesc].sort((a, b) => b[1].n - a[1].n).map(([d, v]) => `${d} | ${v.n} | ${(v.g / v.n).toFixed(1)} | ${v.min} | ${v.max}`),
    ]
    const dir = join(process.cwd(), 'docs', 'autopilot')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, `awards-injuries-${process.env.AW_TAG ?? 'latest'}.md`), out.join('\n') + '\n')
    if (process.env.AW_DUMP) writeFileSync(process.env.AW_DUMP, JSON.stringify({ seasons, injuries }))
    console.log(out.slice(0, 8).join('\n'))
  }, 4 * 60 * 60 * 1000)
})
