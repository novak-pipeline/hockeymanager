/**
 * Season harness for the hockey soul leftovers (docs/HOCKEY-SOUL.md): plays seasons and prints how often each thing
 * happens: outdoor games, goalie confidence, lasting marks, former players taking staff jobs. Runs only when asked:
 *
 *   HS_RUN=1 HS_SEED=2029 HS_SEASONS=6 HS_OUT=<file> [HS_DB=<mod database.json>] [HS_SAVES=<dir>] npx vitest run src/engine/career/soul.harness.test.ts
 */
import { describe, expect, it } from 'vitest'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { loadModDatabase, validateModDatabase } from '@data/modSchema'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'
import { confidenceLevel } from '@engine/league/goalieConfidence'
import { staffSheet } from './staffMarket'

/* eslint-disable @typescript-eslint/no-explicit-any */
const SEED = Number(process.env.HS_SEED ?? 2029)
const SEASONS = Number(process.env.HS_SEASONS ?? 6)

const MINE = [/outdoor|outside|open air|in the snow|with snow/i, /games for us|in our sweater|games here|for this club/i]

describe.skipIf(!process.env.HS_RUN)('hockey soul over seasons', () => {
  it('plays', () => {
    const data = process.env.HS_DB
      ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(process.env.HS_DB, 'utf8'))), { seed: SEED } as any)
      : generateFictionalWorld({ seed: SEED })
    const c: any = new Career(data as any, SEED, (data as any).league.teams[4]!)
    // HS_CALM=1: the same world with goalie confidence taken off the ice, to compare save percentages against
    if (process.env.HS_CALM) c.goalieConfidenceTonight = () => 1
    const out: string[] = []
    const say = (s: string): void => { out.push(s); if (process.env.HS_OUT) writeFileSync(process.env.HS_OUT, out.join('\n')) }
    const jobs = new Map<string, string>()
    const everHired = new Set<string>()
    const seenNews = new Set<string>()
    const seenMarks = new Set<unknown>()
    const levels: Record<string, number> = {}
    let lastDay = -1
    let season = -1
    const name = (id: string): string => c.data.players.get(id)?.name ?? id
    const abbr = (id: string): string => c.data.teams.get(id)?.abbreviation ?? id
    const sheetOf = (x: any, id: string): unknown => {
      for (const ts of x.teamStaffMap.values()) for (const m of [ts.headCoach, ts.assistantGM, ...ts.assistantCoaches, ...ts.scouts]) {
        if (m.formerPlayerId === id) return { specialty: m.specialty, ...staffSheet(m) }
      }
      return null
    }
    const step = (x: any): void => {
      const now = x.retireeJobIndex() as Map<string, { teamId: string; role: string }>
      for (const [id, j] of now) {
        const key = `${j.teamId}|${j.role}`
        if (jobs.get(id) === key) continue
        const p = x.data.players.get(id)
        say(`  STAFF ${x.year} ${x.seasonPhase} ${p.name} (${p.position}, retired ${p.retiredYear}, ${x.careerTotalsOf(p.id).gamesPlayed} gp): ${jobs.has(id) ? `${jobs.get(id)} -> ` : ''}${abbr(j.teamId)} ${j.role}, sheet ${JSON.stringify(sheetOf(x, id))}`)
        jobs.set(id, key)
        everHired.add(id)
      }
      for (const id of [...jobs.keys()]) if (!now.has(id)) { say(`  STAFF ${x.year} ${name(id)} is out of ${jobs.get(id)}`); jobs.delete(id) }
      for (const n of x.news) {
        if (seenNews.has(n.id)) continue
        seenNews.add(n.id)
        if (MINE.some((re) => re.test(`${n.headline} ${n.body}`)) || n.speakerRole === 'Goaltending Coach' || (n.category === 'milestone' && n.salience === 62)) say(`  NEWS ${x.year} day ${n.day} ${n.headline} | ${n.body.replace(/\n/g, ' / ')}`)
      }
      if (x.seasonPhase === 'regularSeason' && x.currentDay !== lastDay && x.currentDay > 20) {
        lastDay = x.currentDay
        for (const t of x.data.league.teams) {
          const g = x.data.players.get(x.data.teams.get(t).lines.goalies[0])
          const w = g ? confidenceLevel(g.netMind) : 'none'
          levels[w] = (levels[w] ?? 0) + 1
        }
      }
      if (x.seasonPhase !== 'regularSeason' && season !== x.year) {
        season = x.year
        const g: any[] = []
        let sv = 0; let sa = 0
        for (const [id, t] of x.totals) {
          if (x.data.players.get(id)?.position !== 'G' || !t.shotsAgainst) continue
          sv += t.saves; sa += t.shotsAgainst
          if ((x.gp.get(id) ?? 0) >= 25) g.push(t.saves / t.shotsAgainst)
        }
        const mean = g.reduce((a, b) => a + b, 0) / g.length
        const sd = Math.sqrt(g.reduce((a, b) => a + (b - mean) ** 2, 0) / g.length)
        const played = x.data.league.schedule.filter((q: any) => q.result)
        const goals = played.reduce((a: number, q: any) => a + q.result.homeGoals + q.result.awayGoals, 0)
        say(`${x.year}: sv% ${(sv / sa).toFixed(4)}, regulars ${g.length} mean ${mean.toFixed(4)} sd ${sd.toFixed(4)} low ${Math.min(...g).toFixed(3)} high ${Math.max(...g).toFixed(3)}, goals a game ${(goals / played.length).toFixed(3)}`)
        for (const q of x.data.league.schedule) if (q.outdoor) say(`  OUTDOOR ${x.year} day ${q.day} ${abbr(q.awayTeamId)} at ${abbr(q.homeTeamId)} ${JSON.stringify(q.outdoor)} ${q.result ? `${q.result.awayGoals}-${q.result.homeGoals}` : 'unplayed'}`)
        let marked = 0
        for (const p of x.data.players.values()) for (const m of p.marks ?? []) if (!seenMarks.has(m)) { seenMarks.add(m); marked++; say(`  MARK ${p.name} (${p.position}, ${p.age}): ${JSON.stringify(m)}`) }
        say(`  marks ${marked}; levels ${JSON.stringify(levels)}; census ${JSON.stringify({ ...x.hallCensus(), classes: undefined })}`)
        if (process.env.HS_SAVES) {
          mkdirSync(join(process.env.HS_SAVES, 'saves'), { recursive: true })
          writeFileSync(join(process.env.HS_SAVES, 'saves', `soul-${x.year}.json`), JSON.stringify(x.exportSnapshot(`soul-${x.year}`, new Date(0).toISOString())))
        }
      }
    }
    const t0 = Date.now()
    runAutopilot(c, { seasons: SEASONS, source: 'soul', onStep: step })
    say(`done in ${Math.round((Date.now() - t0) / 1000)} s, ever hired ${everHired.size}`)
    expect(out.length).toBeGreaterThan(0)
  }, 7_200_000)
})
