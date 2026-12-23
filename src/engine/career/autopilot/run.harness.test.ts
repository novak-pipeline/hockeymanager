/**
 * AUTOPILOT HARNESS — entry point that builds a league (the real imported
 * 32-team DB when present, else the vanilla fictional league), plays N full
 * seasons chasing the Cup via {@link runAutopilot}, and writes the trace +
 * a live NDJSON stream + a quick markdown summary to `docs/autopilot/`.
 *
 * Excluded from the normal suite (it sims minutes) — run it explicitly:
 *   PATH="/c/Program Files/nodejs:$PATH" \
 *     npx vitest run src/engine/career/autopilot/run.harness.test.ts --no-file-parallelism
 *
 * Config via env:  AP_SEASONS (default 3)  ·  AP_SEED (default 2029)  ·  AP_TEAM (index, default auto)
 *                  AP_MOD_DB (path to an imported database.json — lets a worktree use the
 *                  main checkout's 37MB mod DB without copying it)  ·  AP_OUT (output dir)
 */
import { describe, expect, it } from 'vitest'
import { mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { generateFictionalWorld } from '@data/fictionalWorld'
import type { LeagueData } from '@data/generate'
import { validateModDatabase, loadModDatabase } from '@data'
import { Career } from '../career'
import { runAutopilot } from './autopilot'
import { renderWorldSummary } from './worldHealth'
import { SummerCensus } from './summerCensus'
import { WorldCensus } from './worldCensus'

const SEED = Number(process.env.AP_SEED ?? 2029)
const SEASONS = Number(process.env.AP_SEASONS ?? 3)
const OUT_DIR = process.env.AP_OUT ?? join(process.cwd(), 'docs', 'autopilot')
const MOD_DB = process.env.AP_MOD_DB ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')
const OUT_TAG = process.env.AP_TAG ? `-${process.env.AP_TAG}` : ''

function loadLeague(): { data: LeagueData; source: string } {
  if (existsSync(MOD_DB)) {
    try {
      const db = validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8')))
      return { data: loadModDatabase(db, { seed: SEED }), source: `imported: ${db.meta?.name ?? 'nhl-ehm'} (32-team)` }
    } catch (e) {
      // fall through to vanilla if the import can't be read
      console.warn(`[autopilot] mod DB present but failed to load (${(e as Error).message}); using vanilla`)
    }
  }
  return { data: generateFictionalWorld({ seed: SEED }), source: 'vanilla generated league' }
}

// Self-skips under the normal suite (it sims minutes). Run on demand with AP_RUN=1:
//   AP_RUN=1 AP_SEASONS=3 npx vitest run src/engine/career/autopilot/run.harness.test.ts --no-file-parallelism
describe.skipIf(!process.env.AP_RUN)('autopilot — Cup campaign', () => {
  it(`plays ${SEASONS} season(s) and reports`, () => {
    const { data, source } = loadLeague()
    // Pick a mid-pack contender to make the Cup chase interesting + deterministic.
    const teamIdx = process.env.AP_TEAM != null ? Number(process.env.AP_TEAM) : Math.min(3, data.league.teams.length - 1)
    const userTid = data.league.teams[teamIdx]!
    const career = new Career(data, SEED, userTid)

    mkdirSync(OUT_DIR, { recursive: true })
    const liveFile = join(OUT_DIR, `trace-live${OUT_TAG}.ndjson`)
    writeFileSync(liveFile, '') // reset the live stream

    const summerCensus = new SummerCensus()
    const worldCensus = new WorldCensus()
    const trace = runAutopilot(career, {
      seasons: SEASONS,
      source,
      onEvent: (ev) => appendFileSync(liveFile, JSON.stringify(ev) + '\n'),
      onStep: (c) => {
        summerCensus.observe(c)
        worldCensus.observe(c)
        // AP_SNAP=<path>: a save at the first draft, to test a summer without replaying a season.
        if (process.env.AP_SNAP && !existsSync(process.env.AP_SNAP) && c.seasonPhase === 'offseason' && c.getOffseason()?.stage === 'draft') {
          writeFileSync(process.env.AP_SNAP, JSON.stringify(c.exportSnapshot('snap', new Date(0).toISOString())))
        }
      },
    })

    writeFileSync(join(OUT_DIR, `summer-census${OUT_TAG}.txt`), summerCensus.render())
    worldCensus.finish(career)
    writeFileSync(join(OUT_DIR, `world-census${OUT_TAG}.txt`), worldCensus.render(career))
    writeFileSync(join(OUT_DIR, `trace-latest${OUT_TAG}.json`), JSON.stringify(trace, null, 2))
    writeFileSync(join(OUT_DIR, `summary-latest${OUT_TAG}.md`), renderSummary(trace))
    if (trace.world && trace.worldSummary) {
      writeFileSync(join(OUT_DIR, `world-health${OUT_TAG}.md`), renderWorldSummary(trace.world, trace.worldSummary))
      console.log(renderWorldSummary(trace.world, trace.worldSummary))
    }

    // AP_SAVE=<path>: write the finished career as a save (plain JSON; the app
    // sniffs gzip vs JSON) so a UI check can load a long-history world.
    if (process.env.AP_SAVE) {
      writeFileSync(process.env.AP_SAVE, JSON.stringify(career.exportSnapshot('autopilot', new Date(0).toISOString())))
    }

    // Club status census: earned legends / icons / fan favourites per club.
    {
      const census = career.clubStatusCensus()
      const lines = census.map((c) => `${c.abbr}\tL ${c.legend}\tI ${c.icon}\tFF ${c.fanFavourite}\thist ${c.historical}\t#ret ${c.numbersRetired}\t${c.names.join('; ')}`)
      const med = (xs: number[]): number => { const a = [...xs].sort((x, y) => x - y); return a[Math.floor(a.length / 2)] ?? 0 }
      const head = `club status after ${trace.meta.seasonsPlayed} seasons: median legends ${med(census.map((c) => c.legend))}, icons ${med(census.map((c) => c.icon))}, fan favourites ${med(census.map((c) => c.fanFavourite))}; totals L ${census.reduce((s, c) => s + c.legend, 0)} I ${census.reduce((s, c) => s + c.icon, 0)} FF ${census.reduce((s, c) => s + c.fanFavourite, 0)} hist ${census.reduce((s, c) => s + c.historical, 0)} numbers ${census.reduce((s, c) => s + c.numbersRetired, 0)}`
      writeFileSync(join(OUT_DIR, `club-status${OUT_TAG}.txt`), [head, ...lines].join('\n'))
      console.log(head)
    }

    // The Hall and the retired: every class with its dates, who took what job.
    {
      const h = career.hallCensus()
      const lines = [
        `hall after ${trace.meta.seasonsPlayed} seasons: ${h.members} members, ${h.ballot} on the next ballot`,
        ...h.classes.map((c) => `  class of ${c.year}: vote ${c.voteISO}, induction ${c.inductionISO}, ${c.inducted ? 'inducted' : 'pending'}: ${c.entries.map((e) => `${e.name} [${e.category}${e.yearsOnBallot > 0 ? `, ${e.yearsOnBallot}y wait` : ''}] (${e.line})`).join('; ') || 'nobody'}${c.leftWaiting.length > 0 ? ` | waiting: ${c.leftWaiting.join(', ')}` : ''}`),
        `retirees: ${h.retired} with a real career, plans ${JSON.stringify(h.tracks)}, on staffs ${JSON.stringify(h.employed)}, on the user's staff ${h.userStaffRetirees}`,
      ]
      writeFileSync(join(OUT_DIR, `hall${OUT_TAG}.txt`), lines.join('\n'))
      console.log(lines.join('\n'))
    }

    // Print the headline to stdout so the run is legible in the terminal.
    console.log(`\n=== AUTOPILOT: ${trace.meta.userTeamName} · ${trace.meta.leagueName} (${source}) ===`)
    console.log(`seasons played: ${trace.meta.seasonsPlayed}/${SEASONS} · Cups: ${trace.summary.cups} · best finish: ${trace.summary.bestFinish}`)
    console.log(`decisions: ${trace.decisions.length} · trades: ${trace.summary.totalTrades} · signings: ${trace.summary.totalSignings} · drafted: ${trace.summary.totalDrafted}`)
    console.log(`ISSUES → critical: ${trace.summary.critical} · major: ${trace.summary.major} · minor: ${trace.summary.minor}${trace.summary.endedEarly ? ` · ENDED EARLY: ${trace.summary.endReason}` : ''}`)
    for (const s of trace.seasons) {
      console.log(`  ${s.year}: ${s.team ?? ''} ${s.record ?? '—'} · ${s.playoffResult} · ${s.trades} trades · issues C${s.critical}/M${s.major}`)
      if (s.board) console.log(`     board: ${s.board.mandate} target #${s.board.targetRank} · warnings ${s.board.warnings} · conf ${s.board.confidence}/pat ${s.board.patience} · missStreak→${s.board.missStreakAfter ?? '?'}${s.board.fired ? ' · FIRED' : ''}${s.board.plan ? ` · plan ${s.board.plan} → ${s.board.planAfter ?? '?'}` : ''}`)
      if (s.league) console.log(`     league: coaches ${s.league.coachMidseason} mid + ${s.league.coachOffseason} summer · GMs ${s.league.gmDismissals}`)
    }
    console.log(`PRESSURE → firings ${trace.summary.firings} · board warnings ${trace.summary.boardWarnings} (ultimatums ${trace.summary.ultimatums}) · coach changes/season ${trace.summary.coachChangesPerSeason} (mid ${trace.summary.coachMidseasonPerSeason}) · GM changes/season ${trace.summary.gmChangesPerSeason}`)
    for (const j of trace.jobs) console.log(`  JOB ${j.year}: fired by ${j.from} → ${j.to} (${j.interest}, #${j.projectedRank}, ${j.openings} openings)`)
    console.log(`\nwrote docs/autopilot/trace-latest.json + summary-latest.md\n`)

    // The harness is a bug-hunter, not a pass/fail gate — it just must have played.
    expect(trace.meta.seasonsPlayed).toBeGreaterThan(0)
    expect(trace.decisions.length).toBeGreaterThan(0)
  }, Number(process.env.AP_TIMEOUT_MS ?? 1_800_000))
})

function renderSummary(t: ReturnType<typeof runAutopilot>): string {
  const L: string[] = []
  L.push(`# Autopilot — ${t.meta.userTeamName}`)
  L.push('')
  L.push(`League: ${t.meta.leagueName} · ${t.meta.teams} teams · ${t.meta.source} · seed ${t.meta.seed}`)
  L.push(`Seasons: ${t.meta.seasonsPlayed}/${t.meta.seasonsRequested} · **Cups: ${t.summary.cups}** · best finish: **${t.summary.bestFinish}**`)
  L.push(`Decisions: ${t.decisions.length} · trades ${t.summary.totalTrades} · signings ${t.summary.totalSignings} · drafted ${t.summary.totalDrafted}`)
  L.push(`Issues: **${t.summary.critical} critical**, ${t.summary.major} major, ${t.summary.minor} minor${t.summary.endedEarly ? ` — ⚠ ended early: ${t.summary.endReason}` : ''}`)
  L.push('')
  if (t.world && t.worldSummary) L.push(renderWorldSummary(t.world, t.worldSummary))
  L.push('## Season by season')
  for (const s of t.seasons) {
    L.push(`- **${s.year}** — ${s.record ?? '—'} (${s.points ?? '?'} pts, #${s.rank ?? '?'}) → ${s.playoffResult}${s.wonCup ? ' 🏆' : ''} · ${s.trades} trades, ${s.signings} signings, ${s.drafted} picks · issues C${s.critical}/M${s.major}/m${s.minor}`)
  }
  L.push('')
  L.push('## Pressure & the carousel (E3)')
  L.push(`Firings: ${t.summary.firings} · board warnings ${t.summary.boardWarnings} (ultimatums ${t.summary.ultimatums}) · head-coach changes/season **${t.summary.coachChangesPerSeason}** (mid-season ${t.summary.coachMidseasonPerSeason}) · GM changes/season **${t.summary.gmChangesPerSeason}**`)
  for (const j of t.jobs) L.push(`- ${j.year}: fired by ${j.from} → took ${j.to} (${j.interest}, finished #${j.projectedRank}; ${j.openings} opening(s))`)
  for (const s of t.seasons) {
    const b = s.board
    const lg = s.league
    L.push(`- **${s.year}** ${s.team ?? ''}: ${b ? `${b.mandate} (target #${b.targetRank}), warnings ${b.warnings}, conf ${b.confidence}, patience ${b.patience}, fans "${b.fanMoodLabel}", miss streak after review ${b.missStreakAfter ?? '?'}${b.fired ? ' — **FIRED**' : ''}` : '—'}${lg ? ` · league: ${lg.coachMidseason} mid-season + ${lg.coachOffseason} summer coach changes, ${lg.gmDismissals} GM` : ''}`)
    for (const c of lg?.changes ?? []) L.push(`  - ${c}`)
  }
  L.push('')
  if (t.issues.length) {
    L.push('## Issues (top 40 by severity)')
    const order = { critical: 0, major: 1, minor: 2 } as const
    const sorted = [...t.issues].sort((a, b) => order[a.severity] - order[b.severity])
    for (const i of sorted.slice(0, 40)) L.push(`- \`${i.severity}\` [${i.category}] season ${i.season} d${i.day}: ${i.message}${i.context ? ` — _${i.context}_` : ''}`)
    L.push('')
  }
  return L.join('\n')
}
