/**
 * SCOUT CREDIT HARNESS — plays a real career for SF_SEASONS seasons (Career.step,
 * the GM drafting from his scouts' board) and prints each of our scouts' Finds:
 * the one-line record, his judged and pending calls, and the war-room fact.
 *
 *   SF_RUN=1 SF_SEED=2031 SF_SEASONS=7 SF_MOD_DB=<database.json> npx vitest run src/engine/career/scoutFinds.harness.test.ts --no-file-parallelism
 *
 * Env: SF_OUT (JSON dir, default $TMP/scout-finds). Gated; excluded from the
 * suite like every *.harness.test.ts.
 */
import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { loadModDatabase, validateModDatabase } from '@data'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */

const OUT = process.env.SF_OUT ?? join(tmpdir(), 'scout-finds')
/** The imported database (read only): a real junior/European world to scout. Falls back to the fictional world players get. */
const MOD_DB = process.env.SF_MOD_DB ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')

describe.skipIf(process.env.SF_RUN !== '1')('scout credit over a multi-season career', () => {
  it('files finds, pushes and downs, and judges them as the kids play on', () => {
    const seed = Number(process.env.SF_SEED ?? 2031)
    const seasons = Number(process.env.SF_SEASONS ?? 7)
    const data = existsSync(MOD_DB) ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8'))), { seed }) : generateFictionalWorld({ seed })
    const career: any = new Career(data, seed, data.league.teams[3]!)
    // Brief the department as a GM would: one man on the class, the rest on the
    // two countries that produce the most of it (youth focus).
    const nat = new Map<string, number>()
    for (const id of career.allDraftProspectIds()) { const n = career.data.players.get(id)?.nationality; if (n) nat.set(n, (nat.get(n) ?? 0) + 1) }
    const nations = [...nat.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n)
    career.userScoutStaff().forEach((m: any, i: number) => {
      career.assignScoutTarget(m.id, i === 0 ? { kind: 'draftClass' } : { kind: 'nation', nation: nations[(i - 1) % Math.max(1, nations.length)] }, 'youth')
    })
    mkdirSync(OUT, { recursive: true })
    const t0 = Date.now()
    const startYear = career.year
    let guard = 0
    let lastYear = career.year
    while (career.year < startYear + seasons && guard++ < 60000) {
      if (career.draftPending()) {
        if (process.env.SF_DEBUG) process.stdout.write(`[SF] dbg draft ${career.year}: calls=${career.draftCallsLog.length} boards=${career.draftCallsLog.map((x: any) => (x.boards ?? []).length).join(',')} credits=${career.scoutCredits.length}\n`)
        if (process.env.SF_DEBUG) {
          const e = career.draftCallsLog[career.draftCallsLog.length - 1]
          const pub = new Map<string, number>(e.publicRanks ?? [])
          for (const [sid, b] of e.boards ?? []) {
            const gaps = (b as Array<[string, number]>).filter(([id]) => pub.has(id)).map(([id, r]) => pub.get(id)! - r).sort((x, y) => y - x)
            process.stdout.write(`[SF] dbg board ${sid}: n=${gaps.length} top gaps=${gaps.slice(0, 6).join(',')} low gaps=${gaps.slice(-4).join(',')}\n`)
          }
        }
        career.autoDraft(); continue
      }
      const ph = career.phase
      career.step()
      if (process.env.SF_DEBUG && career.phase !== ph) process.stdout.write(`[SF] dbg ${ph} -> ${career.phase} y=${career.year} stage=${career.offseason?.stage ?? '-'}\n`)
      if (career.year !== lastYear) {
        lastYear = career.year
        const e = career.scoutCredits as any[]
        if (process.env.SF_DEBUG) process.stdout.write(`[SF] dbg phase=${career.phase} calls=${career.draftCallsLog.length} boards=${career.draftCallsLog.map((x: any) => (x.boards ?? []).length).join(',')} scouts=${career.userScoutStaff().length} recs=${(career.scouting.recommendations ?? []).length} hist=${(career.scouting.scoutHistory ?? []).map((h: any) => h[1].length).join(',')} gp=${[...career.gp.values()].reduce((a: number, b: number) => a + b, 0)}\n`)
        process.stdout.write(`[SF] ${career.year} after ${((Date.now() - t0) / 1000).toFixed(0)}s: ${e.length} kids on file (${e.filter((x) => x.found).length} found, ${e.filter((x) => x.pushed).length} pushed, ${e.filter((x) => x.down).length} down, ${e.filter((x) => x.pushed?.some((c: any) => c.warRoom)).length} war room)\n`)
      }
    }
    const out: any[] = []
    for (const m of career.userScoutStaff()) {
      const prof = career.getScoutProfile(m.id)
      if (!prof?.credit) continue
      out.push({ scout: prof.name, credit: prof.credit })
      process.stdout.write(`\n[SF] ${prof.name}: ${prof.credit.line}\n`)
      for (const r of prof.credit.rows.slice(0, 12)) process.stdout.write(`   ${r.verdictLabel.padEnd(14)} ${r.name.padEnd(22)} ${r.partLine} | ${r.draftLine} | ${r.nowLine}\n`)
    }
    if (process.env.SF_DEBUG) for (const e of (career.scoutCredits as any[]).slice(0, 5)) {
      const p = career.data.players.get(e.playerId)
      process.stdout.write(`[SF] dbg kid ${JSON.stringify(career.kidFacts(e.playerId))} stats=${JSON.stringify(p.stats.map((x: any) => [x.season, x.teamId, x.league, x.gamesPlayed]))} team=${career.teamOf(p.id)} tier=${career.data.teams.get(career.teamOf(p.id))?.tier} found=${JSON.stringify(e.found)}\n`)
    }
    const rec = career.warRoomRecords()
    process.stdout.write(`\n[SF] war room records: ${JSON.stringify(rec, null, 1)}\n`)
    const staff = career.getTeamStaffView()
    for (const s of staff.scouts) process.stdout.write(`[SF] staff row ${s.name}: ${s.findsLine ?? '(none)'}\n`)
    const sample = (career.scoutCredits as any[]).find((e) => e.found)
    if (sample) process.stdout.write(`[SF] profile foundBy: ${JSON.stringify(career.getPlayer(sample.playerId)?.foundBy)}\n`)
    writeFileSync(join(OUT, `finds-${seed}.json`), JSON.stringify({ seed, seasons, out, rec }, null, 1))
    expect(career.scoutCredits.length).toBeGreaterThan(0)
  })
})
